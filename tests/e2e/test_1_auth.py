import re, sys
from playwright.sync_api import sync_playwright
import os
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
with sync_playwright() as p:
    br=p.chromium.launch()
    pg=br.new_context(bypass_csp=True, viewport={"width":1280,"height":800}).new_page()
    pg.goto(B+"/admin"); ok("/login" in pg.url and "next=%2Fadmin" in pg.url, "unauthenticated /admin -> login with next")
    pg.wait_for_timeout(1200); pg.screenshot(path="/tmp/login.png")
    pg.fill("input[name=phone]","077 123 4567"); pg.fill("input[name=password]","wrong-pass"); pg.click("button[type=submit]")
    pg.wait_for_selector(".alert"); ok("Wrong phone number or password" in pg.inner_text(".alert"),"wrong password message")
    pg.fill("input[name=password]","local-test-pw"); pg.click("button[type=submit]")
    pg.wait_for_url(re.compile(r"/admin")); ok(pg.url.endswith("/admin"),"super admin returns to next=/admin")
    pg.goto(B+"/select"); pg.wait_for_url(re.compile(r"/admin$")); ok(pg.url.endswith("/admin"),"no picker: super admin lands on the Admin panel")
    ok(pg.locator(".me-menu a",has_text="Open Costume POS").count()==1 and pg.locator(".me-menu a",has_text="Open Class dashboard").count()==1,"account menu links to the other systems")
    # branch
    pg.goto(B+"/admin/branches"); pg.click("text=+ Add branch")
    pg.fill(".sheet input[name=name]","Kandy main studio"); pg.fill(".sheet input[name=phone]","0812234567")
    pg.check(".sheet input[name=hasPos]"); pg.click(".sheet button:has-text('Save branch')")
    pg.wait_for_selector("text=Kandy main studio"); ok(True,"branch created")
    # user
    pg.goto(B+"/admin/users"); pg.click("text=+ Add user")
    pg.fill(".sheet input[name=name]","Nimali Perera"); pg.fill(".sheet input[name=phone]","+94 71 555 1234")
    pg.select_option(".sheet select[name=roleId]", label="Front desk — POS"); pg.check(".sheet input[name=branchIds]")
    pg.click(".sheet button:has-text('Create user')")
    pg.wait_for_selector(".sheet .alert.ok")
    temp=pg.inner_text(".sheet div[style*='dashed']").strip(); ok(bool(re.match(r"^[a-z]+-\d{4}-[a-z]+$",temp)),"temp password shown once")
    pg.screenshot(path="/tmp/users_temp.png")
    pg.click(".sheet button:has-text('Done')"); pg.wait_for_selector("text=0715551234",state="detached",timeout=2000) if False else None
    ok("071 555 1234" in pg.inner_text("table"),"user listed with normalised phone")
    pg.screenshot(path="/tmp/users.png")
    pg.click(".me > summary"); pg.click(".me-menu button:has-text('Sign out')"); pg.wait_for_url(re.compile("/login"))
    # staff login
    pg.fill("input[name=phone]","0715551234"); pg.fill("input[name=password]",temp); pg.click("button[type=submit]")
    pg.wait_for_url(re.compile("/account/password")); ok(True,"temp password forces change")
    pg.fill("input[name=current]",temp); pg.fill("input[name=next]","nimali-pos-2026"); pg.fill("input[name=confirm]","nimali-pos-2026"); pg.click("button:has-text('Save password')")
    pg.wait_for_url(re.compile(r"/pos$")); ok(True,"single-system user goes straight to POS")
    nav=pg.inner_text(".snav"); ok("Punch in & Out" in nav and "Stock manage hub" not in nav,"POS nav filtered by permission")
    pg.screenshot(path="/tmp/pos.png")
    pg.goto(B+"/admin"); ok(pg.url.endswith("/pos"),"POS user blocked from admin -> back to POS")
    pg.goto(B+"/pos/stock"); ok("/forbidden" in pg.url,"POS user blocked from Stock hub page")
    pg.goto(B+"/select"); pg.goto(B+"/login"); ok(pg.url.endswith("/pos"),"already signed in -> login redirects home")
    # rate limit
    pg2=br.new_context(bypass_csp=True).new_page()
    for i in range(6):
        pg2.goto(B+"/login"); pg2.fill("input[name=phone]","0779999999"); pg2.fill("input[name=password]","nope"); pg2.click("button[type=submit]"); pg2.wait_for_selector(".alert")
    ok("Too many wrong tries" in pg2.inner_text(".alert"),"rate limit after 5 failures")
    m=br.new_context(bypass_csp=True, viewport={"width":390,"height":844}).new_page(); m.goto(B+"/login"); m.wait_for_timeout(700); m.screenshot(path="/tmp/login_m.png")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
