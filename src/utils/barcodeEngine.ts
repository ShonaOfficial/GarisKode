import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import { BUILTIN_QR_LOGOS } from '../data/qrLogos';
import type {
  BarcodeConfig,
  ContrastAnalysis,
  GradientType,
  PngScale,
  QrEyeStyle,
} from '../types/barcode';

const SVG_NS = 'http://www.w3.org/2000/svg';

let svgUidCounter = 0;
function nextSvgUid(prefix: string): string {
  svgUidCounter += 1;
  return `${prefix}-${svgUidCounter}`;
}

export interface RenderResult {
  valid: boolean;
  error: string | null;
  width: number;
  height: number;
  matrixSize?: number;
  qrVersionUsed?: number;
  qrMaskPatternUsed?: number;
  encodedValue?: string;
}

export interface SvgStringResult extends RenderResult {
  svgString: string | null;
}

export function isValidHex(value: string): boolean {
  return /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/.test(value.trim());
}

export function expandHex(hex: string): string {
  const clean = hex.trim();
  if (/^#[0-9A-Fa-f]{3}$/.test(clean)) {
    return (
      '#' +
      clean[1] +
      clean[1] +
      clean[2] +
      clean[2] +
      clean[3] +
      clean[3]
    ).toUpperCase();
  }
  return clean.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] {
  const full = isValidHex(hex) ? expandHex(hex) : '#000000';
  const num = parseInt(full.slice(1), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrastTextForBg(bgHex: string): string {
  const lum = relativeLuminance(bgHex);
  return lum > 0.42 ? '#0F172A' : '#FFFFFF';
}

export function getEncodedValue(config: BarcodeConfig): string {
  if (config.format === 'QRCODE' && config.qrMode === 'dynamic') {
    const slug = (config.dynamicSlug || '').trim().replace(/[^a-zA-Z0-9-_]/g, '');
    if (!slug) return '';
    const base = (config.dynamicBaseUrl || '').trim();
    if (!base) {
      const origin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : 'https://gariskode.my.id';
      return `${origin}/?d=${slug}`;
    }
    return `${base}${slug}`;
  }
  return config.value;
}

export function analyzeScanContrast(
  barHex: string,
  bgHex: string,
  transparentBg: boolean,
  useGradient = false,
  gradientColor2?: string
): ContrastAnalysis {
  const effectiveBg = transparentBg ? '#FFFFFF' : bgHex;
  const bgL = relativeLuminance(effectiveBg);
  let barL = relativeLuminance(barHex);

  // When gradient is active, evaluate using whichever stop gives lower contrast against bg
  if (useGradient && gradientColor2 && isValidHex(gradientColor2)) {
    const barL2 = relativeLuminance(gradientColor2);
    const ratio1 = (Math.max(barL, bgL) + 0.05) / (Math.min(barL, bgL) + 0.05);
    const ratio2 = (Math.max(barL2, bgL) + 0.05) / (Math.min(barL2, bgL) + 0.05);
    if (ratio2 < ratio1) {
      barL = barL2;
    }
  }

  const lighter = Math.max(barL, bgL);
  const darker = Math.min(barL, bgL);
  const ratio = Number(((lighter + 0.05) / (darker + 0.05)).toFixed(1));
  const isInverted = barL > bgL + 0.05;

  if (transparentBg) {
    if (barL < 0.25) {
      return {
        ratio,
        barLuminance: barL,
        bgLuminance: bgL,
        isInverted: false,
        level: 'optimal',
        label: 'Siap Cetak (Transparan)',
        hint: 'Pastikan ditempatkan pada media cetak atau latar berwarna terang agar pemindai mudah membaca.',
      };
    }
    return {
      ratio,
      barLuminance: barL,
      bgLuminance: bgL,
      isInverted: true,
      level: 'caution',
      label: 'Warna Kode Terang',
      hint: 'Kode berwarna terang pada latar transparan hanya cocok di atas kemasan gelap dengan kontras tinggi.',
    };
  }

  if (ratio < 4.5) {
    return {
      ratio,
      barLuminance: barL,
      bgLuminance: bgL,
      isInverted,
      level: 'poor',
      label: 'Kontras Rendah',
      hint: 'Rasio di bawah 4.5:1 berisiko gagal dipindai. Gunakan warna kode lebih gelap dan latar lebih terang.',
    };
  }

  if (isInverted) {
    return {
      ratio,
      barLuminance: barL,
      bgLuminance: bgL,
      isInverted: true,
      level: 'caution',
      label: 'Polaritas Terbalik',
      hint: 'Kontras cukup, namun pemindai standar lebih optimal membaca kode gelap di atas latar terang.',
    };
  }

  if (ratio < 7) {
    return {
      ratio,
      barLuminance: barL,
      bgLuminance: bgL,
      isInverted: false,
      level: 'caution',
      label: 'Kontras Cukup',
      hint: 'Dapat dipindai kamera modern. Tingkatkan kontras di atas 7:1 untuk keandalan cetak terbaik.',
    };
  }

  return {
    ratio,
    barLuminance: barL,
    bgLuminance: bgL,
    isInverted: false,
    level: 'optimal',
    label: 'Kontras Optimal',
    hint: 'Memenuhi standar kontras pemindaian optik untuk pemindai laser maupun kamera ponsel.',
  };
}

function getFriendlyValidationError(
  config: BarcodeConfig,
  encodedValue: string
): string {
  if (!encodedValue.trim()) {
    if (config.format === 'QRCODE' && config.qrMode === 'dynamic') {
      return 'Masukkan slug tautan dinamis (mis. menu-kopi) terlebih dahulu.';
    }
    return config.format === 'QRCODE'
      ? 'Masukkan teks, tautan URL, atau data QR terlebih dahulu.'
      : 'Masukkan kode atau teks terlebih dahulu untuk membuat barcode.';
  }

  switch (config.format) {
    case 'QRCODE': {
      if (config.qrVersion !== 'auto') {
        const dim = config.qrVersion * 4 + 17;
        return `Data terlalu panjang untuk matriks ${dim}×${dim} (V${config.qrVersion}) pada ECC ${config.qrErrorCorrection}. Pilih matriks lebih besar, ubah ke Otomatis, atau turunkan ECC.`;
      }
      return 'Data terlalu panjang untuk kapasitas QR Code pada tingkat koreksi kesalahan ini.';
    }
    case 'EAN13':
      return 'EAN-13 membutuhkan 12 digit angka (cek otomatis) atau 13 digit angka dengan digit cek yang valid.';
    case 'EAN8':
      return 'EAN-8 membutuhkan 7 digit angka (cek otomatis) atau 8 digit angka dengan digit cek yang valid.';
    case 'UPC':
      return 'UPC-A membutuhkan 11 digit angka (cek otomatis) atau 12 digit angka dengan digit cek yang valid.';
    case 'ITF14':
      return 'ITF-14 membutuhkan tepat 13 atau 14 digit angka (0–9).';
    case 'CODE39':
      return 'Code 39 hanya mendukung huruf kapital A–Z, angka 0–9, spasi, dan simbol - . $ / + %.';
    case 'MSI':
      return 'MSI hanya menerima karakter angka (0–9).';
    case 'pharmacode':
      return 'Pharmacode hanya menerima bilangan bulat antara 3 hingga 131070.';
    case 'codabar':
      return 'Codabar hanya mendukung angka 0–9, simbol - $ : / . +, serta huruf A–D pada awal/akhir.';
    default:
      return 'Nilai tidak valid untuk format simbologi yang dipilih.';
  }
}

function isInFinderEye(row: number, col: number, count: number): boolean {
  const topLeft = row < 7 && col < 7;
  const topRight = row < 7 && col >= count - 7;
  const bottomLeft = row >= count - 7 && col < 7;
  return topLeft || topRight || bottomLeft;
}

function appendGradientDef(
  defs: SVGDefsElement,
  gradId: string,
  color1: string,
  color2: string,
  type: GradientType,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): void {
  if (type === 'radial') {
    const grad = document.createElementNS(SVG_NS, 'radialGradient');
    grad.setAttribute('id', gradId);
    grad.setAttribute('gradientUnits', 'userSpaceOnUse');
    grad.setAttribute('cx', (boxX + boxW / 2).toFixed(2));
    grad.setAttribute('cy', (boxY + boxH / 2).toFixed(2));
    grad.setAttribute('r', (Math.max(boxW, boxH) * 0.65).toFixed(2));

    const s1 = document.createElementNS(SVG_NS, 'stop');
    s1.setAttribute('offset', '0%');
    s1.setAttribute('stop-color', color1);
    const s2 = document.createElementNS(SVG_NS, 'stop');
    s2.setAttribute('offset', '100%');
    s2.setAttribute('stop-color', color2);

    grad.appendChild(s1);
    grad.appendChild(s2);
    defs.appendChild(grad);
    return;
  }

  const grad = document.createElementNS(SVG_NS, 'linearGradient');
  grad.setAttribute('id', gradId);
  grad.setAttribute('gradientUnits', 'userSpaceOnUse');

  if (type === 'linear-h') {
    grad.setAttribute('x1', boxX.toFixed(2));
    grad.setAttribute('y1', boxY.toFixed(2));
    grad.setAttribute('x2', (boxX + boxW).toFixed(2));
    grad.setAttribute('y2', boxY.toFixed(2));
  } else if (type === 'linear-v') {
    grad.setAttribute('x1', boxX.toFixed(2));
    grad.setAttribute('y1', boxY.toFixed(2));
    grad.setAttribute('x2', boxX.toFixed(2));
    grad.setAttribute('y2', (boxY + boxH).toFixed(2));
  } else {
    // linear-diag
    grad.setAttribute('x1', boxX.toFixed(2));
    grad.setAttribute('y1', boxY.toFixed(2));
    grad.setAttribute('x2', (boxX + boxW).toFixed(2));
    grad.setAttribute('y2', (boxY + boxH).toFixed(2));
  }

  const s1 = document.createElementNS(SVG_NS, 'stop');
  s1.setAttribute('offset', '0%');
  s1.setAttribute('stop-color', color1);
  const s2 = document.createElementNS(SVG_NS, 'stop');
  s2.setAttribute('offset', '100%');
  s2.setAttribute('stop-color', color2);

  grad.appendChild(s1);
  grad.appendChild(s2);
  defs.appendChild(grad);
}

/**
 * Generates an SVG path for a rounded rectangle with independent corner radii
 * [tl, tr, br, bl] for asymmetric "leaf" QR finder eyes.
 */
function buildCustomCornersPath(
  x: number,
  y: number,
  w: number,
  h: number,
  radii: [number, number, number, number]
): string {
  const [tl, tr, br, bl] = radii.map((r) => Math.min(r, w / 2, h / 2));
  return [
    `M ${(x + tl).toFixed(3)} ${y.toFixed(3)}`,
    `H ${(x + w - tr).toFixed(3)}`,
    tr > 0
      ? `A ${tr.toFixed(3)} ${tr.toFixed(3)} 0 0 1 ${(x + w).toFixed(3)} ${(y + tr).toFixed(3)}`
      : '',
    `V ${(y + h - br).toFixed(3)}`,
    br > 0
      ? `A ${br.toFixed(3)} ${br.toFixed(3)} 0 0 1 ${(x + w - br).toFixed(3)} ${(y + h).toFixed(3)}`
      : '',
    `H ${(x + bl).toFixed(3)}`,
    bl > 0
      ? `A ${bl.toFixed(3)} ${bl.toFixed(3)} 0 0 1 ${x.toFixed(3)} ${(y + h - bl).toFixed(3)}`
      : '',
    `V ${(y + tl).toFixed(3)}`,
    tl > 0
      ? `A ${tl.toFixed(3)} ${tl.toFixed(3)} 0 0 1 ${(x + tl).toFixed(3)} ${y.toFixed(3)}`
      : '',
    'Z',
  ]
    .filter(Boolean)
    .join(' ');
}

function drawQrFinderEyes(
  eyeGroup: SVGGElement,
  count: number,
  qrOffsetX: number,
  qrOffsetY: number,
  cellSize: number,
  eyeFill: string,
  eyeStyle: QrEyeStyle
): void {
  const eyes: { r: number; c: number; corner: 'tl' | 'tr' | 'bl' }[] = [
    { r: 0, c: 0, corner: 'tl' },
    { r: 0, c: count - 7, corner: 'tr' },
    { r: count - 7, c: 0, corner: 'bl' },
  ];

  for (const { r, c, corner } of eyes) {
    const x = qrOffsetX + c * cellSize;
    const y = qrOffsetY + r * cellSize;
    const outerSize = 7 * cellSize;
    const strokeW = cellSize;

    if (eyeStyle === 'circle') {
      const cx = x + outerSize / 2;
      const cy = y + outerSize / 2;
      const ring = document.createElementNS(SVG_NS, 'circle');
      ring.setAttribute('cx', cx.toFixed(3));
      ring.setAttribute('cy', cy.toFixed(3));
      ring.setAttribute('r', ((outerSize - strokeW) / 2).toFixed(3));
      ring.setAttribute('fill', 'none');
      ring.setAttribute('stroke', eyeFill);
      ring.setAttribute('stroke-width', strokeW.toFixed(3));
      eyeGroup.appendChild(ring);

      const core = document.createElementNS(SVG_NS, 'circle');
      core.setAttribute('cx', cx.toFixed(3));
      core.setAttribute('cy', cy.toFixed(3));
      core.setAttribute('r', (1.5 * cellSize).toFixed(3));
      core.setAttribute('fill', eyeFill);
      eyeGroup.appendChild(core);
      continue;
    }

    if (eyeStyle === 'leaf') {
      const rBig = cellSize * 2.15;
      const rCore = cellSize * 1.1;
      // Keep the inward-pointing corner sharp for a botanical leaf look
      const outerRadii: [number, number, number, number] =
        corner === 'tl'
          ? [rBig, rBig, 0, rBig]
          : corner === 'tr'
            ? [rBig, rBig, rBig, 0]
            : [rBig, 0, rBig, rBig];
      const coreRadii: [number, number, number, number] =
        corner === 'tl'
          ? [rCore, rCore, 0, rCore]
          : corner === 'tr'
            ? [rCore, rCore, rCore, 0]
            : [rCore, 0, rCore, rCore];

      const ring = document.createElementNS(SVG_NS, 'path');
      ring.setAttribute(
        'd',
        buildCustomCornersPath(
          x + strokeW / 2,
          y + strokeW / 2,
          outerSize - strokeW,
          outerSize - strokeW,
          outerRadii
        )
      );
      ring.setAttribute('fill', 'none');
      ring.setAttribute('stroke', eyeFill);
      ring.setAttribute('stroke-width', strokeW.toFixed(3));
      eyeGroup.appendChild(ring);

      const core = document.createElementNS(SVG_NS, 'path');
      core.setAttribute(
        'd',
        buildCustomCornersPath(
          x + 2 * cellSize,
          y + 2 * cellSize,
          3 * cellSize,
          3 * cellSize,
          coreRadii
        )
      );
      core.setAttribute('fill', eyeFill);
      eyeGroup.appendChild(core);
      continue;
    }

    // square, rounded, or frame-dot
    const outerRadius =
      eyeStyle === 'rounded' || eyeStyle === 'frame-dot' ? cellSize * 1.35 : 0;

    const ring = document.createElementNS(SVG_NS, 'rect');
    ring.setAttribute('x', (x + strokeW / 2).toFixed(3));
    ring.setAttribute('y', (y + strokeW / 2).toFixed(3));
    ring.setAttribute('width', (outerSize - strokeW).toFixed(3));
    ring.setAttribute('height', (outerSize - strokeW).toFixed(3));
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', eyeFill);
    ring.setAttribute('stroke-width', strokeW.toFixed(3));
    if (outerRadius > 0) {
      ring.setAttribute('rx', outerRadius.toFixed(3));
      ring.setAttribute('ry', outerRadius.toFixed(3));
    }
    eyeGroup.appendChild(ring);

    if (eyeStyle === 'frame-dot') {
      const core = document.createElementNS(SVG_NS, 'circle');
      core.setAttribute('cx', (x + outerSize / 2).toFixed(3));
      core.setAttribute('cy', (y + outerSize / 2).toFixed(3));
      core.setAttribute('r', (1.5 * cellSize).toFixed(3));
      core.setAttribute('fill', eyeFill);
      eyeGroup.appendChild(core);
    } else {
      const innerRadius = eyeStyle === 'rounded' ? cellSize * 0.65 : 0;
      const core = document.createElementNS(SVG_NS, 'rect');
      core.setAttribute('x', (x + 2 * cellSize).toFixed(3));
      core.setAttribute('y', (y + 2 * cellSize).toFixed(3));
      core.setAttribute('width', (3 * cellSize).toFixed(3));
      core.setAttribute('height', (3 * cellSize).toFixed(3));
      core.setAttribute('fill', eyeFill);
      if (innerRadius > 0) {
        core.setAttribute('rx', innerRadius.toFixed(3));
        core.setAttribute('ry', innerRadius.toFixed(3));
      }
      eyeGroup.appendChild(core);
    }
  }
}

function appendBuiltinLogoVector(
  parent: SVGGElement,
  presetId: string,
  x: number,
  y: number,
  size: number,
  isCircle: boolean
): void {
  const meta = BUILTIN_QR_LOGOS.find((item) => item.id === presetId);
  if (!meta) return;

  // Colored badge background
  if (isCircle) {
    const circle = document.createElementNS(SVG_NS, 'circle');
    circle.setAttribute('cx', (x + size / 2).toFixed(2));
    circle.setAttribute('cy', (y + size / 2).toFixed(2));
    circle.setAttribute('r', (size / 2).toFixed(2));
    circle.setAttribute('fill', meta.bgColor);
    parent.appendChild(circle);
  } else {
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', x.toFixed(2));
    rect.setAttribute('y', y.toFixed(2));
    rect.setAttribute('width', size.toFixed(2));
    rect.setAttribute('height', size.toFixed(2));
    rect.setAttribute('rx', (size * 0.24).toFixed(2));
    rect.setAttribute('fill', meta.bgColor);
    parent.appendChild(rect);
  }

  // Parse inline vector icon paths cleanly via DOMParser
  const parser = new DOMParser();
  const parsed = parser.parseFromString(
    `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24">${meta.svgPaths}</svg>`,
    'image/svg+xml'
  );
  const iconGroup = document.createElementNS(SVG_NS, 'g');
  const iconPad = size * 0.2;
  const iconScale = (size - iconPad * 2) / 24;
  iconGroup.setAttribute(
    'transform',
    `translate(${(x + iconPad).toFixed(2)}, ${(y + iconPad).toFixed(2)}) scale(${iconScale.toFixed(4)})`
  );
  iconGroup.setAttribute('color', meta.fgColor);

  Array.from(parsed.documentElement.childNodes).forEach((child) => {
    const imported = document.importNode(child, true);
    if (imported instanceof Element) {
      if (imported.getAttribute('stroke') === 'currentColor') {
        imported.setAttribute('stroke', meta.fgColor);
      }
      if (imported.getAttribute('fill') === 'currentColor') {
        imported.setAttribute('fill', meta.fgColor);
      }
    }
    iconGroup.appendChild(imported);
  });

  parent.appendChild(iconGroup);
}

/**
 * Wraps the inner rendered SVG (1D barcode or QR code) inside a Scan Me CTA Frame
 * or Retail Product Label sticker when frameMode !== 'none'.
 */
function applyFrameOrLabelWrapper(
  svgEl: SVGSVGElement,
  innerWidth: number,
  innerHeight: number,
  config: BarcodeConfig
): { width: number; height: number } {
  if (config.frameMode === 'none') {
    return { width: innerWidth, height: innerHeight };
  }

  const accentColor = config.syncFrameColor
    ? isValidHex(config.lineColor)
      ? config.lineColor
      : '#111827'
    : isValidHex(config.frameColor)
      ? config.frameColor
      : '#111827';
  const bannerTextColor = getContrastTextForBg(accentColor);
  const cardBg = config.transparentBg
    ? '#FFFFFF'
    : isValidHex(config.background)
      ? config.background
      : '#FFFFFF';
  const cardTextColor = getContrastTextForBg(cardBg);
  const mutedTextColor = cardTextColor === '#FFFFFF' ? '#CBD5E1' : '#64748B';
  const borderColor = cardTextColor === '#FFFFFF' ? 'rgba(255,255,255,0.22)' : '#CBD5E1';

  // Extract existing children into a movable group
  const existingDefs = svgEl.querySelector(':scope > defs');
  const contentGroup = document.createElementNS(SVG_NS, 'g');
  Array.from(svgEl.childNodes).forEach((node) => {
    if (node !== existingDefs) {
      contentGroup.appendChild(node);
    }
  });

  svgEl.replaceChildren();
  if (existingDefs) {
    svgEl.appendChild(existingDefs);
  }

  const ctaLabel = (config.frameText || 'SCAN ME').trim().slice(0, 26) || 'SCAN ME';

  if (config.frameMode === 'product-label') {
    const padX = 20;
    const padTop = 18;
    const padBottom = 16;
    const hasMeta = Boolean(config.productMeta.trim());
    const headerHeight = hasMeta ? 56 : 38;
    const totalW = Math.max(Math.round(innerWidth + padX * 2), 290);
    const totalH = Math.round(padTop + headerHeight + 12 + innerHeight + padBottom);

    svgEl.setAttribute('width', `${totalW}`);
    svgEl.setAttribute('height', `${totalH}`);
    svgEl.setAttribute('viewBox', `0 0 ${totalW} ${totalH}`);

    // Outer label card
    const card = document.createElementNS(SVG_NS, 'rect');
    card.setAttribute('x', '1.5');
    card.setAttribute('y', '1.5');
    card.setAttribute('width', `${totalW - 3}`);
    card.setAttribute('height', `${totalH - 3}`);
    card.setAttribute('rx', '14');
    card.setAttribute('fill', cardBg);
    card.setAttribute('stroke', borderColor);
    card.setAttribute('stroke-width', '2');
    svgEl.appendChild(card);

    // Product Name (left)
    const nameStr = (config.productName || 'Nama Produk').trim().slice(0, 28);
    const nameEl = document.createElementNS(SVG_NS, 'text');
    nameEl.setAttribute('x', `${padX}`);
    nameEl.setAttribute('y', `${padTop + 16}`);
    nameEl.setAttribute('fill', cardTextColor);
    nameEl.setAttribute('font-family', 'Plus Jakarta Sans, DM Sans, sans-serif');
    nameEl.setAttribute('font-size', '15');
    nameEl.setAttribute('font-weight', '700');
    nameEl.textContent = nameStr;
    svgEl.appendChild(nameEl);

    // Product Price (right)
    const priceStr = (config.productPrice || '').trim().slice(0, 18);
    if (priceStr) {
      const priceEl = document.createElementNS(SVG_NS, 'text');
      priceEl.setAttribute('x', `${totalW - padX}`);
      priceEl.setAttribute('y', `${padTop + 16}`);
      priceEl.setAttribute('text-anchor', 'end');
      priceEl.setAttribute('fill', accentColor);
      priceEl.setAttribute('font-family', 'JetBrains Mono, monospace');
      priceEl.setAttribute('font-size', '15');
      priceEl.setAttribute('font-weight', '700');
      priceEl.textContent = priceStr;
      svgEl.appendChild(priceEl);
    }

    // Optional Meta / SKU / Expiry line
    if (hasMeta) {
      const metaEl = document.createElementNS(SVG_NS, 'text');
      metaEl.setAttribute('x', `${padX}`);
      metaEl.setAttribute('y', `${padTop + 36}`);
      metaEl.setAttribute('fill', mutedTextColor);
      metaEl.setAttribute('font-family', 'DM Sans, sans-serif');
      metaEl.setAttribute('font-size', '11.5');
      metaEl.textContent = config.productMeta.trim().slice(0, 44);
      svgEl.appendChild(metaEl);
    }

    // Subtle divider line
    const divY = padTop + headerHeight;
    const divider = document.createElementNS(SVG_NS, 'line');
    divider.setAttribute('x1', `${padX}`);
    divider.setAttribute('y1', `${divY}`);
    divider.setAttribute('x2', `${totalW - padX}`);
    divider.setAttribute('y2', `${divY}`);
    divider.setAttribute('stroke', borderColor);
    divider.setAttribute('stroke-width', '1');
    svgEl.appendChild(divider);

    const codeX = Math.round((totalW - innerWidth) / 2);
    const codeY = divY + 10;
    contentGroup.setAttribute('transform', `translate(${codeX}, ${codeY})`);
    svgEl.appendChild(contentGroup);

    return { width: totalW, height: totalH };
  }

  if (config.frameMode === 'badge-card') {
    const pad = 14;
    const bottomLip = 48;
    const totalW = Math.round(innerWidth + pad * 2);
    const totalH = Math.round(innerHeight + pad + bottomLip);

    svgEl.setAttribute('width', `${totalW}`);
    svgEl.setAttribute('height', `${totalH}`);
    svgEl.setAttribute('viewBox', `0 0 ${totalW} ${totalH}`);

    // Solid colored outer badge
    const outer = document.createElementNS(SVG_NS, 'rect');
    outer.setAttribute('x', '0');
    outer.setAttribute('y', '0');
    outer.setAttribute('width', `${totalW}`);
    outer.setAttribute('height', `${totalH}`);
    outer.setAttribute('rx', '22');
    outer.setAttribute('fill', accentColor);
    svgEl.appendChild(outer);

    // Crisp inner card
    const innerCard = document.createElementNS(SVG_NS, 'rect');
    innerCard.setAttribute('x', `${pad}`);
    innerCard.setAttribute('y', `${pad}`);
    innerCard.setAttribute('width', `${innerWidth}`);
    innerCard.setAttribute('height', `${innerHeight}`);
    innerCard.setAttribute('rx', '12');
    innerCard.setAttribute('fill', cardBg);
    svgEl.appendChild(innerCard);

    contentGroup.setAttribute('transform', `translate(${pad}, ${pad})`);
    svgEl.appendChild(contentGroup);

    // Bold CTA label on bottom lip
    const textEl = document.createElementNS(SVG_NS, 'text');
    textEl.setAttribute('x', `${totalW / 2}`);
    textEl.setAttribute('y', `${pad + innerHeight + 31}`);
    textEl.setAttribute('text-anchor', 'middle');
    textEl.setAttribute('fill', bannerTextColor);
    textEl.setAttribute('font-family', 'Plus Jakarta Sans, DM Sans, sans-serif');
    textEl.setAttribute('font-size', '16');
    textEl.setAttribute('font-weight', '700');
    textEl.setAttribute('letter-spacing', '0.08em');
    textEl.textContent = ctaLabel;
    svgEl.appendChild(textEl);

    return { width: totalW, height: totalH };
  }

  // scan-bottom or scan-top
  const isTop = config.frameMode === 'scan-top';
  const pad = 12;
  const bannerH = 44;
  const totalW = Math.round(innerWidth + pad * 2);
  const totalH = Math.round(innerHeight + pad * 2 + bannerH);
  const clipId = nextSvgUid('gk-frame');

  const defs = existingDefs || document.createElementNS(SVG_NS, 'defs');
  if (!existingDefs) svgEl.appendChild(defs);

  const clip = document.createElementNS(SVG_NS, 'clipPath');
  clip.setAttribute('id', clipId);
  const clipRect = document.createElementNS(SVG_NS, 'rect');
  clipRect.setAttribute('x', '0');
  clipRect.setAttribute('y', '0');
  clipRect.setAttribute('width', `${totalW}`);
  clipRect.setAttribute('height', `${totalH}`);
  clipRect.setAttribute('rx', '18');
  clip.appendChild(clipRect);
  defs.appendChild(clip);

  svgEl.setAttribute('width', `${totalW}`);
  svgEl.setAttribute('height', `${totalH}`);
  svgEl.setAttribute('viewBox', `0 0 ${totalW} ${totalH}`);

  const clippedRoot = document.createElementNS(SVG_NS, 'g');
  clippedRoot.setAttribute('clip-path', `url(#${clipId})`);

  // Card background
  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', `${totalW}`);
  bg.setAttribute('height', `${totalH}`);
  bg.setAttribute('fill', cardBg);
  clippedRoot.appendChild(bg);

  // Colored banner strip
  const bannerY = isTop ? 0 : totalH - bannerH;
  const banner = document.createElementNS(SVG_NS, 'rect');
  banner.setAttribute('x', '0');
  banner.setAttribute('y', `${bannerY}`);
  banner.setAttribute('width', `${totalW}`);
  banner.setAttribute('height', `${bannerH}`);
  banner.setAttribute('fill', accentColor);
  clippedRoot.appendChild(banner);

  // Inner barcode/QR content
  const codeY = isTop ? bannerH + pad : pad;
  contentGroup.setAttribute('transform', `translate(${pad}, ${codeY})`);
  clippedRoot.appendChild(contentGroup);

  // Banner CTA text
  const textEl = document.createElementNS(SVG_NS, 'text');
  textEl.setAttribute('x', `${totalW / 2}`);
  textEl.setAttribute('y', `${bannerY + bannerH / 2 + 5.5}`);
  textEl.setAttribute('text-anchor', 'middle');
  textEl.setAttribute('fill', bannerTextColor);
  textEl.setAttribute('font-family', 'Plus Jakarta Sans, DM Sans, sans-serif');
  textEl.setAttribute('font-size', '15');
  textEl.setAttribute('font-weight', '700');
  textEl.setAttribute('letter-spacing', '0.08em');
  textEl.textContent = ctaLabel;
  clippedRoot.appendChild(textEl);

  svgEl.appendChild(clippedRoot);

  // Crisp outer frame stroke
  const borderRect = document.createElementNS(SVG_NS, 'rect');
  borderRect.setAttribute('x', '1.5');
  borderRect.setAttribute('y', '1.5');
  borderRect.setAttribute('width', `${totalW - 3}`);
  borderRect.setAttribute('height', `${totalH - 3}`);
  borderRect.setAttribute('rx', '16.5');
  borderRect.setAttribute('fill', 'none');
  borderRect.setAttribute('stroke', accentColor);
  borderRect.setAttribute('stroke-width', '3');
  svgEl.appendChild(borderRect);

  return { width: totalW, height: totalH };
}

function renderQrCodeToSvgElement(
  svgEl: SVGSVGElement,
  config: BarcodeConfig
): RenderResult {
  const encodedValue = getEncodedValue(config);
  if (!encodedValue || !encodedValue.trim()) {
    svgEl.replaceChildren();
    return {
      valid: false,
      error: getFriendlyValidationError(config, encodedValue),
      width: 0,
      height: 0,
      encodedValue,
    };
  }

  let qrData: ReturnType<typeof QRCode.create>;
  try {
    const safeVersion =
      config.qrVersion !== 'auto'
        ? Math.min(40, Math.max(1, Math.round(config.qrVersion)))
        : undefined;
    qrData = QRCode.create(encodedValue, {
      errorCorrectionLevel: config.qrErrorCorrection || 'M',
      ...(safeVersion !== undefined ? { version: safeVersion } : {}),
      ...(config.qrMaskPattern !== undefined && config.qrMaskPattern !== 'auto'
        ? { maskPattern: config.qrMaskPattern }
        : {}),
    });
  } catch {
    svgEl.replaceChildren();
    return {
      valid: false,
      error: getFriendlyValidationError(config, encodedValue),
      width: 0,
      height: 0,
      encodedValue,
    };
  }

  const count = qrData.modules.size;
  const qrVersionUsed = Math.max(1, Math.round((count - 17) / 4));
  const qrSize = Math.max(120, config.qrSize || 240);
  const margin = Math.max(0, config.margin);
  const lineColor = isValidHex(config.lineColor) ? config.lineColor : '#111827';
  const gradColor2 = isValidHex(config.gradientColor2) ? config.gradientColor2 : '#7C3AED';
  const resolvedTextColor = config.syncTextColor
    ? lineColor
    : isValidHex(config.textColor)
      ? config.textColor
      : lineColor;

  const captionSource = config.text.trim()
    ? config.text.trim()
    : config.qrMode === 'dynamic'
      ? `/${config.dynamicSlug}`
      : encodedValue.trim();
  const captionText =
    captionSource.length > 34 ? `${captionSource.slice(0, 31)}...` : captionSource;
  const showText = config.displayValue && captionText.length > 0;
  const textBlockHeight = showText ? config.fontSize + config.textMargin + 4 : 0;

  const baseWidth = Math.round(qrSize + margin * 2);
  const baseHeight = Math.round(qrSize + margin * 2 + textBlockHeight);

  const qrOffsetX = margin;
  const qrOffsetY =
    showText && config.textPosition === 'top' ? margin + textBlockHeight : margin;
  const cellSize = qrSize / count;

  svgEl.replaceChildren();
  svgEl.setAttribute('xmlns', SVG_NS);
  svgEl.setAttribute('width', `${baseWidth}`);
  svgEl.setAttribute('height', `${baseHeight}`);
  svgEl.setAttribute('viewBox', `0 0 ${baseWidth} ${baseHeight}`);

  const defs = document.createElementNS(SVG_NS, 'defs');
  let moduleFill = lineColor;

  if (config.useGradient) {
    const gradId = nextSvgUid('gk-qrg');
    appendGradientDef(
      defs,
      gradId,
      lineColor,
      gradColor2,
      config.gradientType,
      qrOffsetX,
      qrOffsetY,
      qrSize,
      qrSize
    );
    moduleFill = `url(#${gradId})`;
  }

  const eyeFill = config.syncQrEyeColor
    ? moduleFill
    : isValidHex(config.qrEyeColor)
      ? config.qrEyeColor
      : moduleFill;

  const hasCustomLogo = config.qrLogoPreset === 'custom' && Boolean(config.qrLogoDataUrl);
  const hasBuiltinLogo =
    config.qrLogoPreset !== 'none' && config.qrLogoPreset !== 'custom';
  const hasLogo = hasCustomLogo || hasBuiltinLogo;

  const logoPct = Math.min(28, Math.max(15, config.qrLogoSize || 22));
  const logoPx = hasLogo ? qrSize * (logoPct / 100) : 0;
  const logoPad = hasLogo ? Math.max(4, cellSize * 0.65) : 0;
  const cutoutHalf = (logoPx + logoPad * 2) / 2;
  const qrCenterX = qrOffsetX + qrSize / 2;
  const qrCenterY = qrOffsetY + qrSize / 2;

  let logoClipId: string | null = null;
  if (hasCustomLogo) {
    logoClipId = nextSvgUid('gk-lclip');
    const clip = document.createElementNS(SVG_NS, 'clipPath');
    clip.setAttribute('id', logoClipId);
    if (config.qrLogoShape === 'circle') {
      const c = document.createElementNS(SVG_NS, 'circle');
      c.setAttribute('cx', qrCenterX.toFixed(2));
      c.setAttribute('cy', qrCenterY.toFixed(2));
      c.setAttribute('r', (logoPx / 2).toFixed(2));
      clip.appendChild(c);
    } else {
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('x', (qrCenterX - logoPx / 2).toFixed(2));
      r.setAttribute('y', (qrCenterY - logoPx / 2).toFixed(2));
      r.setAttribute('width', logoPx.toFixed(2));
      r.setAttribute('height', logoPx.toFixed(2));
      r.setAttribute('rx', (logoPx * 0.22).toFixed(2));
      clip.appendChild(r);
    }
    defs.appendChild(clip);
  }

  if (defs.childNodes.length > 0) {
    svgEl.appendChild(defs);
  }

  // Solid background unless transparent
  if (!config.transparentBg && isValidHex(config.background)) {
    const bgRect = document.createElementNS(SVG_NS, 'rect');
    bgRect.setAttribute('x', '0');
    bgRect.setAttribute('y', '0');
    bgRect.setAttribute('width', `${baseWidth}`);
    bgRect.setAttribute('height', `${baseHeight}`);
    bgRect.setAttribute('fill', config.background);
    svgEl.appendChild(bgRect);
  }

  // Draw the 3 corner finder eyes cleanly
  const eyeGroup = document.createElementNS(SVG_NS, 'g');
  drawQrFinderEyes(
    eyeGroup,
    count,
    qrOffsetX,
    qrOffsetY,
    cellSize,
    eyeFill,
    config.qrEyeStyle || 'square'
  );
  svgEl.appendChild(eyeGroup);

  // Draw data modules (skipping those cleanly inside the centered logo cutout zone)
  const dataGroup = document.createElementNS(SVG_NS, 'g');
  dataGroup.setAttribute('fill', moduleFill);

  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (isInFinderEye(row, col, count)) continue;
      if (!qrData.modules.get(row, col)) continue;

      const x = qrOffsetX + col * cellSize;
      const y = qrOffsetY + row * cellSize;

      if (hasLogo) {
        const cx = x + cellSize / 2;
        const cy = y + cellSize / 2;
        if (config.qrLogoShape === 'circle') {
          const dist = Math.hypot(cx - qrCenterX, cy - qrCenterY);
          if (dist < cutoutHalf) continue;
        } else {
          if (
            Math.abs(cx - qrCenterX) < cutoutHalf &&
            Math.abs(cy - qrCenterY) < cutoutHalf
          ) {
            continue;
          }
        }
      }

      if (config.qrModuleStyle === 'dots') {
        const dot = document.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('cx', (x + cellSize / 2).toFixed(3));
        dot.setAttribute('cy', (y + cellSize / 2).toFixed(3));
        dot.setAttribute('r', (cellSize * 0.43).toFixed(3));
        dataGroup.appendChild(dot);
      } else if (config.qrModuleStyle === 'rounded') {
        const inset = cellSize * 0.05;
        const size = cellSize - inset * 2;
        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', (x + inset).toFixed(3));
        rect.setAttribute('y', (y + inset).toFixed(3));
        rect.setAttribute('width', size.toFixed(3));
        rect.setAttribute('height', size.toFixed(3));
        rect.setAttribute('rx', (size * 0.34).toFixed(3));
        rect.setAttribute('ry', (size * 0.34).toFixed(3));
        dataGroup.appendChild(rect);
      } else {
        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', x.toFixed(3));
        rect.setAttribute('y', y.toFixed(3));
        rect.setAttribute('width', (cellSize + 0.04).toFixed(3));
        rect.setAttribute('height', (cellSize + 0.04).toFixed(3));
        dataGroup.appendChild(rect);
      }
    }
  }
  svgEl.appendChild(dataGroup);

  // Draw Center Logo / Icon with safe clear-zone backing
  if (hasLogo) {
    const logoGroup = document.createElementNS(SVG_NS, 'g');
    const backFill = config.transparentBg
      ? '#FFFFFF'
      : isValidHex(config.background)
        ? config.background
        : '#FFFFFF';

    if (config.qrLogoShape === 'circle') {
      const back = document.createElementNS(SVG_NS, 'circle');
      back.setAttribute('cx', qrCenterX.toFixed(2));
      back.setAttribute('cy', qrCenterY.toFixed(2));
      back.setAttribute('r', cutoutHalf.toFixed(2));
      back.setAttribute('fill', backFill);
      logoGroup.appendChild(back);
    } else {
      const back = document.createElementNS(SVG_NS, 'rect');
      back.setAttribute('x', (qrCenterX - cutoutHalf).toFixed(2));
      back.setAttribute('y', (qrCenterY - cutoutHalf).toFixed(2));
      back.setAttribute('width', (cutoutHalf * 2).toFixed(2));
      back.setAttribute('height', (cutoutHalf * 2).toFixed(2));
      back.setAttribute('rx', (cutoutHalf * 0.44).toFixed(2));
      back.setAttribute('fill', backFill);
      logoGroup.appendChild(back);
    }

    const imgX = qrCenterX - logoPx / 2;
    const imgY = qrCenterY - logoPx / 2;

    if (hasCustomLogo && config.qrLogoDataUrl) {
      const imageEl = document.createElementNS(SVG_NS, 'image');
      imageEl.setAttribute('x', imgX.toFixed(2));
      imageEl.setAttribute('y', imgY.toFixed(2));
      imageEl.setAttribute('width', logoPx.toFixed(2));
      imageEl.setAttribute('height', logoPx.toFixed(2));
      imageEl.setAttribute('href', config.qrLogoDataUrl);
      imageEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      if (logoClipId) {
        imageEl.setAttribute('clip-path', `url(#${logoClipId})`);
      }
      logoGroup.appendChild(imageEl);
    } else if (hasBuiltinLogo) {
      appendBuiltinLogoVector(
        logoGroup,
        config.qrLogoPreset,
        imgX,
        imgY,
        logoPx,
        config.qrLogoShape === 'circle'
      );
    }

    svgEl.appendChild(logoGroup);
  }

  // Optional human-readable caption text
  if (showText) {
    const textEl = document.createElementNS(SVG_NS, 'text');
    let textX = baseWidth / 2;
    let anchor = 'middle';
    if (config.textAlign === 'left') {
      textX = margin;
      anchor = 'start';
    } else if (config.textAlign === 'right') {
      textX = baseWidth - margin;
      anchor = 'end';
    }

    const textY =
      config.textPosition === 'top'
        ? margin + config.fontSize
        : qrOffsetY + qrSize + config.textMargin + config.fontSize;

    textEl.setAttribute('x', textX.toFixed(2));
    textEl.setAttribute('y', textY.toFixed(2));
    textEl.setAttribute('text-anchor', anchor);
    textEl.setAttribute('fill', resolvedTextColor);
    textEl.setAttribute('font-family', config.fontFamily);
    textEl.setAttribute('font-size', `${config.fontSize}`);
    if (config.fontBold) {
      textEl.setAttribute('font-weight', '700');
    }
    textEl.textContent = captionText;
    svgEl.appendChild(textEl);
  }

  // Optional Scan Me CTA Frame or Product Label wrapper
  const finalDims = applyFrameOrLabelWrapper(svgEl, baseWidth, baseHeight, config);

  return {
    valid: true,
    error: null,
    width: finalDims.width,
    height: finalDims.height,
    matrixSize: count,
    qrVersionUsed,
    qrMaskPatternUsed: qrData.maskPattern,
    encodedValue,
  };
}

