"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, isIsoDate, submittedValues, textOrNull } from "@/lib/form-state";
import { GOSHUIN_BUCKET, removeImages } from "@/lib/goshuin";
import { MAX_IMAGE_BYTES } from "@/lib/image-limits";
import { requireUser } from "@/lib/supabase/server";

const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function parseDetails(formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const receivedOn = textOrNull(formData.get("received_on"));
  if (receivedOn && !isIsoDate(receivedOn))
    fieldErrors.received_on = "日付を正しく入力してください。";
  const notes = textOrNull(formData.get("notes"));
  if (notes && notes.length > 2000) fieldErrors.notes = "メモは2000文字以内で入力してください。";
  return { fieldErrors, receivedOn, visitId: textOrNull(formData.get("visit_id")), notes };
}

function imageFile(value: FormDataEntryValue | null): File | null {
  if (!(value instanceof File) || value.size === 0) return null;
  return value;
}

function positiveInt(value: FormDataEntryValue | null): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 100_000 ? n : null;
}

type Supabase = Awaited<ReturnType<typeof requireUser>>["supabase"];

/** ブラウザで作った保存用の画像とサムネイルを確かめて取り出す */
function parseImages(formData: FormData) {
  const image = imageFile(formData.get("image"));
  const thumbnail = imageFile(formData.get("thumbnail"));
  if (!image || !thumbnail) return { error: "写真を選んでください。" };
  if (!IMAGE_TYPES[image.type] || !IMAGE_TYPES[thumbnail.type])
    return { error: "JPEG・PNG・WebP の画像を選んでください。" };
  if (image.size > MAX_IMAGE_BYTES || thumbnail.size > MAX_IMAGE_BYTES)
    return { error: "写真が大きすぎます。" };
  return { image, thumbnail };
}

/** 画像とサムネイルを `<basePath>.jpg` と `<basePath>_thumb.jpg` に保存する。失敗したら null */
async function uploadImages(supabase: Supabase, basePath: string, image: File, thumbnail: File) {
  const imagePath = `${basePath}.${IMAGE_TYPES[image.type]}`;
  const thumbnailPath = `${basePath}_thumb.${IMAGE_TYPES[thumbnail.type]}`;
  const storage = supabase.storage.from(GOSHUIN_BUCKET);
  const uploaded = await Promise.all([
    storage.upload(imagePath, image, { contentType: image.type }),
    storage.upload(thumbnailPath, thumbnail, { contentType: thumbnail.type }),
  ]);
  if (uploaded.some((r) => r.error)) {
    console.error(
      "御朱印の写真をアップロードできませんでした",
      uploaded.map((r) => r.error),
    );
    await removeImages(supabase, [imagePath, thumbnailPath]);
    return null;
  }
  return { imagePath, thumbnailPath };
}

/** 選んだ参拝記録の日付（受けた日が空欄のときに使う） */
async function visitDate(
  supabase: Supabase,
  shrineId: string,
  visitId: string,
) {
  const { data } = await supabase
    .from("visits")
    .select("visited_on")
    .eq("id", visitId)
    .eq("shrine_id", shrineId)
    .maybeSingle();
  return data?.visited_on ?? null;
}

function revalidateGoshuin(shrineId: string, id?: string) {
  revalidatePath("/goshuin");
  revalidatePath(`/shrines/${shrineId}`);
  if (id) revalidatePath(`/goshuin/${id}`);
}

