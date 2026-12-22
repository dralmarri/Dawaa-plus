/**
 * Nearby pharmacies from OpenStreetMap (free, no API key), via the
 * public Overpass API. The user's location is sent to the Overpass
 * server only to run this search; nothing is stored.
 */
import { isAlwaysOpen, openStateAt, type OpenState } from "./openingHours";

export interface Pharmacy {
  id: string;
  name: string;
  lat: number;
  lon: number;
  distanceKm: number;
  phone?: string;
  openingHours?: string;
  alwaysOpen: boolean;
  openNow: OpenState;
}

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function toPharmacies(
  elements: OverpassElement[],
  lat: number,
  lon: number,
  lang: "ar" | "en",
  now: Date = new Date(),
): Pharmacy[] {
  const list: Pharmacy[] = [];
  for (const el of elements) {
    const pLat = el.lat ?? el.center?.lat;
    const pLon = el.lon ?? el.center?.lon;
    if (pLat === undefined || pLon === undefined) continue;
    const tags = el.tags || {};
    const name =
      (lang === "ar" ? tags["name:ar"] || tags.name || tags["name:en"] : tags["name:en"] || tags.name || tags["name:ar"]) ||
      (lang === "ar" ? "صيدلية" : "Pharmacy");
    const hours = tags.opening_hours;
    list.push({
      id: `${el.type}/${el.id}`,
      name,
      lat: pLat,
      lon: pLon,
      distanceKm: distanceKm(lat, lon, pLat, pLon),
      phone: tags.phone || tags["contact:phone"],
      openingHours: hours,
      alwaysOpen: isAlwaysOpen(hours),
      openNow: openStateAt(hours, now),
    });
  }
  return list.sort((a, b) => a.distanceKm - b.distanceKm);
}

async function query(radiusM: number, lat: number, lon: number, signal?: AbortSignal): Promise<OverpassElement[]> {
  const q = `[out:json][timeout:20];(node["amenity"="pharmacy"](around:${radiusM},${lat},${lon});way["amenity"="pharmacy"](around:${radiusM},${lat},${lon}););out center tags 80;`;
  let lastError: unknown;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(q),
        signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return json.elements || [];
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      lastError = e;
    }
  }
  throw lastError ?? new Error("Overpass unavailable");
}

/** Pharmacies within 5 km, widening to 15 km when there are few. */
export async function findNearbyPharmacies(
  lat: number,
  lon: number,
  lang: "ar" | "en",
  signal?: AbortSignal,
): Promise<Pharmacy[]> {
  let elements = await query(5000, lat, lon, signal);
  if (elements.length < 5) elements = await query(15000, lat, lon, signal);
  return toPharmacies(elements, lat, lon, lang);
}

/** Map link for directions in the phone's own maps app. */
export function directionsUrl(p: { lat: number; lon: number }, ios: boolean): string {
  return ios
    ? `https://maps.apple.com/?daddr=${p.lat},${p.lon}`
    : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
}

/** OpenStreetMap embed (no key) centred on a point. */
export function embedMapUrl(center: { lat: number; lon: number }, marker: { lat: number; lon: number }, spanKm = 2): string {
  const dLat = spanKm / 111;
  const dLon = spanKm / (111 * Math.cos((center.lat * Math.PI) / 180));
  const bbox = [center.lon - dLon, center.lat - dLat, center.lon + dLon, center.lat + dLat].map((n) => n.toFixed(5)).join(",");
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${marker.lat},${marker.lon}`;
}
