import jpeg from 'jpeg-js';
import { BUILTIN_QR_LOGOS } from '../src/data/qrLogos.ts';

export type QrLogoShape = 'rounded' | 'circle' | 'square';
export type QrLogoPresetId =
  | 'whatsapp'
  | 'instagram'
  | 'wifi'
  | 'location'
  | 'store'
  | 'link'
  | 'pay';

export type SupportedLogoMime = 'image/png' | 'image/jpeg' | 'image/webp';

export interface DecodedRgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface LoadedPresetLogo {
  kind: 'preset';
  presetId: QrLogoPresetId;
  sizePct: number;
  shape: QrLogoShape;
  bgColor: string;
}

export interface LoadedRasterLogo {
  kind: 'raster';
  mime: SupportedLogoMime;
  bytes: Uint8Array;
  dataUrl: string;
  sizePct: number;
  shape: QrLogoShape;
  bgColor: string;
}

export type LoadedQrLogo = LoadedPresetLogo | LoadedRasterLogo;

export class QrLogoError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'QrLogoError';
    this.status = status;
  }
}

export const MAX_EXTERNAL_LOGO_BYTES = 512 * 1024; // 512 KB
export const MAX_DATA_URL_LOGO_BYTES = 300 * 1024; // 300 KB binary (~400 KB base64)
const MAX_LOGO_DIMENSION = 2048;
const MAX_LOGO_PIXELS = 2_000_000;
const FETCH_TIMEOUT_MS = 4000;
const MAX_REDIRECTS = 2;

export const VALID_LOGO_PRESETS = new Set<QrLogoPresetId>([
  'whatsapp',
  'instagram',
  'wifi',
  'location',
  'store',
  'link',
  'pay',
]);

export const VALID_LOGO_SHAPES = new Set<QrLogoShape>(['rounded', 'circle', 'square']);

// ---------------------------------------------------------------------------
// IP / URL SAFETY VALIDATION (SSRF PROTECTION)
// ---------------------------------------------------------------------------

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null; // Block octal obfuscation
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return octets;
}

function isPrivateIpv4Octets(o: number[]): boolean {
  const [a, b, c] = o;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Strip IPv6 zone index if present
  const zoneIdx = ip.indexOf('%');
  const cleanIp = zoneIdx >= 0 ? ip.slice(0, zoneIdx) : ip;

  const v4 = parseIpv4Octets(cleanIp);
  if (v4) {
    return isPrivateIpv4Octets(v4);
  }

  if (cleanIp.includes(':')) {
    if (cleanIp === '::' || cleanIp === '::1') return true;
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
    if (cleanIp.startsWith('::ffff:')) {
      const tail = cleanIp.slice('::ffff:'.length);
      const mappedV4 = parseIpv4Octets(tail);
      if (mappedV4) return isPrivateIpv4Octets(mappedV4);
      const hexPair = tail.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
      if (hexPair) {
        const hi = Number.parseInt(hexPair[1], 16);
        const lo = Number.parseInt(hexPair[2], 16);
        return isPrivateIpv4Octets([(hi >>> 8) & 0xff, hi & 0xff, (lo >>> 8) & 0xff, lo & 0xff]);
      }
      return true;
    }
    const firstHextetMatch = cleanIp.match(/^([0-9a-f]{1,4}):/i);
    if (firstHextetMatch) {
      const first = Number.parseInt(firstHextetMatch[1], 16);
      // fc00::/7 (ULA), fe80::/10 (link-local), fec0::/10 (site-local), ff00::/8 (multicast)
      if ((first & 0xfe00) === 0xfc00) return true;
      if ((first & 0xffc0) === 0xfe80) return true;
      if ((first & 0xffc0) === 0xfec0) return true;
      if ((first & 0xff00) === 0xff00) return true;
    }
    if (cleanIp.startsWith('0:')) return true;
    return false;
  }

  return false;
}

export function validatePublicLogoUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1024) {
    throw new QrLogoError('URL logo tidak valid atau melebihi 1024 karakter.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new QrLogoError('Parameter "logo" harus berupa URL gambar valid (https://...).');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new QrLogoError('URL logo hanya mendukung protokol http:// atau https://.');
  }
  if (parsed.username || parsed.password) {
    throw new QrLogoError('URL logo tidak boleh menyertakan kredensial login.');
  }

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) {
    throw new QrLogoError('Hostname URL logo tidak valid.');
  }
  if (
    host === 'localhost' ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    throw new QrLogoError('URL logo tidak boleh mengarah ke alamat lokal atau internal.');
  }

  // Block obfuscated integer/hex/octal single-label IPv4 hosts like 2130706433 or 0x7f000001
  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) {
    throw new QrLogoError('URL logo harus menggunakan domain publik yang valid.');
  }
  if (/^[\d.]+$/.test(host) && !parseIpv4Octets(host)) {
    throw new QrLogoError('Format alamat IP pada URL logo tidak valid.');
  }
  if (isBlockedIpAddress(host)) {
    throw new QrLogoError('URL logo tidak boleh mengarah ke alamat IP privat atau lokal.');
  }

  return parsed;
}

