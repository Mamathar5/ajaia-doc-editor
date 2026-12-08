import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { UserProvider } from "@/components/UserContext";
import { AppHeader } from "@/components/AppHeader";
import { ACTIVE_USER_COOKIE, getDemoUser } from "@/lib/users";

export const metadata: Metadata = {
  title: "Ajaia Docs — Rich Text Document Editor",
  description:
    "Next.js + TipTap document editor with JSON persistence, import, and sharing.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const initialEmail = getDemoUser(
    cookieStore.get(ACTIVE_USER_COOKIE)?.value
  ).email;

  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <UserProvider initialEmail={initialEmail}>
          <AppHeader />
          <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
            {children}
          </main>
        </UserProvider>
      </body>
    </html>
  );
}
