"use client";

import dynamic from "next/dynamic";
import { DocumentDiffViewer } from "./diff-viewer";
import { useDocument } from "@/contexts/document-context";

interface ArtifactRendererProps {
  compareMode: boolean;
  compareBeforeIndex: number;
  compareAfterIndex: number;
}

function getArtifactTextValue(content: { type: "text"; fullMarkdown: string } | { type: "code"; code: string }) {
  if (content.type === "text") {
    return content.fullMarkdown;
  }
  return content.code;
}

const DocumentTextRenderer = dynamic(
  () =>
    import("./text-renderer").then((module) => ({
      default: module.DocumentTextRenderer,
    })),
  { ssr: false },
);

const DocumentCodeRenderer = dynamic(
  () =>
    import("./code-renderer").then((module) => ({
      default: module.DocumentCodeRenderer,
    })),
  { ssr: false },
);

export function DocumentArtifactRenderer({
  compareMode,
  compareBeforeIndex,
  compareAfterIndex,
}: ArtifactRendererProps) {
  const { document } = useDocument();
  const currentContent =
    document.artifact.contents.find((content) => content.index === document.artifact.currentIndex) ??
    document.artifact.contents[document.artifact.contents.length - 1];

  if (compareMode) {
    const before =
      document.artifact.contents.find((content) => content.index === compareBeforeIndex) ??
      document.artifact.contents[0];
    const after =
      document.artifact.contents.find((content) => content.index === compareAfterIndex) ??
      currentContent;

    return (
      <DocumentDiffViewer
        before={getArtifactTextValue(before)}
        after={getArtifactTextValue(after)}
        type={after.type}
      />
    );
  }

  return currentContent.type === "text" ? <DocumentTextRenderer /> : <DocumentCodeRenderer />;
}
