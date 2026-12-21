import type { Metadata } from "next";
import Link from "next/link";
import { RecordSearchForm } from "@/components/record-search-form";
import { EmptyState, PageHeader } from "@/components/ui";
import { SHRINE_KIND_LABELS, formatDate } from "@/lib/format";
import { matchesTerms, searchTerms } from "@/lib/search";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "参拝記録" };

export default async function VisitsPage({ searchParams }: PageProps<"/visits">) {
  const { q: qParam } = await searchParams;
  const q = typeof qParam === "string" ? qParam.trim() : "";
  const terms = searchTerms(q);
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("visits")
    .select("id, visited_on, notes, shrine:shrines!inner(id, name, name_kana, kind, prefecture, address)")
    .order("visited_on", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error("参拝記録を読み込めませんでした。");

  const visits = data.filter((v) =>
    matchesTerms(terms, [
      v.shrine.name,
      v.shrine.name_kana,
      `${v.shrine.prefecture ?? ""}${v.shrine.address ?? ""}`,
      SHRINE_KIND_LABELS[v.shrine.kind],
      v.notes,
      v.visited_on,
      formatDate(v.visited_on),
    ]),
  );

  // 年ごとにまとめる
  const byYear = new Map<string, typeof visits>();
  for (const v of visits) {
    const year = v.visited_on.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), v]);
  }

  return (
    <>
      <PageHeader title="参拝記録" />
      {data.length > 0 && <RecordSearchForm action="/visits" q={q} />}
      {terms.length > 0 && visits.length > 0 && (
        <p className="mb-4 text-sm text-stone-500">
          「{q}」の検索結果（{visits.length} 件）
        </p>
      )}
      {data.length > 0 && visits.length === 0 ? (
        <EmptyState>「{q}」に合う参拝記録は見つかりませんでした。</EmptyState>
      ) : byYear.size === 0 ? (
        <EmptyState>
          <p>まだ参拝記録がありません。</p>
          <p className="mt-1 text-sm">
            <Link href="/shrines" className="text-vermilion underline">
              寺社のページ
            </Link>
            から参拝を記録できます。
          </p>
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {[...byYear.entries()].map(([year, items]) => (
            <section key={year}>
              <h2 className="mb-2 text-lg font-bold text-stone-800">
                {year}年{" "}
                <span className="text-sm font-normal text-stone-500">{items.length} 件</span>
              </h2>
              <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg bg-white shadow-sm">
                {items.map((v) => (
                  <li key={v.id} className="flex items-start justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm text-stone-500">{formatDate(v.visited_on)}</p>
                      <Link
                        href={`/shrines/${v.shrine.id}`}
                        className="font-medium text-stone-900 hover:text-vermilion"
                      >
                        {v.shrine.name}
                      </Link>
                      <span className="ml-2 text-xs text-stone-500">
                        {SHRINE_KIND_LABELS[v.shrine.kind]}
                        {v.shrine.prefecture && `・${v.shrine.prefecture}`}
                      </span>
                      {v.notes && (
                        <p className="mt-0.5 whitespace-pre-wrap text-sm text-stone-600">
                          {v.notes}
                        </p>
                      )}
                    </div>
                    <Link
                      href={`/visits/${v.id}/edit`}
                      className="shrink-0 text-sm text-stone-500 hover:text-vermilion"
                    >
                      変更
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
