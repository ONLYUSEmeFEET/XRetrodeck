import type { SystemId } from '../types';

function addUnsigned(lX: number, lY: number): number {
  const lX8 = lX & 0x80000000;
  const lY8 = lY & 0x80000000;
  const lX4 = lX & 0x40000000;
  const lY4 = lY & 0x40000000;
  const lResult = (lX & 0x3fffffff) + (lY & 0x3fffffff);
  if (lX4 & lY4) return lResult ^ 0x80000000 ^ lX8 ^ lY8;
  if (lX4 | lY4) {
    if (lResult & 0x40000000) return lResult ^ 0xc0000000 ^ lX8 ^ lY8;
    return lResult ^ 0x40000000 ^ lX8 ^ lY8;
  }
  return lResult ^ lX8 ^ lY8;
}

function rotateLeft(lValue: number, iShiftBits: number): number {
  return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits));
}

function F(x: number, y: number, z: number): number {
  return (x & y) | (~x & z);
}
function G(x: number, y: number, z: number): number {
  return (x & z) | (y & ~z);
}
function H(x: number, y: number, z: number): number {
  return x ^ y ^ z;
}
function I(x: number, y: number, z: number): number {
  return y ^ (x | ~z);
}

function step(
  fn: (x: number, y: number, z: number) => number,
  a: number,
  b: number,
  c: number,
  d: number,
  x: number,
  s: number,
  ac: number
): number {
  const temp = addUnsigned(a, addUnsigned(addUnsigned(fn(b, c, d), x), ac));
  return addUnsigned(rotateLeft(temp, s), b);
}

function wordToHex(value: number): string {
  let out = '';
  for (let i = 0; i <= 3; i++) {
    const byte = (value >>> (i * 8)) & 255;
    out += byte.toString(16).padStart(2, '0');
  }
  return out;
}

