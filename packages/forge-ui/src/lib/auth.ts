import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { query, queryOne } from "./db";

// ── Configuration ──
const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? "forge-ui-dev-secret-change-in-production",
);

const SESSION_COOKIE = "forge_session";
const TOKEN_EXPIRY = "24h";
const BCRYPT_ROUNDS = 12;

// ── Types ──

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
}

interface DbUser {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: "admin" | "user";
  created_at: string;
  updated_at: string;
}

// ── Password utilities ──

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// ── User management ──

export async function registerUser(
  email: string,
  password: string,
  name: string,
): Promise<SessionUser> {
  // Validate input
  if (!email || !password || !name) {
    throw new Error("Email, password, and name are required");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters");
  }
  if (!email.includes("@")) {
    throw new Error("Invalid email address");
  }

  // Check for existing user
  const existing = await queryOne<DbUser>(
    "SELECT id FROM forge_ui.users WHERE email = $1",
    [email.toLowerCase()],
  );
  if (existing) {
    throw new Error("An account with this email already exists");
  }

  // Create user
  const passwordHash = await hashPassword(password);
  const user = await queryOne<DbUser>(
    `INSERT INTO forge_ui.users (email, password_hash, name, role)
     VALUES ($1, $2, $3, 'user')
     RETURNING id, email, password_hash, name, role, created_at, updated_at`,
    [email.toLowerCase(), passwordHash, name],
  );

  if (!user) {
    throw new Error("Failed to create user");
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export async function loginUser(
  email: string,
  password: string,
): Promise<SessionUser> {
  if (!email || !password) {
    throw new Error("Email and password are required");
  }

  const user = await queryOne<DbUser>(
    "SELECT id, email, password_hash, name, role FROM forge_ui.users WHERE email = $1",
    [email.toLowerCase()],
  );

  if (!user) {
    throw new Error("Invalid email or password");
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    throw new Error("Invalid email or password");
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

// ── JWT Session management ──

export async function createSessionToken(user: SessionUser): Promise<string> {
  const token = await new SignJWT({
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(TOKEN_EXPIRY)
    .sign(JWT_SECRET);

  // Store session in database
  const tokenHash = await hashPassword(token);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

  await query(
    `INSERT INTO forge_ui.user_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [user.id, tokenHash, expiresAt.toISOString()],
  );

  return token;
}

export async function verifySessionToken(
  token: string,
): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return {
      id: payload.sub ?? "",
      email: (payload.email as string) ?? "",
      name: (payload.name as string) ?? "",
      role: (payload.role as "admin" | "user") ?? "user",
    };
  } catch {
    return null;
  }
}

// ── Cookie helpers ──

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.FORGE_COOKIE_SECURE === "true",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24, // 24 hours
  });
}

export async function getSessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

// ── Current user ──

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = await getSessionToken();
  if (!token) return null;
  return verifySessionToken(token);
}

// ── Cleanup expired sessions (call periodically) ──

export async function cleanupExpiredSessions(): Promise<void> {
  await query(
    "DELETE FROM forge_ui.user_sessions WHERE expires_at < NOW()",
  );
}

// ── Aliases for backward compatibility ──

export const verifySession = verifySessionToken;
export const createSession = createSessionToken;
