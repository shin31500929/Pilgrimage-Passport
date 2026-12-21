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

/** 選んだ参拝記録の日付（受けた日が空欄のときに使う） */
async function visitDate(
  supabase: Awaited<ReturnType<typeof requireUser>>["supabase"],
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
  const image = imageFile(formData.get("image"));
  const thumbnail = imageFile(formData.get("thumbnail"));
  if (!image || !thumbnail) fieldErrors.image = "写真を選んでください。";
  else if (!IMAGE_TYPES[image.type] || !IMAGE_TYPES[thumbnail.type])
    fieldErrors.image = "JPEG・PNG・WebP の画像を選んでください。";
  else if (image.size > MAX_IMAGE_BYTES || thumbnail.size > MAX_IMAGE_BYTES)
    fieldErrors.image = "写真が大きすぎます。";
  const values = submittedValues(formData);
  if (Object.keys(fieldErrors).length > 0 || !image || !thumbnail)
    return { fieldErrors, values };

  const { supabase, user } = await requireUser();

  const id = crypto.randomUUID();
  const imagePath = `${user.id}/${id}.${IMAGE_TYPES[image.type]}`;
  const thumbnailPath = `${user.id}/${id}_thumb.${IMAGE_TYPES[thumbnail.type]}`;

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
    return { error: "写真をアップロードできませんでした。もう一度お試しください。", values };
  }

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
