"use client";

import { useAgent } from "@copilotkit/react-core/v2";
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from "react";
import {
  appendDocumentVersion,
  DocumentArtifactContentInput,
  getCurrentDocumentContent,
  normalizeDocumentArtifact,
  rollbackToDocumentVersion,
  setCurrentDocumentVersion,
  updateCurrentDocumentContent,
} from "@/lib/document-artifacts";
import {
  BlockNoteBlock,
  createEmptyDocumentState,
  DocumentSource,
  DocumentState,
  normalizeDocumentState,
} from "@/lib/document-state";

type AgentStateWithDocument = {
  document?: DocumentState | null;
};

type SelectionInput = {
  selectedText: string;
  ranges: Array<{
    blockId: string;
    startIndex: number;
    endIndex: number;
  }>;
} | null;

interface DocumentContextValue {
  document: DocumentState;
  pushEditorUpdate: (params: {
    blocks: BlockNoteBlock[];
    markdown: string;
    selection: SelectionInput;
    source?: DocumentSource;
  }) => void;
  setSelection: (selection: SelectionInput, source?: DocumentSource) => void;
  setCurrentVersion: (index: number, source?: DocumentSource) => void;
  rollbackVersion: (index: number, source?: DocumentSource) => void;
  updateCurrentArtifactContent: (
    content: DocumentArtifactContentInput,
    source?: DocumentSource,
  ) => void;
  importDocument: (params: {
    title?: string;
    type?: "text" | "code";
    content: string;
    language?: string;
    source?: DocumentSource;
  }) => void;
}

const DocumentContext = createContext<DocumentContextValue | null>(null);

const defaultDocument = createEmptyDocumentState();

function hasArtifactPayload(value: unknown): value is { artifact: unknown } {
  return Boolean(
    value &&
      typeof value === "object" &&
      "artifact" in value &&
      (value as { artifact?: unknown }).artifact,
  );
}

function mergeIncomingDocumentState(
  previousDocument: DocumentState,
  incomingDocument: DocumentState | Partial<DocumentState>,
): DocumentState {
  const normalizedIncoming = normalizeDocumentState(incomingDocument);
  if (hasArtifactPayload(incomingDocument)) {
    return normalizedIncoming;
  }

  const previousNormalized = normalizeDocumentState(previousDocument);
  const baseArtifact = normalizeDocumentArtifact(
    previousNormalized.artifact,
    previousNormalized.markdown,
    previousNormalized.title,
  );
  const currentContent = getCurrentDocumentContent(baseArtifact);
  const currentText = currentContent.type === "text" ? currentContent.fullMarkdown : "";
  const incomingMarkdown =
    typeof incomingDocument.markdown === "string"
      ? incomingDocument.markdown
      : normalizedIncoming.markdown;
  const incomingVersionNumber =
    typeof incomingDocument.versionNumber === "number"
      ? incomingDocument.versionNumber
      : normalizedIncoming.versionNumber;
  const incomingActiveVersionId =
    typeof incomingDocument.activeVersionId === "string"
      ? incomingDocument.activeVersionId
      : normalizedIncoming.activeVersionId;
  const shouldAppendVersion =
    incomingMarkdown !== currentText &&
    (incomingVersionNumber > previousNormalized.versionNumber ||
      incomingActiveVersionId !== previousNormalized.activeVersionId);
  const isPlaceholderDocument =
    previousNormalized.versionNumber <= 1 &&
    previousNormalized.artifact.contents.length <= 1 &&
    !previousNormalized.markdown.trim() &&
    !currentText.trim();
  const nextArtifact = shouldAppendVersion
    ? isPlaceholderDocument
      ? normalizeDocumentArtifact(null, incomingMarkdown, normalizedIncoming.title)
      : appendDocumentVersion(baseArtifact, {
          type: "text",
          title: normalizedIncoming.title || previousNormalized.title,
          fullMarkdown: incomingMarkdown,
        })
    : baseArtifact;
  const nextCurrentContent = getCurrentDocumentContent(nextArtifact);

  return normalizeDocumentState({
    ...previousNormalized,
    ...normalizedIncoming,
    artifact: nextArtifact,
    markdown:
      nextCurrentContent.type === "text"
        ? nextCurrentContent.fullMarkdown
        : normalizedIncoming.markdown,
    versionNumber: Math.max(incomingVersionNumber, nextArtifact.currentIndex),
  });
}

