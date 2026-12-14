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

export type BandNum = { value: ReactNode; label: string; hint?: ReactNode; sun?: boolean };

/** Magenta band at the top of an overview: title, actions and the key numbers of the day. */
export function Band({ title, sub, actions, nums }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; nums: BandNum[] }) {
  return (
    <section className="band">
      <div className="r1">
        <div>
          <h1>{title}</h1>
          {sub && <p>{sub}</p>}
        </div>
        {actions && <div className="acts">{actions}</div>}
      </div>
      <div className="nums">
        {nums.map((n) => (
          <div key={n.label} className={n.sun ? "sun" : undefined}>
            <b>{n.value}</b>
            <span>{n.label}</span>
            {n.hint && <small>{n.hint}</small>}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Row of small numbers under the band. */
export function Minis({ items }: { items: { value: ReactNode; label: string }[] }) {
  return (
    <div className="minis">
      {items.map((m) => (
        <div key={m.label}>
          <b>{m.value}</b>
          <span>{m.label}</span>
        </div>
      ))}
    </div>
  );
}