// ---------------------------------------------------------------------------
// BINARY FORMAT DETECTION & BASE64 HELPERS
// ---------------------------------------------------------------------------

export function detectRasterImageMime(bytes: Uint8Array): SupportedLogoMime | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'image/webp';
  }
  return null;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new QrLogoError('Encoding base64 logo tidak valid.');
  }
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function parseLogoDataUrl(rawDataUrl: string): {
  mime: SupportedLogoMime;
  bytes: Uint8Array;
  dataUrl: string;
} {
  const trimmed = rawDataUrl.trim();
  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new QrLogoError(
      'Format "logoDataUrl" harus berupa base64 gambar PNG, JPG, atau WebP.'
    );
  }
  const payloadB64 = match[2].replace(/\s+/g, '');
  if (payloadB64.length > Math.ceil((MAX_DATA_URL_LOGO_BYTES * 4) / 3) + 8) {
    throw new QrLogoError('Ukuran file logo base64 maksimal 300 KB.');
  }
  let bytes: Uint8Array;
  try {
    bytes = base64ToUint8(payloadB64);
  } catch {
    throw new QrLogoError('Data base64 logo tidak dapat dibaca.');
  }
  if (bytes.length === 0 || bytes.length > MAX_DATA_URL_LOGO_BYTES) {
    throw new QrLogoError('Ukuran file logo base64 maksimal 300 KB.');
  }
  const detectedMime = detectRasterImageMime(bytes);
  if (!detectedMime) {
    throw new QrLogoError(
      'Isi file logo tidak dikenali sebagai gambar PNG, JPG, atau WebP yang valid.'
    );
  }
  return {
    mime: detectedMime,
    bytes,
    dataUrl: `data:${detectedMime};base64,${uint8ToBase64(bytes)}`,
  };
}

// ---------------------------------------------------------------------------
// SAFE EXTERNAL LOGO FETCHER (Node.js & Cloudflare Workers)
// ---------------------------------------------------------------------------

