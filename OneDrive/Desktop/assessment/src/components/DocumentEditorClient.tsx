"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import {
  AlertCircle,
  ArrowLeft,
  Bold,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Download,
  HelpCircle,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Lock,
  Save,
  Share2,
  Sparkles,
  Underline as UnderlineIcon,
} from "lucide-react";
import { useActiveUser } from "@/components/UserContext";
import { ShareModal } from "@/components/ShareModal";
import { countWordsInTipTapDoc, formatWordCount } from "@/lib/documentStats";
import {
  buildMarkdownFilename,
  estimateReadingTime,
  formatInsightsAsMarkdown,
  generateDocSummaryAndActions,
  tipTapDocToMarkdown,
  type DocInsights,
} from "@/lib/docInsights";
import type { DocumentRecord, TipTapDoc } from "@/types/document";

interface DocumentEditorClientProps {
  documentId: string;
  initialDocument: DocumentRecord | null;
  initialError?: string | null;
}

export function DocumentEditorClient({
  documentId,
  initialDocument,
  initialError = null,
}: DocumentEditorClientProps) {
  const { activeUser } = useActiveUser();

  const [doc, setDoc] = useState<DocumentRecord | null>(initialDocument);
  const [accessError, setAccessError] = useState<string | null>(initialError);
  const [title, setTitle] = useState<string>(initialDocument?.title ?? "");
  const [wordCount, setWordCount] = useState<number>(() =>
    countWordsInTipTapDoc(initialDocument?.content)
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    initialDocument?.updatedAt ?? null
  );
  const [justSaved, setJustSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);

  // Doc Summary & Action Extractor state
  const [insights, setInsights] = useState<DocInsights | null>(null);
  const [insightsStale, setInsightsStale] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const isOwner =
    doc !== null &&
    doc.ownerEmail.toLowerCase() === activeUser.email.toLowerCase();

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2],
        },
      }),
      Underline,
    ],
    content: initialDocument?.content ?? {
      type: "doc",
      content: [{ type: "paragraph" }],
    },
    immediatelyRender: false,
    onUpdate: ({ editor: currentEditor }) => {
      setIsDirty(true);
      setJustSaved(false);
      setInsightsStale(true);
      setWordCount(countWordsInTipTapDoc(currentEditor.getJSON() as TipTapDoc));
    },
  });

  // Re-verify document access and refresh content when active user changes
  useEffect(() => {
    let cancelled = false;
    async function reloadForUser() {
      try {
        const res = await fetch(`/api/documents/${documentId}`, {
          headers: {
            "x-user-email": activeUser.email,
          },
          cache: "no-store",
        });

        const payload = (await res.json()) as {
          document?: DocumentRecord;
          error?: string;
        };

        if (cancelled) return;

        if (!res.ok || !payload.document) {
          setDoc(null);
          setAccessError(
            payload.error ?? "You do not have access to this document."
          );
          return;
        }

        setAccessError(null);
        setDoc(payload.document);
        setTitle(payload.document.title);
        setLastSavedAt(payload.document.updatedAt);
        setWordCount(countWordsInTipTapDoc(payload.document.content));
        if (editor) {
          editor.commands.setContent(payload.document.content, false);
        }
        setIsDirty(false);
        setJustSaved(false);
        setInsights(null);
        setInsightsStale(false);
      } catch {
        if (!cancelled) {
          setAccessError("Unable to load document.");
        }
      }
    }

    void reloadForUser();
    return () => {
      cancelled = true;
    };
  }, [activeUser.email, documentId, editor]);

  const handleSave = useCallback(async () => {
    if (!doc || !editor) return;

    const trimmedTitle = title.trim();
    if (isOwner && !trimmedTitle) {
      setSaveError("Document title cannot be empty.");
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      const payloadBody: { title?: string; content: TipTapDoc } = {
        content: editor.getJSON() as TipTapDoc,
      };
      if (isOwner) {
        payloadBody.title = trimmedTitle;
      }

      const res = await fetch(`/api/documents/${doc.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-user-email": activeUser.email,
        },
        body: JSON.stringify(payloadBody),
      });

      const data = (await res.json()) as {
        document?: DocumentRecord;
        error?: string;
      };

      if (!res.ok || !data.document) {
        setSaveError(data.error ?? "Failed to save document.");
        return;
      }

      setDoc(data.document);
      setTitle(data.document.title);
      setLastSavedAt(data.document.updatedAt);
      setWordCount(countWordsInTipTapDoc(data.document.content));
      setIsDirty(false);
      setJustSaved(true);
    } catch {
      setSaveError("Network error while saving document.");
    } finally {
      setSaving(false);
    }
  }, [activeUser.email, doc, editor, isOwner, title]);

  // Keyboard shortcut: Ctrl+S / Cmd+S
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave]);

  const getCurrentDocContent = useCallback((): TipTapDoc | null => {
    if (editor) {
      return editor.getJSON() as TipTapDoc;
    }
    return doc?.content ?? null;
  }, [doc?.content, editor]);

  function handleGenerateInsights() {
    const currentContent = getCurrentDocContent();
    const generated = generateDocSummaryAndActions(title, currentContent);
    setInsights(generated);
    setInsightsStale(false);
    setCopiedSummary(false);
  }

  async function handleCopySummary() {
    const currentContent = getCurrentDocContent();
    const targetInsights =
      insights && !insightsStale
        ? insights
        : generateDocSummaryAndActions(title, currentContent);

    if (!insights || insightsStale) {
      setInsights(targetInsights);
      setInsightsStale(false);
    }

    const markdownSummary = formatInsightsAsMarkdown(title, targetInsights);
    try {
      await navigator.clipboard.writeText(markdownSummary);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setSaveError("Unable to copy summary to clipboard.");
    }
  }

  function handleDownloadMarkdown() {
    const currentContent = getCurrentDocContent();
    const markdown = tipTapDocToMarkdown(title, currentContent);
    const filename = buildMarkdownFilename(title);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    window.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  if (accessError || !doc) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <Lock className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-slate-900">
          Access Restricted
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {accessError ?? "This document is not available for the current user."}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Current user: {activeUser.email}
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const readingTime = estimateReadingTime(wordCount);

  return (
    <div className="space-y-4">
      {/* Document Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </Link>

          <div className="min-w-0 flex-1">
            {isOwner ? (
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setIsDirty(true);
                  setJustSaved(false);
                  setInsightsStale(true);
                }}
                aria-label="Document title"
                className="w-full rounded-lg border border-transparent px-2.5 py-1 text-lg font-bold text-slate-900 transition hover:border-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2 px-2">
                <h1 className="truncate text-lg font-bold text-slate-900">
                  {doc.title}
                </h1>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  Shared by {doc.ownerEmail}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap shrink-0 items-center gap-2.5">
          {/* Save Status Indicator */}
          <SaveStatusIndicator
            saving={saving}
            isDirty={isDirty}
            justSaved={justSaved}
            lastSavedAt={lastSavedAt}
          />

          {isOwner && (
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              <Share2 className="h-4 w-4 text-slate-500" />
              Share
              {doc.sharedWith.length > 0 && (
                <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                  {doc.sharedWith.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            Save
          </button>
        </div>
      </div>

      {saveError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {saveError}
        </div>
      )}

      {/* Editor + Doc Summary Side Panel Layout */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Formatting Toolbar + Centered Document Page Canvas */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-slate-100/80 shadow-xs">
          <div
            role="toolbar"
            aria-label="Formatting toolbar"
            className="flex flex-wrap items-center gap-1 border-b border-slate-200/90 bg-white px-4 py-2.5 sm:px-6"
          >
            <ToolbarButton
              label="Bold"
              active={Boolean(editor?.isActive("bold"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBold().run()}
            >
              <Bold className="h-4 w-4" />
              <span>Bold</span>
            </ToolbarButton>

            <ToolbarButton
              label="Italic"
              active={Boolean(editor?.isActive("italic"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
            >
              <Italic className="h-4 w-4" />
              <span>Italic</span>
            </ToolbarButton>

            <ToolbarButton
              label="Underline"
              active={Boolean(editor?.isActive("underline"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon className="h-4 w-4" />
              <span>Underline</span>
            </ToolbarButton>

            <span
              className="mx-1.5 h-5 w-px bg-slate-200"
              aria-hidden="true"
            />

            <ToolbarButton
              label="H1"
              active={Boolean(editor?.isActive("heading", { level: 1 }))}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 1 }).run()
              }
            >
              <span className="font-bold tracking-tight">H1</span>
            </ToolbarButton>

            <ToolbarButton
              label="H2"
              active={Boolean(editor?.isActive("heading", { level: 2 }))}
              disabled={!editor}
              onClick={() =>
                editor?.chain().focus().toggleHeading({ level: 2 }).run()
              }
            >
              <span className="font-bold tracking-tight">H2</span>
            </ToolbarButton>

            <span
              className="mx-1.5 h-5 w-px bg-slate-200"
              aria-hidden="true"
            />

            <ToolbarButton
              label="Bullet List"
              active={Boolean(editor?.isActive("bulletList"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <List className="h-4 w-4" />
              <span>Bullet List</span>
            </ToolbarButton>

            <ToolbarButton
              label="Numbered List"
              active={Boolean(editor?.isActive("orderedList"))}
              disabled={!editor}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="h-4 w-4" />
              <span>Numbered List</span>
            </ToolbarButton>

            <div className="ml-auto flex items-center">
              <span className="hidden rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500 tabular-nums md:inline">
                {formatWordCount(wordCount)} · {readingTime}
              </span>
            </div>
          </div>

          {/* Soft Neutral Desk Canvas + Centered White Page */}
          <div
            className="px-4 py-8 sm:px-8 sm:py-10"
            onClick={() => {
              if (editor && !editor.isFocused) {
                editor.chain().focus().run();
              }
            }}
          >
            <div className="mx-auto min-h-[640px] w-full max-w-[780px] rounded-xl border border-slate-200/90 bg-white px-7 py-10 shadow-sm sm:px-12 sm:py-12">
              <EditorContent editor={editor} />
            </div>
          </div>
        </div>

        {/* Doc Summary & Action Extractor Side Panel */}
        <aside
          aria-label="Doc Summary & Action Extractor"
          className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:sticky lg:top-20"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Doc Summary &amp; Action Extractor
                </h2>
                <p className="text-[11px] text-slate-500">
                  Offline deterministic brief &amp; export
                </p>
              </div>
            </div>
          </div>

          {/* Live Stats */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Word Count
              </p>
              <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                {wordCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Reading Time
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-base font-bold text-slate-900 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                {readingTime}
              </p>
            </div>
          </div>

          {/* Primary Extractor Action */}
          <button
            type="button"
            onClick={handleGenerateInsights}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-600 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate Brief &amp; Action Items
          </button>

          {insights && insightsStale && (
            <p className="mt-2 text-center text-[11px] font-medium text-amber-600">
              Document edited — click above to refresh brief.
            </p>
          )}

          {/* Extracted Brief, Action Items & Open Questions */}
          {insights ? (
            <div className="mt-5 space-y-4 border-t border-slate-100 pt-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  3-Bullet Summary
                </h3>
                {insights.summaryBullets.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    Add text to the document to generate a summary.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {insights.summaryBullets.map((bullet, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-700"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Action Items
                </h3>
                {insights.actionItems.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    No action items detected.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {insights.actionItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs leading-relaxed text-slate-700"
                      >
                        <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Open Questions
                </h3>
                {insights.openQuestions.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    No open questions detected.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {insights.openQuestions.map((question, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 rounded-lg bg-amber-50/70 px-2.5 py-1.5 text-xs leading-relaxed text-amber-900"
                      >
                        <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        <span>{question}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center">
              <p className="text-xs text-slate-500">
                Click <strong>Generate Brief &amp; Action Items</strong> to
                extract a 3-bullet summary, action items, and open questions
                from your draft.
              </p>
            </div>
          )}

          {/* Utility Footer: Copy Summary & Download .md */}
          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              {copiedSummary ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-500" />
                  Copy Summary
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Download .md
            </button>
          </div>
        </aside>
      </div>

      {showShareModal && isOwner && (
        <ShareModal
          document={doc}
          activeUserEmail={activeUser.email}
          onClose={() => setShowShareModal(false)}
          onUpdated={(updated) => setDoc(updated)}
        />
      )}
    </div>
  );
}

function SaveStatusIndicator({
  saving,
  isDirty,
  justSaved,
  lastSavedAt,
}: {
  saving: boolean;
  isDirty: boolean;
  justSaved: boolean;
  lastSavedAt: string | null;
}) {
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  if (saving) {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Saving...
      </span>
    );
  }

  if (isDirty) {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"
      >
        <span
          className="h-2 w-2 rounded-full bg-amber-500"
          aria-hidden="true"
        />
        Unsaved changes
      </span>
    );
  }

  let formattedTime = "";
  if (hasMounted && lastSavedAt) {
    try {
      formattedTime = new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(lastSavedAt));
    } catch {
      formattedTime = "";
    }
  }

  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
        justSaved
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-slate-200 bg-slate-50 text-slate-600"
      }`}
    >
      <CheckCircle2
        className={`h-3.5 w-3.5 ${
          justSaved ? "text-emerald-600" : "text-slate-400"
        }`}
      />
      {justSaved
        ? "Saved just now"
        : formattedTime
        ? `Saved · ${formattedTime}`
        : "All changes saved"}
    </span>
  );
}

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 ${
        active
          ? "bg-indigo-600 text-white shadow-xs"
          : "text-slate-700 hover:bg-slate-100"
      }`}
    >
      {children}
    </button>
  );
}
