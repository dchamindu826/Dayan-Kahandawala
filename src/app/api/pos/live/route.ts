import { posUser } from "@/lib/pos/api-auth";
import { onPosChange } from "@/lib/pos/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Server-Sent Events: "changed" whenever any device or the stock hub saves something. */
export async function GET(req: Request) {
  const user = await posUser();
  if (user instanceof Response) return user;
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
      // Several saves in a row -> one event
      const off = onPosChange(() => {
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
