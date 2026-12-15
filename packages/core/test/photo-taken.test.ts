import { test } from "node:test";
import assert from "node:assert/strict";
import { photoTakenDate, readPhotoTaken } from "../src/photo-taken.ts";

/** A camera-details (TIFF) block with DateTimeOriginal and, if given, OffsetTimeOriginal. */
function tiffBlock(dateTaken: string, offset: string | null, little = true): Uint8Array {
  const tags: [number, string][] = [[0x9003, dateTaken], ...(offset ? ([[0x9011, offset]] as [number, string][]) : [])];
  const firstList = 8;
  const firstListSize = 2 + 12 + 4;
  const exifList = firstList + firstListSize;
  const exifListSize = 2 + tags.length * 12 + 4;
  let dataAt = exifList + exifListSize;
  const values = tags.map(([, value]) => {
    const bytes = Buffer.from(value + "\0", "latin1");
    const at = dataAt;
    dataAt += bytes.length;
    return { bytes, at };
  });
  const out = Buffer.alloc(dataAt);
  const short = (at: number, value: number) => (little ? out.writeUInt16LE(value, at) : out.writeUInt16BE(value, at));
  const long = (at: number, value: number) => (little ? out.writeUInt32LE(value, at) : out.writeUInt32BE(value, at));
  out.write(little ? "II" : "MM", 0, "latin1");
  short(2, 42);
  long(4, firstList);
  short(firstList, 1);
  short(firstList + 2, 0x8769);
  short(firstList + 4, 4);
  long(firstList + 6, 1);
  long(firstList + 10, exifList);
  short(exifList, tags.length);
  tags.forEach(([tag], index) => {
    const entry = exifList + 2 + index * 12;
    short(entry, tag);
    short(entry + 2, 2);
    long(entry + 4, values[index]!.bytes.length);
    long(entry + 8, values[index]!.at);
    values[index]!.bytes.copy(out, values[index]!.at);
  });
  return out;
}

/** A JPEG start with the block in its APP1 segment, then the picture (here, junk). */
function jpegWith(block: Uint8Array): Uint8Array {
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), Buffer.from(block)]);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(payload.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), length, payload, Buffer.from([0xff, 0xda, 1, 2, 3])]);
}

test("reads the date taken and time zone from a phone JPEG", () => {
  assert.deepEqual(readPhotoTaken(jpegWith(tiffBlock("2026:12:10 14:32:05", "+11:00"))), { local: "2026-12-10T14:32:05", offset: "+11:00" });
});

test("big-endian (MM) camera details read the same", () => {
  assert.deepEqual(readPhotoTaken(jpegWith(tiffBlock("2025:07:01 07:05:00", null, false))), { local: "2025-07-01T07:05:00", offset: null });
});

test("finds the details inside other files (HEIC data, a PNG's eXIf chunk)", () => {
  const heicLike = Buffer.concat([Buffer.from("....ftypheic....mdat\0\0\0\x06", "latin1"), Buffer.from("Exif\0\0", "latin1"), Buffer.from(tiffBlock("2026:03:04 09:00:00", "+11:00"))]);
  assert.equal(readPhotoTaken(heicLike)?.local, "2026-03-04T09:00:00");
  const pngLike = Buffer.concat([Buffer.from("\x89PNG....eXIf", "latin1"), Buffer.from(tiffBlock("2026:03:05 10:00:00", null))]);
  assert.equal(readPhotoTaken(pngLike)?.local, "2026-03-05T10:00:00");
});

test("no details, a blank date or a cut-off file give null", () => {
  assert.equal(readPhotoTaken(Buffer.from([0xff, 0xd8, 0xff, 0xda, 1, 2, 3])), null);
  assert.equal(readPhotoTaken(jpegWith(tiffBlock("0000:00:00 00:00:00", null))), null);
  assert.equal(readPhotoTaken(jpegWith(tiffBlock("    :  :     :  :  ", null))), null);
  assert.equal(readPhotoTaken(jpegWith(tiffBlock("2026:12:10 14:32:05", null)).subarray(0, 30)), null);
});

test("the moment: with a time zone it's exact; without, it's local time here", () => {
  assert.equal(photoTakenDate({ local: "2026-12-10T14:32:05", offset: "+11:00" })?.toISOString(), "2026-12-10T03:32:05.000Z");
  // The tests run with TZ=Australia/Melbourne (AEDT, +11:00 in December).
  assert.equal(photoTakenDate({ local: "2026-12-10T14:32:05", offset: null })?.toISOString(), "2026-12-10T03:32:05.000Z");
  assert.equal(photoTakenDate(null), null);
});

test("a date in the future (camera clock wrong) isn't used", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  assert.equal(photoTakenDate({ local: "2027-06-01T10:00:00", offset: "+10:00" }, now), null);
  assert.ok(photoTakenDate({ local: "2026-12-15T10:00:00", offset: "+11:00" }, now));
});
