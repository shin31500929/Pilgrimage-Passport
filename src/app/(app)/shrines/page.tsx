import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { ShrineSearch } from "./shrine-search";

export const metadata: Metadata = { title: "寺社" };

export default async function ShrinesPage({ searchParams }: PageProps<"/shrines">) {
  const { q, pref } = await searchParams;
  return (
    <>
      <PageHeader title="寺社" />
      <ShrineSearch
        q={typeof q === "string" ? q : ""}
        prefecture={typeof pref === "string" ? pref : ""}
        action="/shrines"
        linkTo={(id) => `/shrines/${id}`}
      />
    </>
  );
}
