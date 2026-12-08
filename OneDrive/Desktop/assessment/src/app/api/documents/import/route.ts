import { NextRequest, NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth";
import {
  extractTitleFromFilename,
  textToTipTapDoc,
  validateImportFile,
} from "@/lib/importParser";
import { createDocument } from "@/lib/store";
import { isKnownDemoUser } from "@/lib/users";

export async function POST(request: NextRequest) {
  try {
    const auth = resolveRequestUser(request);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: 401 });
    }

    let body: {
      filename?: unknown;
      content?: unknown;
      ownerEmail?: unknown;
    };
    try {
      body = (await request.json()) as {
        filename?: unknown;
        content?: unknown;
        ownerEmail?: unknown;
      };
    } catch {
      return NextResponse.json(
        {
          error:
            "Invalid JSON payload. Expected { filename, content, ownerEmail }.",
        },
        { status: 400 }
      );
    }

    if (typeof body.filename !== "string" || !body.filename.trim()) {
      return NextResponse.json(
        { error: "Please select a .txt or .md file to import." },
        { status: 400 }
      );
    }

    if (typeof body.content !== "string") {
      return NextResponse.json(
        { error: "File content must be plain text or Markdown." },
        { status: 400 }
      );
    }

    const validation = validateImportFile(body.filename);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    let ownerEmail = auth.user.email;
    if (typeof body.ownerEmail === "string" && body.ownerEmail.trim()) {
      const candidateOwner = body.ownerEmail.trim().toLowerCase();
      if (!isKnownDemoUser(candidateOwner)) {
        return NextResponse.json(
          { error: `Unknown demo user: ${body.ownerEmail}` },
          { status: 401 }
        );
      }
      ownerEmail = candidateOwner;
    }

    const content = textToTipTapDoc(body.content, validation.extension);
    const title = extractTitleFromFilename(body.filename);

    const document = await createDocument({
      title,
      content,
      ownerEmail,
    });

    return NextResponse.json({ document }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to import document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
