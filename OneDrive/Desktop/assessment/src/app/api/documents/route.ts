import { NextRequest, NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth";
import { createDocument, listDocumentsForUser } from "@/lib/store";
import { DEMO_USERS } from "@/lib/users";
import type { TipTapDoc } from "@/types/document";

export async function GET(request: NextRequest) {
  try {
    const auth = resolveRequestUser(request);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: 401 });
    }

    const { myDocuments, sharedWithMe } = await listDocumentsForUser(
      auth.user.email
    );

    return NextResponse.json({
      activeUser: auth.user,
      users: DEMO_USERS,
      myDocuments,
      sharedWithMe,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load documents.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = resolveRequestUser(request);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: 401 });
    }

    let body: { title?: string; content?: TipTapDoc } = {};
    try {
      body = (await request.json()) as { title?: string; content?: TipTapDoc };
    } catch {
      body = {};
    }

    const document = await createDocument({
      title: body.title,
      content: body.content,
      ownerEmail: auth.user.email,
    });

    return NextResponse.json({ document }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
