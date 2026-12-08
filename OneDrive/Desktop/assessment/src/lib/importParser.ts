import type { TipTapDoc, TipTapNode } from "@/types/document";

const ALLOWED_EXTENSIONS = new Set([".txt", ".md"]);

export function getFileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === filename.length - 1) {
    return "";
  }
  return filename.slice(lastDot).toLowerCase();
}

export function validateImportFile(filename: string): {
  valid: boolean;
  extension: string;
  error?: string;
} {
  const extension = getFileExtension(filename.trim());
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    const label = extension || "no extension";
    return {
      valid: false,
      extension,
      error: `Unsupported file type (${label}). Only .txt and .md files can be imported.`,
    };
  }
  return { valid: true, extension };
}

export function extractTitleFromFilename(filename: string): string {
  const trimmed = filename.trim();
  const base = trimmed.replace(/\.(txt|md)$/i, "").trim();
  return base || "Imported Document";
}

function parseInlineMarkdown(text: string): TipTapNode[] {
  if (!text) return [];

  const nodes: TipTapNode[] = [];
  // Match **bold**, __underline__ (non-standard convenience), or *italic*
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({
        type: "text",
        text: text.slice(lastIndex, match.index),
      });
    }

    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push({
        type: "text",
        text: token.slice(2, -2),
        marks: [{ type: "bold" }],
      });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push({
        type: "text",
        text: token.slice(1, -1),
        marks: [{ type: "italic" }],
      });
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push({
      type: "text",
      text: text.slice(lastIndex),
    });
  }

  return nodes;
}

function makeParagraph(text: string, parseMarkdown: boolean): TipTapNode {
  if (!text.trim()) {
    return { type: "paragraph" };
  }
  const content = parseMarkdown
    ? parseInlineMarkdown(text)
    : [{ type: "text", text }];

  return {
    type: "paragraph",
    content,
  };
}

export function textToTipTapDoc(rawText: string, extension: string): TipTapDoc {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const isMarkdown = extension.toLowerCase() === ".md";

  if (!isMarkdown) {
    const content: TipTapNode[] = lines.map((line) => makeParagraph(line, false));
    return {
      type: "doc",
      content: content.length > 0 ? content : [{ type: "paragraph" }],
    };
  }

  const content: TipTapNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Heading 1 or Heading 2
    if (line.startsWith("# ")) {
      content.push({
        type: "heading",
        attrs: { level: 1 },
        content: parseInlineMarkdown(line.slice(2).trim()),
      });
      i += 1;
      continue;
    }

    if (line.startsWith("## ")) {
      content.push({
        type: "heading",
        attrs: { level: 2 },
        content: parseInlineMarkdown(line.slice(3).trim()),
      });
      i += 1;
      continue;
    }

    // Bullet list items (- or *)
    if (/^[-*]\s+/.test(line)) {
      const items: TipTapNode[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^[-*]\s+/, "");
        items.push({
          type: "listItem",
          content: [makeParagraph(itemText, true)],
        });
        i += 1;
      }
      content.push({
        type: "bulletList",
        content: items,
      });
      continue;
    }

    // Ordered list items (1. , 2. , ...)
    if (/^\d+\.\s+/.test(line)) {
      const items: TipTapNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\d+\.\s+/, "");
        items.push({
          type: "listItem",
          content: [makeParagraph(itemText, true)],
        });
        i += 1;
      }
      content.push({
        type: "orderedList",
        content: items,
      });
      continue;
    }

    content.push(makeParagraph(line, true));
    i += 1;
  }

  return {
    type: "doc",
    content: content.length > 0 ? content : [{ type: "paragraph" }],
  };
}

export function createEmptyTipTapDoc(): TipTapDoc {
  return {
    type: "doc",
    content: [{ type: "paragraph" }],
  };
}
