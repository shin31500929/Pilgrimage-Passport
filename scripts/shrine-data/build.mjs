// ダウンロードしたデータから寺社マスタ（.shrine-data/shrines.ndjson）を作る
//
//   node scripts/shrine-data/build.mjs
//
// 1. 法人番号データから、名称が神社・寺院らしい宗教法人を取り出す
// 2. 所在地を位置参照情報と照合して緯度・経度を付ける（番地まで一致→block、町丁目まで→town、市区町村→city）
// 3. .shrine-data/osm/ に OpenStreetMap のデータがあれば、名称と距離で照合して正確な位置や
//    Webサイトなどで補い、法人番号データにない寺社は追加する
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import {
  HOUJIN_ZIP,
  ISJ_BLOCK_VERSION,
  ISJ_TOWN_VERSION,
  PREF_CODES,
  dataPath,
  isjZipPath,
  kindFromName,
  normalizePlace,
  zipCsvRows,
} from "./lib.mjs";

// 宗教法人のうち神社・寺院らしい名称（宗教法人は法人種別「その他の設立登記法人(399)」に含まれる）
const SHRINE_TEMPLE_NAME = /(神社|大社|神宮|宮|稲荷|八幡|天満|寺|院|庵|坊|堂|社)$/;
const NOT_RELIGIOUS =
  /法人|会社|組合|協会|連合|財団|社団|病院|学院|大学院|医院|会館|本庁|教会|教団/;

/** 法人番号データ → 都道府県コードごとの宗教法人 */
async function loadReligiousCorporations() {
  const byPref = new Map(PREF_CODES.map((p) => [p, []]));
  let count = 0;
  for await (const r of zipCsvRows(HOUJIN_ZIP)) {
    // 8: 法人種別, 18: 登記記録の閉鎖年月日, 23: 最新履歴
    if (r[8] !== "399" || r[18] || r[23] !== "1") continue;
    const name = r[6];
    if (NOT_RELIGIOUS.test(name) || !SHRINE_TEMPLE_NAME.test(name)) continue;
    const kind = kindFromName(name);
    if (!kind || !byPref.has(r[13])) continue;
    byPref.get(r[13]).push({
      corporate_number: r[1],
      name,
      name_kana: r[28] || null,
      kind,
      prefecture: r[9],
      city: r[10],
      street: r[11],
      cityCode: r[13] + r[14],
    });
    count++;
  }
  console.log(`法人番号データ: 神社・寺院らしい宗教法人 ${count} 件`);
  return byPref;
}

/** 位置参照情報（都道府県1つ分）を読み込む */
async function loadIsj(pref) {
  // 大字・町丁目: 市区町村コードごとの町名リスト
  const townsByCity = new Map();
  const cityCodeByName = new Map();
  for await (const r of zipCsvRows(isjZipPath(pref, ISJ_TOWN_VERSION), { encoding: "shift_jis" })) {
    if (r[0] === "都道府県コード") continue;
    const [, , cityCode, cityName, , townName, lat, lng] = r;
    cityCodeByName.set(normalizePlace(cityName), cityCode);
    if (!townsByCity.has(cityCode)) townsByCity.set(cityCode, []);
    townsByCity
      .get(cityCode)
      .push({ norm: normalizePlace(townName), lat: Number(lat), lng: Number(lng) });
  }
  for (const towns of townsByCity.values()) towns.sort((a, b) => b.norm.length - a.norm.length);

  // 街区: 「市区町村コード|町名|街区符号・地番」→ 位置
  const blocks = new Map();
  for await (const r of zipCsvRows(isjZipPath(pref, ISJ_BLOCK_VERSION), {
    encoding: "shift_jis",
  })) {
    if (r[0] === "都道府県名") continue;
    const [, cityName, town, koaza, block, , , , lat, lng, , representative] = r;
    const cityCode = cityCodeByName.get(normalizePlace(cityName));
    if (!cityCode) continue;
    const pos = { lat: Number(lat), lng: Number(lng) };
    const b = normalizePlace(block);
    for (const t of new Set([town, town + koaza])) {
      const key = `${cityCode}|${normalizePlace(t)}|${b}`;
      if (representative === "1" || !blocks.has(key)) blocks.set(key, pos);
    }
  }
  return { townsByCity, cityCodeByName, blocks };
}

function geocode(corp, isj) {
  let cityCode = corp.cityCode;
  if (!isj.townsByCity.has(cityCode)) cityCode = isj.cityCodeByName.get(normalizePlace(corp.city));
  const towns = cityCode ? isj.townsByCity.get(cityCode) : undefined;
  if (!towns?.length) return null;

  const street = normalizePlace(corp.street);
  const town = towns.find((t) => t.norm && street.startsWith(t.norm));
  if (town) {
    const rest = street.slice(town.norm.length);
    const blockNo = rest.match(/^(\d+)/)?.[1];
    // 「上野3577番地」→ 地番 3577、「平岡2条1丁目3番1号」→ 街区 3
    const block = blockNo && isj.blocks.get(`${cityCode}|${town.norm}|${blockNo}`);
    if (block) return { ...block, precision: "block" };
    // 小字が続く場合（「本名町瀬戸口3577番地」）は街区データの町名+小字で探す
    const koazaMatch = rest.match(/^(\D+?)(\d+)/);
    if (koazaMatch) {
      const withKoaza = isj.blocks.get(`${cityCode}|${town.norm}${koazaMatch[1]}|${koazaMatch[2]}`);
      if (withKoaza) return { ...withKoaza, precision: "block" };
    }
    return { lat: town.lat, lng: town.lng, precision: "town" };
  }
  // 町名が分からないときは市区町村内の町丁目の中心
  const lat = towns.reduce((s, t) => s + t.lat, 0) / towns.length;
  const lng = towns.reduce((s, t) => s + t.lng, 0) / towns.length;
  return { lat, lng, precision: "city" };
}

