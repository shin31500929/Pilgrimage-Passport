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

/** 境目とみなす色の差（明るさの対数での差。影の中でも日なたでも同じ基準になる） */
const EDGE = 0.045;
const HOUGH_ANGLES = 180;
const MAX_LINES = 28;

/** 写真の中のまっすぐな境目を、強い順に取り出す（ハフ変換） */
function findLines(channels: Float32Array[], w: number, h: number): Line[] {
  const diagonal = Math.ceil(Math.hypot(w, h));
  const rhoCount = diagonal * 2 + 1;
  const votes = new Float32Array(HOUGH_ANGLES * rhoCount);
  const cos = Array.from({ length: HOUGH_ANGLES }, (_, i) => Math.cos((i * Math.PI) / HOUGH_ANGLES));
  const sin = Array.from({ length: HOUGH_ANGLES }, (_, i) => Math.sin((i * Math.PI) / HOUGH_ANGLES));
  for (let y = 2; y < h - 2; y++)
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      let gx = 0;
      let gy = 0;
      let strength = 0;
      for (const ch of channels) {
        const dx = ch[i + 2] - ch[i - 2];
        const dy = ch[i + 2 * w] - ch[i - 2 * w];
        const m = Math.hypot(dx, dy);
        if (m > strength) {
          strength = m;
          gx = dx;
          gy = dy;
        }
      }
      if (strength < EDGE) continue;
      // 境目の向きに近い直線にだけ投票する。強い境目（墨）だけが目立たないよう重みに上限を付ける
      const weight = Math.min(strength, EDGE * 3);
      const angle = Math.round((Math.atan2(gy, gx) / Math.PI) * HOUGH_ANGLES);
      for (let d = -4; d <= 4; d++) {
        const a = (angle + d + HOUGH_ANGLES * 2) % HOUGH_ANGLES;
        votes[a * rhoCount + Math.round(x * cos[a] + y * sin[a]) + diagonal] += weight;
      }
    }

  const lines: Line[] = [];
  while (lines.length < MAX_LINES) {
    let peak = 0;
    for (let i = 1; i < votes.length; i++) if (votes[i] > votes[peak]) peak = i;
    if (votes[peak] < Math.min(w, h) * 0.15 * EDGE) break;
    const a = Math.floor(peak / rhoCount);
    const rho = (peak % rhoCount) - diagonal;
    lines.push({ p: { x: rho * cos[a], y: rho * sin[a] }, d: { x: -sin[a], y: cos[a] } });
    // 同じ境目を二重に拾わないよう、近くの票を消す
    for (let da = -5; da <= 5; da++) {
      const wrapped = a + da < 0 || a + da >= HOUGH_ANGLES;
      const angle = (a + da + HOUGH_ANGLES) % HOUGH_ANGLES;
      const center = (wrapped ? -rho : rho) + diagonal;
      const from = Math.max(0, center - 5);
      const to = Math.min(rhoCount - 1, center + 5);
      votes.fill(0, angle * rhoCount + from, angle * rhoCount + to + 1);
    }
  }
  return lines;
}

/**
 * 写真から紙の四隅を探す。見つからなければ null。
 * まっすぐな境目4本の組み合わせのうち、内側と外側の色の差が辺全体で続くものを紙とみなす。
 * 写真は長辺400px程度に縮小して渡す（座標は渡した画像のピクセル単位）。
 */
