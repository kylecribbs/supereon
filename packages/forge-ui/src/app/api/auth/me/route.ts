import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/api-helpers";
import { queryOne } from "@/lib/db";

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Not authenticated",
        },
      },
      { status: 401 },
    );
  }

  // Read fresh role from DB (JWT may be stale)
  const user = await queryOne<{
    id: string;
    email: string;
    name: string;
    role: string;
  }>(
    "SELECT id, email, name, role FROM forge_ui.users WHERE id = $1",
    [userId],
  );

  if (!user) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "User not found" } },
      { status: 401 },
    );
  }

  return NextResponse.json({ data: user });
}
