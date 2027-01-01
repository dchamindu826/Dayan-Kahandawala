import re, subprocess, json
from playwright.sync_api import sync_playwright
import os
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
def sql(q): return subprocess.run(["psql",os.environ["E2E_DATABASE_URL"],"-tAc",q],capture_output=True,text=True).stdout.strip()
def login(pg):
    pg.goto(B+"/login"); pg.fill("input[name=phone]","0771234567"); pg.fill("input[name=password]","local-test-pw"); pg.click("button[type=submit]"); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000); pg.wait_for_load_state("domcontentloaded")
def ready(pg):
    pg.wait_for_function("document.querySelector('.sync') && /Up to date|Offline/.test(document.querySelector('.sync').textContent)",timeout=20000)
def scan(pg,code):
    pg.locator("h1, .page-head, .panel h2").first.click()  # blur inputs: scanner types into the page
    pg.evaluate("document.activeElement && document.activeElement.blur()")
    pg.keyboard.type(code,delay=8); pg.keyboard.press("Enter")
with sync_playwright() as p:
    br=p.chromium.launch()
    A=br.new_context(bypass_csp=True, viewport={"width":1400,"height":1000}); a=A.new_page(); login(a)
    Bc=br.new_context(bypass_csp=True, viewport={"width":1400,"height":1000}); b=Bc.new_page(); login(b)
    for pg in (a,b):
        pg.goto(B+"/pos"); ready(pg)
        pg.select_option(".counter-bar select",label="Kandy main studio")
    b.goto(B+"/pos/on-rent"); ready(b)
    # ---- issue on A with scanner + full set
    a.goto(B+"/pos/punch"); ready(a)
    scan(a,"KAN-A-HEAD-001"); ok("Added KAN-A-HEAD-001" in a.inner_text(".scan-msg"),"scanner adds piece without focus")
    scan(a,"KAN-A-HEAD-001"); ok("already on this bill" in a.inner_text(".scan-msg"),"double scan refused")
    scan(a,"NOPE-1"); ok("not in the stock list" in a.inner_text(".scan-msg"),"unknown code refused")
    a.select_option("select >> nth=1",label="Kandyan Female Costume · SET A"); a.click("button:has-text('+ Blouse')")
    a.select_option("label:has-text('Jewellery') select","")if False else None
    a.locator("label:has-text('Jewellery') select").select_option(index=1)
    ok("3 pieces" in a.inner_text(".panel >> nth=1"),"3 pieces on bill")
    a.fill("input[placeholder*='199012345678']","199012345678"); ok("New customer" in a.inner_text(".panel >> nth=2"),"new customer detected")
    a.fill("label:has-text('Name') input","Kasuni Wijesinghe"); a.fill("input[placeholder='07X XXX XXXX']","0771112233"); a.check("text=Follows our Facebook page")
    a.fill("label:has-text('Event') input","School concert")
    rent=a.input_value("label:has-text('Rent for') input"); ok(rent=="2700","suggested rent (500+300+100)*3 = 2700: "+rent)
    txt=a.inner_text(".panel >> nth=2"); ok("Facebook follower" in txt and "Welcome" in txt,"FB + welcome discounts listed")
    a.fill("label:has-text('Deposit') input","10000")
    ok("Rs. 1,200" in a.inner_text(".sum >> nth=0"),"rent payable 2700-1000-500 = 1200: "+a.inner_text(".sum >> nth=0"))
    a.click("button:has-text('Issue & print bill')"); a.wait_for_selector(".receipt",timeout=5000)
    bill=a.inner_text(".r-code").strip(); ok(re.match(r"^B-[2-9A-Z]{8}$",bill) is not None,"bill code "+bill)
    ok("PAID" in a.inner_text(".receipt") and "11,200" in a.inner_text(".receipt"),"receipt total 11,200")
    a.locator(".sheet-box").screenshot(path="/tmp/receipt.png")
    a.click(".sheet button:has-text('Done')")
    a.wait_for_timeout(2500)
    ok(sql(f"select status||'/'||net_rent_cents||'/'||deposit_cents from rentals where bill_code='{bill}'")=="open/120000/1000000","server has bill")
    ok(sql(f"select amount_cents from income_entries where source='pos_rent'")=="120000","admin income got rent")
    ok(sql("select status from costume_items where code='KAN-A-HEAD-001'")=="rented","item rented on server")
    # ---- live update on B
    b.wait_for_selector(f"text={bill}",timeout=8000); ok(True,"device B saw the bill live (no reload)")
    # ---- conflict: B offline issues KAN-A-HEAD-002, A online issues same piece
    Bc.set_offline(True); b.goto(B+"/pos/punch") if False else None
    b.evaluate("window.dispatchEvent(new Event('offline'))")
    b.click(".sh:has-text('Punch in & Out')"); b.click(".secsub a:has-text('Punch out (issue)')"); b.wait_for_selector("text=Scan pieces")
    scan(b,"KAN-A-HEAD-002"); b.fill("input[placeholder*='199012345678']","901234567V"); b.fill("label:has-text('Name') input","Offline Customer"); b.fill("label:has-text('Rent for') input","1500")
    b.click("button:has-text('Issue & print bill')")
    try: b.wait_for_selector(".receipt",timeout=4000)
    except Exception:
        print("DEBUG alert:", b.locator(".alert").all_inner_texts(), "| sync:", b.inner_text(".counter-bar"), "| msg:", b.inner_text(".scan-msg"), "| cart:", b.inner_text(".panel >> nth=1")[:200]); raise
    bill2=b.inner_text(".r-code").strip()
    ok("saved on this device" in b.inner_text(".sheet-box"),"offline bill saved on device")
    b.click(".sheet button:has-text('Done')"); ok("1 change" in b.inner_text(".sync"),"offline badge shows 1 waiting: "+b.inner_text(".sync"))
    b.reload(); b.wait_for_selector("text=Scan pieces",timeout=10000); ok(True,"page reloads offline from saved copy")
    b.wait_for_timeout(800); ok("1 change" in b.inner_text(".sync"),"outbox survives reload")
    # A issues same piece 002 online
    a.goto(B+"/pos/punch"); ready(a); scan(a,"KAN-A-HEAD-002"); a.fill("input[placeholder*='199012345678']","199012345678"); a.wait_for_timeout(300)
    a.fill("label:has-text('Rent for') input","1000"); a.click("button:has-text('Issue & print bill')"); a.wait_for_selector(".receipt"); bill3=a.inner_text(".r-code").strip(); a.click(".sheet button:has-text('Done')")
    a.wait_for_timeout(2000)
    ok(sql(f"select count(*) from rentals where bill_code='{bill3}'")=="1","A's second bill on server (known customer)")
    Bc.set_offline(False); b.evaluate("window.dispatchEvent(new Event('online'))")
    b.wait_for_function("/Up to date/.test(document.querySelector('.sync').textContent)",timeout=15000)
    ok(sql(f"select count(*) from rentals where bill_code='{bill2}'")=="1","offline bill synced to server")
    ok(sql(f"select sync_issue is not null from rentals where bill_code='{bill2}'")=="t","double-issued piece flagged")
    ok("Saved, but check" in b.inner_text(".content"),"device B shows the sync warning")
    b.screenshot(path="/tmp/conflict.png")
    ok(sql("select count(*) from customers")=="2","customers created by NIC once each")
    # ---- punch in on A: scan bill, mark all back with one damage + repair, settle
    a.goto(B+"/pos/punch?tab=in"); ready(a)
    scan(a,bill); a.wait_for_selector(f"text=Bill {bill}")
    a.click("button:has-text('remaining are back')")
    a.fill("input[aria-label='Damage amount for KAN-A-BLOUSE-001']","999999")
    ok("more than the piece is worth" in a.inner_text(".content"),"damage above piece value warns")
    a.fill("input[aria-label='Damage amount for KAN-A-BLOUSE-001']","500")
    a.click("button:has-text('Punch in 3 pieces')"); a.wait_for_timeout(200)
    ok("Write what is damaged" in a.inner_text(".scan-msg"),"damage needs a note")
    a.fill("input[aria-label='Damage note for KAN-A-BLOUSE-001']","Torn sleeve")
    a.locator("tr:has-text('KAN-A-BLOUSE-001') label:has-text('Needs repair') input").check()
    a.click("button:has-text('Punch in 3 pieces')"); a.wait_for_timeout(300)
    ok("Settle & refund Rs. 9,500" in a.inner_text(".content"),"refund preview 10000-500")
    a.click("button:has-text('Settle & refund')"); a.wait_for_selector(".receipt"); ok("REFUNDED" in a.inner_text(".receipt"),"settlement receipt")
    a.locator(".sheet-box").screenshot(path="/tmp/settle.png"); a.click(".sheet button:has-text('Done')"); a.wait_for_timeout(2500)
    ok(sql(f"select status||'/'||(settlement->>'refundCents') from rentals where bill_code='{bill}'")=="settled/950000","server settled with refund 9500")
    ok(sql("select status from costume_items where code='KAN-A-BLOUSE-001'")=="damaged","damaged piece needs repair")
    ok(sql("select status from costume_items where code='KAN-A-HEAD-001'")=="in_stock","returned piece back in stock")
    ok(sql("select amount_cents from income_entries where source='pos_damage'")=="50000","damage income 500 in admin")
    # ---- settle bill3 with the piece missing
    a.goto(B+"/pos/punch?tab=in&bill="+bill3); ready(a); a.wait_for_selector(f"text=Bill {bill3}",timeout=8000)
    a.click("button:has-text('Settle now (charge missing')"); a.click("button:has-text('Yes, settle')"); a.wait_for_selector(".receipt"); a.click(".sheet button:has-text('Done')"); a.wait_for_timeout(2500)
    ok(sql(f"select settlement->>'missingCents' from rentals where bill_code='{bill3}'")=="850000","missing charged at value 8500")
    # piece 002 is still out on bill2 (offline device), so it must stay rented, not lost
    ok(sql("select status from costume_items where code='KAN-A-HEAD-002'")=="rented","piece still out on the other bill stays rented")
    # ---- customers + points
    a.goto(B+"/pos/customers"); ready(a); a.click("text=Kasuni Wijesinghe"); t=a.inner_text(".panel >> nth=1")
    ok("Points" in t and "Welcome bonus" in t,"customer points ledger")
    a.screenshot(path="/tmp/customers.png")
    a.goto(B+"/pos/on-rent"); ready(a); a.screenshot(path="/tmp/onrent.png")
    a.goto(B+"/pos"); ready(a); a.screenshot(path="/tmp/posover.png")
    a.goto(B+"/admin/income?period=today"); ok("Costume rent" in a.inner_text(".content") and "Damages" in a.inner_text(".content"),"admin income shows POS entries")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
