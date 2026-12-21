import Link from "next/link";
import { EmptyState, buttonClass, inputClass } from "@/components/ui";
import type { ShrineKind } from "@/lib/database.types";
import { PREFECTURES, SHRINE_KIND_LABELS, formatDate } from "@/lib/format";
import { searchTerms } from "@/lib/search";
import { requireUser } from "@/lib/supabase/server";

const SEARCH_LIMIT = 50;

type Row = {
  id: string;
  name: string;
  kind: ShrineKind;
  prefecture: string | null;
  address: string | null;
  visitCount: number;
  lastVisitedOn: string | null;
};

function toRows(
  shrines: {
    id: string;
    name: string;
    kind: ShrineKind;
    prefecture: string | null;
    address: string | null;
    visits: { visited_on: string }[];
  }[],
): Row[] {
  return shrines.map((s) => {
    const dates = s.visits.map((v) => v.visited_on).sort();
    return { ...s, visitCount: dates.length, lastVisitedOn: dates.at(-1) ?? null };
  });
}

/** 名前や地名で寺社を探す。q がなければ自分が記録した寺社を表示する */
export async function ShrineSearch({
  q,
  prefecture,
  linkTo,
  action,
}: {
  q: string;
  prefecture: string;
  /** 各寺社のリンク先 */
  linkTo: (id: string) => string;
  /** 検索フォームの送信先（このページ自身） */
  action: string;
}) {
  const { supabase, user } = await requireUser();
  const query = q.trim();
  const terms = searchTerms(query);
  const pref = (PREFECTURES as readonly string[]).includes(prefecture) ? prefecture : "";
  let rows: Row[];
  let heading: string;

  if (terms.length > 0) {
    const { data, error } = await supabase.rpc("search_shrines", {
      terms,
      pref: pref || null,
      max_rows: SEARCH_LIMIT,
    });
    if (error) throw new Error("寺社を検索できませんでした。");
    rows = data.map((s) => ({
      ...s,
      visitCount: s.visit_count,
      lastVisitedOn: s.last_visited_on,
    }));
    heading =
      rows.length >= SEARCH_LIMIT
        ? `「${query}」の検索結果（先頭 ${SEARCH_LIMIT} 件。都道府県で絞り込めます）`
        : `「${query}」の検索結果（${rows.length} 件）`;
  } else {
    // 参拝・御朱印・メモのいずれかを記録した寺社と、自分で登録した寺社
    const [visits, goshuin, notes, own] = await Promise.all([
      supabase.from("visits").select("shrine_id"),
      supabase.from("goshuin").select("shrine_id"),
      supabase.from("shrine_notes").select("shrine_id"),
      supabase.from("shrines").select("id").eq("user_id", user.id),
    ]);
    const ids = new Set([
      ...(visits.data ?? []).map((r) => r.shrine_id),
      ...(goshuin.data ?? []).map((r) => r.shrine_id),
      ...(notes.data ?? []).map((r) => r.shrine_id),
      ...(own.data ?? []).map((r) => r.id),
    ]);
    let data: Parameters<typeof toRows>[0] = [];
    if (ids.size > 0) {
      let builder = supabase
        .from("shrines")
        .select("id, name, kind, prefecture, address, visits(visited_on)")
        .in("id", [...ids])
        .order("name");
      if (pref) builder = builder.eq("prefecture", pref);
      const res = await builder;
      if (res.error) throw new Error("寺社の一覧を読み込めませんでした。");
      data = res.data;
    }
    rows = toRows(data);
    heading = `記録した寺社（${rows.length} 件）`;
  }

  return (
    <div className="space-y-6">
      <form action={action} className="flex flex-wrap gap-2 rounded-lg bg-white p-4 shadow-sm">
        <label htmlFor="shrine-q" className="sr-only">
          寺社名・地名
        </label>
        <input
          id="shrine-q"
          name="q"
          type="search"
          maxLength={100}
          defaultValue={q}
          placeholder="寺社名・ふりがな・地名（例：伏見 稲荷）"
          className={`${inputClass} min-w-48 flex-1`}
        />
        <label htmlFor="shrine-pref" className="sr-only">
          都道府県
        </label>
        <select id="shrine-pref" name="pref" defaultValue={pref} className={`${inputClass} w-auto`}>
          <option value="">全国</option>
          {PREFECTURES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <button type="submit" className={buttonClass("primary")}>
          探す
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-bold text-stone-900">{heading}</h2>
        {rows.length === 0 ? (
          <EmptyState>
            {terms.length > 0 ? (
              <p>見つかりませんでした。名前や地名の一部だけで探すと見つかることがあります。</p>
            ) : (
              <p>
                まだ記録した寺社がありません。
                <Link href="/map" className="text-vermilion underline">
                  地図
                </Link>
                や上の検索から寺社を開いて、参拝・御朱印・メモを記録できます。
              </p>
            )}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg bg-white shadow-sm">
            {rows.map((s) => (
              <li key={s.id}>
                <Link
                  href={linkTo(s.id)}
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
        <p className="text-sm text-stone-500">
          探している寺社がデータにない場合は
          <Link href="/shrines/new" className="text-vermilion underline">
            自分で追加
          </Link>
          できます。
        </p>
      </section>
    </div>
  );
}
