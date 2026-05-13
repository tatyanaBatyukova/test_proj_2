"use client";

import { useEffect, useRef } from "react";
import { Wrench, Check, ChevronDown } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { useDocument } from "@/contexts/document-context";
import { publishDocumentPreviewEvent } from "@/lib/document-preview-stream";

interface ToolReasoningProps {
  name: string;
  args?: object | unknown;
  status: string;
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.length} items]`;
  if (typeof value === "object" && value !== null)
    return `{${Object.keys(value).length} keys}`;
  if (typeof value === "string") return `"${value}"`;
  return String(value);
}

export function ToolReasoning({ name, args, status }: ToolReasoningProps) {
  const { document } = useDocument();
  const entries = args ? Object.entries(args) : [];
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const isRunning = status === "executing" || status === "inProgress";

  // Auto-open while executing, auto-close when complete
  useEffect(() => {
    if (!detailsRef.current) return;
    detailsRef.current.open = isRunning;
  }, [isRunning]);

  useEffect(() => {
    if (name !== "rewrite_selection") return;
    const replacementMarkdown =
      typeof (args as Record<string, unknown> | undefined)?.replacement_markdown ===
      "string"
        ? String((args as Record<string, unknown>).replacement_markdown)
        : "";
    const selectionText = document.selection?.selectedText?.trim() || "";

    if (!isRunning || !replacementMarkdown || !selectionText) {
      publishDocumentPreviewEvent({ type: "rewrite_selection_clear" });
      return;
    }

    let cursor = 0;
    const step = Math.max(1, Math.ceil(replacementMarkdown.length / 24));
    const timer = window.setInterval(() => {
      cursor = Math.min(replacementMarkdown.length, cursor + step);
      publishDocumentPreviewEvent({
        type: "rewrite_selection_chunk",
        selectionText,
        replacementMarkdown: replacementMarkdown.slice(0, cursor),
      });
      if (cursor >= replacementMarkdown.length) {
        window.clearInterval(timer);
      }
    }, 45);

    return () => {
      window.clearInterval(timer);
      publishDocumentPreviewEvent({ type: "rewrite_selection_clear" });
    };
  }, [args, document.selection?.selectedText, isRunning, name]);

  const statusIcon = isRunning ? (
    <Spinner size="sm" className="h-3 w-3" />
  ) : (
    <Check className="h-3 w-3 text-emerald-500" />
  );

  return (
    <div className="my-1.5">
      {entries.length > 0 ? (
        <details ref={detailsRef} open className="group">
          <summary className="flex items-center gap-2 cursor-pointer list-none text-sm text-(--muted-foreground) hover:text-(--foreground) transition-colors">
            {statusIcon}
            <Wrench className="h-3 w-3" />
            <span
              className="font-medium"
              style={{ fontFamily: "var(--font-code)" }}
            >
              {name}
            </span>
            <ChevronDown className="h-3 w-3 ml-auto transition-transform group-open:rotate-180" />
          </summary>
          <div className="ml-5 mt-1.5 rounded-md bg-(--secondary) px-3 py-2 space-y-1">
            {entries.map(([key, value]) => (
              <div
                key={key}
                className="flex gap-2 min-w-0 text-xs"
                style={{ fontFamily: "var(--font-code)" }}
              >
                <span className="text-(--muted-foreground) shrink-0">
                  {key}:
                </span>
                <span className="text-(--foreground) truncate">
                  {formatValue(value)}
                </span>
              </div>
            ))}
          </div>
        </details>
      ) : (
        <div className="flex items-center gap-2 text-sm text-(--muted-foreground)">
          {statusIcon}
          <Wrench className="h-3 w-3" />
          <span
            className="font-medium"
            style={{ fontFamily: "var(--font-code)" }}
          >
            {name}
          </span>
        </div>
      )}
    </div>
  );
}
