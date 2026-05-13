"use client";

import { ChevronLeft, ChevronRight, GitCompare, RotateCcw } from "lucide-react";
import { UploadContract } from "./upload-contract";

interface DocumentCanvasHeaderProps {
  title: string;
  currentIndex: number;
  totalVersions: number;
  canGoPrevious: boolean;
  canGoNext: boolean;
  compareMode: boolean;
  compareBeforeIndex: number;
  compareAfterIndex: number;
  onPrevious: () => void;
  onNext: () => void;
  onRollback: () => void;
  onToggleCompare: () => void;
  onChangeCompareBefore: (index: number) => void;
  onChangeCompareAfter: (index: number) => void;
}

export function DocumentCanvasHeader(props: DocumentCanvasHeaderProps) {
  const compareDisabled = !props.compareMode && props.totalVersions < 2;

  return (
    <div className="border-b border-(--border) bg-[--card] px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold">{props.title}</h2>
          <p className="text-xs text-(--muted-foreground)">
            Версия {props.currentIndex} из {props.totalVersions}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <UploadContract />
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-(--border) px-2 py-1 text-sm hover:bg-[--accent]"
            onClick={props.onToggleCompare}
            disabled={compareDisabled}
            title={compareDisabled ? "Нужно минимум 2 версии для сравнения" : undefined}
          >
            <GitCompare className="h-4 w-4" />
            {props.compareMode ? "Закрыть сравнение" : "Сравнить версии"}
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-(--border) px-2 py-1 text-sm hover:bg-[--accent]"
            onClick={props.onRollback}
          >
            <RotateCcw className="h-4 w-4" />
            Откатить к этой версии
          </button>
          <button
            type="button"
            className="rounded-md border border-(--border) p-1 hover:bg-[--accent] disabled:opacity-50"
            disabled={!props.canGoPrevious}
            onClick={props.onPrevious}
            title="Предыдущая версия"
            aria-label="Предыдущая версия"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="rounded-md border border-(--border) p-1 hover:bg-[--accent] disabled:opacity-50"
            disabled={!props.canGoNext}
            onClick={props.onNext}
            title="Следующая версия"
            aria-label="Следующая версия"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      {props.compareMode ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-(--muted-foreground)">
            Сравниваем: Версия {props.compareBeforeIndex} → Версия {props.compareAfterIndex}
          </span>
          <span className="text-(--muted-foreground)">До</span>
          <select
            className="rounded-md border border-(--border) bg-[--background] px-2 py-1"
            value={props.compareBeforeIndex}
            onChange={(event) => props.onChangeCompareBefore(Number(event.target.value))}
          >
            {Array.from({ length: props.totalVersions }, (_, idx) => idx + 1).map((index) => (
              <option key={`before-${index}`} value={index}>
                Версия {index}
              </option>
            ))}
          </select>
          <span className="text-(--muted-foreground)">После</span>
          <select
            className="rounded-md border border-(--border) bg-[--background] px-2 py-1"
            value={props.compareAfterIndex}
            onChange={(event) => props.onChangeCompareAfter(Number(event.target.value))}
          >
            {Array.from({ length: props.totalVersions }, (_, idx) => idx + 1).map((index) => (
              <option key={`after-${index}`} value={index}>
                Версия {index}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </div>
  );
}
