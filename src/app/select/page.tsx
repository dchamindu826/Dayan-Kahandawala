import { requireUser } from "@/lib/auth";
import { SYSTEMS } from "@/lib/permissions";
import { systemHome } from "@/lib/urls";
import { logout } from "../login/actions";
import "./select.css";

export const metadata = { title: "Choose a system" };

const ICONS = { admin: "▦", pos: "◈", classes: "♪" } as const;
const BLURB = {
  admin: "Users, branches, income, expenses and reports",
  pos: "Costume stock, issue & return, customers",
  classes: "Classes, attendance, fees and salaries",
} as const;

export default async function SelectPage() {
  const user = await requireUser();
  return (
    <main className="sel">
      <header className="sel-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="Dayan Kahandawala" height={48} />
        <form action={logout}>
          <button className="btn ghost sm">Sign out</button>
        </form>
      </header>
      <h1>Hi {user.name.split(" ")[0]}, where to?</h1>
      <p className="sel-sub">{user.roleName}</p>
      <div className="sel-grid">
        {user.systems.map((s) => (
          <a key={s} href={systemHome(s)} className="sel-tile glass">
            <span className="sel-ico">{ICONS[s]}</span>
            <strong>{SYSTEMS[s].label}</strong>
            <small>{BLURB[s]}</small>
          </a>
        ))}
      </div>
    </main>
  );
}
