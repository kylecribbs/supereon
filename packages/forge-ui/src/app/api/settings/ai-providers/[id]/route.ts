import { NextResponse } from "next/server";
import { getAIProvider, updateAIProvider, deleteAIProvider } from "@/lib/settings";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const provider = await getAIProvider(id);
    if (!provider) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Provider not found" } }, { status: 404 });
    return NextResponse.json({ data: { ...provider, api_key_encrypted: provider.api_key_encrypted ? "••••••••" : null } });
  } catch (error) {
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to get provider" } }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const body = await request.json();
    const provider = await updateAIProvider(id, body);
    if (!provider) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Provider not found" } }, { status: 404 });
    return NextResponse.json({ data: { ...provider, api_key_encrypted: provider.api_key_encrypted ? "••••••••" : null } });
  } catch (error) {
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to update provider" } }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    await deleteAIProvider(id);
    return NextResponse.json({ data: { success: true } });
  } catch (error) {
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to delete provider" } }, { status: 500 });
  }
}
