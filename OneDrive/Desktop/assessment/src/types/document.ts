export interface DemoUser {
  email: string;
  name: string;
  initials: string;
  role: string;
}

export interface TipTapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TipTapNode[];
  marks?: Array<{
    type: string;
    attrs?: Record<string, unknown>;
  }>;
  text?: string;
}

export interface TipTapDoc {
  type: "doc";
  content: TipTapNode[];
}

export interface DocumentRecord {
  id: string;
  title: string;
  content: TipTapDoc;
  ownerEmail: string;
  sharedWith: string[];
  createdAt: string;
  updatedAt: string;
}

export interface StoreData {
  users: DemoUser[];
  documents: DocumentRecord[];
}
