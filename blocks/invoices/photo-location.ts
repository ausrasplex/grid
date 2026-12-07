// Taking the GPS position out of a JPEG photo, without touching the picture
// (Settings › Invoicing › Remove location from photos, docs/invoices-block.md
// §3d). Pure, so the tests can use it.
//
// A JPEG keeps its camera details (EXIF) in an APP1 block laid out like a
// TIFF file: lists of tags ("IFDs"). The first list has a pointer to the GPS
// list. We blank every byte the GPS list uses (its tags and the values they
// point to) and leave it empty, so nothing else moves and every reader still
// understands the file. XMP (a second, text copy of camera details some apps
// add, which can hold the position too) is taken out whole.

const SOI = 0xd8;
const APP1 = 0xe1;
/** Start of scan: the picture itself follows, no more details after it. */
const SOS = 0xda;
const GPS_POINTER_TAG = 0x8825;
const EXIF_HEADER = "Exif\0\0";
const XMP_HEADER = "http://ns.adobe.com/xap/1.0/\0";
/** Bytes per value for each TIFF type (1 BYTE … 12 DOUBLE). */
const TYPE_SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

export function isJpeg(data: Uint8Array): boolean {
  return data.length > 3 && data[0] === 0xff && data[1] === SOI;
}

interface Segment {
  /** Where the 0xFF marker starts. */
  start: number;
  marker: number;
  /** Where the segment's own data starts (after the 2-byte length). */
  dataStart: number;
  /** Just past the segment. */
  end: number;
}

/** The segments before the picture starts. */
function headerSegments(data: Uint8Array): Segment[] {
  const segments: Segment[] = [];
  let position = 2;
  while (position + 4 <= data.length) {
    if (data[position] !== 0xff) break;
    const marker = data[position + 1]!;
    if (marker === 0xff) {
      position += 1; // padding
      continue;
    }
    if (marker === SOS) break;
    const length = (data[position + 2]! << 8) | data[position + 3]!;
    if (length < 2) break;
    const end = position + 2 + length;
    if (end > data.length) break;
    segments.push({ start: position, marker, dataStart: position + 4, end });
    position = end;
  }
  return segments;
}

const startsWith = (data: Uint8Array, at: number, text: string) => {
  for (let index = 0; index < text.length; index++) if (data[at + index] !== text.charCodeAt(index)) return false;
  return true;
};

/** Reads and writes numbers in the EXIF block, in whichever byte order it says. */
class TiffView {
  private readonly view: DataView;
  private readonly tiffStart: number;
  private readonly end: number;
  private readonly little: boolean;

  constructor(view: DataView, tiffStart: number, end: number, little: boolean) {
    this.view = view;
    this.tiffStart = tiffStart;
    this.end = end;
    this.little = little;
  }

  static open(data: Uint8Array, segment: Segment): TiffView | null {
    if (segment.marker !== APP1 || !startsWith(data, segment.dataStart, EXIF_HEADER)) return null;
    const tiffStart = segment.dataStart + EXIF_HEADER.length;
    if (tiffStart + 8 > segment.end) return null;
    const order = String.fromCharCode(data[tiffStart]!, data[tiffStart + 1]!);
    if (order !== "II" && order !== "MM") return null;
    return new TiffView(new DataView(data.buffer, data.byteOffset, data.byteLength), tiffStart, segment.end, order === "II");
  }

  /** True when `length` bytes from this TIFF offset are inside the block. */
  fits(offset: number, length: number) {
    return offset >= 0 && this.tiffStart + offset + length <= this.end;
  }
  short(offset: number) {
    return this.view.getUint16(this.tiffStart + offset, this.little);
  }
  long(offset: number) {
    return this.view.getUint32(this.tiffStart + offset, this.little);
  }
  setShort(offset: number, value: number) {
    this.view.setUint16(this.tiffStart + offset, value, this.little);
  }
  blank(offset: number, length: number) {
    for (let index = 0; index < length; index++) this.view.setUint8(this.tiffStart + offset + index, 0);
  }
  /** Where the GPS list is, or null when there isn't one. */
  gpsListOffset(): number | null {
    const firstList = this.long(4);
    if (!this.fits(firstList, 2)) return null;
    const entries = this.short(firstList);
    for (let index = 0; index < entries; index++) {
      const entry = firstList + 2 + index * 12;
      if (!this.fits(entry, 12)) return null;
      if (this.short(entry) === GPS_POINTER_TAG) {
        const gps = this.long(entry + 8);
        return this.fits(gps, 2) ? gps : null;
      }
    }
    return null;
  }
}

/** How many GPS tags the photo has (0 when none). For checking, and the tests. */
export function gpsTagCount(data: Uint8Array): number {
  if (!isJpeg(data)) return 0;
  let count = 0;
  for (const segment of headerSegments(data)) {
    const tiff = TiffView.open(data, segment);
    const gps = tiff?.gpsListOffset();
    if (tiff && gps != null) count += tiff.short(gps);
  }
  return count;
}

/** True when the photo has XMP details (which can carry the position too). */
export function hasXmp(data: Uint8Array): boolean {
  return isJpeg(data) && headerSegments(data).some((segment) => segment.marker === APP1 && startsWith(data, segment.dataStart, XMP_HEADER));
}

/**
 * The JPEG without its GPS position: the GPS list blanked and emptied, XMP
 * taken out. The picture's bytes are the same. Returns `removed: false` (and
 * the same bytes) when there was nothing to take out.
 */
export function removeJpegLocation(input: Uint8Array): { data: Uint8Array; removed: boolean } {
  if (!isJpeg(input)) return { data: input, removed: false };
  const data = new Uint8Array(input); // a copy: the original is never changed
  const segments = headerSegments(data);
  let removed = false;

  for (const segment of segments) {
    const tiff = TiffView.open(data, segment);
    const gps = tiff?.gpsListOffset();
    if (!tiff || gps == null) continue;
    const entries = tiff.short(gps);
    if (!entries) continue;
    for (let index = 0; index < entries; index++) {
      const entry = gps + 2 + index * 12;
      if (!tiff.fits(entry, 12)) break;
      const size = (TYPE_SIZES[tiff.short(entry + 2)] ?? 1) * tiff.long(entry + 4);
      // Values over 4 bytes live elsewhere in the block: blank them where they are.
      if (size > 4) {
        const valueOffset = tiff.long(entry + 8);
        if (tiff.fits(valueOffset, size)) tiff.blank(valueOffset, size);
      }
    }
    // The tags and the "next list" pointer after them.
    const listBytes = entries * 12 + 4;
    if (tiff.fits(gps + 2, listBytes)) tiff.blank(gps + 2, listBytes);
    else if (tiff.fits(gps + 2, entries * 12)) tiff.blank(gps + 2, entries * 12);
    // An empty list, then "no next list" (the blanked bytes after it).
    tiff.setShort(gps, 0);
    removed = true;
  }

  const xmp = segments.filter((segment) => segment.marker === APP1 && startsWith(data, segment.dataStart, XMP_HEADER));
  if (!xmp.length) return { data, removed };
  const kept: Uint8Array[] = [];
  let from = 0;
  for (const segment of xmp) {
    kept.push(data.subarray(from, segment.start));
    from = segment.end;
  }
  kept.push(data.subarray(from));
  const total = kept.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let position = 0;
  for (const part of kept) {
    out.set(part, position);
    position += part.length;
  }
  return { data: out, removed: true };
}
