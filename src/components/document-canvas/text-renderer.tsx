"use client";

import { useAgent } from "@copilotkit/react-core/v2";
import { useEffect, useRef, useState } from "react";
import {
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/shadcn/style.css";
import { Sparkles } from "lucide-react";
import { useDocument } from "@/contexts/document-context";
import { subscribeDocumentPreviewEvent } from "@/lib/document-preview-stream";

type AICommand =
  | "rewrite_selection"
  | "make_shorter"
  | "make_longer"
  | "improve_writing"
  | "translate"
  | "simplify_legal_language"
  | "make_stricter"
  | "make_balanced";

const COMMAND_LABELS: Record<AICommand, string> = {
  rewrite_selection: "Переписать выделение",
  make_shorter: "Сократить",
  make_longer: "Расширить",
  improve_writing: "Улучшить стиль",
  translate: "Перевести",
  simplify_legal_language: "Упростить юридический язык",
  make_stricter: "Сделать строже",
  make_balanced: "Сбалансировать",
};

const COMMAND_INSTRUCTIONS: Record<AICommand, string> = {
  rewrite_selection: "Rewrite the selected text while preserving legal intent.",
  make_shorter: "Make the selected text shorter and concise.",
  make_longer: "Expand the selected text with more detail.",
  improve_writing: "Improve clarity, flow, and tone of the selected text.",
  translate: "Translate the selected text to the target language.",
  simplify_legal_language: "Simplify legal language without changing obligations.",
  make_stricter: "Make the selected clause stricter for risk mitigation.",
  make_balanced: "Make the selected clause balanced for both parties.",
};

export function DocumentTextRenderer() {
  const { agent } = useAgent();
  const { document, pushEditorUpdate, setSelection } = useDocument();
  const editor = useCreateBlockNote({});
  const isApplyingRemoteRef = useRef(false);
  const lastLoadedVersionKeyRef = useRef<string | null>(null);
  const lastAppliedRevisionRef = useRef<number>(-1);
  const lastLocalRevisionRef = useRef<number>(-1);
  const [isSelectionMenuOpen, setIsSelectionMenuOpen] = useState(false);
  const previewBaseMarkdownRef = useRef<string | null>(null);
  const currentContent = document.artifact.contents.find(
    (content) => content.index === document.artifact.currentIndex,
  );

  const currentMarkdown =
    currentContent?.type === "text" ? currentContent.fullMarkdown : "";

  const replaceSelectedText = (
    markdown: string,
    selectedText: string,
    replacement: string,
  ) => {
    if (!selectedText) return markdown;
    const escaped = selectedText
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\s+/g, "\\s+");
    if (!escaped) return markdown;
    const regex = new RegExp(escaped, "m");
    return regex.test(markdown) ? markdown.replace(regex, replacement) : markdown;
  };

  useEffect(() => {
    if (!currentContent || currentContent.type !== "text") {
      return;
    }
    const versionKey = `${document.id}:${document.artifact.currentIndex}:${currentContent.type}`;
    const shouldForceInitialLoad = lastLoadedVersionKeyRef.current !== versionKey;
    const shouldApplyRemoteRevision =
      document.lastUpdatedBy !== "user" &&
      document.syncRevision > lastAppliedRevisionRef.current &&
      document.syncRevision > lastLocalRevisionRef.current;
    if (!shouldForceInitialLoad && !shouldApplyRemoteRevision) return;

    isApplyingRemoteRef.current = true;
    (async () => {
      try {
        const blocks =
          Array.isArray(document.blocks) && document.blocks.length > 0
            ? document.blocks
            : await editor.tryParseMarkdownToBlocks(currentMarkdown || "");
        editor.replaceBlocks(editor.document, blocks);
        lastAppliedRevisionRef.current = document.syncRevision;
        lastLoadedVersionKeyRef.current = versionKey;
      } finally {
        isApplyingRemoteRef.current = false;
      }
    })();
  }, [
    currentContent,
    currentMarkdown,
    document.blocks,
    document.lastUpdatedBy,
    document.syncRevision,
    editor,
  ]);

  useEffect(() => {
    return subscribeDocumentPreviewEvent((event) => {
      if (!currentContent || currentContent.type !== "text") {
        return;
      }
      if (event.type === "rewrite_selection_clear") {
        previewBaseMarkdownRef.current = null;
        return;
      }

      const baseMarkdown = previewBaseMarkdownRef.current ?? currentMarkdown;
      previewBaseMarkdownRef.current = baseMarkdown;
      const previewMarkdown = replaceSelectedText(
        baseMarkdown,
        event.selectionText,
        event.replacementMarkdown,
      );

      isApplyingRemoteRef.current = true;
      Promise.resolve(editor.tryParseMarkdownToBlocks(previewMarkdown))
        .then((blocks) => {
          editor.replaceBlocks(editor.document, blocks);
        })
        .finally(() => {
          isApplyingRemoteRef.current = false;
        });
    });
  }, [currentContent, currentMarkdown, editor]);

  const buildSelectionPayload = () => {
    const selectedText = editor.getSelectedText() || "";
    if (!selectedText) {
      return null;
    }

    return {
      selectedText,
      ranges: [],
    };
  };

  const publishSelection = () => {
    window.requestAnimationFrame(() => {
      const nextSelection = buildSelectionPayload();
      setSelection(nextSelection, "user");
      if (!nextSelection) {
        setIsSelectionMenuOpen(false);
      }
    });
  };

  const runAICommand = async (command: AICommand) => {
    const instruction =
      command === "translate"
        ? window.prompt(
            "На какой язык перевести?",
            "Переведите выделенный текст на русский язык.",
          ) || COMMAND_INSTRUCTIONS[command]
        : COMMAND_INSTRUCTIONS[command];

    const liveSelection = buildSelectionPayload();
    const selectedText =
      liveSelection?.selectedText?.trim() || document.selection?.selectedText?.trim();
    if (!selectedText) {
      window.alert("Сначала выделите текст в документе.");
      return;
    }
    if (liveSelection) {
      setSelection(liveSelection, "user");
    }

    const editorSelection = editor.getSelection();
    const [markdownBlock, fullMarkdown] = await Promise.all([
      editorSelection
        ? editor.blocksToMarkdownLossy(editorSelection.blocks)
        : Promise.resolve(""),
      editor.blocksToMarkdownLossy(editor.document),
    ]);

    const messageLines = [
      `Contract editor AI command: ${command}`,
      `Instruction: ${instruction}`,
      `Document id: ${document.id}`,
      `Selected text:\n${selectedText}`,
      "",
      "Use the current shared_state.document and update it via document tools.",
      "You MUST call rewrite_selection now and provide replacement_markdown.",
      "Do not reply conversationally without calling the tool.",
    ];

    agent.addMessage(
      {
        id: crypto.randomUUID(),
        role: "user",
        content: messageLines.join("\n"),
        metadata: {
          source: "contract-editor-ai",
          command,
          documentId: document.id,
          selection: liveSelection ?? document.selection,
          markdownBlock,
          fullMarkdown,
        },
      } as never,
    );
    agent.runAgent();
    setIsSelectionMenuOpen(false);
  };

  if (!currentContent || currentContent.type !== "text") {
    return (
      <div className="flex h-full items-center justify-center border-t border-(--border) text-sm text-(--muted-foreground)">
        Эта версия содержит код. Переключитесь в режим просмотра кода.
      </div>
    );
  }

  return (
    <div className="relative h-full">
      <BlockNoteView
        editor={editor}
        theme="light"
        slashMenu
        formattingToolbar={false}
        className="h-full"
        onChange={async () => {
          if (isApplyingRemoteRef.current) return;
          const nextMarkdown = await editor.blocksToMarkdownLossy(editor.document);
          const selection = buildSelectionPayload();
          const nextRevision = Math.max(
            lastLocalRevisionRef.current,
            document.syncRevision,
          ) + 1;
          lastLocalRevisionRef.current = nextRevision;
          pushEditorUpdate({
            blocks: editor.document as unknown as Record<string, unknown>[],
            markdown: nextMarkdown,
            selection,
            source: "user",
          });
        }}
        onMouseUp={publishSelection}
        onKeyUp={publishSelection}
      >
        <FormattingToolbarController
          formattingToolbar={() => (
            <FormattingToolbar>
              {getFormattingToolbarItems()}
              <div className="relative z-140 ml-1">
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md border border-(--border) bg-[--card] px-2 py-1 text-xs"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setIsSelectionMenuOpen((open) => !open)}
                  disabled={agent.isRunning}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI
                </button>
                {isSelectionMenuOpen && (
                  <div className="absolute right-0 top-full z-150 mt-1 w-60 rounded-md border border-(--border) bg-[--card] p-1 shadow-lg">
                    {(Object.keys(COMMAND_LABELS) as AICommand[]).map((command) => (
                      <button
                        key={command}
                        type="button"
                        className="block w-full rounded-sm px-3 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => void runAICommand(command)}
                        disabled={agent.isRunning}
                      >
                        {COMMAND_LABELS[command]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </FormattingToolbar>
          )}
        />
      </BlockNoteView>
    </div>
  );
}
