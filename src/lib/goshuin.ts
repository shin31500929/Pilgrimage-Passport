import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** 御朱印の写真を保存する非公開バケット */
export const GOSHUIN_BUCKET = "goshuin";

/** 一時URLの有効期間（秒） */
const SIGNED_URL_TTL = 60 * 60;

/** 保存場所の一覧から一時URLを発行する。発行できなかったものは含まれない。 */
export async function signedImageUrls(
  supabase: Supabase,
  paths: string[],
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data } = await supabase.storage
    .from(GOSHUIN_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

/** 1件の御朱印が使っているファイルの保存場所 */
export function goshuinPaths(goshuin: {
  image_path: string;
  thumbnail_path: string;
  original_path: string | null;
}): string[] {
  return [goshuin.image_path, goshuin.thumbnail_path, goshuin.original_path].filter(
    (path) => path !== null,
  );
}

/** 写真ファイルを削除する（失敗してもデータの削除は続ける） */
export async function removeImages(supabase: Supabase, paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(GOSHUIN_BUCKET).remove(paths);
  if (error) console.error("御朱印の写真を削除できませんでした", error);
}
