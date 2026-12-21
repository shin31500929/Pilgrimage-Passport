// 寺社データ作成スクリプトの共通処理
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
/** ダウンロードしたデータや中間ファイルの置き場所（git には入れない） */
export const DATA_DIR = path.resolve(here, "../../.shrine-data");

export function dataPath(...parts) {
  const p = path.join(DATA_DIR, ...parts);
  mkdirSync(path.dirname(p), { recursive: true });
  return p;
}

export const HOUJIN_ZIP = dataPath("houjin", "zenkoku_all_unicode.zip");

export const PREF_CODES = Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, "0"));

/** 位置参照情報のバージョン（https://nlftp.mlit.go.jp/isj/ の最新に合わせて更新する） */
export const ISJ_BLOCK_VERSION = "24.0a"; // 街区レベル
export const ISJ_TOWN_VERSION = "19.0b"; // 大字・町丁目レベル

export function isjZipPath(pref, version) {
  return dataPath("isj", `${pref}000-${version}.zip`);
}

/** zip の中の CSV を1行ずつ読む（unzip コマンドを使う。macOS・Linux には標準で入っている） */
export async function* zipCsvRows(zipFile, { encoding = "utf-8", pattern = "*.csv" } = {}) {
  if (!existsSync(zipFile))
    throw new Error(`${zipFile} がありません。先に download を実行してください。`);
  const child = spawn("unzip", ["-p", zipFile, pattern], { stdio: ["ignore", "pipe", "inherit"] });
  const decoder = new TextDecoder(encoding);
  let buffer = "";
  for await (const chunk of child.stdout) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, "");
      buffer = buffer.slice(nl + 1);
      if (line) yield parseCsvLine(line);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) yield parseCsvLine(buffer.replace(/\r$/, ""));
}

export async function* fileLines(file) {
  const rl = readline.createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) if (line) yield line;
}

/** 改行を含まない CSV の1行を分解する */
export function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

const KANJI_DIGITS = {
  〇: 0,
  零: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};
const KANJI_UNITS = { 十: 10, 百: 100, 千: 1000 };

function kanjiToNumber(s) {
  let total = 0;
  let current = 0;
  let positional = "";
  for (const ch of s) {
    if (ch in KANJI_DIGITS) {
      current = KANJI_DIGITS[ch];
      positional += String(KANJI_DIGITS[ch]);
    } else {
      total += (current || 1) * KANJI_UNITS[ch];
      current = 0;
      positional = "";
    }
  }
  // 「二〇三」のような位取り表記
  if (!/[十百千]/.test(s)) return Number(positional);
  return total + current;
}

/**
 * 住所や地名を照合しやすい形にそろえる。
 * 全角→半角、漢数字→算用数字、「大字」「字」を除く、ヶ/ケなどの表記ゆれをそろえる。
 */
export function normalizePlace(s) {
  return s
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[ヶヵ]/g, (c) => (c === "ヶ" ? "ケ" : "カ"))
    .replace(/[-‐‑‒–—―ー−]/g, "-")
    .replace(/大字|字/g, "")
    .replace(/[〇零一二三四五六七八九十百千]+/g, (m) => String(kanjiToNumber(m)));
}

/** 宗教法人の名称から神社か寺院かを判定する */
export function kindFromName(name) {
  if (/(寺|院|庵|坊|堂|山)$/.test(name)) return "temple";
  if (/(神社|大社|神宮|宮|稲荷|八幡|天満|社)$/.test(name)) return "shrine";
  return null;
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
