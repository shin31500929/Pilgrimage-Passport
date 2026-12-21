import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { ButtonLink, EmptyState } from "@/components/ui";
import { SHRINE_KIND_LABELS, formatDate, todayInJapan } from "@/lib/format";
import { signedImageUrls } from "@/lib/goshuin";
import { requireUser } from "@/lib/supabase/server";
import { GoshuinGrid } from "../../goshuin/goshuin-grid";
import { createVisit } from "../../visits/actions";
import { VisitForm } from "../../visits/visit-form";
import { deleteShrine } from "../actions";

async function getShrine(id: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("shrines")
    .select("*, visits(id, visited_on, notes), goshuin(id, received_on, thumbnail_path)")
    .eq("id", id)
    .order("visited_on", { referencedTable: "visits", ascending: false })
    .order("received_on", { referencedTable: "goshuin", ascending: false, nullsFirst: false })
    .maybeSingle();
  if (!data) return null;
  const urls = await signedImageUrls(
    supabase,
    data.goshuin.map((g) => g.thumbnail_path),
  );
  return {
    ...data,
    goshuinCards: data.goshuin.map((g) => ({
      id: g.id,
      received_on: g.received_on,
      thumbnailUrl: urls.get(g.thumbnail_path),
    })),
  };
}

export async function generateMetadata({ params }: PageProps<"/shrines/[id]">): Promise<Metadata> {
  const shrine = await getShrine((await params).id);
  return { title: shrine?.name ?? "寺社" };
}

export default async function ShrinePage({ params }: PageProps<"/shrines/[id]">) {
  const { id } = await params;
  const shrine = await getShrine(id);
  if (!shrine) notFound();

  const location = [shrine.prefecture, shrine.address].filter(Boolean).join(" ");

  return (
    <div className="space-y-8">
      <div>
        <Link href="/shrines" className="text-sm text-stone-500 hover:text-vermilion">
          ← 寺社一覧
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">
              {SHRINE_KIND_LABELS[shrine.kind]}
            </span>
            <h1 className="mt-1 text-2xl font-bold text-stone-900">{shrine.name}</h1>
          </div>
          <div className="flex gap-2">
            <ButtonLink href={`/shrines/${shrine.id}/edit`} variant="secondary">
              編集
            </ButtonLink>
            <DeleteButton
              action={deleteShrine.bind(null, shrine.id)}
              confirmMessage={`「${shrine.name}」と参拝記録 ${shrine.visits.length} 件、御朱印 ${shrine.goshuin.length} 枚を削除します。よろしいですか？`}
            />
          </div>
        </div>
      </div>

      <dl className="grid gap-x-6 gap-y-3 rounded-lg bg-white p-6 text-sm shadow-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-stone-500">所在地</dt>
        <dd>{location || <span className="text-stone-400">未登録</span>}</dd>
        <dt className="text-stone-500">緯度・経度</dt>
        <dd>
          {shrine.latitude !== null && shrine.longitude !== null ? (
            `${shrine.latitude}, ${shrine.longitude}`
          ) : (
            <span className="text-stone-400">未登録</span>
          )}
        </dd>
        {shrine.website && (
          <>
            <dt className="text-stone-500">Webサイト</dt>
            <dd>
              <a
                href={shrine.website}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-vermilion underline"
              >
                {shrine.website}
              </a>
            </dd>
          </>
        )}
        {shrine.notes && (
          <>
            <dt className="text-stone-500">メモ</dt>
            <dd className="whitespace-pre-wrap">{shrine.notes}</dd>
          </>
        )}
      </dl>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-stone-900">
            御朱印{" "}
            <span className="text-base font-normal text-stone-500">
              （{shrine.goshuin.length} 枚）
            </span>
          </h2>
          <ButtonLink href={`/shrines/${shrine.id}/goshuin/new`} variant="secondary">
            ＋ 御朱印を追加
          </ButtonLink>
        </div>
        {shrine.goshuinCards.length === 0 ? (
          <EmptyState>まだ御朱印が保存されていません。</EmptyState>
        ) : (
          <GoshuinGrid items={shrine.goshuinCards} />
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-bold text-stone-900">
          参拝履歴{" "}
          <span className="text-base font-normal text-stone-500">
            （{shrine.visits.length} 回）
          </span>
        </h2>

        <div className="rounded-lg bg-white p-6 shadow-sm">
          <h3 className="mb-3 font-medium text-stone-800">参拝を記録する</h3>
          <VisitForm
            action={createVisit.bind(null, shrine.id)}
            defaultDate={todayInJapan()}
            submitLabel="記録する"
          />
        </div>

        {shrine.visits.length === 0 ? (
          <EmptyState>まだ参拝記録がありません。</EmptyState>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg bg-white shadow-sm">
            {shrine.visits.map((v) => (
              <li key={v.id} className="flex items-start justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900">{formatDate(v.visited_on)}</p>
                  {v.notes && (
                    <p className="mt-0.5 whitespace-pre-wrap text-sm text-stone-600">{v.notes}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-sm sm:flex-row sm:gap-4">
                  <Link
                    href={`/shrines/${shrine.id}/goshuin/new?visit=${v.id}`}
                    className="text-stone-500 hover:text-vermilion"
                  >
                    御朱印を追加
                  </Link>
                  <Link
                    href={`/visits/${v.id}/edit`}
                    className="text-stone-500 hover:text-vermilion"
                  >
                    日付・メモを変更
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
