"use client";

import CodeMirror from "@uiw/react-codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import { sql } from "@codemirror/lang-sql";
import { markdown } from "@codemirror/lang-markdown";
import { useDocument } from "@/contexts/document-context";

function getExtensions(language: string) {
  switch (language) {
    case "javascript":
      return [javascript({ jsx: true, typescript: false })];
    case "typescript":
      return [javascript({ jsx: true, typescript: true })];
    case "json":
      return [json()];
    case "python":
      return [python()];
    case "sql":
      return [sql()];
    case "markdown":
      return [markdown()];
    default:
      return [];
  }
}

export function DocumentCodeRenderer() {
  const { document, updateCurrentArtifactContent } = useDocument();
  const current = document.artifact.contents.find(
    (content) => content.index === document.artifact.currentIndex,
  );

  if (!current || current.type !== "code") {
    return null;
  }

  return (
    <div className="h-full overflow-auto border-t border-(--border)">
      <CodeMirror
        value={current.code}
        editable
        height="100%"
        extensions={getExtensions(current.language)}
        onChange={(value) =>
          updateCurrentArtifactContent(
            {
              type: "code",
              title: current.title,
              language: current.language,
              code: value,
            },
            "user",
          )
        }
      />
    </div>
  );
}
