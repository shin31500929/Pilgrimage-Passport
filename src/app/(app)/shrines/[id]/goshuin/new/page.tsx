import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/supabase/server";
import { createGoshuin } from "../../../../goshuin/actions";
import { GoshuinForm } from "../../../../goshuin/goshuin-form";

export const metadata: Metadata = { title: "御朱印を追加" };

export default async function NewGoshuinPage({
  params,
  searchParams,
}: PageProps<"/shrines/[id]/goshuin/new">) {
  const { id } = await params;
  const { visit } = await searchParams;
  const { supabase } = await requireUser();
  const { data: shrine } = await supabase
    .from("shrines")
    .select("id, name, visits(id, visited_on)")
    .eq("id", id)
    .order("visited_on", { referencedTable: "visits", ascending: false })
    .maybeSingle();
  if (!shrine) notFound();

  const requestedVisit = typeof visit === "string" ? visit : null;
  // 指定がなければ最新の参拝記録を選んでおく
  const defaultVisitId =
    shrine.visits.find((v) => v.id === requestedVisit)?.id ?? shrine.visits[0]?.id ?? null;

  return (
    <>
      <PageHeader title={`${shrine.name} の御朱印を追加`} />
      <div className="rounded-lg bg-white p-6 shadow-sm">
        <GoshuinForm
          action={createGoshuin.bind(null, shrine.id)}
          visits={shrine.visits}
          withImage
          defaultVisitId={defaultVisitId}
          submitLabel="保存する"
          cancelHref={`/shrines/${shrine.id}`}
        />
      </div>
    </>
  );
}
