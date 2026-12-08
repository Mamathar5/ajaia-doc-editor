"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { useActiveUser } from "@/components/UserContext";

export function AppHeader() {
  const { activeUser, users, switchUser } = useActiveUser();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-slate-900 transition-opacity hover:opacity-85"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
            <FileText className="h-5 w-5" />
          </span>
          <div>
            <span className="block text-base font-semibold tracking-tight">
              Ajaia Docs
            </span>
            <span className="block text-xs text-slate-500">
              Collaborative Document Workspace
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <span className="hidden text-xs font-medium uppercase tracking-wider text-slate-400 sm:inline">
            Active User:
          </span>
          <div
            role="group"
            aria-label="Demo user switcher"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
          >
            {users.map((user) => {
              const isActive = user.email === activeUser.email;
              return (
                <button
                  key={user.email}
                  type="button"
                  onClick={() => switchUser(user.email)}
                  aria-pressed={isActive}
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                      isActive
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-300 text-slate-700"
                    }`}
                  >
                    {user.initials}
                  </span>
                  <span>{user.email}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
