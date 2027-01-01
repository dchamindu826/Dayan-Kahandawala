import re, datetime
from playwright.sync_api import sync_playwright
import os
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
today=(datetime.datetime.now(datetime.UTC).replace(tzinfo=None)+datetime.timedelta(hours=5,minutes=30)).date()
d=lambda n:(today-datetime.timedelta(days=n)).isoformat()
def login(pg,phone,pw):
    pg.goto(B+"/login"); pg.fill("input[name=phone]",phone); pg.fill("input[name=password]",pw); pg.click("button[type=submit]"); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000); pg.wait_for_load_state("domcontentloaded")
def sheet_save(pg,btn):
    pg.click(f".sheet button:has-text('{btn}')"); pg.wait_for_selector(".sheet",state="detached",timeout=8000)
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_context(bypass_csp=True, viewport={"width":1360,"height":900}).new_page()
    login(pg,"0771234567","local-test-pw")
    # second branch
    pg.goto(B+"/admin/branches"); pg.click("text=+ Add branch"); pg.fill(".sheet input[name=name]","Colombo branch"); sheet_save(pg,"Save branch")
    # incomes
    pg.goto(B+"/admin/income"); ok(pg.locator(".snav >> text=Reports").count()==1,"Money menu present")
    def add_income(date,branch,desc,amt,method="cash"):
        pg.click("text=+ Add income"); pg.fill(".sheet input[name=entryDate]",date); pg.select_option(".sheet select[name=branchId]",label=branch)
        pg.fill(".sheet input[name=description]",desc); pg.fill(".sheet input[name=amount]",amt); pg.select_option(".sheet select[name=method]",method); sheet_save(pg,"Save income")
    pg.click("text=+ Add income"); pg.click(".sheet button:has-text('Save income')"); pg.wait_for_selector(".sheet .alert")
    ok("Pick a branch" in pg.inner_text(".sheet .alert") or "Say what" in pg.inner_text(".sheet .alert"),"income validation shown")
    pg.click(".sheet button:has-text('Cancel')")
    add_income(d(0),"Kandy main studio","Perahera performance fee","25,000")
    add_income(d(1),"Colombo branch","Wedding dance booking","18000.50","bank")
    add_income(d(2),"Kandy main studio","Entered twice","5000")
    def add_exp(date,branch,cat,to,amt):
        pg.click("text=+ Add expense"); pg.fill(".sheet input[name=entryDate]",date); pg.select_option(".sheet select[name=branchId]",label=branch)
        pg.fill(".sheet input[name=category]",cat); pg.fill(".sheet input[name=paidTo]",to); pg.fill(".sheet input[name=amount]",amt); sheet_save(pg,"Save expense")
    pg.goto(B+"/admin/expenses")
    add_exp(d(0),"Kandy main studio","Electricity","CEB","7,450")
    add_exp(d(1),"Colombo branch","Rent","Landlord","30000")
    add_exp(d(0),"Kandy main studio","Costume repairs & cleaning","Tailor","2500")
    # void
    pg.goto(B+"/admin/income?period=week")
    row=pg.locator("tr",has_text="Entered twice"); row.locator("button:has-text('Void')").click()
    pg.fill(".sheet input[name=reason]","Entered twice by mistake"); sheet_save(pg,"Void entry")
    ok(pg.locator("tr.voided",has_text="Entered twice").count()==1,"voided income shown crossed out")
    t=pg.inner_text(".tiles .tile >> nth=0"); ok("43,000.5" in t,"income total excludes voided (Rs. 43,000.50): "+t.replace("\n"," "))
    # reports
    pg.goto(B+"/admin/reports?period=week")
    tiles=pg.inner_text(".tiles"); ok("43,000.5" in tiles and "39,950" in tiles and "3,050.5" in tiles,"report tiles income/expenses/net")
    pg.hover(".col >> nth=6"); ok(pg.locator(".tip").count()==1,"chart hover tooltip")
    pg.screenshot(path="/tmp/reports.png",full_page=True)
    pg.click("text=Show as table"); ok(pg.locator(".mchart table tbody tr").count()==7,"chart table view 7 days")
    # branch filter
    pg.select_option(".filters select.branch",label="Colombo branch"); pg.wait_for_url(re.compile("branch="))
    pg.wait_for_load_state("networkidle"); tiles=pg.inner_text(".tiles")
    ok("18,000.5" in tiles and "30,000" in tiles,"branch filter Colombo")
    # custom range
    pg.goto(B+f"/admin/reports?period=custom&from={d(0)}&to={d(0)}")
    ok("25,000" in pg.inner_text(".tiles") and "9,950" in pg.inner_text(".tiles"),"custom range today only")
    # csv
    with pg.expect_download() as dl: pg.goto(B+"/admin/reports?period=week"); pg.click("text=Download CSV")
    csv=open(dl.value.path(),encoding="utf-8-sig").read()
    ok(csv.count("\n")==6 and "Entered twice" not in csv and '"-30000.00"' not in csv and "'-30000.00" in csv,"CSV 5 rows, voided excluded, formula-safe")
    pg.goto(B+"/admin"); ok("Net profit" in pg.inner_text(".content") and "Six months of income and expenses" in pg.inner_text(".content"),"overview money numbers and 6-month chart")
    pg.screenshot(path="/tmp/overview.png")
    # restricted accountant for Colombo branch
    pg.goto(B+"/admin/users"); pg.click("text=+ Add user"); pg.fill(".sheet input[name=name]","Saman Accountant"); pg.fill(".sheet input[name=phone]","0761112222")
    pg.select_option(".sheet select[name=roleId]",label="Accountant"); pg.locator(".sheet label.check",has_text="Colombo branch").locator("input").check()
    pg.click(".sheet button:has-text('Create user')"); pg.wait_for_selector(".sheet .alert.ok"); temp=pg.inner_text(".sheet div[style*='dashed']").strip()
    ctx=br.new_context(bypass_csp=True); a=ctx.new_page()
    login(a,"0761112222",temp); a.fill("input[name=current]",temp); a.fill("input[name=next]","saman-acc-2026"); a.fill("input[name=confirm]","saman-acc-2026"); a.click("button:has-text('Save password')"); a.wait_for_url(re.compile(r"/admin$"))
    ok(a.url.endswith("/admin"),"accountant (admin+classes perms) lands on the Admin panel")
    a.goto(B+"/admin/reports?period=week"); tiles=a.inner_text(".tiles")
    ok("18,000.5" in tiles and "25,000" not in tiles,"accountant only sees own branch")
    a.goto(B+"/admin/users"); ok("/forbidden" in a.url,"accountant blocked from users")
    a.goto(B+"/admin/expenses"); a.click("text=+ Add expense"); opts=a.locator(".sheet select[name=branchId] option").all_inner_texts()
    ok("Kandy main studio" not in opts,"accountant can only pick own branch")
    # POS user
    c2=br.new_context(bypass_csp=True); n=c2.new_page(); login(n,"0715551234","nimali-pos-2026"); n.goto(B+"/admin/reports"); ok(n.url.endswith("/pos"),"POS user can't open reports")
    r=n.request.get(B+"/admin/reports/export"); ok(r.status in (403,200) and "Date" not in r.text(),"export blocked for POS user")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