export async function createGoshuin(
  shrineId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { fieldErrors, receivedOn, visitId, notes } = parseDetails(formData);
  const images = parseImages(formData);
  if (images.error !== undefined) fieldErrors.image = images.error;
  const values = submittedValues(formData);
  if (images.error !== undefined || Object.keys(fieldErrors).length > 0)
    return { fieldErrors, values };

  const { supabase, user } = await requireUser();

  const id = crypto.randomUUID();
  const paths = await uploadImages(supabase, `${user.id}/${id}`, images.image, images.thumbnail);
  if (!paths)
    return { error: "写真をアップロードできませんでした。もう一度お試しください。", values };
  const { imagePath, thumbnailPath } = paths;

  const { error } = await supabase.from("goshuin").insert({
    id,
    shrine_id: shrineId,
    visit_id: visitId,
    received_on: receivedOn ?? (visitId ? await visitDate(supabase, shrineId, visitId) : null),
    notes,
    image_path: imagePath,
    thumbnail_path: thumbnailPath,
    image_width: positiveInt(formData.get("image_width")),
    image_height: positiveInt(formData.get("image_height")),
  });
  if (error) {
    console.error("御朱印を保存できませんでした", error);
    await removeImages(supabase, [imagePath, thumbnailPath]);
    return { error: "御朱印を保存できませんでした。もう一度お試しください。", values };
  }

  revalidateGoshuin(shrineId, id);
  redirect(`/goshuin/${id}`);
}

export async function updateGoshuin(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { fieldErrors, receivedOn, visitId, notes } = parseDetails(formData);
  const values = submittedValues(formData);
  if (Object.keys(fieldErrors).length > 0) return { fieldErrors, values };

  const { supabase } = await requireUser();
  const { data: current } = await supabase
    .from("goshuin")
    .select("shrine_id")
    .eq("id", id)
    .maybeSingle();
  if (!current) return { error: "御朱印が見つかりませんでした。", values };

  const { error } = await supabase
    .from("goshuin")
    .update({
      visit_id: visitId,
      received_on:
        receivedOn ?? (visitId ? await visitDate(supabase, current.shrine_id, visitId) : null),
      notes,
    })
    .eq("id", id);
  if (error) {
    console.error("御朱印を更新できませんでした", error);
    return { error: "御朱印を更新できませんでした。もう一度お試しください。", values };
  }

  revalidateGoshuin(current.shrine_id, id);
  redirect(`/goshuin/${id}`);
}

/** 登録済みの写真を、切り抜いた画像に置き換える。currentPath は画面を開いたときの写真の保存場所 */
export async function replaceGoshuinImage(
  id: string,
  currentPath: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const images = parseImages(formData);
  if (images.error !== undefined) return { error: images.error };

  const { supabase, user } = await requireUser();
  const { data: current } = await supabase
    .from("goshuin")
    .select("shrine_id, image_path, thumbnail_path")
    .eq("id", id)
    .maybeSingle();
  if (!current) return { error: "御朱印が見つかりませんでした。" };
  const changedElsewhere = {
    error: "写真が別の画面で変更されています。ページを開き直してください。",
  };
  if (current.image_path !== currentPath) return changedElsewhere;

  // 途中で失敗しても今の写真が残るよう、別の名前で保存してから切り替える
  const paths = await uploadImages(
    supabase,
    `${user.id}/${id}_${crypto.randomUUID().slice(0, 8)}`,
    images.image,
    images.thumbnail,
  );
  if (!paths) return { error: "画像をアップロードできませんでした。もう一度お試しください。" };

  const { data: updated, error } = await supabase
    .from("goshuin")
    .update({
      image_path: paths.imagePath,
      thumbnail_path: paths.thumbnailPath,
      image_width: positiveInt(formData.get("image_width")),
      image_height: positiveInt(formData.get("image_height")),
    })
    .eq("id", id)
    .eq("image_path", currentPath)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    if (error) console.error("御朱印の写真を置き換えられませんでした", error);
    await removeImages(supabase, [paths.imagePath, paths.thumbnailPath]);
    return error
      ? { error: "写真を置き換えられませんでした。もう一度お試しください。" }
      : changedElsewhere;
  }

  await removeImages(supabase, [current.image_path, current.thumbnail_path]);
  revalidateGoshuin(current.shrine_id, id);
  redirect(`/goshuin/${id}`);
}

export async function deleteGoshuin(id: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("goshuin")
    .delete()
    .eq("id", id)
    .select("shrine_id, image_path, thumbnail_path")
    .maybeSingle();

  if (data) {
    await removeImages(supabase, [data.image_path, data.thumbnail_path]);
    revalidateGoshuin(data.shrine_id);
  }
  redirect("/goshuin");
}
