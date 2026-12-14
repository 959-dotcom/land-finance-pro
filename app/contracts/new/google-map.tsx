"use client";

import { useEffect, useRef } from "react";
import { importGoogleMapsLibrary } from "@/lib/googleMapsLoader";
import { mapCamera } from "@/lib/mapLink";
import { bindMapClicks, type ClickMap } from "@/lib/mapClickSession";

type PannableMap = ClickMap & { panTo: (point: { lat: number; lng: number }) => void };

type MapModule = {
  Map?: new (element: HTMLElement, options: { center: { lat: number; lng: number }; zoom: number }) => PannableMap;
};

type MapElement = HTMLElement & { innerMap?: PannableMap };

async function waitForInner(map: MapElement) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (map.innerMap) return map.innerMap;
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }
  return null;
}

function clearMapListeners(map: PannableMap | null) {
  const maps = (window as Window & { google?: { maps?: { event?: { clearInstanceListeners?: (target: object) => void } } } }).google?.maps;
  if (!map || !maps?.event?.clearInstanceListeners) return;
  try {
    maps.event.clearInstanceListeners(map);
  } catch {
    // อินสแตนซ์ถูกรีเซ็ตไปแล้วตอนถอดออกจากหน้า
  }
}

export default function GoogleMap({
  apiKey,
  latitude,
  longitude,
  onChange,
  onFail,
}: {
  apiKey: string;
  latitude: string;
  longitude: string;
  onChange: (latitude: string, longitude: string) => void;
  onFail: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const onFailRef = useRef(onFail);
  const mapRef = useRef<PannableMap | null>(null);
  const initialCamera = useRef(mapCamera(latitude, longitude));
  onChangeRef.current = onChange;
  onFailRef.current = onFail;

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let disposed = false;
    let fallback: MapElement | null = null;
    let watch = 0;
    const camera = initialCamera.current;
    const session = bindMapClicks((lat, lng) => {
      if (!disposed) onChangeRef.current(lat, lng);
    });

    const adopt = (map: PannableMap | null | undefined) => {
      if (disposed || !map) return;
      session.sync(map);
      mapRef.current = map;
    };

    (async () => {
      try {
        const imported = await importGoogleMapsLibrary<MapModule>(apiKey);
        if (disposed || host.current !== node) return;
        if (typeof imported?.Map === "function") {
          const map = new imported.Map(node, { center: { lat: camera.lat, lng: camera.lng }, zoom: camera.zoom });
          if (disposed) {
            clearMapListeners(map);
            node.replaceChildren();
            return;
          }
          adopt(map);
          return;
        }

        const element = document.createElement("gmp-map") as MapElement;
        fallback = element;
        element.setAttribute("center", `${camera.lat},${camera.lng}`);
        element.setAttribute("zoom", String(camera.zoom));
        element.style.display = "block";
        element.style.width = "100%";
        element.style.height = "100%";
        node.replaceChildren(element);
        if (disposed) {
          element.remove();
          return;
        }
        const inner = await waitForInner(element);
        if (disposed || host.current !== node) return;
        if (!inner) {
          onFailRef.current();
          return;
        }
        adopt(inner);
        watch = window.setInterval(() => {
          if (element.innerMap && element.innerMap !== session.map) adopt(element.innerMap);
        }, 50);
      } catch {
        if (!disposed) onFailRef.current();
      }
    })();

    return () => {
      disposed = true;
      if (watch) window.clearInterval(watch);
      const current = mapRef.current;
      session.dispose();
      mapRef.current = null;
      clearMapListeners(current);
      fallback?.remove();
      node.replaceChildren();
    };
  }, [apiKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const camera = mapCamera(latitude, longitude);
    map.panTo({ lat: camera.lat, lng: camera.lng });
  }, [latitude, longitude]);

  return <div ref={host} data-testid="google-map" className="h-64 w-full sm:h-80" />;
}
