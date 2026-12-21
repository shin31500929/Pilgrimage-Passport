import { ButtonLink, EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <EmptyState>
      <p className="mb-4">この寺社は見つかりませんでした。</p>
      <ButtonLink href="/shrines">寺社一覧へ戻る</ButtonLink>
    </EmptyState>
  );
}
