const MAX_TERMS = 10;

/**
 * 表記ゆれをそろえる: 全角・半角、大文字・小文字、カタカナ・ひらがな、「ヶ」と「ケ」。
 * データベースの normalize_search_text と同じ変換にすること
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replaceAll("ゕ", "か")
    .replaceAll("ゖ", "け");
}

/** 検索の入力を空白区切りの語に分ける */
export function searchTerms(q: string): string[] {
  return normalizeSearchText(q).split(/\s+/).filter(Boolean).slice(0, MAX_TERMS);
}

/** すべての語が fields のどこかに含まれるか */
export function matchesTerms(terms: string[], fields: (string | null | undefined)[]): boolean {
  const text = normalizeSearchText(fields.filter(Boolean).join("\n"));
  return terms.every((t) => text.includes(t));
}
