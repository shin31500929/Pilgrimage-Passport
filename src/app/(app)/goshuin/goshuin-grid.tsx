import Link from "next/link";
import { formatDate } from "@/lib/format";

export type GoshuinCard = {
  id: string;
  received_on: string | null;
  shrineName?: string;
  thumbnailUrl?: string;
};

/** 御朱印の写真を並べて表示する */
export function GoshuinGrid({ items }: { items: GoshuinCard[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
      {items.map((g) => (
        <li key={g.id}>
          <Link
            href={`/goshuin/${g.id}`}
            className="group block overflow-hidden rounded-lg bg-white shadow-sm ring-vermilion/40 hover:ring-2"
          >
            <div className="flex aspect-[3/4] items-center justify-center bg-stone-100">
              {g.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- Supabase Storage の一時URL
                <img
                  src={g.thumbnailUrl}
                  alt={g.shrineName ? `${g.shrineName}の御朱印` : "御朱印"}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-xs text-stone-400">写真を表示できません</span>
              )}
            </div>
            <div className="px-3 py-2">
              {g.shrineName && (
                <p className="truncate text-sm font-medium text-stone-900 group-hover:text-vermilion">
                  {g.shrineName}
                </p>
              )}
              <p className="text-xs text-stone-500">
                {g.received_on ? formatDate(g.received_on) : "日付なし"}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
