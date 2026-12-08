# Ajaia Docs

A Next.js (App Router), TypeScript, Tailwind CSS, and TipTap rich-text document editor with server-side JSON persistence (`data/store.json`), demo user switching, `.txt` / `.md` import, inline document renaming, and email-based sharing.

## Tech Stack

- **Framework:** Next.js 15 (App Router) + React 19 + TypeScript
- **Styling:** Tailwind CSS v4
- **Rich-Text Editor:** TipTap (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-underline`)
- **Icons:** `lucide-react`
- **Persistence:** Server-side `data/store.json` with serialized atomic writes
- **Testing:** Vitest

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

3. **Run unit tests:**
   ```bash
   npm test
   ```

4. **Build for production:**
   ```bash
   npm run build
   npm start
   ```

## Pre-Seeded Demo Users

Use the one-click switcher in the top header to toggle between:
- `mamatha@ajaia.demo` (Author)
- `reviewer@ajaia.demo` (Reviewer)

When the app starts for the first time (or if `data/store.json` is absent), `src/lib/store.ts` automatically creates and seeds `data/store.json` with both demo users and sample documents.

## Core Features

1. **Workspace Dashboard (`/`)**
   - **My Documents:** Lists documents owned by the active user with inline title rename, quick Share dialog, and updated timestamps.
   - **Shared With Me:** Lists documents shared with the active user's email.
   - **+ New Document:** Creates a blank TipTap document and opens it in `/documents/[id]`.
   - **Import .txt / .md:** Accepts only `.txt` or `.md` files (enforced on both client and server), shows a clear error banner for any other file type, and opens the imported content as a new editable document.

2. **TipTap Document Editor (`/documents/[id]`)**
   - Formatting toolbar: **Bold**, **Italic**, **Underline**, **H1**, **H2**, **Bullet List**, **Numbered List**, and **Save** (`Ctrl+S` / `Cmd+S` supported).
   - **Share:** Available to the document owner to grant or revoke collaborator access by email.
