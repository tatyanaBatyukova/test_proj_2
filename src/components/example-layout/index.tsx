"use client";

import type { ReactNode } from "react";

interface ExampleLayoutProps {
  chatContent: ReactNode;
  documentContent: ReactNode;
}

export function ExampleLayout({ chatContent, documentContent }: ExampleLayoutProps) {
  return (
    <div className="h-screen flex flex-row overflow-hidden">
      <div className="max-h-full flex flex-col w-1/2 min-w-0 border-r border-(--border) dark:bg-stone-950 max-lg:w-full max-lg:border-r-0">
        <div className="shrink-0 pt-6 pl-6 pb-2 max-lg:pl-4 max-lg:pt-4 flex gap-1.5 items-center align-center">
          <span className="font-extrabold text-2xl pb-1.5">Assistant</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{chatContent}</div>
      </div>

      <div className="h-full overflow-hidden w-1/2 min-w-0 max-lg:hidden">
        <div className="h-full">{documentContent}</div>
      </div>
    </div>
  );
}
