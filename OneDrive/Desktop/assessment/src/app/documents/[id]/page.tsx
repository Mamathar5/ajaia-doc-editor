import { cookies } from "next/headers";
import { DocumentEditorClient } from "@/components/DocumentEditorClient";
import { getDocumentForUser } from "@/lib/store";
import { ACTIVE_USER_COOKIE, getDemoUser } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const cookieStore = await cookies();
  const activeUser = getDemoUser(
    cookieStore.get(ACTIVE_USER_COOKIE)?.value
  );

  const result = await getDocumentForUser(id, activeUser.email);

  if (result.status !== "ok" || !result.document) {
    const errorMsg =
      result.status === "not_found"
        ? "Document not found."
        : "You do not have permission to view this document.";

    return (
      <DocumentEditorClient
        documentId={id}
        initialDocument={null}
        initialError={errorMsg}
      />
    );
  }

  return (
    <DocumentEditorClient
      documentId={id}
      initialDocument={result.document}
      initialError={null}
    />
  );
}
