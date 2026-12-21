import type { Metadata } from "next";
import { ShrineMap } from "./shrine-map";

export const metadata: Metadata = { title: "地図" };

export default async function MapPage({ searchParams }: PageProps<"/map">) {
  const { lat, lng } = await searchParams;
  const focusLat = Number(lat);
  const focusLng = Number(lng);
  const focus =
    typeof lat === "string" &&
    typeof lng === "string" &&
    Number.isFinite(focusLat) &&
    Number.isFinite(focusLng)
      ? { lat: focusLat, lng: focusLng }
      : null;

  return <ShrineMap focus={focus} />;
}
