import { NextRequest, NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth";
import {
  extractTitleFromFilename,
  textToTipTapDoc,
  validateImportFile,
} from "@/lib/importParser";
import { createDocument } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    const auth = resolveRequestUser(request);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: 401 });
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        {
          error:
            "Invalid upload payload. Expected multipart/form-data with a .txt or .md file.",
        },
        { status: 400 }
      );
    }

    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select a .txt or .md file to import." },
        { status: 400 }
      );
    }

    const validation = validateImportFile(file.name);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const text = await file.text();
    const content = textToTipTapDoc(text, validation.extension);
    const title = extractTitleFromFilename(file.name);

    const document = await createDocument({
      title,
      content,
      ownerEmail: auth.user.email,
    });

    return NextResponse.json({ document }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to import document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
