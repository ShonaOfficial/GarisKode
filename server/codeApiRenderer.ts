import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {
  MAX_DATA_URL_LOGO_BYTES,
  QrLogoError,
  VALID_LOGO_PRESETS,
  VALID_LOGO_SHAPES,
  buildLogoSvgOverlay,
  compositeLogoOntoRgba,
  decodeRasterLogoToRgba,
  detectRasterImageMime,
  drawPresetLogoIconRgba,
  fetchSafeExternalLogo,
  parseLogoDataUrl,
  uint8ToBase64,
  type LoadedQrLogo,
  type QrLogoPresetId,
  type QrLogoShape,
} from './qrLogoApiHelper.ts';

export type CodeOutputFormat = 'png' | 'svg';
export type QrEccLevel = 'L' | 'M' | 'Q' | 'H';
export type OneDBarcodeType =
  | 'CODE128'
  | 'EAN13'
  | 'EAN8'
  | 'UPC'
  | 'CODE39'
  | 'ITF14'
  | 'MSI'
  | 'pharmacode'
  | 'codabar';

export interface QrRenderOptions {
  data: string;
  format: CodeOutputFormat;
  size: number;
  margin: number;
  ecc: QrEccLevel;
  fg: string;
  bg: string;
  transparent: boolean;
  logoUrl?: string;
  logoPreset?: QrLogoPresetId;
  logoDataUrl?: string;
  logoSize: number;
  logoShape: QrLogoShape;
  logoBg: string;
}

export interface RenderQrDependencies {
  assertHostSafe?: (hostname: string) => Promise<void>;
}

export interface BarcodeRenderOptions {
  data: string;
  type: OneDBarcodeType;
  format: CodeOutputFormat;
  barWidth: number;
  height: number;
  margin: number;
  fg: string;
  bg: string;
  transparent: boolean;
  displayText: boolean;
}

export interface RenderedCodeResult {
  contentType: 'image/png' | 'image/svg+xml; charset=utf-8';
  body: Uint8Array | string;
  extension: 'png' | 'svg';
}

export class CodeApiValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'CodeApiValidationError';
    this.status = status;
  }
}

const VALID_BARCODE_TYPES: Record<string, OneDBarcodeType> = {
  CODE128: 'CODE128',
  EAN13: 'EAN13',
  'EAN-13': 'EAN13',
  EAN8: 'EAN8',
  'EAN-8': 'EAN8',
  UPC: 'UPC',
  UPCA: 'UPC',
  'UPC-A': 'UPC',
  CODE39: 'CODE39',
  'CODE-39': 'CODE39',
  ITF14: 'ITF14',
  'ITF-14': 'ITF14',
  MSI: 'MSI',
  PHARMACODE: 'pharmacode',
  CODABAR: 'codabar',
};

const VALID_ECC: Record<string, QrEccLevel> = {
  L: 'L',
  M: 'M',
  Q: 'Q',
  H: 'H',
};

