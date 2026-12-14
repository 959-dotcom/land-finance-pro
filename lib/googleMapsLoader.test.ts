import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { importGoogleMapsLibrary, loadGoogleMaps, resetGoogleMapsLoaderForTests } from "./googleMapsLoader";

type FakeScript = {
  src: string;
  async: boolean;
  onerror: (() => void) | null;
  remove: () => void;
};

type FakeMaps = {
  importLibrary?: (name: string) => Promise<unknown>;
  __ib__?: () => void;
};

function installDom() {
  const scripts: FakeScript[] = [];
  const maps: FakeMaps = {};
  const windowStub = { google: { maps } };
  const documentStub = {
    createElement() {
      const script: FakeScript = {
        src: "",
        async: false,
        onerror: null,
        remove() {
          const index = scripts.indexOf(script);
          if (index >= 0) scripts.splice(index, 1);
        },
      };
      return script;
    },
    head: {
      append(script: FakeScript) {
        scripts.push(script);
      },
    },
    querySelector(selector: string) {
      if (!selector.includes("maps.googleapis.com/maps/api/js")) return null;
      return scripts.find((script) => script.src.includes("maps.googleapis.com/maps/api/js")) ?? null;
    },
  };
  const target = globalThis as unknown as { window: unknown; document: unknown };
  target.window = windowStub;
  target.document = documentStub;
  return { scripts, maps };
}

async function flush() {
  await new Promise((resolve) => setImmediate(resolve));
}

describe("loadGoogleMaps", () => {
  let scripts: FakeScript[] = [];
  let maps: FakeMaps = {};

  beforeEach(() => {
    resetGoogleMapsLoaderForTests();
    const dom = installDom();
    scripts = dom.scripts;
    maps = dom.maps;
  });

  afterEach(() => {
    resetGoogleMapsLoaderForTests();
  });

  it("injects the Maps script once while the callback is still pending", async () => {
    const first = loadGoogleMaps("test-key");
    const second = loadGoogleMaps("test-key");
    await flush();

    assert.equal(scripts.length, 1);
    const url = new URL(scripts[0].src);
    assert.equal(url.origin + url.pathname, "https://maps.googleapis.com/maps/api/js");
    assert.equal(url.searchParams.get("key"), "test-key");
    assert.equal(url.searchParams.get("v"), "weekly");
    assert.equal(url.searchParams.get("callback"), "google.maps.__ib__");
    assert.equal(url.searchParams.get("libraries"), "maps");

    const imported: string[] = [];
    const real = (name: string) => {
      imported.push(name);
      return Promise.resolve(name);
    };
    maps.importLibrary = real;
    maps.__ib__?.();
    await Promise.all([first, second]);

    assert.equal(scripts.length, 1);
    assert.ok(imported.includes("maps"));
    assert.equal(maps.importLibrary, real);
  });

  it("does not inject again after Google leaves __ib__ beside the real importLibrary", async () => {
    const pending = loadGoogleMaps("test-key");
    await flush();
    const imported: string[] = [];
    const real = (name: string) => {
      imported.push(name);
      return Promise.resolve(name);
    };
    maps.importLibrary = real;
    assert.equal(typeof maps.__ib__, "function");
    maps.__ib__?.();
    await pending;

    const before = scripts.length;
    await loadGoogleMaps("test-key");
    await loadGoogleMaps("test-key");
    assert.equal(scripts.length, before);
    assert.equal(maps.importLibrary, real);
    assert.equal(typeof maps.__ib__, "function");
  });

  it("reuses an API that is already on the page instead of appending a script", async () => {
    const imported: string[] = [];
    const real = (name: string) => {
      imported.push(name);
      return Promise.resolve(name);
    };
    maps.importLibrary = real;
    maps.__ib__ = () => undefined;
    scripts.push({
      src: "https://maps.googleapis.com/maps/api/js?key=existing&callback=google.maps.__ib__",
      async: true,
      onerror: null,
      remove() {
        const index = scripts.indexOf(this);
        if (index >= 0) scripts.splice(index, 1);
      },
    });

    await loadGoogleMaps("test-key");
    assert.equal(scripts.length, 1);
    assert.deepEqual(imported, ["maps"]);
    assert.equal(maps.importLibrary, real);
  });

  it("retries a failed script without leaving two tags in the document", async () => {
    const pending = loadGoogleMaps("test-key");
    await flush();
    assert.equal(scripts.length, 1);
    scripts[0].onerror?.();
    await assert.rejects(pending, /google-maps/);
    assert.equal(scripts.length, 0);

    const retry = loadGoogleMaps("test-key");
    await flush();
    assert.equal(scripts.length, 1);
    maps.__ib__?.();
    await retry;
  });

  it("returns the maps module without appending a second script", async () => {
    const pending = loadGoogleMaps("test-key");
    await flush();
    let calls = 0;
    const real = (name: string) => {
      calls += 1;
      return Promise.resolve({ name, Map: function Map() {} });
    };
    maps.importLibrary = real;
    maps.__ib__?.();
    await pending;

    const module = await importGoogleMapsLibrary<{ name: string }>("test-key");
    assert.equal(module.name, "maps");
    assert.equal(scripts.length, 1);
    assert.ok(calls >= 1);
  });

  it("still injects once after the loader state is reset but the page API remains", async () => {
    const pending = loadGoogleMaps("test-key");
    await flush();
    const real = (name: string) => Promise.resolve(name);
    maps.importLibrary = real;
    maps.__ib__?.();
    await pending;

    resetGoogleMapsLoaderForTests();
    await loadGoogleMaps("test-key");
    assert.equal(scripts.length, 1);
    assert.equal(maps.importLibrary, real);
  });
});
