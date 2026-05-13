"use client";

import { useRef } from "react";
import { Upload } from "lucide-react";
import { useDocument } from "@/contexts/document-context";

const CODE_EXTENSIONS = new Set(["json", "ts", "tsx", "js", "jsx", "py", "sql"]);

function inferFileType(extension: string): "text" | "code" {
  if (CODE_EXTENSIONS.has(extension)) {
    return "code";
  }
  return "text";
}

function inferCodeLanguage(extension: string): string {
  switch (extension) {
    case "json":
      return "json";
    case "ts":
    case "tsx":
      return "typescript";
    case "js":
    case "jsx":
      return "javascript";
    case "py":
      return "python";
    case "sql":
      return "sql";
    default:
      return "plaintext";
  }
}

export function UploadContract() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { importDocument } = useDocument();

  return (
    <>
      <button
        type="button"
        className="inline-flex items-center gap-2 rounded-md border border-(--border) bg-[--card] px-3 py-1.5 text-sm hover:bg-[--accent]"
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="h-4 w-4" />
        Загрузить документ
      </button>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept=".md,.txt,.json,.ts,.tsx,.js,.jsx,.py,.sql"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
          if (!["md", "txt", ...Array.from(CODE_EXTENSIONS)].includes(extension)) {
            window.alert(
              "Поддерживаемые форматы: .md, .txt, .json, .ts, .tsx, .js, .jsx, .py, .sql",
            );
            return;
          }
          const content = await file.text();
          const title = file.name.replace(/\.[^.]+$/, "");
          const type = inferFileType(extension);
          importDocument({
            title,
            type,
            content,
            language: type === "code" ? inferCodeLanguage(extension) : undefined,
            source: "user",
          });
          event.target.value = "";
        }}
      />
    </>
  );
}
