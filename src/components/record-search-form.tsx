import Link from "next/link";
import { buttonClass, inputClass } from "@/components/ui";

/** 参拝記録・御朱印の一覧をしぼり込む検索フォーム */
export function RecordSearchForm({ action, q }: { action: string; q: string }) {
  return (
    <form
      action={action}
      role="search"
      className="mb-6 flex flex-wrap items-center gap-2 rounded-lg bg-white p-4 shadow-sm"
    >
      <label htmlFor="record-q" className="sr-only">
        寺社名・地名・メモ・日付
      </label>
      <input
        // 「クリア」で戻ったときに入力欄も空にする
        key={q}
        id="record-q"
        name="q"
        type="search"
        defaultValue={q}
        maxLength={100}
        placeholder="寺社名・地名・メモ・日付（例：京都 2026年）"
        className={`${inputClass} min-w-48 flex-1`}
      />
      <button type="submit" className={buttonClass("primary")}>
        探す
      </button>
      {q && (
        <Link href={action} className={buttonClass("secondary")}>
          クリア
        </Link>
      )}
    </form>
  );
}
