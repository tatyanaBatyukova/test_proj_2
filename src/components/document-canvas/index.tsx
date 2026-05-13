"use client";

import { useEffect, useMemo, useState } from "react";
import { useDocument } from "@/contexts/document-context";
import { DocumentCanvasHeader } from "./header";
import { DocumentArtifactRenderer } from "./artifact-renderer";
import { ContractActionsToolbar } from "./actions-toolbar";

export function DocumentCanvas() {
  const { document, setCurrentVersion, rollbackVersion } = useDocument();
  const totalVersions = Math.max(1, document.artifact.contents.length);
  const currentIndex = document.artifact.currentIndex;
  const [compareMode, setCompareMode] = useState(false);
  const [compareBeforeIndex, setCompareBeforeIndex] = useState(
    Math.max(1, currentIndex - 1),
  );
  const [compareAfterIndex, setCompareAfterIndex] = useState(currentIndex);

  useEffect(() => {
    setCompareAfterIndex(currentIndex);
    setCompareBeforeIndex((prev) => {
      if (prev === currentIndex && currentIndex > 1) {
        return currentIndex - 1;
      }
      return Math.min(prev, totalVersions);
    });
  }, [currentIndex, totalVersions]);

  const canGoPrevious = currentIndex > 1;
  const canGoNext = currentIndex < totalVersions;
  const title = useMemo(() => {
    const current = document.artifact.contents.find(
      (content) => content.index === document.artifact.currentIndex,
    );
    return current?.title || document.title || "Документ без названия";
  }, [document.artifact, document.title]);

  const handleRollback = () => {
    const shouldContinue = window.confirm(
      `Будет создана новая версия на основе версии ${currentIndex}. Продолжить?`,
    );
    if (!shouldContinue) {
      return;
    }
    rollbackVersion(currentIndex);
  };

  return (
    <div className="flex h-full flex-col bg-[--background]">
      <DocumentCanvasHeader
        title={title}
        currentIndex={currentIndex}
        totalVersions={totalVersions}
        canGoPrevious={canGoPrevious}
        canGoNext={canGoNext}
        compareMode={compareMode}
        compareBeforeIndex={compareBeforeIndex}
        compareAfterIndex={compareAfterIndex}
        onPrevious={() => setCurrentVersion(currentIndex - 1)}
        onNext={() => setCurrentVersion(currentIndex + 1)}
        onRollback={handleRollback}
        onToggleCompare={() => {
          if (totalVersions < 2) return;
          setCompareMode((value) => !value);
        }}
        onChangeCompareBefore={setCompareBeforeIndex}
        onChangeCompareAfter={setCompareAfterIndex}
      />
      <div className="min-h-0 flex-1">
        <DocumentArtifactRenderer
          compareMode={compareMode}
          compareBeforeIndex={compareBeforeIndex}
          compareAfterIndex={compareAfterIndex}
        />
      </div>
      {!compareMode ? <ContractActionsToolbar /> : null}
    </div>
  );
}
