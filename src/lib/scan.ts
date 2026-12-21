/**
 * 御朱印の写真から紙の部分を見つけ、傾きを直してスキャン風に仕上げる画像処理。
 * DOM に依存しない計算だけを置く（画像の読み込みと書き出しは scan-image.ts）。
 */

export type Point = { x: number; y: number };
/** 紙の四隅。仕上がりの左上・右上・右下・左下の順 */
export type Quad = [Point, Point, Point, Point];
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (o: Point, a: Point, b: Point) =>
  (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function polygonArea(points: Point[]) {
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    sum += p.x * q.y - q.x * p.y;
  });
  return Math.abs(sum) / 2;
}

/** 四隅が同じ向きに並んだ凸四角形か（ねじれや重なりがあると変換できない） */
export function isValidQuad(q: Quad): boolean {
  return q.every((p, i) => cross(p, q[(i + 1) % 4], q[(i + 2) % 4]) > 1e-6);
}

// ---------------------------------------------------------------------------
// 紙の検出
// ---------------------------------------------------------------------------

/** 半径 r の平均ぼかし（1チャンネル） */
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const pass = (input: Float32Array, n: number, lines: number, step: number, lineStep: number) => {
    const out = new Float32Array(input.length);
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => l * lineStep + clamp(i, 0, n - 1) * step;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += input[at(i)];
      for (let i = 0; i < n; i++) {
        out[at(i)] = sum / (2 * r + 1);
        sum += input[at(i + r + 1)] - input[at(i - r)];
      }
    }
    return out;
  };
  return pass(pass(src, w, h, 1, w), h, w, w, 1);
}

/** 大津の方法によるしきい値 */
function otsu(values: Float32Array): number {
  const hist = new Float64Array(256);
  for (const v of values) hist[clamp(Math.round(v), 0, 255)]++;
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * hist[i];
  let count = 0;
  let sum = 0;
  let best = 0;
  let threshold = 128;
  for (let i = 0; i < 255; i++) {
    count += hist[i];
    sum += i * hist[i];
    const rest = values.length - count;
    if (count === 0 || rest === 0) continue;
    const variance = count * rest * (sum / count - (total - sum) / rest) ** 2;
    if (variance > best) {
      best = variance;
      threshold = i + 0.5;
    }
  }
  return threshold;
}

/** 膨張（grow=true）または収縮 */
function morph(mask: Uint8Array, w: number, h: number, r: number, grow: boolean): Uint8Array {
  const blurred = boxBlur(Float32Array.from(mask), w, h, r);
  const one = 0.5 / (2 * r + 1) ** 2;
  return Uint8Array.from(blurred, (v) => ((grow ? v > one : v > 1 - one) ? 1 : 0));
}

/** 一番大きいひとつながりの領域の、各行の左右の端の点と面積 */
function largestRegion(mask: Uint8Array, w: number, h: number) {
  const label = new Int32Array(mask.length);
  const stack: number[] = [];
  let bestLabel = 0;
  let bestSize = 0;
  let next = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || label[start]) continue;
    label[start] = ++next;
    stack.push(start);
    let size = 0;
    while (stack.length > 0) {
      const i = stack.pop()!;
      size++;
      const x = i % w;
      const visit = (j: number) => {
        if (mask[j] && !label[j]) {
          label[j] = next;
          stack.push(j);
        }
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < w * (h - 1)) visit(i + w);
    }
    if (size > bestSize) {
      bestSize = size;
      bestLabel = next;
    }
  }
  const edge: Point[] = [];
  let area = 0; // 墨や朱印で抜けた内側の穴も、行ごとの左右の端で埋めて数える
  for (let y = 0; y < h && bestSize > 0; y++) {
    let left = -1;
    let right = -1;
    for (let x = 0; x < w; x++) {
      if (label[y * w + x] !== bestLabel) continue;
      if (left < 0) left = x;
      right = x;
    }
    if (left < 0) continue;
    edge.push({ x: left, y }, { x: right, y });
    area += right - left + 1;
  }
  return { edge, area };
}

