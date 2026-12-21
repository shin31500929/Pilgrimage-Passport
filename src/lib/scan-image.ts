/** ブラウザ内で、御朱印の写真を切り出してスキャン風の画像にする（写真は外部に送らない） */
import {
  IMAGE_MAX_EDGE,
  ORIGINAL_MAX_EDGE,
  THUMBNAIL_MAX_EDGE,
  THUMBNAIL_TARGET_BYTES,
  UPLOAD_TARGET_BYTES,
} from "@/lib/image-limits";
import { decode, draw, resize } from "@/lib/resize-image";
import {
  type Pixels,
  type Quad,
  detectPaper,
  isValidQuad,
  outputSize,
  warp,
  whitenPaper,
} from "@/lib/scan";

/** scan: 切り抜いて紙を白くする / crop: 切り抜くだけ / none: 写真のまま */
export type ScanMode = "scan" | "crop" | "none";
/** corners は写真の幅・高さを1とした割合 */
export type ScanSettings = {
  mode: ScanMode;
  corners: Quad;
  /** 仕上がりを右に90度回す回数（0〜3） */
  turns: number;
};
export type ScanSource = {
  full: HTMLCanvasElement;
  /** 画面表示と仕上がりの確認に使う縮小版 */
  small: HTMLCanvasElement;
  detected: boolean;
  initialCorners: Quad;
};

/** 切り出し元として読み込む長辺（iOS の canvas の上限に収め、仕上がりより少し大きくする） */
const SOURCE_MAX_EDGE = 3200;
const SMALL_MAX_EDGE = 1000;
const DETECT_MAX_EDGE = 400;

function pixels(canvas: HTMLCanvasElement): Pixels {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を変換できませんでした。");
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export async function loadScanSource(file: Blob): Promise<ScanSource> {
  const bitmap = await decode(file);
  try {
    const full = draw(bitmap, SOURCE_MAX_EDGE);
    const small = draw(full, SMALL_MAX_EDGE);
    const tiny = draw(small, DETECT_MAX_EDGE);
    const found = detectPaper(pixels(tiny));
    const centerX = found ? found.reduce((s, p) => s + p.x, 0) / 4 : 0;
    const centerY = found ? found.reduce((s, p) => s + p.y, 0) / 4 : 0;
    const inset = 0.06;
    return {
      full,
      small,
      detected: found !== null,
      initialCorners: found
        ? (found.map((p) => {
            // 縁に背景が細く残らないよう、ごくわずかに内側へ寄せる
            const inward = 0.005;
            return {
              x: ((p.x + 0.5) * (1 - inward) + centerX * inward) / tiny.width,
              y: ((p.y + 0.5) * (1 - inward) + centerY * inward) / tiny.height,
            };
          }) as Quad)
        : [
            { x: inset, y: inset },
            { x: 1 - inset, y: inset },
            { x: 1 - inset, y: 1 - inset },
            { x: inset, y: 1 - inset },
          ],
    };
  } finally {
    bitmap.close();
  }
}

export function initialSettings(source: ScanSource): ScanSettings {
  return { mode: "scan", corners: source.initialCorners, turns: 0 };
}

function rotate(source: HTMLCanvasElement, turns: number) {
  if (turns === 0) return source;
  const canvas = document.createElement("canvas");
  const sideways = turns % 2 === 1;
  canvas.width = sideways ? source.height : source.width;
  canvas.height = sideways ? source.width : source.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を変換できませんでした。");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}

/** 設定どおりに仕上げた画像を作る */
function render(
  source: HTMLCanvasElement,
  { mode, corners, turns }: ScanSettings,
  maxEdge: number,
) {
  if (mode === "none") return rotate(draw(source, maxEdge), turns);
  const quad = corners.map((p) => ({ x: p.x * source.width, y: p.y * source.height })) as Quad;
  if (!isValidQuad(quad))
    throw new Error("四隅の位置が正しくありません。紙の角に合わせ直してください。");
  const size = outputSize(quad, maxEdge);
  const result = warp(pixels(source), quad, size.width, size.height);
  if (mode === "scan") whitenPaper(result);

  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を変換できませんでした。");
  const imageData = ctx.createImageData(size.width, size.height);
  imageData.data.set(result.data);
  ctx.putImageData(imageData, 0, 0);
  return rotate(canvas, turns);
}

/** 画面で確かめるための小さい仕上がり画像 */
export function renderScanPreview(source: ScanSource, settings: ScanSettings) {
  return render(source.small, settings, 700);
}

/**
 * 保存する画像をフォームに入れる。
 * 切り抜いたときは仕上がりと元の写真、「写真のまま」なら（向きを直した）写真だけを保存する。
 * originalSaved は、元の写真がすでに保存されていて送らなくてよいとき true。
 */
export async function appendScan(
  formData: FormData,
  source: ScanSource,
  settings: ScanSettings,
  { originalSaved = false } = {},
): Promise<void> {
  const cropped = settings.mode !== "none";
  const maxEdge = cropped ? IMAGE_MAX_EDGE : ORIGINAL_MAX_EDGE;
  const canvas = render(source.full, settings, maxEdge);
  const image = await resize(canvas, maxEdge, UPLOAD_TARGET_BYTES);
  const thumbnail = await resize(canvas, THUMBNAIL_MAX_EDGE, THUMBNAIL_TARGET_BYTES);
  formData.set("thumbnail", thumbnail.blob, "thumbnail");
  formData.set("image_width", String(image.width));
  formData.set("image_height", String(image.height));
  if (cropped || settings.turns !== 0 || !originalSaved) formData.set("image", image.blob, "image");
  if (cropped && !originalSaved) {
    const original = await resize(source.full, ORIGINAL_MAX_EDGE, UPLOAD_TARGET_BYTES);
    formData.set("original", original.blob, "original");
  }
}
