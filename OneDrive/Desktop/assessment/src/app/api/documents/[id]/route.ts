import { NextRequest, NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth";
import {
  deleteDocumentForUser,
  getDocumentForUser,
  updateDocumentForUser,
} from "@/lib/store";
import type { TipTapDoc } from "@/types/document";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = resolveRequestUser(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const { id } = await context.params;
  const result = await getDocumentForUser(id, auth.user.email);

  if (result.status === "not_found") {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }
  if (result.status === "forbidden") {
    return NextResponse.json(
      { error: "You do not have access to this document." },
      { status: 403 }
    );
  }

  return NextResponse.json({ document: result.document });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = resolveRequestUser(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  let body: { title?: string; content?: TipTapDoc };
  try {
    body = (await request.json()) as { title?: string; content?: TipTapDoc };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { id } = await context.params;
  const result = await updateDocumentForUser(id, auth.user.email, {
    title: body.title,
    content: body.content,
  });

  if (result.status === "not_found") {
    return NextResponse.json({ error: result.error }, { status: 404 });
  }
  if (result.status === "forbidden") {
    return NextResponse.json({ error: result.error }, { status: 403 });
  }
  if (result.status === "bad_request") {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ document: result.document });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = resolveRequestUser(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const { id } = await context.params;
  const result = await deleteDocumentForUser(id, auth.user.email);

  if (result.status === "not_found") {
    return NextResponse.json({ error: result.error }, { status: 404 });
  }
  if (result.status === "forbidden") {
    return NextResponse.json({ error: result.error }, { status: 403 });
  }

  return NextResponse.json({ deleted: true, id });
}
