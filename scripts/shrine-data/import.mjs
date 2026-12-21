// 寺社マスタ（.shrine-data/shrines.ndjson）を Supabase に取り込む
//
//   SUPABASE_URL=https://<project-ref>.supabase.co SUPABASE_SECRET_KEY=<secret key> \
//     node scripts/shrine-data/import.mjs
//
// Secret key（service_role）は Supabase ダッシュボードの Project Settings > API Keys にある。
// RLS を越えて寺社マスタを書き込むためのキーなので、.env.local やアプリには入れないこと。
//
// 法人番号のある寺社は法人番号で、OSM だけの寺社は OSM の ID で照合して上書きする（何度実行してもよい）。
// データから消えた寺社は削除しない（ユーザーの参拝記録や御朱印が紐づいていることがあるため）。
import { createClient } from "@supabase/supabase-js";
import { existsSync } from "node:fs";
import { dataPath, fileLines } from "./lib.mjs";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("SUPABASE_URL と SUPABASE_SECRET_KEY を指定してください。");
  process.exit(1);
}
const file = dataPath("shrines.ndjson");
if (!existsSync(file)) {
  console.error(`${file} がありません。先に build.mjs を実行してください。`);
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const BATCH = 1000;

async function upsert(rows, onConflict) {
  for (let attempt = 1; ; attempt++) {
    const { error } = await supabase.from("shrines").upsert(rows, { onConflict });
    if (!error) return;
    if (attempt >= 3) throw new Error(`取り込みに失敗しました: ${error.message}`);
    await new Promise((r) => setTimeout(r, attempt * 3000));
  }
}

/**
 * OSM の ID は一意なので、今回の行に付ける ID を別の行がすでに持っていたら先に整理する。
 * - 以前 OSM だけの寺社として取り込んだ行 → 今回法人番号と結びついたので、その行に法人番号を付ける
 *   （ユーザーの参拝記録などが紐づいている可能性があるため、行は消さない）
 * - 別の法人番号の行（照合結果が変わった）→ その行から OSM の ID を外す
 */
async function releaseOsmRefs(rows) {
  const corpByRef = new Map(
    rows.filter((r) => r.osm_ref).map((r) => [r.osm_ref, r.corporate_number]),
  );
  if (corpByRef.size === 0) return;
  const { data, error } = await supabase
    .from("shrines")
    .select("id, osm_ref, corporate_number")
    .in("osm_ref", [...corpByRef.keys()])
    .eq("source", "dataset");
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    const corporateNumber = corpByRef.get(row.osm_ref);
    if (row.corporate_number === corporateNumber) continue;
    if (row.corporate_number === null) {
      const { data: existing } = await supabase
        .from("shrines")
        .select("id")
        .eq("corporate_number", corporateNumber)
        .maybeSingle();
      if (!existing) {
        await supabase
          .from("shrines")
          .update({ corporate_number: corporateNumber })
          .eq("id", row.id);
        continue;
      }
    }
    await supabase.from("shrines").update({ osm_ref: null }).eq("id", row.id);
  }
}

let corp = [];
let osmOnly = [];
let total = 0;

async function flush(force = false) {
  const before = total;
  if (corp.length >= BATCH || (force && corp.length)) {
    await releaseOsmRefs(corp);
    await upsert(corp, "corporate_number");
    total += corp.length;
    corp = [];
  }
  if (osmOnly.length >= BATCH || (force && osmOnly.length)) {
    await releaseOsmRefs(osmOnly);
    await upsert(osmOnly, "osm_ref");
    total += osmOnly.length;
    osmOnly = [];
  }
  if (total !== before) process.stdout.write(`\r${total} 件`);
}

for await (const line of fileLines(file)) {
  const r = { ...JSON.parse(line), source: "dataset", user_id: null };
  (r.corporate_number ? corp : osmOnly).push(r);
  await flush();
}
await flush(true);
console.log("\n完了");
