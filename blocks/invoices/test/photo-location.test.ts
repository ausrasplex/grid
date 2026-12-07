import { test } from "node:test";
import assert from "node:assert/strict";
import { gpsTagCount, hasXmp, isJpeg, removeJpegLocation } from "../photo-location.ts";

// A 32×24 red JPEG with a camera make and a GPS position (Melbourne), made with sharp's withExif.
const PHOTO = Buffer.from("/9j/4QFERXhpZgAASUkqAAgAAAAIAA8BAgAKAAAAfgAAABIBAwABAAAAAQAAABoBBQABAAAAbgAAABsBBQABAAAAdgAAACgBAwABAAAAAgAAABMCAwABAAAAAQAAAGmHBAABAAAAiAAAACWIBAABAAAA1gAAAAAAAAA4YwAA6AMAADhjAADoAwAAR3JpZCB0ZXN0AAYAAJAHAAQAAAAwMjEwAZEHAAQAAAABAgMAAKAHAAQAAAAwMTAwAaADAAEAAAD//wAAAqAEAAEAAAAgAAAAA6AEAAEAAAAYAAAAAAAAAAQAAQACAAIAAABTAAAAAgAFAAMAAAAkAQAAAwACAAIAAABFAAAABAAFAAMAAAAMAQAAAAAAAJAAAAABAAAAOQAAAAEAAAAAAAAAAQAAACUAAAABAAAAMAAAAAEAAAAQDgAAZAAAAP/bAEMABgQFBgUEBgYFBgcHBggKEAoKCQkKFA4PDBAXFBgYFxQWFhodJR8aGyMcFhYgLCAjJicpKikZHy0wLSgwJSgpKP/bAEMBBwcHCggKEwoKEygaFhooKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKP/AABEIABgAIAMBIgACEQEDEQH/xAAVAAEBAAAAAAAAAAAAAAAAAAAABv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAWAQEBAQAAAAAAAAAAAAAAAAAABQf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCWAQWrgAAAAAP/2Q==", "base64");

/** The JPEG's own picture data (from the start of scan on): must never change. */
const pictureBytes = (data: Uint8Array) => {
  const bytes = Buffer.from(data);
  return bytes.subarray(bytes.indexOf(Buffer.from([0xff, 0xda])));
};

test("finds the GPS position in a photo", () => {
  assert.equal(isJpeg(PHOTO), true);
  assert.equal(gpsTagCount(PHOTO), 4);
});

test("takes the GPS position out and leaves the picture alone", () => {
  const { data, removed } = removeJpegLocation(PHOTO);
  assert.equal(removed, true);
  assert.equal(gpsTagCount(data), 0);
  assert.equal(data.length, PHOTO.length, "nothing moves");
  assert.deepEqual(pictureBytes(data), pictureBytes(PHOTO));
  // The coordinates' numbers are gone from the file, not just unlinked.
  assert.equal(Buffer.from(data).includes(Buffer.from([0, 0, 0, 144, 0, 0, 0, 1])) || Buffer.from(data).includes(Buffer.from([144, 0, 0, 0, 1, 0, 0, 0])), false);
  // The camera make is still there.
  assert.equal(Buffer.from(data).includes(Buffer.from("Grid test")), true);
  // The original wasn't changed.
  assert.equal(gpsTagCount(PHOTO), 4);
});

test("a photo with no position comes back as it was", () => {
  const once = removeJpegLocation(PHOTO).data;
  const twice = removeJpegLocation(once);
  assert.equal(twice.removed, false);
  assert.deepEqual(Buffer.from(twice.data), Buffer.from(once));
});

test("takes out XMP details too", () => {
  const xmpText = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><exif:GPSLatitude>37,48S</exif:GPSLatitude></x:xmpmeta>', "latin1");
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, (xmpText.length + 2) >> 8, (xmpText.length + 2) & 0xff]), xmpText]);
  const withXmp = Buffer.concat([PHOTO.subarray(0, 2), segment, PHOTO.subarray(2)]);
  assert.equal(hasXmp(withXmp), true);
  const { data, removed } = removeJpegLocation(withXmp);
  assert.equal(removed, true);
  assert.equal(hasXmp(data), false);
  assert.equal(gpsTagCount(data), 0);
  assert.deepEqual(pictureBytes(data), pictureBytes(PHOTO));
});

test("anything that isn't a JPEG is left alone", () => {
  const notJpeg = Buffer.from("%PDF-1.7 nothing to see");
  assert.deepEqual(removeJpegLocation(notJpeg), { data: notJpeg, removed: false });
  assert.equal(gpsTagCount(notJpeg), 0);
});