async function readResponseBytesWithLimit(
  response: Response,
  maxBytes: number
): Promise<Uint8Array> {
  const declaredLen = response.headers.get('content-length');
  if (declaredLen) {
    const parsedLen = Number.parseInt(declaredLen, 10);
    if (Number.isFinite(parsedLen) && parsedLen > maxBytes) {
      throw new QrLogoError('Ukuran gambar logo dari URL melebihi batas 512 KB.');
    }
  }
  const body = response.body;
  if (!body) {
    throw new QrLogoError('Respons gambar logo kosong.');
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new QrLogoError('Ukuran gambar logo dari URL melebihi batas 512 KB.');
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function fetchSafeExternalLogo(
  rawUrl: string,
  assertHostSafe?: (hostname: string) => Promise<void>
): Promise<{ mime: SupportedLogoMime; bytes: Uint8Array; dataUrl: string }> {
  let currentUrl = validatePublicLogoUrl(rawUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (assertHostSafe) {
      await assertHostSafe(currentUrl.hostname);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let resp: Response;
    try {
      resp = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'image/png, image/jpeg, image/webp;q=0.9',
          'User-Agent': 'GarisKode-QR-Logo-Fetcher/1.0',
        },
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new QrLogoError('Waktu tunggu memuat logo dari URL habis (maks 4 detik).');
      }
      throw new QrLogoError('Gagal mengunduh gambar logo dari URL yang diberikan.');
    } finally {
      clearTimeout(timer);
    }

    if (resp.status >= 300 && resp.status < 400) {
      if (hop >= MAX_REDIRECTS) {
        throw new QrLogoError('Terlalu banyak pengalihan (redirect) pada URL logo.');
      }
      const location = resp.headers.get('location');
      if (!location) {
        throw new QrLogoError('Pengalihan URL logo tidak memiliki tujuan yang valid.');
      }
      currentUrl = validatePublicLogoUrl(new URL(location, currentUrl).toString());
      continue;
    }

    if (!resp.ok) {
      throw new QrLogoError(`Gagal memuat logo dari URL (HTTP ${resp.status}).`);
    }

    const bytes = await readResponseBytesWithLimit(resp, MAX_EXTERNAL_LOGO_BYTES);
    const mime = detectRasterImageMime(bytes);
    if (!mime) {
      throw new QrLogoError(
        'URL logo harus berupa file gambar PNG, JPG, atau WebP yang valid (SVG eksternal tidak diizinkan).'
      );
    }

    return {
      mime,
      bytes,
      dataUrl: `data:${mime};base64,${uint8ToBase64(bytes)}`,
    };
  }

  throw new QrLogoError('Gagal memuat logo dari URL.');
}

// ---------------------------------------------------------------------------
// PURE TYPESCRIPT PNG DECODER (via Web DecompressionStream)
// ---------------------------------------------------------------------------

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

async function zlibInflateWithLimit(
  compressed: Uint8Array,
  maxOutputBytes: number
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new QrLogoError('Runtime server tidak mendukung dekompresi gambar PNG.');
  }
  const ds = new DecompressionStream('deflate');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const writePromise = writer
    .write(copy)
    .then(() => writer.close())
    .catch(() => {});

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxOutputBytes) {
          await reader.cancel().catch(() => {});
          throw new QrLogoError('Ukuran data gambar PNG setelah dekompresi melebihi batas aman.');
        }
        chunks.push(value);
      }
    }
  } catch (err) {
    if (err instanceof QrLogoError) throw err;
    throw new QrLogoError('File PNG logo rusak atau tidak dapat didekompresi.');
  } finally {
    await writePromise;
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function decodePngToRgba(bytes: Uint8Array): Promise<DecodedRgbaImage> {
  if (detectRasterImageMime(bytes) !== 'image/png') {
    throw new QrLogoError('Data gambar PNG logo tidak valid.');
  }

  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  let transparency: Uint8Array | null = null;
  const idatChunks: Uint8Array[] = [];
  let idatTotal = 0;

  while (pos + 12 <= bytes.length) {
    const length = readUint32BE(bytes, pos);
    const type = String.fromCharCode(
      bytes[pos + 4],
      bytes[pos + 5],
      bytes[pos + 6],
      bytes[pos + 7]
    );
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new QrLogoError('Struktur file PNG logo terpotong.');
    }

    if (type === 'IHDR') {
      if (length < 13) throw new QrLogoError('Header PNG logo tidak valid.');
      width = readUint32BE(bytes, dataStart);
      height = readUint32BE(bytes, dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      const compression = bytes[dataStart + 10];
      const filter = bytes[dataStart + 11];
      interlace = bytes[dataStart + 12];

      if (
        width <= 0 ||
        height <= 0 ||
        width > MAX_LOGO_DIMENSION ||
        height > MAX_LOGO_DIMENSION ||
        width * height > MAX_LOGO_PIXELS
      ) {
        throw new QrLogoError('Dimensi gambar logo PNG maksimal 2048x2048 piksel.');
      }
      if (compression !== 0 || filter !== 0) {
        throw new QrLogoError('Metode kompresi PNG logo tidak didukung.');
      }
      if (interlace !== 0) {
        throw new QrLogoError(
          'PNG interlaced (Adam7) belum didukung pada output PNG. Simpan ulang PNG tanpa interlace atau gunakan format=svg.'
        );
      }
      if (![1, 2, 4, 8].includes(bitDepth)) {
        throw new QrLogoError(
          'Kedalaman warna PNG logo (bit depth 16) belum didukung. Gunakan PNG 8-bit standar.'
        );
      }
    } else if (type === 'PLTE') {
      palette = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'tRNS') {
      transparency = bytes.subarray(dataStart, dataEnd);
    } else if (type === 'IDAT') {
      idatChunks.push(bytes.subarray(dataStart, dataEnd));
      idatTotal += length;
    } else if (type === 'IEND') {
      break;
    }

    pos = dataEnd + 4;
  }

  if (width <= 0 || height <= 0 || idatTotal === 0) {
    throw new QrLogoError('File PNG logo tidak memiliki data piksel yang valid.');
  }

  let samplesPerPixel = 0;
  if (colorType === 0) samplesPerPixel = 1;
  else if (colorType === 2) samplesPerPixel = 3;
  else if (colorType === 3) samplesPerPixel = 1;
  else if (colorType === 4) samplesPerPixel = 2;
  else if (colorType === 6) samplesPerPixel = 4;
  else throw new QrLogoError('Tipe warna PNG logo tidak didukung.');

  if ((colorType === 2 || colorType === 4 || colorType === 6) && bitDepth !== 8) {
    throw new QrLogoError('Gunakan gambar PNG 8-bit untuk logo kustom.');
  }

  const bitsPerRow = width * samplesPerPixel * bitDepth;
  const rowBytes = Math.ceil(bitsPerRow / 8);
  const bpp = Math.max(1, Math.ceil((samplesPerPixel * bitDepth) / 8));
  const expectedRawLen = height * (1 + rowBytes);

  const combinedIdat = new Uint8Array(idatTotal);
  let idatOffset = 0;
  for (const chunk of idatChunks) {
    combinedIdat.set(chunk, idatOffset);
    idatOffset += chunk.byteLength;
  }

  const raw = await zlibInflateWithLimit(combinedIdat, expectedRawLen);
  if (raw.length < expectedRawLen) {
    throw new QrLogoError('Data piksel PNG logo tidak lengkap.');
  }

  const unfiltered = new Uint8Array(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const srcStart = y * (1 + rowBytes);
    const filterType = raw[srcStart];
    const dstStart = y * rowBytes;
    const prevStart = (y - 1) * rowBytes;

    for (let x = 0; x < rowBytes; x++) {
      const val = raw[srcStart + 1 + x];
      const left = x >= bpp ? unfiltered[dstStart + x - bpp] : 0;
      const up = y > 0 ? unfiltered[prevStart + x] : 0;
      const upLeft = y > 0 && x >= bpp ? unfiltered[prevStart + x - bpp] : 0;
      let recon = val;
      if (filterType === 1) recon = (val + left) & 0xff;
      else if (filterType === 2) recon = (val + up) & 0xff;
      else if (filterType === 3) recon = (val + ((left + up) >>> 1)) & 0xff;
      else if (filterType === 4) recon = (val + paethPredictor(left, up, upLeft)) & 0xff;
      else if (filterType !== 0) {
        throw new QrLogoError('Filter baris PNG logo tidak valid.');
      }
      unfiltered[dstStart + x] = recon;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  const readPackedIndex = (rowOffset: number, x: number): number => {
    if (bitDepth === 8) return unfiltered[rowOffset + x];
    const pixelsPerByte = 8 / bitDepth;
    const byte = unfiltered[rowOffset + Math.floor(x / pixelsPerByte)];
    const shift = (pixelsPerByte - 1 - (x % pixelsPerByte)) * bitDepth;
    return (byte >>> shift) & ((1 << bitDepth) - 1);
  };

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowBytes;
    for (let x = 0; x < width; x++) {
      const outIdx = (y * width + x) * 4;
      if (colorType === 6) {
        const s = rowOffset + x * 4;
        rgba[outIdx] = unfiltered[s];
        rgba[outIdx + 1] = unfiltered[s + 1];
        rgba[outIdx + 2] = unfiltered[s + 2];
        rgba[outIdx + 3] = unfiltered[s + 3];
      } else if (colorType === 2) {
        const s = rowOffset + x * 3;
        const r = unfiltered[s];
        const g = unfiltered[s + 1];
        const b = unfiltered[s + 2];
        rgba[outIdx] = r;
        rgba[outIdx + 1] = g;
        rgba[outIdx + 2] = b;
        let a = 255;
        if (transparency && transparency.length >= 6) {
          const tr = (transparency[0] << 8) | transparency[1];
          const tg = (transparency[2] << 8) | transparency[3];
          const tb = (transparency[4] << 8) | transparency[5];
          if (r === tr && g === tg && b === tb) a = 0;
        }
        rgba[outIdx + 3] = a;
      } else if (colorType === 4) {
        const s = rowOffset + x * 2;
        const g = unfiltered[s];
        rgba[outIdx] = g;
        rgba[outIdx + 1] = g;
        rgba[outIdx + 2] = g;
        rgba[outIdx + 3] = unfiltered[s + 1];
      } else if (colorType === 0) {
        const rawG = readPackedIndex(rowOffset, x);
        const maxVal = (1 << bitDepth) - 1;
        const g = Math.round((rawG * 255) / maxVal);
        rgba[outIdx] = g;
        rgba[outIdx + 1] = g;
        rgba[outIdx + 2] = g;
        let a = 255;
        if (transparency && transparency.length >= 2) {
          const tg = (transparency[0] << 8) | transparency[1];
          if (rawG === tg) a = 0;
        }
        rgba[outIdx + 3] = a;
      } else if (colorType === 3) {
        if (!palette) throw new QrLogoError('Palet warna PNG logo tidak ditemukan.');
        const idx = readPackedIndex(rowOffset, x);
        const p = idx * 3;
        if (p + 2 >= palette.length) {
          rgba[outIdx] = 255;
          rgba[outIdx + 1] = 255;
          rgba[outIdx + 2] = 255;
          rgba[outIdx + 3] = 0;
        } else {
          rgba[outIdx] = palette[p];
          rgba[outIdx + 1] = palette[p + 1];
          rgba[outIdx + 2] = palette[p + 2];
          rgba[outIdx + 3] = transparency && idx < transparency.length ? transparency[idx] : 255;
        }
      }
    }
  }

  return { width, height, data: rgba };
}

export async function decodeRasterLogoToRgba(
  mime: SupportedLogoMime,
  bytes: Uint8Array
): Promise<DecodedRgbaImage> {
  if (mime === 'image/png') {
    return decodePngToRgba(bytes);
  }
  if (mime === 'image/jpeg') {
    try {
      const decodeFn = jpeg.decode as unknown as (
        buf: Uint8Array,
        opts: Record<string, unknown>
      ) => { width: number; height: number; data: Uint8Array };
      const decoded = decodeFn(bytes, {
        useTArray: true,
        formatAsRGBA: true,
        maxResolutionInMP: 4,
        maxMemoryUsageInMB: 24,
      });
      if (
        !decoded ||
        decoded.width <= 0 ||
        decoded.height <= 0 ||
        decoded.width > MAX_LOGO_DIMENSION ||
        decoded.height > MAX_LOGO_DIMENSION
      ) {
        throw new QrLogoError('Dimensi gambar logo JPG maksimal 2048x2048 piksel.');
      }
      return {
        width: decoded.width,
        height: decoded.height,
        data: decoded.data instanceof Uint8Array ? decoded.data : new Uint8Array(decoded.data),
      };
    } catch (err) {
      if (err instanceof QrLogoError) throw err;
      throw new QrLogoError('File logo JPG rusak atau tidak dapat didekode.');
    }
  }
  throw new QrLogoError(
    'Format logo WebP saat ini didukung pada format=svg. Untuk output format=png, gunakan gambar PNG atau JPG.'
  );
}

// ---------------------------------------------------------------------------
// PURE TYPESCRIPT ANTI-ALIASED DRAWING & COMPOSITING
// ---------------------------------------------------------------------------

function parseHexRgba(hex: string): [number, number, number, number] {
  const clean = hex.replace(/^#/, '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
    255,
  ];
}

function shapeCoverage(
  px: number,
  py: number,
  left: number,
  top: number,
  size: number,
  shape: QrLogoShape
): number {
  const cx = left + size / 2;
  const cy = top + size / 2;
  const half = size / 2;
  if (shape === 'square') {
    const dx = Math.abs(px - cx) - half;
    const dy = Math.abs(py - cy) - half;
    const d = Math.max(dx, dy);
    return Math.max(0, Math.min(1, 0.5 - d));
  }
  if (shape === 'circle') {
    const d = Math.hypot(px - cx, py - cy) - half;
    return Math.max(0, Math.min(1, 0.5 - d));
  }
  // rounded
  const radius = size * 0.22;
  const qx = Math.abs(px - cx) - (half - radius);
  const qy = Math.abs(py - cy) - (half - radius);
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  return Math.max(0, Math.min(1, 0.5 - d));
}

function blendPixel(
  dst: Uint8Array,
  idx: number,
  srcR: number,
  srcG: number,
  srcB: number,
  srcAlpha01: number
): void {
  if (srcAlpha01 <= 0) return;
  if (srcAlpha01 >= 0.999) {
    dst[idx] = srcR;
    dst[idx + 1] = srcG;
    dst[idx + 2] = srcB;
    dst[idx + 3] = 255;
    return;
  }
  const dstA = dst[idx + 3] / 255;
  const outA = srcAlpha01 + dstA * (1 - srcAlpha01);
  if (outA <= 0) return;
  dst[idx] = Math.round((srcR * srcAlpha01 + dst[idx] * dstA * (1 - srcAlpha01)) / outA);
  dst[idx + 1] = Math.round((srcG * srcAlpha01 + dst[idx + 1] * dstA * (1 - srcAlpha01)) / outA);
  dst[idx + 2] = Math.round((srcB * srcAlpha01 + dst[idx + 2] * dstA * (1 - srcAlpha01)) / outA);
  dst[idx + 3] = Math.round(outA * 255);
}

function sampleBilinearRgba(
  src: DecodedRgbaImage,
  fx: number,
  fy: number
): [number, number, number, number] {
  const x0 = Math.max(0, Math.min(src.width - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(src.height - 1, Math.floor(fy)));
  const x1 = Math.min(src.width - 1, x0 + 1);
  const y1 = Math.min(src.height - 1, y0 + 1);
  const dx = Math.max(0, Math.min(1, fx - x0));
  const dy = Math.max(0, Math.min(1, fy - y0));

  const i00 = (y0 * src.width + x0) * 4;
  const i10 = (y0 * src.width + x1) * 4;
  const i01 = (y1 * src.width + x0) * 4;
  const i11 = (y1 * src.width + x1) * 4;

  const w00 = (1 - dx) * (1 - dy);
  const w10 = dx * (1 - dy);
  const w01 = (1 - dx) * dy;
  const w11 = dx * dy;

  // Premultiplied alpha interpolation avoids dark fringes on transparent PNG edges
  const a00 = src.data[i00 + 3] / 255;
  const a10 = src.data[i10 + 3] / 255;
  const a01 = src.data[i01 + 3] / 255;
  const a11 = src.data[i11 + 3] / 255;
  const a = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
  if (a <= 0.001) return [0, 0, 0, 0];

  const r =
    (src.data[i00] * a00 * w00 +
      src.data[i10] * a10 * w10 +
      src.data[i01] * a01 * w01 +
      src.data[i11] * a11 * w11) /
    a;
  const g =
    (src.data[i00 + 1] * a00 * w00 +
      src.data[i10 + 1] * a10 * w10 +
      src.data[i01 + 1] * a01 * w01 +
      src.data[i11 + 1] * a11 * w11) /
    a;
  const b =
    (src.data[i00 + 2] * a00 * w00 +
      src.data[i10 + 2] * a10 * w10 +
      src.data[i01 + 2] * a01 * w01 +
      src.data[i11 + 2] * a11 * w11) /
    a;

  return [r, g, b, a];
}

function drawRoundedRectStroke(
  ctx: DecodedRgbaImage,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  strokeWidth: number,
  color: [number, number, number]
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const halfW = w / 2;
  const halfH = h / 2;
  const minX = Math.max(0, Math.floor(x - strokeWidth));
  const maxX = Math.min(ctx.width - 1, Math.ceil(x + w + strokeWidth));
  const minY = Math.max(0, Math.floor(y - strokeWidth));
  const maxY = Math.min(ctx.height - 1, Math.ceil(y + h + strokeWidth));
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const qx = Math.abs(px + 0.5 - cx) - (halfW - r);
      const qy = Math.abs(py + 0.5 - cy) - (halfH - r);
      const sdf =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
      const dist = Math.abs(sdf) - strokeWidth / 2;
      const cov = Math.max(0, Math.min(1, 0.5 - dist));
      if (cov > 0) {
        blendPixel(ctx.data, (py * ctx.width + px) * 4, color[0], color[1], color[2], cov);
      }
    }
  }
}

function drawCircle(
  ctx: DecodedRgbaImage,
  cx: number,
  cy: number,
  radius: number,
  color: [number, number, number],
  strokeWidth = 0
): void {
  const pad = Math.ceil(radius + strokeWidth + 2);
  const minX = Math.max(0, Math.floor(cx - pad));
  const maxX = Math.min(ctx.width - 1, Math.ceil(cx + pad));
  const minY = Math.max(0, Math.floor(cy - pad));
  const maxY = Math.min(ctx.height - 1, Math.ceil(cy + pad));
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - radius;
      const edge = strokeWidth > 0 ? Math.abs(d) - strokeWidth / 2 : d;
      const cov = Math.max(0, Math.min(1, 0.5 - edge));
      if (cov > 0) {
        blendPixel(ctx.data, (py * ctx.width + px) * 4, color[0], color[1], color[2], cov);
      }
    }
  }
}

