import re
from playwright.sync_api import sync_playwright
import os
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
def login(pg):
    pg.goto(B+"/login"); pg.fill("input[name=phone]","0771234567"); pg.fill("input[name=password]","local-test-pw"); pg.click("button[type=submit]"); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000); pg.wait_for_load_state("domcontentloaded")
def save(pg,btn):
    pg.click(f".sheet button:has-text('{btn}')"); pg.wait_for_selector(".sheet",state="detached",timeout=10000)
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_context(bypass_csp=True, viewport={"width":1400,"height":950}).new_page()
    login(pg)
    pg.goto(B+"/pos/stock"); ok("Start with a category" in pg.inner_text(".content"),"empty stock hub")
    pg.click("text=+ New category"); pg.fill(".sheet input[name=name]","Kandyan Female Costume"); pg.fill(".sheet input[name=code]","kan"); save(pg,"Save category")
    pg.click("text=+ New set"); pg.fill(".sheet input[name=name]","SET A"); pg.fill(".sheet input[name=code]","A"); pg.fill(".sheet input[name=description]","Teal & gold saree drape, pearl trim")
    pg.set_input_files(".sheet input[type=file]",os.path.join(os.path.dirname(__file__),"fixtures","costume.jpg")); pg.wait_for_selector(".sheet .photo-in img",timeout=15000)
    pg.click(".sheet button:has-text('Create set')"); pg.wait_for_url(re.compile(r"/pos/stock/sets/"),timeout=15000)
    ok(pg.locator(".set-photo").evaluate("e=>e.tagName")=="IMG","set photo uploaded and shown")
    def part(name,code,value,rent,qty="1",kind=None):
        pg.click("text=+ Add piece"); pg.fill(".sheet input[name=name]",name); pg.fill(".sheet input[name=code]",code)
        pg.fill(".sheet input[name=qtyPerSet]",qty); pg.fill(".sheet input[name=valueCents]",value); pg.fill(".sheet input[name=rentPerDayCents]",rent)
        if kind: pg.select_option(".sheet select[name=kind]",kind)
        save(pg,"Add piece")
    part("Headpiece (crown)","HEAD","8500","500",kind="jewellery"); part("Blouse","BLOUSE","6000","300"); part("Arm band","ARM","1200","100",qty="2",kind="jewellery")
    ok(pg.locator("table.tbl tbody tr").count()==3,"3 pieces in set")
    pg.click("text=Stock in"); pg.wait_for_url(re.compile("/stock/in"))
    pg.fill("input[placeholder='e.g. 6']","2"); pg.select_option("select[name=branchId]",label="Kandy main studio"); pg.fill("input[name=ref]","GRN-001"); pg.fill("input[name=supplier]","Tailor Nimal")
    ok("8 pieces" in pg.inner_text("form.card"),"quick fill 2 sets = 8 pieces")
    pg.click("button:has-text('Stock in & print')"); pg.wait_for_url(re.compile("/stock/labels"),timeout=15000)
    ok(pg.locator(".label").count()==8,"8 labels")
    ok("KAN-A-ARM-004" in pg.inner_text(".labels"),"label codes numbered")
    pg.screenshot(path="/tmp/labels.png")
    # jewellery pool
    pg.goto(B+"/pos/stock"); pg.click("text=+ Jewellery type"); pg.fill(".sheet input[name=name]","Earrings (gold)"); pg.fill(".sheet input[name=code]","EAR"); pg.fill(".sheet input[name=valueCents]","1500"); pg.fill(".sheet input[name=rentPerDayCents]","100"); save(pg,"Add piece")
    pg.goto(B+"/pos/stock/in"); pg.select_option("form.card select >> nth=0",label="Jewellery pool")
    pg.fill("input[aria-label='Earrings (gold) quantity']","3"); pg.select_option("select[name=branchId]",label="Kandy main studio"); pg.click("button:has-text('Stock in & print')"); pg.wait_for_url(re.compile("/stock/labels"))
    ok(pg.locator(".label").count()==3,"3 jewellery labels")
    pg.goto(B+"/pos/stock"); ok("2 full sets ready" in pg.inner_text(".set-grid").replace("\n"," "),"hub shows 2 full sets ready")
    pg.screenshot(path="/tmp/hub.png",full_page=True)
    # code lock
    pg.goto(B+"/pos/stock"); pg.locator("section").first.locator("button:has-text('Edit')").click(); pg.fill(".sheet input[name=code]","KND"); pg.click(".sheet button:has-text('Save category')"); pg.wait_for_selector(".sheet .alert")
    ok("can't change" in pg.inner_text(".sheet .alert"),"code locked once labels exist")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
