import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { SHRINE_KIND_LABELS, formatDate } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "寺社一覧" };

export default async function ShrinesPage() {
  const { supabase } = await requireUser();
  const { data: shrines, error } = await supabase
    .from("shrines")
    .select("id, name, kind, prefecture, address, visits(visited_on)")
    .order("name");

  if (error) throw new Error("寺社の一覧を読み込めませんでした。");

  const rows = (shrines ?? []).map((s) => {
    const dates = s.visits.map((v) => v.visited_on).sort();
    return { ...s, visitCount: dates.length, lastVisitedOn: dates.at(-1) ?? null };
  });

  return (
    <>
      <PageHeader
        title="寺社一覧"
        actions={<ButtonLink href="/shrines/new">＋ 寺社を登録</ButtonLink>}
      />

      {rows.length === 0 ? (
        <EmptyState>
          <p className="mb-4">まだ寺社が登録されていません。</p>
          <ButtonLink href="/shrines/new">最初の寺社を登録する</ButtonLink>
        </EmptyState>
      ) : (
        <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg bg-white shadow-sm">
          {rows.map((s) => (
            <li key={s.id}>
              <Link
                href={`/shrines/${s.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-stone-50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">
                      {SHRINE_KIND_LABELS[s.kind]}
                    </span>
                    <span className="truncate font-medium text-stone-900">{s.name}</span>
                  </div>
                  {(s.prefecture || s.address) && (
                    <p className="mt-0.5 truncate text-sm text-stone-500">
                      {[s.prefecture, s.address].filter(Boolean).join(" ")}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right text-sm">
                  {s.visitCount > 0 ? (
                    <>
                      <p className="font-medium text-vermilion">参拝 {s.visitCount} 回</p>
                      <p className="text-stone-500">最終 {formatDate(s.lastVisitedOn!)}</p>
                    </>
                  ) : (
                    <p className="text-stone-400">未参拝</p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
