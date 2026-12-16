"use client";

import { useActionState, useEffect, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import Sheet from "@/components/Sheet";
import { COND_LABEL, RULE_LABEL, type Discount, type PointRule, type Tier } from "@/lib/pos/rules";
import { deleteDiscount, deleteTier, saveDiscount, saveRules, saveTier, type LResult } from "./actions";

function useClose(state: LResult, close: () => void) {
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
}

export function DiscountSheet({ d, tiers }: { d?: Discount; tiers: Tier[] }) {
  return (
    <Sheet trigger={d ? "Edit" : "+ New discount"} title={d ? `Edit ${d.name}` : "New discount"} className={d ? "btn ghost sm" : "btn"}>
      {(close) => <DiscountForm d={d} tiers={tiers} close={close} />}
    </Sheet>
  );
}
function DiscountForm({ d, tiers, close }: { d?: Discount; tiers: Tier[]; close: () => void }) {
  const [state, action, pending] = useActionState<LResult, FormData>(saveDiscount, undefined);
  const [del, delAction, delPending] = useActionState<LResult, FormData>(deleteDiscount, undefined);
  const [cond, setCond] = useState<Discount["cond"]>(d?.cond ?? "ALL");
  const [kind, setKind] = useState(d?.kind ?? "FIXED");
  useClose(state, close);
  useClose(del, close);
  return (
    <>
      <form onSubmit={keepValues(action)} noValidate>
        <input type="hidden" name="id" value={d?.id ?? ""} />
        <div className="form-grid">
          <label className="field full"><span>Name (shown on the bill)</span><input className="input" name="name" defaultValue={d?.name} placeholder="Facebook follower" autoFocus /></label>
          <label className="field"><span>Who gets it</span>
            <select className="input" name="cond" value={cond} onChange={(e) => setCond(e.target.value as Discount["cond"])}>
              {Object.entries(COND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {cond === "TIER" ? (
            <label className="field"><span>Tier</span>
              <select className="input" name="param" defaultValue={d?.param ?? ""}>
                <option value="" disabled>Pick a tier</option>
                {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.minPoints}+ points)</option>)}
              </select>
            </label>
          ) : cond === "BIG" ? (
            <label className="field"><span>Minimum pieces</span><input className="input" name="param" type="number" min={2} defaultValue={d?.param ?? "15"} /></label>
          ) : <div />}
          <label className="field"><span>Type</span>
            <select className="input" name="kind" value={kind} onChange={(e) => setKind(e.target.value as "FIXED" | "PCT")}>
              <option value="FIXED">Fixed amount (Rs.)</option>
              <option value="PCT">Percent of rent</option>
            </select>
          </label>
          <label className="field"><span>{kind === "PCT" ? "Percent" : "Amount (Rs.)"}</span><input className="input" name="value" inputMode="decimal" defaultValue={d ? (d.kind === "PCT" ? d.value : d.value / 100) : ""} /></label>
          <label className="field"><span>Order on the bill</span><input className="input" name="sort" type="number" min={0} defaultValue={d?.sort ?? 10} /></label>
          <div className="checks full">
            <label className="check"><input type="checkbox" name="once" defaultChecked={d?.once} /> Only once per customer</label>
            <label className="check"><input type="checkbox" name="active" defaultChecked={d?.active ?? true} /> Turned on</label>
          </div>
        </div>
        {(state?.error || del?.error) && <div className="alert" style={{ marginTop: 12 }}>{state?.error || del?.error}</div>}
        <div className="form-foot">
          <button type="button" className="btn ghost" onClick={close}>Cancel</button>
          <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        </div>
      </form>
      {d && (
        <form action={delAction} style={{ marginTop: -36 }}>
          <input type="hidden" name="id" value={d.id} />
          <button className="btn ghost sm" disabled={delPending} style={{ color: "var(--bad)" }}>Delete discount</button>
        </form>
      )}
    </>
  );
}

export function RulesForm({ rules }: { rules: PointRule[] }) {
  const [state, action, pending] = useActionState<LResult, FormData>(saveRules, undefined);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (state?.ok) setDirty(false);
  }, [state]);
  return (
    <form onSubmit={keepValues(action)} onChange={() => setDirty(true)} noValidate>
      <table className="tbl">
        <thead><tr><th>Rule</th><th style={{ width: 110 }}>Points</th><th style={{ width: 70 }}>On</th></tr></thead>
        <tbody>
          {(Object.keys(RULE_LABEL) as PointRule["type"][]).map((t) => {
            const r = rules.find((x) => x.type === t);
            return (
              <tr key={t}>
                <td>{RULE_LABEL[t]}</td>
                <td><input className="input" style={{ height: 34 }} type="number" min={0} name={`${t}:points`} defaultValue={r?.points ?? 0} aria-label={`${RULE_LABEL[t]} points`} /></td>
                <td><input type="checkbox" name={`${t}:active`} defaultChecked={r?.active ?? false} aria-label={`${RULE_LABEL[t]} on`} style={{ accentColor: "var(--brand)", width: 18, height: 18 }} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {state?.error && <div className="alert" style={{ marginTop: 10 }}>{state.error}</div>}
      <div className="form-foot" style={{ alignItems: "center" }}>
        {state?.ok && !dirty && <span className="meta" style={{ marginRight: "auto" }}>Saved. Points are recalculated from every bill.</span>}
        <button className="btn" disabled={pending || !dirty}>{pending ? "Saving…" : "Save point rules"}</button>
      </div>
    </form>
  );
}

export function TierSheet({ t }: { t?: Tier }) {
  return (
    <Sheet trigger={t ? "Edit" : "+ New tier"} title={t ? `Edit ${t.name}` : "New tier"} className={t ? "btn ghost sm" : "btn ghost sm"}>
      {(close) => <TierForm t={t} close={close} />}
    </Sheet>
  );
}
function TierForm({ t, close }: { t?: Tier; close: () => void }) {
  const [state, action, pending] = useActionState<LResult, FormData>(saveTier, undefined);
  const [del, delAction] = useActionState<LResult, FormData>(deleteTier, undefined);
  useClose(state, close);
  useClose(del, close);
  return (
    <>
      <form onSubmit={keepValues(action)} noValidate>
        <input type="hidden" name="id" value={t?.id ?? ""} />
        <div className="form-grid">
          <label className="field"><span>Name</span><input className="input" name="name" defaultValue={t?.name} autoFocus /></label>
          <label className="field"><span>From points</span><input className="input" name="minPoints" type="number" min={0} defaultValue={t?.minPoints ?? 0} /></label>
          <label className="field full"><span>Benefit (shown to staff)</span><input className="input" name="benefit" defaultValue={t?.benefit ?? ""} /></label>
        </div>
        {(state?.error || del?.error) && <div className="alert" style={{ marginTop: 12 }}>{state?.error || del?.error}</div>}
        <div className="form-foot">
          <button type="button" className="btn ghost" onClick={close}>Cancel</button>
          <button className="btn" disabled={pending}>Save tier</button>
        </div>
      </form>
      {t && (
        <form action={delAction} style={{ marginTop: -36 }}>
          <input type="hidden" name="id" value={t.id} />
          <button className="btn ghost sm" style={{ color: "var(--bad)" }}>Delete tier</button>
        </form>
      )}
    </>
  );
}
