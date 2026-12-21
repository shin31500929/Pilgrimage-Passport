import type { Metadata } from "next";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { signedImageUrls } from "@/lib/goshuin";
import { requireUser } from "@/lib/supabase/server";
import { GoshuinGrid } from "./goshuin-grid";

export const metadata: Metadata = { title: "御朱印" };

export default async function GoshuinListPage() {
  const { supabase } = await requireUser();
  const { data: goshuin, error } = await supabase
    .from("goshuin")
    .select("id, received_on, thumbnail_path, shrine:shrines!inner(id, name)")
    .order("received_on", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error("御朱印を読み込めませんでした。");

  const items = goshuin ?? [];
  const urls = await signedImageUrls(
    supabase,
    items.map((g) => g.thumbnail_path),
  );

  return (
    <>
      <PageHeader
        title="御朱印"
        actions={<ButtonLink href="/goshuin/new">＋ 御朱印を追加</ButtonLink>}
      />
      {items.length === 0 ? (
        <EmptyState>
          <p className="mb-4">まだ御朱印が保存されていません。</p>
          <ButtonLink href="/goshuin/new">最初の御朱印を追加する</ButtonLink>
        </EmptyState>
      ) : (
        <>
          <p className="mb-4 text-sm text-stone-500">{items.length} 枚</p>
          <GoshuinGrid
            items={items.map((g) => ({
              id: g.id,
              received_on: g.received_on,
              shrineName: g.shrine.name,
              thumbnailUrl: urls.get(g.thumbnail_path),
            }))}
          />
        </>
      )}
    </>
  );
}
