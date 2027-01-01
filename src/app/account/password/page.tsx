import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import PasswordForm from "./PasswordForm";
import "../../login/login.css";

export const metadata = { title: "Change password" };

export default async function PasswordPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const first = user.mustChangePassword;
  return (
    <main className="login">
      <video className="login-video" autoPlay muted loop playsInline preload="auto" poster="/landing/dance-poster.jpg" aria-hidden>
        <source src="/landing/dance.mp4" type="video/mp4" />
      </video>
      <div className="login-shade" aria-hidden />
      <section className="login-glass">
        <span className="login-sheen" aria-hidden />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/landing/academy-logo.png" alt="Dayan Kahandawala" className="login-logo" />
        <h1>{first ? "Set your own password" : "Change password"}</h1>
        <p className="login-sub">
          {first ? `Welcome, ${user.name.split(" ")[0]}. Type the one-time password the admin gave you, then pick your own.` : "At least 8 characters."}
        </p>
        <PasswordForm first={first} />
      </section>
    </main>
  );
}