export function renderBarcodeToSvgElement(
  svgEl: SVGSVGElement,
  config: BarcodeConfig
): RenderResult {
  if (config.format === 'QRCODE') {
    return renderQrCodeToSvgElement(svgEl, config);
  }

  const rawValue = config.value;
  if (!rawValue || !rawValue.trim()) {
    svgEl.replaceChildren();
    return {
      valid: false,
      error: getFriendlyValidationError(config, rawValue),
      width: 0,
      height: 0,
      encodedValue: rawValue,
    };
  }

  let isValid = true;
  const lineColor = isValidHex(config.lineColor) ? config.lineColor : '#111827';
  const gradColor2 = isValidHex(config.gradientColor2) ? config.gradientColor2 : '#7C3AED';
  const bgColor = config.transparentBg
    ? 'transparent'
    : isValidHex(config.background)
      ? config.background
      : '#FFFFFF';
  const resolvedTextColor = config.syncTextColor
    ? lineColor
    : isValidHex(config.textColor)
      ? config.textColor
      : lineColor;

  try {
    svgEl.replaceChildren();
    JsBarcode(svgEl, rawValue, {
      format: config.format,
      lineColor,
      background: bgColor,
      width: config.width,
      height: config.height,
      margin: config.margin,
      displayValue: config.displayValue,
      text: config.text.trim() ? config.text : undefined,
      fontSize: config.fontSize,
      textMargin: config.textMargin,
      textAlign: config.textAlign,
      textPosition: config.textPosition,
      font: config.fontFamily,
      fontOptions: config.fontBold ? 'bold' : '',
      valid: (valid) => {
        isValid = valid;
      },
    });
  } catch {
    isValid = false;
  }

  if (!isValid) {
    svgEl.replaceChildren();
    return {
      valid: false,
      error: getFriendlyValidationError(config, rawValue),
      width: 0,
      height: 0,
      encodedValue: rawValue,
    };
  }

  // Ensure crisp transparent export without empty rect fill artifacts
  if (config.transparentBg) {
    const firstRect = svgEl.querySelector(':scope > rect');
    if (firstRect && firstRect.getAttribute('style')?.includes('transparent')) {
      firstRect.remove();
    } else if (firstRect && firstRect.getAttribute('fill') === 'transparent') {
      firstRect.remove();
    }
  }

  const rawWidth = parseFloat(svgEl.getAttribute('width') || '0');
  const rawHeight = parseFloat(svgEl.getAttribute('height') || '0');

  // Apply gradient fill to 1D barcode bars if enabled
  if (config.useGradient && rawWidth > 0 && rawHeight > 0) {
    const defs = document.createElementNS(SVG_NS, 'defs');
    const gradId = nextSvgUid('gk-1dg');
    appendGradientDef(
      defs,
      gradId,
      lineColor,
      gradColor2,
      config.gradientType,
      0,
      0,
      rawWidth,
      rawHeight
    );
    svgEl.insertBefore(defs, svgEl.firstChild);

    const barGroups = svgEl.querySelectorAll(':scope > g');
    barGroups.forEach((group) => {
      const style = group.getAttribute('style') || '';
      const cleaned = style.replace(/fill\s*:\s*[^;]+;?/gi, '');
      group.setAttribute(
        'style',
        `${cleaned}${cleaned && !cleaned.endsWith(';') ? ';' : ''}fill:url(#${gradId});`
      );
      group.setAttribute('fill', `url(#${gradId})`);
    });
  }

  // Apply custom human-readable text color if decoupled from bar color
  const textNodes = svgEl.querySelectorAll('text');
  textNodes.forEach((node) => {
    node.setAttribute('fill', resolvedTextColor);
    const existingStyle = node.getAttribute('style') || '';
    const cleaned = existingStyle.replace(/fill\s*:\s*[^;]+;?/gi, '');
    node.setAttribute(
      'style',
      `${cleaned}${cleaned && !cleaned.endsWith(';') ? ';' : ''}fill:${resolvedTextColor};`
    );
  });

  svgEl.setAttribute('xmlns', SVG_NS);

  if (rawWidth > 0 && rawHeight > 0) {
    svgEl.setAttribute('viewBox', `0 0 ${rawWidth} ${rawHeight}`);
    svgEl.setAttribute('width', `${rawWidth}`);
    svgEl.setAttribute('height', `${rawHeight}`);
  }

  const finalDims = applyFrameOrLabelWrapper(
    svgEl,
    Math.round(rawWidth),
    Math.round(rawHeight),
    config
  );

  return {
    valid: true,
    error: null,
    width: finalDims.width,
    height: finalDims.height,
    encodedValue: rawValue,
  };
}

