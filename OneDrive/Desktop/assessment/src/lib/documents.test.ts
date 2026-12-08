import { describe, expect, it, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createDocument,
  deleteDocumentForUser,
  listDocumentsForUser,
  readStore,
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

  it("falls back to /tmp-style store initialized from seed data in serverless or read-only environments", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ajaia-vercel-test-"));
    tempDirs.push(dir);

    const seedPath = path.join(dir, "seed-store.json");
    const fallbackPath = path.join(dir, "tmp-ajaia-store.json");

    // Create a seed file containing a custom seeded document
    await createDocument(
      { title: "Bundled Seed Document", ownerEmail: "mamatha@ajaia.demo" },
      seedPath
    );

    // 1. Serverless (VERCEL) mode cold-start seeds fallbackPath from seedPath
    const vercelLoc = {
      storePath: seedPath,
      fallbackPath,
      seedPath,
      forceVercel: true,
    };
    const seeded = await readStore(vercelLoc);
    expect(
      seeded.documents.some((doc) => doc.title === "Bundled Seed Document")
    ).toBe(true);

    // Mutations write to fallbackPath without altering seedPath
    await createDocument(
      { title: "Runtime Serverless Doc", ownerEmail: "mamatha@ajaia.demo" },
      vercelLoc
    );
    const runtimeStore = await readStore(vercelLoc);
    expect(
      runtimeStore.documents.some((doc) => doc.title === "Runtime Serverless Doc")
    ).toBe(true);
    const untouchedSeed = await readStore(seedPath);
    expect(
      untouchedSeed.documents.some(
        (doc) => doc.title === "Runtime Serverless Doc"
      )
    ).toBe(false);

    // 2. Read-only primary file automatically falls back to fallbackPath
    await fs.chmod(seedPath, 0o444);
    try {
      await createDocument(
        { title: "ReadOnly Fallback Doc", ownerEmail: "reviewer@ajaia.demo" },
        { storePath: seedPath, fallbackPath, seedPath }
      );
      const afterReadOnly = await readStore({
        storePath: seedPath,
        fallbackPath,
        seedPath,
      });
      expect(
        afterReadOnly.documents.some(
          (doc) => doc.title === "ReadOnly Fallback Doc"
        )
      ).toBe(true);
    } finally {
      await fs.chmod(seedPath, 0o666);
    }
  });
});
