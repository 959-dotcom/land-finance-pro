export type MapClickEvent = { latLng?: { lat: () => number; lng: () => number } | null };

export type MapListener = { remove: () => void };

export type ClickMap = {
  addListener: (name: string, handler: (event: MapClickEvent) => void) => MapListener;
};

export type MapClickSession = {
  readonly map: ClickMap | null;
  sync: (next: ClickMap | null | undefined) => void;
  dispose: () => void;
};

/**
 * ผูกคลิกกับแผนที่ของรอบที่เมานต์นี้เท่านั้น
 * ตัวโหลด Google Maps อยู่ตลอดอายุหน้า ถอดหมุดแล้วสร้างใหม่ต้องไม่ใช้ตัวฟังของรอบก่อน
 */
export function bindMapClicks(onChange: (latitude: string, longitude: string) => void): MapClickSession {
  let disposed = false;
  let map: ClickMap | null = null;
  let listener: MapListener | null = null;

  const handle = (event: MapClickEvent) => {
    if (disposed) return;
    const point = event.latLng;
    if (!point) return;
    onChange(point.lat().toFixed(6), point.lng().toFixed(6));
  };

  return {
    get map() {
      return map;
    },
    sync(next) {
      if (disposed || !next || next === map) return;
      detach(listener);
      listener = null;
      map = next;
      listener = next.addListener("click", handle);
    },
    dispose() {
      disposed = true;
      detach(listener);
      listener = null;
      map = null;
    },
  };
}

function detach(listener: MapListener | null) {
  if (!listener) return;
  try {
    listener.remove();
  } catch {
    // แผนที่รอบก่อนถูกถอดจากหน้าไปแล้ว
  }
}
