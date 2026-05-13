import {
  DocumentArtifact,
  getCurrentDocumentContent,
  normalizeDocumentArtifact,
} from "@/lib/document-artifacts";

export type DocumentSource = "agent" | "user" | "system";

export type BlockNoteBlock = Record<string, unknown>;

export interface DocumentSelectionRange {
  blockId: string;
  startIndex: number;
  endIndex: number;
}

export interface DocumentSelection {
  selectedText: string;
  ranges: DocumentSelectionRange[];
  updatedAt: string;
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  versionNumber: number;
  blocks: BlockNoteBlock[];
  markdown: string;
  source: DocumentSource;
  createdAt: string;
  parentVersionId?: string | null;
  summary?: string | null;
}

export interface DocumentState {
  id: string;
  title: string;
  activeVersionId: string;
  versionNumber: number;
  artifact: DocumentArtifact;
  blocks: BlockNoteBlock[];
  markdown: string;
  selection: DocumentSelection | null;
  syncRevision: number;
  lastUpdatedAt: string;
  lastUpdatedBy: DocumentSource;
  status?: "idle" | "syncing" | "saving" | "error";
  error?: string | null;
}

type MaybeDocumentState = Partial<DocumentState> & {
  content?: string;
};

const nowIso = () => new Date().toISOString();

export function createEmptyDocumentState(
  params?: Partial<Pick<DocumentState, "title" | "lastUpdatedBy">>,
): DocumentState {
  const versionId = crypto.randomUUID();
  const now = nowIso();
  return {
    id: crypto.randomUUID(),
    title: params?.title ?? "Документ без названия",
    activeVersionId: versionId,
    versionNumber: 1,
    artifact: normalizeDocumentArtifact(
      null,
      "",
      params?.title ?? "Документ без названия",
    ),
    blocks: [],
    markdown: "",
    selection: null,
    syncRevision: 0,
    lastUpdatedAt: now,
    lastUpdatedBy: params?.lastUpdatedBy ?? "system",
    status: "idle",
    error: null,
  };
}

function ensureSelection(
  selection: MaybeDocumentState["selection"],
): DocumentSelection | null {
  if (!selection || typeof selection !== "object") {
    return null;
  }

  const selectedText =
    typeof selection.selectedText === "string" ? selection.selectedText : "";
  const ranges = Array.isArray(selection.ranges)
    ? selection.ranges
        .map((range) => {
          if (!range || typeof range !== "object") return null;
          const blockId =
            typeof range.blockId === "string" ? range.blockId : undefined;
          const startIndex =
            typeof range.startIndex === "number" ? range.startIndex : undefined;
          const endIndex =
            typeof range.endIndex === "number" ? range.endIndex : undefined;
          if (!blockId || startIndex === undefined || endIndex === undefined) {
            return null;
          }
          return { blockId, startIndex, endIndex };
        })
        .filter((range): range is DocumentSelectionRange => range !== null)
    : [];

  return {
    selectedText,
    ranges,
    updatedAt:
      typeof selection.updatedAt === "string" ? selection.updatedAt : nowIso(),
  };
}

export function normalizeDocumentState(
  document?: MaybeDocumentState | null,
): DocumentState {
  const fallback = createEmptyDocumentState();
  return {
    id: document?.id ?? fallback.id,
    title: document?.title ?? fallback.title,
    activeVersionId: document?.activeVersionId ?? fallback.activeVersionId,
    versionNumber:
      typeof document?.versionNumber === "number" && document.versionNumber > 0
        ? document.versionNumber
        : fallback.versionNumber,
    artifact: normalizeDocumentArtifact(
      (document as { artifact?: unknown } | undefined)?.artifact,
      typeof document?.markdown === "string"
        ? document.markdown
        : typeof document?.content === "string"
          ? document.content
          : "",
      document?.title ?? fallback.title,
    ),
    blocks: Array.isArray(document?.blocks) ? document.blocks : [],
    markdown: (() => {
      const artifact = normalizeDocumentArtifact(
        (document as { artifact?: unknown } | undefined)?.artifact,
        typeof document?.markdown === "string"
          ? document.markdown
          : typeof document?.content === "string"
            ? document.content
            : "",
        document?.title ?? fallback.title,
      );
      const currentContent = getCurrentDocumentContent(artifact);
      if (currentContent.type === "text") {
        return currentContent.fullMarkdown;
      }
      return typeof document?.markdown === "string"
        ? document.markdown
        : typeof document?.content === "string"
          ? document.content
          : "";
    })(),
    selection: ensureSelection(document?.selection),
    syncRevision:
      typeof document?.syncRevision === "number" && document.syncRevision >= 0
        ? document.syncRevision
        : 0,
    lastUpdatedAt:
      typeof document?.lastUpdatedAt === "string"
        ? document.lastUpdatedAt
        : nowIso(),
    lastUpdatedBy:
      document?.lastUpdatedBy === "agent" ||
      document?.lastUpdatedBy === "user" ||
      document?.lastUpdatedBy === "system"
        ? document.lastUpdatedBy
        : "system",
    status:
      document?.status === "idle" ||
      document?.status === "syncing" ||
      document?.status === "saving" ||
      document?.status === "error"
        ? document.status
        : "idle",
    error: typeof document?.error === "string" ? document.error : null,
  };
}

export function bumpDocumentRevision(
  document: DocumentState,
  updates: Partial<Omit<DocumentState, "id" | "syncRevision">>,
  source: DocumentSource,
): DocumentState {
  const normalized = normalizeDocumentState(document);
  return normalizeDocumentState({
    ...normalized,
    ...updates,
    syncRevision: normalized.syncRevision + 1,
    lastUpdatedAt: nowIso(),
    lastUpdatedBy: source,
  });
}
