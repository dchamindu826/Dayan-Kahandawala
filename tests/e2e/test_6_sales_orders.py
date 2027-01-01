import re, subprocess, os, json
from playwright.sync_api import sync_playwright
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
def sql(q): return subprocess.run(["psql",os.environ["E2E_DATABASE_URL"],"-tAc",q],capture_output=True,text=True).stdout.strip()
def login(pg):
    pg.goto(B+"/login"); pg.fill("input[name=phone]","0771234567"); pg.fill("input[name=password]","local-test-pw"); pg.click("button[type=submit]"); pg.wait_for_url(lambda u: "/login" not in u, timeout=15000); pg.wait_for_load_state("domcontentloaded")
def ready(pg):
    pg.wait_for_function("document.querySelector('.sync') && /Up to date|Offline/.test(document.querySelector('.sync').textContent)",timeout=20000)
def synced(pg):
    pg.wait_for_function("/Up to date/.test(document.querySelector('.sync').textContent)",timeout=15000)
def scan(pg,code):
    pg.evaluate("document.activeElement && document.activeElement.blur()")
    pg.keyboard.type(code,delay=8); pg.keyboard.press("Enter")
def save(pg,label):
    pg.click(f".sheet button:has-text('{label}')"); pg.wait_for_selector(".sheet",state="detached",timeout=8000); pg.wait_for_load_state("networkidle")