function drawSegment(
  ctx: DecodedRgbaImage,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number,
  color: [number, number, number]
): void {
  const pad = Math.ceil(strokeWidth + 2);
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - pad));
  const maxX = Math.min(ctx.width - 1, Math.ceil(Math.max(x1, x2) + pad));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - pad));
  const maxY = Math.min(ctx.height - 1, Math.ceil(Math.max(y1, y2) + pad));
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy || 1;
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const t = Math.max(0, Math.min(1, ((px + 0.5 - x1) * vx + (py + 0.5 - y1) * vy) / lenSq));
      const d = Math.hypot(px + 0.5 - (x1 + t * vx), py + 0.5 - (y1 + t * vy)) - strokeWidth / 2;
      const cov = Math.max(0, Math.min(1, 0.5 - d));
      if (cov > 0) {
        blendPixel(ctx.data, (py * ctx.width + px) * 4, color[0], color[1], color[2], cov);
      }
    }
  }
}

function drawArc(
  ctx: DecodedRgbaImage,
  cx: number,
  cy: number,
  radius: number,
  startRad: number,
  endRad: number,
  strokeWidth: number,
  color: [number, number, number]
): void {
  const steps = Math.max(12, Math.ceil(Math.abs(endRad - startRad) * radius * 0.6));
  let px = cx + Math.cos(startRad) * radius;
  let py = cy + Math.sin(startRad) * radius;
  for (let i = 1; i <= steps; i++) {
    const a = startRad + ((endRad - startRad) * i) / steps;
    const nx = cx + Math.cos(a) * radius;
    const ny = cy + Math.sin(a) * radius;
    drawSegment(ctx, px, py, nx, ny, strokeWidth, color);
    px = nx;
    py = ny;
  }
}

