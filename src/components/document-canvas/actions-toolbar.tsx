"use client";

import { useAgent } from "@copilotkit/react-core/v2";
import { useDocument } from "@/contexts/document-context";

const CONTRACT_ACTIONS = [
  { id: "simplify legal language", label: "Упростить юридический язык" },
  { id: "make stricter", label: "Сделать строже" },
  { id: "make more balanced", label: "Сбалансировать" },
  { id: "find risky clauses", label: "Найти рисковые условия" },
  { id: "rewrite selected clause", label: "Переписать выделенный пункт" },
  { id: "summarize obligations", label: "Сводка обязательств" },
  {
    id: "extract parties/dates/payment terms",
    label: "Извлечь стороны, даты и платежи",
  },
] as const;

export function ContractActionsToolbar() {
  const { agent } = useAgent();
  const { document } = useDocument();

  const sendAction = (action: (typeof CONTRACT_ACTIONS)[number]["id"]) => {
    const selectedText = document.selection?.selectedText?.trim();
    const messageLines = [
      `Contract action: ${action}`,
      `Document id: ${document.id}`,
      selectedText ? `Selected text:\n${selectedText}` : "No selected text.",
      "",
      "Use shared_state.document and document tools to apply the change.",
      "If rewriting is needed, create a new version.",
    ];

    agent.addMessage(
      {
        id: crypto.randomUUID(),
        role: "user",
        content: messageLines.join("\n"),
        metadata: {
          source: "contract-action-toolbar",
          action,
          documentId: document.id,
        },
      } as never,
    );
    agent.runAgent();
  };

  return (
    <div className="flex flex-wrap gap-2 border-t border-(--border) bg-[--card] px-3 py-2">
      {CONTRACT_ACTIONS.map((action) => (
        <button
          key={action.id}
          type="button"
          className="rounded-md border border-(--border) px-2 py-1 text-xs hover:bg-[--accent] disabled:opacity-60"
          onClick={() => sendAction(action.id)}
          disabled={agent.isRunning}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}
