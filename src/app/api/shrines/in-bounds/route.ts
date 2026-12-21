import type { NextRequest } from "next/server";
import type { ShrineKind } from "@/lib/database.types";
import { PREFECTURES } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const KINDS: ShrineKind[] = ["shrine", "temple", "other"];
const MAX_MAP_ROWS = 3000;

/**
 * 地図の表示範囲内の寺社
 * GET /api/shrines/in-bounds?s=&w=&n=&e=&kinds=shrine,temple&pref=京都府&recorded=1
 * kinds・pref・recorded（1=参拝済み・御朱印あり、0=未参拝）は省略するとしぼり込まない
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const q = request.nextUrl.searchParams;
  const [south, west, north, east] = ["s", "w", "n", "e"].map((k) => Number(q.get(k)));
  if ([south, west, north, east].some((v) => !Number.isFinite(v)) || south > north || west > east) {
    return Response.json({ error: "bad bounds" }, { status: 400 });
  }
  const kinds = (q.get("kinds") ?? "")
    .split(",")
    .filter((k): k is ShrineKind => (KINDS as string[]).includes(k));

  const pref = q.get("pref");
  const recorded = q.get("recorded");

  const { data, error } = await supabase.rpc("map_shrines", {
    south,
    west,
    north,
    east,
    kinds: kinds.length > 0 ? kinds : null,
    pref: (PREFECTURES as readonly string[]).includes(pref ?? "") ? pref : null,
    recorded: recorded === "1" ? true : recorded === "0" ? false : null,
    max_rows: MAX_MAP_ROWS,
  });
  if (error) {
    console.error("地図の寺社を読み込めませんでした", error);
    return Response.json({ error: "query failed" }, { status: 500 });
  }
  return Response.json(data);
}
