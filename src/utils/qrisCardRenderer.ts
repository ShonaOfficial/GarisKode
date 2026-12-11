import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { QrEyeStyle, QrModuleStyle } from '../types/barcode';
import type { QrisParsedData } from './qrisParser';

export type QrisThemeId =
  | 'classic-crimson'
  | 'emerald-cafe'
  | 'obsidian-gold'
  | 'royal-violet'
  | 'terracotta-warm'
  | 'ocean-breeze';

export type QrisCardLayout = 'standee-portrait' | 'sticker-compact';
export type QrisPdfPaper = 'a5' | 'a6' | 'a4-2up' | 'thermal-100x150';

export interface QrisDesignStyle {
  theme: QrisThemeId;
  layout: QrisCardLayout;
  qrModuleStyle: QrModuleStyle;
  qrEyeStyle: QrEyeStyle;
  qrInkMode: 'black' | 'theme';
  ctaText: string;
  tagline: string;
  storeLogoDataUrl: string | null;
}

export interface QrisThemeSpec {
  id: QrisThemeId;
  name: string;
  subtitle: string;
  headerBg1: string;
  headerBg2: string;
  cardBg: string;
  cardBorder: string;
  titleColor: string;
  mutedColor: string;
  accentColor: string;
  qrDarkColor: string;
  badgeBg: string;
  badgeText: string;
  isDarkCard: boolean;
}

export const QRIS_THEMES: QrisThemeSpec[] = [
  {
    id: 'classic-crimson',
    name: 'Merah Putih Modern',
    subtitle: 'Resmi kontemporer & bersih',
    headerBg1: '#991B1B',
    headerBg2: '#DC2626',
    cardBg: '#FFFFFF',
    cardBorder: '#FECACA',
    titleColor: '#0F172A',
    mutedColor: '#475569',
    accentColor: '#DC2626',
    qrDarkColor: '#111827',
    badgeBg: '#FEF2F2',
    badgeText: '#B91C1C',
    isDarkCard: false,
  },
  {
    id: 'emerald-cafe',
    name: 'Kafe Botani',
    subtitle: 'Hijau zamrud & hangat',
    headerBg1: '#064E3B',
    headerBg2: '#059669',
    cardBg: '#F8FAF9',
    cardBorder: '#A7F3D0',
    titleColor: '#064E3B',
    mutedColor: '#475569',
    accentColor: '#059669',
    qrDarkColor: '#064E3B',
    badgeBg: '#ECFDF5',
    badgeText: '#047857',
    isDarkCard: false,
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian Emas',
    subtitle: 'Mewah butik & lounge',
    headerBg1: '#0F172A',
    headerBg2: '#1E293B',
    cardBg: '#0F172A',
    cardBorder: '#D97706',
    titleColor: '#F8FAFC',
    mutedColor: '#CBD5E1',
    accentColor: '#F59E0B',
    qrDarkColor: '#0F172A',
    badgeBg: '#1E293B',
    badgeText: '#FBBF24',
    isDarkCard: true,
  },
  {
    id: 'royal-violet',
    name: 'Royal Studio',
    subtitle: 'Modern kreatif & kontras',
    headerBg1: '#4C1D95',
    headerBg2: '#7C3AED',
    cardBg: '#FFFFFF',
    cardBorder: '#DDD6FE',
    titleColor: '#1E1B4B',
    mutedColor: '#475569',
    accentColor: '#7C3AED',
    qrDarkColor: '#2E1065',
    badgeBg: '#F5F3FF',
    badgeText: '#6D28D9',
    isDarkCard: false,
  },
  {
    id: 'terracotta-warm',
    name: 'Kopi Senja',
    subtitle: 'Terracotta untuk F&B',
    headerBg1: '#7C2D12',
    headerBg2: '#EA580C',
    cardBg: '#FFFBF5',
    cardBorder: '#FED7AA',
    titleColor: '#431407',
    mutedColor: '#78350F',
    accentColor: '#EA580C',
    qrDarkColor: '#431407',
    badgeBg: '#FFEDD5',
    badgeText: '#C2410C',
    isDarkCard: false,
  },
  {
    id: 'ocean-breeze',
    name: 'Biru Minimalis',
    subtitle: 'Ritel & layanan cepat',
    headerBg1: '#075985',
    headerBg2: '#0EA5E9',
    cardBg: '#F8FAFC',
    cardBorder: '#BAE6FD',
    titleColor: '#0C4A6E',
    mutedColor: '#475569',
    accentColor: '#0284C7',
    qrDarkColor: '#0C4A6E',
    badgeBg: '#E0F2FE',
    badgeText: '#0369A1',
    isDarkCard: false,
  },
];

