/* eslint-disable no-bitwise -- CRC, Adler-32, base64 and 1-bit pixels need bit operations. */
// A tiny PNG writer for the signature pad: no packages, no native code.
// Draws the strokes as black ink on white into a 1-bit grey image and stores
// it with uncompressed deflate blocks (about 50 KB at 1000 x 400).

export type SignaturePoint = { x: number; y: number };

const MAX_WIDTH = 1000;
const MAX_HEIGHT = 400;
/** Ink half-thickness in output pixels (about 6 px wide). */
const INK_RADIUS = 3;

let crcTable: Uint32Array | null = null;

const getCrcTable = () => {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
  }
  return crcTable;
};

const crc32 = (bytes: Uint8Array, start: number, end: number) => {
  const table = getCrcTable();
  let c = 0xffffffff;
  for (let i = start; i < end; i += 1) {
    c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
};

const adler32 = (bytes: Uint8Array) => {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  // 5552 is the longest run that cannot overflow before the modulo.
  for (let i = 0; i < bytes.length; ) {
    const end = Math.min(i + 5552, bytes.length);
    for (; i < end; i += 1) {
      a += bytes[i];
      b += a;
    }
    a %= MOD;
    b %= MOD;
  }
  return ((b << 16) | a) >>> 0;
};

const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const toBase64 = (bytes: Uint8Array) => {
  const parts: string[] = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    chunk +=
      BASE64[b0 >> 2] +
      BASE64[((b0 & 3) << 4) | (b1 >> 4)] +
      (i + 1 < bytes.length ? BASE64[((b1 & 15) << 2) | (b2 >> 6)] : '=') +
      (i + 2 < bytes.length ? BASE64[b2 & 63] : '=');
    if (chunk.length >= 8192) {
      parts.push(chunk);
      chunk = '';
    }
  }
  parts.push(chunk);
  return parts.join('');
};

/** zlib stream with stored (uncompressed) deflate blocks. */
const zlibStored = (raw: Uint8Array) => {
  const MAX_BLOCK = 65535;
  const blocks = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  let p = 0;
  out[p++] = 0x78;
  out[p++] = 0x01;
  for (let b = 0; b < blocks; b += 1) {
    const start = b * MAX_BLOCK;
    const len = Math.min(MAX_BLOCK, raw.length - start);
    out[p++] = b === blocks - 1 ? 1 : 0;
    out[p++] = len & 0xff;
    out[p++] = (len >>> 8) & 0xff;
    out[p++] = ~len & 0xff;
    out[p++] = (~len >>> 8) & 0xff;
    out.set(raw.subarray(start, start + len), p);
    p += len;
  }
  const adler = adler32(raw);
  out[p++] = (adler >>> 24) & 0xff;
  out[p++] = (adler >>> 16) & 0xff;
  out[p++] = (adler >>> 8) & 0xff;
  out[p++] = adler & 0xff;
  return out;
};

const writeUint32 = (bytes: Uint8Array, at: number, value: number) => {
  bytes[at] = (value >>> 24) & 0xff;
  bytes[at + 1] = (value >>> 16) & 0xff;
  bytes[at + 2] = (value >>> 8) & 0xff;
  bytes[at + 3] = value & 0xff;
};

const chunkOf = (type: string, data: Uint8Array) => {
  const out = new Uint8Array(12 + data.length);
  writeUint32(out, 0, data.length);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  writeUint32(out, 8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
};

/**
 * The strokes (in pad coordinates, srcWidth x srcHeight) as a PNG, base64
 * without a `data:` prefix. At most 1000 x 400, aspect kept.
 */
export const encodeSignaturePng = (
  strokes: SignaturePoint[][],
  srcWidth: number,
  srcHeight: number,
): string => {
  const scale = Math.min(
    MAX_WIDTH / Math.max(srcWidth, 1),
    MAX_HEIGHT / Math.max(srcHeight, 1),
  );
  const width = Math.max(1, Math.min(MAX_WIDTH, Math.round(srcWidth * scale)));
  const height = Math.max(
    1,
    Math.min(MAX_HEIGHT, Math.round(srcHeight * scale)),
  );
  const rowBytes = Math.ceil(width / 8);
  const stride = rowBytes + 1; // filter byte first
  // 1 = white, 0 = black; filter bytes (0 = none) are set below.
  const raw = new Uint8Array(stride * height).fill(0xff);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
  }

  const r = INK_RADIUS;
  const r2 = r * r;
  const ink = (x: number, y: number) => {
    const i = y * stride + 1 + (x >> 3);
    raw[i] &= ~(0x80 >> (x & 7));
  };

  /** Every pixel within r of the segment a-b (a dot when a = b). */
  const segment = (ax: number, ay: number, bx: number, by: number) => {
    const minX = Math.max(0, Math.floor(Math.min(ax, bx) - r));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + r));
    const minY = Math.max(0, Math.floor(Math.min(ay, by) - r));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(ay, by) + r));
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    for (let y = minY; y <= maxY; y += 1) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x += 1) {
        const px = x + 0.5;
        let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - (ax + t * dx);
        const ey = py - (ay + t * dy);
        if (ex * ex + ey * ey <= r2) {
          ink(x, y);
        }
      }
    }
  };

  for (const stroke of strokes) {
    if (!stroke.length) {
      continue;
    }
    let prev = stroke[0];
    segment(prev.x * scale, prev.y * scale, prev.x * scale, prev.y * scale);
    for (let i = 1; i < stroke.length; i += 1) {
      const point = stroke[i];
      segment(prev.x * scale, prev.y * scale, point.x * scale, point.y * scale);
      prev = point;
    }
  }

  const header = new Uint8Array(13);
  writeUint32(header, 0, width);
  writeUint32(header, 4, height);
  header[8] = 1; // bit depth
  header[9] = 0; // greyscale
  header[10] = 0; // deflate
  header[11] = 0; // adaptive filtering
  header[12] = 0; // no interlace

  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunkOf('IHDR', header),
    chunkOf('IDAT', zlibStored(raw)),
    chunkOf('IEND', new Uint8Array(0)),
  ];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const png = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    png.set(part, at);
    at += part.length;
  }
  return toBase64(png);
};
