import { NextRequest, NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth";
import {
  shareDocumentWithEmail,
  unshareDocumentWithEmail,
} from "@/lib/store";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = resolveRequestUser(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  let body: { email?: string };
  try {
    body = (await request.json()) as { email?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.email) {
    return NextResponse.json(
      { error: "Target email is required." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const result = await shareDocumentWithEmail(id, auth.user.email, body.email);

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

  let body: { email?: string };
  try {
    body = (await request.json()) as { email?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.email) {
    return NextResponse.json(
      { error: "Target email is required." },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  const result = await unshareDocumentWithEmail(
    id,
    auth.user.email,
    body.email
  );

  if (result.status === "not_found") {
    return NextResponse.json({ error: result.error }, { status: 404 });
  }
  if (result.status === "forbidden") {
    return NextResponse.json({ error: result.error }, { status: 403 });
  }

  return NextResponse.json({ document: result.document });
}
