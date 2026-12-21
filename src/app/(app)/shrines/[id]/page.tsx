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
import { deleteShrine, saveShrineNote } from "../actions";
import { ShrineNoteForm } from "./shrine-note-form";

async function getShrine(id: string) {
  const { supabase, user } = await requireUser();
  // 参拝記録・御朱印・メモは RLS により自分の分だけが返る
  const { data } = await supabase
    .from("shrines")
    .select(
      "*, visits(id, visited_on, notes), goshuin(id, received_on, thumbnail_path), shrine_notes(notes)",
    )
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
    isMine: data.user_id === user.id,
    myNotes: data.shrine_notes[0]?.notes ?? null,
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
  const approximate = shrine.location_precision === "town" || shrine.location_precision === "city";
  const wikipediaUrl = wikipediaLink(shrine.wikipedia);

  return (
    <div className="space-y-8">
      <div>
        <Link href="/map" className="text-sm text-stone-500 hover:text-vermilion">
          ← 地図
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">
              {SHRINE_KIND_LABELS[shrine.kind]}
            </span>
            <h1 className="mt-1 text-2xl font-bold text-stone-900">{shrine.name}</h1>
            {shrine.name_kana && <p className="text-sm text-stone-500">{shrine.name_kana}</p>}
          </div>
          {shrine.isMine && (
            <div className="flex gap-2">
              <ButtonLink href={`/shrines/${shrine.id}/edit`} variant="secondary">
                編集
              </ButtonLink>
              <DeleteButton
                action={deleteShrine.bind(null, shrine.id)}
                confirmMessage={`「${shrine.name}」と参拝記録 ${shrine.visits.length} 件、御朱印 ${shrine.goshuin.length} 枚を削除します。よろしいですか？`}
              />
            </div>
          )}
        </div>
      </div>

      <section className="space-y-3">
        <dl className="grid gap-x-6 gap-y-3 rounded-lg bg-white p-6 text-sm shadow-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-stone-500">所在地</dt>
          <dd>{location || <span className="text-stone-400">不明</span>}</dd>
          <dt className="text-stone-500">地図</dt>
          <dd>
            {shrine.latitude !== null && shrine.longitude !== null ? (
              <>
                <Link
                  href={`/map?lat=${shrine.latitude}&lng=${shrine.longitude}`}
                  className="text-vermilion underline"
                >
                  地図で見る
                </Link>
                {approximate && (
                  <span className="ml-2 text-xs text-stone-500">
                    （所在地から割り出したおおよその位置です）
                  </span>
                )}
              </>
            ) : (
              <span className="text-stone-400">位置不明</span>
            )}
          </dd>
          {shrine.denomination && (
            <>
              <dt className="text-stone-500">宗派・系統</dt>
              <dd>{shrine.denomination}</dd>
            </>
          )}
          {shrine.website && (
            <>
              <dt className="text-stone-500">公式サイト</dt>
              <dd>
                <ExternalLink href={shrine.website}>{shrine.website}</ExternalLink>
              </dd>
            </>
          )}
          {wikipediaUrl && (
            <>
              <dt className="text-stone-500">Wikipedia</dt>
              <dd>
                <ExternalLink href={wikipediaUrl}>
                  {shrine.wikipedia!.replace(/^[a-z-]+:/, "")}
                </ExternalLink>
              </dd>
            </>
          )}
          {shrine.corporate_number && (
            <>
              <dt className="text-stone-500">法人番号</dt>
              <dd>
                <ExternalLink
                  href={`https://www.houjin-bangou.nta.go.jp/henkorireki-johoto.html?selHouzinNo=${shrine.corporate_number}`}
                >
                  {shrine.corporate_number}
                </ExternalLink>
              </dd>
            </>
          )}
          <dt className="text-stone-500">Webで調べる</dt>
          <dd>
            <ExternalLink
              href={`https://www.google.com/search?q=${encodeURIComponent(
                [shrine.name, shrine.prefecture, shrine.city].filter(Boolean).join(" "),
              )}`}
            >
              「{shrine.name}」を検索
            </ExternalLink>
          </dd>
        </dl>
        <SourceNote shrine={shrine} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-stone-900">自分のメモ</h2>
        <div className="rounded-lg bg-white p-6 shadow-sm">
          <ShrineNoteForm
            action={saveShrineNote.bind(null, shrine.id)}
            defaultNotes={shrine.myNotes}
          />
        </div>
      </section>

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

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="break-all text-vermilion underline"
    >
      {children}
    </a>
  );
}

/** OSM の wikipedia タグ（例: "ja:明治神宮"）をURLにする */
function wikipediaLink(tag: string | null) {
  const m = tag?.match(/^([a-z-]+):(.+)$/);
  if (!m) return null;
  return `https://${m[1]}.wikipedia.org/wiki/${encodeURIComponent(m[2].replaceAll(" ", "_"))}`;
}

/** 寺社マスタの出典表示（ライセンス上必要） */
function SourceNote({
  shrine,
}: {
  shrine: {
    source: string;
    corporate_number: string | null;
    osm_ref: string | null;
    location_precision: string | null;
  };
}) {
  if (shrine.source !== "dataset") {
    return <p className="text-xs text-stone-500">自分で登録した寺社です。</p>;
  }
  const sources: React.ReactNode[] = [];
  if (shrine.corporate_number) {
    sources.push(
      <span key="nta">
        名称・所在地:{" "}
        <ExternalLink href="https://www.houjin-bangou.nta.go.jp/">
          国税庁法人番号公表サイト
        </ExternalLink>
      </span>,
    );
  }
  if (shrine.osm_ref) {
    sources.push(
      <span key="osm">
        位置など:{" "}
        <ExternalLink href={`https://www.openstreetmap.org/${shrine.osm_ref}`}>
          © OpenStreetMap contributors
        </ExternalLink>
      </span>,
    );
  } else if (shrine.location_precision) {
    sources.push(
      <span key="isj">
        位置:{" "}
        <ExternalLink href="https://nlftp.mlit.go.jp/isj/">国土交通省 位置参照情報</ExternalLink>
        をもとに作成
      </span>,
    );
  }
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
      <span>出典（加工して作成）</span>
      {sources}
    </p>
  );
}
