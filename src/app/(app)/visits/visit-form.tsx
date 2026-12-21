"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Field, FormError, buttonClass, inputClass } from "@/components/ui";
import { type FormState, initialFormState } from "@/lib/form-state";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  defaultDate: string;
  defaultNotes?: string | null;
  submitLabel: string;
  cancelHref?: string;
};

export function VisitForm({ action, defaultDate, defaultNotes, submitLabel, cancelHref }: Props) {
  const [state, formAction] = useActionState(action, initialFormState);
  const e = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4">
      <FormError message={state.error} />
      <Field label="参拝日" htmlFor="visited_on" error={e.visited_on} required>
        <input
          id="visited_on"
          name="visited_on"
          type="date"
          required
          defaultValue={state.values?.visited_on ?? defaultDate}
          className={`${inputClass} sm:max-w-xs`}
        />
      </Field>
      <Field label="メモ" htmlFor="visit-notes">
        <textarea
          id="visit-notes"
          name="notes"
          rows={3}
          defaultValue={state.values?.notes ?? defaultNotes ?? ""}
          placeholder="天気、一緒に行った人、印象に残ったことなど"
          className={inputClass}
        />
      </Field>
      <div className="flex justify-end gap-2">
        {cancelHref && (
          <Link href={cancelHref} className={buttonClass("secondary")}>
            キャンセル
          </Link>
        )}
        <SubmitButton>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
