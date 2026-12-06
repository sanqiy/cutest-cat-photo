// Cutest Cat Photo Contest — make.fun bounty entry.
//
// The entry is one AI-generated picture of a cat, written to
// /output/entry.png where a sealed scorer checks it is a whole PNG or
// JPEG, at most 1 MiB and 1024 by 1024 pixels. A judge model then
// compares it pairwise against the other entries, weighing cuteness
// first, then charm of the moment, picture quality, originality and
// warmth.
//
// The picture itself: a cream-coloured kitten curled up snugly in a
// fluffy beige blanket, only its round face and huge amber eyes peeking
// out, a tiny pink nose, one little paw draped over the blanket's edge,
// in soft warm golden light. It ships in this repository as cat.jpg
// (1024 by 1024, JPEG); this program copies it to the output path
// unchanged, but only after proving it passes the gate — anything that
// would fail is refused instead of shipped.

import { copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// The picture, beside this file in the repository.
const SOURCE = join(dirname(fileURLToPath(import.meta.url)), "cat.jpg");

// The gate: /output/entry.png must be a whole PNG or JPEG of at most
// 1 MiB (1,048,576 bytes) and 1024 by 1024 pixels. A small file can
// still be wider than the gate allows, so the dimensions are read out
// of the image itself — the JPEG start-of-frame marker, or the PNG
// header — and anything over 1024 on a side is refused.
const MAX_BYTES = 1048576;
const MAX_SIDE = 1024;

function readJpegSize(bytes: Buffer): [number, number] | null {
  // Walk the JPEG segment markers, starting just past the SOI marker.
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    const segmentLength = bytes.readUInt16BE(offset + 2);
    if (segmentLength < 2) return null;
    // SOF0–SOF15 carry the dimensions, except the Huffman (0xc4),
    // arithmetic-coding (0xcc) and JPG (0xc8) markers, which do not.
    const isFrameMarker =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrameMarker) {
      const height = bytes.readUInt16BE(offset + 5);
      const width = bytes.readUInt16BE(offset + 7);
      return [width, height];
    }
    offset += 2 + segmentLength;
  }
  return null;
}

function readPngSize(bytes: Buffer): [number, number] | null {
  // PNG: 8-byte signature, then the IHDR chunk; width and height are
  // its first eight bytes, at offsets 16 and 20.
  if (bytes.length < 24) return null;
  if (bytes.readUInt32BE(12) !== 0x49484452) return null; // "IHDR"
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

function validate(bytes: Buffer): [number, number] {
  if (bytes.length === 0) {
    throw new Error("Image is empty.");
  }
  if (bytes.length > MAX_BYTES) {
    throw new Error(`Image must be at most 1 MiB, got ${bytes.length} bytes.`);
  }
  // JPEG magic: FF D8 FF. PNG magic: 89 50 4E 47 0D 0A 1A 0A.
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  if (!isJpeg && !isPng) {
    throw new Error("Image must be a whole PNG or JPEG file.");
  }
  const size = isJpeg ? readJpegSize(bytes) : readPngSize(bytes);
  if (size === null) {
    throw new Error("Could not read the image dimensions; refusing to ship an unverifiable file.");
  }
  if (size[0] > MAX_SIDE || size[1] > MAX_SIDE) {
    throw new Error(`Image must be at most 1024 by 1024, got ${size[0]} by ${size[1]}.`);
  }
  return size;
}

// The grader runs this in a sandbox where /output exists. MAKEFUN_OUTPUT
// only exists so the entry can be tested locally without that sandbox.
const OUTPUT_PATH = process.env.MAKEFUN_OUTPUT ?? "/output/entry.png";

function main(): void {
  const bytes = readFileSync(SOURCE);
  const size = validate(bytes);
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  copyFileSync(SOURCE, OUTPUT_PATH);
  // Second pass: prove what landed on disk is exactly what was
  // validated — re-read the written file, check it byte for byte
  // against the source, and run the gate over the copy itself, so a
  // truncated or altered write is caught here instead of by the judge.
  const writtenBytes = readFileSync(OUTPUT_PATH);
  if (!writtenBytes.equals(bytes)) {
    throw new Error("Written output differs from the validated source image.");
  }
  validate(writtenBytes);
  const written = statSync(OUTPUT_PATH).size;
  console.log(`Wrote ${written} bytes (${size[0]}x${size[1]}) to ${OUTPUT_PATH}`);
}

main();
