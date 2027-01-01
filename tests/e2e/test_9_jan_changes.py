import re, subprocess, os, json, urllib.request, urllib.error
from playwright.sync_api import sync_playwright
import openpyxl
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
def sql(q): return subprocess.run(["psql",os.environ["E2E_DATABASE_URL"],"-tAc",q],capture_output=True,text=True).stdout.strip()
def login(pg,phone="0771234567",pw="local-test-pw"):
    pg.goto(B+"/login"); pg.wait_for_load_state("networkidle"); pg.fill("input[name=phone]",phone); pg.fill("input[name=password]",pw); pg.click("button[type=submit]"); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000)
def save(pg,btn):
    pg.click(f".sheet button:has-text('{btn}')"); pg.wait_for_selector(".sheet",state="detached",timeout=10000)
def post(path, body, key=None):
    req=urllib.request.Request(B+path, data=json.dumps(body).encode(), method="POST", headers={"Content-Type":"application/json", **({"X-Form-Key":key} if key else {})})
    try:
        with urllib.request.urlopen(req) as r: return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")

HEAD=["Timestamp","Score","NAME WITH INNITIALS OF STUDENT ශිෂ්‍යයාගේ මුලකුරු සමග නම","FULL NAME OF STUDENT ශිෂ්‍යයාගේ සම්පුර්ණ නම","CLASS DATE පන්තිය සදහා සහභාගී වන දිනය","2025 GRADE ඉගෙනුම ලබන වසර","Messege","Whatsapp Link","WhatsApp Number (Type with the country code (+94)) WhatsApp අංකය (+94 සමග ඇතුලත් කරන්න)","HOME ADDRESS ස්ථිර ලිපිනය","E-MAIL ADDRESS ඊ-මේල් ලිපිනය","TELE/MOBILE NO. දුරකතන/ජංගම","BIRTHDAY & AGE උපන් දිනය හා වයස","OCCUPATION රැකියාව","NAME & ADRESS OF SCHOOL/WORKPLACE පාසල/සේවා ස්ථානයේ නම","SUBMITTING DATE අයදුම් කල දිනය","Have you had any prior dance training ? පෙර නැටුම් පුහුණුවක් තිබේද ?","Names of Institution (s) (Name of the institution (s) where previous training has been done) ආයතනයේ නම (නම්) (පෙර පුහුණුවක් ලබා ඇතිනම් එම ආයතනයේ නම (නම්))","Are you following any dancing classes ? ඔබ දැනට නැටුම් පන්ති වලට සහභාගී වන්නේද ?","APPLING DESTRIC අයදුම් කරන දිස්ත්‍රික්කය","FATHER'S NAME පියාගේ නම","OCCUPATION","TELE/MOBILE NO.","NAME & ADDRESS OF WORKPLACE සේවා ස්ථානයේ නම සහ ලිපිනය","MOTHER'S NAME මවගේ නම","OCCUPATION","TELE/MOBILE NO.","NAME & ADDRESS OF WORKPLACE"]
def row(i, name, full, wa, mother_tel):
    return ["2026/12/2%d 10:00:00"%i,"",name,full,"Saturday","Grade 6","Hello","", wa,"12 Temple Rd, Kandy","kid%d@example.com"%i,"","12 years","Student","Kandy Girls School","2026-12-2%d"%i,"Yes","Nritya Academy","No","Kandy","S. Perera","Teacher","0779990001","Kandy School","R. Perera","Nurse",mother_tel,"Kandy Hospital"]