export function sanitizeHexColor(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [r, g, b] = trimmed.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseBoolParam(raw: string | null | undefined, defaultValue: boolean): boolean {
  if (raw == null || raw === '') return defaultValue;
  const lower = raw.trim().toLowerCase();
  if (lower === '1' || lower === 'true' || lower === 'yes') return true;
  if (lower === '0' || lower === 'false' || lower === 'no') return false;
  return defaultValue;
}

function clampInt(raw: string | null | undefined, fallback: number, min: number, max: number): number {
  if (raw == null || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function normalizeLogoShape(raw: string | null | undefined): QrLogoShape {
  const clean = (raw || 'rounded').trim().toLowerCase() as QrLogoShape;
  if (VALID_LOGO_SHAPES.has(clean)) return clean;
  throw new CodeApiValidationError(
    'Parameter "logoShape" harus salah satu dari rounded, circle, atau square.'
  );
}

function normalizeLogoPreset(raw: string | null | undefined): QrLogoPresetId | undefined {
  if (!raw || !raw.trim()) return undefined;
  const clean = raw.trim().toLowerCase();
  if (clean === 'none') return undefined;
  if (VALID_LOGO_PRESETS.has(clean as QrLogoPresetId)) return clean as QrLogoPresetId;
  throw new CodeApiValidationError(
    'Parameter "logoPreset" tidak dikenali. Pilihan: whatsapp, instagram, wifi, location, store, link, pay.'
  );
}

export function parseQrQueryParams(
  params: URLSearchParams,
  maxSizePx: number
): QrRenderOptions {
  const rawData = params.get('data') ?? params.get('text') ?? params.get('value') ?? '';
  const data = rawData.trim();
  if (!data) {
    throw new CodeApiValidationError(
      'Parameter "data" wajib diisi. Contoh: /api/qr?data=https://gariskode.my.id'
    );
  }
  if (data.length > 2048) {
    throw new CodeApiValidationError('Panjang parameter "data" maksimal 2048 karakter.');
  }

  const rawFormat = (params.get('format') || 'png').trim().toLowerCase();
  if (rawFormat !== 'png' && rawFormat !== 'svg') {
    throw new CodeApiValidationError('Parameter "format" harus bernilai "png" atau "svg".');
  }

  const logoUrlRaw = (params.get('logo') ?? params.get('logoUrl') ?? '').trim();
  const logoPreset = normalizeLogoPreset(
    params.get('logoPreset') ?? params.get('logo_preset')
  );
  const hasLogo = Boolean(logoUrlRaw || logoPreset);

  const eccParam = params.get('ecc');
  const rawEcc = (eccParam || (hasLogo ? 'H' : 'M')).trim().toUpperCase();
  const ecc = VALID_ECC[rawEcc];
  if (!ecc) {
    throw new CodeApiValidationError('Parameter "ecc" harus salah satu dari L, M, Q, atau H.');
  }

  const size = clampInt(params.get('size'), 300, 64, maxSizePx);
  const margin = clampInt(params.get('margin'), 4, 0, 12);
  const fg = sanitizeHexColor(params.get('fg') ?? params.get('color'), '#000000');
  const bg = sanitizeHexColor(params.get('bg') ?? params.get('bgcolor'), '#FFFFFF');
  const transparent = parseBoolParam(params.get('transparent'), false);
  const logoSize = clampInt(
    params.get('logoSize') ?? params.get('logo_size'),
    22,
    12,
    28
  );
  const logoShape = normalizeLogoShape(params.get('logoShape') ?? params.get('logo_shape'));
  const logoBg = sanitizeHexColor(
    params.get('logoBg') ?? params.get('logo_bg'),
    transparent ? '#FFFFFF' : bg
  );

  return {
    data,
    format: rawFormat,
    size,
    margin,
    ecc,
    fg,
    bg,
    transparent,
    logoUrl: logoUrlRaw || undefined,
    logoPreset,
    logoSize,
    logoShape,
    logoBg,
  };
}

export function parseQrJsonBody(
  body: Record<string, unknown>,
  maxSizePx: number,
  forcedFormat?: CodeOutputFormat
): QrRenderOptions {
  const rawData =
    typeof body.data === 'string'
      ? body.data
      : typeof body.text === 'string'
        ? body.text
        : typeof body.value === 'string'
          ? body.value
          : '';
  const data = rawData.trim();
  if (!data) {
    throw new CodeApiValidationError('Field "data" wajib diisi.');
  }
  if (data.length > 2048) {
    throw new CodeApiValidationError('Panjang field "data" maksimal 2048 karakter.');
  }

  const rawFormat = (
    typeof body.format === 'string' && body.format.trim()
      ? body.format.trim()
      : forcedFormat || 'png'
  ).toLowerCase();
  if (rawFormat !== 'png' && rawFormat !== 'svg') {
    throw new CodeApiValidationError('Field "format" harus bernilai "png" atau "svg".');
  }

  const logoUrl =
    typeof body.logo === 'string'
      ? body.logo.trim()
      : typeof body.logoUrl === 'string'
        ? body.logoUrl.trim()
        : '';
  const logoDataUrl =
    typeof body.logoDataUrl === 'string'
      ? body.logoDataUrl.trim()
      : '';
  const logoPreset = normalizeLogoPreset(
    typeof body.logoPreset === 'string'
      ? body.logoPreset
      : typeof body.logo_preset === 'string'
        ? body.logo_preset
        : undefined
  );
  const hasLogo = Boolean(logoUrl || logoDataUrl || logoPreset);

  const eccRaw =
    typeof body.ecc === 'string' && body.ecc.trim()
      ? body.ecc.trim().toUpperCase()
      : hasLogo
        ? 'H'
        : 'M';
  const ecc = VALID_ECC[eccRaw];
  if (!ecc) {
    throw new CodeApiValidationError('Field "ecc" harus salah satu dari L, M, Q, atau H.');
  }

  const numOrStr = (val: unknown) =>
    typeof val === 'number' || typeof val === 'string' ? String(val) : undefined;
  const boolVal = (val: unknown, fallback: boolean) =>
    typeof val === 'boolean' ? val : parseBoolParam(numOrStr(val), fallback);

  const size = clampInt(numOrStr(body.size), 300, 64, maxSizePx);
  const margin = clampInt(numOrStr(body.margin), 4, 0, 12);
  const fg = sanitizeHexColor(
    typeof body.fg === 'string' ? body.fg : typeof body.color === 'string' ? body.color : undefined,
    '#000000'
  );
  const bg = sanitizeHexColor(
    typeof body.bg === 'string' ? body.bg : typeof body.bgcolor === 'string' ? body.bgcolor : undefined,
    '#FFFFFF'
  );
  const transparent = boolVal(body.transparent, false);
  const logoSize = clampInt(
    numOrStr(body.logoSize ?? body.logo_size),
    22,
    12,
    28
  );
  const logoShape = normalizeLogoShape(
    typeof body.logoShape === 'string'
      ? body.logoShape
      : typeof body.logo_shape === 'string'
        ? body.logo_shape
        : undefined
  );
  const logoBg = sanitizeHexColor(
    typeof body.logoBg === 'string'
      ? body.logoBg
      : typeof body.logo_bg === 'string'
        ? body.logo_bg
        : undefined,
    transparent ? '#FFFFFF' : bg
  );

  return {
    data,
    format: rawFormat,
    size,
    margin,
    ecc,
    fg,
    bg,
    transparent,
    logoUrl: logoUrl || undefined,
    logoDataUrl: logoDataUrl || undefined,
    logoPreset,
    logoSize,
    logoShape,
    logoBg,
  };
}

export async function parseQrFormData(
  formData: FormData,
  maxSizePx: number,
  forcedFormat?: CodeOutputFormat
): Promise<QrRenderOptions> {
  const fields: Record<string, unknown> = {};
  const strField = (name: string): string | undefined => {
    const val = formData.get(name);
    return typeof val === 'string' ? val : undefined;
  };

  for (const key of [
    'data',
    'text',
    'value',
    'format',
    'size',
    'margin',
    'ecc',
    'fg',
    'color',
    'bg',
    'bgcolor',
    'transparent',
    'logoPreset',
    'logo_preset',
    'logoSize',
    'logo_size',
    'logoShape',
    'logo_shape',
    'logoBg',
    'logo_bg',
    'logoDataUrl',
    'logoUrl',
  ]) {
    const v = strField(key);
    if (v !== undefined) fields[key] = v;
  }

  const uploadedEntry = formData.get('logo') ?? formData.get('file');
  if (typeof uploadedEntry === 'string') {
    const trimmed = uploadedEntry.trim();
    if (trimmed.startsWith('data:image/')) {
      fields.logoDataUrl = trimmed;
    } else if (trimmed) {
      fields.logo = trimmed;
    }
  } else if (uploadedEntry && typeof uploadedEntry === 'object' && 'arrayBuffer' in uploadedEntry) {
    const file = uploadedEntry as Blob;
    if (file.size > 0) {
      if (file.size > MAX_DATA_URL_LOGO_BYTES) {
        throw new CodeApiValidationError('Ukuran file logo yang diunggah maksimal 300 KB.');
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length > MAX_DATA_URL_LOGO_BYTES) {
        throw new CodeApiValidationError('Ukuran file logo yang diunggah maksimal 300 KB.');
      }
      const mime = detectRasterImageMime(bytes);
      if (!mime) {
        throw new CodeApiValidationError(
          'File logo harus berupa gambar PNG, JPG, atau WebP yang valid.'
        );
      }
      fields.logoDataUrl = `data:${mime};base64,${uint8ToBase64(bytes)}`;
    }
  }

  return parseQrJsonBody(fields, maxSizePx, forcedFormat);
}

export function parseBarcodeQueryParams(
  params: URLSearchParams,
  maxHeightPx: number
): BarcodeRenderOptions {
  const rawData = params.get('data') ?? params.get('value') ?? '';
  const data = rawData.trim();
  if (!data) {
    throw new CodeApiValidationError(
      'Parameter "data" wajib diisi. Contoh: /api/barcode?data=GK-2026-001&type=CODE128'
    );
  }
  if (data.length > 128) {
    throw new CodeApiValidationError('Panjang data barcode 1D maksimal 128 karakter.');
  }

  const rawType = (params.get('type') || 'CODE128').trim().toUpperCase();
  const type = VALID_BARCODE_TYPES[rawType];
  if (!type) {
    throw new CodeApiValidationError(
      'Parameter "type" tidak didukung. Pilihan: CODE128, EAN13, EAN8, UPC, CODE39, ITF14, MSI, pharmacode, codabar.'
    );
  }

  const rawFormat = (params.get('format') || 'png').trim().toLowerCase();
  if (rawFormat !== 'png' && rawFormat !== 'svg') {
    throw new CodeApiValidationError('Parameter "format" harus bernilai "png" atau "svg".');
  }

  const barWidth = clampInt(params.get('width'), 2, 1, 5);
  const height = clampInt(params.get('height'), 96, 32, maxHeightPx);
  const margin = clampInt(params.get('margin'), 12, 0, 48);
  const fg = sanitizeHexColor(params.get('fg') ?? params.get('color'), '#000000');
  const bg = sanitizeHexColor(params.get('bg') ?? params.get('bgcolor'), '#FFFFFF');
  const transparent = parseBoolParam(params.get('transparent'), false);
  const displayText = parseBoolParam(params.get('text'), true);

  return {
    data,
    type,
    format: rawFormat,
    barWidth,
    height,
    margin,
    fg,
    bg,
    transparent,
    displayText,
  };
}

// ---------------------------------------------------------------------------
// PURE TYPESCRIPT INDEXED-PALETTE PNG ENCODER (Node.js & Cloudflare Workers)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function writeUint32BE(buf: Uint8Array, offset: number, value: number): void {
  buf[offset] = (value >>> 24) & 0xff;
  buf[offset + 1] = (value >>> 16) & 0xff;
  buf[offset + 2] = (value >>> 8) & 0xff;
  buf[offset + 3] = value & 0xff;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeUint32BE(chunk, 0, data.length);
  chunk[4] = type.charCodeAt(0);
  chunk[5] = type.charCodeAt(1);
  chunk[6] = type.charCodeAt(2);
  chunk[7] = type.charCodeAt(3);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeUint32BE(chunk, 8 + data.length, crc);
  return chunk;
}

function zlibStoreUncompressed(raw: Uint8Array): Uint8Array {
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const out = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  let pos = 0;
  out[pos++] = 0x78; // CMF
  out[pos++] = 0x01; // FLG (no compression)

  let offset = 0;
  for (let i = 0; i < blockCount; i++) {
    const remaining = raw.length - offset;
    const len = Math.min(maxBlock, remaining);
    const isFinal = offset + len >= raw.length ? 1 : 0;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = (~len) & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    out.set(raw.subarray(offset, offset + len), pos);
    pos += len;
    offset += len;
  }

  writeUint32BE(out, pos, adler32(raw));
  return out;
}

async function zlibDeflate(raw: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'function') {
    try {
      const cs = new CompressionStream('deflate');
      const writer = cs.writable.getWriter();
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      void writer.write(copy).then(() => writer.close());
      const reader = cs.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.byteLength;
        }
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      if (merged.length > 0) {
        return merged;
      }
    } catch {
      // Fall back to uncompressed zlib stream
    }
  }
  return zlibStoreUncompressed(raw);
}

