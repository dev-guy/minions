export type DocumentType = "note" | "plan";
export type DocumentSummary = {
  id: string;
  title: string;
  type: DocumentType;
  insertedAt: string;
  modifiedAt: string;
};

// Every query about documents, rather than their versions, starts with this.
export const documentsKey = ["documents"] as const;
export const DOCUMENT_FIELDS = [
  "id",
  "title",
  "type",
  "insertedAt",
  "modifiedAt",
] as const;

export const DOCUMENT_TYPES = [
  "note",
  "plan",
] as const satisfies DocumentType[];
export const TYPE_LABELS: Record<DocumentType, string> = {
  note: "Note",
  plan: "Plan",
};

export function TypeChip({ type }: { type: DocumentType }) {
  return (
    <span className={`document-type document-type-${type}`}>
      {TYPE_LABELS[type]}
    </span>
  );
}
