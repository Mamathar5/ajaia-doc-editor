import { constants as fsConstants, promises as fs } from "node:fs";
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
const VERCEL_TMP_STORE_PATH = path.join("/tmp", "ajaia-store.json");
const READ_ONLY_ERROR_CODES = new Set(["EROFS", "EACCES", "EPERM"]);

export type StoreLocation =
  | string
  | {
      storePath?: string;
      fallbackPath?: string;
      seedPath?: string;
      forceVercel?: boolean;
    };

interface ResolvedLocation {
  primaryPath: string;
  fallbackPath: string;
  seedPath: string;
  isExplicitCustomPath: boolean;
  useFallbackDirectly: boolean;
}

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

function isReadOnlyFsError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  return typeof code === "string" && READ_ONLY_ERROR_CODES.has(code);
}

function parseStoreJson(raw: string): StoreData {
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
}

async function isPathWritable(filePath: string): Promise<boolean> {
  const dir = path.dirname(filePath);
  try {
    await fs.access(dir, fsConstants.W_OK);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      // Directory does not exist yet; check its nearest existing ancestor
      const parent = path.dirname(dir);
      if (parent === dir) return false;
      try {
        await fs.access(parent, fsConstants.W_OK);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  try {
    await fs.access(filePath, fsConstants.W_OK);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // File does not exist yet, but directory is writable
    return code === "ENOENT";
  }
}

function normalizeLocation(location?: StoreLocation): ResolvedLocation {
  if (typeof location === "string") {
    return {
      primaryPath: location,
      fallbackPath: VERCEL_TMP_STORE_PATH,
      seedPath: DEFAULT_STORE_PATH,
      isExplicitCustomPath: location !== DEFAULT_STORE_PATH,
      useFallbackDirectly: false,
    };
  }

  const primaryPath = location?.storePath ?? DEFAULT_STORE_PATH;
  const fallbackPath = location?.fallbackPath ?? VERCEL_TMP_STORE_PATH;
  const seedPath = location?.seedPath ?? DEFAULT_STORE_PATH;
  const useFallbackDirectly =
    Boolean(location?.forceVercel) || Boolean(process.env.VERCEL);

  return {
    primaryPath,
    fallbackPath,
    seedPath,
    isExplicitCustomPath: Boolean(location?.storePath),
    useFallbackDirectly,
  };
}

async function resolveActivePaths(location?: StoreLocation): Promise<{
  activePath: string;
  fallbackPath: string;
  seedPath: string;
  allowFallback: boolean;
}> {
  const resolved = normalizeLocation(location);

  if (resolved.useFallbackDirectly) {
    return {
      activePath: resolved.fallbackPath,
      fallbackPath: resolved.fallbackPath,
      seedPath: resolved.seedPath,
      allowFallback: false,
    };
  }

  if (resolved.isExplicitCustomPath && !location_has_fallback(location)) {
    return {
      activePath: resolved.primaryPath,
      fallbackPath: resolved.fallbackPath,
      seedPath: resolved.seedPath,
      allowFallback: false,
    };
  }

  const writable = await isPathWritable(resolved.primaryPath);
  if (!writable) {
    return {
      activePath: resolved.fallbackPath,
      fallbackPath: resolved.fallbackPath,
      seedPath: resolved.seedPath,
      allowFallback: false,
    };
  }

  return {
    activePath: resolved.primaryPath,
    fallbackPath: resolved.fallbackPath,
    seedPath: resolved.seedPath,
    allowFallback: true,
  };
}

function location_has_fallback(location?: StoreLocation): boolean {
  return typeof location === "object" && location !== null && Boolean(location.fallbackPath);
}

async function loadSeedStore(seedPath: string): Promise<StoreData> {
  try {
    const raw = await fs.readFile(seedPath, "utf8");
    return parseStoreJson(raw);
  } catch {
    return buildInitialStore();
  }
}

async function writeStoreAtomic(
  storePath: string,
  data: StoreData
): Promise<void> {
  const dir = path.dirname(storePath);
  await fs.mkdir(dir, { recursive: true });
  const tempPath = `${storePath}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
    await fs.rename(tempPath, storePath);
  } catch (err) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

async function writeStoreWithFallback(
  targetPath: string,
  fallbackPath: string,
  allowFallback: boolean,
  data: StoreData
): Promise<void> {
  try {
    await writeStoreAtomic(targetPath, data);
  } catch (err) {
    if (allowFallback && targetPath !== fallbackPath && isReadOnlyFsError(err)) {
      await writeStoreAtomic(fallbackPath, data);
      return;
    }
    throw err;
  }
}

async function ensureStoreFile(location?: StoreLocation): Promise<{
  store: StoreData;
  activePath: string;
  fallbackPath: string;
  allowFallback: boolean;
}> {
  const { activePath, fallbackPath, seedPath, allowFallback } =
    await resolveActivePaths(location);

  try {
    const raw = await fs.readFile(activePath, "utf8");
    return {
      store: parseStoreJson(raw),
      activePath,
      fallbackPath,
      allowFallback,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    const shouldInitialize =
      code === "ENOENT" ||
      err instanceof SyntaxError ||
      (err as Error).message === "Invalid store shape";

    if (!shouldInitialize) {
      throw err;
    }

    const initial =
      activePath !== seedPath
        ? await loadSeedStore(seedPath)
        : buildInitialStore();

    try {
      await writeStoreAtomic(activePath, initial);
      return { store: initial, activePath, fallbackPath, allowFallback };
    } catch (writeErr) {
      if (allowFallback && activePath !== fallbackPath && isReadOnlyFsError(writeErr)) {
        await writeStoreAtomic(fallbackPath, initial);
        return {
          store: initial,
          activePath: fallbackPath,
          fallbackPath,
          allowFallback: false,
        };
      }
      throw writeErr;
    }
  }
}

export async function readStore(
  location?: StoreLocation
): Promise<StoreData> {
  return enqueueStoreOp(async () => {
    const { store } = await ensureStoreFile(location);
    return store;
  });
}

export async function listDocumentsForUser(
  userEmail: string,
  location?: StoreLocation
): Promise<{
  myDocuments: DocumentRecord[];
  sharedWithMe: DocumentRecord[];
}> {
  const normalized = userEmail.trim().toLowerCase();
  const store = await readStore(location);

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
  location?: StoreLocation
): Promise<{
  status: "ok" | "not_found" | "forbidden";
  document?: DocumentRecord;
}> {
  const normalized = userEmail.trim().toLowerCase();
  const store = await readStore(location);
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
  location?: StoreLocation
): Promise<DocumentRecord> {
  return enqueueStoreOp(async () => {
    const { store, activePath, fallbackPath, allowFallback } =
      await ensureStoreFile(location);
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
    await writeStoreWithFallback(activePath, fallbackPath, allowFallback, store);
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
  location?: StoreLocation
): Promise<{
  status: "ok" | "not_found" | "forbidden" | "bad_request";
  document?: DocumentRecord;
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const { store, activePath, fallbackPath, allowFallback } =
      await ensureStoreFile(location);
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
    await writeStoreWithFallback(activePath, fallbackPath, allowFallback, store);
    return { status: "ok", document: updated };
  });
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function shareDocumentWithEmail(
  id: string,
  ownerEmail: string,
  targetEmail: string,
  location?: StoreLocation
): Promise<{
  status: "ok" | "not_found" | "forbidden" | "bad_request";
  document?: DocumentRecord;
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const { store, activePath, fallbackPath, allowFallback } =
      await ensureStoreFile(location);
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
    await writeStoreWithFallback(activePath, fallbackPath, allowFallback, store);
    return { status: "ok", document: updated };
  });
}

export async function unshareDocumentWithEmail(
  id: string,
  ownerEmail: string,
  targetEmail: string,
  location?: StoreLocation
): Promise<{
  status: "ok" | "not_found" | "forbidden";
  document?: DocumentRecord;
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const { store, activePath, fallbackPath, allowFallback } =
      await ensureStoreFile(location);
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
    await writeStoreWithFallback(activePath, fallbackPath, allowFallback, store);
    return { status: "ok", document: updated };
  });
}

export async function deleteDocumentForUser(
  id: string,
  userEmail: string,
  location?: StoreLocation
): Promise<{
  status: "ok" | "not_found" | "forbidden";
  error?: string;
}> {
  return enqueueStoreOp(async () => {
    const { store, activePath, fallbackPath, allowFallback } =
      await ensureStoreFile(location);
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
    await writeStoreWithFallback(activePath, fallbackPath, allowFallback, store);
    return { status: "ok" };
  });
}
