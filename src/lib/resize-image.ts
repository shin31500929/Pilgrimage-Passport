/**
 * ブラウザ内で写真を縮小して JPEG にする。
 * 再エンコードするので、写真に含まれる位置情報などの EXIF も取り除かれる。
 */

export type ResizedImage = { blob: Blob; width: number; height: number };

async function decode(file: File): Promise<ImageBitmap> {
  try {
    // 向き（EXIF Orientation）を反映して読み込む
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("この画像は読み込めませんでした。JPEG・PNG・WebP の写真を選んでください。");
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("画像を変換できませんでした。"))),
      "image/jpeg",
      quality,
    ),
  );
}

function draw(bitmap: ImageBitmap, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像を変換できませんでした。");
  // 透過 PNG は白背景にする（JPEG は透過できないため）
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

/** 長辺 maxEdge 以下に縮小し、maxBytes に収まるまで画質を下げて JPEG にする */
async function resize(
  bitmap: ImageBitmap,
  maxEdge: number,
  maxBytes: number,
): Promise<ResizedImage> {
  const canvas = draw(bitmap, maxEdge);
  for (const quality of [0.9, 0.82, 0.72, 0.6]) {
    const blob = await toJpeg(canvas, quality);
    if (blob.size <= maxBytes) return { blob, width: canvas.width, height: canvas.height };
  }
  throw new Error("写真が大きすぎて保存できませんでした。");
}

/** 保存用の写真と一覧用のサムネイルを作る */
export async function prepareImages(
  file: File,
  opts: { maxEdge: number; thumbnailEdge: number; maxBytes: number },
) {
  const bitmap = await decode(file);
  try {
    const image = await resize(bitmap, opts.maxEdge, opts.maxBytes);
    const thumbnail = await resize(bitmap, opts.thumbnailEdge, opts.maxBytes);
    return { image, thumbnail };
  } finally {
    bitmap.close();
  }
}
