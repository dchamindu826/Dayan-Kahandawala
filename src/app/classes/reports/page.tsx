import { requireUser } from "@/lib/auth";
import { classBranches, pickBranch } from "@/lib/classes/queries";
import { monthReport } from "@/lib/classes/report";
import { addMonths, DAYS, monthName, nowLK, t12 } from "@/lib/classes/rules";
import { lkr } from "@/lib/money";
import { Empty, PageHead, Tile } from "@/components/AppShell";
import BranchPicker from "../BranchPicker";
import { ParamSelect } from "../OfficeForms";

export const metadata = { title: "Class reports" };

export default async function Reports({ searchParams }: { searchParams: Promise<{ month?: string; branch?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.reports" });
  const sp = await searchParams;
  const now = nowLK();
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : now.month;
  const branches = await classBranches(user);
  const branchId = pickBranch(branches, sp.branch);
  const rows = await monthReport(user, month, branchId);
  const tot = rows.reduce((a, r) => ({ col: a.col + r.collected, due: a.due + r.dueCents, inst: a.inst + r.institute, tch: a.tch + r.teacherShare }), { col: 0, due: 0, inst: 0, tch: 0 });
  const max = Math.max(1, ...rows.map((r) => r.collected));

  return (
    <>
      <PageHead
        title="Reports"
        sub={`${monthName(month)} · fees and attendance by class`}
        actions={
          <>
            <BranchPicker branches={branches} value={branchId} />
            <ParamSelect name="month" label="Month" value={month} options={Array.from({ length: 12 }, (_, i) => addMonths(now.month, -i)).map((m) => [m, monthName(m)])} />
          </>
        }
      />
      <div className="tiles">
        <Tile label="Fees collected" value={lkr(tot.col)} />
        <Tile label="Still due" value={lkr(tot.due)} hint="Enrolled students who have not paid this month" />
        <Tile label="Institute share" value={lkr(tot.inst)} />
        <Tile label="Teachers' share" value={lkr(tot.tch)} />
      </div>
      {rows.length === 0 ? <Empty title="No classes" /> : (
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Class</th><th style={{ textAlign: "right" }}>Paid</th><th style={{ width: 200 }}>Collected</th><th style={{ textAlign: "right" }}>Due</th><th style={{ textAlign: "right" }}>Attendance</th><th style={{ textAlign: "right" }}>Institute</th><th style={{ textAlign: "right" }}>Teacher</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td><b>{r.c.name}</b><div className="meta">{DAYS[r.c.dayOfWeek].slice(0, 3)} {t12(r.c.startTime)} · {r.teacher ?? "no teacher"}{!branchId ? ` · ${r.branch}` : ""}</div></td>
                  <td className="num">{r.paidCount} / {r.enrolled}</td>
                  <td>
                    <div style={{ display: "grid", gap: 4 }}>
                      <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{lkr(r.collected)}</span>
                      <span className="track" style={{ height: 6, borderRadius: 3, background: "rgba(60,30,80,.06)", overflow: "hidden" }}><i style={{ display: "block", height: "100%", width: `${(r.collected / max) * 100}%`, background: "#8a4b9e", borderRadius: 3 }} /></span>
                    </div>
                  </td>
                  <td className="num">{lkr(r.dueCents)}</td>
                  <td className="num">{r.rate === null ? "—" : `${r.rate}%`}<div className="meta">{r.sessions} class{r.sessions === 1 ? "" : "es"}</div></td>
                  <td className="num">{lkr(r.institute)}<div className="meta">{r.c.cutPct}%</div></td>
                  <td className="num">{lkr(r.teacherShare)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
