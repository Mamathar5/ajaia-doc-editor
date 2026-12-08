import { describe, expect, it, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createDocument,
  deleteDocumentForUser,
  listDocumentsForUser,
  shareDocumentWithEmail,
  updateDocumentForUser,
} from "@/lib/store";
import {
  textToTipTapDoc,
  validateImportFile,
} from "@/lib/importParser";
import {
  generateDocSummaryAndActions,
  tipTapDocToMarkdown,
} from "@/lib/docInsights";

const tempDirs: string[] = [];

async function createTempStorePath(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ajaia-docs-test-"));
  tempDirs.push(dir);
  return path.join(dir, "store.json");
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("document store & sharing workflow", () => {
  it("persists created documents, enforces owner-only rename, and shares with reviewer", async () => {
    const storePath = await createTempStorePath();

    const created = await createDocument(
      { title: "Sprint Plan", ownerEmail: "mamatha@ajaia.demo" },
      storePath
    );

    const renameAsOwner = await updateDocumentForUser(
      created.id,
      "mamatha@ajaia.demo",
      { title: "Q4 Sprint Plan" },
      storePath
    );
    expect(renameAsOwner.status).toBe("ok");
    expect(renameAsOwner.document?.title).toBe("Q4 Sprint Plan");

    const shareResult = await shareDocumentWithEmail(
      created.id,
      "mamatha@ajaia.demo",
      "reviewer@ajaia.demo",
      storePath
    );
    expect(shareResult.status).toBe("ok");
    expect(shareResult.document?.sharedWith).toContain("reviewer@ajaia.demo");

    const reviewerLists = await listDocumentsForUser(
      "reviewer@ajaia.demo",
      storePath
    );
    expect(
      reviewerLists.sharedWithMe.some((doc) => doc.id === created.id)
    ).toBe(true);

    const renameAsCollaborator = await updateDocumentForUser(
      created.id,
      "reviewer@ajaia.demo",
      { title: "Hijacked Title" },
      storePath
    );
    expect(renameAsCollaborator.status).toBe("forbidden");

    const deleteAsCollaborator = await deleteDocumentForUser(
      created.id,
      "reviewer@ajaia.demo",
      storePath
    );
    expect(deleteAsCollaborator.status).toBe("forbidden");

    const deleteAsOwner = await deleteDocumentForUser(
      created.id,
      "mamatha@ajaia.demo",
      storePath
    );
    expect(deleteAsOwner.status).toBe("ok");

    const ownerListsAfterDelete = await listDocumentsForUser(
      "mamatha@ajaia.demo",
      storePath
    );
    expect(
      ownerListsAfterDelete.myDocuments.some((doc) => doc.id === created.id)
    ).toBe(false);
  });

  it("validates .txt / .md import extensions and converts markdown into TipTap JSON", () => {
    const invalid = validateImportFile("quarterly-report.pdf");
    expect(invalid.valid).toBe(false);
    expect(invalid.error).toContain("Only .txt and .md files");

    const validMd = validateImportFile("notes.MD");
    expect(validMd.valid).toBe(true);

    const parsed = textToTipTapDoc(
      "# Heading One\n- First bullet\n- Second bullet",
      ".md"
    );
    expect(parsed.type).toBe("doc");
    expect(parsed.content[0]).toMatchObject({
      type: "heading",
      attrs: { level: 1 },
    });
    expect(parsed.content[1]).toMatchObject({
      type: "bulletList",
    });
  });

  it("extracts deterministic summary bullets, action items, open questions, and exports Markdown", () => {
    const doc = textToTipTapDoc(
      [
        "# Release Readiness",
        "The editor now supports offline document briefs and Markdown export. Should we archive legacy drafts before launch?",
        "## Checklist",
        "- Verify save indicator in the editor",
        "- TODO: Share the release notes with reviewer@ajaia.demo",
      ].join("\n"),
      ".md"
    );

    const insights = generateDocSummaryAndActions("Release Readiness", doc);
    expect(insights.wordCount).toBeGreaterThan(15);
    expect(insights.readingTime).toBe("< 1 min read");
    expect(insights.summaryBullets.length).toBeGreaterThan(0);
    expect(insights.summaryBullets.length).toBeLessThanOrEqual(3);
    expect(insights.actionItems).toEqual(
      expect.arrayContaining([
        "Verify save indicator in the editor",
        "Share the release notes with reviewer@ajaia.demo",
      ])
    );
    expect(insights.openQuestions).toEqual(
      expect.arrayContaining([
        "Should we archive legacy drafts before launch?",
      ])
    );

    const markdown = tipTapDocToMarkdown("Release Readiness", doc);
    expect(markdown).toContain("# Release Readiness");
    expect(markdown).toContain("## Checklist");
    expect(markdown).toContain("- Verify save indicator in the editor");
  });
});
