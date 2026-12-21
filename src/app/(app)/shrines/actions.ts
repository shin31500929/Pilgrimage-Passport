"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ShrineKind } from "@/lib/database.types";
import { type FormState, submittedValues, textOrNull } from "@/lib/form-state";
import { removeImages } from "@/lib/goshuin";
import { requireUser } from "@/lib/supabase/server";

const KINDS: ShrineKind[] = ["shrine", "temple", "other"];

function parseShrineForm(formData: FormData) {
  const fieldErrors: Record<string, string> = {};

  const name = textOrNull(formData.get("name"));
  if (!name) fieldErrors.name = "名称を入力してください。";
  else if (name.length > 200) fieldErrors.name = "名称は200文字以内で入力してください。";

  const kindRaw = textOrNull(formData.get("kind")) ?? "shrine";
  const kind = (KINDS as string[]).includes(kindRaw) ? (kindRaw as ShrineKind) : "shrine";

  const latRaw = textOrNull(formData.get("latitude"));
  const lngRaw = textOrNull(formData.get("longitude"));
  const latitude = latRaw === null ? null : Number(latRaw);
  const longitude = lngRaw === null ? null : Number(lngRaw);
  if (latitude !== null && (Number.isNaN(latitude) || latitude < -90 || latitude > 90)) {
    fieldErrors.latitude = "緯度は -90〜90 の数値で入力してください。";
  }
  if (longitude !== null && (Number.isNaN(longitude) || longitude < -180 || longitude > 180)) {
    fieldErrors.longitude = "経度は -180〜180 の数値で入力してください。";
  }
  if ((latitude === null) !== (longitude === null)) {
    fieldErrors.latitude ??= "緯度と経度は両方入力するか、両方空にしてください。";
  }

  const website = textOrNull(formData.get("website"));
  if (website && !/^https?:\/\//i.test(website)) {
    fieldErrors.website = "URL は http:// または https:// から入力してください。";
  }

  return {
    fieldErrors,
    values: {
      name: name ?? "",
      kind,
      prefecture: textOrNull(formData.get("prefecture")),
      address: textOrNull(formData.get("address")),
      latitude,
      longitude,
      website,
      location_precision: latitude === null ? null : ("exact" as const),
    },
  };
}

export async function createShrine(_prev: FormState, formData: FormData): Promise<FormState> {
  const { fieldErrors, values } = parseShrineForm(formData);
  if (Object.keys(fieldErrors).length > 0)
    return { fieldErrors, values: submittedValues(formData) };

  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("shrines").insert(values).select("id").single();
  if (error || !data)
    return {
      error: "寺社を保存できませんでした。もう一度お試しください。",
      values: submittedValues(formData),
    };

  revalidatePath("/shrines");
  redirect(`/shrines/${data.id}`);
}

export async function updateShrine(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { fieldErrors, values } = parseShrineForm(formData);
  if (Object.keys(fieldErrors).length > 0)
    return { fieldErrors, values: submittedValues(formData) };

  const { supabase } = await requireUser();
  const { error } = await supabase.from("shrines").update(values).eq("id", id);
  if (error)
    return {
      error: "寺社を更新できませんでした。もう一度お試しください。",
      values: submittedValues(formData),
    };

  revalidatePath("/shrines");
  revalidatePath(`/shrines/${id}`);
  redirect(`/shrines/${id}`);
}

/** 寺社ごとの自分のメモを保存する（空にすると削除） */
export async function saveShrineNote(
  shrineId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const notes = textOrNull(formData.get("notes"));
  if (notes && notes.length > 10000)
    return {
      fieldErrors: { notes: "メモは10000文字以内で入力してください。" },
      values: submittedValues(formData),
    };

  const { supabase, user } = await requireUser();
  const { error } = notes
    ? await supabase
        .from("shrine_notes")
        .upsert(
          { user_id: user.id, shrine_id: shrineId, notes },
          { onConflict: "user_id,shrine_id" },
        )
    : await supabase.from("shrine_notes").delete().eq("shrine_id", shrineId).eq("user_id", user.id);
  if (error)
    return {
      error: "メモを保存できませんでした。もう一度お試しください。",
      values: submittedValues(formData),
    };

  revalidatePath(`/shrines/${shrineId}`);
  revalidatePath("/shrines");
  return { saved: true };
}

export async function deleteShrine(id: string) {
  const { supabase } = await requireUser();
  // 寺社を消すと御朱印の記録も消えるので、先に写真の保存場所を控えておく
  const { data: goshuin } = await supabase
    .from("goshuin")
    .select("image_path, thumbnail_path")
    .eq("shrine_id", id);
  const { error } = await supabase.from("shrines").delete().eq("id", id);
  if (!error)
    await removeImages(
      supabase,
      (goshuin ?? []).flatMap((g) => [g.image_path, g.thumbnail_path]),
    );
  revalidatePath("/shrines");
  revalidatePath("/visits");
  revalidatePath("/goshuin");
  redirect("/shrines");
}
