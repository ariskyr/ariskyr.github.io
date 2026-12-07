// Preview pictures: metadata is removed, sizes are read, other formats are refused.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripMetadata, imageSize, hasMetadata, PREVIEWS_ENABLED } from '../tools/lib/media.mjs';
import { jpegWithMetadata, pngWithMetadata } from './helpers.mjs';

const contains = (buf, text) => buf.includes(Buffer.from(text, 'latin1'));

test('previews stay off until there is something to show', () => {
  assert.equal(PREVIEWS_ENABLED, false);
});

test('JPEG: EXIF and comments go, the frame and image data stay', () => {
  const original = jpegWithMetadata(640, 480);
  const clean = stripMetadata(original);
  assert.ok(contains(original, 'GPS'));
  assert.ok(!contains(clean, 'GPS'), 'EXIF block removed');
  assert.ok(!contains(clean, 'taken at home'), 'comment removed');
  assert.ok(contains(clean, 'JFIF'), 'JFIF header kept');
  assert.deepEqual(imageSize(clean), { width: 640, height: 480 });
  assert.deepEqual([...clean.subarray(-5)], [0x12, 0x34, 0x56, 0xff, 0xd9], 'image data and end marker kept');
});

test('PNG: text and EXIF chunks go, the image chunks stay', () => {
  const original = pngWithMetadata(320, 200);
  const clean = stripMetadata(original);
  assert.ok(!contains(clean, 'GPS'));
  assert.ok(!contains(clean, 'taken at home'));
  assert.ok(contains(clean, 'IHDR') && contains(clean, 'IDAT') && contains(clean, 'IEND'));
  assert.deepEqual(imageSize(clean), { width: 320, height: 200 });
});

test('hasMetadata tells a cleaned picture from a raw one', () => {
  assert.equal(hasMetadata(jpegWithMetadata()), true);
  assert.equal(hasMetadata(stripMetadata(jpegWithMetadata())), false);
  assert.equal(hasMetadata(pngWithMetadata()), true);
  assert.equal(hasMetadata(stripMetadata(pngWithMetadata())), false);
});

test('other formats are refused', () => {
  const gif = Buffer.from('GIF89a........', 'latin1');
  assert.throws(() => stripMetadata(gif), /only JPEG and PNG/);
});
