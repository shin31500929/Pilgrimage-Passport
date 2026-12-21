import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { ButtonLink } from "@/components/ui";
import { SHRINE_KIND_LABELS, formatDate } from "@/lib/format";
import { signedImageUrls } from "@/lib/goshuin";
import { requireUser } from "@/lib/supabase/server";
import { deleteGoshuin } from "../actions";

async function getGoshuin(id: string) {
  const { supabase } = await requireUser();
  const { data } = await supabase
    .from("goshuin")
    .select(
      "id, received_on, notes, image_path, original_path, image_width, image_height, shrine:shrines!inner(id, name, kind, prefecture), visit:visits(id, visited_on)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const urls = await signedImageUrls(
    supabase,
    [data.image_path, data.original_path].filter((path) => path !== null),
  );
  return {
    ...data,
    imageUrl: urls.get(data.image_path),
    originalUrl: data.original_path ? urls.get(data.original_path) : undefined,
  };
}

export async function generateMetadata({ params }: PageProps<"/goshuin/[id]">): Promise<Metadata> {
  const goshuin = await getGoshuin((await params).id);
  return { title: goshuin ? `${goshuin.shrine.name}の御朱印` : "御朱印" };
}

export default async function GoshuinPage({ params }: PageProps<"/goshuin/[id]">) {
  const { id } = await params;
  const goshuin = await getGoshuin(id);
  if (!goshuin) notFound();
  const { shrine, visit } = goshuin;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/goshuin" className="text-sm text-stone-500 hover:text-vermilion">
          ← 御朱印一覧
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs text-stone-600">
              {SHRINE_KIND_LABELS[shrine.kind]}
              {shrine.prefecture && `・${shrine.prefecture}`}
            </span>
            <h1 className="mt-1 text-2xl font-bold text-stone-900">
              <Link href={`/shrines/${shrine.id}`} className="hover:text-vermilion">
                {shrine.name}
              </Link>
              <span className="ml-2 text-base font-normal text-stone-500">の御朱印</span>
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {goshuin.imageUrl && (
              <ButtonLink href={`/goshuin/${goshuin.id}/scan`} variant="secondary">
                {goshuin.original_path ? "切り抜きをやり直す" : "写真を切り抜く"}
              </ButtonLink>
            )}
            <ButtonLink href={`/goshuin/${goshuin.id}/edit`} variant="secondary">
              編集
            </ButtonLink>
            <DeleteButton
              action={deleteGoshuin.bind(null, goshuin.id)}
              confirmMessage="この御朱印と写真を削除します。よろしいですか？"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-3 rounded-lg bg-white p-4 shadow-sm">
        {goshuin.imageUrl ? (
          <a href={goshuin.imageUrl} target="_blank" rel="noopener noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage の一時URL */}
            <img
              src={goshuin.imageUrl}
              alt={`${shrine.name}の御朱印`}
              width={goshuin.image_width ?? undefined}
              height={goshuin.image_height ?? undefined}
              className="max-h-[80vh] w-auto rounded object-contain"
            />
          </a>
        ) : (
          <p className="py-16 text-sm text-stone-500">写真を表示できませんでした。</p>
        )}
        {goshuin.originalUrl && (
          <a
            href={goshuin.originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-stone-500 underline hover:text-vermilion"
          >
            元の写真を見る
          </a>
        )}
      </div>

      <dl className="grid gap-x-6 gap-y-3 rounded-lg bg-white p-6 text-sm shadow-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-stone-500">いただいた日</dt>
        <dd>
          {goshuin.received_on ? (
            formatDate(goshuin.received_on)
          ) : (
            <span className="text-stone-400">未登録</span>
          )}
        </dd>
        <dt className="text-stone-500">参拝記録</dt>
        <dd>
          {visit ? (
            `${formatDate(visit.visited_on)} の参拝`
          ) : (
            <span className="text-stone-400">紐付けなし</span>
          )}
        </dd>
        {goshuin.notes && (
          <>
            <dt className="text-stone-500">メモ</dt>
            <dd className="whitespace-pre-wrap">{goshuin.notes}</dd>
          </>
        )}
      </dl>
    </div>
  );
}
