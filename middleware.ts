/**
 * Password lock for the whole app (dashboard + API), so a public Vercel URL doesn't expose invoices.
 * Set APP_PASSWORD in the environment. The browser then asks for a username (anything) and that password.
 * The landing page stays public. /api/cron is protected by CRON_SECRET instead.
 *
 * Analogy: the shop's shutter lock. The signboard (landing page) is visible from the street; the
 * ledger room (dashboard) needs the key.
 */
import { NextResponse, type NextRequest } from "next/server";

export const config = { matcher: ["/app/:path*", "/api/:path*", "/illustrations"] };

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function middleware(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next(); // not set: open (fine on your own computer)
  if (req.nextUrl.pathname === "/api/cron") return NextResponse.next();

  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const given = decoded.slice(decoded.indexOf(":") + 1);
      if (safeEqual(given, password)) return NextResponse.next();
    } catch {
      /* fall through */
    }
  }
  return new NextResponse("Password required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Bahi", charset="UTF-8"' } });
}
