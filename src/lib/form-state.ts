export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  /** エラー時に入力内容を保持するための送信値（React はアクション後にフォームをリセットするため） */
  values?: Record<string, string>;
  /** 同じ画面のまま保存できたとき true */
  saved?: boolean;
};

export const initialFormState: FormState = {};

export function textOrNull(value: FormDataEntryValue | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function isIsoDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** FormData の文字列値をそのまま取り出す（エラー時に入力欄へ戻す用） */
export function submittedValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  formData.forEach((value, key) => {
    if (typeof value === "string" && !key.startsWith("$ACTION")) values[key] = value;
  });
  return values;
}
