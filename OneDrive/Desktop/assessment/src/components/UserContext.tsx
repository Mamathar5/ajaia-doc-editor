"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ACTIVE_USER_COOKIE,
  DEMO_USERS,
  getDemoUser,
} from "@/lib/users";
import type { DemoUser } from "@/types/document";

interface UserContextValue {
  activeUser: DemoUser;
  users: DemoUser[];
  switchUser: (email: string) => void;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({
  initialEmail,
  children,
}: {
  initialEmail: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [activeEmail, setActiveEmail] = useState<string>(
    getDemoUser(initialEmail).email
  );

  const switchUser = useCallback(
    (email: string) => {
      const target = getDemoUser(email);
      setActiveEmail(target.email);
      document.cookie = `${ACTIVE_USER_COOKIE}=${encodeURIComponent(
        target.email
      )}; path=/; max-age=2592000; SameSite=Lax`;
      router.refresh();
    },
    [router]
  );

  const activeUser = getDemoUser(activeEmail);

  return (
    <UserContext.Provider
      value={{
        activeUser,
        users: DEMO_USERS,
        switchUser,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useActiveUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) {
    throw new Error("useActiveUser must be used within a UserProvider");
  }
  return ctx;
}
