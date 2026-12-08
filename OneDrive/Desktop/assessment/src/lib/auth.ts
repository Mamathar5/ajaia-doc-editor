import type { NextRequest } from "next/server";
import {
  ACTIVE_USER_COOKIE,
  DEFAULT_USER_EMAIL,
  getDemoUser,
  isKnownDemoUser,
} from "@/lib/users";
import type { DemoUser } from "@/types/document";

export function resolveRequestUser(request: NextRequest): {
  ok: boolean;
  user: DemoUser;
  error?: string;
} {
  const headerEmail = request.headers.get("x-user-email")?.trim();
  const cookieEmail = request.cookies.get(ACTIVE_USER_COOKIE)?.value?.trim();
  const candidate = headerEmail || cookieEmail;

  if (!candidate) {
    return {
      ok: true,
      user: getDemoUser(DEFAULT_USER_EMAIL),
    };
  }

  if (!isKnownDemoUser(candidate)) {
    return {
      ok: false,
      user: getDemoUser(DEFAULT_USER_EMAIL),
      error: `Unknown demo user: ${candidate}`,
    };
  }

  return {
    ok: true,
    user: getDemoUser(candidate),
  };
}
