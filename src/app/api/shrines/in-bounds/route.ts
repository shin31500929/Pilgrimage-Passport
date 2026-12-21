import type { NextRequest } from "next/server";
import type { ShrineKind } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/server";

const KINDS: ShrineKind[] = ["shrine", "temple", "other"];
const MAX_MAP_ROWS = 3000;

/** 地図の表示範囲内の寺社（GET /api/shrines/in-bounds?s=&w=&n=&e=&kinds=shrine,temple&mine=1） */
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

  const { data, error } = await supabase.rpc("shrines_in_bounds", {
    south,
    west,
    north,
    east,
    kinds: kinds.length > 0 ? kinds : null,
    only_mine: q.get("mine") === "1",
    max_rows: MAX_MAP_ROWS + 1,
  });
  if (error) return Response.json({ error: "query failed" }, { status: 500 });

  const truncated = data.length > MAX_MAP_ROWS;
  return Response.json({ shrines: truncated ? data.slice(0, MAX_MAP_ROWS) : data, truncated });
}
