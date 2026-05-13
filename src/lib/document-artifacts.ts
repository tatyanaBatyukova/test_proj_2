export type DocumentArtifactType = "text" | "code";

export interface DocumentArtifactText {
  index: number;
  type: "text";
  title: string;
  fullMarkdown: string;
}

export interface DocumentArtifactCode {
  index: number;
  type: "code";
  title: string;
  language: string;
  code: string;
}

export type DocumentArtifactContent = DocumentArtifactText | DocumentArtifactCode;
export type DocumentArtifactContentInput =
  | Omit<DocumentArtifactText, "index">
  | Omit<DocumentArtifactCode, "index">;

export interface DocumentArtifact {
  currentIndex: number;
  contents: DocumentArtifactContent[];
}

function normalizeTextContent(
  content: Partial<DocumentArtifactText>,
  fallbackIndex: number,
): DocumentArtifactText {
  return {
    index: typeof content.index === "number" ? content.index : fallbackIndex,
    type: "text",
    title: typeof content.title === "string" ? content.title : "Документ без названия",
    fullMarkdown:
      typeof content.fullMarkdown === "string" ? content.fullMarkdown : "",
  };
}

function normalizeCodeContent(
  content: Partial<DocumentArtifactCode>,
  fallbackIndex: number,
): DocumentArtifactCode {
  return {
    index: typeof content.index === "number" ? content.index : fallbackIndex,
    type: "code",
    title: typeof content.title === "string" ? content.title : "Код без названия",
    language: typeof content.language === "string" ? content.language : "plaintext",
    code: typeof content.code === "string" ? content.code : "",
  };
}

function normalizeContent(
  content: unknown,
  fallbackIndex: number,
): DocumentArtifactContent {
  if (!content || typeof content !== "object") {
    return normalizeTextContent({}, fallbackIndex);
  }
  const raw = content as Partial<DocumentArtifactContent>;
  if (raw.type === "code") {
    return normalizeCodeContent(raw as Partial<DocumentArtifactCode>, fallbackIndex);
  }
  return normalizeTextContent(raw as Partial<DocumentArtifactText>, fallbackIndex);
}

export function normalizeDocumentArtifact(
  artifact: unknown,
  fallbackMarkdown = "",
  fallbackTitle = "Документ без названия",
): DocumentArtifact {
  if (!artifact || typeof artifact !== "object") {
    return {
      currentIndex: 1,
      contents: [
        {
          index: 1,
          type: "text",
          title: fallbackTitle,
          fullMarkdown: fallbackMarkdown,
        },
      ],
    };
  }

  const rawArtifact = artifact as Partial<DocumentArtifact>;
  const rawContents = Array.isArray(rawArtifact.contents) ? rawArtifact.contents : [];
  const contents =
    rawContents.length > 0
      ? rawContents.map((content, idx) => normalizeContent(content, idx + 1))
      : [
          {
            index: 1,
            type: "text",
            title: fallbackTitle,
            fullMarkdown: fallbackMarkdown,
          } satisfies DocumentArtifactText,
        ];

  const byIndex = [...contents].sort((a, b) => a.index - b.index);
  const currentIndex =
    typeof rawArtifact.currentIndex === "number" &&
    byIndex.some((content) => content.index === rawArtifact.currentIndex)
      ? rawArtifact.currentIndex
      : byIndex[byIndex.length - 1].index;

  return {
    currentIndex,
    contents: byIndex,
  };
}

export function getCurrentDocumentContent(
  artifact: DocumentArtifact,
): DocumentArtifactContent {
  return (
    artifact.contents.find((content) => content.index === artifact.currentIndex) ??
    artifact.contents[artifact.contents.length - 1]
  );
}

export function setCurrentDocumentVersion(
  artifact: DocumentArtifact,
  index: number,
): DocumentArtifact {
  if (!artifact.contents.some((content) => content.index === index)) {
    return artifact;
  }
  return {
    ...artifact,
    currentIndex: index,
  };
}

export function updateCurrentDocumentContent(
  artifact: DocumentArtifact,
  nextContent: DocumentArtifactContentInput,
): DocumentArtifact {
  return {
    ...artifact,
    contents: artifact.contents.map((content) => {
      if (content.index !== artifact.currentIndex) {
        return content;
      }
      if (nextContent.type === "text") {
        return {
          index: content.index,
          type: "text",
          title: nextContent.title,
          fullMarkdown: nextContent.fullMarkdown,
        };
      }
      return {
        index: content.index,
        type: "code",
        title: nextContent.title,
        language: nextContent.language,
        code: nextContent.code,
      };
    }),
  };
}

export function appendDocumentVersion(
  artifact: DocumentArtifact,
  content: DocumentArtifactContentInput,
): DocumentArtifact {
  const maxIndex = artifact.contents.reduce((max, item) => Math.max(max, item.index), 0);
  const nextIndex = maxIndex + 1;
  return {
    currentIndex: nextIndex,
    contents: [...artifact.contents, { ...content, index: nextIndex }],
  };
}

export function rollbackToDocumentVersion(
  artifact: DocumentArtifact,
  index: number,
): DocumentArtifact {
  const target = artifact.contents.find((content) => content.index === index);
  if (!target) {
    return artifact;
  }
  const { index: _ignored, ...contentWithoutIndex } = target;
  return appendDocumentVersion(artifact, contentWithoutIndex);
}
