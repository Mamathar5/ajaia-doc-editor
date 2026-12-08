import type { DemoUser } from "@/types/document";

export const DEMO_USERS: DemoUser[] = [
  {
    email: "mamatha@ajaia.demo",
    name: "Mamatha",
    initials: "MA",
    role: "Author",
  },
  {
    email: "reviewer@ajaia.demo",
    name: "Reviewer",
    initials: "RE",
    role: "Reviewer",
  },
];

export const DEFAULT_USER_EMAIL = DEMO_USERS[0].email;
export const ACTIVE_USER_COOKIE = "ajaia_active_user";

export function isKnownDemoUser(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return DEMO_USERS.some((user) => user.email === normalized);
}

export function getDemoUser(email?: string | null): DemoUser {
  const normalized = (email ?? "").trim().toLowerCase();
  return (
    DEMO_USERS.find((user) => user.email === normalized) ?? DEMO_USERS[0]
  );
}
