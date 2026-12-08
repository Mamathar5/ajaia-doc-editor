import type { TipTapDoc, TipTapNode } from "@/types/document";

function collectText(node: TipTapNode, chunks: string[]): void {
  if (typeof node.text === "string" && node.text.length > 0) {
    chunks.push(node.text);
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectText(child, chunks);
    }
    // Separate block/inline container text so adjacent blocks don't merge words
    chunks.push(" ");
  }
}

export function countWordsInTipTapDoc(doc?: TipTapDoc | null): number {
  if (!doc || !Array.isArray(doc.content)) {
    return 0;
  }
  const chunks: string[] = [];
  for (const node of doc.content) {
    collectText(node, chunks);
  }
  const normalized = chunks.join("").trim();
  if (!normalized) {
    return 0;
  }
  return normalized.split(/\s+/).filter(Boolean).length;
}

export function formatWordCount(count: number): string {
  return count === 1 ? "1 word" : `${count} words`;
}
