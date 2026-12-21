/**
 * ブラウザ内で写真を縮小・圧縮する。
 * 再エンコードするので、写真に含まれる位置情報などの EXIF も取り除かれる。
 */

export type ResizedImage = { blob: Blob; width: number; height: number };

export async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    // 向き（EXIF Orientation）を反映して読み込む
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("この画像は読み込めませんでした。JPEG・PNG・WebP の写真を選んでください。");
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("画像を変換できませんでした。"))),
      type,
      quality,
    ),
  );
}

/** 同じ画質なら小さい WebP にする。WebP で書き出せないブラウザ（Safari など）では JPEG にする */
async function compress(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await toBlob(canvas, "image/webp", quality);
  return webp.type === "image/webp" ? webp : toBlob(canvas, "image/jpeg", quality);
}

export function draw(bitmap: ImageBitmap | HTMLCanvasElement, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を変換できませんでした。");
  // 透過 PNG は白背景にする
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

/** 長辺 maxEdge 以下に縮小し、maxBytes に収まるまで画質（足りなければ大きさ）を下げて圧縮する */
export async function resize(
  bitmap: ImageBitmap | HTMLCanvasElement,
  maxEdge: number,
  maxBytes: number,
): Promise<ResizedImage> {
  // 画質を下げても収まらない細かい写真は、少し小さくする
  for (const edge of [maxEdge, maxEdge * 0.75, maxEdge * 0.5]) {
    const canvas = draw(bitmap, edge);
    for (const quality of [0.8, 0.7, 0.6]) {
      const blob = await compress(canvas, quality);
      if (blob.size <= maxBytes) return { blob, width: canvas.width, height: canvas.height };
    }
  }
  throw new Error("写真が大きすぎて保存できませんでした。");
}
