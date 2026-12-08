"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Clock,
  FileText,
  FolderOpen,
  Pencil,
  Search,
  Share2,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useActiveUser } from "@/components/UserContext";
import { ShareModal } from "@/components/ShareModal";
import { validateImportFile } from "@/lib/importParser";
import { countWordsInTipTapDoc, formatWordCount } from "@/lib/documentStats";
import type { DocumentRecord } from "@/types/document";

interface DashboardClientProps {
  initialMyDocuments: DocumentRecord[];
  initialSharedWithMe: DocumentRecord[];
}

function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function DashboardClient({
  initialMyDocuments,
  initialSharedWithMe,
}: DashboardClientProps) {
  const router = useRouter();
  const { activeUser } = useActiveUser();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [myDocuments, setMyDocuments] =
    useState<DocumentRecord[]>(initialMyDocuments);
  const [sharedWithMe, setSharedWithMe] =
    useState<DocumentRecord[]>(initialSharedWithMe);
  const [searchQuery, setSearchQuery] = useState("");
  const [hasMounted, setHasMounted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Inline rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingRename, setSavingRename] = useState(false);

  // Share modal state
  const [shareTarget, setShareTarget] = useState<DocumentRecord | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<DocumentRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchDocs() {
      setLoading(true);
      try {
        const res = await fetch("/api/documents", {
          headers: {
            "x-user-email": activeUser.email,
          },
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          myDocuments: DocumentRecord[];
          sharedWithMe: DocumentRecord[];
        };
        if (!cancelled) {
          setMyDocuments(data.myDocuments);
          setSharedWithMe(data.sharedWithMe);
          setEditingId(null);
          setRenameError(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void fetchDocs();
    return () => {
      cancelled = true;
    };
  }, [activeUser.email]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredMyDocuments = useMemo(() => {
    if (!normalizedQuery) return myDocuments;
    return myDocuments.filter((doc) =>
      doc.title.toLowerCase().includes(normalizedQuery)
    );
  }, [myDocuments, normalizedQuery]);

  const filteredSharedWithMe = useMemo(() => {
    if (!normalizedQuery) return sharedWithMe;
    return sharedWithMe.filter((doc) =>
      doc.title.toLowerCase().includes(normalizedQuery)
    );
  }, [sharedWithMe, normalizedQuery]);

  async function handleCreateDocument() {
    setCreating(true);
    setImportError(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-email": activeUser.email,
        },
        body: JSON.stringify({ title: "Untitled Document" }),
      });

      const data = (await res.json()) as {
        document?: DocumentRecord;
        error?: string;
      };
      if (res.ok && data.document) {
        router.push(`/documents/${data.document.id}`);
      } else {
        setImportError(data.error ?? "Unable to create document.");
      }
    } catch {
      setImportError("Network error while creating document.");
    } finally {
      setCreating(false);
    }
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input so selecting the same invalid file again still triggers onChange
    e.target.value = "";
    if (!file) return;

    setImportError(null);
    const validation = validateImportFile(file.name);
    if (!validation.valid) {
      setImportError(
        validation.error ??
          "Invalid file type. Only .txt and .md files are supported."
      );
      return;
    }

    setImporting(true);
    try {
      const content = await file.text();

      const res = await fetch("/api/documents/import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-email": activeUser.email,
        },
        body: JSON.stringify({
          filename: file.name,
          content,
          ownerEmail: activeUser.email,
        }),
      });

      const data = (await res.json()) as {
        document?: DocumentRecord;
        error?: string;
      };

      if (!res.ok || !data.document) {
        setImportError(data.error ?? "Failed to import file.");
        return;
      }

      router.push(`/documents/${data.document.id}`);
    } catch {
      setImportError("Network error while importing file.");
    } finally {
      setImporting(false);
    }
  }

  function startInlineRename(doc: DocumentRecord) {
    setEditingId(doc.id);
    setEditingTitle(doc.title);
    setRenameError(null);
  }

  function cancelInlineRename() {
    setEditingId(null);
    setEditingTitle("");
    setRenameError(null);
  }

  async function commitInlineRename(docId: string) {
    const trimmed = editingTitle.trim();
    if (!trimmed) {
      setRenameError("Title cannot be empty.");
      return;
    }

    setSavingRename(true);
    setRenameError(null);

    try {
      const res = await fetch(`/api/documents/${docId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-user-email": activeUser.email,
        },
        body: JSON.stringify({ title: trimmed }),
      });

      const data = (await res.json()) as {
        document?: DocumentRecord;
        error?: string;
      };

      if (!res.ok || !data.document) {
        setRenameError(data.error ?? "Failed to rename document.");
        return;
      }

      setMyDocuments((prev) =>
        prev.map((item) => (item.id === docId ? data.document! : item))
      );
      setEditingId(null);
      setEditingTitle("");
    } catch {
      setRenameError("Network error while renaming document.");
    } finally {
      setSavingRename(false);
    }
  }

  async function confirmDeleteDocument() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/documents/${deleteTarget.id}`, {
        method: "DELETE",
        headers: {
          "x-user-email": activeUser.email,
        },
      });

      const data = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || !data.deleted) {
        setDeleteError(data.error ?? "Failed to delete document.");
        return;
      }

      setMyDocuments((prev) =>
        prev.filter((item) => item.id !== deleteTarget.id)
      );
      setDeleteTarget(null);
    } catch {
      setDeleteError("Network error while deleting document.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-7">
      {/* Top Action Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Workspace Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Signed in as{" "}
            <span className="font-medium text-slate-800">
              {activeUser.email}
            </span>{" "}
            <span className="text-slate-400">·</span> {activeUser.role}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md"
            onChange={handleFileSelected}
            className="hidden"
            aria-label="Import .txt or .md file"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-4 w-4 text-slate-500" />
            {importing ? "Importing..." : "Import .txt / .md"}
          </button>

          <button
            type="button"
            onClick={() => void handleCreateDocument()}
            disabled={creating}
            className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {creating ? "Creating..." : "+ New Document"}
          </button>
        </div>
      </div>

      {/* Live Search Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter documents by title..."
            aria-label="Filter documents by title"
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 transition focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search filter"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          {normalizedQuery && (
            <span>
              Showing{" "}
              <strong className="font-semibold text-slate-700">
                {filteredMyDocuments.length + filteredSharedWithMe.length}
              </strong>{" "}
              matching document
              {filteredMyDocuments.length + filteredSharedWithMe.length === 1
                ? ""
                : "s"}
            </span>
          )}
          {loading && <span className="text-slate-400">Refreshing...</span>}
        </div>
      </div>

      {/* Clear Error Banner for invalid import / action failures */}
      {importError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">Import Error</p>
              <p className="mt-0.5 text-red-700">{importError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setImportError(null)}
            aria-label="Dismiss error"
            className="rounded-lg p-1 text-red-500 hover:bg-red-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* My Documents */}
      <section aria-labelledby="my-documents-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="h-5 w-5 text-indigo-600" />
            <h2
              id="my-documents-heading"
              className="text-lg font-semibold text-slate-900"
            >
              My Documents
            </h2>
            <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {normalizedQuery
                ? `${filteredMyDocuments.length} / ${myDocuments.length}`
                : myDocuments.length}
            </span>
          </div>
        </div>

        {myDocuments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              You have no documents yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Click &ldquo;+ New Document&rdquo; or &ldquo;Import .txt /
              .md&rdquo; to get started.
            </p>
          </div>
        ) : filteredMyDocuments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No owned documents match &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="mt-2 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Clear filter
            </button>
          </div>
        ) : (
          <div className="grid gap-3.5">
            {filteredMyDocuments.map((doc) => {
              const isEditing = editingId === doc.id;
              const wordCount = countWordsInTipTapDoc(doc.content);

              return (
                <article
                  key={doc.id}
                  className="group flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-150 hover:border-indigo-200 hover:shadow-md sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <form
                          className="flex flex-wrap items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitInlineRename(doc.id);
                          }}
                        >
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") cancelInlineRename();
                            }}
                            autoFocus
                            aria-label="Document title"
                            className="min-w-[220px] flex-1 rounded-lg border border-indigo-400 px-3 py-1.5 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                          />
                          <button
                            type="submit"
                            disabled={savingRename}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={cancelInlineRename}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        </form>
                        {renameError && (
                          <p className="text-xs font-medium text-red-600">
                            {renameError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 transition-colors group-hover:bg-indigo-100">
                          <FileText className="h-4 w-4" />
                        </span>
                        <Link
                          href={`/documents/${doc.id}`}
                          className="truncate text-base font-semibold text-slate-900 transition-colors hover:text-indigo-600"
                        >
                          {doc.title}
                        </Link>
                        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                          Owner
                        </span>
                        {doc.sharedWith.length > 0 && (
                          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                            Shared ({doc.sharedWith.length})
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 pl-10.5 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-600 tabular-nums">
                        {formatWordCount(wordCount)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        •
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        Updated{" "}
                        {hasMounted
                          ? formatTimestamp(doc.updatedAt)
                          : doc.updatedAt.slice(0, 10)}
                      </span>
                    </div>
                  </div>

                  {!isEditing && (
                    <div className="flex shrink-0 items-center gap-2 pl-10.5 sm:pl-0">
                      <button
                        type="button"
                        onClick={() => startInlineRename(doc)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-500" />
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareTarget(doc)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
                      >
                        <Share2 className="h-3.5 w-3.5 text-slate-500" />
                        Share
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(doc);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                      <Link
                        href={`/documents/${doc.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-600"
                      >
                        Open
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Shared With Me */}
      <section aria-labelledby="shared-with-me-heading" className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Users className="h-5 w-5 text-emerald-600" />
          <h2
            id="shared-with-me-heading"
            className="text-lg font-semibold text-slate-900"
          >
            Shared With Me
          </h2>
          <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {normalizedQuery
              ? `${filteredSharedWithMe.length} / ${sharedWithMe.length}`
              : sharedWithMe.length}
          </span>
        </div>

        {sharedWithMe.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No documents have been shared with {activeUser.email}.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Switch to another user and share a document with this email to see
              it here.
            </p>
          </div>
        ) : filteredSharedWithMe.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No shared documents match &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="mt-2 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Clear filter
            </button>
          </div>
        ) : (
          <div className="grid gap-3.5">
            {filteredSharedWithMe.map((doc) => {
              const wordCount = countWordsInTipTapDoc(doc.content);

              return (
                <article
                  key={doc.id}
                  className="group flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all duration-150 hover:border-emerald-200 hover:shadow-md sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 transition-colors group-hover:bg-emerald-100">
                        <FileText className="h-4 w-4" />
                      </span>
                      <Link
                        href={`/documents/${doc.id}`}
                        className="truncate text-base font-semibold text-slate-900 transition-colors hover:text-indigo-600"
                      >
                        {doc.title}
                      </Link>
                      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        Shared by {doc.ownerEmail}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 pl-10.5 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-600 tabular-nums">
                        {formatWordCount(wordCount)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        •
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        Updated{" "}
                        {hasMounted
                          ? formatTimestamp(doc.updatedAt)
                          : doc.updatedAt.slice(0, 10)}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center pl-10.5 sm:pl-0">
                    <Link
                      href={`/documents/${doc.id}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-600"
                    >
                      Open
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {shareTarget && (
        <ShareModal
          document={shareTarget}
          activeUserEmail={activeUser.email}
          onClose={() => setShareTarget(null)}
          onUpdated={(updated) => {
            setShareTarget(updated);
            setMyDocuments((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item))
            );
          }}
        />
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                  <Trash2 className="h-5 w-5" />
                </span>
                <div>
                  <h2
                    id="delete-modal-title"
                    className="text-base font-semibold text-slate-900"
                  >
                    Delete Document
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    This action cannot be undone.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                aria-label="Close delete dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-4 text-sm text-slate-600">
              Are you sure you want to permanently delete{" "}
              <strong className="font-semibold text-slate-900">
                {deleteTarget.title}
              </strong>
              ?
            </p>

            {deleteError && (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {deleteError}
              </p>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteDocument()}
                disabled={deleting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? "Deleting..." : "Delete Document"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
