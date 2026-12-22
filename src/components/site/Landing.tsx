"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import { applyForClass, findClasses, type ApplyResult, type FoundClass } from "./actions";
import "@fontsource/cinzel/400.css";
import "@fontsource/cinzel/700.css";
import "@fontsource/montserrat/300.css";
import "@fontsource/montserrat/500.css";
import "@fontsource/montserrat/700.css";
import "./landing.css";

type Branch = { id: string; name: string };

const GRADES = ["Nursery", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "O/L", "A/L", "Adult"];
const SLIDES = ["slide1", "slide2", "slide3", "slide4", "slide5", "slide6"];
const FACEBOOK = "https://www.facebook.com/Dayankahandawalacostume";

const I = {
  bars: "M3 6h18M3 12h18M3 18h18",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  close: "M6 6l12 12M18 6L6 18",
};
const Ico = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const Facebook = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z" /></svg>
);

function Modal({ open, onClose, label, children, wide }: { open: boolean; onClose: () => void; label: string; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="s-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="s-box" role="dialog" aria-modal="true" aria-label={label} style={wide ? { maxWidth: 560 } : undefined}>
        <button type="button" className="s-close" onClick={onClose} aria-label="Close"><Ico d={I.close} size={22} /></button>
        {children}
      </div>
    </div>
  );
}

/** Enroll: pick branch and grade, see the classes, then send an application. */
function Enroll({ branches, onClose }: { branches: Branch[]; onClose: () => void }) {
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
      <div className="s-done">
        <h2>Thank you{name ? `, ${name.split(" ")[0]}` : ""}</h2>
        <p>Your application has reached the studio. We will call you soon to confirm the class.</p>
        <button type="button" className="s-btn solid" onClick={onClose}>Close</button>
      </div>
    );
  }

  if (step === "apply") {
    return (
      <>
        <h2 className="s-mtitle red">Application</h2>
        <p className="s-msub strong">{picked ? `Applying for: ${picked.name} · ${picked.when}` : "Any class at this branch"}</p>
        <form onSubmit={keepValues(action)} noValidate>
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="classId" value={picked?.id ?? ""} />
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="s-trap" aria-hidden />
          <input name="name" className="s-input" placeholder="Student full name" defaultValue={name} required />
          <div className="s-two">
            <input name="age" className="s-input" placeholder="Age" inputMode="numeric" style={{ width: "32%" }} />
            <input name="grade" className="s-input" placeholder="Grade" defaultValue={grade} style={{ width: "68%" }} />
          </div>
          <input name="phone" type="tel" className="s-input" placeholder="Contact number" required />
          <textarea name="note" className="s-input" placeholder="Anything we should know? (optional)" rows={2} maxLength={500} />
          {state?.error && <p className="s-err" role="alert">{state.error}</p>}
          <button className="s-btn solid red" disabled={pending}>{pending ? "Sending…" : "Submit application"}</button>
          <button type="button" className="s-link" onClick={() => setStep("find")}>Back to classes</button>
        </form>
      </>
    );
  }

  return (
    <>
      <h2 className="s-mtitle">Class finder</h2>
      <p className="s-msub">Enter details to see availability</p>
      <form onSubmit={search} noValidate>
        <input className="s-input" placeholder="Student name" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="s-two">
          <select className="s-input" value={grade} onChange={(e) => setGrade(e.target.value)} aria-label="Grade">
            <option value="">Select grade</option>
            {GRADES.map((g) => <option key={g}>{g}</option>)}
          </select>
          <select className="s-input gold" value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Branch">
            <option value="">Select branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
        {err && <p className="s-err" role="alert">{err}</p>}
        <button className="s-btn solid" disabled={busy}>{busy ? "Searching…" : "Check availability"}</button>
      </form>
      {found && (
        <div className="s-results">
          {found.classes.length === 0 ? (
            <p className="s-err">No classes at this branch yet. Send an application and we will call you.</p>
          ) : (
            <h4>{found.exact ? "Available classes" : "No class for that grade yet. Other classes here:"}</h4>
          )}
          {found.classes.map((c) => (
            <div key={c.id} className="s-class">
              <div><h5>{c.name}</h5><p><Ico d={I.clock} size={13} /> {c.when}{c.grade ? ` · ${c.grade}` : ""}</p></div>
              <button type="button" className="s-pick" onClick={() => { setPicked(c); setStep("apply"); }}>Select</button>
            </div>
          ))}
          <button type="button" className="s-link" onClick={() => { setPicked(null); setStep("apply"); }}>Not sure? Apply without a class</button>
        </div>
      )}
    </>
  );
}

