"use client";

import { EmptyState, buttonClass } from "@/components/ui";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState>
      <p className="mb-4">{error.message || "エラーが発生しました。"}</p>
      <button type="button" onClick={reset} className={buttonClass("secondary")}>
        もう一度読み込む
      </button>
    </EmptyState>
  );
}
