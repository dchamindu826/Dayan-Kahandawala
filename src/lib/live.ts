import "server-only";
import { sql } from "drizzle-orm";
import { Client } from "pg";
import { db } from "@/db";

/**
 * Live updates between devices through PostgreSQL LISTEN/NOTIFY.
 * One listening connection per server process, shared by every open screen.
 */
export type Channel = "pos_changed" | "classes_changed";
type Listener = () => void;

const g = globalThis as unknown as { liveListeners?: Map<Channel, Set<Listener>>; livePg?: Promise<Client> };
g.liveListeners ??= new Map();

export async function notify(channel: Channel, tx?: { execute: typeof db.execute }) {
  await (tx ?? db).execute(sql`select pg_notify(${channel}, ${String(Date.now())})`);
}

export function onChange(channel: Channel, fn: Listener) {
  const set = g.liveListeners!.get(channel) ?? new Set();
  set.add(fn);
  g.liveListeners!.set(channel, set);
  g.livePg ??= (async () => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query("LISTEN pos_changed");
    await c.query("LISTEN classes_changed");
    c.on("notification", (n) => g.liveListeners!.get(n.channel as Channel)?.forEach((l) => l()));
    c.on("error", () => {
      g.livePg = undefined;
    });
    return c;
  })();
  return () => set.delete(fn);
}

/** Server-Sent Events response: sends "changed" when the channel fires (merged 150 ms). */
export function liveResponse(req: Request, channel: Channel) {
  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream({
    start(ctrl) {
      const send = (s: string) => {
        try {
          ctrl.enqueue(enc.encode(s));
        } catch {
          stop();
        }
      };
      send("retry: 3000\n\n: connected\n\n");
      let t: ReturnType<typeof setTimeout> | null = null;
      const off = onChange(channel, () => {
        if (t) return;
        t = setTimeout(() => {
          t = null;
          send(`event: changed\ndata: ${Date.now()}\n\n`);
        }, 150);
      });
      const ping = setInterval(() => send(": ping\n\n"), 25_000);
      stop = () => {
        off();
        clearInterval(ping);
        if (t) clearTimeout(t);
        try {
          ctrl.close();
        } catch {}
      };
      req.signal.addEventListener("abort", stop);
    },
    cancel() {
      stop();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}
