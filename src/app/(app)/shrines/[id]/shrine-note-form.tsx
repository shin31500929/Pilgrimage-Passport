"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { FormError, inputClass } from "@/components/ui";
import { type FormState, initialFormState } from "@/lib/form-state";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  defaultNotes: string | null;
};

/** 寺社ごとの自分のメモ */
export function ShrineNoteForm({ action, defaultNotes }: Props) {
  const [state, formAction] = useActionState(action, initialFormState);

  return (
    <form action={formAction} className="space-y-3">
      <FormError message={state.error ?? state.fieldErrors?.notes} />
      <label htmlFor="shrine-notes" className="sr-only">
        メモ
      </label>
      <textarea
        id="shrine-notes"
        name="notes"
        rows={4}
        defaultValue={state.values?.notes ?? defaultNotes ?? ""}
        placeholder="ご祭神・ご本尊、御朱印の受付時間、次に行きたい理由など（自分だけが見られます）"
        className={inputClass}
      />
      <div className="flex items-center justify-end gap-3">
        {state.saved && (
          <p role="status" className="text-sm text-stone-500">
            保存しました
          </p>
        )}
        <SubmitButton variant="secondary">メモを保存</SubmitButton>
      </div>
    </form>
  );
}