export const DEFAULT_QRIS_STYLE: QrisDesignStyle = {
  theme: 'classic-crimson',
  layout: 'standee-portrait',
  qrModuleStyle: 'rounded',
  qrEyeStyle: 'rounded',
  qrInkMode: 'black',
  ctaText: 'Scan di sini untuk bayar',
  tagline: 'Pembayaran Non-Tunai Instan',
  storeLogoDataUrl: null,
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapStoreName(name: string, maxCharsPerLine = 22): string[] {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + ' ' + w).length <= maxCharsPerLine) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
      if (lines.length === 1) break;
    }
  }
  if (current && lines.length < 2) {
    lines.push(current);
  } else if (lines.length === 2 && words.join(' ').length > lines.join(' ').length) {
    const rest = clean.slice(lines[0].length).trim();
    lines[1] = rest.length > maxCharsPerLine ? `${rest.slice(0, maxCharsPerLine - 1)}…` : rest;
  }
  return lines;
}

function buildLeafPath(
  x: number,
  y: number,
  w: number,
  h: number,
  radii: [number, number, number, number]
): string {
  const [tl, tr, br, bl] = radii.map((r) => Math.min(r, w / 2, h / 2));
  return [
    `M ${(x + tl).toFixed(2)} ${y.toFixed(2)}`,
    `H ${(x + w - tr).toFixed(2)}`,
    tr > 0 ? `A ${tr.toFixed(2)} ${tr.toFixed(2)} 0 0 1 ${(x + w).toFixed(2)} ${(y + tr).toFixed(2)}` : '',
    `V ${(y + h - br).toFixed(2)}`,
    br > 0 ? `A ${br.toFixed(2)} ${br.toFixed(2)} 0 0 1 ${(x + w - br).toFixed(2)} ${(y + h).toFixed(2)}` : '',
    `H ${(x + bl).toFixed(2)}`,
    bl > 0 ? `A ${bl.toFixed(2)} ${bl.toFixed(2)} 0 0 1 ${x.toFixed(2)} ${(y + h - bl).toFixed(2)}` : '',
    `V ${(y + tl).toFixed(2)}`,
    tl > 0 ? `A ${tl.toFixed(2)} ${tl.toFixed(2)} 0 0 1 ${(x + tl).toFixed(2)} ${y.toFixed(2)}` : '',
    'Z',
  ]
    .filter(Boolean)
    .join(' ');
}

