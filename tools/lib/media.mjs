// Project preview pictures: the on/off switch, metadata stripping and image sizes.
//
// Photos from a phone carry metadata (EXIF): GPS position, camera serial, time. None of it may
// reach the public site, so every picture is rewritten without its metadata before it is copied.
// Only JPEG and PNG are accepted; anything else is refused rather than guessed at.
//
// Note: the EXIF block also holds the rotation flag, so a phone photo can come out sideways.
// Save pictures upright (rotate them in an editor) before listing them in a note.

// Previews are off until there is something to show. While off, export-projects.mjs copies no
// pictures and the build cards keep their checklists. Flip this to true to turn them on.
export const PREVIEWS_ENABLED = false;

export const SUPPORTED = ['.jpg', '.jpeg', '.png'];

// ---------- JPEG
// A JPEG is a list of segments: FF <marker> <2-byte length> <data>. Metadata lives in the
// APP1..APP15 segments (EXIF, XMP, ICC...) and in COM (comments). We copy every other segment
// and stop parsing at SOS (start of scan), after which the compressed picture follows as is.

const JPEG_SOI = 0xd8, JPEG_SOS = 0xda, JPEG_EOI = 0xd9, JPEG_COM = 0xfe;
const isAppSegment = marker => marker >= 0xe1 && marker <= 0xef; // APP0 (JFIF) is kept: it has no personal data

export function isJpeg(buf) {
  return buf.length > 3 && buf[0] === 0xff && buf[1] === JPEG_SOI;
}

export function stripJpeg(buf) {
  if (!isJpeg(buf)) throw new Error('not a JPEG');
  const kept = [buf.subarray(0, 2)];
  let pos = 2;
  while (pos < buf.length) {
    if (buf[pos] !== 0xff) throw new Error(`broken JPEG at byte ${pos}`);
    const marker = buf[pos + 1];
    if (marker === JPEG_EOI) { kept.push(buf.subarray(pos, pos + 2)); break; }
    const length = buf.readUInt16BE(pos + 2);     // counts its own 2 bytes, not the FF marker
    const segment = buf.subarray(pos, pos + 2 + length);
    if (marker === JPEG_SOS) { kept.push(buf.subarray(pos)); break; } // the image data, to the end
    if (!isAppSegment(marker) && marker !== JPEG_COM) kept.push(segment);
    pos += 2 + length;
  }
  return Buffer.concat(kept);
}

// Width and height from the SOFn segment (any of C0..CF except C4, C8, CC, which are not frames).
export function jpegSize(buf) {
  let pos = 2;
  while (pos < buf.length && buf[pos] === 0xff) {
    const marker = buf[pos + 1];
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { height: buf.readUInt16BE(pos + 5), width: buf.readUInt16BE(pos + 7) };
    if (marker === JPEG_SOS) break;
    pos += 2 + buf.readUInt16BE(pos + 2);
  }
  throw new Error('JPEG without a frame header');
}

// ---------- PNG
// A PNG is an 8-byte signature, then chunks: <4-byte length> <4-byte type> <data> <4-byte CRC>.
// Text and EXIF chunks are dropped; the image chunks are copied unchanged (their CRCs stay valid).

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_DROP = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']);

export function isPng(buf) {
  return buf.length > 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE);
}

export function stripPng(buf) {
  if (!isPng(buf)) throw new Error('not a PNG');
  const kept = [PNG_SIGNATURE];
  let pos = 8;
  while (pos < buf.length) {
    const length = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const chunk = buf.subarray(pos, pos + 12 + length); // length + type + data + CRC
    if (!PNG_DROP.has(type)) kept.push(chunk);
    pos += 12 + length;
    if (type === 'IEND') break;
  }
  return Buffer.concat(kept);
}

// Width and height from the IHDR chunk, which is always first.
export function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// ---------- both

export function stripMetadata(buf) {
  if (isJpeg(buf)) return stripJpeg(buf);
  if (isPng(buf)) return stripPng(buf);
  throw new Error('only JPEG and PNG pictures are supported');
}

export function imageSize(buf) {
  if (isJpeg(buf)) return jpegSize(buf);
  if (isPng(buf)) return pngSize(buf);
  throw new Error('only JPEG and PNG pictures are supported');
}

// True when a picture still carries metadata we strip. Used by the tests on every published file.
export function hasMetadata(buf) {
  if (isJpeg(buf)) return !stripJpeg(buf).equals(buf);
  if (isPng(buf)) return !stripPng(buf).equals(buf);
  return false;
}