/**
 * Encodes a 1-bit monochrome bitmap (0 = background, 1 = foreground) into a
 * universally compatible 8-bit Truecolor PNG (24-bit RGB when opaque,
 * 32-bit RGBA when transparent) for Google Sheets, Excel, and web clients.
 */
async function encodeMonochromePng(
  width: number,
  height: number,
  pixels: Uint8Array,
  fgHex: string,
  bgHex: string,
  transparent: boolean
): Promise<Uint8Array> {
  const [bgR, bgG, bgB] = hexToRgb(bgHex);
  const [fgR, fgG, fgB] = hexToRgb(fgHex);
  const channels = transparent ? 4 : 3;
  const rowBytes = width * channels;
  const rawScanlines = new Uint8Array(height * (1 + rowBytes));

  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + rowBytes);
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    const pixelRowOffset = y * width;
    let outIdx = rowStart + 1;

    if (transparent) {
      for (let x = 0; x < width; x++) {
        if (pixels[pixelRowOffset + x]) {
          rawScanlines[outIdx++] = fgR;
          rawScanlines[outIdx++] = fgG;
          rawScanlines[outIdx++] = fgB;
          rawScanlines[outIdx++] = 255;
        } else {
          rawScanlines[outIdx++] = bgR;
          rawScanlines[outIdx++] = bgG;
          rawScanlines[outIdx++] = bgB;
          rawScanlines[outIdx++] = 0;
        }
      }
    } else {
      for (let x = 0; x < width; x++) {
        if (pixels[pixelRowOffset + x]) {
          rawScanlines[outIdx++] = fgR;
          rawScanlines[outIdx++] = fgG;
          rawScanlines[outIdx++] = fgB;
        } else {
          rawScanlines[outIdx++] = bgR;
          rawScanlines[outIdx++] = bgG;
          rawScanlines[outIdx++] = bgB;
        }
      }
    }
  }

  const ihdr = new Uint8Array(13);
  writeUint32BE(ihdr, 0, width);
  writeUint32BE(ihdr, 4, height);
  ihdr[8] = 8; // Bit depth = 8
  ihdr[9] = transparent ? 6 : 2; // Color type = 6 (RGBA) or 2 (RGB)
  ihdr[10] = 0; // Compression
  ihdr[11] = 0; // Filter
  ihdr[12] = 0; // Interlace

  const compressedIdat = await zlibDeflate(rawScanlines);

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks: Uint8Array[] = [
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressedIdat),
    makePngChunk('IEND', new Uint8Array(0)),
  ];

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const png = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of chunks) {
    png.set(chunk, pos);
    pos += chunk.length;
  }
  return png;
}

