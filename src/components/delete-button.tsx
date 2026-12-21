"use client";

import { SubmitButton } from "./submit-button";

/** 確認ダイアログを出してから削除する Server Action を実行するボタン */
export function DeleteButton({
  action,
  confirmMessage,
  label = "削除",
}: {
  action: () => Promise<void>;
  confirmMessage: string;
  label?: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(confirmMessage)) e.preventDefault();
      }}
    >
      <SubmitButton variant="danger" pendingText="削除中…">
        {label}
      </SubmitButton>
    </form>
  );
}
