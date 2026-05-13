"use client";

import { diffLines, diffWordsWithSpace } from "diff";
import { cn } from "@/lib/utils";

interface DocumentDiffViewerProps {
  before: string;
  after: string;
  type: "text" | "code";
}

export function DocumentDiffViewer({ before, after, type }: DocumentDiffViewerProps) {
  const lineChanges = diffLines(before || "", after || "");
  const wordChanges = diffWordsWithSpace(before || "", after || "");

  return (
    <div className="h-full overflow-auto border-t border-(--border) bg-[--card] p-4">
      {type === "code" ? (
        <pre className="w-full whitespace-pre-wrap font-mono text-sm leading-6">
          {lineChanges.map((change, index) => {
            const className = change.added
              ? "bg-emerald-100/80 text-emerald-900"
              : change.removed
                ? "bg-rose-100/80 text-rose-900 line-through"
                : "text-[--foreground]";

            return (
              <span
                key={`${index}-${change.value.slice(0, 10)}`}
                className={cn("block rounded px-1", className)}
              >
                {change.value || "\n"}
              </span>
            );
          })}
        </pre>
      ) : (
        <div className="w-full whitespace-pre-wrap font-sans text-sm leading-6">
          {wordChanges.map((change, index) => {
            const className = change.added
              ? "bg-emerald-100/80 text-emerald-900"
              : change.removed
                ? "bg-rose-100/80 text-rose-900 line-through"
                : "text-[--foreground]";
            return (
              <span key={`${index}-${change.value.slice(0, 10)}`} className={cn("rounded", className)}>
                {change.value}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
