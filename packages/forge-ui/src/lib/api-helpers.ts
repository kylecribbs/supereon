import { headers } from "next/headers";
import { queryOne } from "./db";

export async function getCurrentUserId(): Promise<string> {
  const h = await headers();
  return h.get("x-user-id") ?? "";
}

export async function getCurrentUserEmail(): Promise<string> {
  const h = await headers();
  return h.get("x-user-email") ?? "";
}

export async function getCurrentUserRole(): Promise<string> {
  // Check DB for the latest role (JWT may be stale)
  const userId = await getCurrentUserId();
  if (!userId) return "";
  const user = await queryOne<{ role: string }>(
    "SELECT role FROM forge_ui.users WHERE id = $1",
    [userId],
  );
  return user?.role ?? "";
}

export async function isAdmin(): Promise<boolean> {
  const role = await getCurrentUserRole();
  return role === "admin";
}

export function jsonResponse(data: unknown, status = 200) {
  return Response.json(data, { status });
}

export function errorResponse(message: string, status = 400) {
  return Response.json(
    { error: { code: status.toString(), message } },
    { status },
  );
}
