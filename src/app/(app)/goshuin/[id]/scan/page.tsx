import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { signedImageUrls } from "@/lib/goshuin";
import { requireUser } from "@/lib/supabase/server";
import { replaceGoshuinImage } from "../../actions";
import { RescanForm } from "./rescan-form";

export const metadata: Metadata = { title: "写真を切り抜く" };

export default async function ScanGoshuinPage({ params }: PageProps<"/goshuin/[id]/scan">) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: goshuin } = await supabase
    .from("goshuin")
    .select("id, image_path, shrine:shrines!inner(name)")
    .eq("id", id)
    .maybeSingle();
  if (!goshuin) notFound();
  const urls = await signedImageUrls(supabase, [goshuin.image_path]);

  return (
    <>
      <PageHeader title={`${goshuin.shrine.name} の御朱印の写真を切り抜く`} />
      <div className="rounded-lg bg-white p-6 shadow-sm">
        <RescanForm
          action={replaceGoshuinImage.bind(null, goshuin.id, goshuin.image_path)}
          imageUrl={urls.get(goshuin.image_path) ?? null}
          cancelHref={`/goshuin/${goshuin.id}`}
        />
      </div>
    </>
  );
}
