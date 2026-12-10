import { jsPDF } from 'jspdf';
import type { BarcodeConfig } from '../types/barcode';
import { getEncodedValue, renderBarcodeToPngDataUrl } from './barcodeEngine';

export interface PdfSheetOptions {
  columns: 2 | 3 | 4;
  showCutGuides: boolean;
  sheetTitle?: string;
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

  // Header metadata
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

  // Subtle horizontal divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(marginX, 34, pageW - marginX, 34);

  // Fit high-resolution code cleanly inside a centered print box with subtle cut guide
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

  // Footer dimensions & cut note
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
 * Generates a print-ready A4 sticker sheet PDF Blob containing either repeated copies of a
 * single Studio barcode/QR or a full list of Batch items with dashed cut guides.
 */
export async function generateStickerSheetPdfBlob(
  configs: BarcodeConfig[],
  options: PdfSheetOptions
): Promise<Blob | null> {
  if (configs.length === 0) return null;

  const rendered: { dataUrl: string; width: number; height: number }[] = [];
  for (const cfg of configs) {
    const img = await renderBarcodeToPngDataUrl(cfg, 2);
    if (img) {
      rendered.push(img);
    }
  }

  if (rendered.length === 0) return null;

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

  // Estimate aspect ratio from first item to size sticker rows gracefully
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
