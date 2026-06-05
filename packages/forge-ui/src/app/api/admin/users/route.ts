import { getCurrentUserRole, jsonResponse, errorResponse } from "@/lib/api-helpers";
import { query } from "@/lib/db";
import { hashPassword } from "@/lib/auth";

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  created_at: string;
  updated_at: string;
  workspace_count: string;
}

export async function GET() {
  try {
    const role = await getCurrentUserRole();
    if (role !== "admin") {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const users = await query<UserRow>(
      `SELECT u.id, u.email, u.name, u.role, u.created_at, u.updated_at,
        (SELECT COUNT(*)::text FROM forge_ui.workspace_members WHERE user_id = u.id) as workspace_count
      FROM forge_ui.users u
      ORDER BY u.created_at DESC`,
    );

    return jsonResponse({ data: users });
  } catch (error) {
    console.error("[admin/users] GET error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to fetch users",
      500,
    );
  }
}

export async function POST(request: Request) {
  try {
    const role = await getCurrentUserRole();
    if (role !== "admin") {
      return errorResponse("Forbidden: admin access required", 403);
    }

    const body = await request.json();
    const { email, name, password, role: userRole } = body;

    if (!email || !name || !password) {
      return errorResponse("Email, name, and password are required", 400);
    }

    if (password.length < 8) {
      return errorResponse("Password must be at least 8 characters", 400);
    }

    if (!email.includes("@")) {
      return errorResponse("Invalid email address", 400);
    }

    // Check for existing user
    const existing = await query<{ id: string }>(
      "SELECT id FROM forge_ui.users WHERE email = $1",
      [email.toLowerCase()],
    );
    if (existing.length > 0) {
      return errorResponse("A user with this email already exists", 409);
    }

    const passwordHash = await hashPassword(password);
    const safeRole = userRole === "admin" ? "admin" : "user";

    const newUser = await query<UserRow>(
      `INSERT INTO forge_ui.users (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, name, role, created_at, updated_at`,
      [email.toLowerCase(), passwordHash, name, safeRole],
    );

    if (!newUser[0]) {
      return errorResponse("Failed to create user", 500);
    }

    return jsonResponse(
      {
        data: {
          ...newUser[0],
          workspace_count: "0",
        },
      },
      201,
    );
  } catch (error) {
    console.error("[admin/users] POST error:", error);
    return errorResponse(
      error instanceof Error ? error.message : "Failed to create user",
      500,
    );
  }
}
