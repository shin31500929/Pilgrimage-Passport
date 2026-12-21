"use client";

import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";
import { useEffect, useRef, useState } from "react";
import type { MapShrines, ShrineKind } from "@/lib/database.types";
import { PREFECTURES } from "@/lib/format";
import { PREFECTURE_BOUNDS } from "@/lib/prefecture-bounds";

type MapShrine = MapShrines["shrines"][number];
type Prefecture = (typeof PREFECTURES)[number];
type VisitFilter = "all" | "visited" | "unvisited";
type Filters = {
  kinds: Record<"shrine" | "temple", boolean>;
  visit: VisitFilter;
  /** 空文字は全国 */
  prefecture: Prefecture | "";
};

/**
 * これより拡大したら全寺社を表示する（それ以下は自分が参拝した寺社だけ）。
 * 都道府県を選んでいるときは件数が限られるので、拡大しなくても表示する
 */
const MIN_ZOOM_FOR_ALL = 12;
const JAPAN_VIEW = { center: [36.2, 137.8] as [number, number], zoom: 5 };
const VIEW_STORAGE_KEY = "shrine-map-view";
const FILTERS_STORAGE_KEY = "shrine-map-filters";
const DEFAULT_FILTERS: Filters = {
  kinds: { shrine: true, temple: true },
  visit: "all",
  prefecture: "",
};

const KIND_COLORS: Record<ShrineKind, string> = {
  shrine: "#c2412d",
  temple: "#5b4a8a",
  other: "#57534e",
};
const KIND_LABELS: Record<ShrineKind, string> = { shrine: "神社", temple: "寺院", other: "その他" };

const TILE_ATTRIBUTION =
  '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener noreferrer">地理院タイル</a>';
const DATA_ATTRIBUTION =
  '寺社: <a href="https://www.houjin-bangou.nta.go.jp/" target="_blank" rel="noopener noreferrer">国税庁法人番号公表サイト</a>・<a href="https://nlftp.mlit.go.jp/isj/" target="_blank" rel="noopener noreferrer">国土交通省位置参照情報</a>を加工';
const OSM_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>';

function loadSavedView() {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_STORAGE_KEY) ?? "null");
    if (
      saved &&
      Number.isFinite(saved.lat) &&
      Number.isFinite(saved.lng) &&
      Number.isFinite(saved.zoom)
    ) {
      return { center: [saved.lat, saved.lng] as [number, number], zoom: saved.zoom as number };
    }
  } catch {
    // 保存された表示位置が壊れていたら日本全体を表示する
  }
  return JAPAN_VIEW;
}

/** 寺社ページから地図に戻ったときのために、タブを閉じるまでフィルターを覚えておく */
function loadSavedFilters(): Filters {
  try {
    const saved = JSON.parse(sessionStorage.getItem(FILTERS_STORAGE_KEY) ?? "null");
    if (saved) {
      return {
        kinds: { shrine: saved.kinds?.shrine !== false, temple: saved.kinds?.temple !== false },
        visit: ["visited", "unvisited"].includes(saved.visit) ? saved.visit : "all",
        prefecture: PREFECTURES.includes(saved.prefecture) ? saved.prefecture : "",
      };
    }
  } catch {
    // 保存されたフィルターが壊れていたら使わない
  }
  return DEFAULT_FILTERS;
}

function popupContent(s: MapShrine) {
  // 寺社名は外部データなので textContent で入れる
  const root = document.createElement("div");
  root.className = "space-y-1";
  const kind = document.createElement("p");
  kind.className = "text-xs text-stone-500";
  kind.textContent =
    KIND_LABELS[s.kind] +
    (s.visited ? "・参拝済み" : "") +
    (s.has_goshuin ? "・御朱印あり" : "") +
    (s.location_precision === "town" || s.location_precision === "city" ? "・位置はおおよそ" : "");
  const name = document.createElement("p");
  name.className = "text-base font-bold text-stone-900";
  name.textContent = s.name;
  const link = document.createElement("a");
  link.href = `/shrines/${s.id}`;
  link.className = "text-sm text-vermilion underline";
  link.textContent = "詳しく見る・記録する";
  root.append(kind, name, link);
  return root;
}

