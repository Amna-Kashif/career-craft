import { NextResponse, type NextRequest } from "next/server";

const PROTECTED = ["/dashboard", "/assessments", "/interview-studio", "/admin", "/onboarding"];
const SESSION_COOKIES = ["careercraft.session_token", "__Secure-careercraft.session_token"];

/**
 * Optimistic redirect only: it keeps signed-out visitors off app routes without a database call.
 * Real authorization happens on the server in every layout, action and route handler.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (hasSession) return NextResponse.next();
  const url = new URL("/sign-in", request.url);
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/dashboard/:path*", "/assessments/:path*", "/interview-studio/:path*", "/admin/:path*", "/onboarding"],
};
