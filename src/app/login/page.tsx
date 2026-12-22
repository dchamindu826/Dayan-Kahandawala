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
      <section className="login-stage" aria-hidden>
        <div className="login-spot" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="login-dancer" src="/login-dancer.webp" alt="" width={460} height={478} />
        <p className="login-tag">Costume rental and dance classes</p>
      </section>

      <section className="login-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Dayan Kahandawala" className="login-logo" />
        <h1>Welcome back</h1>
        <p className="login-sub">Sign in with your mobile number</p>
        {sp.error === "no-access" && <div className="alert">Your role does not open any system yet. Ask an admin.</div>}
        <LoginForm next={sp.next ?? ""} />
        <p className="login-foot">Forgot your password? Ask an admin to reset it.</p>
      </section>
    </main>
  );
}