export function drawPresetLogoIconRgba(presetId: QrLogoPresetId, size = 128): DecodedRgbaImage {
  const meta = BUILTIN_QR_LOGOS.find((item) => item.id === presetId) ?? BUILTIN_QR_LOGOS[0];
  const [bgR, bgG, bgB] = parseHexRgba(meta.bgColor);
  const fg: [number, number, number] = [255, 255, 255];
  const canvas: DecodedRgbaImage = {
    width: size,
    height: size,
    data: new Uint8Array(size * size * 4),
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cov = shapeCoverage(x + 0.5, y + 0.5, 0, 0, size, 'rounded');
      if (cov > 0) {
        blendPixel(canvas.data, (y * size + x) * 4, bgR, bgG, bgB, cov);
      }
    }
  }

  // Coordinate helper mapped from 24x24 viewBox inside padded 62% center icon area
  const iconBox = size * 0.625;
  const origin = (size - iconBox) / 2;
  const u = iconBox / 24;
  const tx = (v: number) => origin + v * u;
  const ty = (v: number) => origin + v * u;

  if (presetId === 'instagram') {
    drawRoundedRectStroke(canvas, tx(3), ty(3), 18 * u, 18 * u, 5 * u, 2.2 * u, fg);
    drawCircle(canvas, tx(12), ty(12), 4.1 * u, fg, 2.1 * u);
    drawCircle(canvas, tx(17.5), ty(6.5), 1.35 * u, fg);
  } else if (presetId === 'wifi') {
    drawArc(canvas, tx(12), ty(19), 13.5 * u, -Math.PI * 0.78, -Math.PI * 0.22, 2.2 * u, fg);
    drawArc(canvas, tx(12), ty(19), 9.2 * u, -Math.PI * 0.77, -Math.PI * 0.23, 2.2 * u, fg);
    drawArc(canvas, tx(12), ty(19), 4.9 * u, -Math.PI * 0.74, -Math.PI * 0.26, 2.2 * u, fg);
    drawCircle(canvas, tx(12), ty(19.2), 1.6 * u, fg);
  } else if (presetId === 'location') {
    drawCircle(canvas, tx(12), ty(9.8), 6.2 * u, fg, 2.2 * u);
    drawSegment(canvas, tx(6.8), ty(13.4), tx(12), ty(21), 2.2 * u, fg);
    drawSegment(canvas, tx(17.2), ty(13.4), tx(12), ty(21), 2.2 * u, fg);
    drawCircle(canvas, tx(12), ty(9.8), 2.3 * u, fg);
  } else if (presetId === 'store') {
    drawSegment(canvas, tx(3), ty(9), tx(4.7), ty(4.2), 2.0 * u, fg);
    drawSegment(canvas, tx(4.7), ty(4.2), tx(19.3), ty(4.2), 2.0 * u, fg);
    drawSegment(canvas, tx(19.3), ty(4.2), tx(21), ty(9), 2.0 * u, fg);
    drawSegment(canvas, tx(3), ty(9), tx(21), ty(9), 2.0 * u, fg);
    drawSegment(canvas, tx(4.5), ty(9), tx(4.5), ty(19.8), 2.0 * u, fg);
    drawSegment(canvas, tx(19.5), ty(9), tx(19.5), ty(19.8), 2.0 * u, fg);
    drawSegment(canvas, tx(4.5), ty(19.8), tx(19.5), ty(19.8), 2.0 * u, fg);
    drawSegment(canvas, tx(9.5), ty(19.8), tx(9.5), ty(14.2), 1.9 * u, fg);
    drawSegment(canvas, tx(9.5), ty(14.2), tx(14.5), ty(14.2), 1.9 * u, fg);
    drawSegment(canvas, tx(14.5), ty(14.2), tx(14.5), ty(19.8), 1.9 * u, fg);
  } else if (presetId === 'link') {
    drawRoundedRectStroke(canvas, tx(2.5), ty(8.5), 11 * u, 7 * u, 3.5 * u, 2.2 * u, fg);
    drawRoundedRectStroke(canvas, tx(10.5), ty(8.5), 11 * u, 7 * u, 3.5 * u, 2.2 * u, fg);
    drawSegment(canvas, tx(8.5), ty(12), tx(15.5), ty(12), 2.1 * u, fg);
  } else if (presetId === 'pay') {
    drawRoundedRectStroke(canvas, tx(2.5), ty(5.5), 19 * u, 13 * u, 2.4 * u, 2.1 * u, fg);
    drawSegment(canvas, tx(2.5), ty(10), tx(21.5), ty(10), 2.3 * u, fg);
    drawCircle(canvas, tx(16.6), ty(14.5), 1.5 * u, fg);
  } else {
    // whatsapp bubble + phone handset
    drawCircle(canvas, tx(12.2), ty(11.6), 8.2 * u, fg, 2.1 * u);
    drawSegment(canvas, tx(5.5), ty(16.8), tx(3.4), ty(21.1), 2.0 * u, fg);
    drawSegment(canvas, tx(3.4), ty(21.1), tx(8.4), ty(19.2), 2.0 * u, fg);
    drawArc(canvas, tx(12.5), ty(11.4), 3.6 * u, Math.PI * 0.2, Math.PI * 1.15, 2.0 * u, fg);
    drawCircle(canvas, tx(9.8), ty(9.1), 1.35 * u, fg);
    drawCircle(canvas, tx(15.1), ty(13.8), 1.35 * u, fg);
  }

  return canvas;
}