function round(n) {
  return Math.round(n * 1e6) / 1e6;
}

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function normalizeName(s) {
  return s
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/^宗教法人/, "");
}

// 位置の精度ごとに、OSM の寺社と同じとみなす最大距離（km）
const MATCH_RADIUS_KM = { block: 1.5, town: 3, city: 12 };

/** OpenStreetMap の寺社（fetch-osm.mjs で取得）を照合して補う */
// 県境付近の寺社は隣り合う2県の OSM データに入っているので、1回だけ使う
const usedOsmRefs = new Set();

function mergeOsm(pref, records) {
  const file = dataPath("osm", `JP-${pref}.json`);
  if (!existsSync(file)) return { matched: 0, added: 0, available: false };
  const elements = JSON.parse(readFileSync(file, "utf8")).elements ?? [];

  const byName = new Map();
  for (const r of records) {
    const key = normalizeName(r.name);
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(r);
  }

  let matched = 0;
  let added = 0;
  for (const el of elements) {
    const ref = `${el.type}/${el.id}`;
    if (usedOsmRefs.has(ref)) continue;
    const tags = el.tags ?? {};
    const name = tags["name:ja"] || tags.name;
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!name || lat === undefined || lng === undefined) continue;
    const pos = { lat, lng };
    const osm = {
      osm_ref: ref,
      website: tags.website || tags["contact:website"] || tags.url || null,
      wikipedia: tags.wikipedia || null,
      wikidata: tags.wikidata || null,
      denomination: tags.denomination || null,
    };

    const candidates = (byName.get(normalizeName(name)) ?? []).filter(
      (r) =>
        !r.osm_ref &&
        (r.latitude === null ||
          distanceKm(pos, { lat: r.latitude, lng: r.longitude }) <=
            MATCH_RADIUS_KM[r.location_precision]),
    );
    candidates.sort(
      (a, b) =>
        (a.latitude === null ? 1e9 : distanceKm(pos, { lat: a.latitude, lng: a.longitude })) -
        (b.latitude === null ? 1e9 : distanceKm(pos, { lat: b.latitude, lng: b.longitude })),
    );
    const target = candidates[0];
    if (target) {
      Object.assign(target, osm, {
        latitude: round(lat),
        longitude: round(lng),
        location_precision: "exact",
        website: target.website ?? osm.website,
      });
      usedOsmRefs.add(ref);
      matched++;
      continue;
    }
    const address = [
      tags["addr:city"],
      tags["addr:quarter"],
      tags["addr:neighbourhood"],
      tags["addr:block_number"],
      tags["addr:housenumber"],
    ]
      .filter(Boolean)
      .join("");
    records.push({
      corporate_number: null,
      ...osm,
      name,
      name_kana: tags["name:ja-Hira"] || tags["name:ja_kana"] || null,
      kind: tags.religion === "shinto" ? "shrine" : "temple",
      prefecture: null,
      city: tags["addr:city"] || null,
      address: address || null,
      latitude: round(lat),
      longitude: round(lng),
      location_precision: "exact",
    });
    usedOsmRefs.add(ref);
    added++;
  }
  return { matched, added, available: true };
}

const PREF_NAMES = new Map();

const corporations = await loadReligiousCorporations();
const out = createWriteStream(dataPath("shrines.ndjson"));
const totals = { block: 0, town: 0, city: 0, none: 0, osmMatched: 0, osmAdded: 0 };
let osmMissing = 0;

for (const pref of PREF_CODES) {
  const isj = await loadIsj(pref);
  const records = corporations.get(pref).map((c) => {
    PREF_NAMES.set(pref, c.prefecture);
    const pos = geocode(c, isj);
    totals[pos?.precision ?? "none"]++;
    return {
      corporate_number: c.corporate_number,
      osm_ref: null,
      name: c.name,
      name_kana: c.name_kana,
      kind: c.kind,
      prefecture: c.prefecture,
      city: c.city,
      address: `${c.city}${c.street}`,
      latitude: pos ? round(pos.lat) : null,
      longitude: pos ? round(pos.lng) : null,
      location_precision: pos?.precision ?? null,
      website: null,
      wikipedia: null,
      wikidata: null,
      denomination: null,
    };
  });
  const osm = mergeOsm(pref, records);
  if (!osm.available) osmMissing++;
  totals.osmMatched += osm.matched;
  totals.osmAdded += osm.added;
  for (const r of records) {
    r.prefecture ??= PREF_NAMES.get(pref) ?? null;
    out.write(JSON.stringify(r) + "\n");
  }
  process.stdout.write(`\r都道府県 ${pref}/47`);
}
out.end();
console.log("\n位置の精度:", totals);
if (osmMissing)
  console.log(
    `OSMデータがない都道府県: ${osmMissing}（fetch-osm.mjs で取得すると位置が正確になります）`,
  );
console.log(`→ ${dataPath("shrines.ndjson")}`);
