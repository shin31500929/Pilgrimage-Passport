import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";
import { deleteVisit, updateVisit } from "../../actions";
import { VisitForm } from "../../visit-form";

export const metadata: Metadata = { title: "参拝記録を編集" };

export default async function EditVisitPage({ params }: PageProps<"/visits/[id]/edit">) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: visit } = await supabase
    .from("visits")
    .select("id, visited_on, notes, shrine:shrines!inner(id, name)")
    .eq("id", id)
    .maybeSingle();
  if (!visit) notFound();

  return (
    <>
      <PageHeader
        title={`${visit.shrine.name} の参拝記録`}
        actions={
          <DeleteButton
            action={deleteVisit.bind(null, visit.id)}
            confirmMessage={`${formatDate(visit.visited_on)} の参拝記録を削除します。よろしいですか？`}
          />
        }
      />
      <div className="rounded-lg bg-white p-6 shadow-sm">
        <VisitForm
          action={updateVisit.bind(null, visit.id)}
          defaultDate={visit.visited_on}
          defaultNotes={visit.notes}
          submitLabel="保存する"
          cancelHref={`/shrines/${visit.shrine.id}`}
        />
      </div>
    </>
  );
}
