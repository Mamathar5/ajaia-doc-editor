import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  DocumentRecord,
  StoreData,
  TipTapDoc,
} from "@/types/document";
import { DEMO_USERS } from "@/lib/users";
import { createEmptyTipTapDoc } from "@/lib/importParser";

const DEFAULT_STORE_PATH = path.join(process.cwd(), "data", "store.json");

function buildInitialStore(): StoreData {
  const now = new Date().toISOString();
  return {
    users: DEMO_USERS,
    documents: [
      {
        id: "doc-welcome-guide",
        title: "Product Specification: Document Editor",
        ownerEmail: "mamatha@ajaia.demo",
        sharedWith: ["reviewer@ajaia.demo"],
        createdAt: now,
        updatedAt: now,
        content: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1 },
              content: [{ type: "text", text: "Ajaia Document Editor Overview" }],
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Welcome! This workspace demonstrates persistent rich-text editing powered by ",
                },
                { type: "text", text: "TipTap", marks: [{ type: "bold" }] },
                {
                  type: "text",
                  text: " and a server-side JSON store.",
                },
              ],
            },
            {
              type: "heading",
              attrs: { level: 2 },
              content: [{ type: "text", text: "Key Capabilities" }],
            },
            {
              type: "bulletList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "Switch between demo users in one click from the header.",
                        },
                      ],
                    },
                  ],
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "Import .txt or .md files into editable documents.",
                        },
                      ],
                    },
                  ],
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "Share documents by email with collaborators.",
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
      {
        id: "doc-q4-notes",
        title: "Architecture & Release Notes",
        ownerEmail: "mamatha@ajaia.demo",
        sharedWith: [],
        createdAt: now,
        updatedAt: now,
        content: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1 },
              content: [{ type: "text", text: "Architecture & Release Notes" }],
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Draft notes owned exclusively by Mamatha. Use the Share button to grant access to reviewer@ajaia.demo.",
                },
              ],
            },
          ],
        },
      },
      {
        id: "doc-review-checklist",
        title: "Review Feedback Checklist",
        ownerEmail: "reviewer@ajaia.demo",
        sharedWith: [],
        createdAt: now,
        updatedAt: now,
        content: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1 },
              content: [{ type: "text", text: "Review Feedback Checklist" }],
            },
            {
              type: "orderedList",
              content: [
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: "Verify rich text formatting tools and Save." },
                      ],
                    },
                  ],
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: "Test .txt / .md import and error handling." },
                      ],
                    },
                  ],
                },
                {
                  type: "listItem",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        { type: "text", text: "Confirm shared documents appear under Shared With Me." },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    ],
  };
}

let writeQueue: Promise<unknown> = Promise.resolve();

function enqueueStoreOp<T>(op: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(op, op);
  writeQueue = next.catch(() => undefined);
  return next;
}

