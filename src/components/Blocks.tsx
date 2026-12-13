import type { ReactNode } from "react";
import Icon, { type IconName } from "./Icons";

/** Purple banner at the top of an overview: greeting, date, one status line and quick actions. */
export function Hero({ eyebrow, title, sub, line, actions }: { eyebrow?: ReactNode; title: ReactNode; sub?: ReactNode; line?: ReactNode; actions?: ReactNode }) {
  return (
    <section className="hero">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {sub && <p className="big">{sub}</p>}
        {line && <p className="nowline">{line}</p>}
      </div>
      {actions && <div className="hero-acts">{actions}</div>}
    </section>
  );
}

/** Stat card with an icon, like the demos. */
export function Stat({ icon, label, value, hint, tone }: { icon: IconName; label: string; value: ReactNode; hint?: ReactNode; tone?: "warn" | "ok" }) {
  return (
    <div className={`stat glass${tone ? ` ${tone}` : ""}`}>
      <span className="ic">
        <Icon name={icon} size={22} />
      </span>
      <div>
        <span>{label}</span>
        <b>{value}</b>
        {hint && <small>{hint}</small>}
      </div>
    </div>
  );
}
