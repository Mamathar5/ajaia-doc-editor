# AI Workflow Notes

This document summarizes how AI assistance was structured and verified while building **Ajaia Docs**.

## 1. Specification Breakdown & Planning

The requirements were decomposed into five sequential engineering milestones:
1. **Project Initialization:** Configure Next.js 15 App Router, TypeScript, Tailwind CSS v4, TipTap packages (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-underline`), and Vitest.
2. **Domain & Persistence Layer:** Define strict TypeScript interfaces (`src/types/document.ts`), build an atomic/mutex-guarded JSON store (`src/lib/store.ts`), and implement `.txt`/`.md` validation and TipTap JSON conversion (`src/lib/importParser.ts`).
3. **API Routes:** Implement REST endpoints under `src/app/api/documents/` with consistent server-side user resolution and owner/collaborator authorization checks.
4. **UI & TipTap Integration:** Build the header user switcher, Dashboard (`My Documents`, `Shared With Me`, inline rename, `+ New Document`, `Import .txt / .md`), Share modal, and TipTap Editor with toolbar controls and `Ctrl+S` / `Cmd+S` save support.
5. **Verification & Documentation:** Write Vitest unit tests, run TypeScript type-checking and Next.js production builds, and document the repository.

## 2. Guardrails & Key Engineering Decisions

- **Server-Enforced Permissions:** Rather than relying solely on hiding UI controls for non-owners, ownership checks for renaming and sharing are enforced inside `src/lib/store.ts` and surfaced cleanly via HTTP `403` responses.
- **Strict Import Validation:** `<input accept=".txt,.md">` alone can be bypassed by changing the OS file picker filter to "All Files", so extension validation (`validateImportFile`) runs both on the client for immediate feedback and on the server in `POST /api/documents/import`.
- **Test Isolation:** Store helpers accept an optional `storePath` argument so Vitest tests validate real filesystem persistence in `os.tmpdir()` without mutating `data/store.json`.
- **Scope Prioritization (Doc Summary & Action Extractor + Export `.md` over Multiplayer Cursors):** Instead of introducing WebSocket/CRDT servers for live multiplayer cursors—which would overcomplicate a file-backed `data/store.json` architecture—we prioritized an offline, deterministic **Doc Summary & Action Extractor** (`src/lib/docInsights.ts`) and **Download `.md`** export. This delivers immediate value for asynchronous author/reviewer workflows, closes the Markdown import/export loop, and requires zero external LLM API keys.
- **Verification Discipline:** All behavior claims are backed by running `npm test` (Vitest), `npx tsc --noEmit`, and `npm run build` after the final code edits.
