"use client";

import React, { useState } from "react";
import { Share2, Trash2, UserPlus, X } from "lucide-react";
import { DEMO_USERS } from "@/lib/users";
import type { DocumentRecord } from "@/types/document";

interface ShareModalProps {
  document: DocumentRecord;
  activeUserEmail: string;
  onClose: () => void;
  onUpdated: (doc: DocumentRecord) => void;
}

export function ShareModal({
  document,
  activeUserEmail,
  onClose,
  onUpdated,
}: ShareModalProps) {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const suggestedUsers = DEMO_USERS.filter(
    (u) =>
      u.email !== activeUserEmail &&
      !document.sharedWith.includes(u.email)
  );

  async function handleShare(targetEmail: string) {
    const trimmed = targetEmail.trim();
    if (!trimmed) {
      setError("Please enter an email address.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setStatusMessage(null);

    try {
      const response = await fetch(`/api/documents/${document.id}/share`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-email": activeUserEmail,
        },
        body: JSON.stringify({ email: trimmed }),
      });

      const payload = (await response.json()) as {
        document?: DocumentRecord;
        error?: string;
      };

      if (!response.ok || !payload.document) {
        setError(payload.error ?? "Failed to share document.");
        return;
      }

      onUpdated(payload.document);
      setEmail("");
      setStatusMessage(`Shared with ${trimmed.toLowerCase()}.`);
    } catch {
      setError("Network error while sharing document.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(targetEmail: string) {
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);

    try {
      const response = await fetch(`/api/documents/${document.id}/share`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-user-email": activeUserEmail,
        },
        body: JSON.stringify({ email: targetEmail }),
      });

      const payload = (await response.json()) as {
        document?: DocumentRecord;
        error?: string;
      };

      if (!response.ok || !payload.document) {
        setError(payload.error ?? "Failed to remove collaborator.");
        return;
      }

      onUpdated(payload.document);
      setStatusMessage(`Removed ${targetEmail}.`);
    } catch {
      setError("Network error while updating sharing.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Share2 className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="share-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Share Document
              </h2>
              <p className="line-clamp-1 text-xs text-slate-500">
                {document.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="mt-5 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void handleShare(email);
          }}
        >
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter collaborator email (e.g. reviewer@ajaia.demo)"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            disabled={submitting}
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            Share
          </button>
        </form>

        {suggestedUsers.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Quick add:</span>
            {suggestedUsers.map((u) => (
              <button
                key={u.email}
                type="button"
                disabled={submitting}
                onClick={() => void handleShare(u.email)}
                className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 cursor-pointer"
              >
                + {u.email}
              </button>
            ))}
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
          >
            {error}
          </p>
        )}

        {statusMessage && !error && (
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
            {statusMessage}
          </p>
        )}

        <div className="mt-5 border-t border-slate-100 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            People with access
          </h3>
          <ul className="mt-2.5 space-y-2">
            <li className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="font-medium text-slate-800">
                {document.ownerEmail}
              </span>
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                Owner
              </span>
            </li>
            {document.sharedWith.length === 0 ? (
              <li className="px-1 py-1 text-xs text-slate-500">
                Not shared with anyone yet.
              </li>
            ) : (
              document.sharedWith.map((sharedEmail) => (
                <li
                  key={sharedEmail}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                >
                  <span className="text-slate-700">{sharedEmail}</span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRemove(sharedEmail)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
