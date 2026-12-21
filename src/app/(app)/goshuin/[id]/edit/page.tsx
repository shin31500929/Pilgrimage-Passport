import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/supabase/server";
import { updateGoshuin } from "../../actions";
import { GoshuinForm } from "../../goshuin-form";

export const metadata: Metadata = { title: "御朱印を編集" };

export default async function EditGoshuinPage({ params }: PageProps<"/goshuin/[id]/edit">) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: goshuin } = await supabase
    .from("goshuin")
    .select("id, visit_id, received_on, notes, shrine:shrines!inner(id, name, visits(id, visited_on))")
    .eq("id", id)
    .order("visited_on", { referencedTable: "shrines.visits", ascending: false })
    .maybeSingle();
  if (!goshuin) notFound();

  return (
    <>
      <PageHeader title={`${goshuin.shrine.name} の御朱印を編集`} />
      <div className="rounded-lg bg-white p-6 shadow-sm">
        <GoshuinForm
          action={updateGoshuin.bind(null, goshuin.id)}
          visits={goshuin.shrine.visits}
          defaultVisitId={goshuin.visit_id}
          defaultReceivedOn={goshuin.received_on}
          defaultNotes={goshuin.notes}
          submitLabel="保存する"
          cancelHref={`/goshuin/${goshuin.id}`}
        />
      </div>
    </>
  );
}