export default function Landing({ branches, loginHref }: { branches: Branch[]; loginHref: string }) {
  const [intro, setIntro] = useState(true);
  const [menu, setMenu] = useState(false);
  const [enroll, setEnroll] = useState(false);
  const [costumes, setCostumes] = useState(false);
  const [slide, setSlide] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  // Logo splash, then the page
  useEffect(() => {
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setIntro(false), quiet ? 0 : 1800);
    return () => clearTimeout(t);
  }, []);

  // Sections rise in as they scroll into view
  useEffect(() => {
    const els = root.current?.querySelectorAll(".rise") ?? [];
    const obs = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("show")), { threshold: 0.15 });
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const t = setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 4500);
    return () => clearInterval(t);
  }, []);

  const go = () => setMenu(false);

  return (
    <div className="site" ref={root}>
      <div className={`s-intro${intro ? "" : " gone"}`} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/landing/academy-logo.png" alt="" />
      </div>

      <nav className="s-nav">
        <a href="#home" className="s-logo" aria-label="Dayan Kahandawala Academy of Dance">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/academy-logo.png" alt="" />
        </a>
        <button type="button" className="s-menu" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu}><Ico d={I.bars} size={26} /></button>
        <ul className={`s-links${menu ? " open" : ""}`}>
          <li><a href="#home" onClick={go}>Home</a></li>
          <li><a href="#about" onClick={go}>Directors</a></li>
          <li><a href="#gallery" onClick={go}>Gallery</a></li>
          <li><button type="button" onClick={() => { go(); setCostumes(true); }}>Costumes</button></li>
          <li><a href="#classes" onClick={go}>Classes</a></li>
          <li><a href={loginHref} className="s-login"><Ico d={I.lock} size={16} /> Login</a></li>
        </ul>
      </nav>

      <header id="home" className="s-hero">
        <video className="s-video" autoPlay muted loop playsInline preload="auto" poster="/landing/hero-poster.jpg">
          <source src="/landing/hero.mp4" type="video/mp4" />
        </video>
        <div className="s-hero-in">
          <h1>Dayan Kahandawala<br />Academy of Dance</h1>
          <p className="s-type">Where tradition meets passion | Est. 1995</p>
          <div><button type="button" className="s-btn pulse" onClick={() => setEnroll(true)}>Enroll now</button></div>
        </div>
      </header>

      <section id="about" className="s-section rise">
        <h2>Our Leadership</h2>
        <div className="s-about">
          <div className="s-portrait">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/directors.jpg" alt="Dayan and Chandima Kahandawala" loading="lazy" />
          </div>
          <div className="s-about-text">
            <h3>Dayan &amp; Chandima Kahandawala</h3>
            <p>With decades of unwavering dedication to the art of dance, Dayan and Chandima Kahandawala stand as pillars of Sri Lankan traditional culture.</p>
            <p>As the visionary directors of the academy, they have dedicated their lives to preserving the purity of Kandyan and Low Country dance while nurturing a new generation of artists. Their teaching philosophy blends strict discipline with the freedom of creative expression.</p>
            <p className="s-quote">“Dance is not just movement, it is the language of the soul.”</p>
          </div>
        </div>
      </section>

      <section id="gallery" className="s-section rise">
        <h2>Our Moments</h2>
        <div className="s-slides">
          {SLIDES.map((s, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={s} src={`/landing/${s}.jpg`} alt="" loading={i === 0 ? "eager" : "lazy"} className={i === slide ? "on" : ""} />
          ))}
          <div className="s-dots">
            {SLIDES.map((s, i) => <button key={s} type="button" aria-label={`Photo ${i + 1}`} className={i === slide ? "on" : ""} onClick={() => setSlide(i)} />)}
          </div>
        </div>
      </section>

      <section id="classes" className="s-section">
        <h2 className="rise">Academy Classes</h2>
        <div className="s-cards">
          <div className="s-card rise"><h3>Kandyan Dance</h3><p>Master the traditional Udarata dance forms, Ves dancing, and the intricate rhythms of the Gata Bera.</p></div>
          <div className="s-card rise"><h3>Low Country</h3><p>Explore the dynamic Pahatharata traditions, mask dancing, and the healing rituals of the south.</p></div>
          <div className="s-card rise"><h3>Modern Fusion</h3><p>A creative blend of ancient roots and contemporary expression, perfect for modern stage performance.</p></div>
        </div>
        <button type="button" className="s-btn" style={{ marginTop: 60 }} onClick={() => setEnroll(true)}>Find a class</button>
      </section>

      <footer className="s-foot">
        <p>© {new Date().getFullYear()} Dayan Kahandawala Academy of Dance.</p>
        <div className="s-social">
          <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" aria-label="Facebook"><Facebook /></a>
        </div>
      </footer>

      <Modal open={enroll} onClose={() => setEnroll(false)} label="Enroll">
        <Enroll branches={branches} onClose={() => setEnroll(false)} />
      </Modal>

      <Modal open={costumes} onClose={() => setCostumes(false)} label="Costume studio" wide>
        <h2 className="s-mtitle">Costume Studio</h2>
        <p className="s-msub">Rent premium costumes</p>
        <div className="s-fb">
          <iframe
            title="Dayan Kahandawala costumes on Facebook"
            src={`https://www.facebook.com/plugins/page.php?href=${encodeURIComponent(FACEBOOK)}&tabs=timeline&width=500&height=480&small_header=false&adapt_container_width=true&hide_cover=false&show_facepile=true`}
            width="500"
            height="480"
            loading="lazy"
            allow="encrypted-media"
          />
        </div>
        <a href={FACEBOOK} target="_blank" rel="noopener noreferrer" className="s-btn solid fb"><Facebook /> Open full page</a>
      </Modal>
    </div>
  );
}
