"use client";

import { useActionState, useEffect, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import { formatPhone } from "@/lib/phone";
import { applyForClass, findClasses, type ApplyResult, type FoundClass } from "./actions";
import "@fontsource/abhaya-libre/400.css";
import "@fontsource/abhaya-libre/600.css";
import "@fontsource/abhaya-libre/800.css";
import "@fontsource-variable/manrope";
import "./landing.css";

type Branch = { id: string; name: string; address: string | null; phone: string | null };

const GRADES = ["Nursery", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "O/L", "A/L", "Adult"];
const GALLERY = [
  { src: "slide6", alt: "Dancers in red on a lit stage" },
  { src: "slide3", alt: "Kandyan dancers with rabana drums" },
  { src: "slide2", alt: "A solo dancer under a spotlight" },
  { src: "slide4", alt: "Young dancers in Kandyan costume" },
  { src: "slide1", alt: "Modern fusion performance" },
  { src: "slide5", alt: "Children performing a Low Country piece" },
];
const TRADITIONS = [
  { img: "slide3", name: "Kandyan", local: "Udarata", text: "Ves dancing, vannams and the rhythm of the geta bera, taught step by step from the first class to the stage." },
  { img: "low-country", name: "Low Country", local: "Pahatharata", text: "Masks, the yak bera and the ritual dances of the south, with their stories and the meaning behind each move." },
  { img: "slide1", name: "Modern Fusion", local: "Contemporary", text: "Traditional roots in a new shape. Choreography for concerts, weddings and the modern stage." },
];
const FACEBOOK = "https://www.facebook.com/Dayankahandawalacostume";

const Ico = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const P = {
  bars: "M3 6h18M3 12h18M3 18h18",
  close: "M6 6l12 12M18 6L6 18",
  arrow: "M5 12h14M13 6l6 6-6 6",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  pin: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z",
  check: "M5 12l5 5L20 7",
};
const Facebook = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z" /></svg>
);

/** A thin brass vine, after the liyawela borders of Kandyan temple art (drawn in landing.css). */
const Vine = () => <div className="v-vine" aria-hidden />;

/** Branch and grade, the classes that fit, then a short application. */
function Finder({ branches }: { branches: Branch[] }) {
  const [step, setStep] = useState<"find" | "apply">("find");
  const [name, setName] = useState("");
  const [grade, setGrade] = useState("");
  const [branchId, setBranchId] = useState(branches.length === 1 ? branches[0].id : "");
  const [found, setFound] = useState<{ classes: FoundClass[]; exact: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [picked, setPicked] = useState<FoundClass | null>(null);
  const [state, action, pending] = useActionState<ApplyResult, FormData>(applyForClass, undefined);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!branchId) return setErr("Pick a branch");
    setBusy(true);
    const r = await findClasses(branchId, grade).catch(() => ({ error: "Could not reach the studio. Try again." }));
    setBusy(false);
    if ("error" in r) return setErr(r.error);
    setFound(r);
  }

  if (state?.ok) {
    return (
      <div className="f-card f-done" role="status">
        <span className="f-tick"><Ico d={P.check} size={26} /></span>
        <h3>Thank you{name ? `, ${name.split(" ")[0]}` : ""}</h3>
        <p>Your application has reached the academy. We will call you within a day or two to confirm the class.</p>
      </div>
    );
  }

  if (step === "apply") {
    return (
      <form className="f-card" onSubmit={keepValues(action)} noValidate>
        <p className="f-step">Step 2 of 2</p>
        <h3>Your details</h3>
        <p className="f-picked">{picked ? <>{picked.name}<span>{picked.when}</span></> : <>Any class at {branches.find((b) => b.id === branchId)?.name}</>}</p>
        <input type="hidden" name="branchId" value={branchId} />
        <input type="hidden" name="classId" value={picked?.id ?? ""} />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="f-trap" aria-hidden />
        <label className="f-field"><span>Student&apos;s full name</span><input name="name" defaultValue={name} autoComplete="name" required /></label>
        <div className="f-row">
          <label className="f-field"><span>Age</span><input name="age" inputMode="numeric" /></label>
          <label className="f-field"><span>Grade</span><input name="grade" defaultValue={grade} /></label>
        </div>
        <label className="f-field"><span>Parent&apos;s mobile number</span><input name="phone" type="tel" autoComplete="tel" placeholder="07X XXX XXXX" required /></label>
        <label className="f-field"><span>Anything we should know? (optional)</span><textarea name="note" rows={2} maxLength={500} /></label>
        {state?.error && <p className="f-err" role="alert">{state.error}</p>}
        <button className="v-btn red wide" disabled={pending}>{pending ? "Sending…" : "Send application"}</button>
        <button type="button" className="f-back" onClick={() => setStep("find")}>Back to classes</button>
      </form>
    );
  }

  return (
    <div className="f-card">
      <p className="f-step">Step 1 of 2</p>
      <h3>Find a class</h3>
      <form onSubmit={search} noValidate>
        <label className="f-field"><span>Student&apos;s name</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
        <div className="f-row">
          <label className="f-field"><span>Grade</span>
            <select value={grade} onChange={(e) => setGrade(e.target.value)}>
              <option value="">Any grade</option>
              {GRADES.map((g) => <option key={g}>{g}</option>)}
            </select>
          </label>
          <label className="f-field"><span>Branch</span>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">Select a branch</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        </div>
        {err && <p className="f-err" role="alert">{err}</p>}
        <button className="v-btn red wide" disabled={busy}>{busy ? "Looking…" : "Show classes"}</button>
      </form>
      {found && (
        <div className="f-results">
          <p className="f-note">{found.classes.length === 0 ? "No classes at this branch yet. Apply and we will call you." : found.exact ? `${found.classes.length} class${found.classes.length > 1 ? "es" : ""} for you` : "Nothing for that grade yet. Other classes at this branch:"}</p>
          {found.classes.map((c) => (
            <button key={c.id} type="button" className="f-class" onClick={() => { setPicked(c); setStep("apply"); }}>
              <span><b>{c.name}</b><small><Ico d={P.clock} size={13} /> {c.when}</small></span>
              <i>Apply <Ico d={P.arrow} size={15} /></i>
            </button>
          ))}
          <button type="button" className="f-back" onClick={() => { setPicked(null); setStep("apply"); }}>Not sure which? Apply and we will help you choose</button>
        </div>
      )}
    </div>
  );
}

