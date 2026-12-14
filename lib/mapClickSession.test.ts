import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bindMapClicks, type ClickMap, type MapClickEvent } from "./mapClickSession";

function fakeMap() {
  const listeners = new Set<(event: MapClickEvent) => void>();
  const map = {
    addListener(_name: string, handler: (event: MapClickEvent) => void) {
      listeners.add(handler);
      return {
        remove() {
          listeners.delete(handler);
        },
      };
    },
    click(lat: number, lng: number) {
      const event = { latLng: { lat: () => lat, lng: () => lng } };
      for (const listener of [...listeners]) listener(event);
    },
    clickWithoutPoint() {
      for (const listener of [...listeners]) listener({});
    },
    size() {
      return listeners.size;
    },
  };
  return map satisfies ClickMap & { click: (lat: number, lng: number) => void; clickWithoutPoint: () => void; size: () => number };
}

describe("ตัวฟังคลิกของแผนที่แต่ละรอบ", () => {
  it("ย้ายตัวฟังไปที่แผนที่ของรอบนี้เมื่อตัวเก่าถูกส่งกลับมา", () => {
    const seen: string[] = [];
    const stale = fakeMap();
    const current = fakeMap();
    const session = bindMapClicks((lat, lng) => seen.push(`${lat},${lng}`));
    session.sync(stale);
    session.sync(current);
    stale.click(1, 2);
    current.click(13.7563, 100.5018);
    current.clickWithoutPoint();
    assert.deepEqual(seen, ["13.756300,100.501800"]);
    assert.equal(stale.size(), 0);
    assert.equal(current.size(), 1);
  });

  it("คลิกอัปเดตพิกัดครบสี่รอบ และรอบที่ถอดแล้วไม่ยิงเข้าอีกรอบ", () => {
    const maps = [fakeMap(), fakeMap(), fakeMap(), fakeMap()];
    const visits: string[][] = [];
    for (let index = 0; index < maps.length; index += 1) {
      const seen: string[] = [];
      const session = bindMapClicks((lat, lng) => seen.push(`${lat},${lng}`));
      if (index >= 2) session.sync(maps[index - 2]);
      session.sync(maps[index]);
      maps[index].click(14 + index, 100 + index);
      if (index >= 2) maps[index - 2].click(1, 2);
      assert.deepEqual(seen, [`${(14 + index).toFixed(6)},${(100 + index).toFixed(6)}`]);
      session.dispose();
      maps[index].click(9, 9);
      session.sync(maps[index]);
      maps[index].click(8, 8);
      assert.equal(maps[index].size(), 0);
      assert.deepEqual(seen, [`${(14 + index).toFixed(6)},${(100 + index).toFixed(6)}`]);
      visits.push(seen);
    }
    assert.equal(visits.length, 4);
  });

  it("ถอดเฉพาะตัวฟังของรอบที่เลิกใช้ เมื่อแผนที่ถูกใช้ร่วมกันชั่วคราว", () => {
    const shared = fakeMap();
    const first: string[] = [];
    const second: string[] = [];
    const older = bindMapClicks((lat, lng) => first.push(`${lat},${lng}`));
    const newer = bindMapClicks((lat, lng) => second.push(`${lat},${lng}`));
    older.sync(shared);
    newer.sync(shared);
    older.dispose();
    shared.click(13, 100);
    newer.dispose();
    shared.click(13, 100);
    assert.deepEqual(first, []);
    assert.deepEqual(second, ["13.000000,100.000000"]);
    assert.equal(shared.size(), 0);
  });
});