type MapContext = {
  map: Leaflet.Map | null;
  L: typeof Leaflet | null;
  layer: Leaflet.LayerGroup | null;
  filters: Filters;
  /** 古い読み込み結果で上書きしないための通し番号 */
  requestId: { current: number };
  setStatus: (status: string) => void;
};

/** 表示範囲の寺社を読み込んでピンを描く */
async function loadShrines({ map, L, layer, filters, requestId: counter, setStatus }: MapContext) {
  if (!map || !L || !layer) return;

  const { kinds, visit, prefecture } = filters;
  const showsUnvisited = prefecture !== "" || map.getZoom() >= MIN_ZOOM_FOR_ALL;
  if (!kinds.shrine && !kinds.temple) {
    counter.current++; // 読み込み中の結果は使わない
    layer.clearLayers();
    setStatus("神社・寺院のどちらかを選んでください。");
    return;
  }
  if (visit === "unvisited" && !showsUnvisited) {
    counter.current++;
    layer.clearLayers();
    setStatus("未参拝の寺社は、地図を拡大するか都道府県を選ぶと表示されます。");
    return;
  }

  const b = map.getBounds();
  const params = new URLSearchParams({
    s: String(b.getSouth()),
    w: String(b.getWest()),
    n: String(b.getNorth()),
    e: String(b.getEast()),
  });
  // 両方選んでいるときは、種別が「その他」の寺社も含めてすべて表示する
  if (!kinds.shrine || !kinds.temple) params.set("kinds", kinds.shrine ? "shrine" : "temple");
  if (prefecture) params.set("pref", prefecture);
  if (visit === "unvisited") params.set("recorded", "0");
  else if (visit === "visited" || !showsUnvisited) params.set("recorded", "1");
  const requestId = ++counter.current;
  setStatus("読み込み中…");
  let json: MapShrines;
  try {
    const res = await fetch(`/api/shrines/in-bounds?${params}`);
    if (!res.ok) throw new Error(String(res.status));
    json = await res.json();
  } catch {
    if (requestId === counter.current)
      setStatus("寺社を読み込めませんでした。地図を動かすと再読み込みします。");
    return;
  }
  if (requestId !== counter.current) return; // 新しい読み込みが始まっている

  const { shrines, total } = json;
  layer.clearLayers();
  for (const s of shrines) {
    const mine = s.visited || s.has_goshuin;
    const color = KIND_COLORS[s.kind];
    L.circleMarker([s.latitude, s.longitude], {
      radius: mine ? 8 : 6,
      color: mine ? "#a16207" : color,
      weight: mine ? 3 : 2,
      fillColor: color,
      fillOpacity: mine ? 0.95 : 0.35,
    })
      .bindTooltip(s.name, { direction: "top", offset: [0, -6] })
      .bindPopup(() => popupContent(s))
      .addTo(layer);
  }

  const usesOsm = shrines.some((s) => s.from_osm);
  if (usesOsm) map.attributionControl.addAttribution(OSM_ATTRIBUTION);
  else map.attributionControl.removeAttribution(OSM_ATTRIBUTION);

  const label = { all: "", visited: "参拝済み・御朱印ありの", unvisited: "未参拝の" }[visit];
  if (visit === "all" && !showsUnvisited) {
    setStatus(
      `参拝した寺社 ${total.toLocaleString()} 件を表示中。地図を拡大するか都道府県を選ぶと、まだ参拝していない寺社も表示されます。`,
    );
  } else if (total > shrines.length) {
    setStatus(
      `この範囲の${prefecture && `${prefecture}の`}${label}寺社 ${total.toLocaleString()} 件のうち ${shrines.length.toLocaleString()} 件を表示しています。拡大するとすべて表示されます。`,
    );
  } else {
    setStatus(`この範囲の${prefecture && `${prefecture}の`}${label}寺社 ${total.toLocaleString()} 件`);
  }
}

