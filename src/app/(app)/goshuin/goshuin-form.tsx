"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useState } from "react";
import { Field, FormError, buttonClass, inputClass } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { type FormState, initialFormState } from "@/lib/form-state";
import {
  IMAGE_MAX_EDGE,
  THUMBNAIL_MAX_EDGE,
  UPLOAD_TARGET_BYTES,
} from "@/lib/image-limits";
import { prepareImages } from "@/lib/resize-image";

type Props = {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  visits: { id: string; visited_on: string }[];
  /** true なら写真の選択欄を出す（新規登録） */
  withImage?: boolean;
  defaultVisitId?: string | null;
  defaultReceivedOn?: string | null;
  defaultNotes?: string | null;
  submitLabel: string;
  cancelHref: string;
};

export function GoshuinForm({
  action,
  visits,
  withImage = false,
  defaultVisitId,
  defaultReceivedOn,
  defaultNotes,
  submitLabel,
  cancelHref,
}: Props) {
  const [state, formAction, isPending] = useActionState(action, initialFormState);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const e = state.fieldErrors ?? {};
  const busy = isPending || preparing;

  // ページを離れるときにプレビュー用URLを解放する
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function selectFile(next: File | null) {
    setImageError(null);
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.delete("photo");

    if (withImage) {
      if (!file) {
        setImageError("写真を選んでください。");
        return;
      }
      setImageError(null);
      setPreparing(true);
      try {
        const { image, thumbnail } = await prepareImages(file, {
          maxEdge: IMAGE_MAX_EDGE,
          thumbnailEdge: THUMBNAIL_MAX_EDGE,
          maxBytes: UPLOAD_TARGET_BYTES,
        });
        formData.set("image", image.blob, "image.jpg");
        formData.set("thumbnail", thumbnail.blob, "thumbnail.jpg");
        formData.set("image_width", String(image.width));
        formData.set("image_height", String(image.height));
      } catch (err) {
        setImageError(err instanceof Error ? err.message : "写真を読み込めませんでした。");
        return;
      } finally {
        setPreparing(false);
      }
    }

    startTransition(() => formAction(formData));
  }

  const values = state.values;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <FormError message={state.error} />

      {withImage && (
        <Field
          label="御朱印の写真"
          htmlFor="photo"
          error={imageError ?? e.image}
          hint="長辺2560pxに縮小して保存します。位置情報などの撮影データは保存されません。"
          required
        >
          <input
            id="photo"
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(ev) => selectFile(ev.target.files?.[0] ?? null)}
            className="block w-full text-sm text-stone-700 file:mr-3 file:rounded-md file:border-0 file:bg-stone-100 file:px-4 file:py-2 file:text-sm file:font-medium file:text-stone-800 hover:file:bg-stone-200"
          />
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- ローカルのプレビュー
            <img
              src={preview}
              alt="選んだ写真のプレビュー"
              className="mt-2 max-h-80 rounded-md border border-stone-200 object-contain"
            />
          )}
        </Field>
      )}

      <Field
        label="参拝記録"
        htmlFor="visit_id"
        hint={visits.length === 0 ? "この寺社の参拝記録はまだありません。" : undefined}
      >
        <select
          id="visit_id"
          name="visit_id"
          defaultValue={values?.visit_id ?? defaultVisitId ?? ""}
          className={`${inputClass} sm:max-w-xs`}
        >
          <option value="">紐付けない</option>
          {visits.map((v) => (
            <option key={v.id} value={v.id}>
              {formatDate(v.visited_on)} の参拝
            </option>
          ))}
        </select>
      </Field>

      <Field
        label="いただいた日"
        htmlFor="received_on"
        error={e.received_on}
        hint="空欄なら、選んだ参拝記録の参拝日になります。"
      >
        <input
          id="received_on"
          name="received_on"
          type="date"
          defaultValue={values?.received_on ?? defaultReceivedOn ?? ""}
          className={`${inputClass} sm:max-w-xs`}
        />
      </Field>

      <Field label="メモ" htmlFor="goshuin-notes" error={e.notes}>
        <textarea
          id="goshuin-notes"
          name="notes"
          rows={3}
          defaultValue={values?.notes ?? defaultNotes ?? ""}
          placeholder="書き置き・直書き、初穂料、限定の御朱印など"
          className={inputClass}
        />
      </Field>

      <div className="flex justify-end gap-2">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          キャンセル
        </Link>
        <button type="submit" disabled={busy} className={buttonClass("primary")}>
          {preparing ? "写真を準備中…" : isPending ? "保存中…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
