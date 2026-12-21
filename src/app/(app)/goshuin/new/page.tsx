import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui";
import { SHRINE_KIND_LABELS } from "@/lib/format";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "御朱印を追加" };

/** 御朱印をいただいた寺社を選ぶ */
export default async function ChooseShrinePage() {
  const { supabase } = await requireUser();
  const { data: shrines, error } = await supabase
    .from("shrines")
    .select("id, name, kind, prefecture")
    .order("name");
  if (error) throw new Error("寺社の一覧を読み込めませんでした。");

  return (
    <>
      <PageHeader title="どの寺社の御朱印ですか？" />
      {(shrines ?? []).length === 0 ? (
        <EmptyState>
          <p className="mb-4">先に寺社を登録してください。</p>
          <ButtonLink href="/shrines/new">寺社を登録する</ButtonLink>
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg bg-white shadow-sm">
            {shrines!.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/shrines/${s.id}/goshuin/new`}
                  className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-stone-50"
                >
                  <span className="font-medium text-stone-900">{s.name}</span>
                  <span className="shrink-0 text-xs text-stone-500">
                    {SHRINE_KIND_LABELS[s.kind]}
                    {s.prefecture && `・${s.prefecture}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-stone-600">
            一覧にない場合は
            <Link href="/shrines/new" className="text-vermilion underline">
              寺社を登録
            </Link>
            してください。
          </p>
        </>
      )}
    </>
  );
}
