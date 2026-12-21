import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { ShrineSearch } from "../../shrines/shrine-search";

export const metadata: Metadata = { title: "御朱印を追加" };

/** 御朱印をいただいた寺社を選ぶ */
export default async function ChooseShrinePage({ searchParams }: PageProps<"/goshuin/new">) {
  const { q, pref } = await searchParams;
  return (
    <>
      <PageHeader title="どの寺社の御朱印ですか？" />
      <ShrineSearch
        q={typeof q === "string" ? q : ""}
        prefecture={typeof pref === "string" ? pref : ""}
        action="/goshuin/new"
        linkTo={(id) => `/shrines/${id}/goshuin/new`}
      />
    </>
  );
}