function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** 凸包の点から、面積が最大になる4点を選ぶ */
function largestQuad(hull: Point[]): Point[] | null {
  const points = [...hull];
  // 形にほとんど影響しない点から間引く
  while (points.length > 24) {
    let min = Infinity;
    let index = 0;
    points.forEach((p, i) => {
      const n = points.length;
      const area = Math.abs(cross(points[(i + n - 1) % n], p, points[(i + 1) % n]));
      if (area < min) {
        min = area;
        index = i;
      }
    });
    points.splice(index, 1);
  }
  const n = points.length;
  let best = 0;
  let result: Point[] | null = null;
  for (let a = 0; a < n - 3; a++)
    for (let b = a + 1; b < n - 2; b++)
      for (let c = b + 1; c < n - 1; c++)
        for (let d = c + 1; d < n; d++) {
          const area = polygonArea([points[a], points[b], points[c], points[d]]);
          if (area > best) {
            best = area;
            result = [points[a], points[b], points[c], points[d]];
          }
        }
  return result;
}

/** 時計回りに並べ、左上から始める */
function orderCorners(points: Point[]): Quad {
  const cx = points.reduce((s, p) => s + p.x, 0) / 4;
  const cy = points.reduce((s, p) => s + p.y, 0) / 4;
  const sorted = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );
  let first = 0;
  sorted.forEach((p, i) => {
    if (p.x + p.y < sorted[first].x + sorted[first].y) first = i;
  });
  return [0, 1, 2, 3].map((i) => sorted[(first + i) % 4]) as Quad;
}

type Line = { p: Point; d: Point };

/** 点の並びに直線を当てはめる。外れた点（指や影）は除きながら繰り返す */
function fitLine(points: Point[]): Line | null {
  let used = points;
  let line: Line | null = null;
  for (let round = 0; round < 5; round++) {
    if (used.length < 6) return null;
    const mx = used.reduce((s, p) => s + p.x, 0) / used.length;
    const my = used.reduce((s, p) => s + p.y, 0) / used.length;
    let xx = 0;
    let xy = 0;
    let yy = 0;
    for (const p of used) {
      xx += (p.x - mx) ** 2;
      xy += (p.x - mx) * (p.y - my);
      yy += (p.y - my) ** 2;
    }
    const angle = Math.atan2(2 * xy, xx - yy) / 2;
    const fitted: Line = { p: { x: mx, y: my }, d: { x: Math.cos(angle), y: Math.sin(angle) } };
    line = fitted;
    const error = (p: Point) =>
      Math.abs((p.x - fitted.p.x) * fitted.d.y - (p.y - fitted.p.y) * fitted.d.x);
    const errors = points.map(error).sort((a, b) => a - b);
    const limit = Math.max(1, errors[Math.floor(errors.length / 2)] * 2);
    used = points.filter((p) => error(p) <= limit);
  }
  return line;
}

function intersect(a: Line, b: Line): Point | null {
  const det = a.d.x * b.d.y - a.d.y * b.d.x;
  if (Math.abs(det) < 0.2) return null;
  const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / det;
  return { x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t };
}

/**
 * 写真から紙の四隅を探す。見つからなければ null。
 * 写真は長辺400px程度に縮小して渡す（座標は渡した画像のピクセル単位）。
 */
