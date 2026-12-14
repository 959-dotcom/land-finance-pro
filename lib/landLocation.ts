/** พิกัดที่ดินว่างได้ ช่องว่างต้องเป็น null ตามการบันทึกตัวเลขที่ว่างของสัญญา */
export const MISSING_LAND_PIN_WARNING = "ยังไม่ได้ปักหมุดตำแหน่งที่ดิน สามารถเพิ่มภายหลังได้";

export function optionalNumericText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function landHasPin(latitude: string, longitude: string) {
  return Boolean(latitude.trim() && longitude.trim());
}

/**
 * ลิงก์แผนที่จากพิกัดทั้งคู่เท่านั้น
 * ช่องว่างห้ามกลายเป็น https://www.google.com/maps?q=,
 */
export function landMapUrl(mapUrl: string, latitude: string, longitude: string): string | null {
  const explicit = mapUrl.trim();
  if (explicit) return explicit;
  if (!landHasPin(latitude, longitude)) return null;
  return `https://www.google.com/maps?q=${latitude.trim()},${longitude.trim()}`;
}

export function landAssetLocation(input: { latitude: string; longitude: string; mapUrl: string }) {
  return {
    latitude: optionalNumericText(input.latitude),
    longitude: optionalNumericText(input.longitude),
    map_url: landMapUrl(input.mapUrl, input.latitude, input.longitude),
  };
}

export function landPinStatus(latitude: string, longitude: string) {
  if (!landHasPin(latitude, longitude)) {
    return { pinned: false as const, label: MISSING_LAND_PIN_WARNING };
  }
  return { pinned: true as const, label: `${latitude.trim()}, ${longitude.trim()}` };
}

/** ลิงก์ที่เปิดได้จริง ไม่ใช่สตริงว่างหรือ q ที่ไม่มีพิกัด */
export function usableMapHref(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const query = url.searchParams.get("q") ?? url.searchParams.get("query");
  if (query != null && query.replace(/,/g, "").trim() === "") return null;
  return raw;
}
