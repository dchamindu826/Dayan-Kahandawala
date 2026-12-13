import { manifestFor } from "@/lib/apps";

export const dynamic = "force-static";

export function GET() {
  return new Response(JSON.stringify(manifestFor("pos")), { headers: { "content-type": "application/manifest+json" } });
}
