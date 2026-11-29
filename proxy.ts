import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/candidate",
  "/hr",
  "/coordinator",
  "/admin",
  "/org",
  "/settings",
  "/notifications",
  "/offers",
  "/submissions",
  "/cases",
  "/report",
  "/insights",
  "/dashboard",
  "/staff",
];

/** Enforces login gating at the proxy layer before protected routes render. */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (!isProtected) {
    return NextResponse.next();
  }

  const hasSessionCookie =
    request.cookies.has("better-auth.session_token") ||
    request.cookies.has("__Secure-better-auth.session_token");

  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/candidate/:path*",
    "/hr/:path*",
    "/coordinator/:path*",
    "/admin/:path*",
    "/org/:path*",
    "/settings/:path*",
    "/notifications/:path*",
    "/offers/:path*",
    "/submissions/:path*",
    "/cases/:path*",
    "/report/:path*",
    "/insights/:path*",
    "/dashboard/:path*",
    "/staff/:path*",
  ],
};
