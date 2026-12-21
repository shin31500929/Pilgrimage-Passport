"use client";

import { useEffect, useRef, useState } from "react";
import type { Point, Quad } from "@/lib/scan";
import {
  type ScanMode,
  type ScanSettings,
  type ScanSource,
  renderScanPreview,
} from "@/lib/scan-image";

const CORNER_LABELS = ["左上", "右上", "右下", "左下"];
const MODES: { value: ScanMode; label: string }[] = [
  { value: "scan", label: "スキャン風（紙を白く）" },
  { value: "crop", label: "切り抜きだけ（色はそのまま）" },
  { value: "none", label: "写真のまま" },
];
const LOUPE_SIZE = 112;
const LOUPE_ZOOM = 2.5;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 指で隠れる角を拡大して見せる */
function Loupe({ source, point }: { source: ScanSource; point: Point }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const { small } = source;
    const span = LOUPE_SIZE / LOUPE_ZOOM;
    ctx.fillStyle = "#292524";
    ctx.fillRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    ctx.drawImage(
      small,
      point.x * small.width - span / 2,
      point.y * small.height - span / 2,
      span,
      span,
      0,
      0,
      LOUPE_SIZE,
      LOUPE_SIZE,
    );
    ctx.strokeStyle = "#d3381c";
    ctx.beginPath();
    ctx.moveTo(LOUPE_SIZE / 2, 0);
    ctx.lineTo(LOUPE_SIZE / 2, LOUPE_SIZE);
    ctx.moveTo(0, LOUPE_SIZE / 2);
    ctx.lineTo(LOUPE_SIZE, LOUPE_SIZE / 2);
    ctx.stroke();
  }, [source, point]);
  return (
    <canvas
      ref={ref}
      width={LOUPE_SIZE}
      height={LOUPE_SIZE}
      aria-hidden
      // 動かしている角と反対側に出す
      className={`pointer-events-none absolute top-2 rounded-full border-2 border-white shadow-lg ${
        point.x < 0.5 ? "right-2" : "left-2"
      }`}
    />
  );
}

/** 紙の四隅を合わせ、仕上がりを確かめる */
export function ScanEditor({
  source,
  settings,
  onChange,
}: {
  source: ScanSource;
  settings: ScanSettings;
  onChange: (next: ScanSettings) => void;
}) {
  const photoRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const { mode, corners } = settings;
  const cropping = mode !== "none";

  useEffect(() => {
    const canvas = photoRef.current;
    if (!canvas) return;
    canvas.width = source.small.width;
    canvas.height = source.small.height;
    canvas.getContext("2d")?.drawImage(source.small, 0, 0);
  }, [source, cropping]);

  // 動かしている間は間引いて、止まったら仕上がりを作り直す
  useEffect(() => {
    const timer = setTimeout(() => {
      const canvas = previewRef.current;
      if (!canvas) return;
      try {
        const result = renderScanPreview(source, settings);
        canvas.width = result.width;
        canvas.height = result.height;
        canvas.getContext("2d")?.drawImage(result, 0, 0);
        setPreviewError(null);
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : "仕上がりを表示できませんでした。");
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [source, settings]);

  function moveCorner(index: number, to: Point) {
    const next = corners.map((p, i) =>
      i === index ? { x: clamp01(to.x), y: clamp01(to.y) } : p,
    ) as Quad;
    onChange({ ...settings, corners: next });
  }

  function handlePointerMove(index: number, event: React.PointerEvent) {
    const rect = photoRef.current?.getBoundingClientRect();
    if (dragging !== index || !rect) return;
    moveCorner(index, {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    });
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent) {
    const step = event.shiftKey ? 0.02 : 0.003;
    const delta = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    moveCorner(index, { x: corners[index].x + delta.x, y: corners[index].y + delta.y });
  }

  function turn(by: number) {
    onChange({ ...settings, turns: (settings.turns + by + 4) % 4 });
  }

  const smallButton =
    "rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-800 hover:bg-stone-50";

  return (
    <div className="space-y-4">
      <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-800">
        <legend className="mb-1 font-medium text-stone-700">仕上げ</legend>
        {MODES.map((m) => (
          <label key={m.value} className="flex items-center gap-1.5">
            <input
              type="radio"
              name="scan_mode"
              value={m.value}
              checked={mode === m.value}
              onChange={() => onChange({ ...settings, mode: m.value })}
              className="accent-vermilion"
            />
            {m.label}
          </label>
        ))}
      </fieldset>

      <div className={cropping ? "grid items-start gap-6 sm:grid-cols-2" : ""}>
        {cropping && (
          <div className="space-y-2">
            <p className={`text-sm ${source.detected ? "text-stone-600" : "text-vermilion"}`}>
              {source.detected
                ? "ずれていたら、丸を動かして紙の四隅に合わせてください。"
                : "紙を自動で見つけられませんでした。丸を動かして紙の四隅に合わせてください。"}
            </p>
            <div className="relative mx-auto w-fit select-none">
              <canvas
                ref={photoRef}
                role="img"
                aria-label="選んだ写真"
                className="block max-h-[60vh] max-w-full rounded-md"
              />
              <svg
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                aria-hidden
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <path
                  d={`M0 0H1V1H0Z M${corners.map((p) => `${p.x} ${p.y}`).join("L")}Z`}
                  fillRule="evenodd"
                  className="fill-black/45"
                />
                <polygon
                  points={corners.map((p) => `${p.x},${p.y}`).join(" ")}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth={2}
                  className="fill-none stroke-vermilion"
                />
              </svg>
              {corners.map((p, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${CORNER_LABELS[i]}の角（矢印キーでも動かせます）`}
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                  onPointerDown={(ev) => {
                    ev.currentTarget.setPointerCapture(ev.pointerId);
                    setDragging(i);
                  }}
                  onPointerMove={(ev) => handlePointerMove(i, ev)}
                  onPointerUp={() => setDragging(null)}
                  onPointerCancel={() => setDragging(null)}
                  onKeyDown={(ev) => handleKeyDown(i, ev)}
                  className="group absolute flex size-11 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none items-center justify-center rounded-full focus:outline-none"
                >
                  <span className="size-5 rounded-full border-2 border-vermilion bg-white/70 shadow group-focus-visible:ring-4 group-focus-visible:ring-vermilion/50" />
                </button>
              ))}
              {dragging !== null && <Loupe source={source} point={corners[dragging]} />}
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => onChange({ ...settings, corners: source.initialCorners })}
                className={smallButton}
              >
                四隅を最初に戻す
              </button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm text-stone-600">仕上がり</p>
          {previewError && (
            <p role="alert" className="text-sm text-red-700">
              {previewError}
            </p>
          )}
          <canvas
            ref={previewRef}
            role="img"
            aria-label="仕上がりのプレビュー"
            className={`mx-auto block max-h-[60vh] max-w-full rounded-md border border-stone-200 shadow-sm ${
              previewError ? "hidden" : ""
            }`}
          />
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => turn(-1)} className={smallButton}>
              ↺ 左に90°回す
            </button>
            <button type="button" onClick={() => turn(1)} className={smallButton}>
              ↻ 右に90°回す
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
