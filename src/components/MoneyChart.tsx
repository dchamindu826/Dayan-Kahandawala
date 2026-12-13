"use client";

import { useState } from "react";

type Point = { key: string; income: number; expenses: number };

const INCOME = "#8a4b9e";
const EXPENSE = "#e07a2e";

const rs = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 0 })}`;
const short = (c: number) => {
  const v = c / 100;
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}k`;
  return String(Math.round(v));
};
const label = (k: string, unit: "day" | "month", long = false) => {
  const d = new Date(`${unit === "day" ? k : `${k}-01`}T00:00:00Z`);
  return unit === "day"
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(long ? { weekday: "short" } : {}), timeZone: "UTC" })
    : d.toLocaleDateString("en-GB", { month: long ? "long" : "short", year: "numeric", timeZone: "UTC" });
};

/** Income vs expenses per day or month: paired bars, hover for the exact figures, or a table view. */
export default function MoneyChart({ points, unit }: { points: Point[]; unit: "day" | "month" }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...points.flatMap((p) => [p.income, p.expenses]));
  // A rounded scale top with 4 gridlines
  const mag = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / mag / 2) * mag * 2 || 1;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const every = Math.ceil(points.length / 10);
  const h = points[hover ?? -1];

  return (
    <div className="mchart">
      <div className="mchart-head">
        <div className="legend">
          <span><i style={{ background: INCOME }} />Income</span>
          <span><i style={{ background: EXPENSE }} />Expenses</span>
        </div>
        <button type="button" className="btn ghost sm" onClick={() => setTable((t) => !t)}>
          {table ? "Show chart" : "Show as table"}
        </button>
      </div>

      {table ? (
        <div style={{ maxHeight: 320, overflowY: "auto" }}>
          <table className="tbl">
            <thead><tr><th>{unit === "day" ? "Day" : "Month"}</th><th style={{ textAlign: "right" }}>Income</th><th style={{ textAlign: "right" }}>Expenses</th><th style={{ textAlign: "right" }}>Net</th></tr></thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.key}>
                  <td>{label(p.key, unit, true)}</td>
                  <td className="num">{rs(p.income)}</td>
                  <td className="num">{rs(p.expenses)}</td>
                  <td className={`num ${p.income - p.expenses < 0 ? "neg" : ""}`}>{p.income - p.expenses < 0 ? "− " : ""}{rs(Math.abs(p.income - p.expenses))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="plot" onMouseLeave={() => setHover(null)}>
          <div className="yaxis">
            {ticks.map((t) => <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>{short(t)}</span>)}
          </div>
          <div className="area">
            <div className="gridbox">
              {ticks.map((t) => <div key={t} className="grid" style={{ bottom: `${(t / top) * 100}%` }} />)}
            </div>
            <div className="cols">
              {points.map((p, i) => (
                <div
                  key={p.key}
                  className={`col${hover === i ? " on" : ""}`}
                  onMouseEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  tabIndex={0}
                  aria-label={`${label(p.key, unit, true)}: income ${rs(p.income)}, expenses ${rs(p.expenses)}`}
                >
                  <div className="bars">
                    <b style={{ height: `${(p.income / top) * 100}%`, background: INCOME }} />
                    <b style={{ height: `${(p.expenses / top) * 100}%`, background: EXPENSE }} />
                  </div>
                  <small>{i % every === 0 ? label(p.key, unit) : ""}</small>
                </div>
              ))}
            </div>
            {h && (
              <div
                className="tip"
                style={
                  hover! + 0.5 > points.length / 2
                    ? { right: `calc(${((points.length - hover!) / points.length) * 100}% + 8px)` }
                    : { left: `calc(${((hover! + 1) / points.length) * 100}% + 8px)` }
                }
              >
                <strong>{label(h.key, unit, true)}</strong>
                <span><i style={{ background: INCOME }} />Income <em>{rs(h.income)}</em></span>
                <span><i style={{ background: EXPENSE }} />Expenses <em>{rs(h.expenses)}</em></span>
                <span className="net">Net <em>{h.income - h.expenses < 0 ? "− " : ""}{rs(Math.abs(h.income - h.expenses))}</em></span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
