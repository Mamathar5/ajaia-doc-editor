import { countWordsInTipTapDoc } from "@/lib/documentStats";
import type { TipTapDoc, TipTapNode } from "@/types/document";

export interface DocInsights {
  wordCount: number;
  readingTime: string;
  summaryBullets: string[];
  actionItems: string[];
  openQuestions: string[];
}

interface ExtractedBlock {
  kind: "heading" | "paragraph" | "listItem";
  level?: number;
  listType?: "bullet" | "ordered";
  text: string;
}

const ACTION_PREFIX_REGEX = /^(?:todo|action|next|task|follow[- ]?up)\s*:\s*/i;
const CHECKBOX_PREFIX_REGEX = /^\[\s?\]\s*/;
const ACTION_VERB_START_REGEX =
  /^(?:add|align|audit|build|check|complete|confirm|create|define|deploy|document|draft|ensure|finalize|fix|follow up|implement|investigate|launch|migrate|monitor|prepare|refactor|remove|resolve|review|schedule|send|share|ship|sync|test|update|validate|verify|write)\b/i;
const ACTION_MODAL_REGEX =
  /\b(?:must|need to|needs to|should|have to|has to|will need to|action required|please)\b/i;
const QUESTION_CUE_REGEX =
  /\b(?:open question|tbd|to be decided|unclear|whether we should|should we|can we|how do we|what if)\b/i;

export function estimateReadingTime(wordCount: number): string {
  if (wordCount <= 0) return "0 min read";
  if (wordCount < 100) return "< 1 min read";
  const minutes = Math.ceil(wordCount / 200);
  return `${minutes} min read`;
}

function getPlainText(node: TipTapNode): string {
  if (typeof node.text === "string") {
    return node.text;
  }
  if (!Array.isArray(node.content)) {
    return "";
  }
  return node.content.map(getPlainText).join("");
}

function extractBlocks(doc?: TipTapDoc | null): ExtractedBlock[] {
  if (!doc || !Array.isArray(doc.content)) {
    return [];
  }

  const blocks: ExtractedBlock[] = [];

  for (const node of doc.content) {
    if (node.type === "heading") {
      const text = getPlainText(node).trim();
      if (text) {
        const level =
          typeof node.attrs?.level === "number" ? node.attrs.level : 1;
        blocks.push({ kind: "heading", level, text });
      }
      continue;
    }

    if (node.type === "paragraph") {
      const text = getPlainText(node).trim();
      if (text) {
        blocks.push({ kind: "paragraph", text });
      }
      continue;
    }

    if (
      (node.type === "bulletList" || node.type === "orderedList") &&
      Array.isArray(node.content)
    ) {
      const listType = node.type === "orderedList" ? "ordered" : "bullet";
      for (const item of node.content) {
        if (item.type !== "listItem" || !Array.isArray(item.content)) continue;
        const text = item.content
          .map((child) => getPlainText(child).trim())
          .filter(Boolean)
          .join(" ")
          .trim();
        if (text) {
          blocks.push({ kind: "listItem", listType, text });
        }
      }
    }
  }

  return blocks;
}

function splitSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  return cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function truncateText(text: string, maxLen = 150): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1).trimEnd()}…`;
}

function deduplicate(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const key = item.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item.trim());
  }
  return result;
}

function cleanActionText(raw: string): string {
  return raw
    .replace(CHECKBOX_PREFIX_REGEX, "")
    .replace(ACTION_PREFIX_REGEX, "")
    .trim();
}

export function generateDocSummaryAndActions(
  title: string,
  doc?: TipTapDoc | null
): DocInsights {
  const wordCount = countWordsInTipTapDoc(doc);
  const readingTime = estimateReadingTime(wordCount);
  const blocks = extractBlocks(doc);

  if (wordCount === 0 || blocks.length === 0) {
    return {
      wordCount: 0,
      readingTime: "0 min read",
      summaryBullets: [],
      actionItems: [],
      openQuestions: [],
    };
  }

  const headings = blocks.filter((b) => b.kind === "heading");
  const paragraphs = blocks.filter((b) => b.kind === "paragraph");
  const listItems = blocks.filter((b) => b.kind === "listItem");

  const paragraphSentences = paragraphs.flatMap((p) => splitSentences(p.text));
  const allCandidateStatements = [
    ...paragraphSentences,
    ...listItems.map((l) => l.text),
  ];

  // Extract Open Questions & Action Items
  const openQuestions: string[] = [];
  const actionItems: string[] = [];

  for (const block of blocks) {
    if (block.kind === "heading") continue;

    const candidates =
      block.kind === "paragraph" ? splitSentences(block.text) : [block.text];

    for (const candidate of candidates) {
      const normalized = candidate.trim();
      if (!normalized) continue;

      if (normalized.endsWith("?") || QUESTION_CUE_REGEX.test(normalized)) {
        openQuestions.push(truncateText(normalized, 160));
        continue;
      }

      const isExplicitAction =
        ACTION_PREFIX_REGEX.test(normalized) ||
        CHECKBOX_PREFIX_REGEX.test(normalized);
      const isImperativeList =
        block.kind === "listItem" &&
        (block.listType === "ordered" ||
          ACTION_VERB_START_REGEX.test(normalized));
      const isModalAction = ACTION_MODAL_REGEX.test(normalized);
      const isVerbSentence = ACTION_VERB_START_REGEX.test(normalized);

      if (
        isExplicitAction ||
        isImperativeList ||
        isModalAction ||
        isVerbSentence
      ) {
        const cleaned = cleanActionText(normalized);
        if (cleaned) {
          actionItems.push(truncateText(cleaned, 160));
        }
      }
    }
  }

  // Build crisp 3-bullet summary
  const summaryCandidates: string[] = [];

  // Bullet 1: Primary topic + opening statement
  const leadHeading = headings[0]?.text || title.trim();
  const leadSentence =
    paragraphSentences.find((s) => !s.endsWith("?")) ??
    allCandidateStatements[0];

  if (
    leadHeading &&
    leadSentence &&
    leadHeading.toLowerCase() !== leadSentence.toLowerCase()
  ) {
    summaryCandidates.push(
      `Focuses on ${leadHeading}: ${truncateText(leadSentence, 120)}`
    );
  } else if (leadSentence) {
    summaryCandidates.push(truncateText(leadSentence, 150));
  } else if (leadHeading) {
    summaryCandidates.push(`Document topic: ${leadHeading}.`);
  }

  // Bullet 2: Key sections or core supporting points
  const secondaryHeadings = headings.slice(1, 4).map((h) => h.text);
  const middleSentence =
    paragraphSentences.length > 2
      ? paragraphSentences[Math.floor(paragraphSentences.length / 2)]
      : paragraphSentences[1];

  if (secondaryHeadings.length >= 2) {
    summaryCandidates.push(
      `Covers key sections: ${secondaryHeadings.join(", ")}.`
    );
  } else if (middleSentence) {
    summaryCandidates.push(truncateText(middleSentence, 150));
  } else if (listItems.length > 0) {
    const previewItems = listItems
      .slice(0, 2)
      .map((l) => l.text.replace(/[.]+$/, ""));
    summaryCandidates.push(
      `Highlights ${previewItems.join("; ")}${listItems.length > 2 ? ", and more" : ""}.`
    );
  }

  // Bullet 3: Closing takeaway or structural scope
  const lastSentence =
    paragraphSentences.length > 1
      ? paragraphSentences[paragraphSentences.length - 1]
      : undefined;

  if (
    lastSentence &&
    !summaryCandidates.some((b) => b.includes(lastSentence.slice(0, 25)))
  ) {
    summaryCandidates.push(truncateText(lastSentence, 150));
  } else {
    const scopeParts: string[] = [];
    if (headings.length > 0) {
      scopeParts.push(
        `${headings.length} heading${headings.length === 1 ? "" : "s"}`
      );
    }
    if (listItems.length > 0) {
      scopeParts.push(
        `${listItems.length} list item${listItems.length === 1 ? "" : "s"}`
      );
    }
    scopeParts.push(`${wordCount} word${wordCount === 1 ? "" : "s"}`);
    summaryCandidates.push(`Document scope: ${scopeParts.join(", ")}.`);
  }

  // Pad to 3 bullets only if additional unique statements exist
  for (const extra of allCandidateStatements) {
    if (summaryCandidates.length >= 3) break;
    const trimmed = truncateText(extra, 140);
    if (
      !summaryCandidates.some(
        (existing) =>
          existing.toLowerCase() === trimmed.toLowerCase() ||
          existing.toLowerCase().includes(trimmed.slice(0, 24).toLowerCase())
      )
    ) {
      summaryCandidates.push(trimmed);
    }
  }

  return {
    wordCount,
    readingTime,
    summaryBullets: deduplicate(summaryCandidates).slice(0, 3),
    actionItems: deduplicate(actionItems).slice(0, 6),
    openQuestions: deduplicate(openQuestions).slice(0, 6),
  };
}

export function formatInsightsAsMarkdown(
  title: string,
  insights: DocInsights
): string {
  const lines: string[] = [
    `# Summary: ${title.trim() || "Untitled Document"}`,
    `_${insights.wordCount} words · ${insights.readingTime}_`,
    "",
    "## Key Takeaways",
  ];

  if (insights.summaryBullets.length === 0) {
    lines.push("- No content to summarize yet.");
  } else {
    for (const bullet of insights.summaryBullets) {
      lines.push(`- ${bullet}`);
    }
  }

  lines.push("", "## Action Items");
  if (insights.actionItems.length === 0) {
    lines.push("- None detected.");
  } else {
    for (const item of insights.actionItems) {
      lines.push(`- [ ] ${item}`);
    }
  }

  lines.push("", "## Open Questions");
  if (insights.openQuestions.length === 0) {
    lines.push("- None detected.");
  } else {
    for (const question of insights.openQuestions) {
      lines.push(`- ${question}`);
    }
  }

  return lines.join("\n");
}

