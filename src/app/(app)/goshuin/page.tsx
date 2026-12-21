import type { Metadata } from "next";
import { RecordSearchForm } from "@/components/record-search-form";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { SHRINE_KIND_LABELS, formatDate } from "@/lib/format";
import { signedImageUrls } from "@/lib/goshuin";
import { matchesTerms, searchTerms } from "@/lib/search";
import { requireUser } from "@/lib/supabase/server";
import { GoshuinGrid } from "./goshuin-grid";

export const metadata: Metadata = { title: "御朱印" };

export default async function GoshuinListPage({ searchParams }: PageProps<"/goshuin">) {
  const { q: qParam } = await searchParams;
  const q = typeof qParam === "string" ? qParam.trim() : "";
  const terms = searchTerms(q);
  const { supabase } = await requireUser();
  const { data: goshuin, error } = await supabase
    .from("goshuin")
    .select(
      "id, received_on, notes, thumbnail_path, shrine:shrines!inner(id, name, name_kana, kind, prefecture, address)",
    )
    .order("received_on", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error("御朱印を読み込めませんでした。");

  const items = goshuin.filter((g) =>
    matchesTerms(terms, [
      g.shrine.name,
      g.shrine.name_kana,
      `${g.shrine.prefecture ?? ""}${g.shrine.address ?? ""}`,
      SHRINE_KIND_LABELS[g.shrine.kind],
      g.notes,
      g.received_on,
      g.received_on && formatDate(g.received_on),
    ]),
  );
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
      {goshuin.length > 0 && <RecordSearchForm action="/goshuin" q={q} />}
      {goshuin.length > 0 && items.length === 0 ? (
        <EmptyState>「{q}」に合う御朱印は見つかりませんでした。</EmptyState>
      ) : items.length === 0 ? (
        <EmptyState>
          <p className="mb-4">まだ御朱印が保存されていません。</p>
          <ButtonLink href="/goshuin/new">最初の御朱印を追加する</ButtonLink>
        </EmptyState>
      ) : (
        <>
          <p className="mb-4 text-sm text-stone-500">
            {terms.length > 0 ? `「${q}」の検索結果（${items.length} 枚）` : `${items.length} 枚`}
          </p>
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
