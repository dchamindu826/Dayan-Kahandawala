import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { gatewayReady, getClassSettings } from "@/lib/classes/sms";
import { PageHead, Tile } from "@/components/AppShell";
import { GatewayButtons, SettingsForm, TestSms } from "../OfficeForms";

export const metadata = { title: "SMS & settings" };

const KIND: Record<string, string> = { attendance: "Attended", fee: "Fee paid", absent: "Absent", test: "Test" };
const STATUS: Record<string, string> = { queued: "badge today", sent: "badge ok", failed: "badge late", off: "badge pending" };

export default async function Settings() {
  await requireUser({ system: "classes", permission: "classes.settings" });
  const [settings, log, counts] = await Promise.all([
    getClassSettings(),
    db.select({ m: schema.smsMessages, student: schema.students.name }).from(schema.smsMessages).leftJoin(schema.students, eq(schema.smsMessages.studentId, schema.students.id)).orderBy(desc(schema.smsMessages.createdAt)).limit(100),
    db.select({ status: schema.smsMessages.status, n: sql<number>`count(*)::int` }).from(schema.smsMessages).where(sql`${schema.smsMessages.createdAt} > now() - interval '30 days'`).groupBy(schema.smsMessages.status),
  ]);
  const c = (s: string) => counts.find((x) => x.status === s)?.n ?? 0;
  const ready = gatewayReady();

  return (
    <>
      <PageHead title="SMS & settings" sub="Parent messages through Dialog eSMS" />
      <div className="tiles">
        <Tile label="Gateway" value={ready ? "Connected" : "Not set up"} hint={ready ? `Sender: ${process.env.DIALOG_ESMS_MASK}` : "Add DIALOG_ESMS_API_KEY and DIALOG_ESMS_MASK to the server .env"} />
        <Tile label="Sent (30 days)" value={c("sent")} />
        <Tile label="Waiting" value={c("queued")} />
        <Tile label="Failed / not sent" value={c("failed") + c("off")} />
      </div>
      <div className="grid2">
        <div className="card glass"><h2>Messages</h2><SettingsForm settings={settings} /></div>
        <div className="card glass">
          <h2>Gateway</h2>
          <p className="meta" style={{ marginTop: -6 }}>The API key is kept only on the server, never in the browser.</p>
          <div style={{ display: "grid", gap: 10 }}>
            <TestSms />
            <GatewayButtons />
          </div>
        </div>
      </div>
      <div className="card glass" style={{ overflowX: "auto" }}>
        <h2>Last 100 messages</h2>
        <table className="tbl">
          <tbody>
            {log.length === 0 && <tr><td style={{ color: "var(--muted)" }}>No messages yet.</td></tr>}
            {log.map(({ m, student }) => (
              <tr key={m.id}>
                <td style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>{m.createdAt.toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                <td>{student ?? "—"}<div className="meta">{m.to} · {KIND[m.kind] ?? m.kind}</div></td>
                <td style={{ fontSize: 13, maxWidth: 420 }}>{m.text}</td>
                <td><span className={STATUS[m.status]}>{m.status === "off" ? "Not sent" : m.status[0].toUpperCase() + m.status.slice(1)}</span>{m.error && <div className="meta">{m.error}</div>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
