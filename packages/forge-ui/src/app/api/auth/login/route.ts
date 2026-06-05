import { NextRequest, NextResponse } from "next/server";
import { loginUser, createSessionToken, setSessionCookie } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = body as {
      email?: string;
      password?: string;
    };

    if (!email || !password) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_INPUT",
            message: "Email and password are required",
          },
        },
        { status: 400 },
      );
    }

    const user = await loginUser(email, password);
    const token = await createSessionToken(user);
    await setSessionCookie(token);

    return NextResponse.json({ data: user });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "An unexpected error occurred";

    if (message === "Invalid email or password") {
      return NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message,
          },
        },
        { status: 401 },
      );
    }

    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message,
        },
      },
      { status: 500 },
    );
  }
}