/** focus を渡すとその地点を拡大して表示する（寺社ページの「地図で見る」から） */
export function ShrineMap({ focus }: { focus: { lat: number; lng: number } | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const layerRef = useRef<Leaflet.LayerGroup | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const requestRef = useRef(0);

  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [status, setStatus] = useState("読み込み中…");
  const [locating, setLocating] = useState(false);
  const filtersRef = useRef(filters);

  function reload() {
    return loadShrines({
      map: mapRef.current,
      L: leafletRef.current,
      layer: layerRef.current,
      filters: filtersRef.current,
      requestId: requestRef,
      setStatus,
    });
  }

  /** 地図の移動とフィルターの変更が続いたときは、最後に1回だけ読み込む */
  function scheduleReload() {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(reload, 250);
  }

  function changeFilters(change: Partial<Filters>) {
    const next = { ...filters, ...change };
    setFilters(next);
    filtersRef.current = next;
    sessionStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(next));
    if (change.prefecture) {
      mapRef.current?.fitBounds(PREFECTURE_BOUNDS[change.prefecture], { animate: false });
    }
    scheduleReload();
  }

  // 地図の作成（1回だけ）
  useEffect(() => {
    let cancelled = false;
    let map: Leaflet.Map | null = null;

    import("leaflet").then((L) => {
      if (cancelled || !containerRef.current) return;
      leafletRef.current = L;
      const view = focus
        ? { center: [focus.lat, focus.lng] as [number, number], zoom: 16 }
        : loadSavedView();
      map = L.map(containerRef.current, { preferCanvas: true, zoomControl: true }).setView(
        view.center,
        view.zoom,
      );
      L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", {
        attribution: TILE_ATTRIBUTION,
        maxZoom: 18,
      }).addTo(map);
      map.attributionControl.setPrefix(false);
      map.attributionControl.addAttribution(DATA_ATTRIBUTION);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;

      map.on("moveend", () => {
        const c = map!.getCenter();
        localStorage.setItem(
          VIEW_STORAGE_KEY,
          JSON.stringify({ lat: c.lat, lng: c.lng, zoom: map!.getZoom() }),
        );
        scheduleReload();
      });
      // 寺社ページから場所を見に来たときは、その寺社が隠れないようにフィルターを使わない
      if (!focus) {
        const saved = loadSavedFilters();
        filtersRef.current = saved;
        setFilters(saved);
      }
      reload();
    });

    return () => {
      cancelled = true;
      clearTimeout(timerRef.current);
      map?.remove();
      mapRef.current = null;
    };
    // 地図は最初の表示位置で1回だけ作る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function showCurrentLocation() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 14);
      },
      () => {
        setLocating(false);
        setStatus("現在地を取得できませんでした。");
      },
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <fieldset className="flex items-center gap-3">
          <legend className="sr-only">種類</legend>
          {(["shrine", "temple"] as const).map((k) => (
            <label key={k} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={filters.kinds[k]}
                onChange={(e) =>
                  changeFilters({ kinds: { ...filters.kinds, [k]: e.target.checked } })
                }
                className="accent-vermilion"
              />
              <span
                aria-hidden
                className="inline-block size-3 rounded-full"
                style={{ backgroundColor: KIND_COLORS[k] }}
              />
              {KIND_LABELS[k]}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2">
          <span className="text-stone-600">参拝</span>
          <select
            value={filters.visit}
            onChange={(e) => changeFilters({ visit: e.target.value as VisitFilter })}
            className="rounded-md border border-stone-300 bg-white px-2 py-1"
          >
            <option value="all">すべて</option>
            <option value="visited">参拝済み・御朱印あり</option>
            <option value="unvisited">未参拝</option>
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-stone-600">都道府県</span>
          <select
            value={filters.prefecture}
            onChange={(e) => changeFilters({ prefecture: e.target.value as Prefecture | "" })}
            className="rounded-md border border-stone-300 bg-white px-2 py-1"
          >
            <option value="">全国</option>
            {PREFECTURES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={showCurrentLocation}
          disabled={locating}
          className="rounded-md border border-stone-300 bg-white px-3 py-1 text-stone-700 hover:border-vermilion hover:text-vermilion disabled:opacity-60"
        >
          {locating ? "取得中…" : "現在地へ"}
        </button>
      </div>
      <div
        ref={containerRef}
        className="h-[70vh] min-h-[360px] w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-100"
      />
      <p className="text-sm text-stone-600" aria-live="polite">
        {status}
      </p>
      <p className="text-xs text-stone-500">
        大きい丸は参拝済み・御朱印ありの寺社です。法人番号データの所在地から位置を割り出しているため、ずれていることがあります。
      </p>
    </div>
  );
}
