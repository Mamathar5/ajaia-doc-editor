# Architecture Overview

## High-Level Structure

```text
src/
├── app/
│   ├── api/
│   │   └── documents/
│   │       ├── route.ts               # GET list for user, POST create document
│   │       ├── import/
│   │       │   └── route.ts           # POST multipart .txt/.md import
│   │       └── [id]/
│   │           ├── route.ts           # GET single doc, PATCH title/content
│   │           └── share/
│   │               └── route.ts       # POST add collaborator, DELETE remove collaborator
│   ├── documents/[id]/
│   │   └── page.tsx                   # Server Component loading doc for active user
│   ├── globals.css                    # Tailwind CSS + TipTap canvas typography
│   ├── layout.tsx                     # Root layout with UserProvider & AppHeader
│   └── page.tsx                       # Server Component Dashboard
├── components/
│   ├── AppHeader.tsx                  # Brand header + one-click demo user switcher
│   ├── DashboardClient.tsx            # My Documents, Shared With Me, inline rename, import
│   ├── DocumentEditorClient.tsx       # TipTap editor, formatting toolbar, Save & Share
│   ├── ShareModal.tsx                 # Owner-only collaborator management modal
│   └── UserContext.tsx                # Cookie-backed active demo user context
├── lib/
│   ├── auth.ts                        # Resolves active user from header/cookie
│   ├── docInsights.ts                 # Deterministic brief, action/question extractor & MD export
│   ├── documentStats.ts               # TipTap word-count calculation helpers
│   ├── documents.test.ts              # Vitest suite for store, sharing, import & insights
│   ├── importParser.ts                # Extension validation + TXT/MD to TipTap JSON
│   ├── store.ts                       # Serialized atomic JSON file persistence
│   └── users.ts                       # Demo user definitions & cookie constants
└── types/
    └── document.ts                    # Shared TypeScript interfaces
```

## Persistence & Concurrency (`src/lib/store.ts`)

- Documents and users are stored on the server in `data/store.json`.
- If `data/store.json` does not exist or is malformed, `ensureStoreFile()` initializes it with the two demo users (`mamatha@ajaia.demo` and `reviewer@ajaia.demo`) and starter documents.
- All reads/writes go through `enqueueStoreOp()` (a Promise-chain mutex) and `writeStoreAtomic()` (writes to a `.tmp` file then atomically renames over `data/store.json`) to prevent partial writes or race conditions during concurrent API requests.
- `storePath` is parameterized in all store helpers so Vitest tests run against isolated temporary directories without touching `data/store.json`.

## Auth & Authorization Model (`src/lib/auth.ts`, `src/lib/users.ts`)

- The active demo user is stored in the `ajaia_active_user` cookie (synchronized via `UserContext`) and sent explicitly as the `x-user-email` header on API requests.
- `resolveRequestUser()` validates the user against `DEMO_USERS`, defaulting to `mamatha@ajaia.demo` when unset and returning HTTP `401` for unknown user headers.
- Access control rules enforced in `src/lib/store.ts`:
  - **View / Edit Content:** Allowed for the `ownerEmail` or any email in `sharedWith`.
  - **Inline Rename (`title`) & Share / Unshare:** Allowed **only** for the document `ownerEmail`; collaborator attempts return HTTP `403`.

## TipTap Document Representation & File Import

- Documents are persisted natively as TipTap JSON (`TipTapDoc`) rather than raw HTML, avoiding XSS risks from HTML serialization and preserving structured nodes (`heading`, `paragraph`, `bulletList`, `orderedList`, `listItem`, `bold`, `italic`, `underline`).
- `src/lib/importParser.ts` validates that uploaded files end with `.txt` or `.md` (checked both client-side before upload and server-side in `POST /api/documents/import`) and converts plain text or Markdown syntax (`#`, `##`, `-`, `*`, `1.`, `**bold**`, `*italic*`) into TipTap JSON nodes.
- `useEditor` is configured with `immediatelyRender: false` to prevent React 19 / Next.js App Router hydration mismatches.

## Doc Summary & Action Extractor + Export `.md` (`src/lib/docInsights.ts`)

- **Why Doc Summary & Action Extractor + Export `.md` instead of real-time multiplayer cursors:** Real-time multiplayer cursors require persistent stateful WebSocket/CRDT infrastructure (e.g., Yjs + Hocuspocus or a separate pub/sub server), which conflicts with a lightweight Next.js App Router + `data/store.json` architecture and adds operational fragility without adding value to async review workflows. By contrast, **Doc Summary & Action Extractor** and **Export `.md`** directly improve async author-to-reviewer handoffs (`mamatha@ajaia.demo` -> `reviewer@ajaia.demo`), complete the `.txt`/`.md` import-export round-trip, and run deterministically offline in the browser with zero external API keys or network dependencies.
