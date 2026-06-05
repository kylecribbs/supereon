import { NextResponse } from "next/server";
import { listDBProviders, createDBProvider } from "@/lib/settings";

export async function GET() {
  try {
    const providers = await listDBProviders();
    const masked = providers.map(p => ({
      ...p,
      password_encrypted: p.password_encrypted ? "••••••••" : null,
    }));
    return NextResponse.json({ data: masked });
  } catch (error) {
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to list DB providers" } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const provider = await createDBProvider({
      name: body.name,
      host: body.host,
      port: body.port,
      database: body.database,
      username: body.username,
      password: body.password,
      config: body.config,
    });
    return NextResponse.json({ data: { ...provider, password_encrypted: provider.password_encrypted ? "••••••••" : null } }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to create DB provider" } },
      { status: 500 }
    );
  }
}
