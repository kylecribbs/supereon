import { NextRequest, NextResponse } from "next/server";
import { registerUser, createSessionToken, setSessionCookie } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password, name } = body as {
      email?: string;
      password?: string;
      name?: string;
    };

    if (!email || !password || !name) {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_INPUT",
            message: "Email, password, and name are required",
          },
        },
        { status: 400 },
      );
    }

    const user = await registerUser(email, password, name);
    const token = await createSessionToken(user);
    await setSessionCookie(token);

    return NextResponse.json({ data: user }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "An unexpected error occurred";

    if (
      message.includes("already exists") ||
      message.includes("Invalid email") ||
      message.includes("must be at least")
    ) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message,
          },
        },
        { status: 400 },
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