export function compositeLogoOntoRgba(
  qrRgba: Uint8Array,
  qrSize: number,
  logo: LoadedQrLogo,
  logoRgba: DecodedRgbaImage
): void {
  const badgeSize = Math.max(20, Math.round((qrSize * logo.sizePct) / 100));
  const badgeLeft = Math.round((qrSize - badgeSize) / 2);
  const badgeTop = Math.round((qrSize - badgeSize) / 2);
  const [bgR, bgG, bgB] = parseHexRgba(logo.bgColor);

  // Inner logo sits with clean breathing padding inside the badge
  const innerPadRatio = logo.kind === 'preset' ? 0.08 : 0.12;
  const maxInner = badgeSize * (1 - innerPadRatio * 2);
  const aspect = logoRgba.width / Math.max(1, logoRgba.height);
  const drawW = aspect >= 1 ? maxInner : maxInner * aspect;
  const drawH = aspect >= 1 ? maxInner / aspect : maxInner;
  const drawLeft = badgeLeft + (badgeSize - drawW) / 2;
  const drawTop = badgeTop + (badgeSize - drawH) / 2;

  const yStart = Math.max(0, Math.floor(badgeTop - 1));
  const yEnd = Math.min(qrSize - 1, Math.ceil(badgeTop + badgeSize + 1));
  const xStart = Math.max(0, Math.floor(badgeLeft - 1));
  const xEnd = Math.min(qrSize - 1, Math.ceil(badgeLeft + badgeSize + 1));

  // Paint badge background smoothly over QR center
  for (let y = yStart; y <= yEnd; y++) {
    for (let x = xStart; x <= xEnd; x++) {
      const cov = shapeCoverage(x + 0.5, y + 0.5, badgeLeft, badgeTop, badgeSize, logo.shape);
      if (cov <= 0) continue;
      const idx = (y * qrSize + x) * 4;
      blendPixel(qrRgba, idx, bgR, bgG, bgB, cov);
    }
  }

  // Paint logo pixels with premultiplied bilinear filtering & badge clipping
  const lyStart = Math.max(0, Math.floor(drawTop));
  const lyEnd = Math.min(qrSize - 1, Math.ceil(drawTop + drawH));
  const lxStart = Math.max(0, Math.floor(drawLeft));
  const lxEnd = Math.min(qrSize - 1, Math.ceil(drawLeft + drawW));

  for (let y = lyStart; y <= lyEnd; y++) {
    const sy = ((y + 0.5 - drawTop) / Math.max(1, drawH)) * logoRgba.height - 0.5;
    if (sy < -0.5 || sy > logoRgba.height - 0.5) continue;
    for (let x = lxStart; x <= lxEnd; x++) {
      const sx = ((x + 0.5 - drawLeft) / Math.max(1, drawW)) * logoRgba.width - 0.5;
      if (sx < -0.5 || sx > logoRgba.width - 0.5) continue;
      const badgeCov = shapeCoverage(x + 0.5, y + 0.5, badgeLeft, badgeTop, badgeSize, logo.shape);
      if (badgeCov <= 0) continue;
      const [sr, sg, sb, sa] = sampleBilinearRgba(logoRgba, sx, sy);
      const effA = sa * badgeCov;
      if (effA <= 0.001) continue;
      const idx = (y * qrSize + x) * 4;
      blendPixel(qrRgba, idx, sr, sg, sb, effA);
    }
  }
}

