import re, subprocess, os
from playwright.sync_api import sync_playwright
B=os.environ.get("E2E_BASE","http://localhost:3300")
out=[]
def ok(c,m): out.append(("PASS " if c else "FAIL ")+m)
def sql(q): return subprocess.run(["psql",os.environ["E2E_DATABASE_URL"],"-tAc",q],capture_output=True,text=True).stdout.strip()

with sync_playwright() as p:
    br=p.chromium.launch()
    c=br.new_context(viewport={"width":1400,"height":900}); a=c.new_page()
    r=a.goto(B+"/"); ok(r.status==200 and "academy of dance" in a.inner_text("h1").lower(),"website loads at /")
    ok(r.headers.get("x-robots-tag") is None,"website is open to search engines")
    ok("noindex" in (a.request.get(B+"/login").headers.get("x-robots-tag") or ""),"login stays out of search engines")
    ok(a.locator("video.s-video source[src='/landing/hero.mp4']").count()==1,"hero video on the website")
    ok(a.request.get(B+"/landing/hero.mp4").headers.get("content-type")=="video/mp4","hero video is served")
    ok(a.get_attribute(".s-login","href")=="/login","Login button goes to the sign-in page")
    a.wait_for_timeout(2200)

    # Class finder reads real classes
    branch=sql("select name from branches b where exists (select 1 from classes c where c.branch_id=b.id and c.active) order by name limit 1")
    cls=sql(f"select c.name from classes c join branches b on b.id=c.branch_id where b.name='{branch}' and c.active order by c.day_of_week, c.start_time limit 1")
    a.click(".s-hero .s-btn"); a.select_option(".s-box select >> nth=1",label=branch)
    a.click(".s-box button:has-text('Check availability')"); a.wait_for_selector(".s-class",timeout=8000)
    ok(cls in a.inner_text(".s-results"),f"class finder lists '{cls}' at {branch}")
    a.click(".s-box .s-pick >> nth=0")
    a.fill(".s-box input[name=name]","Sachini Website"); a.fill(".s-box input[name=phone]","12345")
    a.click(".s-box button:has-text('Submit application')"); a.wait_for_selector(".s-err")
    ok(re.search(r"contact number|valid mobile", a.inner_text(".s-err")) is not None and sql("select count(*) from enquiries where name='Sachini Website'")=="0","bad phone number refused")
    ok(a.input_value(".s-box input[name=name]")=="Sachini Website","typed name kept after an error")
    a.fill(".s-box input[name=phone]","0712223344"); a.click(".s-box button:has-text('Submit application')")
    a.wait_for_selector(".s-done, .s-err >> text=/[a-z]/",timeout=8000)
    if a.locator(".s-err").count(): print("form said:", a.inner_text(".s-err"))
    ok(a.locator(".s-done").count()==1 and "Thank you" in a.inner_text(".s-done"),"application sent")
    ok(sql("select status||'/'||phone from enquiries where name='Sachini Website'")=="new/0712223344","application saved as a new enquiry")
    ok(sql("select class_name is not null from enquiries where name='Sachini Website'")=="t","enquiry remembers the class")

    # A form robot filling the hidden field is quietly ignored
    a.goto(B+"/"); a.wait_for_timeout(2200); a.click(".s-hero .s-btn"); a.select_option(".s-box select >> nth=1",label=branch)
    a.click(".s-box button:has-text('Check availability')"); a.wait_for_selector(".s-class")
    a.click(".s-box .s-link:has-text('Apply without a class')")
    a.fill(".s-box input[name=name]","Robot Spam"); a.fill(".s-box input[name=phone]","0719998887")
    a.evaluate("document.querySelector('.s-trap').value='http://spam.example'")
    a.click(".s-box button:has-text('Submit application')"); a.wait_for_selector(".s-done")
    ok(sql("select count(*) from enquiries where name='Robot Spam'")=="0","spam trap: robot application not saved")
    # Same number again and again is limited
    for i in range(3):
        a.goto(B+"/"); a.wait_for_timeout(2200); a.click(".s-hero .s-btn"); a.select_option(".s-box select >> nth=1",label=branch)
        a.click(".s-box button:has-text('Check availability')"); a.wait_for_selector(".s-class"); a.click(".s-box .s-link:has-text('Apply without a class')")
        a.fill(".s-box input[name=name]",f"Repeat {i}"); a.fill(".s-box input[name=phone]","0712223344")
        a.click(".s-box button:has-text('Submit application')"); a.wait_for_selector(".s-done, .s-err")
    ok(int(sql("select count(*) from enquiries where phone='0712223344'"))==3,"one number can send 3 applications a day")

    # Class desk follows it up
    a.goto(B+"/login"); ok(a.locator("video.login-video").count()==1 and a.locator(".login-glass").count()==1,"login: glass card over the dance video")
    a.fill("input[name=phone]","0771234567"); a.fill("input[name=password]","local-test-pw"); a.click("button[type=submit]"); a.wait_for_load_state("networkidle")
    a.goto(B+"/classes/enquiries"); t=a.inner_text(".content")
    ok("Sachini Website" in t,"enquiry shows in the class dashboard")
    a.click("tr:has-text('Sachini Website') button:has-text('Mark called')"); a.wait_for_load_state("networkidle"); a.wait_for_timeout(500)
    ok(sql("select status from enquiries where name='Sachini Website'")=="contacted","enquiry marked as called")
    a.screenshot(path="/tmp/enquiries.png")
    br.close()
print("\n".join(out))
import sys
sys.exit(1 if any(x.startswith("FAIL") for x in out) else 0)