export function generateBarcodeSvgString(config: BarcodeConfig): SvgStringResult {
  const svgEl = document.createElementNS(SVG_NS, 'svg');
  const result = renderBarcodeToSvgElement(svgEl, config);

  if (!result.valid) {
    return { ...result, svgString: null };
  }

  const serializer = new XMLSerializer();
  const serialized = serializer.serializeToString(svgEl);
  const svgString = `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`;

  return {
    ...result,
    svgString,
  };
}

export function buildExportFilename(
  config: BarcodeConfig,
  ext: 'png' | 'svg' | 'pdf' | 'zip',
  scale?: PngScale
): string {
  const baseLabel =
    config.format === 'QRCODE' && config.qrMode === 'dynamic'
      ? `dinamis_${config.dynamicSlug || 'qr'}`
      : config.value;
  const sanitized =
    baseLabel
      .trim()
      .replace(/[^a-zA-Z0-9-_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'barcode';
  const formatSlug = config.format.toLowerCase();
  const scalePart = ext === 'png' && scale && scale > 1 ? `_${scale}x` : '';
  return `gariskode_${formatSlug}_${sanitized}${scalePart}.${ext}`;
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBarcodeAsSvg(config: BarcodeConfig): boolean {
  const { valid, svgString } = generateBarcodeSvgString(config);
  if (!valid || !svgString) return false;
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, buildExportFilename(config, 'svg'));
  return true;
}

export async function renderBarcodeToPngBlob(
  config: BarcodeConfig,
  scale: PngScale = 2
): Promise<Blob | null> {
  const { valid, svgString, width, height } = generateBarcodeSvgString(config);
  if (!valid || !svgString || width <= 0 || height <= 0) return null;

  return new Promise<Blob | null>((resolve) => {
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(null);
          return;
        }

        const needsSmoothing =
          config.format === 'QRCODE' &&
          (config.qrModuleStyle !== 'square' ||
            config.qrEyeStyle !== 'square' ||
            config.qrLogoPreset !== 'none' ||
            config.frameMode !== 'none');
        ctx.imageSmoothingEnabled = needsSmoothing || config.frameMode !== 'none';
        ctx.imageSmoothingQuality = 'high';

        if (!config.transparentBg && config.frameMode === 'none' && isValidHex(config.background)) {
          ctx.fillStyle = config.background;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);

        canvas.toBlob((pngBlob) => {
          resolve(pngBlob);
        }, 'image/png');
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };

    img.src = url;
  });
}