export default function Landing({ branches, loginHref }: { branches: Branch[]; loginHref: string }) {
  const [menu, setMenu] = useState(false);
  const [solid, setSolid] = useState(false);
  const [costumes, setCostumes] = useState(false);

  useEffect(() => {
    const on = () => setSolid(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    if (!costumes) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setCostumes(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [costumes]);

  const go = () => setMenu(false);

  return (
    <div className="v-site">
      <a href="#main" className="v-skip">Skip to content</a>
      <nav className={`v-nav${solid || menu ? " solid" : ""}`} aria-label="Main">
        <a href="#top" className="v-brand" onClick={go}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/academy-logo.png" alt="" />
          <span>Dayan Kahandawala<small>Academy of Dance</small></span>
        </a>
        <button type="button" className="v-menu" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu}><Ico d={menu ? P.close : P.bars} size={26} /></button>
        <ul className={menu ? "open" : ""}>
          <li><a href="#traditions" onClick={go}>Classes</a></li>
          <li><a href="#directors" onClick={go}>Directors</a></li>
          <li><a href="#gallery" onClick={go}>Gallery</a></li>
          <li><a href="#costumes" onClick={go}>Costumes</a></li>
          {branches.length > 0 && <li><a href="#branches" onClick={go}>Branches</a></li>}
          <li><a href="#enroll" className="v-pill" onClick={go}>Enroll</a></li>
          <li><a href={loginHref} className="v-login"><Ico d={P.lock} size={15} /> Staff login</a></li>
        </ul>
      </nav>

      {/* ---------- hero ---------- */}
      <header id="top" className="v-hero">
        <video className="v-hero-video" autoPlay muted loop playsInline preload="auto" poster="/landing/dance-poster.jpg">
          <source src="/landing/dance.mp4" type="video/mp4" />
        </video>
        <div className="v-hero-shade" />
        <div className="v-hero-in">
          <p className="v-kicker"><span>Since 1995</span> Kandyan, Low Country and modern dance</p>
          <h1><span>Where tradition</span><span>meets passion</span></h1>
          <p className="v-lead">Classes for children and adults across our branches, taught by Dayan and Chandima Kahandawala and their teachers. And the costumes for every stage, from our own studio.</p>
          <div className="v-acts">
            <a href="#enroll" className="v-btn red">Find a class <Ico d={P.arrow} /></a>
            <a href="#costumes" className="v-btn line">Rent a costume</a>
          </div>
        </div>
        <a href="#main" className="v-scroll" aria-label="Scroll down"><span /></a>
      </header>

      <main id="main">
        {/* ---------- traditions ---------- */}
        <section id="traditions" className="v-sec light">
          <div className="v-head">
            <h2>Three traditions, one stage</h2>
            <p>Every student starts with the basics of posture, rhythm and footwork, then grows into the style that calls them.</p>
          </div>
          <div className="v-trads">
            {TRADITIONS.map((t) => (
              <article key={t.name} className="v-trad">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/landing/${t.img}.jpg`} alt="" loading="lazy" />
                <div>
                  <span>{t.local}</span>
                  <h3>{t.name}</h3>
                  <p>{t.text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <Vine />

        {/* ---------- directors ---------- */}
        <section id="directors" className="v-sec dark v-directors">
          <figure className="v-portrait">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/directors.jpg" alt="Dayan and Chandima Kahandawala" loading="lazy" />
          </figure>
          <div className="v-dir-text">
            <h2>Dayan &amp; Chandima Kahandawala</h2>
            <p className="v-role">Directors</p>
            <blockquote>“Dance is not just movement, it is the language of the soul.”</blockquote>
            <p>With decades of dedication to the art, Dayan and Chandima Kahandawala have become pillars of Sri Lankan traditional dance.</p>
            <p>They lead the academy to keep Kandyan and Low Country dance pure while raising a new generation of artists. Their teaching blends strict discipline with the freedom to express.</p>
          </div>
        </section>

        {/* ---------- enroll ---------- */}
        <section id="enroll" className="v-sec light v-enroll">
          <div className="v-enroll-text">
            <h2>Start dancing this month</h2>
            <p>Pick your branch and grade to see the classes running now. Send a short application and the academy will call you to confirm the day and time.</p>
            <ul>
              <li><Ico d={P.check} /> Classes from nursery to adults</li>
              <li><Ico d={P.check} /> Exam classes for school grades</li>
              <li><Ico d={P.check} /> Stage performances every year</li>
            </ul>
          </div>
          <Finder branches={branches} />
        </section>

        {/* ---------- gallery ---------- */}
        <section id="gallery" className="v-sec dark v-gallery">
          <div className="v-head">
            <h2>From our stage</h2>
            <p>Moments from the academy&apos;s annual performances.</p>
          </div>
          <div className="v-strip" tabIndex={0} aria-label="Photos, scroll sideways">
            {GALLERY.map((g) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={g.src} src={`/landing/${g.src}.jpg`} alt={g.alt} loading="lazy" />
            ))}
          </div>
        </section>

        {/* ---------- costumes ---------- */}
        <section id="costumes" className="v-costumes">
          <div className="v-cos-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/low-country.jpg" alt="A raksha dancer in a costume from the studio" loading="lazy" />
          </div>
          <div className="v-cos-text">
            <h2>Costumes for every stage</h2>
            <p>Our own costume studio rents complete Kandyan, Low Country and Sabaragamuwa sets, with the jewellery, for concerts, school events and weddings. Every piece is checked and cleaned before it goes out.</p>
            <div className="v-acts">
              <button type="button" className="v-btn ivory" onClick={() => setCostumes(true)}><Facebook /> See the latest costumes</button>
              <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" className="v-btn line">Message the studio</a>
            </div>
          </div>
        </section>

        {/* ---------- branches ---------- */}
        {branches.length > 0 && (
          <section id="branches" className="v-sec light">
            <div className="v-head">
              <h2>Our branches</h2>
              <p>{branches.length === 1 ? "Visit us for a trial class." : `Classes at ${branches.length} places. Visit any of them for a trial class.`}</p>
            </div>
            <div className="v-branches">
              {branches.map((b) => (
                <div key={b.id} className="v-branch">
                  <h3>{b.name}</h3>
                  {b.address && <p><Ico d={P.pin} size={16} /> {b.address}</p>}
                  {b.phone && <p><Ico d={P.phone} size={16} /> <a href={`tel:${b.phone}`}>{formatPhone(b.phone)}</a></p>}
                  <a href="#enroll" className="v-link">Classes here <Ico d={P.arrow} size={15} /></a>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="v-foot">
        <Vine />
        <div className="v-foot-in">
          <div className="v-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/academy-logo.png" alt="" />
            <span>Dayan Kahandawala<small>Academy of Dance</small></span>
          </div>
          <p>Where tradition meets passion, since 1995.</p>
          <div className="v-foot-links">
            <a href="#enroll">Enroll</a>
            <a href="#costumes">Costumes</a>
            <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" aria-label="Facebook"><Facebook /></a>
            <a href={loginHref}>Staff login</a>
          </div>
          <small>© {new Date().getFullYear()} Dayan Kahandawala Academy of Dance</small>
        </div>
      </footer>

      {costumes && (
        <div className="v-modal" onMouseDown={(e) => e.target === e.currentTarget && setCostumes(false)}>
          <div className="v-modal-box" role="dialog" aria-modal="true" aria-label="Costume studio on Facebook">
            <button type="button" className="v-modal-x" onClick={() => setCostumes(false)} aria-label="Close"><Ico d={P.close} size={22} /></button>
            <h3>Costume studio</h3>
            <div className="v-fb">
              <iframe
                title="Dayan Kahandawala costumes on Facebook"
                src={`https://www.facebook.com/plugins/page.php?href=${encodeURIComponent(FACEBOOK)}&tabs=timeline&width=500&height=520&small_header=false&adapt_container_width=true&hide_cover=false&show_facepile=true`}
                width="500"
                height="520"
                loading="lazy"
                allow="encrypted-media"
              />
            </div>
            <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" className="v-btn red wide">Open the Facebook page</a>
          </div>
        </div>
      )}
    </div>
  );
}