with sync_playwright() as p:
    br=p.chromium.launch(); c=br.new_context(bypass_csp=True, viewport={"width":1400,"height":1000}); a=c.new_page(); login(a)

    # ---------------- 1. temp password: admin makes a user, the user signs in with it (pasted with a space) and sets their own
    a.goto(B+"/admin/users"); a.click("text=+ Add user"); a.fill(".sheet input[name=name]","Sanduni Desk"); a.fill(".sheet input[name=phone]","0775550101")
    a.select_option(".sheet select[name=roleId]", index=1); a.click(".sheet button.btn:not(.ghost)"); a.wait_for_selector("text=One-time password", timeout=8000)
    pw=re.search(r"\b[a-z]+-\d{4}-[a-z]+\b", a.inner_text(".sheet")).group(0)
    b=br.new_context(bypass_csp=True).new_page()
    b.goto(B+"/login"); b.wait_for_load_state("networkidle"); b.fill("input[name=phone]","0775550101"); b.fill("input[name=password]"," "+pw+" \n"[:-1]); b.click("button[type=submit]")
    b.wait_for_url(re.compile(r".*/account/password"), timeout=8000)
    ok("Set your own password" in b.inner_text("body"),"temp password signs in (even with a stray space) and asks for a new one")
    ok(b.locator(".login-glass").count()==1,"set-password page uses the glass card")
    b.fill("input[name=current]",pw); b.fill("input[name=next]","Sanduni-2027"); b.fill("input[name=confirm]","Sanduni-2027"); b.click("button:has-text('Save password')")
    b.wait_for_url(lambda u: "/account/password" not in u and "/login" not in u, timeout=10000)
    ok(sql("select must_change_password from users where phone='0775550101'")=="f","new password saved, user lands in their system")
    b.context.close()

    # ---------------- 2. sync card at the top, not in the sidebar
    a.goto(B+"/pos"); a.wait_for_function("document.querySelector('.sync') && /Up to date|Offline/.test(document.querySelector('.sync').textContent)",timeout=20000)
    ok(a.locator(".content .topbar .counter-bar").count()==1 and a.locator(".side .counter-bar").count()==0,"branch and sync card sits at the top of the page")
    ok(a.locator(".topbar button:has-text('Sync now')").count()==1,"sync now button in the top card")
    a.screenshot(path="/tmp/topbar.png")

    # ---------------- 3. stock hub: search, delete, new piece with scanned labels
    a.goto(B+"/pos/stock"); cat=a.locator("section h2").first.inner_text()
    a.click("text=+ New category"); a.fill(".sheet input[name=name]","Temp Delete Me"); a.fill(".sheet input[name=code]","TDM"); save(a,"Save category")
    a.fill("input[aria-label='Search stock']","temp delete"); a.click("form.stock-search button:has-text('Search')"); a.wait_for_url(re.compile(r".*q=temp"))
    ok(a.locator("section h2").count()==1 and "Temp Delete Me" in a.inner_text(".content"),"search finds the category by name")
    a.click("section:has-text('Temp Delete Me') button:has-text('Delete')"); a.click(".sheet button:has-text('Delete category')"); a.wait_for_selector(".sheet",state="detached",timeout=8000)
    ok(sql("select count(*) from costume_categories where code='TDM'")=="0","empty category deleted")
    a.goto(B+"/pos/stock"); a.click(f"section:has-text('{cat}') button:has-text('Delete') >> nth=0"); a.click(".sheet button:has-text('Delete category')"); a.wait_for_selector(".sheet .alert")
    ok("can't be deleted" in a.inner_text(".sheet .alert"),"a category with stocked pieces is kept")
    a.keyboard.press("Escape")
    # new labels, then a new piece type with two of them scanned in the same form
    a.goto(B+"/pos/stock/blank-labels"); a.fill("input[name=count]","4"); a.click("button:has-text('Make new labels')"); a.wait_for_selector(".made-run")
    free=sql("select string_agg(code, ',' order by code) from qr_labels where item_id is null and voided_at is null").split(",")
    setid=sql("select id from costume_sets order by created_at limit 1")
    a.goto(B+f"/pos/stock/sets/{setid}"); a.click("button:has-text('+ Add piece')")
    a.fill(".sheet input[name=name]","Waist belt"); a.fill(".sheet input[name=code]","BELT")
    a.click(".sheet .label-scan-head")
    for code in free[:2]:
        a.fill(".sheet input[aria-label='Label code']",code); a.press(".sheet input[aria-label='Label code']","Enter"); a.wait_for_selector(f".sheet .code-chips :text('{code}')", timeout=8000)
    a.fill(".sheet input[aria-label='Label code']","DK-999999"); a.press(".sheet input[aria-label='Label code']","Enter"); a.wait_for_timeout(700)
    ok("not one of our blank labels" in a.inner_text(".sheet .label-scan"),"unknown label refused in the new-piece form")
    if a.locator(".sheet select[name=branchId]").count(): a.select_option(".sheet select[name=branchId]", label="Kandy main studio")
    a.fill(".sheet input[name=labelCost]","1500"); save(a,"Add piece")
    ok(sql(f"select count(*) from costume_items i join costume_parts p on p.id=i.part_id where p.name='Waist belt' and i.code in ('{free[0]}','{free[1]}')")=="2","new piece type saved with its two labelled pieces in stock")
    # delete a piece type: refused with stock, allowed without
    a.goto(B+f"/pos/stock/sets/{setid}"); a.click("tr:has-text('Waist belt') button:has-text('Delete')"); a.click(".sheet button:has-text('Delete piece type')"); a.wait_for_selector(".sheet .alert")
    ok("Retire the pieces" in a.inner_text(".sheet .alert"),"piece type with stock is not deleted")
    a.keyboard.press("Escape"); a.click("button:has-text('+ Add piece')"); a.fill(".sheet input[name=name]","Spare ribbon"); a.fill(".sheet input[name=code]","RIB"); save(a,"Add piece")
    a.click("tr:has-text('Spare ribbon') button:has-text('Delete')"); a.click(".sheet button:has-text('Delete piece type')"); a.wait_for_selector(".sheet",state="detached",timeout=8000)
    ok(sql("select count(*) from costume_parts where name='Spare ribbon'")=="0","empty piece type deleted")
    # scanning a free label on the stock hub opens the pop-up
    a.goto(B+"/pos/stock"); a.wait_for_load_state("networkidle")
    a.evaluate("document.activeElement && document.activeElement.blur()"); a.keyboard.type(free[2],delay=8); a.keyboard.press("Enter")
    a.wait_for_selector(f".sheet:has-text('Put {free[2]} on a piece')", timeout=10000)
    ok(True,"scanning a free label in the stock hub opens the put-on-a-piece pop-up")
    a.select_option(".sheet select >> nth=0", index=1)
    if a.locator(".sheet select").count()>1: a.select_option(".sheet select >> nth=1", label="Kandy main studio")
    a.click(".sheet button:has-text('Put on piece')"); a.wait_for_selector(".sheet",state="detached",timeout=10000)
    ok(sql(f"select count(*) from costume_items where code='{free[2]}'")=="1","label allocated from the stock hub")

    # ---------------- 4. student QR sheets: no student twice
    waiting=int(sql("select count(*) from students where active and qr_sheet_no is null"))
    a.goto(B+"/classes/cards/qr"); a.click("button:has-text('Make sheet of')"); a.wait_for_selector(".made-run", timeout=8000)
    ok(sql("select count(*) from students where qr_sheet_no=1")==str(waiting) and waiting>0,f"sheet #1 has all {waiting} students not printed before")
    r=a.request.get(B+"/classes/cards/qr/pdf?sheet=1"); body=r.body(); open("/tmp/class-qr-1.pdf","wb").write(body)
    ok(r.status==200 and body.startswith(b"%PDF"),"student QR sheet PDF")
    a.goto(B+"/classes/cards/qr"); ok(a.locator("button:has-text('Nothing new to print')").count()==1,"nothing new until a student is added")

    # ---------------- 5. registrations: Google Form link, Excel upload, CSV, edit and add as students
    a.goto(B+"/classes/registrations"); ok("The inbox is empty" in a.inner_text(".content"),"registrations inbox opens")
    a.click("text=Connect Google Form"); a.click(".sheet button:has-text('Make link key and script')"); a.wait_for_selector(".sheet textarea")
    script=a.input_value(".sheet textarea"); key=re.search(r'const KEY = "([^"]+)"', script).group(1); endpoint=re.search(r'const ENDPOINT = "([^"]+)"', script).group(1)
    ok(endpoint.endswith("/api/registrations/form") and "onFormSubmit" in script and "sendAllPastAnswers" in script,"script with endpoint and key to paste in the response sheet")
    a.keyboard.press("Escape")
    st,res=post("/api/registrations/form",{"headers":HEAD,"values":row(1,"K. Perera","Kavindi Perera","+94 77 111 2233","0712220001")},"wrong-key-wrong-key-wrong")
    ok(st==401,"form endpoint refuses a wrong key")
    st,res=post("/api/registrations/form",{"headers":HEAD,"values":row(1,"K. Perera","Kavindi Perera","+94 77 111 2233","0712220001")},key)
    ok(st==200 and res.get("added")==1,"a new form answer lands in the inbox")
    st,res=post("/api/registrations/form",{"headers":HEAD,"rows":[row(1,"K. Perera","Kavindi Perera","+94 77 111 2233","0712220001"),row(2,"N. Silva","Nethmi Silva","+94 77 111 2244","0712220002")]},key)
    ok(st==200 and res.get("added")==1 and res.get("skipped")==1,"sending past answers again skips the ones already in")
    ok(sql("select data->>'motherPhone' from registrations where data->>'name'='K. Perera'")=="0712220001" and sql("select data->>'fatherJob' from registrations where data->>'name'='K. Perera'")=="Teacher","repeated columns go to the father and the mother")
    # Excel upload (same person as a form answer is skipped)
    wb=openpyxl.Workbook(); ws=wb.active; ws.append(HEAD); ws.append(row(2,"N. Silva","Nethmi Silva","+94 77 111 2244","0712220002")); ws.append(row(3,"A. Fernando","Amaya Fernando","+94 77 111 2255","0712220003")); ws.append(row(4,"D. Jay","Dinithi Jayasinghe","+94 77 111 2266","0000")); ws.append([""]*len(HEAD)); wb.save("/tmp/regs.xlsx")
    a.goto(B+"/classes/registrations"); a.click("text=Upload Excel / CSV"); a.set_input_files(".sheet input[type=file]","/tmp/regs.xlsx"); a.click(".sheet button:has-text('Upload to inbox')"); a.wait_for_selector(".sheet .alert.ok", timeout=10000)
    ok("2 added" in a.inner_text(".sheet .alert"),"Excel upload adds the new rows, skips the one already in: "+a.inner_text(".sheet .alert"))
    a.keyboard.press("Escape")
    import csv
    with open("/tmp/regs.csv","w",newline="",encoding="utf-8") as f: w=csv.writer(f); w.writerow(HEAD); w.writerow(row(5,"M. Dias","Minuli Dias","0771112277","0712220005"))
    a.click("text=Upload Excel / CSV"); a.set_input_files(".sheet input[type=file]","/tmp/regs.csv"); a.click(".sheet button:has-text('Upload to inbox')"); a.wait_for_selector(".sheet .alert.ok", timeout=10000)
    ok("1 added" in a.inner_text(".sheet .alert"),"CSV upload works too")
    a.keyboard.press("Escape"); a.goto(B+"/classes/registrations"); a.wait_for_selector(".reg-table")
    ok(a.locator(".reg-table tbody tr:not(.reg-note):not(.reg-more)").count()==5,"five registrations in the editable table")
    # edit cells, pick branch and class, save, then add ticked as students
    rowsel="tr:has(input[value='A. Fernando'])"
    a.fill(f"{rowsel} input[aria-label='Grade / year']","Grade 7")
    a.select_option(f"{rowsel} select[aria-label='Branch']", label="Kandy main studio")
    a.select_option(f"{rowsel} select[aria-label='Class']", index=1)
    a.click(f"{rowsel} button:has-text('More')"); a.fill(".reg-more input >> nth=1","amaya@example.com")
    a.click("button:has-text('Save changes')"); a.wait_for_selector(".alert.ok", timeout=8000)
    ok(sql("select (data->>'grade')||'|'||(data->>'email') from registrations where data->>'name'='A. Fernando'")=="Grade 7|amaya@example.com" and sql("select branch_id is not null and class_id is not null from registrations where data->>'name'='A. Fernando'")=="t","edits, branch and class saved")
    a.check(f"{rowsel} input[type=checkbox]")
    bad="tr:has(input[value='D. Jay'])"
    a.select_option(f"{bad} select[aria-label='Branch']", label="Kandy main studio"); a.fill(f"{bad} input[aria-label='Parent mobile (SMS)']","12345"); a.check(f"{bad} input[type=checkbox]")
    a.check("tr:has(input[value='M. Dias']) input[type=checkbox]")
    a.click("button:has-text('as students')"); a.wait_for_function("/added as student|None were added/.test(document.querySelector('.reg-bar + .alert')?.textContent || '')", timeout=15000)
    t=a.inner_text(".reg-bar + .alert")
    ok("added as student" in t and "need fixing" in t,"ticked rows added; a bad one is kept with the reason: "+t)
    ok("Sri Lankan mobile" in a.inner_text(".reg-table"),"the bad row says what to fix")
    ok(sql("select count(*) from students where name='A. Fernando' and grade='Grade 7' and email='amaya@example.com' and full_name='Amaya Fernando' and parent_phone='0712220003'")=="1","student made with the form details")
    ok(sql("select details->>'Father''s name' from students where name='A. Fernando'")=="S. Perera","other answers kept on the student")
    ok(sql("select count(*) from enrolments e join students s on s.id=e.student_id where s.name='A. Fernando'")=="1","enrolled in the picked class")
    ok("Pick the branch" in a.inner_text(".reg-table"),"row without a branch is asked for one")
    ok(sql("select status from registrations where data->>'name'='A. Fernando'")=="saved","registration moved to Added")
    # move out and back
    a.goto(B+"/classes/registrations"); a.check("tr:has(input[value='N. Silva']) input[type=checkbox]"); a.click("button:has-text('Move out')"); a.wait_for_timeout(1500)
    ok(sql("select status from registrations where data->>'name'='N. Silva'")=="dismissed" and sql("select status from registrations where data->>'name'='M. Dias'")=="new","only the ticked one moved out of the inbox")
    a.goto(B+"/classes/registrations?tab=saved"); ok("A. Fernando" in a.inner_text(".reg-table") and "STU-" in a.inner_text(".reg-table"),"added tab shows the student code")
    a.screenshot(path="/tmp/regs-saved.png")
    a.goto(B+"/classes/registrations"); a.screenshot(path="/tmp/regs-inbox.png", full_page=True)
    # the new student is waiting for the next QR sheet, never the old ones again
    a.goto(B+"/classes/cards/qr"); a.click("button:has-text('Make sheet of')"); a.wait_for_selector(".made-run", timeout=8000)
    ok(sql("select count(*) from students where qr_sheet_no=2")==sql("select count(*) from registrations where status='saved'") and sql("select count(*) from students where qr_sheet_no=1")==str(waiting),"sheet #2 has only the new students")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