export function computeMd5Hex(bytes: Uint8Array): string {
  const byteLength = bytes.length;
  const wordCount = (((byteLength + 8) >>> 6) + 1) << 4;
  const words = new Uint32Array(wordCount);

  for (let i = 0; i < byteLength; i++) {
    words[i >>> 2] |= bytes[i] << ((i % 4) * 8);
  }
  words[byteLength >>> 2] |= 0x80 << ((byteLength % 4) * 8);

  const bitLen = byteLength * 8;
  words[wordCount - 2] = bitLen >>> 0;
  words[wordCount - 1] = Math.floor(byteLength / 0x20000000) >>> 0;

  let a = 0x67452301;
  let b = 0xefcdab89;
  let c = 0x98badcfe;
  let d = 0x10325476;

  for (let k = 0; k < wordCount; k += 16) {
    const AA = a;
    const BB = b;
    const CC = c;
    const DD = d;

    a = step(F, a, b, c, d, words[k + 0], 7, 0xd76aa478);
    d = step(F, d, a, b, c, words[k + 1], 12, 0xe8c7b756);
    c = step(F, c, d, a, b, words[k + 2], 17, 0x242070db);
    b = step(F, b, c, d, a, words[k + 3], 22, 0xc1bdceee);
    a = step(F, a, b, c, d, words[k + 4], 7, 0xf57c0faf);
    d = step(F, d, a, b, c, words[k + 5], 12, 0x4787c62a);
    c = step(F, c, d, a, b, words[k + 6], 17, 0xa8304613);
    b = step(F, b, c, d, a, words[k + 7], 22, 0xfd469501);
    a = step(F, a, b, c, d, words[k + 8], 7, 0x698098d8);
    d = step(F, d, a, b, c, words[k + 9], 12, 0x8b44f7af);
    c = step(F, c, d, a, b, words[k + 10], 17, 0xffff5bb1);
    b = step(F, b, c, d, a, words[k + 11], 22, 0x895cd7be);
    a = step(F, a, b, c, d, words[k + 12], 7, 0x6b901122);
    d = step(F, d, a, b, c, words[k + 13], 12, 0xfd987193);
    c = step(F, c, d, a, b, words[k + 14], 17, 0xa679438e);
    b = step(F, b, c, d, a, words[k + 15], 22, 0x49b40821);

    a = step(G, a, b, c, d, words[k + 1], 5, 0xf61e2562);
    d = step(G, d, a, b, c, words[k + 6], 9, 0xc040b340);
    c = step(G, c, d, a, b, words[k + 11], 14, 0x265e5a51);
    b = step(G, b, c, d, a, words[k + 0], 20, 0xe9b6c7aa);
    a = step(G, a, b, c, d, words[k + 5], 5, 0xd62f105d);
    d = step(G, d, a, b, c, words[k + 10], 9, 0x02441453);
    c = step(G, c, d, a, b, words[k + 15], 14, 0xd8a1e681);
    b = step(G, b, c, d, a, words[k + 4], 20, 0xe7d3fbc8);
    a = step(G, a, b, c, d, words[k + 9], 5, 0x21e1cde6);
    d = step(G, d, a, b, c, words[k + 14], 9, 0xc33707d6);
    c = step(G, c, d, a, b, words[k + 3], 14, 0xf4d50d87);
    b = step(G, b, c, d, a, words[k + 8], 20, 0x455a14ed);
    a = step(G, a, b, c, d, words[k + 13], 5, 0xa9e3e905);
    d = step(G, d, a, b, c, words[k + 2], 9, 0xfcefa3f8);
    c = step(G, c, d, a, b, words[k + 7], 14, 0x676f02d9);
    b = step(G, b, c, d, a, words[k + 12], 20, 0x8d2a4c8a);

    a = step(H, a, b, c, d, words[k + 5], 4, 0xfffa3942);
    d = step(H, d, a, b, c, words[k + 8], 11, 0x8771f681);
    c = step(H, c, d, a, b, words[k + 11], 16, 0x6d9d6122);
    b = step(H, b, c, d, a, words[k + 14], 23, 0xfde5380c);
    a = step(H, a, b, c, d, words[k + 1], 4, 0xa4beea44);
    d = step(H, d, a, b, c, words[k + 4], 11, 0x4bdecfa9);
    c = step(H, c, d, a, b, words[k + 7], 16, 0xf6bb4b60);
    b = step(H, b, c, d, a, words[k + 10], 23, 0xbebfbc70);
    a = step(H, a, b, c, d, words[k + 13], 4, 0x289b7ec6);
    d = step(H, d, a, b, c, words[k + 0], 11, 0xeaa127fa);
    c = step(H, c, d, a, b, words[k + 3], 16, 0xd4ef3085);
    b = step(H, b, c, d, a, words[k + 6], 23, 0x04881d05);
    a = step(H, a, b, c, d, words[k + 9], 4, 0xd9d4d039);
    d = step(H, d, a, b, c, words[k + 12], 11, 0xe6db99e5);
    c = step(H, c, d, a, b, words[k + 15], 16, 0x1fa27cf8);
    b = step(H, b, c, d, a, words[k + 2], 23, 0xc4ac5665);

    a = step(I, a, b, c, d, words[k + 0], 6, 0xf4292244);
    d = step(I, d, a, b, c, words[k + 7], 10, 0x432aff97);
    c = step(I, c, d, a, b, words[k + 14], 15, 0xab9423a7);
    b = step(I, b, c, d, a, words[k + 5], 21, 0xfc93a039);
    a = step(I, a, b, c, d, words[k + 12], 6, 0x655b59c3);
    d = step(I, d, a, b, c, words[k + 3], 10, 0x8f0ccc92);
    c = step(I, c, d, a, b, words[k + 10], 15, 0xffeff47d);
    b = step(I, b, c, d, a, words[k + 1], 21, 0x85845dd1);
    a = step(I, a, b, c, d, words[k + 8], 6, 0x6fa87e4f);
    d = step(I, d, a, b, c, words[k + 15], 10, 0xfe2ce6e0);
    c = step(I, c, d, a, b, words[k + 6], 15, 0xa3014314);
    b = step(I, b, c, d, a, words[k + 13], 21, 0x4e0811a1);
    a = step(I, a, b, c, d, words[k + 4], 6, 0xf7537e82);
    d = step(I, d, a, b, c, words[k + 11], 10, 0xbd3af235);
    c = step(I, c, d, a, b, words[k + 2], 15, 0x2ad7d2bb);
    b = step(I, b, c, d, a, words[k + 9], 21, 0xeb86d391);

    a = addUnsigned(a, AA);
    b = addUnsigned(b, BB);
    c = addUnsigned(c, CC);
    d = addUnsigned(d, DD);
  }

  return wordToHex(a) + wordToHex(b) + wordToHex(c) + wordToHex(d);
}

export const MAX_IN_MEMORY_HASH_BYTES = 48 * 1024 * 1024; // 48 MB cap to prevent OOM on Xbox Edge

/**
 * Compute RetroAchievements-compatible ROM MD5 hash, stripping standard
 * iNES (16-byte) and SNES copier (512-byte) headers when present.
 */
export async function computeRomRetroAchievementsHash(blob: Blob, systemId: SystemId): Promise<string> {
  if (blob.size > MAX_IN_MEMORY_HASH_BYTES) {
    throw new Error(
      `ROM is ${Math.round(blob.size / (1024 * 1024))} MB, which exceeds the 48 MB safe in-memory hash limit on Xbox One Edge.`
    );
  }
  const buffer = await blob.arrayBuffer();
  let bytes = new Uint8Array(buffer);

  if (systemId === 'nes' && bytes.length > 16) {
    // Strip 16-byte iNES header ("NES\x1a")
    if (bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a) {
      bytes = bytes.subarray(16);
    }
  } else if (systemId === 'snes' && bytes.length % 1024 === 512) {
    // Strip 512-byte SMC/SWC copier header
    bytes = bytes.subarray(512);
  }

  return computeMd5Hex(bytes);
}

export async function computeBlobSha256(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