function renderQrMatrixSvgFragment(
  rawPayload: string,
  x0: number,
  y0: number,
  size: number,
  fgColor: string,
  moduleStyle: QrModuleStyle,
  eyeStyle: QrEyeStyle
): string {
  const qr = QRCode.create(rawPayload, { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const cell = size / count;
  const parts: string[] = [];

  const inFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= count - 7) || (r >= count - 7 && c < 7);

  // 1. Data & alignment modules
  if (moduleStyle === 'dots') {
    const rad = (cell * 0.42).toFixed(2);
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (inFinder(r, c) || !qr.modules.get(r, c)) continue;
        const cx = (x0 + (c + 0.5) * cell).toFixed(2);
        const cy = (y0 + (r + 0.5) * cell).toFixed(2);
        parts.push(`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${fgColor}" />`);
      }
    }
  } else {
    const rx = moduleStyle === 'rounded' ? (cell * 0.28).toFixed(2) : '0';
    const drawSize = moduleStyle === 'rounded' ? (cell * 0.92).toFixed(2) : (cell + 0.15).toFixed(2);
    const padOffset = moduleStyle === 'rounded' ? cell * 0.04 : 0;
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (inFinder(r, c) || !qr.modules.get(r, c)) continue;
        const mx = (x0 + c * cell + padOffset).toFixed(2);
        const my = (y0 + r * cell + padOffset).toFixed(2);
        parts.push(
          `<rect x="${mx}" y="${my}" width="${drawSize}" height="${drawSize}"${
            rx !== '0' ? ` rx="${rx}" ry="${rx}"` : ''
          } fill="${fgColor}" />`
        );
      }
    }
  }

  // 2. Three Finder Eyes (explicitly preserved crisp 7x7 structure)
  const eyes: Array<{ r: number; c: number; corner: 'tl' | 'tr' | 'bl' }> = [
    { r: 0, c: 0, corner: 'tl' },
    { r: 0, c: count - 7, corner: 'tr' },
    { r: count - 7, c: 0, corner: 'bl' },
  ];

  for (const eye of eyes) {
    const ex = x0 + eye.c * cell;
    const ey = y0 + eye.r * cell;
    const outer = 7 * cell;
    const sw = cell;

    if (eyeStyle === 'circle') {
      const cx = (ex + outer / 2).toFixed(2);
      const cy = (ey + outer / 2).toFixed(2);
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${((outer - sw) / 2).toFixed(2)}" fill="none" stroke="${fgColor}" stroke-width="${sw.toFixed(2)}" />`
      );
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${(1.5 * cell).toFixed(2)}" fill="${fgColor}" />`
      );
    } else if (eyeStyle === 'leaf') {
      const rb = cell * 2.1;
      const rc = cell * 1.05;
      const outerR: [number, number, number, number] =
        eye.corner === 'tl' ? [rb, rb, 0, rb] : eye.corner === 'tr' ? [rb, rb, rb, 0] : [rb, 0, rb, rb];
      const coreR: [number, number, number, number] =
        eye.corner === 'tl' ? [rc, rc, 0, rc] : eye.corner === 'tr' ? [rc, rc, rc, 0] : [rc, 0, rc, rc];
      parts.push(
        `<path d="${buildLeafPath(ex + sw / 2, ey + sw / 2, outer - sw, outer - sw, outerR)}" fill="none" stroke="${fgColor}" stroke-width="${sw.toFixed(2)}" />`
      );
      parts.push(
        `<path d="${buildLeafPath(ex + 2 * cell, ey + 2 * cell, 3 * cell, 3 * cell, coreR)}" fill="${fgColor}" />`
      );
    } else {
      const outerRx = eyeStyle === 'rounded' || eyeStyle === 'frame-dot' ? (cell * 1.3).toFixed(2) : '0';
      parts.push(
        `<rect x="${(ex + sw / 2).toFixed(2)}" y="${(ey + sw / 2).toFixed(2)}" width="${(outer - sw).toFixed(2)}" height="${(outer - sw).toFixed(2)}"${
          outerRx !== '0' ? ` rx="${outerRx}" ry="${outerRx}"` : ''
        } fill="none" stroke="${fgColor}" stroke-width="${sw.toFixed(2)}" />`
      );
      if (eyeStyle === 'frame-dot') {
        parts.push(
          `<circle cx="${(ex + outer / 2).toFixed(2)}" cy="${(ey + outer / 2).toFixed(2)}" r="${(1.5 * cell).toFixed(2)}" fill="${fgColor}" />`
        );
      } else {
        const innerRx = eyeStyle === 'rounded' ? (cell * 0.65).toFixed(2) : '0';
        parts.push(
          `<rect x="${(ex + 2 * cell).toFixed(2)}" y="${(ey + 2 * cell).toFixed(2)}" width="${(3 * cell).toFixed(2)}" height="${(3 * cell).toFixed(2)}"${
            innerRx !== '0' ? ` rx="${innerRx}" ry="${innerRx}"` : ''
          } fill="${fgColor}" />`
        );
      }
    }
  }

  return parts.join('\n    ');
}

