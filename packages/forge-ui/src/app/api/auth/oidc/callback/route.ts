import { NextRequest, NextResponse } from "next/server";
import { handleOIDCCallback } from "@/lib/oidc";
import { createSessionToken } from "@/lib/auth";
import type { SessionUser } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(url.searchParams.get("error_description") ?? error)}`, request.url),
    );
  }

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=no_code", request.url));
  }

  const result = await handleOIDCCallback(code);

  if (!result.success || !result.user) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(result.error ?? "SSO failed")}`, request.url),
    );
  }

  // Create session token
  const sessionUser: SessionUser = {
    id: result.user.id,
    email: result.user.email,
    name: result.user.name,
    role: result.user.role as "admin" | "user",
  };
  const token = await createSessionToken(sessionUser);

  // Set cookie and redirect to dashboard
  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set("forge_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7, // 7 days
    path: "/",
  });

  return response;
}
