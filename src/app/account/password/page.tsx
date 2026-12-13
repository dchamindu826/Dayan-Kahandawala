import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import PasswordForm from "./PasswordForm";
import "../../login/login.css";

export const metadata = { title: "Change password" };

export default async function PasswordPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  return (
    <main className="login" style={{ gridTemplateColumns: "1fr" }}>
      <section className="login-card glass">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Dayan Kahandawala" className="login-logo" />
        <h1>{user.mustChangePassword ? "Set your own password" : "Change password"}</h1>
        <p className="login-sub">
          {user.mustChangePassword ? "You are using a password an admin gave you. Pick a new one to continue." : "At least 8 characters."}
        </p>
        <PasswordForm />
      </section>
    </main>
  );
}