export function formatIdrCurrency(rawAmount: string): string {
  const num = Number(rawAmount);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export function buildQrisCardSvgString(
  qris: QrisParsedData,
  style: QrisDesignStyle
): { svgString: string; width: number; height: number } {
  const theme = QRIS_THEMES.find((t) => t.id === style.theme) ?? QRIS_THEMES[0];
  const isCompact = style.layout === 'sticker-compact';
  const width = 600;
  const height = isCompact ? 720 : 820;

  const headerH = isCompact ? 118 : 132;
  const qrInk = style.qrInkMode === 'theme' ? theme.qrDarkColor : '#111827';
  const nameLines = wrapStoreName(qris.merchantName, 22);
  const nameLineCount = nameLines.length;

  const nameYStart = headerH + (isCompact ? 42 : 48);
  const nmidY = nameYStart + (nameLineCount === 2 ? 56 : 30);
  const metaY = nmidY + 24;

  const qrCardSize = isCompact ? 324 : 352;
  const qrCardX = (width - qrCardSize) / 2;
  const qrCardY = metaY + (isCompact ? 20 : 28);
  const qrPad = 24;
  const qrSize = qrCardSize - qrPad * 2;

  const ctaY = qrCardY + qrCardSize + (isCompact ? 34 : 40);
  const amountText = qris.amount ? formatIdrCurrency(qris.amount) : '';
  const taglineText = style.tagline.trim() || 'Pembayaran Non-Tunai Instan';
  const ctaText = style.ctaText.trim() || 'Scan di sini untuk bayar';
  const subMetaParts = [
    qris.merchantCriteria || 'UMI',
    qris.terminalLabel || 'A01',
    qris.merchantCity || '',
  ].filter(Boolean);

  const safeLogoUrl =
    style.storeLogoDataUrl && style.storeLogoDataUrl.startsWith('data:image/')
      ? style.storeLogoDataUrl
      : null;

  const qrMatrixMarkup = renderQrMatrixSvgFragment(
    qris.rawPayload,
    qrCardX + qrPad,
    qrCardY + qrPad,
    qrSize,
    qrInk,
    style.qrModuleStyle,
    style.qrEyeStyle
  );

  // Bracket accent length around white QR card
  const bLen = 20;
  const bx1 = qrCardX - 4;
  const by1 = qrCardY - 4;
  const bx2 = qrCardX + qrCardSize + 4;
  const by2 = qrCardY + qrCardSize + 4;

  const footerTop = height - (isCompact ? 72 : 84);

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="qrisHeaderGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.headerBg1}" />
      <stop offset="100%" stop-color="${theme.headerBg2}" />
    </linearGradient>
    <clipPath id="cardClip">
      <rect x="0" y="0" width="${width}" height="${height}" rx="28" ry="28" />
    </clipPath>
    <clipPath id="logoClip">
      <rect x="${width - 104}" y="22" width="58" height="58" rx="14" ry="14" />
    </clipPath>
  </defs>

  <g clip-path="url(#cardClip)">
    <!-- Base card canvas -->
    <rect x="0" y="0" width="${width}" height="${height}" fill="${theme.cardBg}" />

    <!-- Subtle decorative corner geometry -->
    <circle cx="${width - 36}" cy="${height - 110}" r="140" fill="${theme.accentColor}" opacity="${theme.isDarkCard ? '0.07' : '0.04'}" />
    <circle cx="48" cy="${headerH + 70}" r="96" fill="${theme.accentColor}" opacity="${theme.isDarkCard ? '0.06' : '0.035'}" />

    <!-- Modern Header Band -->
    <rect x="0" y="0" width="${width}" height="${headerH}" fill="url(#qrisHeaderGrad)" />
    <circle cx="${width - 40}" cy="24" r="95" fill="#FFFFFF" opacity="0.08" />
    <circle cx="70" cy="${headerH + 14}" r="68" fill="#FFFFFF" opacity="0.06" />

    <!-- Official QRIS Emblem + Wordmark (Always preserved) -->
    <g transform="translate(36, 26)">
      <rect x="0" y="2" width="38" height="38" rx="9" fill="#FFFFFF" />
      <rect x="7" y="9" width="10" height="10" rx="2" fill="none" stroke="${theme.headerBg1}" stroke-width="2.5" />
      <rect x="10.5" y="12.5" width="3" height="3" fill="${theme.headerBg1}" />
      <rect x="21" y="9" width="10" height="10" rx="2" fill="none" stroke="${theme.headerBg1}" stroke-width="2.5" />
      <rect x="24.5" y="12.5" width="3" height="3" fill="${theme.headerBg1}" />
      <rect x="7" y="23" width="10" height="10" rx="2" fill="none" stroke="${theme.headerBg1}" stroke-width="2.5" />
      <rect x="10.5" y="26.5" width="3" height="3" fill="${theme.headerBg1}" />
      <rect x="21" y="23" width="4" height="4" fill="${theme.headerBg1}" />
      <rect x="27" y="23" width="4" height="4" fill="${theme.headerBg1}" />
      <rect x="21" y="29" width="4" height="4" fill="${theme.headerBg1}" />
      <rect x="27" y="29" width="4" height="4" fill="${theme.headerBg1}" />

      <text x="50" y="29" fill="#FFFFFF" font-family="Plus Jakarta Sans, DM Sans, sans-serif" font-size="29" font-weight="800" letter-spacing="0.04em">QRIS</text>
      <text x="51" y="48" fill="rgba(255,255,255,0.88)" font-family="DM Sans, Plus Jakarta Sans, sans-serif" font-size="11.5" font-weight="600" letter-spacing="0.02em">QR Code Standar Pembayaran Nasional</text>
    </g>

    ${
      safeLogoUrl
        ? `
    <!-- Optional Store Logo (Cleanly anchored in header to protect 100% QR scan accuracy) -->
    <rect x="${width - 106}" y="20" width="62" height="62" rx="15" fill="#FFFFFF" opacity="0.96" />
    <image href="${safeLogoUrl}" x="${width - 104}" y="22" width="58" height="58" preserveAspectRatio="xMidYMid slice" clip-path="url(#logoClip)" />
    `
        : `
    <!-- GPN + National Payment Standard Badge -->
    <g transform="translate(${width - 122}, 28)">
      <rect x="0" y="0" width="86" height="40" rx="10" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.34)" stroke-width="1.2" />
      <text x="43" y="19" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="800" letter-spacing="0.1em">GPN</text>
      <text x="43" y="32" text-anchor="middle" fill="rgba(255,255,255,0.85)" font-family="DM Sans, sans-serif" font-size="8.5" font-weight="600">INDONESIA</text>
    </g>
    `
    }

    <!-- Header bottom tag strip -->
    <text x="36" y="${headerH - 18}" fill="rgba(255,255,255,0.86)" font-family="DM Sans, sans-serif" font-size="11.5" font-weight="600" letter-spacing="0.04em">${escapeXml(
      taglineText
    )}</text>
    <text x="${width - 36}" y="${headerH - 18}" text-anchor="end" fill="rgba(255,255,255,0.9)" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600">${
      qris.isDynamic ? 'QRIS DINAMIS' : 'SATU QRIS UNTUK SEMUA'
    }</text>

    <!-- Mandatory Store Identity: Merchant Name & NMID -->
    ${nameLines
      .map(
        (line, idx) =>
          `<text x="${width / 2}" y="${nameYStart + idx * 28}" text-anchor="middle" fill="${theme.titleColor}" font-family="Plus Jakarta Sans, DM Sans, sans-serif" font-size="24" font-weight="800" letter-spacing="-0.01em">${escapeXml(
            line
          )}</text>`
      )
      .join('\n    ')}

    <text x="${width / 2}" y="${nmidY}" text-anchor="middle" fill="${theme.titleColor}" font-family="JetBrains Mono, monospace" font-size="13.5" font-weight="700" letter-spacing="0.03em">NMID : ${escapeXml(
      qris.nmid
    )}</text>

    <text x="${width / 2}" y="${metaY}" text-anchor="middle" fill="${theme.mutedColor}" font-family="DM Sans, Plus Jakarta Sans, sans-serif" font-size="12" font-weight="600">${escapeXml(
      subMetaParts.join('  ·  ')
    )}</text>

    <!-- Pure White High-Contrast QR Scan Window (Guarantees universal camera & app scanning) -->
    <rect x="${qrCardX}" y="${qrCardY}" width="${qrCardSize}" height="${qrCardSize}" rx="20" fill="#FFFFFF" stroke="${
      theme.isDarkCard ? '#334155' : theme.cardBorder
    }" stroke-width="1.5" />

    <!-- Modern Corner Framing Accents -->
    <path d="M ${bx1} ${by1 + bLen} V ${by1 + 12} Q ${bx1} ${by1} ${bx1 + 12} ${by1} H ${bx1 + bLen}" fill="none" stroke="${theme.accentColor}" stroke-width="3.5" stroke-linecap="round" />
    <path d="M ${bx2 - bLen} ${by1} H ${bx2 - 12} Q ${bx2} ${by1} ${bx2} ${by1 + 12} V ${by1 + bLen}" fill="none" stroke="${theme.accentColor}" stroke-width="3.5" stroke-linecap="round" />
    <path d="M ${bx1} ${by2 - bLen} V ${by2 - 12} Q ${bx1} ${by2} ${bx1 + 12} ${by2} H ${bx1 + bLen}" fill="none" stroke="${theme.accentColor}" stroke-width="3.5" stroke-linecap="round" />
    <path d="M ${bx2 - bLen} ${by2} H ${bx2 - 12} Q ${bx2} ${by2} ${bx2} ${by2 - 12} V ${by2 - bLen}" fill="none" stroke="${theme.accentColor}" stroke-width="3.5" stroke-linecap="round" />

    <!-- Exact Preserved EMVCo QRIS Matrix -->
    ${qrMatrixMarkup}

    <!-- CTA & Dynamic Amount (if any) -->
    ${
      amountText
        ? `<text x="${width / 2}" y="${ctaY - 4}" text-anchor="middle" fill="${theme.accentColor}" font-family="JetBrains Mono, monospace" font-size="16" font-weight="700">${escapeXml(
            amountText
          )}</text>
    <text x="${width / 2}" y="${ctaY + 18}" text-anchor="middle" fill="${theme.mutedColor}" font-family="DM Sans, Plus Jakarta Sans, sans-serif" font-size="13.5" font-weight="600">${escapeXml(
            ctaText
          )}</text>`
        : `<text x="${width / 2}" y="${ctaY + 4}" text-anchor="middle" fill="${theme.titleColor}" font-family="Plus Jakarta Sans, DM Sans, sans-serif" font-size="15.5" font-weight="700">${escapeXml(
            ctaText
          )}</text>`
    }

    <!-- Official Footer Compliance & Supported Apps Strip -->
    <line x1="36" y1="${footerTop}" x2="${width - 36}" y2="${footerTop}" stroke="${theme.cardBorder}" stroke-width="1" />
    <text x="${width / 2}" y="${footerTop + 26}" text-anchor="middle" fill="${theme.mutedColor}" font-family="DM Sans, sans-serif" font-size="11.5" font-weight="600">GoPay  ·  OVO  ·  DANA  ·  ShopeePay  ·  BCA  ·  Mandiri  ·  BRI  ·  BNI</text>
    <text x="${width / 2}" y="${footerTop + 46}" text-anchor="middle" fill="${theme.mutedColor}" opacity="0.82" font-family="DM Sans, sans-serif" font-size="10.5">Dicetak oleh ${escapeXml(
      qris.acquirerLabel
    )}  ·  Cek aplikasi di www.aspi-indonesia.or.id</text>
  </g>

  <!-- Crisp outer hairline -->
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="27" ry="27" fill="none" stroke="${theme.cardBorder}" stroke-width="2" />
</svg>`;

  return { svgString, width, height };
}

export async function renderQrisCardToPngBlob(
  qris: QrisParsedData,
  style: QrisDesignStyle,
  scale = 2.5
): Promise<{ blob: Blob; width: number; height: number } | null> {
  const { svgString, width, height } = buildQrisCardSvgString(qris, style);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal merender SVG QRIS ke PNG.'));
      el.src = svgUrl;
    });

    const outW = Math.round(width * scale);
    const outH = Math.round(height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, outW, outH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((res) => resolve(res), 'image/png')
    );
    if (!blob) return null;
    return { blob, width: outW, height: outH };
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

function sanitizeFileSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'qris-toko'
  );
}

export async function exportQrisCardAsPng(
  qris: QrisParsedData,
  style: QrisDesignStyle
): Promise<boolean> {
  const rendered = await renderQrisCardToPngBlob(qris, style, 2.5);
  if (!rendered) return false;
  const filename = `qris-${sanitizeFileSlug(qris.merchantName)}-${style.theme}.png`;
  triggerFileDownload(rendered.blob, filename);
  return true;
}

export function exportQrisCardAsSvg(
  qris: QrisParsedData,
  style: QrisDesignStyle
): boolean {
  const { svgString } = buildQrisCardSvgString(qris, style);
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const filename = `qris-${sanitizeFileSlug(qris.merchantName)}-${style.theme}.svg`;
  triggerFileDownload(blob, filename);
  return true;
}

function printPdfBlobViaIframe(blob: Blob): Promise<void> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.src = url;

    const cleanup = () => {
      setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(url);
      }, 60_000);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // Fallback: user still gets print trigger if supported
      }
      cleanup();
      resolve();
    };

    document.body.appendChild(iframe);
  });
}

export async function exportQrisCardAsPdf(
  qris: QrisParsedData,
  style: QrisDesignStyle,
  paper: QrisPdfPaper,
  directPrint = false
): Promise<boolean> {
  const rendered = await renderQrisCardToPngBlob(qris, style, 2.5);
  if (!rendered) return false;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca PNG QRIS.'));
    reader.readAsDataURL(rendered.blob);
  });

  const aspect = rendered.height / rendered.width;

  let doc: jsPDF;
  if (paper === 'a4-2up') {
    doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = 297;
    const pageH = 210;
    const slotW = (pageW - 24) / 2;
    const maxCardH = pageH - 22;
    const drawW = Math.min(slotW - 8, maxCardH / aspect);
    const drawH = drawW * aspect;
    const y = (pageH - drawH) / 2;

    doc.addImage(dataUrl, 'PNG', 12 + (slotW - drawW) / 2, y, drawW, drawH);
    doc.addImage(dataUrl, 'PNG', 12 + slotW + (slotW - drawW) / 2, y, drawW, drawH);

    // Center dashed cut guide
    doc.setDrawColor(180, 188, 200);
    doc.setLineDashPattern([2, 2], 0);
    doc.line(pageW / 2, 8, pageW / 2, pageH - 8);
  } else {
    const dims: Record<Exclude<QrisPdfPaper, 'a4-2up'>, [number, number, number]> = {
      a5: [148, 210, 10],
      a6: [105, 148, 7],
      'thermal-100x150': [100, 150, 5],
    };
    const [pageW, pageH, pad] = dims[paper];
    doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [pageW, pageH] });
    const availW = pageW - pad * 2;
    const availH = pageH - pad * 2;
    let drawW = availW;
    let drawH = drawW * aspect;
    if (drawH > availH) {
      drawH = availH;
      drawW = drawH / aspect;
    }
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;
    doc.addImage(dataUrl, 'PNG', x, y, drawW, drawH);
  }

  if (directPrint) {
    const pdfBlob = doc.output('blob');
    await printPdfBlobViaIframe(pdfBlob);
  } else {
    doc.save(`qris-${sanitizeFileSlug(qris.merchantName)}-${paper}.pdf`);
  }
  return true;
}
