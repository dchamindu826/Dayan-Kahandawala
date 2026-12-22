import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser, homeFor } from "@/lib/auth";
import LoginForm from "./LoginForm";
import "./login.css";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const user = await getUser();
  if (user && !user.mustChangePassword && user.systems.length) redirect(homeFor(user));

  return (
    <main className="login">
      {/* The academy's stage performance plays behind a glass sign-in card */}
      <video className="login-video" autoPlay muted loop playsInline preload="auto" poster="/landing/dance-poster.jpg" aria-hidden>
        <source src="/landing/dance.mp4" type="video/mp4" />
      </video>
      <div className="login-shade" aria-hidden />
      <Link href="/" className="login-back">← Back to the website</Link>

      <section className="login-glass">
        <span className="login-sheen" aria-hidden />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/landing/academy-logo.png" alt="Dayan Kahandawala" className="login-logo" />
        <h1>Welcome back</h1>
        <p className="login-sub">Sign in with your mobile number</p>
        {sp.error === "no-access" && <div className="alert">Your role does not open any system yet. Ask an admin.</div>}
        <LoginForm next={sp.next ?? ""} />
        <p className="login-foot">Forgot your password? Ask an admin to reset it.</p>
      </section>

      <p className="login-tag" aria-hidden>Costume rental and dance classes</p>
    </main>
  );
}
