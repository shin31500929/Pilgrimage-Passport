import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { signedImageUrls } from "@/lib/goshuin";
import { requireUser } from "@/lib/supabase/server";
import { updateGoshuinImage } from "../../actions";
import { RescanForm } from "./rescan-form";

export const metadata: Metadata = { title: "切り抜き・向きを直す" };

export default async function ScanGoshuinPage({ params }: PageProps<"/goshuin/[id]/scan">) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: goshuin } = await supabase
    .from("goshuin")
    .select("id, image_path, original_path, shrine:shrines!inner(name)")
    .eq("id", id)
    .maybeSingle();
  if (!goshuin) notFound();
  // 何度やり直しても画質が落ちないよう、いつも元の写真から切り抜く
  const photoPath = goshuin.original_path ?? goshuin.image_path;
  const urls = await signedImageUrls(supabase, [photoPath]);

  return (
    <>
      <PageHeader title={`${goshuin.shrine.name} の御朱印の切り抜き・向きを直す`} />
      <div className="rounded-lg bg-white p-6 shadow-sm">
        <RescanForm
          action={updateGoshuinImage.bind(null, goshuin.id, goshuin.image_path)}
          imageUrl={urls.get(photoPath) ?? null}
          cropped={goshuin.original_path !== null}
          cancelHref={`/goshuin/${goshuin.id}`}
        />
      </div>
    </>
  );
}
