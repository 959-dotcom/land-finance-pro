const LOADER = Symbol.for("land-finance.google-maps-loader");
const MAPS_API_SRC = "maps.googleapis.com/maps/api/js";
const READY_TIMEOUT_MS = 15_000;

type MapsNamespace = {
  importLibrary?: (name: string) => Promise<unknown>;
  __ib__?: () => void;
};

type MapsWindow = Window & { google?: { maps?: MapsNamespace } };

type LoaderSlot = { current?: Promise<void> };

let bootstrapInstalled = false;
let scriptPromise: Promise<void> | undefined;
const requested = new Set<string>();

/**
 * โหลด Google Maps JavaScript API ครั้งเดียวตลอดอายุของหน้า
 * ตัวช่วยสร้างสัญญา หน้าประเมิน และจุดอื่นที่ฝังแผนที่ต้องใช้ตัวโหลดนี้ร่วมกัน
 * เพื่อไม่ให้สคริปต์ถูกฉีดซ้ำตอนนำทางแบบ client-side
 */
function slot(): LoaderSlot {
  const root = globalThis as typeof globalThis & { [LOADER]?: LoaderSlot };
  return (root[LOADER] ??= {});
}

function mapsWindow(): MapsWindow {
  return window as MapsWindow;
}

function mapsNamespace(): MapsNamespace {
  const root = mapsWindow();
  root.google = root.google || {};
  root.google.maps = root.google.maps || {};
  return root.google.maps;
}

function findMapsScript(): HTMLScriptElement | null {
  return document.querySelector<HTMLScriptElement>(`script[src*="${MAPS_API_SRC}"]`);
}

function installBootstrap(apiKey: string) {
  if (bootstrapInstalled) return;
  const maps = mapsNamespace();
  // Google leaves __ib__ in place after the first load. Replacing importLibrary
  // and appending another script is what logs "included the Google Maps JavaScript API multiple times".
  if (maps.importLibrary || findMapsScript()) {
    bootstrapInstalled = true;
    return;
  }
  bootstrapInstalled = true;
  const root = mapsWindow();

  const load = () =>
    scriptPromise ||
    (scriptPromise = new Promise<void>((resolve, reject) => {
      if (findMapsScript()) {
        resolve();
        return;
      }
      const script = document.createElement("script");
      const params = new URLSearchParams();
      params.set("libraries", [...requested].join(","));
      params.set("key", apiKey);
      params.set("v", "weekly");
      params.set("callback", "google.maps.__ib__");
      maps.__ib__ = () => resolve();
      script.async = true;
      script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
      script.onerror = () => {
        scriptPromise = undefined;
        script.remove();
        reject(new Error("google-maps"));
      };
      document.head.append(script);
    }));

  const bootstrap: NonNullable<MapsNamespace["importLibrary"]> = (name) => {
    requested.add(name);
    return load().then(() => {
      const current = root.google?.maps?.importLibrary;
      if (current && current !== bootstrap) return current(name);
      return undefined;
    });
  };

  maps.importLibrary = bootstrap;
}

async function boot(apiKey: string): Promise<void> {
  installBootstrap(apiKey);
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (!mapsNamespace().importLibrary) {
    if (Date.now() >= deadline) throw new Error("google-maps");
    await new Promise((resolve) => window.setTimeout(resolve, 50));
  }
}

async function importMapsLibrary(): Promise<void> {
  const importLibrary = mapsNamespace().importLibrary;
  if (!importLibrary) throw new Error("google-maps");
  await importLibrary("maps");
}

export function loadGoogleMaps(apiKey: string): Promise<void> {
  const state = slot();
  if (!state.current) {
    const handle: { current?: Promise<void> } = {};
    handle.current = boot(apiKey).catch((error: unknown) => {
      if (state.current === handle.current) state.current = undefined;
      throw error;
    });
    state.current = handle.current;
  }
  return state.current.then(() => importMapsLibrary());
}

/** คืนโมดูล maps หลังโหลดสคริปต์ครั้งเดียว ใช้สร้างแผนที่ของรอบที่เมานต์นั้น */
export async function importGoogleMapsLibrary<T>(apiKey: string): Promise<T> {
  await loadGoogleMaps(apiKey);
  const importLibrary = mapsNamespace().importLibrary;
  if (!importLibrary) throw new Error("google-maps");
  return (await importLibrary("maps")) as T;
}

export function resetGoogleMapsLoaderForTests() {
  const root = globalThis as typeof globalThis & { [LOADER]?: LoaderSlot };
  delete root[LOADER];
  bootstrapInstalled = false;
  scriptPromise = undefined;
  requested.clear();
}
