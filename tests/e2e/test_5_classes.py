import re, subprocess, json, datetime
from playwright.sync_api import sync_playwright
import os
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
def sql(q): return subprocess.run(["psql",os.environ["E2E_DATABASE_URL"],"-tAc",q],capture_output=True,text=True).stdout.strip()
def gw(): 
    try: return [json.loads(l) for l in open(os.environ.get("E2E_SMS_LOG","/tmp/fake-sms.jsonl"))]
    except FileNotFoundError: return []
def login(pg,phone="0771234567",pw="local-test-pw"):
    pg.goto(B+"/login"); pg.fill("input[name=phone]",phone); pg.fill("input[name=password]",pw); pg.click("button[type=submit]"); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000); pg.wait_for_load_state("domcontentloaded")
def save(pg,btn):
    pg.click(f".sheet button:has-text('{btn}')"); pg.wait_for_selector(".sheet",state="detached",timeout=10000)
def ready(pg): pg.wait_for_function("document.querySelector('.sync') && /Up to date|Offline/.test(document.querySelector('.sync').textContent)",timeout=20000)
def scan(pg,code):
    pg.evaluate("document.activeElement && document.activeElement.blur()"); pg.keyboard.type(code,delay=8); pg.keyboard.press("Enter")
now=datetime.datetime.now(datetime.UTC)+datetime.timedelta(hours=5,minutes=30)
dow=(now.weekday()+1)%7
st=(now-datetime.timedelta(minutes=10)).strftime("%H:%M"); en=(now+datetime.timedelta(minutes=80)).strftime("%H:%M")
if en<=st: en="23:59"  # late at night the end would wrap past midnight
other=(dow+3)%7
with sync_playwright() as p:
    br=p.chromium.launch(); A=br.new_context(bypass_csp=True, viewport={"width":1400,"height":1000}); a=A.new_page(); login(a)
    # teacher
    a.goto(B+"/classes/people?tab=teachers"); a.click("text=+ New teacher"); a.fill(".sheet input[name=name]","Nuwan Perera"); a.fill(".sheet input[name=phone]","0771234501"); a.fill(".sheet input[name=subject]","Kandyan dance"); save(a,"Save teacher")
    ok("Nuwan Perera" in a.inner_text("table"),"teacher added")
    # classes
    a.goto(B+"/classes/timetable")
    def cls(name,day,s,e,fee,cut="30"):
        a.click("text=+ New class"); a.fill(".sheet input[name=name]",name)
        a.select_option(".sheet select[name=branchId]",label="Kandy main studio"); a.select_option(".sheet select[name=teacherId]",label="Nuwan Perera"); a.select_option(".sheet select[name=dayOfWeek]",str(day))
        a.fill(".sheet input[name=startTime]",s); a.fill(".sheet input[name=endTime]",e); a.fill(".sheet input[name=fee]",fee); a.fill(".sheet input[name=cutPct]",cut); save(a,"Create class")
    a.click("text=+ New class"); a.fill(".sheet input[name=name]","Bad"); a.select_option(".sheet select[name=branchId]",label="Kandy main studio"); a.fill(".sheet input[name=startTime]","10:00"); a.fill(".sheet input[name=endTime]","09:00"); a.fill(".sheet input[name=fee]","100"); a.click(".sheet button:has-text('Create class')"); a.wait_for_selector(".sheet .alert")
    ok("end after it starts" in a.inner_text(".sheet .alert"),"class time validation"); a.click(".sheet button:has-text('Cancel')")
    cls("Kandyan dance — beginners",dow,st,en,"3000"); cls("Low country — advanced",other,"15:00","17:00","2500","40")
    ok(a.locator(".slot").count()==2,"timetable shows 2 classes")
    # students
    a.goto(B+"/classes/people")
    def stu(name,phone,classes):
        a.click("text=+ New student"); a.fill(".sheet input[name=name]",name); a.fill(".sheet input[name=parentName]","Parent of "+name.split()[0]); a.fill(".sheet input[name=parentPhone]",phone)
        a.select_option(".sheet select[name=branchId]",label="Kandy main studio")
        for c in classes: a.locator(".sheet label.check",has_text=c).locator("input").check()
        a.click(".sheet button:has-text('Add student')"); a.wait_for_url(re.compile(r"/classes/people/[0-9a-f-]{36}"),timeout=10000)
        return re.search(r"STU-\d{5}",a.inner_text(".page-head")).group(0)
    s1=stu("Hiruni Senanayake","0712223344",["beginners","advanced"]); a.goto(B+"/classes/people"); s2=stu("Sahan Kumara","0775556677",["beginners"])
    ok(s1!=s2 and s1.startswith("STU-"),f"student codes {s1} {s2}")
    a.goto(B+"/classes/cards?"+"class="+sql("select id from classes where name like 'Kandyan%'")); ok(a.locator(".ccard").count()==2,"2 class cards for the class")
    a.locator(".cards").screenshot(path="/tmp/cards.png")
    # portal: scan → auto attendance
    a.goto(B+"/classes/portal"); ready(a)
    if a.locator(".counter-bar select").count(): a.select_option(".counter-bar select",label="Kandy main studio")
    scan(a,s1); a.wait_for_selector("text=attendance marked",timeout=5000); ok(True,"scan marks attendance for the class on now")
    scan(a,s1); ok("already marked" in a.inner_text(".scan-msg"),"second scan does not double mark")
    a.locator(".lrow",has_text="beginners").last.locator("button:has-text('Take fee')").click()
    a.click("button:has-text('Save & print receipt')"); a.wait_for_selector(".receipt"); rcp=a.inner_text(".r-code").strip()
    ok(re.match(r"RCP-[2-9A-Z]{8}",rcp) is not None and "3,000" in a.inner_text(".receipt"),"fee receipt "+rcp)
    a.locator(".sheet-box").screenshot(path="/tmp/feercpt.png"); a.screenshot(path="/tmp/portal.png"); a.click(".sheet button:has-text('Done')")
    a.wait_for_timeout(3000)
    ok(sql(f"select amount_cents from fee_payments where receipt_no='{rcp}'")=="300000","fee on server")
    ok(sql("select count(*) from income_entries where source='class_fee'")=="1","fee in admin income")
    g=gw(); ok(len([x for x in g if x["path"].endswith("url-campaign")])>=2 and all(x["list"]=="94712223344" for x in g if x["path"].endswith("url-campaign")),"2 SMS sent to parent 9471…")
    ok(any("attended" in x.get("message","") for x in g) and any(rcp in x.get("message","") for x in g),"SMS texts filled from templates")
    ok(sql("select string_agg(status,',' order by kind) from sms_messages")=="sent,sent","sms log: sent")
    # offline
    A.set_offline(True); a.evaluate("window.dispatchEvent(new Event('offline'))"); a.reload(); a.wait_for_selector("text=Scan a class card",timeout=10000); a.wait_for_timeout(800)
    scan(a,s2); a.wait_for_selector("text=attendance marked",timeout=5000)
    a.locator(".lrow",has_text="beginners").last.locator("button:has-text('Take fee')").click(); a.click("button:has-text('Save & print receipt')"); a.wait_for_selector(".receipt")
    ok("saved on this device" in a.inner_text(".sheet-box"),"offline fee receipt saved on device"); a.click(".sheet button:has-text('Done')")
    ok("2 changes saved" in a.inner_text(".sync"),"offline: 2 changes waiting: "+a.inner_text(".sync"))
    # second device pays the same month for s1 while A is offline? Use B online: pays s2 same month -> conflict later
    Bc=br.new_context(bypass_csp=True, viewport={"width":1400,"height":1000}); b=Bc.new_page(); login(b); b.goto(B+"/classes/portal"); ready(b)
    if b.locator(".counter-bar select").count(): b.select_option(".counter-bar select",label="Kandy main studio")
    b.evaluate("document.querySelector('input[type=checkbox]').click()")  # turn off auto-mark
    scan(b,s2); b.locator(".lrow",has_text="beginners").last.locator("button:has-text('Take fee')").click(); b.click("button:has-text('Save & print receipt')"); b.wait_for_selector(".receipt"); b.click(".sheet button:has-text('Done')"); b.wait_for_timeout(2000)
    A.set_offline(False); a.evaluate("window.dispatchEvent(new Event('online'))"); a.wait_for_function("/Up to date/.test(document.querySelector('.sync').textContent)",timeout=15000)
    ok(sql("select count(*) from attendance")=="2","offline attendance synced")
    ok(sql(f"select count(*) from fee_payments where student_id=(select id from students where code='{s2}')")=="2","both fees for s2 recorded")
    ok(sql("select count(*) from fee_payments where sync_issue is not null")=="1","double payment flagged")
    ok("already paid" in a.inner_text(".content"),"device A shows double-payment warning")
    # live: B sees A's attendance
    b.goto(B+"/classes"); ready(b); ok("2 students marked present" in b.inner_text(".bento"),"overview: 2 present today")
    b.screenshot(path="/tmp/clsover.png")
    # attendance page + absent sms for other class
    a.goto(B+"/classes/attendance"); ok("Present" in a.inner_text(".content") and "2" in a.inner_text(".tiles"),"class-wise sheet")
    a.goto(B+"/classes/attendance?class="+sql("select id from classes where name like 'Low%'")); n_before=len(gw())
    a.click("button:has-text('SMS parents of 1 absent')"); a.wait_for_selector("text=Queued for 1 parent",timeout=8000); a.wait_for_timeout(1500)
    ok(len(gw())==n_before+1 and "did not attend" in gw()[-1]["message"],"absent SMS sent")
    a.goto(B+"/classes/attendance?tab=student&q="+s1); ok("beginners" in a.inner_text(".content"),"student-wise view")
    # reports + salaries
    a.goto(B+"/classes/reports"); t=a.inner_text(".tiles"); ok("9,000" in t,"reports collected 9,000 (incl. double)")
    a.goto(B+"/classes/salaries"); ok("6,300" in a.inner_text(".tiles"),"teacher share 70% of 9,000 = 6,300")
    a.click("button:has-text('Mark paid')"); save(a,"Save payment")
    ok(sql("select amount_cents||'/'||category from expenses where category='Teacher payments' and voided_at is null")=="630000/Teacher payments","salary saved as admin expense")
    a.screenshot(path="/tmp/salaries.png")
    # settings
    a.goto(B+"/classes/settings"); ok("Connected" in a.inner_text(".tiles"),"gateway connected")
    a.fill("input[name=to]","0779998887"); a.click("button:has-text('Send test SMS')"); a.wait_for_selector("text=Sent — check the phone",timeout=8000); ok(gw()[-1]["list"]=="94779998887","test SMS")
    a.click("button:has-text('Check balance')"); a.wait_for_selector("text=Balance: 1234.50",timeout=5000); ok(True,"balance check")
    a.screenshot(path="/tmp/smssettings.png",full_page=True)
    # void fee from student page
    a.goto(B+"/classes/people/"+sql(f"select id from students where code='{s2}'")); a.locator("tr:has-text('already paid') button:has-text('Void')").click()
    a.fill(".sheet input[name=reason]","Paid twice — refunded"); save(a,"Void payment")
    ok(sql("select count(*) from income_entries where source='class_fee' and voided_at is not null")=="1","voided fee voids its income")
    a.goto(B+"/admin/income?period=today"); ok("Class fees" in a.inner_text(".content"),"admin income shows class fees")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
