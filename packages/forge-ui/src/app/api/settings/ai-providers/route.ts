import { NextResponse } from "next/server";
import { listAIProviders, createAIProvider } from "@/lib/settings";

export async function GET() {
  try {
    const providers = await listAIProviders();
    // Mask API keys in response
    const masked = providers.map(p => ({
      ...p,
      api_key_encrypted: p.api_key_encrypted ? "••••••••" : null,
    }));
    return NextResponse.json({ data: masked });
  } catch (error) {
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to list AI providers" } },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const provider = await createAIProvider({
      name: body.name,
      provider_type: body.provider_type,
      api_url: body.api_url,
      api_key: body.api_key,
      config: body.config,
    });
    return NextResponse.json({ data: { ...provider, api_key_encrypted: provider.api_key_encrypted ? "••••••••" : null } }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to create AI provider" } },
      { status: 500 }
    );
  }
}