with sync_playwright() as p:
    br=p.chromium.launch()
    C=br.new_context(bypass_csp=True, viewport={"width":1400,"height":1000}); a=C.new_page(); login(a)
    a.goto(B+"/pos"); ready(a); a.select_option(".counter-bar select",label="Kandy main studio")

    # ---------------- sale products
    a.goto(B+"/pos/stock/products"); a.click("text=+ Add product")
    a.fill(".sheet input[name=name]","Ankle bells (pair)"); a.fill(".sheet input[name=code]","bell1"); a.fill(".sheet input[name=price]","1500"); a.fill(".sheet input[name=lowAt]","2"); a.fill(".sheet input[name=openingQty]","5")
    save(a,"Add product")
    ok(sql("select code||'/'||price_cents||'/'||stock_qty from products")=="BELL1/150000/5","product saved with opening stock")
    a.click("tr:has-text('Ankle bells') button:has-text('Stock')"); a.fill(".sheet input[name=qty]","3"); save(a,"Save")
    ok(sql("select stock_qty from products")=="8","stock in adds 3")
    a.click("tr:has-text('Ankle bells') button:has-text('Stock')"); a.check(".sheet input[value=adjust]"); a.fill(".sheet input[name=qty]","-1"); a.click(".sheet button:has-text('Save')"); a.wait_for_selector(".sheet .alert")
    ok("Say why" in a.inner_text(".sheet .alert"),"count correction needs a reason"); a.keyboard.press("Escape")
    a.click("text=+ Add product"); a.fill(".sheet input[name=name]","Dup"); a.fill(".sheet input[name=code]","BELL1"); a.fill(".sheet input[name=price]","10"); a.click(".sheet button:has-text('Add product')"); a.wait_for_selector(".sheet .alert")
    ok("already uses that code" in a.inner_text(".sheet .alert"),"duplicate product code refused"); a.keyboard.press("Escape")

    # ---------------- sell: rent-stock piece + product x2 + custom, with discount
    piece=sql("select code from costume_items where status='in_stock' and code like 'KAN-%' order by code limit 1")
    value=int(sql(f"select coalesce(nullif(p.value_cents,0),i.cost_cents) from costume_items i join costume_parts p on p.id=i.part_id where i.code='{piece}'"))
    a.goto(B+"/pos/sell"); ready(a)
    scan(a,piece); ok(f"Added {piece}" in a.inner_text(".scan-msg"),"sell: scan adds a rent-stock piece")
    scan(a,"BELL1"); scan(a,"bell1"); ok(a.input_value("input[aria-label='Quantity of Ankle bells (pair)']")=="2","product scanned twice is qty 2")
    scan(a,piece); ok("already on this sale" in a.inner_text(".scan-msg"),"same piece twice refused")
    a.fill("input[aria-label='Custom item']","Hand-made flower clip"); a.fill("input[aria-label='Unit price']","800"); a.click(".panel button:has-text('Add') >> nth=1")
    a.fill("label:has-text('Buyer name') input","Sanduni Perera"); a.fill("label:has-text('Discount') input","300")
    total=value+300000+80000-30000
    ok(f"{total//100:,}" in a.inner_text(".sum.big"),f"sale total {total//100}: "+a.inner_text(".sum.big"))
    a.click("button:has-text('Complete sale')"); a.wait_for_selector(".receipt",timeout=5000)
    code=a.inner_text(".r-code").strip(); ok(re.match(r"^S-[2-9A-Z]{8}$",code) is not None,"sale code "+code)
    ok("SALE RECEIPT" in a.inner_text(".receipt") and "Sanduni" in a.inner_text(".receipt"),"sale receipt")
    a.locator(".sheet-box").screenshot(path="/tmp/sale-receipt.png")
    a.click(".sheet button:has-text('Done')"); synced(a); a.wait_for_timeout(800)
    ok(sql(f"select total_cents||'/'||discount_cents from sales where code='{code}'")==f"{total}/30000","server sale total and discount")
    ok(sql(f"select status from costume_items where code='{piece}'")=="sold","sold piece leaves stock")
    ok(sql("select stock_qty from products")=="6","product stock 8-2")
    ok(sql(f"select amount_cents from income_entries where source='pos_sale' and ref_type='sale'")==str(total),"sale in admin income")
    scan(a,piece); ok("already sold" in a.inner_text(".scan-msg"),"sold piece cannot be sold again")
    a.screenshot(path="/tmp/sell.png")

    # ---------------- offline sale syncs
    C.set_offline(True); a.evaluate("window.dispatchEvent(new Event('offline'))"); a.wait_for_timeout(300)
    a.click("button.prod-tile:has-text('Ankle bells')"); a.click("button:has-text('Complete sale')"); a.wait_for_selector(".receipt")
    ok("saved on this device" in a.inner_text(".sheet-box"),"offline sale saved on device"); code2=a.inner_text(".r-code").strip(); a.click(".sheet button:has-text('Done')")
    C.set_offline(False); a.evaluate("window.dispatchEvent(new Event('online'))"); synced(a)
    ok(sql(f"select count(*) from sales where code='{code2}'")=="1","offline sale reached the server")
    ok(sql("select stock_qty from products")=="5","stock 6-1 after offline sale")
    # resending the same op is harmless
    op=sql(f"select json_build_object('id',id,'deviceId',device_id,'madeAt',made_at,'type',type,'payload',payload) from sync_ops where type='sale.create' order by received_at desc limit 1")
    r=a.evaluate("async (op) => (await fetch('/api/pos/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ops:[op]})})).json()", json.loads(op))
    ok(r["results"][0]["status"] in ("applied","warning") and sql("select stock_qty from products")=="5","resent sale is not counted twice")
    # a sale for a branch that does not exist is refused
    bad={"id":"11111111-1111-4111-8111-111111111111","deviceId":"test-dev","madeAt":"2026-01-01T00:00:00Z","type":"sale.create","payload":{"id":"22222222-2222-4222-8222-222222222222","branchId":"33333333-3333-4333-8333-333333333333","lines":[{"kind":"custom","description":"x item","qty":1,"unitCents":100}],"discountCents":0,"method":"cash","soldAt":"2026-01-01T00:00:00Z"}}
    r=a.evaluate("async (op) => (await fetch('/api/pos/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ops:[op]})})).json()", bad)
    ok(r["results"][0]["status"]=="rejected","sale for an unknown branch refused")
    free=sql("select id from products limit 1")
    zero={"id":"44444444-4444-4444-8444-444444444444","deviceId":"test-dev","madeAt":"2026-01-01T00:00:00Z","type":"sale.create","payload":{"id":"55555555-5555-4555-8555-555555555555","branchId":None,"lines":[{"kind":"product","productId":free,"description":"Ankle bells","qty":1,"unitCents":0}],"discountCents":0,"method":"cash","soldAt":"2026-01-01T00:00:00Z"}}
    r=a.evaluate("async (op) => (await fetch('/api/pos/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ops:[op]})})).json()", zero)
    ok(r["results"][0]["status"]=="rejected" and "price" in r["results"][0].get("message",""),"a zero-price sale line is refused")
    st=a.evaluate("async () => (await fetch('/api/pos/push',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ops:[],pad:'x'.repeat(2500000)})})).status")
    ok(st==413,"oversized push refused with 413")

    # ---------------- cancel the first sale
    a.goto(B+"/pos/sales"); a.click(f"tr:has-text('{code}') button:has-text('Cancel')"); a.fill(".sheet input[name=reason]","Wrong size"); save(a,"Cancel sale")
    ok(sql(f"select voided_at is not null from sales where code='{code}'")=="t","sale cancelled")
    ok(sql(f"select status from costume_items where code='{piece}'")=="in_stock","cancelled sale puts the piece back")
    ok(sql("select stock_qty from products")=="7","cancelled sale puts products back")
    ok(sql(f"select voided_at is not null from income_entries where ref_type='sale' and amount_cents={total}")=="t","cancelled sale income voided")
    a.screenshot(path="/tmp/sales.png")

    # ---------------- made to order: rent
    a.goto(B+"/pos/orders"); a.click("text=+ New order"); a.click(".sheet button:has-text('Make to rent')")
    a.fill(".sheet input[name=buyerName]","Ishara Bandara"); a.fill(".sheet input[name=buyerPhone]","0715556677")
    a.fill(".sheet input[name=lineDescription]","Kandyan ves set, size L"); a.fill(".sheet input[name=linePrice]","6000")
    a.fill(".sheet input[name=readyBy]","2099-01-10"); a.fill(".sheet input[name=returnBy]","2099-01-15"); a.fill(".sheet input[name=deposit]","5000"); a.fill(".sheet input[name=advance]","2000")
    a.click(".sheet button:has-text('Save order')"); a.wait_for_selector(".sheet .alert")
    ok("NIC" in a.inner_text(".sheet .alert"),"rent order needs a NIC")
    a.fill(".sheet input[name=buyerNic]","199512345678"); a.click(".sheet button:has-text('Save order')")
    a.wait_for_url(re.compile(r".*/pos/orders/[0-9a-f-]{36}$"),timeout=8000); a.wait_for_load_state("networkidle")
    ocode=a.inner_text("h1").replace("Order","").strip()
    ok(re.match(r"^O-[2-9A-Z]{8}$",ocode) is not None,"order code "+ocode)
    ok("Rs. 4,000" in a.inner_text(".sum.big"),"4,000 still due after advance")
    a.click("button:has-text('Start making')"); save(a,"Start making")
    a.click("button:has-text('Mark ready')"); save(a,"Mark ready")
    ok(sql(f"select status from orders where code='{ocode}'")=="ready","order is ready")
    a.click("button:has-text('Hand over to customer')"); a.fill(".sheet input[name=balance]","1000"); a.click(".sheet button:has-text('Hand over')"); a.wait_for_selector(".sheet .alert")
    ok("still due" in a.inner_text(".sheet .alert"),"hand over refuses a short balance unless allowed")
    a.fill(".sheet input[name=balance]","4000"); save(a,"Hand over")
    ok(sql(f"select status from orders where code='{ocode}'")=="delivered","rent order with the customer")
    a.click("button:has-text('It came back')"); a.fill(".sheet input[name=damage]","1500")
    ok("Give back" in a.inner_text(".sheet") and "3,500" in a.inner_text(".sheet"),"return shows 5000-1500 to give back")
    a.click(".sheet button:has-text('Mark returned')"); a.wait_for_selector(".sheet .alert"); ok("what is damaged" in a.inner_text(".sheet .alert"),"order damage needs a note")
    a.fill(".sheet input[name=damageNote]","Broken necklace clasp"); save(a,"Mark returned")
    ok(sql(f"select status||'/'||damage_cents from orders where code='{ocode}'")=="closed/150000","rent order closed with damage")
    oid=sql(f"select id from orders where code='{ocode}'")
    ok(sql(f"select sum(e.amount_cents) from income_entries e join order_payments p on e.ref_id=p.id::text where p.order_id='{oid}' and e.source='pos_order'")=="600000","order rent income 6000")
    ok(sql(f"select sum(e.amount_cents) from income_entries e join order_payments p on e.ref_id=p.id::text where p.order_id='{oid}' and e.source='pos_damage'")=="150000","order damage income 1500")
    ok(sql(f"select sum(amount_cents) from order_payments where order_id='{oid}' and kind='deposit'")=="0","deposit taken and released")
    a.screenshot(path="/tmp/order.png")

    # ---------------- made to order: sell, then cancel with part refund
    a.goto(B+"/pos/orders"); a.click("text=+ New order")
    a.fill(".sheet input[name=buyerName]","Nadeesha Silva"); a.fill(".sheet input[name=lineDescription]","Pooja dress"); a.fill(".sheet input[name=lineQty]","2"); a.fill(".sheet input[name=linePrice]","4500")
    a.fill(".sheet input[name=readyBy]","2099-02-01"); a.fill(".sheet input[name=advance]","1500")
    a.click(".sheet button:has-text('Save order')"); a.wait_for_url(re.compile(r".*/pos/orders/[0-9a-f-]{36}$"),timeout=8000); a.wait_for_load_state("networkidle")
    ok("Rs. 7,500" in a.inner_text(".sum.big"),"sell order 2x4500 less 1500 advance")
    a.click("button:has-text('Cancel order')"); a.fill(".sheet input[name=reason]","Customer changed mind"); a.fill(".sheet input[name=refund]","1000"); save(a,"Cancel order")
    oid2=sql("select id from orders where buyer_name='Nadeesha Silva'")
    ok(sql(f"select status from orders where id='{oid2}'")=="cancelled","sell order cancelled")
    ok(sql(f"select sum(e.amount_cents) from income_entries e join order_payments p on e.ref_id=p.id::text where p.order_id='{oid2}'")=="50000","kept 500 of the advance as income")
    a.goto(B+"/pos/orders?tab=closed"); ok(ocode in a.inner_text(".content"),"closed tab lists the rent order")
    a.goto(B+"/pos/orders"); a.screenshot(path="/tmp/orders.png")
    a.goto(B+"/pos"); ready(a); ok("Sell" in a.inner_text(".acts4"),"overview has a Sell button"); a.screenshot(path="/tmp/posover2.png")
    a.goto(B+"/admin/income?period=today"); t=a.inner_text(".content"); ok("Sales" in t and "Made-to-order" in t,"admin income shows sales and orders")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
