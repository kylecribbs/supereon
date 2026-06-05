import { NextResponse } from "next/server";
import { getDBProvider, updateDBProvider, deleteDBProvider } from "@/lib/settings";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const provider = await getDBProvider(id);
    if (!provider) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Provider not found" } }, { status: 404 });
    return NextResponse.json({ data: { ...provider, password_encrypted: provider.password_encrypted ? "••••••••" : null } });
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
    const provider = await updateDBProvider(id, body);
    if (!provider) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Provider not found" } }, { status: 404 });
    return NextResponse.json({ data: { ...provider, password_encrypted: provider.password_encrypted ? "••••••••" : null } });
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
    await deleteDBProvider(id);
    return NextResponse.json({ data: { success: true } });
  } catch (error) {
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Failed to delete provider" } }, { status: 500 });
  }
}
