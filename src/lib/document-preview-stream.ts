type RewriteSelectionPreviewEvent =
  | {
      type: "rewrite_selection_chunk";
      selectionText: string;
      replacementMarkdown: string;
    }
  | { type: "rewrite_selection_clear" };

type PreviewListener = (event: RewriteSelectionPreviewEvent) => void;

const listeners = new Set<PreviewListener>();

export function publishDocumentPreviewEvent(event: RewriteSelectionPreviewEvent) {
  listeners.forEach((listener) => listener(event));
}

export function subscribeDocumentPreviewEvent(listener: PreviewListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
