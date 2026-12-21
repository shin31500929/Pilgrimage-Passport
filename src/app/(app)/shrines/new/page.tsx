import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { createShrine } from "../actions";
import { ShrineForm } from "../shrine-form";

export const metadata: Metadata = { title: "寺社を登録" };

export default function NewShrinePage() {
  return (
    <>
      <PageHeader title="寺社を登録" />
      <ShrineForm action={createShrine} cancelHref="/shrines" submitLabel="登録する" />
    </>
  );
}
