// OpenStreetMap から神社・寺院を都道府県ごとに取得する（Overpass API）
//
//   node scripts/shrine-data/fetch-osm.mjs
//
// 取得したデータは .shrine-data/osm/JP-XX.json に保存し、build.mjs が法人番号データと照合する。
// OSM のデータは ODbL ライセンス。アプリの地図に「© OpenStreetMap contributors」を表示している。
// Overpass API は共有サーバーなので、1件ずつ間隔を空けて取得する。
import { existsSync, writeFileSync } from "node:fs";
import { PREF_CODES, dataPath, sleep } from "./lib.mjs";

const ENDPOINT = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";
// Overpass API は User-Agent のない取得を 406 で断るので、アプリ名を名乗る
const USER_AGENT =
  "PilgrimagePassport-shrine-data/1.0 (+https://github.com/shin31500929/Pilgrimage-Passport)";

function query(pref) {
  return `[out:json][timeout:600];
area["ISO3166-2"="JP-${pref}"]->.a;
nwr["amenity"="place_of_worship"]["religion"~"^(shinto|buddhist)$"](area.a);
out center tags;`;
}

for (const pref of PREF_CODES) {
  const file = dataPath("osm", `JP-${pref}.json`);
  if (existsSync(file)) continue;
  for (let attempt = 1; ; attempt++) {
    process.stdout.write(`JP-${pref} … `);
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
          "user-agent": USER_AGENT,
        },
        body: new URLSearchParams({ data: query(pref) }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      writeFileSync(file, JSON.stringify(json));
      console.log(`${json.elements.length} 件`);
      break;
    } catch (err) {
      console.log(`失敗（${err.message}）`);
      if (attempt >= 4) throw err;
      await sleep(attempt * 30_000);
    }
  }
  await sleep(5_000);
}
console.log("完了");
