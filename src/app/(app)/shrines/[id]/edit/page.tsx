import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/supabase/server";
import { updateShrine } from "../../actions";
import { ShrineForm } from "../../shrine-form";

export default async function EditShrinePage({ params }: PageProps<"/shrines/[id]/edit">) {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const { data: shrine } = await supabase.from("shrines").select("*").eq("id", id).maybeSingle();
  // 寺社マスタ（全員共通のデータ）は編集できない。自分で登録した寺社だけ
  if (!shrine || shrine.user_id !== user.id) notFound();

  return (
    <>
      <PageHeader title={`${shrine.name} を編集`} />
      <ShrineForm
        action={updateShrine.bind(null, shrine.id)}
        shrine={shrine}
        cancelHref={`/shrines/${shrine.id}`}
        submitLabel="保存する"
      />
    </>
  );
}
