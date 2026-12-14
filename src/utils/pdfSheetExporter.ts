import { jsPDF } from 'jspdf';
import type { BarcodeConfig } from '../types/barcode';
import { getEncodedValue, renderBarcodeToPngDataUrl } from './barcodeEngine';

export type LabelPrintPresetId =
  | 'a4-grid'
  | 'thermal-40x25'
  | 'thermal-40x30'
  | 'thermal-50x30'
  | 'thermal-58x40'
  | 'thermal-100x150'
  | 'tj-103'
  | 'tj-121';

export interface LabelPrintPresetSpec {
  id: LabelPrintPresetId;
  name: string;
  shortName: string;
  sizeLabel: string;
  category: 'a4' | 'thermal' | 'tom-jerry';
  description: string;
  // For thermal rolls (1 label per exact-mm page)
  pageWidthMm?: number;
  pageHeightMm?: number;
  padMm?: number;
  // For fixed sticker sheets (Tom & Jerry A4)
  cols?: number;
  rows?: number;
  cellW?: number;
  cellH?: number;
  marginX?: number;
  marginTop?: number;
  gapX?: number;
  gapY?: number;
}

export const LABEL_PRINT_PRESETS: LabelPrintPresetSpec[] = [
  {
    id: 'a4-grid',
    name: 'Lembar A4 Grid (Fleksibel)',
    shortName: 'A4 Grid',
    sizeLabel: '210 × 297 mm',
    category: 'a4',
    description: '2 / 3 / 4 kolom dengan garis bantu potong',
  },
  {
    id: 'thermal-40x25',
    name: 'Thermal Roll 40 × 25 mm',
    shortName: 'Thermal 40×25',
    sizeLabel: '40 × 25 mm',
    category: 'thermal',
    description: 'Stiker barcode mini harga & SKU ringkas',
    pageWidthMm: 40,
    pageHeightMm: 25,
    padMm: 1.8,
  },
  {
    id: 'thermal-40x30',
    name: 'Thermal Roll 40 × 30 mm',
    shortName: 'Thermal 40×30',
    sizeLabel: '40 × 30 mm',
    category: 'thermal',
    description: 'Label harga mini & SKU ritel',
    pageWidthMm: 40,
    pageHeightMm: 30,
    padMm: 2,
  },
  {
    id: 'thermal-50x30',
    name: 'Thermal Roll 50 × 30 mm',
    shortName: 'Thermal 50×30',
    sizeLabel: '50 × 30 mm',
    category: 'thermal',
    description: 'Standar label produk & gudang',
    pageWidthMm: 50,
    pageHeightMm: 30,
    padMm: 2.2,
  },
  {
    id: 'thermal-58x40',
    name: 'Thermal Roll 58 × 40 mm',
    shortName: 'Thermal 58×40',
    sizeLabel: '58 × 40 mm',
    category: 'thermal',
    description: 'Stiker thermal sedang & minuman',
    pageWidthMm: 58,
    pageHeightMm: 40,
    padMm: 2.5,
  },
  {
    id: 'thermal-100x150',
    name: 'Thermal Resi 100 × 150 mm (A6)',
    shortName: 'Resi 100×150',
    sizeLabel: '100 × 150 mm',
    category: 'thermal',
    description: 'Resi pengiriman ekspedisi / paket',
    pageWidthMm: 100,
    pageHeightMm: 150,
    padMm: 5,
  },
  {
    id: 'tj-103',
    name: 'Tom & Jerry No. 103 (A4 · 12 Label)',
    shortName: 'T&J No. 103',
    sizeLabel: '32 × 64 mm',
    category: 'tom-jerry',
    description: '3 kolom × 4 baris · 12 label per lembar A4',
    cols: 3,
    rows: 4,
    cellW: 64,
    cellH: 32,
    marginX: 6,
    marginTop: 14,
    gapX: 3,
    gapY: 4,
  },
  {
    id: 'tj-121',
    name: 'Tom & Jerry No. 121 (A4 · 10 Label)',
    shortName: 'T&J No. 121',
    sizeLabel: '38 × 75 mm',
    category: 'tom-jerry',
    description: '2 kolom × 5 baris · 10 label per lembar A4',
    cols: 2,
    rows: 5,
    cellW: 75,
    cellH: 38,
    marginX: 25,
    marginTop: 15,
    gapX: 10,
    gapY: 5,
  },
];

export function getLabelPrintPreset(id?: LabelPrintPresetId): LabelPrintPresetSpec {
  return LABEL_PRINT_PRESETS.find((p) => p.id === id) ?? LABEL_PRINT_PRESETS[0];
}

export interface PdfSheetOptions {
  columns: 2 | 3 | 4;
  showCutGuides: boolean;
  sheetTitle?: string;
  preset?: LabelPrintPresetId;
}

