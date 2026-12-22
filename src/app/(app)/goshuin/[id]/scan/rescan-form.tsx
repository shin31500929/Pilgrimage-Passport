"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useState } from "react";
import { FormError, buttonClass } from "@/components/ui";
import { type FormState, initialFormState } from "@/lib/form-state";
import {
  type ScanSettings,
  type ScanSource,
  appendScan,
  initialSettings,
  loadScanSource,
} from "@/lib/scan-image";
import { ScanEditor } from "../../scan-editor";

/** 登録済みの写真を切り抜く、または切り抜きをやり直す */
export function RescanForm({
  action,
  imageUrl,
  cropped,
  cancelHref,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  /** 切り抜く前の写真 */
  imageUrl: string | null;
  /** すでに切り抜いた画像を表示しているか */
  cropped: boolean;
  cancelHref: string;
}) {
  const [state, formAction, isPending] = useActionState(action, initialFormState);
  const [source, setSource] = useState<ScanSource | null>(null);
  const [settings, setSettings] = useState<ScanSettings | null>(null);
  const [error, setError] = useState<string | null>(
    imageUrl ? null : "写真を読み込めませんでした。",
  );
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    if (!imageUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(imageUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const loaded = await loadScanSource(await response.blob());
        if (cancelled) return;
        setSource(loaded);
        setSettings(initialSettings(loaded));
      } catch (err) {
        console.error(err);
        if (!cancelled)
          setError("写真を読み込めませんでした。ページを開き直してもう一度お試しください。");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [imageUrl]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!source || !settings) return;
    const formData = new FormData();
    setError(null);
    setPreparing(true);
    try {
      await appendScan(formData, source, settings, { originalSaved: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "画像を変換できませんでした。");
      return;
    } finally {
      setPreparing(false);
    }
    startTransition(() => formAction(formData));
  }

  // まだ切り抜いていない写真を「写真のまま」にしても何も変わらない
  const unchanged = settings?.mode === "none" && settings.turns === 0 && !cropped;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <FormError message={error ?? state.error ?? state.fieldErrors?.image} />
      {source && settings ? (
        <ScanEditor source={source} settings={settings} onChange={setSettings} />
      ) : (
        !error && <p className="py-16 text-center text-sm text-stone-500">写真を読み込み中…</p>
      )}
      <p className="text-xs text-stone-500">
        元の写真は残ります。「写真のまま」を選び、向きを変えずに保存すると、いつでも元に戻せます。
      </p>
      <div className="flex justify-end gap-2">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          キャンセル
        </Link>
        <button
          type="submit"
          disabled={!source || unchanged || preparing || isPending}
          className={buttonClass("primary")}
        >
          {preparing ? "画像を作成中…" : isPending ? "保存中…" : "保存する"}
        </button>
      </div>
    </form>
  );
}
