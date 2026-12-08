import { cookies } from "next/headers";
import { DashboardClient } from "@/components/DashboardClient";
import { listDocumentsForUser } from "@/lib/store";
import { ACTIVE_USER_COOKIE, getDemoUser } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cookieStore = await cookies();
  const activeUser = getDemoUser(
    cookieStore.get(ACTIVE_USER_COOKIE)?.value
  );
  const { myDocuments, sharedWithMe } = await listDocumentsForUser(
    activeUser.email
  );

  return (
    <DashboardClient
      initialMyDocuments={myDocuments}
      initialSharedWithMe={sharedWithMe}
    />
  );
}