function serializeInlineNodes(nodes?: TipTapNode[]): string {
  if (!Array.isArray(nodes)) return "";
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") return "  \n";
      if (node.type !== "text" || typeof node.text !== "string") {
        return serializeInlineNodes(node.content);
      }

      let out = node.text;
      const marks = node.marks ?? [];
      for (const mark of marks) {
        if (mark.type === "bold") out = `**${out}**`;
        else if (mark.type === "italic") out = `*${out}*`;
        else if (mark.type === "underline") out = `<u>${out}</u>`;
      }
      return out;
    })
    .join("");
}

export function tipTapDocToMarkdown(
  title: string,
  doc?: TipTapDoc | null
): string {
  const cleanTitle = title.trim() || "Untitled Document";
  const blocks = doc?.content ?? [];
  const lines: string[] = [];

  const firstNode = blocks[0];
  const startsWithMatchingH1 =
    firstNode?.type === "heading" &&
    firstNode.attrs?.level === 1 &&
    getPlainText(firstNode).trim().toLowerCase() === cleanTitle.toLowerCase();

  if (!startsWithMatchingH1) {
    lines.push(`# ${cleanTitle}`, "");
  }

  for (const node of blocks) {
    if (node.type === "heading") {
      const level = node.attrs?.level === 2 ? 2 : 1;
      const prefix = "#".repeat(level);
      const text = serializeInlineNodes(node.content).trim();
      if (text) {
        lines.push(`${prefix} ${text}`, "");
      }
      continue;
    }

    if (node.type === "paragraph") {
      const text = serializeInlineNodes(node.content).trim();
      if (text) {
        lines.push(text, "");
      }
      continue;
    }

    if (node.type === "bulletList" && Array.isArray(node.content)) {
      for (const item of node.content) {
        if (item.type !== "listItem" || !Array.isArray(item.content)) continue;
        const text = item.content
          .map((child) => serializeInlineNodes(child.content).trim())
          .filter(Boolean)
          .join(" ");
        if (text) {
          lines.push(`- ${text}`);
        }
      }
      lines.push("");
      continue;
    }

    if (node.type === "orderedList" && Array.isArray(node.content)) {
      let idx = 1;
      for (const item of node.content) {
        if (item.type !== "listItem" || !Array.isArray(item.content)) continue;
        const text = item.content
          .map((child) => serializeInlineNodes(child.content).trim())
          .filter(Boolean)
          .join(" ");
        if (text) {
          lines.push(`${idx}. ${text}`);
          idx += 1;
        }
      }
      lines.push("");
    }
  }

  return `${lines.join("\n").trim()}\n`;
}

export function buildMarkdownFilename(title: string): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "document"}.md`;
}