export function detectPaper({ data, width: w, height: h }: Pixels): Quad | null {
  const n = w * h;
  const raw = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) raw[c][i] = data[i * 4 + c];
  const rgb = raw.map((ch) => boxBlur(ch, w, h, 1));
  const [r, g, b] = rgb;

  const luminance = new Float32Array(n);
  const whiteness = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    luminance[i] = 0.299 * r[i] + 0.587 * g[i] + 0.114 * b[i];
    whiteness[i] = Math.min(r[i], g[i], b[i]);
  }

  const medianColor = (indexes: number[]) =>
    rgb.map((ch) => {
      const values = indexes.map((i) => ch[i]).sort((x, y) => x - y);
      return values[values.length >> 1] ?? 0;
    });
  const colorDistance = (color: number[]) =>
    Float32Array.from({ length: n }, (_, i) =>
      Math.min(255, Math.hypot(r[i] - color[0], g[i] - color[1], b[i] - color[2])),
    );
  const above = (values: Float32Array, t: number) => Uint8Array.from(values, (v) => (v > t ? 1 : 0));
  const below = (values: Float32Array, t: number) => Uint8Array.from(values, (v) => (v < t ? 1 : 0));

  const border: number[] = [];
  const center: number[] = [];
  const margin = Math.max(2, Math.round(Math.min(w, h) * 0.02));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x < margin || y < margin || x >= w - margin || y >= h - margin) border.push(y * w + x);
      if (x > w * 0.25 && x < w * 0.75 && y > h * 0.25 && y < h * 0.75) center.push(y * w + x);
    }
  // 墨を避けて、中央付近の明るい側の色を紙の色とみなす
  center.sort((i, j) => luminance[i] - luminance[j]);
  const fromPaper = colorDistance(medianColor(center.slice(center.length >> 1)));
  const fromBackground = colorDistance(medianColor(border));

  // 明るさ・白さ・背景との色の差・紙の色との近さの、どれかで分かれることを期待して全部試す
  const masks = [
    above(luminance, otsu(luminance)),
    above(whiteness, otsu(whiteness)),
    above(fromBackground, otsu(fromBackground)),
    above(fromBackground, 28),
    below(fromPaper, 25),
    below(fromPaper, 45),
    below(fromPaper, 70),
  ];

  /** 点 p の法線方向の色の変化の大きさ */
  const edgeStrength = (x: number, y: number, nx: number, ny: number) => {
    const at = (s: number) =>
      clamp(Math.round(y + ny * s), 0, h - 1) * w + clamp(Math.round(x + nx * s), 0, w - 1);
    const i = at(2);
    const j = at(-2);
    return Math.hypot(r[i] - r[j], g[i] - g[j], b[i] - b[j]);
  };

  const refine = (quad: Quad): Quad => {
    const reach = Math.max(4, Math.round(Math.max(w, h) * 0.02));
    const lines = quad.map((p, i): Line | null => {
      const q = quad[(i + 1) % 4];
      const len = distance(p, q);
      const d = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
      const points: Point[] = [];
      for (let k = 0; k < 60; k++) {
        const t = 0.05 + (0.9 * k) / 59;
        const x = p.x + (q.x - p.x) * t;
        const y = p.y + (q.y - p.y) * t;
        let strongest = 14;
        let found: Point | null = null;
        for (let s = -reach; s <= reach; s += 0.5) {
          const px = x - d.y * s;
          const py = y + d.x * s;
          if (px < 2 || py < 2 || px > w - 3 || py > h - 3) continue;
          const strength = edgeStrength(px, py, -d.y, d.x);
          if (strength > strongest) {
            strongest = strength;
            found = { x: px, y: py };
          }
        }
        if (found) points.push(found);
      }
      return (points.length >= 20 && fitLine(points)) || { p, d };
    });
    const corners = quad.map((p, i) => {
      const before = lines[(i + 3) % 4];
      const after = lines[i];
      const c = before && after && intersect(before, after);
      return c && distance(c, p) < reach * 4
        ? { x: clamp(c.x, 0, w - 1), y: clamp(c.y, 0, h - 1) }
        : p;
    }) as Quad;
    return isValidQuad(corners) ? corners : quad;
  };

  let bestScore = 0;
  let best: Quad | null = null;
  const radius = Math.max(2, Math.round(Math.max(w, h) / 130));
  for (const mask of masks) {
    const closed = morph(morph(mask, w, h, radius, true), w, h, radius, false);
    const opened = morph(morph(closed, w, h, radius, false), w, h, radius, true);
    const region = largestRegion(opened, w, h);
    if (region.area < n * 0.08) continue;
    const corners = largestQuad(convexHull(region.edge));
    if (!corners) continue;
    const rough = orderCorners(corners);
    if (!isValidQuad(rough)) continue;
    const roughArea = polygonArea(rough);
    // 四角形からはみ出す・欠けるほど低くなる
    const fill = Math.min(region.area, roughArea) / Math.max(region.area, roughArea);
    if (fill < 0.75) continue;

    const quad = refine(rough);
    const area = polygonArea(quad) / n;
    if (area > 0.985) continue;
    // 辺に沿って実際に色の境目があるか。写真の端で切れている辺は確かめられないので半分とする
    const support = quad.map((p, i) => {
      const q = quad[(i + 1) % 4];
      const len = distance(p, q) || 1;
      let hits = 0;
      for (let k = 0; k < 40; k++) {
        const t = 0.05 + (0.9 * k) / 39;
        const x = p.x + (q.x - p.x) * t;
        const y = p.y + (q.y - p.y) * t;
        if (x < 3 || y < 3 || x > w - 4 || y > h - 4) hits += 0.5;
        else if (edgeStrength(x, y, -(q.y - p.y) / len, (q.x - p.x) / len) > 14) hits++;
      }
      return hits / 40;
    });
    const edges = support.reduce((s, v) => s + v, 0) / 4;
    if (edges < 0.6 || Math.min(...support) < 0.25) continue;
    const score = fill ** 2 * edges ** 2 * Math.sqrt(area);
    if (score > bestScore) {
      bestScore = score;
      best = quad;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// 傾きの補正
// ---------------------------------------------------------------------------

/** 切り出した紙の大きさ（長辺 maxEdge 以下。拡大はしない） */
export function outputSize(quad: Quad, maxEdge: number) {
  const width = Math.max(distance(quad[0], quad[1]), distance(quad[3], quad[2]));
  const height = Math.max(distance(quad[0], quad[3]), distance(quad[1], quad[2]));
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** 四隅の内側を、まっすぐな長方形に引き伸ばして取り出す（射影変換） */
export function warp(src: Pixels, quad: Quad, width: number, height: number): Pixels {
  const [p0, p1, p2, p3] = quad;
  const dx1 = p1.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dx2 = p3.x - p2.x;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const gx = (sx * dy2 - dx2 * sy) / det;
  const gy = (dx1 * sy - sx * dy1) / det;
  const ax = p1.x - p0.x + gx * p1.x;
  const bx = p3.x - p0.x + gy * p3.x;
  const ay = p1.y - p0.y + gx * p1.y;
  const by = p3.y - p0.y + gy * p3.y;

  const out = new Uint8ClampedArray(width * height * 4);
  const { data, width: w, height: h } = src;
  for (let y = 0, o = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x++, o += 4) {
      const u = (x + 0.5) / width;
      const z = gx * u + gy * v + 1;
      const px = clamp((ax * u + bx * v + p0.x) / z - 0.5, 0, w - 1);
      const py = clamp((ay * u + by * v + p0.y) / z - 0.5, 0, h - 1);
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const fx = px - x0;
      const fy = py - y0;
      const i00 = (y0 * w + x0) * 4;
      const i10 = x0 < w - 1 ? i00 + 4 : i00;
      const down = y0 < h - 1 ? w * 4 : 0;
      for (let c = 0; c < 3; c++) {
        const top = data[i00 + c] * (1 - fx) + data[i10 + c] * fx;
        const bottom = data[i00 + down + c] * (1 - fx) + data[i10 + down + c] * fx;
        out[o + c] = top * (1 - fy) + bottom * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}

// ---------------------------------------------------------------------------
// 紙を明るくする
// ---------------------------------------------------------------------------

/** 連立一次方程式を解く（ガウスの消去法） */
function solve(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const m = matrix.map((row, i) => [...row, rhs[i]]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(m[i][c]) > Math.abs(m[pivot][c])) pivot = i;
    if (Math.abs(m[pivot][c]) < 1e-9) return null;
    [m[c], m[pivot]] = [m[pivot], m[c]];
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const f = m[i][c] / m[c][c];
      for (let j = c; j <= n; j++) m[i][j] -= f * m[c][j];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

const surfaceTerms = (u: number, v: number) => [1, u, v, u * u, u * v, v * v];

/**
 * 紙の色を、場所によってなだらかに変わる面（2次式）として推定する。
 * 局所的な明るさで割る方法と違い、大きな朱印や太い墨の色を薄めない。
 */
function paperSurface({ data, width: w, height: h }: Pixels) {
  const GRID = 40;
  const cells: { terms: number[]; color: number[]; light: number }[] = [];
  for (let gy = 0; gy < GRID; gy++)
    for (let gx = 0; gx < GRID; gx++) {
      const samples: number[][] = [];
      for (let k = 0; k < 36; k++) {
        const x = Math.floor(((gx + ((k % 6) + 0.5) / 6) / GRID) * w);
        const y = Math.floor(((gy + (Math.floor(k / 6) + 0.5) / 6) / GRID) * h);
        const i = (y * w + x) * 4;
        samples.push([data[i], data[i + 1], data[i + 2]]);
      }
      // 細い字の間の紙の色を拾えるよう、明るい側だけを平均する
      samples.sort((a, b) => b[0] + b[1] + b[2] - (a[0] + a[1] + a[2]));
      const bright = samples.slice(3, 15);
      const color = [0, 1, 2].map((c) => bright.reduce((s, p) => s + p[c], 0) / bright.length);
      cells.push({
        terms: surfaceTerms((gx + 0.5) / GRID, (gy + 0.5) / GRID),
        color,
        light: Math.min(...color),
      });
    }

  const lights = cells.map((c) => c.light).sort((a, b) => a - b);
  const median = lights[lights.length >> 1];
  let used = cells.filter((c) => c.light >= median);
  let coefficients: number[][] | null = null;
  for (let round = 0; round < 8 && used.length >= 60; round++) {
    const matrix = surfaceTerms(0, 0).map((_, i) =>
      surfaceTerms(0, 0).map((_, j) => used.reduce((s, c) => s + c.terms[i] * c.terms[j], 0)),
    );
    const next = [0, 1, 2].map((ch) =>
      solve(
        matrix,
        surfaceTerms(0, 0).map((_, i) => used.reduce((s, c) => s + c.terms[i] * c.color[ch], 0)),
      ),
    );
    if (next.some((c) => !c)) break;
    coefficients = next as number[][];
    const fitted = coefficients;
    // 面より暗い・色の違うところ（墨・朱印・指）は紙ではないので除く
    used = cells.filter((c) =>
      fitted.every((k, ch) => {
        const value = k.reduce((s, a, i) => s + a * c.terms[i], 0);
        return Math.abs(c.color[ch] - value) < Math.max(8, value * 0.08);
      }),
    );
  }
  const mean = [0, 1, 2].map(
    (ch) => used.reduce((s, c) => s + c.color[ch], 0) / Math.max(1, used.length),
  );
  return { coefficients, mean, coverage: used.length / cells.length };
}

/** 仕上がりの紙の色（わずかに温かみのある白） */
const PAPER_WHITE = [252, 250, 245];

/**
 * 影や照明のむらを取り、紙を白くする（渡した画像を書き換える）。
 * 紺紙などの色つきの紙は、白くせずに明るさのむらだけを直す。
 */
export function whitenPaper(image: Pixels): Pixels {
  const { data, width: w, height: h } = image;
  const { coefficients, mean, coverage } = paperSurface(image);
  if (!coefficients || coverage < 0.1) return image;
  const brightest = Math.max(...mean);
  const isWhitePaper = brightest > 90 && Math.min(...mean) / brightest > 0.6;

  const gain = [1, 1, 1];
  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, o += 4) {
      const u = (x + 0.5) / w;
      for (let c = 0; c < 3; c++) {
        const k = coefficients[c];
        const paper =
          k[0] + k[1] * u + k[2] * v + k[3] * u * u + k[4] * u * v + k[5] * v * v;
        // 推定が外れた隅でも、極端に明るくしない
        gain[c] = mean[c] / clamp(paper, mean[c] * 0.5, mean[c] * 1.6);
      }
      if (isWhitePaper) {
        for (let c = 0; c < 3; c++) {
          const ratio = (data[o + c] * gain[c]) / mean[c];
          // 紙の細かなざらつきを飛ばし、墨を少し締める
          data[o + c] = PAPER_WHITE[c] * clamp((ratio - 0.06) / 0.88, 0, 1);
        }
      } else {
        const even = clamp((gain[0] + gain[1] + gain[2]) / 3, 0.7, 1.5);
        for (let c = 0; c < 3; c++) data[o + c] = data[o + c] * even;
      }
    }
  }
  return image;
}
