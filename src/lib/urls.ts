import { SYSTEMS, type SystemKey } from "./permissions";

/**
 * Production: each system lives on its own subdomain and the login on the main domain
 *   https://dayankahandawaladance.com/login
 *   https://pos.dayankahandawaladance.com   https://class.…   https://admin.…
 * Local development (NEXT_PUBLIC_ROOT_DOMAIN not set): everything on one host
 *   /login  /pos  /classes  /admin
 */
const ROOT = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "";
const PROTO = process.env.NEXT_PUBLIC_PROTOCOL || "https";

export const usesSubdomains = () => ROOT.length > 0;

/** Absolute URL (production) or path (local) of a system's start page. */
export function systemHome(system: SystemKey): string {
  return ROOT ? `${PROTO}://${SYSTEMS[system].subdomain}.${ROOT}/` : SYSTEMS[system].path;
}

/** Link inside a system. path is relative to the system, e.g. "/users". */
export function systemLink(system: SystemKey, path = "/"): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  return ROOT ? p : `${SYSTEMS[system].path}${p === "/" ? "" : p}`;
}

export function loginUrl(next?: string): string {
  const base = ROOT ? `${PROTO}://${ROOT}/login` : "/login";
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

export function pickerUrl(): string {
  return ROOT ? `${PROTO}://${ROOT}/select` : "/select";
}

/** Only allow redirects back to our own hosts. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next) return null;
  if (next.startsWith("/") && !next.startsWith("//")) return next;
  if (!ROOT) return null;
  try {
    const u = new URL(next);
    return u.hostname === ROOT || u.hostname.endsWith(`.${ROOT}`) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Which system a "next" URL points at, so we only send users where their role allows. */
export function systemOfUrl(url: string): SystemKey | null {
  for (const [key, s] of Object.entries(SYSTEMS) as [SystemKey, (typeof SYSTEMS)[SystemKey]][]) {
    if (ROOT) {
      try {
        if (new URL(url, `${PROTO}://${ROOT}`).hostname === `${s.subdomain}.${ROOT}`) return key;
      } catch {
        /* ignore */
      }
    } else if (url === s.path || url.startsWith(`${s.path}/`)) return key;
  }
  return null;
}