async function ensureStoreFile(storePath: string): Promise<StoreData> {
  try {
    const raw = await fs.readFile(storePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    if (
      !parsed ||
      !Array.isArray(parsed.users) ||
      !Array.isArray(parsed.documents)
    ) {
      throw new Error("Invalid store shape");
    }
    return {
      users: parsed.users.length > 0 ? parsed.users : DEMO_USERS,
      documents: parsed.documents,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || err instanceof SyntaxError || (err as Error).message === "Invalid store shape") {
      const initial = buildInitialStore();
      await writeStoreAtomic(storePath, initial);
      return initial;
    }
    throw err;
  }
}

async function writeStoreAtomic(
  storePath: string,
  data: StoreData
): Promise<void> {
  const dir = path.dirname(storePath);
  await fs.mkdir(dir, { recursive: true });
  const tempPath = `${storePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tempPath, storePath);
}

export async function readStore(
  storePath: string = DEFAULT_STORE_PATH
): Promise<StoreData> {
  return enqueueStoreOp(() => ensureStoreFile(storePath));
}

export async function listDocumentsForUser(
  userEmail: string,
  storePath: string = DEFAULT_STORE_PATH
): Promise<{
  myDocuments: DocumentRecord[];
  sharedWithMe: DocumentRecord[];
}> {
  const normalized = userEmail.trim().toLowerCase();
  const store = await readStore(storePath);

  const sorted = [...store.documents].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  const myDocuments = sorted.filter(
    (doc) => doc.ownerEmail.toLowerCase() === normalized
  );
  const sharedWithMe = sorted.filter(
    (doc) =>
      doc.ownerEmail.toLowerCase() !== normalized &&
      doc.sharedWith.some((email) => email.toLowerCase() === normalized)
  );

  return { myDocuments, sharedWithMe };
}

export async function getDocumentForUser(
  id: string,
  userEmail: string,
  storePath: string = DEFAULT_STORE_PATH
): Promise<{
  status: "ok" | "not_found" | "forbidden";
  document?: DocumentRecord;
}> {
  const normalized = userEmail.trim().toLowerCase();
  const store = await readStore(storePath);
  const doc = store.documents.find((item) => item.id === id);

  if (!doc) {
    return { status: "not_found" };
  }

  const isOwner = doc.ownerEmail.toLowerCase() === normalized;
  const isShared = doc.sharedWith.some(
    (email) => email.toLowerCase() === normalized
  );

  if (!isOwner && !isShared) {
    return { status: "forbidden" };
  }

  return { status: "ok", document: doc };
}

export async function createDocument(
  input: {
    title?: string;
    content?: TipTapDoc;
    ownerEmail: string;
  },
  storePath: string = DEFAULT_STORE_PATH
): Promise<DocumentRecord> {
  return enqueueStoreOp(async () => {
    const store = await ensureStoreFile(storePath);
    const now = new Date().toISOString();
    const title = input.title?.trim() || "Untitled Document";
    const doc: DocumentRecord = {
      id: `doc-${crypto.randomUUID().slice(0, 8)}`,
      title,
      content: input.content ?? createEmptyTipTapDoc(),
      ownerEmail: input.ownerEmail.trim().toLowerCase(),
      sharedWith: [],
      createdAt: now,
      updatedAt: now,
    };
    store.documents.unshift(doc);
    await writeStoreAtomic(storePath, store);
    return doc;
  });
}

export async function updateDocumentForUser(
  id: string,
  userEmail: string,
  updates: {
    title?: string;
    content?: TipTapDoc;
  },
  storePath: string = DEFAULT_STORE_PATH
): Promise<{
  status: "ok" | "not_found" | "forbidden" | "bad_request";
  document?: DocumentRecord;
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const store = await ensureStoreFile(storePath);
    const index = store.documents.findIndex((item) => item.id === id);
    if (index === -1) {
      return { status: "not_found", error: "Document not found." };
    }

    const existing = store.documents[index];
    const normalized = userEmail.trim().toLowerCase();
    const isOwner = existing.ownerEmail.toLowerCase() === normalized;
    const isShared = existing.sharedWith.some(
      (email) => email.toLowerCase() === normalized
    );

    if (!isOwner && !isShared) {
      return { status: "forbidden", error: "You do not have access to this document." };
    }

    if (updates.title !== undefined && !isOwner) {
      return {
        status: "forbidden",
        error: "Only the document owner can rename this document.",
      };
    }

    const nextTitle =
      updates.title !== undefined ? updates.title.trim() : existing.title;
    if (!nextTitle) {
      return { status: "bad_request", error: "Document title cannot be empty." };
    }

    const updated: DocumentRecord = {
      ...existing,
      title: nextTitle,
      content: updates.content ?? existing.content,
      updatedAt: new Date().toISOString(),
    };

    store.documents[index] = updated;
    await writeStoreAtomic(storePath, store);
    return { status: "ok", document: updated };
  });
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function shareDocumentWithEmail(
  id: string,
  ownerEmail: string,
  targetEmail: string,
  storePath: string = DEFAULT_STORE_PATH
): Promise<{
  status: "ok" | "not_found" | "forbidden" | "bad_request";
  document?: DocumentRecord;
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const store = await ensureStoreFile(storePath);
    const index = store.documents.findIndex((item) => item.id === id);
    if (index === -1) {
      return { status: "not_found", error: "Document not found." };
    }

    const existing = store.documents[index];
    const normalizedOwner = ownerEmail.trim().toLowerCase();
    const normalizedTarget = targetEmail.trim().toLowerCase();

    if (existing.ownerEmail.toLowerCase() !== normalizedOwner) {
      return {
        status: "forbidden",
        error: "Only the document owner can share this document.",
      };
    }

    if (!EMAIL_REGEX.test(normalizedTarget)) {
      return {
        status: "bad_request",
        error: "Please enter a valid email address.",
      };
    }

    if (normalizedTarget === normalizedOwner) {
      return {
        status: "bad_request",
        error: "You already own this document.",
      };
    }

    const alreadyShared = existing.sharedWith.some(
      (email) => email.toLowerCase() === normalizedTarget
    );

    if (alreadyShared) {
      return { status: "ok", document: existing };
    }

    const updated: DocumentRecord = {
      ...existing,
      sharedWith: [...existing.sharedWith, normalizedTarget],
      updatedAt: new Date().toISOString(),
    };

    store.documents[index] = updated;
    await writeStoreAtomic(storePath, store);
    return { status: "ok", document: updated };
  });
}

export async function unshareDocumentWithEmail(
  id: string,
  ownerEmail: string,
  targetEmail: string,
  storePath: string = DEFAULT_STORE_PATH
): Promise<{
  status: "ok" | "not_found" | "forbidden";
  document?: DocumentRecord;
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const store = await ensureStoreFile(storePath);
    const index = store.documents.findIndex((item) => item.id === id);
    if (index === -1) {
      return { status: "not_found", error: "Document not found." };
    }

    const existing = store.documents[index];
    const normalizedOwner = ownerEmail.trim().toLowerCase();
    const normalizedTarget = targetEmail.trim().toLowerCase();

    if (existing.ownerEmail.toLowerCase() !== normalizedOwner) {
      return {
        status: "forbidden",
        error: "Only the document owner can manage sharing.",
      };
    }

    const updated: DocumentRecord = {
      ...existing,
      sharedWith: existing.sharedWith.filter(
        (email) => email.toLowerCase() !== normalizedTarget
      ),
      updatedAt: new Date().toISOString(),
    };

    store.documents[index] = updated;
    await writeStoreAtomic(storePath, store);
    return { status: "ok", document: updated };
  });
}

export async function deleteDocumentForUser(
  id: string,
  userEmail: string,
  storePath: string = DEFAULT_STORE_PATH
): Promise<{
  status: "ok" | "not_found" | "forbidden";
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const store = await ensureStoreFile(storePath);
    const index = store.documents.findIndex((item) => item.id === id);
    if (index === -1) {
      return { status: "not_found", error: "Document not found." };
    }

    const existing = store.documents[index];
    const normalized = userEmail.trim().toLowerCase();
    if (existing.ownerEmail.toLowerCase() !== normalized) {
      return {
        status: "forbidden",
        error: "Only the document owner can delete this document.",
      };
    }

    store.documents.splice(index, 1);
    await writeStoreAtomic(storePath, store);
    return { status: "ok" };
  });
}
