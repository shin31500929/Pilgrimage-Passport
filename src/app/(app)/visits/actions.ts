"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { type FormState, submittedValues, isIsoDate, textOrNull } from "@/lib/form-state";
import { requireUser } from "@/lib/supabase/server";

function parseVisitForm(formData: FormData) {
  const fieldErrors: Record<string, string> = {};
  const visitedOn = textOrNull(formData.get("visited_on"));
  if (!isIsoDate(visitedOn)) fieldErrors.visited_on = "参拝日を正しく入力してください。";
  return {
    fieldErrors,
    visitedOn: visitedOn ?? "",
    notes: textOrNull(formData.get("notes")),
  };
}

export async function createVisit(
  shrineId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { fieldErrors, visitedOn, notes } = parseVisitForm(formData);
  if (Object.keys(fieldErrors).length > 0)
    return { fieldErrors, values: submittedValues(formData) };

  const { supabase } = await requireUser();
  const { error } = await supabase
    .from("visits")
    .insert({ shrine_id: shrineId, visited_on: visitedOn, notes });
  if (error)
    return {
      error: "参拝記録を保存できませんでした。もう一度お試しください。",
      values: submittedValues(formData),
    };

  revalidatePath(`/shrines/${shrineId}`);
  revalidatePath("/shrines");
  revalidatePath("/visits");
  return {};
}

export async function updateVisit(
  id: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const { fieldErrors, visitedOn, notes } = parseVisitForm(formData);
  if (Object.keys(fieldErrors).length > 0)
    return { fieldErrors, values: submittedValues(formData) };

  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("visits")
    .update({ visited_on: visitedOn, notes })
    .eq("id", id)
    .select("shrine_id")
    .single();
  if (error || !data)
    return {
      error: "参拝記録を更新できませんでした。もう一度お試しください。",
      values: submittedValues(formData),
    };

  revalidatePath(`/shrines/${data.shrine_id}`);
  revalidatePath("/shrines");
  revalidatePath("/visits");
  redirect(`/shrines/${data.shrine_id}`);
}

export async function deleteVisit(id: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("visits")
    .delete()
    .eq("id", id)
    .select("shrine_id")
    .maybeSingle();

  revalidatePath("/shrines");
  revalidatePath("/visits");
  if (data) {
    revalidatePath(`/shrines/${data.shrine_id}`);
    redirect(`/shrines/${data.shrine_id}`);
  }
  redirect("/visits");
}
