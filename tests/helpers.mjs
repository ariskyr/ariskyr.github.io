// Shared by the tests: paths, running a tool as a child process, and tiny test pictures.

import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const siteRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
export const tool = name => join(siteRoot, 'tools', name);

// A stand-in for the private denylist: one made-up word. The real list is never used in tests.
export const TEST_DENYLIST = '# test list\nsecretcorp\n';

// Runs a tool with node and returns { status, stdout, stderr }.
export function run(script, args = [], env = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: { ...process.env, LEAK_DENYLIST: TEST_DENYLIST, ...env },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

// Built at runtime so this file itself does not trip the leak scan.
export const fakeIp = ['192', '168', '1', '20'].join('.');

// ---------- tiny pictures, byte by byte

const u16 = n => [(n >> 8) & 0xff, n & 0xff];
const u32 = n => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const ascii = s => [...Buffer.from(s, 'latin1')];

// A JPEG segment: FF <marker> <length including itself> <data>.
const segment = (marker, data) => [0xff, marker, ...u16(data.length + 2), ...data];

// A JPEG with a JFIF header, an EXIF block holding "GPS", a comment, a frame of the given size,
// and a few bytes of "image data". It is not a viewable picture; it has the right structure.
export function jpegWithMetadata(width = 640, height = 480) {
  return Buffer.from([
    0xff, 0xd8,                                                        // start of image
    ...segment(0xe0, ascii('JFIF\0\x01\x01\0\0\x01\0\x01\0\0')),        // APP0, kept
    ...segment(0xe1, ascii('Exif\0\0GPS 12.34N 56.78E')),               // APP1, dropped
    ...segment(0xfe, ascii('taken at home')),                           // comment, dropped
    ...segment(0xc0, [8, ...u16(height), ...u16(width), 1, 1, 0x11, 0]), // frame header, kept
    ...segment(0xda, [1, 1, 0, 0, 0x3f, 0]),                            // start of scan
    0x12, 0x34, 0x56,                                                  // "image data"
    0xff, 0xd9,                                                        // end of image
  ]);
}

// A PNG chunk: <length> <type> <data> <CRC>. The CRC is not checked by our code, so zeros do.
const chunk = (type, data) => [...u32(data.length), ...ascii(type), ...data, 0, 0, 0, 0];

export function pngWithMetadata(width = 320, height = 200) {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,                    // signature
    ...chunk('IHDR', [...u32(width), ...u32(height), 8, 2, 0, 0, 0]),   // header, kept
    ...chunk('tEXt', ascii('Comment\0taken at home')),                  // text, dropped
    ...chunk('eXIf', ascii('GPS 12.34N')),                              // EXIF, dropped
    ...chunk('IDAT', [1, 2, 3]),                                        // image data, kept
    ...chunk('IEND', []),                                               // end, kept
  ]);
}