export async function renderBarcodeToPngDataUrl(
  config: BarcodeConfig,
  scale: PngScale = 2
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const { valid, width, height } = generateBarcodeSvgString(config);
  if (!valid || width <= 0 || height <= 0) return null;
  const blob = await renderBarcodeToPngBlob(config, scale);
  if (!blob) return null;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve({ dataUrl: reader.result, width, height });
      } else {
        resolve(null);
      }
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export async function exportBarcodeAsPng(
  config: BarcodeConfig,
  scale: PngScale = 2
): Promise<boolean> {
  const blob = await renderBarcodeToPngBlob(config, scale);
  if (!blob) return false;
  triggerDownload(blob, buildExportFilename(config, 'png', scale));
  return true;
}

export async function copyBarcodeSvgToClipboard(config: BarcodeConfig): Promise<boolean> {
  const { valid, svgString } = generateBarcodeSvgString(config);
  if (!valid || !svgString) return false;
  try {
    await navigator.clipboard.writeText(svgString);
    return true;
  } catch {
    return false;
  }
}

export async function copyBarcodePngToClipboard(
  config: BarcodeConfig,
  scale: PngScale = 2
): Promise<boolean> {
  const blob = await renderBarcodeToPngBlob(config, scale);
  if (!blob) return false;
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