async function encodeRgbaPng(
  width: number,
  height: number,
  rgba: Uint8Array,
  transparent: boolean
): Promise<Uint8Array> {
  const channels = transparent ? 4 : 3;
  const rowBytes = width * channels;
  const rawScanlines = new Uint8Array(height * (1 + rowBytes));

  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + rowBytes);
    rawScanlines[rowStart] = 0;
    let outIdx = rowStart + 1;
    const srcRow = y * width * 4;
    if (transparent) {
      rawScanlines.set(rgba.subarray(srcRow, srcRow + width * 4), outIdx);
    } else {
      for (let x = 0; x < width; x++) {
        const s = srcRow + x * 4;
        rawScanlines[outIdx++] = rgba[s];
        rawScanlines[outIdx++] = rgba[s + 1];
        rawScanlines[outIdx++] = rgba[s + 2];
      }
    }
  }

  const ihdr = new Uint8Array(13);
  writeUint32BE(ihdr, 0, width);
  writeUint32BE(ihdr, 4, height);
  ihdr[8] = 8;
  ihdr[9] = transparent ? 6 : 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressedIdat = await zlibDeflate(rawScanlines);
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks: Uint8Array[] = [
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressedIdat),
    makePngChunk('IEND', new Uint8Array(0)),
  ];

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const png = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of chunks) {
    png.set(chunk, pos);
    pos += chunk.length;
  }
  return png;
}