export function detectPaper({ data, width: w, height: h }: Pixels): Quad | null {
  const channels = [0, 1, 2].map((c) =>
    boxBlur(
      Float32Array.from({ length: w * h }, (_, i) => Math.log(data[i * 4 + c] + 12)),
      w,
      h,
      1,
    ),
  );

  /** 点の両側の色の差。写真の端に近くて比べられなければ null */
  const sideDifference = (x: number, y: number, nx: number, ny: number) => {
    const ax = Math.round(x + nx * 2.5);
    const ay = Math.round(y + ny * 2.5);
    const bx = Math.round(x - nx * 2.5);
    const by = Math.round(y - ny * 2.5);
    if (Math.min(ax, ay, bx, by) < 0 || Math.max(ax, bx) >= w || Math.max(ay, by) >= h) return null;
    return channels.map((ch) => ch[ay * w + ax] - ch[by * w + bx]);
  };

  /**
   * 辺に沿って、同じ向きの色の差が続いている割合。
   * 格子柄や木目のように差の向きがばらばらな線は低くなる。from・to は辺の長さに対する割合
   */
  const support = (p: Point, q: Point, from: number, to: number, samples: number) => {
    const len = distance(p, q) || 1;
    const nx = -(q.y - p.y) / len;
    const ny = (q.x - p.x) / len;
    const differences: number[][] = [];
    const mean = [0, 0, 0];
    let outside = 0;
    for (let k = 0; k < samples; k++) {
      const t = from + ((to - from) * (k + 0.5)) / samples;
      const d = sideDifference(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, nx, ny);
      if (!d) {
        outside++;
        continue;
      }
      differences.push(d);
      d.forEach((v, c) => (mean[c] += v));
    }
    const norm = Math.hypot(...mean) || 1;
    const hits = differences.filter(
      (d) => (d[0] * mean[0] + d[1] * mean[1] + d[2] * mean[2]) / norm > EDGE,
    ).length;
    // 写真の端で切れている辺は確かめられないので半分とする
    return (hits + outside * 0.5) / samples;
  };

  const evaluate = (quad: Quad, samples: number) => {
    const area = polygonArea(quad) / (w * h);
    if (area < 0.12 || area > 0.97) return 0;
    let total = 0;
    let weakest = 1;
    let beyond = 0;
    for (let i = 0; i < 4; i++) {
      const p = quad[i];
      const q = quad[(i + 1) % 4];
      const s = support(p, q, 0.04, 0.96, samples);
      if (s < 0.4) return 0;
      weakest = Math.min(weakest, s);
      total += s / 4;
      // 角を越えて続く線は、紙の辺ではなく机や床の模様のことが多い
      const inFrame = (t: number) => {
        const x = p.x + (q.x - p.x) * t;
        const y = p.y + (q.y - p.y) * t;
        return x > 3 && y > 3 && x < w - 4 && y < h - 4;
      };
      if (inFrame(-0.12)) beyond += support(p, q, -0.12, -0.03, 6) / 8;
      if (inFrame(1.12)) beyond += support(p, q, 1.03, 1.12, 6) / 8;
    }
    return total ** 4 * weakest * (1 - 0.4 * beyond) * area ** 0.3;
  };

  // 紙が写真からはみ出しているときのために、写真の端も候補に入れる
  const lines: Line[] = [
    ...findLines(channels, w, h),
    { p: { x: 0, y: 0 }, d: { x: 1, y: 0 } },
    { p: { x: 0, y: h - 1 }, d: { x: 1, y: 0 } },
    { p: { x: 0, y: 0 }, d: { x: 0, y: 1 } },
    { p: { x: w - 1, y: 0 }, d: { x: 0, y: 1 } },
  ];
  const angleBetween = (a: Line, b: Line) =>
    Math.acos(Math.min(1, Math.abs(a.d.x * b.d.x + a.d.y * b.d.y)));
  const center = { x: w / 2, y: h / 2 };
  const offset = (l: Line) => (center.x - l.p.x) * l.d.y - (center.y - l.p.y) * l.d.x;
  // 向かい合う辺の候補（ほぼ平行で、ある程度離れている2本）
  const pairs: [Line, Line][] = [];
  lines.forEach((a, i) =>
    lines.slice(i + 1).forEach((b) => {
      if (angleBetween(a, b) > Math.PI / 6) return;
      const sameWay = a.d.x * b.d.x + a.d.y * b.d.y > 0 ? 1 : -1;
      if (Math.abs(offset(a) - sameWay * offset(b)) > Math.min(w, h) * 0.2) pairs.push([a, b]);
    }),
  );

  const slack = Math.max(w, h) * 0.02;
  const candidates: { quad: Quad; score: number }[] = [];
  pairs.forEach(([a, b], i) => {
    for (const [c, d] of pairs.slice(i + 1)) {
      if (angleBetween(a, c) < Math.PI / 3.6) continue;
      const corners = [intersect(a, c), intersect(c, b), intersect(b, d), intersect(d, a)];
      if (
        !corners.every(
          (p) => p && p.x > -slack && p.y > -slack && p.x < w + slack && p.y < h + slack,
        )
      )
        continue;
      const quad = orderCorners(corners as Point[]);
      if (!isValidQuad(quad)) continue;
      const score = evaluate(quad, 14);
      if (score > 0) candidates.push({ quad, score });
    }
  });

  /** 各辺を、近くの一番はっきりした境目に合わせ直す */
  const refine = (quad: Quad): Quad => {
    const reach = Math.max(4, Math.round(Math.max(w, h) * 0.012));
    const sides = quad.map((p, i): Line => {
      const q = quad[(i + 1) % 4];
      const len = distance(p, q);
      const d = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
      const points: Point[] = [];
      for (let k = 0; k < 60; k++) {
        const t = 0.04 + (0.92 * k) / 59;
        let strongest = EDGE;
        let found: Point | null = null;
        for (let s = -reach; s <= reach; s += 0.5) {
          const x = p.x + (q.x - p.x) * t - d.y * s;
          const y = p.y + (q.y - p.y) * t + d.x * s;
          const difference = sideDifference(x, y, -d.y, d.x);
          const strength = difference ? Math.hypot(...difference) : 0;
          if (strength > strongest) {
            strongest = strength;
            found = { x, y };
          }
        }
        if (found) points.push(found);
      }
      return (points.length >= 20 && fitLine(points)) || { p, d };
    });
    const corners = quad.map((p, i) => {
      const c = intersect(sides[(i + 3) % 4], sides[i]) ?? p;
      const near = distance(c, p) < reach * 3 ? c : p;
      return { x: clamp(near.x, 0, w - 1), y: clamp(near.y, 0, h - 1) };
    }) as Quad;
    return isValidQuad(corners) ? corners : quad;
  };

  // 粗く絞ってから、境目に合わせ直して細かく比べる
  candidates.sort((a, b) => b.score - a.score);
  let best: Quad | null = null;
  let bestScore = 0.2;
  for (const { quad } of candidates.slice(0, 12)) {
    const refined = refine(quad);
    const score = evaluate(refined, 50);
    if (score > bestScore) {
      bestScore = score;
      best = refined;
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
 * 紺紙などの色つきの紙は、色を損なわないよう何もしない。
 */
export function whitenPaper(image: Pixels): Pixels {
  const { data, width: w, height: h } = image;
  const { coefficients, mean, coverage } = paperSurface(image);
  if (!coefficients || coverage < 0.1) return image;
  const brightest = Math.max(...mean);
  const isWhitePaper = brightest > 90 && Math.min(...mean) / brightest > 0.6;
  if (!isWhitePaper) return image;

  for (let y = 0, o = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++, o += 4) {
      const u = (x + 0.5) / w;
      for (let c = 0; c < 3; c++) {
        const k = coefficients[c];
        const paper = k[0] + k[1] * u + k[2] * v + k[3] * u * u + k[4] * u * v + k[5] * v * v;
        // 推定が外れた隅でも、極端に明るくしない
        const ratio = data[o + c] / clamp(paper, mean[c] * 0.5, mean[c] * 1.6);
        // 紙の細かなざらつきを飛ばし、墨を少し締める
        data[o + c] = PAPER_WHITE[c] * clamp((ratio - 0.06) / 0.88, 0, 1);
      }
    }
  }
  return image;
}
