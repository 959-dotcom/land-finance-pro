import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MISSING_LAND_PIN_WARNING,
  landAssetLocation,
  landHasPin,
  landPinStatus,
  optionalNumericText,
  usableMapHref,
} from "./landLocation";

describe("พิกัดที่ดินว่างได้", () => {
  it("ส่งช่องว่างเป็น null และไม่สร้างลิงก์แผนที่ที่พัง", () => {
    assert.equal(optionalNumericText("  "), null);
    assert.equal(optionalNumericText(""), null);
    assert.deepEqual(landAssetLocation({ latitude: "", longitude: "  ", mapUrl: "" }), {
      latitude: null,
      longitude: null,
      map_url: null,
    });
    assert.equal(landHasPin("", ""), false);
    assert.deepEqual(landPinStatus("", ""), { pinned: false, label: MISSING_LAND_PIN_WARNING });
    assert.equal(usableMapHref(null), null);
    assert.equal(usableMapHref("https://www.google.com/maps?q=,"), null);
    assert.equal(usableMapHref("https://www.google.com/maps?q="), null);
  });

  it("เก็บพิกัดเมื่อปักหมุด และไม่เปิดลิงก์ถ้ามีแค่แกนเดียว", () => {
    assert.deepEqual(landAssetLocation({ latitude: " 13.7563 ", longitude: "100.5018", mapUrl: "" }), {
      latitude: "13.7563",
      longitude: "100.5018",
      map_url: "https://www.google.com/maps?q=13.7563,100.5018",
    });
    assert.deepEqual(landAssetLocation({ latitude: "13.7563", longitude: "", mapUrl: "" }), {
      latitude: "13.7563",
      longitude: null,
      map_url: null,
    });
    assert.equal(usableMapHref("https://www.google.com/maps?q=13.7563,100.5018"), "https://www.google.com/maps?q=13.7563,100.5018");
    assert.equal(usableMapHref("https://www.google.com/maps/@13.7563,100.5018,15z"), "https://www.google.com/maps/@13.7563,100.5018,15z");
  });

  it("ใช้ลิงก์ที่ผู้ใช้วางไว้แม้ยังไม่มีหมุด", () => {
    const pasted = "https://maps.google.com/?q=chiang+mai";
    assert.deepEqual(landAssetLocation({ latitude: "", longitude: "", mapUrl: ` ${pasted} ` }), {
      latitude: null,
      longitude: null,
      map_url: pasted,
    });
    assert.equal(usableMapHref(pasted), pasted);
    assert.equal(usableMapHref("not a url"), null);
  });
});