// ---------------------------------------------------------------------------
// COMPACT 5x7 BITMAP FONT FOR 1D BARCODE HUMAN-READABLE PNG LABELS
// ---------------------------------------------------------------------------

const BITMAP_FONT_5X7: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  '$': ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawBitmapText(
  pixels: Uint8Array,
  imgWidth: number,
  imgHeight: number,
  text: string,
  topY: number,
  scale: number
): void {
  const normalized = text.toUpperCase();
  const charAdvance = 6 * scale;
  const totalTextWidth = Math.max(0, normalized.length * charAdvance - scale);
  const startX = Math.max(2, Math.floor((imgWidth - totalTextWidth) / 2));

  for (let i = 0; i < normalized.length; i++) {
    const glyph = BITMAP_FONT_5X7[normalized[i]] ?? BITMAP_FONT_5X7[' '];
    const baseX = startX + i * charAdvance;
    if (baseX + 5 * scale > imgWidth) break;

    for (let gy = 0; gy < 7; gy++) {
      const row = glyph[gy];
      for (let gx = 0; gx < 5; gx++) {
        if (row[gx] !== '1') continue;
        for (let sy = 0; sy < scale; sy++) {
          const py = topY + gy * scale + sy;
          if (py < 0 || py >= imgHeight) continue;
          const rowOffset = py * imgWidth;
          for (let sx = 0; sx < scale; sx++) {
            const px = baseX + gx * scale + sx;
            if (px >= 0 && px < imgWidth) {
              pixels[rowOffset + px] = 1;
            }
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// QR CODE RENDERER (PNG & SVG)
// ---------------------------------------------------------------------------

async function resolveQrLogoOption(
  options: QrRenderOptions,
  deps?: RenderQrDependencies
): Promise<LoadedQrLogo | null> {
  if (!options.logoDataUrl && !options.logoUrl && !options.logoPreset) {
    return null;
  }
  try {
    if (options.logoDataUrl) {
      const parsed = parseLogoDataUrl(options.logoDataUrl);
      return {
        kind: 'raster',
        mime: parsed.mime,
        bytes: parsed.bytes,
        dataUrl: parsed.dataUrl,
        sizePct: options.logoSize,
        shape: options.logoShape,
        bgColor: options.logoBg,
      };
    }
    if (options.logoUrl) {
      const fetched = await fetchSafeExternalLogo(options.logoUrl, deps?.assertHostSafe);
      return {
        kind: 'raster',
        mime: fetched.mime,
        bytes: fetched.bytes,
        dataUrl: fetched.dataUrl,
        sizePct: options.logoSize,
        shape: options.logoShape,
        bgColor: options.logoBg,
      };
    }
    if (options.logoPreset) {
      return {
        kind: 'preset',
        presetId: options.logoPreset,
        sizePct: options.logoSize,
        shape: options.logoShape,
        bgColor: options.logoBg,
      };
    }
    return null;
  } catch (err) {
    if (err instanceof QrLogoError) {
      throw new CodeApiValidationError(err.message, err.status);
    }
    throw err;
  }
}

export async function renderQrCodeApi(
  options: QrRenderOptions,
  deps?: RenderQrDependencies
): Promise<RenderedCodeResult> {
  const loadedLogo = await resolveQrLogoOption(options, deps);

  let qr: ReturnType<typeof QRCode.create>;
  try {
    qr = QRCode.create(options.data, {
      errorCorrectionLevel: options.ecc,
    });
  } catch {
    throw new CodeApiValidationError(
      'Data terlalu panjang untuk level koreksi kesalahan (ECC) yang dipilih. Coba persingkat teks atau turunkan parameter ecc ke L/M.'
    );
  }

  const moduleCount = qr.modules.size;
  const totalModules = moduleCount + options.margin * 2;

  if (options.format === 'svg') {
    const paths: string[] = [];
    for (let r = 0; r < moduleCount; r++) {
      for (let c = 0; c < moduleCount; c++) {
        if (qr.modules.get(r, c)) {
          paths.push(`M${c + options.margin} ${r + options.margin}h1v1h-1z`);
        }
      }
    }
    const bgRect = options.transparent
      ? ''
      : `<rect width="100%" height="100%" fill="${options.bg}"/>`;
    const logoOverlay = loadedLogo ? buildLogoSvgOverlay(totalModules, loadedLogo) : '';
    const svg = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${options.size}" height="${options.size}" viewBox="0 0 ${totalModules} ${totalModules}" shape-rendering="crispEdges">`,
      bgRect,
      `<path d="${paths.join('')}" fill="${options.fg}"/>`,
      logoOverlay,
      `</svg>`,
    ].join('');

    return {
      contentType: 'image/svg+xml; charset=utf-8',
      body: svg,
      extension: 'svg',
    };
  }

  // PNG output: render exact square canvas of size x size pixels
  const size = options.size;
  const pixels = new Uint8Array(size * size);
  const scale = size / totalModules;

  for (let r = 0; r < moduleCount; r++) {
    const y0 = Math.floor((r + options.margin) * scale);
    const y1 = Math.min(size, Math.floor((r + options.margin + 1) * scale));
    for (let c = 0; c < moduleCount; c++) {
      if (!qr.modules.get(r, c)) continue;
      const x0 = Math.floor((c + options.margin) * scale);
      const x1 = Math.min(size, Math.floor((c + options.margin + 1) * scale));
      for (let y = y0; y < y1; y++) {
        const rowOffset = y * size;
        for (let x = x0; x < x1; x++) {
          pixels[rowOffset + x] = 1;
        }
      }
    }
  }

  if (loadedLogo) {
    let logoRgba;
    try {
      logoRgba =
        loadedLogo.kind === 'preset'
          ? drawPresetLogoIconRgba(
              loadedLogo.presetId,
              Math.max(96, Math.min(256, Math.round((size * loadedLogo.sizePct) / 100)))
            )
          : await decodeRasterLogoToRgba(loadedLogo.mime, loadedLogo.bytes);
    } catch (err) {
      if (err instanceof QrLogoError) {
        throw new CodeApiValidationError(err.message, err.status);
      }
      throw err;
    }

    const [bgR, bgG, bgB] = hexToRgb(options.bg);
    const [fgR, fgG, fgB] = hexToRgb(options.fg);
    const qrRgba = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      const o = i * 4;
      if (pixels[i]) {
        qrRgba[o] = fgR;
        qrRgba[o + 1] = fgG;
        qrRgba[o + 2] = fgB;
        qrRgba[o + 3] = 255;
      } else {
        qrRgba[o] = bgR;
        qrRgba[o + 1] = bgG;
        qrRgba[o + 2] = bgB;
        qrRgba[o + 3] = options.transparent ? 0 : 255;
      }
    }

    compositeLogoOntoRgba(qrRgba, size, loadedLogo, logoRgba);
    const pngBytes = await encodeRgbaPng(size, size, qrRgba, options.transparent);
    return {
      contentType: 'image/png',
      body: pngBytes,
      extension: 'png',
    };
  }

  const pngBytes = await encodeMonochromePng(
    size,
    size,
    pixels,
    options.fg,
    options.bg,
    options.transparent
  );

  return {
    contentType: 'image/png',
    body: pngBytes,
    extension: 'png',
  };
}

// ---------------------------------------------------------------------------
// 1D BARCODE RENDERER (PNG & SVG)
// ---------------------------------------------------------------------------

interface JsBarcodeEncoding {
  data: string;
  text?: string;
}

export async function renderBarcodeApi(
  options: BarcodeRenderOptions
): Promise<RenderedCodeResult> {
  const target: { encodings?: JsBarcodeEncoding[] } = {};
  let isValid = true;

  try {
    JsBarcode(target as unknown as string, options.data, {
      format: options.type,
      displayValue: options.displayText,
      valid: (valid) => {
        isValid = valid;
      },
    });
  } catch {
    isValid = false;
  }

  const encodings = target.encodings ?? [];
  if (!isValid || encodings.length === 0) {
    throw new CodeApiValidationError(
      `Data "${options.data}" tidak valid untuk format barcode ${options.type}. Periksa panjang digit atau karakter yang diizinkan.`
    );
  }

  // Combine binary segments cleanly (EAN/UPC can emit multiple encoding groups)
  let binary = '';
  let humanText = '';
  for (const enc of encodings) {
    if (enc.data) binary += enc.data;
    if (enc.text) humanText += enc.text;
  }
  const labelText = (humanText || options.data).trim();

  if (!binary) {
    throw new CodeApiValidationError('Gagal menghasilkan pola batang barcode 1D.');
  }

  const barsWidth = binary.length * options.barWidth;
  const imgWidth = Math.min(2400, barsWidth + options.margin * 2);
  const textScale = options.barWidth >= 3 ? 2 : 1;
  const textAreaHeight = options.displayText && labelText ? 7 * textScale + 12 : 0;
  const imgHeight = Math.min(1200, options.height + options.margin * 2 + textAreaHeight);

  if (options.format === 'svg') {
    const rects: string[] = [];
    let i = 0;
    while (i < binary.length) {
      if (binary[i] === '1') {
        const start = i;
        while (i < binary.length && binary[i] === '1') i++;
        const runLen = i - start;
        const x = options.margin + start * options.barWidth;
        const w = runLen * options.barWidth;
        rects.push(`<rect x="${x}" y="${options.margin}" width="${w}" height="${options.height}"/>`);
      } else {
        i++;
      }
    }

    const bgRect = options.transparent
      ? ''
      : `<rect width="100%" height="100%" fill="${options.bg}"/>`;
    const fontSize = Math.max(12, Math.min(20, options.barWidth * 7));
    const textEl =
      options.displayText && labelText
        ? `<text x="${Math.round(imgWidth / 2)}" y="${
            options.margin + options.height + fontSize + 4
          }" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="${fontSize}" font-weight="600" fill="${
            options.fg
          }">${escapeXml(labelText)}</text>`
        : '';

    const svgHeight =
      options.margin * 2 + options.height + (options.displayText && labelText ? fontSize + 10 : 0);

    const svg = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${imgWidth}" height="${svgHeight}" viewBox="0 0 ${imgWidth} ${svgHeight}" shape-rendering="crispEdges">`,
      bgRect,
      `<g fill="${options.fg}">${rects.join('')}</g>`,
      textEl,
      `</svg>`,
    ].join('');

    return {
      contentType: 'image/svg+xml; charset=utf-8',
      body: svg,
      extension: 'svg',
    };
  }

  // PNG output for 1D Barcode
  const pixels = new Uint8Array(imgWidth * imgHeight);
  const barTop = options.margin;
  const barBottom = Math.min(imgHeight, options.margin + options.height);

  for (let b = 0; b < binary.length; b++) {
    if (binary[b] !== '1') continue;
    const x0 = options.margin + b * options.barWidth;
    const x1 = Math.min(imgWidth, x0 + options.barWidth);
    for (let y = barTop; y < barBottom; y++) {
      const rowOffset = y * imgWidth;
      for (let x = x0; x < x1; x++) {
        pixels[rowOffset + x] = 1;
      }
    }
  }

  if (options.displayText && labelText) {
    const maxChars = Math.max(1, Math.floor((imgWidth - 8) / (6 * textScale)));
    const effectiveScale = labelText.length > maxChars ? 1 : textScale;
    drawBitmapText(
      pixels,
      imgWidth,
      imgHeight,
      labelText,
      barBottom + 6,
      effectiveScale
    );
  }

  const pngBytes = await encodeMonochromePng(
    imgWidth,
    imgHeight,
    pixels,
    options.fg,
    options.bg,
    options.transparent
  );

  return {
    contentType: 'image/png',
    body: pngBytes,
    extension: 'png',
  };
}

// ---------------------------------------------------------------------------
// IN-MEMORY SLIDING WINDOW RATE LIMITER FOR PUBLIC & KEYED CODE API
// ---------------------------------------------------------------------------

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateLimitBucket>();

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetEpochSec: number;
}

export function checkCodeApiRateLimit(
  bucketKey: string,
  limitPerMinute: number
): RateLimitDecision {
  const now = Date.now();
  const windowMs = 60_000;

  if (rateBuckets.size > 4000) {
    for (const [key, bucket] of rateBuckets.entries()) {
      if (bucket.resetAt <= now) {
        rateBuckets.delete(key);
      }
    }
  }

  const existing = rateBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    rateBuckets.set(bucketKey, { count: 1, resetAt });
    return {
      allowed: true,
      limit: limitPerMinute,
      remaining: Math.max(0, limitPerMinute - 1),
      resetEpochSec: Math.ceil(resetAt / 1000),
    };
  }

  existing.count += 1;
  const remaining = Math.max(0, limitPerMinute - existing.count);
  return {
    allowed: existing.count <= limitPerMinute,
    limit: limitPerMinute,
    remaining,
    resetEpochSec: Math.ceil(existing.resetAt / 1000),
  };
}
