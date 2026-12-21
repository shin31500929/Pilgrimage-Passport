// 寺社データの元になるファイルをダウンロードする
//
//   node scripts/shrine-data/download.mjs
//
// - 国税庁 法人番号公表サイト「全件データ（CSV・Unicode・全国）」約260MB
//   https://www.houjin-bangou.nta.go.jp/download/zenken/
// - 国土交通省 位置参照情報（街区レベル・大字町丁目レベル、都道府県ごと）計約130MB
//   https://nlftp.mlit.go.jp/isj/
//
// すでにあるファイルはダウンロードし直さない（作り直すときは .shrine-data を消す）。
import { createWriteStream, existsSync, renameSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  HOUJIN_ZIP,
  ISJ_BLOCK_VERSION,
  ISJ_TOWN_VERSION,
  PREF_CODES,
  isjZipPath,
  sleep,
} from "./lib.mjs";

const HOUJIN_PAGE = "https://www.houjin-bangou.nta.go.jp/download/zenken/index.html";
const TOKEN_NAME = "jp.go.nta.houjin_bangou.framework.web.common.CNSFWTokenProcessor.request.token";

async function saveResponse(res, file) {
  if (!res.ok || !res.body) throw new Error(`${res.url}: HTTP ${res.status}`);
  const tmp = `${file}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
  renameSync(tmp, file);
}

async function withRetry(label, fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= 4) throw err;
      console.warn(`  ${label}: ${err.message}（${attempt * 5}秒後に再試行）`);
      await sleep(attempt * 5000);
    }
  }
}

async function downloadHoujin() {
  if (existsSync(HOUJIN_ZIP)) {
    console.log("法人番号データ: ダウンロード済み");
    return;
  }
  console.log("法人番号データ: ダウンロード中（約260MB）…");
  await withRetry("法人番号データ", async () => {
    const page = await fetch(HOUJIN_PAGE);
    const html = await page.text();
    const cookie = page.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const token = html.match(
      new RegExp(`name="${TOKEN_NAME.replaceAll(".", "\\.")}" value="([^"]+)"`),
    )?.[1];
    // 「CSV形式・Unicode」の表の最初（全国）のファイル
    const unicodeSection = html.slice(html.indexOf('id="csv-unicode"'));
    const fileNo = unicodeSection.match(/doDownload\((\d+)\)/)?.[1];
    if (!token || !fileNo) throw new Error("ダウンロードページの形式が変わっています");

    const res = await fetch(HOUJIN_PAGE, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie },
      body: new URLSearchParams({ [TOKEN_NAME]: token, event: "download", selDlFileNo: fileNo }),
    });
    if (!res.headers.get("content-type")?.startsWith("application/octet-stream"))
      throw new Error("zip ではない応答が返りました");
    await saveResponse(res, HOUJIN_ZIP);
  });
  console.log(`  ${(statSync(HOUJIN_ZIP).size / 1e6).toFixed(0)}MB`);
}

async function downloadIsj() {
  for (const pref of PREF_CODES) {
    for (const version of [ISJ_BLOCK_VERSION, ISJ_TOWN_VERSION]) {
      const file = isjZipPath(pref, version);
      if (existsSync(file)) continue;
      const url = `https://nlftp.mlit.go.jp/isj/dls/data/${version}/${pref}000-${version}.zip`;
      process.stdout.write(`位置参照情報 ${pref}000-${version} … `);
      await withRetry(url, async () => saveResponse(await fetch(url), file));
      console.log("OK");
    }
  }
}

await downloadHoujin();
await downloadIsj();
console.log("完了");