export function DocumentProvider({ children }: PropsWithChildren) {
  const { agent } = useAgent();
  const state = (agent.state ?? {}) as AgentStateWithDocument;
  const latestDocumentRef = useRef<DocumentState>(defaultDocument);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDocumentRef = useRef<DocumentState | null>(null);
  const incomingDocument = state.document;
  const document = incomingDocument
    ? mergeIncomingDocumentState(
        pendingDocumentRef.current ?? latestDocumentRef.current,
        incomingDocument,
      )
    : normalizeDocumentState(pendingDocumentRef.current ?? latestDocumentRef.current);

  useEffect(() => {
    latestDocumentRef.current = document;
  }, [document]);

  const flushPending = useCallback(() => {
    if (!pendingDocumentRef.current) return;
    const nextDocument = normalizeDocumentState(pendingDocumentRef.current);
    latestDocumentRef.current = nextDocument;
    agent.setState({ document: nextDocument });
    pendingDocumentRef.current = null;
  }, [agent]);

  const applyStateImmediately = useCallback(
    (nextDocument: DocumentState) => {
      const normalizedDocument = normalizeDocumentState(nextDocument);
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
      pendingDocumentRef.current = null;
      latestDocumentRef.current = normalizedDocument;
      agent.setState({ document: normalizedDocument });
    },
    [agent],
  );

  const queueStateUpdate = useCallback(
    (nextDocument: DocumentState) => {
      const normalizedDocument = normalizeDocumentState(nextDocument);
      pendingDocumentRef.current = normalizedDocument;
      latestDocumentRef.current = normalizedDocument;
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
      pendingTimerRef.current = setTimeout(() => {
        flushPending();
      }, 500);
    },
    [flushPending],
  );

  useEffect(
    () => () => {
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
      }
      flushPending();
    },
    [flushPending],
  );

  const pushEditorUpdate = useCallback(
    ({
      blocks,
      markdown,
      selection,
      source = "user",
    }: {
      blocks: BlockNoteBlock[];
      markdown: string;
      selection: SelectionInput;
      source?: DocumentSource;
    }) => {
      const baseDocument = normalizeDocumentState(latestDocumentRef.current);
      const baseArtifact = normalizeDocumentArtifact(
        baseDocument.artifact,
        baseDocument.markdown,
        baseDocument.title,
      );
      const currentContent = getCurrentDocumentContent(baseArtifact);
      const nextArtifact =
        currentContent.type === "text"
          ? updateCurrentDocumentContent(baseArtifact, {
              ...currentContent,
              fullMarkdown: markdown,
            })
          : appendDocumentVersion(baseArtifact, {
              type: "text",
              title: `${baseDocument.title} (текст)`,
              fullMarkdown: markdown,
            });

      const nextDocument = normalizeDocumentState({
        ...baseDocument,
        artifact: nextArtifact,
        versionNumber: Math.max(baseDocument.versionNumber, nextArtifact.currentIndex),
        blocks,
        markdown,
        selection: selection
          ? {
              selectedText: selection.selectedText,
              ranges: selection.ranges,
              updatedAt: new Date().toISOString(),
            }
          : null,
        activeVersionId: baseDocument.activeVersionId || crypto.randomUUID(),
        syncRevision: baseDocument.syncRevision + 1,
        lastUpdatedAt: new Date().toISOString(),
        lastUpdatedBy: source,
        status: "syncing",
        error: null,
      });
      queueStateUpdate(nextDocument);
    },
    [queueStateUpdate],
  );

  const setSelection = useCallback(
    (selection: SelectionInput, source: DocumentSource = "user") => {
      const baseDocument = normalizeDocumentState(
        pendingDocumentRef.current ?? latestDocumentRef.current,
      );
      const currentSelection = baseDocument.selection;
      const nextSelectedText = selection?.selectedText ?? "";
      const currentSelectedText = currentSelection?.selectedText ?? "";
      const nextRangesLength = selection?.ranges?.length ?? 0;
      const currentRangesLength = currentSelection?.ranges?.length ?? 0;
      if (
        nextSelectedText === currentSelectedText &&
        nextRangesLength === currentRangesLength
      ) {
        return;
      }
      const nextDocument = normalizeDocumentState({
        ...baseDocument,
        selection: selection
          ? {
              selectedText: selection.selectedText,
              ranges: selection.ranges,
              updatedAt: new Date().toISOString(),
            }
          : null,
        // Selection-only updates should not bump document revision.
        syncRevision: baseDocument.syncRevision,
        lastUpdatedAt: baseDocument.lastUpdatedAt,
        lastUpdatedBy: source,
      });
      applyStateImmediately(nextDocument);
    },
    [applyStateImmediately],
  );

  const setCurrentVersion = useCallback(
    (index: number, source: DocumentSource = "user") => {
      const baseDocument = normalizeDocumentState(latestDocumentRef.current);
      const artifact = setCurrentDocumentVersion(baseDocument.artifact, index);
      const currentContent = getCurrentDocumentContent(artifact);
      const markdown =
        currentContent.type === "text" ? currentContent.fullMarkdown : baseDocument.markdown;
      const nextDocument = normalizeDocumentState({
        ...baseDocument,
        artifact,
        versionNumber: artifact.currentIndex,
        markdown,
        blocks: [],
        syncRevision: baseDocument.syncRevision + 1,
        lastUpdatedAt: new Date().toISOString(),
        lastUpdatedBy: source,
      });
      queueStateUpdate(nextDocument);
    },
    [queueStateUpdate],
  );

  const rollbackVersion = useCallback(
    (index: number, source: DocumentSource = "user") => {
      const baseDocument = normalizeDocumentState(latestDocumentRef.current);
      const artifact = rollbackToDocumentVersion(baseDocument.artifact, index);
      const currentContent = getCurrentDocumentContent(artifact);
      const nextDocument = normalizeDocumentState({
        ...baseDocument,
        artifact,
        versionNumber: artifact.currentIndex,
        markdown: currentContent.type === "text" ? currentContent.fullMarkdown : baseDocument.markdown,
        blocks: [],
        syncRevision: baseDocument.syncRevision + 1,
        lastUpdatedAt: new Date().toISOString(),
        lastUpdatedBy: source,
      });
      queueStateUpdate(nextDocument);
    },
    [queueStateUpdate],
  );

  const updateCurrentArtifactContent = useCallback(
    (
      content: DocumentArtifactContentInput,
      source: DocumentSource = "user",
    ) => {
      const baseDocument = normalizeDocumentState(latestDocumentRef.current);
      const artifact = updateCurrentDocumentContent(baseDocument.artifact, content);
      const currentContent = getCurrentDocumentContent(artifact);
      const nextDocument = normalizeDocumentState({
        ...baseDocument,
        artifact,
        versionNumber: artifact.currentIndex,
        markdown:
          currentContent.type === "text" ? currentContent.fullMarkdown : baseDocument.markdown,
        blocks: currentContent.type === "text" ? [] : baseDocument.blocks,
        syncRevision: baseDocument.syncRevision + 1,
        lastUpdatedAt: new Date().toISOString(),
        lastUpdatedBy: source,
      });
      queueStateUpdate(nextDocument);
    },
    [queueStateUpdate],
  );

  const importDocument = useCallback(
    ({
      title,
      type = "text",
      content,
      language = "plaintext",
      source = "user",
    }: {
      title?: string;
      type?: "text" | "code";
      content: string;
      language?: string;
      source?: DocumentSource;
    }) => {
      const baseDocument = normalizeDocumentState(
        pendingDocumentRef.current ?? latestDocumentRef.current,
      );
      const normalizedTitle = title?.trim() || baseDocument.title || "Документ без названия";
      const baseArtifact = normalizeDocumentArtifact(
        baseDocument.artifact,
        baseDocument.markdown,
        baseDocument.title,
      );
      const artifact = appendDocumentVersion(
        baseArtifact,
        type === "code"
          ? {
              type: "code",
              title: normalizedTitle,
              language,
              code: content,
            }
          : {
              type: "text",
              title: normalizedTitle,
              fullMarkdown: content,
            },
      );
      const currentContent = getCurrentDocumentContent(artifact);
      const nextDocument = normalizeDocumentState({
        ...baseDocument,
        title: baseDocument.title || normalizedTitle,
        artifact,
        versionNumber: artifact.currentIndex,
        activeVersionId: crypto.randomUUID(),
        markdown: currentContent.type === "text" ? currentContent.fullMarkdown : "",
        blocks: [],
        selection: null,
        syncRevision: baseDocument.syncRevision + 1,
        lastUpdatedAt: new Date().toISOString(),
        lastUpdatedBy: source,
      });
      applyStateImmediately(nextDocument);
    },
    [applyStateImmediately],
  );

  return (
    <DocumentContext.Provider
      value={{
        document,
        pushEditorUpdate,
        setSelection,
        setCurrentVersion,
        rollbackVersion,
        updateCurrentArtifactContent,
        importDocument,
      }}
    >
      {children}
    </DocumentContext.Provider>
  );
}

export function useDocument() {
  const context = useContext(DocumentContext);
  if (!context) {
    throw new Error("useDocument must be used within DocumentProvider.");
  }

  return context;
}