/**
 * Generates a clean single-page A4 print-ready PDF Blob for a single Studio barcode/QR design
 * (used in the all-in-one Studio ZIP bundle alongside PNG and SVG).
 */
export async function generateSingleDesignPdfBlob(
  config: BarcodeConfig,
  symbologyLabel: string
): Promise<Blob | null> {
  const img = await renderBarcodeToPngDataUrl(config, 4);
  if (!img) return null;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`GarisKode · ${symbologyLabel}`, marginX, 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  const rawPayload = getEncodedValue(config).replace(/\s+/g, ' ').trim();
  const displayPayload = rawPayload.length > 78 ? `${rawPayload.slice(0, 75)}...` : rawPayload;
  doc.text(displayPayload || 'Kode GarisKode', marginX, 29);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(marginX, 34, pageW - marginX, 34);

  const maxBoxW = 140;
  const maxBoxH = 140;
  const imgRatio = img.width / Math.max(1, img.height);
  let drawW = maxBoxW;
  let drawH = drawW / imgRatio;
  if (drawH > maxBoxH) {
    drawH = maxBoxH;
    drawW = drawH * imgRatio;
  }

  const cardPad = 10;
  const cardW = drawW + cardPad * 2;
  const cardH = drawH + cardPad * 2;
  const cardX = (pageW - cardW) / 2;
  const cardY = Math.max(48, (pageH - cardH) / 2 - 14);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.setLineDashPattern([2, 2], 0);
  doc.roundedRect(cardX, cardY, cardW, cardH, 4, 4, 'S');
  doc.setLineDashPattern([], 0);

  doc.addImage(
    img.dataUrl,
    'PNG',
    cardX + cardPad,
    cardY + cardPad,
    drawW,
    drawH,
    undefined,
    'FAST'
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Ukuran cetak: ${Math.round(drawW)} × ${Math.round(drawH)} mm · Garis putus-putus sebagai panduan potong`,
    pageW / 2,
    cardY + cardH + 10,
    { align: 'center' }
  );

  return doc.output('blob');
}

/**
 * Generates a print-ready PDF Blob supporting:
 * - A4 Grid (2/3/4 columns)
 * - Exact-mm Thermal Roll Printers (40x25, 40x30, 50x30, 58x40, 100x150 mm — 1 label per page)
 * - Tom & Jerry A4 Sticker Sheets (No. 103 & No. 121)
 */
export async function generateStickerSheetPdfBlob(
  configs: BarcodeConfig[],
  options: PdfSheetOptions
): Promise<Blob | null> {
  if (configs.length === 0) return null;

  const preset = getLabelPrintPreset(options.preset);
  const renderScale = preset.category === 'thermal' ? 4 : 2;

  const rendered: { dataUrl: string; width: number; height: number }[] = [];
  for (const cfg of configs) {
    const img = await renderBarcodeToPngDataUrl(cfg, renderScale);
    if (img) {
      rendered.push(img);
    }
  }

  if (rendered.length === 0) return null;

  // 1. THERMAL ROLL PRESETS (exact mm page size, 1 label per page)
  if (preset.category === 'thermal' && preset.pageWidthMm && preset.pageHeightMm) {
    const pageW = preset.pageWidthMm;
    const pageH = preset.pageHeightMm;
    const pad = preset.padMm ?? 2.2;
    const orientation: 'landscape' | 'portrait' = pageW > pageH ? 'landscape' : 'portrait';

    const doc = new jsPDF({
      orientation,
      unit: 'mm',
      format: [pageW, pageH],
    });

    rendered.forEach((item, idx) => {
      if (idx > 0) {
        doc.addPage([pageW, pageH], orientation);
      }
      const maxImgW = pageW - pad * 2;
      const maxImgH = pageH - pad * 2;
      const imgRatio = item.width / Math.max(1, item.height);

      let drawW = maxImgW;
      let drawH = drawW / imgRatio;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * imgRatio;
      }

      const drawX = (pageW - drawW) / 2;
      const drawY = (pageH - drawH) / 2;
      doc.addImage(item.dataUrl, 'PNG', drawX, drawY, drawW, drawH, undefined, 'FAST');
    });

    return doc.output('blob');
  }

  // 2. TOM & JERRY A4 STICKER SHEETS (exact mm grid on A4)
  if (
    preset.category === 'tom-jerry' &&
    preset.cols &&
    preset.rows &&
    preset.cellW &&
    preset.cellH
  ) {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const cols = preset.cols;
    const rows = preset.rows;
    const cellW = preset.cellW;
    const cellH = preset.cellH;
    const marginX = preset.marginX ?? 10;
    const marginTop = preset.marginTop ?? 14;
    const gapX = preset.gapX ?? 3;
    const gapY = preset.gapY ?? 4;
    const perPage = cols * rows;

    rendered.forEach((item, index) => {
      const indexOnPage = index % perPage;
      if (index > 0 && indexOnPage === 0) {
        doc.addPage();
      }
      const col = indexOnPage % cols;
      const row = Math.floor(indexOnPage / cols);
      const cellX = marginX + col * (cellW + gapX);
      const cellY = marginTop + row * (cellH + gapY);

      if (options.showCutGuides) {
        doc.setDrawColor(216, 224, 234);
        doc.setLineWidth(0.2);
        doc.setLineDashPattern([1.2, 1.2], 0);
        doc.roundedRect(cellX, cellY, cellW, cellH, 2, 2, 'S');
        doc.setLineDashPattern([], 0);
      }

      const innerPad = 2.5;
      const maxImgW = cellW - innerPad * 2;
      const maxImgH = cellH - innerPad * 2;
      const imgRatio = item.width / Math.max(1, item.height);

      let drawW = maxImgW;
      let drawH = drawW / imgRatio;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * imgRatio;
      }

      const drawX = cellX + (cellW - drawW) / 2;
      const drawY = cellY + (cellH - drawH) / 2;
      doc.addImage(item.dataUrl, 'PNG', drawX, drawY, drawW, drawH, undefined, 'FAST');
    });

    return doc.output('blob');
  }

  // 3. DEFAULT A4 GRID
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const marginTop = 16;
  const marginBottom = 14;
  const gap = 5;

  const cols = options.columns;
  const usableW = pageW - marginX * 2;
  const cellW = (usableW - gap * (cols - 1)) / cols;

  const sampleAspect = rendered[0].height / Math.max(1, rendered[0].width);
  const idealCellH = Math.min(82, Math.max(32, cellW * sampleAspect + 8));
  const usableH = pageH - marginTop - marginBottom;
  const rowsPerPage = Math.max(1, Math.floor((usableH + gap) / (idealCellH + gap)));
  const cellH = (usableH - gap * (rowsPerPage - 1)) / rowsPerPage;
  const perPage = cols * rowsPerPage;
  const totalPages = Math.ceil(rendered.length / perPage);

  const drawPageHeaderFooter = (pageNum: number) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const title = options.sheetTitle || 'GarisKode · Lembar Stiker Siap Cetak A4';
    doc.text(title, marginX, 10);
    doc.text(
      `Halaman ${pageNum} / ${totalPages} · ${rendered.length} label`,
      pageW - marginX,
      10,
      { align: 'right' }
    );
  };

  drawPageHeaderFooter(1);

  rendered.forEach((item, index) => {
    const pageIndex = Math.floor(index / perPage);
    const indexOnPage = index % perPage;

    if (index > 0 && indexOnPage === 0) {
      doc.addPage();
      drawPageHeaderFooter(pageIndex + 1);
    }

    const col = indexOnPage % cols;
    const row = Math.floor(indexOnPage / cols);
    const cellX = marginX + col * (cellW + gap);
    const cellY = marginTop + row * (cellH + gap);

    if (options.showCutGuides) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.roundedRect(cellX, cellY, cellW, cellH, 2.5, 2.5, 'S');
      doc.setLineDashPattern([], 0);
    }

    const innerPad = 3.5;
    const maxImgW = cellW - innerPad * 2;
    const maxImgH = cellH - innerPad * 2;
    const imgRatio = item.width / Math.max(1, item.height);

    let drawW = maxImgW;
    let drawH = drawW / imgRatio;
    if (drawH > maxImgH) {
      drawH = maxImgH;
      drawW = drawH * imgRatio;
    }

    const drawX = cellX + (cellW - drawW) / 2;
    const drawY = cellY + (cellH - drawH) / 2;

    doc.addImage(item.dataUrl, 'PNG', drawX, drawY, drawW, drawH, undefined, 'FAST');
  });

  return doc.output('blob');
}

export async function exportStickerSheetPdf(
  configs: BarcodeConfig[],
  options: PdfSheetOptions,
  filename: string
): Promise<boolean> {
  const blob = await generateStickerSheetPdfBlob(configs, options);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/**
 * Triggers native browser/thermal printing directly via a hidden iframe (never uses window.open).
 */
export async function printStickerSheetPdf(
  configs: BarcodeConfig[],
  options: PdfSheetOptions
): Promise<boolean> {
  const blob = await generateStickerSheetPdfBlob(configs, options);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);

  return new Promise<boolean>((resolve) => {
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
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        URL.revokeObjectURL(url);
      }, 60_000);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        cleanup();
        resolve(true);
      } catch {
        cleanup();
        resolve(false);
      }
    };
    iframe.onerror = () => {
      cleanup();
      resolve(false);
    };

    document.body.appendChild(iframe);
  });
}
