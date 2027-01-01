import re, subprocess, os
from playwright.sync_api import sync_playwright
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
def sql(q): return subprocess.run(["psql",os.environ["E2E_DATABASE_URL"],"-tAc",q],capture_output=True,text=True).stdout.strip()
def login(pg):
    pg.goto(B+"/login"); pg.fill("input[name=phone]","0771234567"); pg.fill("input[name=password]","local-test-pw"); pg.click("button[type=submit]"); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000); pg.wait_for_load_state("domcontentloaded")
def scanbox(pg, code):
    pg.fill("input[aria-label='Label code']", code); pg.press("input[aria-label='Label code']","Enter")
    pg.wait_for_function("!/Checking/.test(document.querySelector('.scan-msg').textContent)", timeout=8000); pg.wait_for_timeout(150)

with sync_playwright() as p:
    br=p.chromium.launch(); c=br.new_context(bypass_csp=True, viewport={"width":1400,"height":1000}); a=c.new_page(); login(a)

    # ---------------- make blank labels
    a.goto(B+"/pos/stock/blank-labels"); ok("How it works" in a.inner_text(".content"),"blank labels page opens")
    a.fill("input[name=count]","5"); a.click("button:has-text('Make new labels')")
    a.wait_for_selector(".made-run", timeout=8000)
    ok("Run #1 is ready" in a.inner_text(".made-run"),"run made, links to the A4 PDF shown")
    ok(sql("select string_agg(code, ',' order by code) from qr_labels where batch_no=1")=="DK-000001,DK-000002,DK-000003,DK-000004,DK-000005","codes DK-000001 to DK-000005")
    r=a.request.get(B+"/pos/stock/blank-labels/pdf?batch=1")
    body=r.body()
    ok(r.status==200 and r.headers["content-type"]=="application/pdf" and body.startswith(b"%PDF-1.4"),"A4 PDF of the run downloads")
    open("/tmp/labels-run1.pdf","wb").write(body)
    ok(b"/Count 1" in body and b"/MediaBox [0 0 595.276 841.89]" in body,"one A4 page")
    a.goto(B+"/pos/stock/blank-labels/print?batch=1"); a.wait_for_load_state("networkidle")
    ok(a.locator(".label").count()==5 and "DK-000001" in a.inner_text(".labels"),"80 mm roll still available")
    a.goto(B+"/pos/stock/blank-labels"); a.fill("input[name=count]","3"); a.click("button:has-text('Make new labels')")
    a.wait_for_selector("text=Run #2 is ready", timeout=8000)
    ok(sql("select min(code)||'-'||max(code) from qr_labels where batch_no=2")=="DK-000006-DK-000008","next run carries on the numbers, no repeats")
    a.goto(B+"/pos/stock/blank-labels"); a.fill("input[name=count]","900"); a.click("button:has-text('Make new labels')"); a.wait_for_selector(".alert")
    ok("between 1 and 500" in a.inner_text(".alert"),"too many labels refused")
    ok(a.request.get(B+"/pos/stock/blank-labels/pdf?batch=99").status==404,"unknown run has no PDF")

    # ---------------- stock in by scanning the stuck labels
    a.goto(B+"/pos/stock/in?mode=scan"); a.wait_for_load_state("networkidle")
    part1=a.locator("form.card select >> nth=1").locator("option").nth(0).inner_text()
    scanbox(a,"DK-000001"); scanbox(a,"dk-000002")
    ok("DK-000002" in a.inner_text(".scan-msg") and a.locator("button.chip").count()==2,"two labels scanned (lower case too)")
    scanbox(a,"DK-000001"); ok("already on this list" in a.inner_text(".scan-msg"),"same label twice refused")
    scanbox(a,"DK-999999"); ok("not one of our blank labels" in a.inner_text(".scan-msg"),"unknown label refused")
    a.select_option("form.card select >> nth=1", index=1); part2=a.locator("form.card select >> nth=1").input_value()
    scanbox(a,"DK-000003")
    ok(a.locator("form.card table.tbl tbody tr").count()==2,"labels grouped by piece type")
    a.select_option("select[name=branchId]", label="Kandy main studio"); a.fill("input[name=ref]","GRN-LBL-1")
    a.click("button:has-text('Stock in 3 pieces')"); a.wait_for_selector("text=3 pieces in stock", timeout=8000)
    ok(sql("select count(*) from costume_items where code in ('DK-000001','DK-000002','DK-000003') and status='in_stock'")=="3","3 pieces in stock with the label codes")
    ok(sql("select count(*) from qr_labels where code in ('DK-000001','DK-000002','DK-000003') and item_id is not null")=="3","labels linked to the pieces")
    ok(sql(f"select count(*) from costume_items i join costume_parts p on p.id=i.part_id where i.code='DK-000001' and p.name='{part1}'")=="1","piece type kept for each label")
    a.goto(B+"/pos/stock/in?mode=scan"); scanbox(a,"DK-000001")
    ok("already on a piece" in a.inner_text(".scan-msg"),"a used label cannot stock in again")

    # ---------------- the counter knows the new codes
    a.goto(B+"/pos"); a.wait_for_function("document.querySelector('.sync') && /Up to date|Offline/.test(document.querySelector('.sync').textContent)",timeout=20000)
    a.select_option(".counter-bar select",label="Kandy main studio")
    a.goto(B+"/pos/punch"); a.wait_for_timeout(1200)
    a.evaluate("document.activeElement && document.activeElement.blur()"); a.keyboard.type("DK-000004",delay=8); a.keyboard.press("Enter"); a.wait_for_timeout(300)
    ok("not on a piece yet" in a.inner_text(".scan-msg") and a.locator(".sheet:has-text('Put DK-000004 on a piece')").count()==1,"counter offers to put a free label on a piece")
    a.select_option(".sheet select >> nth=0", index=1); a.click(".sheet button:has-text('Put on piece')")
    a.wait_for_selector(".sheet",state="detached",timeout=10000); a.wait_for_timeout(1500)
    ok(sql("select count(*) from costume_items where code='DK-000004'")=="1","label put on a piece from the pop-up")
    ok("DK-000004" in a.inner_text(".content") ,"and the piece goes on the bill: "+a.inner_text(".scan-msg"))
    a.evaluate("document.activeElement && document.activeElement.blur()"); a.keyboard.type("DK-000001",delay=8); a.keyboard.press("Enter"); a.wait_for_timeout(300)
    ok("DK-000001" in a.inner_text(".scan-msg") and "not" not in a.inner_text(".scan-msg"),"counter adds a labelled piece to the bill")

    # ---------------- a lost label gets replaced
    a.goto(B+"/pos/stock/items?q=DK-000002"); a.click("tr:has-text('DK-000002') button:has-text('New label')")
    a.fill(".sheet input[name=code]","DK-000003"); a.click(".sheet button:has-text('Use this label')"); a.wait_for_selector(".sheet .alert")
    ok("not a free blank label" in a.inner_text(".sheet .alert"),"relabel refuses a used label")
    a.fill(".sheet input[name=code]","dk-000005"); a.click(".sheet button:has-text('Use this label')"); a.wait_for_selector(".sheet",state="detached",timeout=8000)
    ok(sql("select count(*) from costume_items where code='DK-000005'")=="1" and sql("select count(*) from costume_items where code='DK-000002'")=="0","piece now answers to the new label")
    ok(sql("select voided_at is not null from qr_labels where code='DK-000002'")=="t","old label voided")
    ok(sql("select count(*) from item_movements where type='relabel'")=="1","relabel in the piece's history")
    a.goto(B+"/pos/stock/in?mode=scan"); scanbox(a,"DK-000002")
    ok("can't be used again" in a.inner_text(".scan-msg"),"a replaced label cannot be reused")
    a.goto(B+"/pos/stock/blank-labels"); t=a.inner_text(".content")
    ok("#1" in t and "#2" in t,"runs listed with what is used and free")
    a.screenshot(path="/tmp/blank-runs.png")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
