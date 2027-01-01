import { NextResponse, type NextRequest } from "next/server";

/*
 * Production hosts (NEXT_PUBLIC_ROOT_DOMAIN=dayankahandawaladance.com):
 *   dayankahandawaladance.com        -> public website (academy landing page)
 *   dayankahandawaladance.com/login  -> login, system picker, account pages
 *   pos.…     -> /pos/*      class.… -> /classes/*      admin.… -> /admin/*
 * Locally (no root domain) the same pages are served at /pos, /classes and /admin.
 *
 * The middleware only checks that a session cookie exists. The session itself,
 * the role and every permission are checked again on the server in each layout and action.
 */
const ROOT = process.env.NEXT_PUBLIC_ROOT_DOMAIN || "";
const PROTO = process.env.NEXT_PUBLIC_PROTOCOL || "https";
const SUBS: Record<string, string> = { pos: "/pos", class: "/classes", admin: "/admin" };
const SYSTEM_PATHS = Object.values(SUBS);
const PUBLIC_FILES = /\.(?:png|jpg|jpeg|svg|ico|webp|mp4|webmanifest|js|css|txt|woff2?)$/;
const COOKIE = "dk_session";
// Extra trusted addresses (e.g. this GitHub Codespace), from next.config.ts
const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS_LIST ?? "").split(",").filter(Boolean);
// Fetched by the browser without cookies when installing the app
const OPEN_PATHS = /\/app-manifest$/;

/** The request's Origin (or Referer) is this host, or another of our subdomains. */
function sameSite(req: NextRequest, host: string) {
  const from = req.headers.get("origin") || req.headers.get("referer");
  if (!from) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const u = new URL(from);
    const h = u.hostname.toLowerCase();
    return h === host || EXTRA_ORIGINS.includes(u.host.toLowerCase()) || EXTRA_ORIGINS.includes(h) || (ROOT !== "" && (h === ROOT || h.endsWith(`.${ROOT}`)));
  } catch {
    return false;
  }
}

export function middleware(req: NextRequest) {
  const url = req.nextUrl;
  // Behind a proxy (Nginx, GitHub Codespaces) the public name is in X-Forwarded-Host
  const host = (req.headers.get("x-forwarded-host")?.split(",")[0].trim() || req.headers.get("host") || "").split(":")[0].toLowerCase();
  const hasSession = Boolean(req.cookies.get(COOKIE)?.value) || OPEN_PATHS.test(url.pathname);

  // API writes must come from our own pages (blocks cross-site requests riding on the cookie)
  if (url.pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !sameSite(req, host)) {
    return NextResponse.json({ error: "Cross-site request refused" }, { status: 403 });
  }
  // API routes check the session themselves and live at the same path on every host
  if (url.pathname.startsWith("/_next") || url.pathname.startsWith("/api/") || PUBLIC_FILES.test(url.pathname)) {
    return NextResponse.next();
  }

  // ---- production: subdomain routing ----
  if (ROOT && host.endsWith(`.${ROOT}`)) {
    const sub = host.slice(0, -(ROOT.length + 1));
    const base = SUBS[sub];
    if (!base) return NextResponse.redirect(`${PROTO}://${ROOT}/login`);
    if (!hasSession) {
      const back = `${PROTO}://${host}${url.pathname}${url.search}`;
      return NextResponse.redirect(`${PROTO}://${ROOT}/login?next=${encodeURIComponent(back)}`);
    }
    if (url.pathname.startsWith(base)) return NextResponse.next();
    const rewritten = url.clone();
    rewritten.protocol = "http:";
    rewritten.pathname = `${base}${url.pathname === "/" ? "" : url.pathname}`;
    return NextResponse.rewrite(rewritten);
  }

  // ---- main domain (production) or localhost ----
  // The public website lives at "/" on the main domain (and locally)
  if (url.pathname === "/") return NextResponse.next();
  if (ROOT && SYSTEM_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) {
    // System pages only on their own subdomain in production
    const [, first, ...rest] = url.pathname.split("/");
    const sub = Object.entries(SUBS).find(([, p]) => p === `/${first}`)?.[0];
    return NextResponse.redirect(`${PROTO}://${sub}.${ROOT}/${rest.join("/")}${url.search}`);
  }
  const needsLogin = SYSTEM_PATHS.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`)) || url.pathname === "/select";
  if (needsLogin && !hasSession) {
    const login = new URL("/login", req.url);
    login.searchParams.set("next", `${url.pathname}${url.search}`);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