export function buildLogoSvgOverlay(totalModules: number, logo: LoadedQrLogo): string {
  const badgeSize = (totalModules * logo.sizePct) / 100;
  const badgePos = (totalModules - badgeSize) / 2;
  const radius =
    logo.shape === 'circle' ? badgeSize / 2 : logo.shape === 'rounded' ? badgeSize * 0.22 : 0;
  const padRatio = logo.kind === 'preset' ? 0.08 : 0.12;
  const innerSize = badgeSize * (1 - padRatio * 2);
  const innerPos = badgePos + badgeSize * padRatio;

  const badgeShape =
    logo.shape === 'circle'
      ? `<circle cx="${(totalModules / 2).toFixed(3)}" cy="${(totalModules / 2).toFixed(3)}" r="${(badgeSize / 2).toFixed(3)}" fill="${logo.bgColor}"/>`
      : `<rect x="${badgePos.toFixed(3)}" y="${badgePos.toFixed(3)}" width="${badgeSize.toFixed(3)}" height="${badgeSize.toFixed(3)}" rx="${radius.toFixed(3)}" ry="${radius.toFixed(3)}" fill="${logo.bgColor}"/>`;

  if (logo.kind === 'preset') {
    const meta = BUILTIN_QR_LOGOS.find((item) => item.id === logo.presetId) ?? BUILTIN_QR_LOGOS[0];
    const iconSize = innerSize * 0.625;
    const iconOffset = innerPos + (innerSize - iconSize) / 2;
    const scale = iconSize / 24;
    const innerRadius = innerSize * 0.22;
    return [
      badgeShape,
      `<rect x="${innerPos.toFixed(3)}" y="${innerPos.toFixed(3)}" width="${innerSize.toFixed(3)}" height="${innerSize.toFixed(3)}" rx="${innerRadius.toFixed(3)}" fill="${meta.bgColor}"/>`,
      `<g transform="translate(${iconOffset.toFixed(3)}, ${iconOffset.toFixed(3)}) scale(${scale.toFixed(5)})" color="${meta.fgColor}">${meta.svgPaths}</g>`,
    ].join('');
  }

  const clipId = 'gk-logo-clip';
  const clipShape =
    logo.shape === 'circle'
      ? `<circle cx="${(totalModules / 2).toFixed(3)}" cy="${(totalModules / 2).toFixed(3)}" r="${(badgeSize / 2).toFixed(3)}"/>`
      : `<rect x="${badgePos.toFixed(3)}" y="${badgePos.toFixed(3)}" width="${badgeSize.toFixed(3)}" height="${badgeSize.toFixed(3)}" rx="${radius.toFixed(3)}" ry="${radius.toFixed(3)}"/>`;

  return [
    `<defs><clipPath id="${clipId}">${clipShape}</clipPath></defs>`,
    badgeShape,
    `<image href="${logo.dataUrl}" x="${innerPos.toFixed(3)}" y="${innerPos.toFixed(3)}" width="${innerSize.toFixed(3)}" height="${innerSize.toFixed(3)}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clipId})"/>`,
  ].join('');
}
