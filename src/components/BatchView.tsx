import { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  Contact,
  Crown,
  Download,
  FileCode2,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Lock,
  Printer,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { SYMBOLOGIES } from '../data/barcodePresets';
import type { BarcodeConfig, FeatureKey, PngScale } from '../types/barcode';
import type { FeatureAccessDecision } from '../utils/featureAccess';
import {
  exportBarcodeAsPng,
  exportBarcodeAsSvg,
  generateBarcodeSvgString,
  renderBarcodeToPngBlob,
  triggerDownload,
} from '../utils/barcodeEngine';
import {
  LABEL_PRINT_PRESETS,
  exportStickerSheetPdf,
  getLabelPrintPreset,
  printStickerSheetPdf,
  type LabelPrintPresetId,
} from '../utils/pdfSheetExporter';
import { BarcodeSvg } from './BarcodeSvg';
import { ThemedSelect } from './ThemedSelect';
import { VCardBatchWorkspace } from './VCardBatchWorkspace';

type BatchMode = 'vcard' | 'general';

interface BatchViewProps {
  baseConfig: BarcodeConfig;
  pngScale: PngScale;
  onEditStyleInStudio: () => void;
  onOpenItemInStudio: (value: string) => void;
  onOpenConfigInStudio: (config: BarcodeConfig) => void;
  hasFeature: (key: FeatureKey) => boolean;
  getFeatureDecision?: (key: FeatureKey) => FeatureAccessDecision;
  onRequirePremium: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface ParsedBatchLine {
  value: string;
  productName?: string;
  productPrice?: string;
  productMeta?: string;
}

function splitCsvRow(line: string): string[] {
  const delimiter = line.includes(';') && !line.includes(',') ? ';' : ',';
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseInputLine(line: string): ParsedBatchLine {
  const trimmed = line.trim();
  // If user pasted comma/semicolon-separated columns (kode, nama, harga, info)
  if (trimmed.includes(',') || trimmed.includes(';')) {
    const cols = splitCsvRow(trimmed);
    return {
      value: cols[0] || '',
      productName: cols[1] || undefined,
      productPrice: cols[2] || undefined,
      productMeta: cols[3] || undefined,
    };
  }
  return { value: trimmed };
}

function sanitizeFilePart(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9-_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'kode'
  );
}

export function BatchView({
  baseConfig,
  pngScale,
  onEditStyleInStudio,
  onOpenItemInStudio,
  onOpenConfigInStudio,
  hasFeature,
  getFeatureDecision,
  onRequirePremium,
  onNotify,
}: BatchViewProps) {
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const canBatchVcard = hasFeature('batch_vcard');
  const canBatchGeneral = hasFeature('batch_generator');
  const vcardDecision: FeatureAccessDecision = getFeatureDecision
    ? getFeatureDecision('batch_vcard')
    : canBatchVcard
      ? 'allowed'
      : 'premium_required';
  const batchGeneralDecision: FeatureAccessDecision = getFeatureDecision
    ? getFeatureDecision('batch_generator')
    : canBatchGeneral
      ? 'allowed'
      : 'premium_required';
  const canExportPng = hasFeature('export_png');
  const canExportPngHd = hasFeature('export_png_hd');
  const canExportSvg = hasFeature('export_svg');
  const canExportPdfA4 = hasFeature('export_pdf_a4');
  const canExportDirectPrint = hasFeature('export_direct_print');
  const canExportZip = hasFeature('export_zip');
  const effectivePngScale: PngScale = !canExportPngHd && pngScale > 1 ? 1 : pngScale;
  const [batchMode, setBatchMode] = useState<BatchMode>(() =>
    !canBatchVcard && canBatchGeneral ? 'general' : 'vcard'
  );
  const [zipFormat, setZipFormat] = useState<'png' | 'svg'>('png');
  const [labelPreset, setLabelPreset] = useState<LabelPrintPresetId>('a4-grid');
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const activeSymbology = useMemo(
    () => SYMBOLOGIES.find((s) => s.id === baseConfig.format) ?? SYMBOLOGIES[0],
    [baseConfig.format]
  );

  const [rawLines, setRawLines] = useState<string>(() => {
    const initial = [
      baseConfig.value || activeSymbology.sampleValue,
      activeSymbology.generateRandom(),
      activeSymbology.generateRandom(),
      activeSymbology.generateRandom(),
    ];
    return initial.join('\n');
  });

  const parsedItems = useMemo(() => {
    const lines = rawLines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 80);

    return lines.map((rawLine, idx) => {
      const parsed = parseInputLine(rawLine);
      const cfg: BarcodeConfig = {
        ...baseConfig,
        // Batch always encodes each line uniquely as static value
        qrMode: 'static',
        value: parsed.value,
        text: '',
        productName: parsed.productName ?? baseConfig.productName,
        productPrice: parsed.productPrice ?? baseConfig.productPrice,
        productMeta: parsed.productMeta ?? baseConfig.productMeta,
      };
      const check = generateBarcodeSvgString(cfg);
      return {
        key: `${idx}-${rawLine}`,
        value: parsed.value,
        productName: parsed.productName,
        productPrice: parsed.productPrice,
        config: cfg,
        valid: check.valid,
        error: check.error,
        width: check.width,
        height: check.height,
      };
    });
  }, [rawLines, baseConfig]);

  const validItems = useMemo(() => parsedItems.filter((item) => item.valid), [parsedItems]);

  const handleFillSamples = () => {
    const generated = Array.from({ length: 6 }, () => activeSymbology.generateRandom());
    setRawLines(generated.join('\n'));
    onNotify(`6 kode contoh ${activeSymbology.name} dibuat.`, 'success');
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result.replace(/^\uFEFF/, '') : '';
      const rawRows = text
        .split(/\r?\n/)
        .map((r) => r.trim())
        .filter(Boolean);

      if (rawRows.length === 0) {
        onNotify('File CSV kosong.', 'error');
        return;
      }

      // Skip header row automatically if first cell looks like a column title
      const firstCell = splitCsvRow(rawRows[0])[0]?.toLowerCase() ?? '';
      const headerKeywords = ['kode', 'code', 'sku', 'barcode', 'qr', 'url', 'value', 'nilai'];
      const dataRows = headerKeywords.includes(firstCell) ? rawRows.slice(1) : rawRows;

      if (dataRows.length === 0) {
        onNotify('Tidak ada baris data setelah header CSV.', 'error');
        return;
      }

      const limited = dataRows.slice(0, 80);
      setRawLines(limited.join('\n'));
      onNotify(
        `${limited.length} baris berhasil diimpor dari ${file.name}${dataRows.length > 80 ? ' (dibatasi 80 baris pertama)' : ''}.`,
        'success'
      );
    };
    reader.onerror = () => {
      onNotify('Gagal membaca file CSV.', 'error');
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    const rows = [
      'kode,nama_produk,harga,info',
      `${activeSymbology.generateRandom()},Kopi Arabika Gayo 250g,Rp 85.000,Batch 01`,
      `${activeSymbology.generateRandom()},Teh Hijau Organik 100g,Rp 48.000,Batch 02`,
      `${activeSymbology.generateRandom()},Madu Hutan Murni 350ml,Rp 120.000,Batch 03`,
      `${activeSymbology.generateRandom()},Cokelat Hitam 70% Bar,Rp 36.000,Batch 04`,
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    triggerDownload(blob, `contoh_batch_${baseConfig.format.toLowerCase()}.csv`);
    onNotify('Contoh file CSV berhasil diunduh.', 'success');
  };

  const handleExportZip = async () => {
    if (!canExportZip) {
      onRequirePremium('export_zip');
      return;
    }
    if (zipFormat === 'png' && !canExportPng) {
      onRequirePremium('export_png');
      return;
    }
    if (zipFormat === 'svg' && !canExportSvg) {
      onRequirePremium('export_svg');
      return;
    }
    if (validItems.length === 0) {
      onNotify('Tidak ada kode valid untuk dikemas ke ZIP.', 'error');
      return;
    }

    setIsExportingZip(true);
    try {
      const zip = new JSZip();
      const folder = zip.folder(`gariskode_${baseConfig.format.toLowerCase()}`);
      const manifestLines = ['no,kode,format,file'];

      for (let i = 0; i < validItems.length; i++) {
        const item = validItems[i];
        const prefix = String(i + 1).padStart(2, '0');
        const slug = sanitizeFilePart(item.value);

        if (zipFormat === 'svg') {
          const res = generateBarcodeSvgString(item.config);
          if (res.valid && res.svgString) {
            const name = `${prefix}_${slug}.svg`;
            folder?.file(name, res.svgString);
            manifestLines.push(`${i + 1},"${item.value.replace(/"/g, '""')}",${baseConfig.format},${name}`);
          }
        } else {
          const blob = await renderBarcodeToPngBlob(item.config, effectivePngScale);
          if (blob) {
            const name = `${prefix}_${slug}_${effectivePngScale}x.png`;
            folder?.file(name, blob);
            manifestLines.push(`${i + 1},"${item.value.replace(/"/g, '""')}",${baseConfig.format},${name}`);
          }
        }
      }

      zip.file('daftar_kode.csv', manifestLines.join('\n'));
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerDownload(
        zipBlob,
        `gariskode_batch_${baseConfig.format.toLowerCase()}_${validItems.length}item_${zipFormat}.zip`
      );
      onNotify(
        `Arsip ZIP (${validItems.length} file ${zipFormat.toUpperCase()}) berhasil diunduh.`,
        'success'
      );
    } catch {
      onNotify('Gagal membuat arsip ZIP.', 'error');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleExportPdfSheet = async (directPrint = false) => {
    if (directPrint && !canExportDirectPrint) {
      onRequirePremium('export_direct_print');
      return;
    }
    if (!directPrint && !canExportPdfA4) {
      onRequirePremium('export_pdf_a4');
      return;
    }
    if (validItems.length === 0) {
      onNotify('Tidak ada kode valid untuk diekspor ke PDF.', 'error');
      return;
    }
    setIsExportingPdf(true);
    const presetSpec = getLabelPrintPreset(labelPreset);
    const sheetOptions = {
      columns: 3 as const,
      showCutGuides: true,
      preset: labelPreset,
      sheetTitle: `GarisKode Batch · ${activeSymbology.name} (${presetSpec.shortName})`,
    };
    const ok = directPrint
      ? await printStickerSheetPdf(
          validItems.map((i) => i.config),
          sheetOptions
        )
      : await exportStickerSheetPdf(
          validItems.map((i) => i.config),
          sheetOptions,
          `gariskode_batch_${baseConfig.format.toLowerCase()}_${validItems.length}item_${labelPreset}.pdf`
        );
    setIsExportingPdf(false);
    if (ok) {
      onNotify(
        directPrint
          ? `Dialog cetak ${presetSpec.shortName} (${validItems.length} label) siap dicetak.`
          : `PDF ${presetSpec.shortName} (${validItems.length} item) berhasil diunduh.`,
        'success'
      );
    } else {
      onNotify('Gagal menyusun PDF cetak label.', 'error');
    }
  };

  const handleExportSvgSheet = () => {
    if (!canExportSvg) {
      onRequirePremium('export_svg');
      return;
    }
    if (validItems.length === 0) {
      onNotify('Tidak ada kode valid untuk diekspor.', 'error');
      return;
    }

    const cols = Math.min(3, validItems.length);
    const cellGap = 28;
    const outerPad = 32;
    const maxW = Math.max(...validItems.map((i) => i.width), 200);
    const maxH = Math.max(...validItems.map((i) => i.height), 100);
    const rows = Math.ceil(validItems.length / cols);

    const totalW = outerPad * 2 + cols * maxW + (cols - 1) * cellGap;
    const totalH = outerPad * 2 + rows * maxH + (rows - 1) * cellGap;

    const fragments: string[] = [];
    validItems.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = outerPad + col * (maxW + cellGap) + Math.round((maxW - item.width) / 2);
      const y = outerPad + row * (maxH + cellGap) + Math.round((maxH - item.height) / 2);
      const res = generateBarcodeSvgString(item.config);
      if (res.svgString) {
        const inner = res.svgString
          .replace(/^<\?xml[^>]*\?>\s*/i, '')
          .replace(/^<svg[^>]*>/i, '')
          .replace(/<\/svg>\s*$/i, '');
        fragments.push(`<g transform="translate(${x}, ${y})">${inner}</g>`);
      }
    });

    const bgRect = baseConfig.transparentBg
      ? ''
      : `<rect width="100%" height="100%" fill="#FFFFFF" />`;

    const sheetSvg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">\n${bgRect}\n${fragments.join('\n')}\n</svg>`;

    const blob = new Blob([sheetSvg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(
      blob,
      `gariskode_batch_${baseConfig.format.toLowerCase()}_${validItems.length}item.svg`
    );
    onNotify(`Lembar cetak SVG (${validItems.length} item) berhasil diunduh.`, 'success');
  };

  return (
    <div className="max-w-[1360px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 md:pb-10">
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        onChange={handleImportCsv}
        className="hidden"
      />

      <div className="mb-5 sm:mb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4 animate-fade-in">
        <div>
          <h1 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] text-balance">
            Generator Batch & Kartu Nama Digital
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)]">
            {batchMode === 'vcard'
              ? 'Buat QR vCard 3.0 atau Barcode ID karyawan secara massal lewat templat preset instan dan impor CSV.'
              : `Impor file CSV atau tempel daftar kode untuk menerapkan gaya Studio (${activeSymbology.name}), lalu unduh serentak ke ZIP atau PDF A4.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Mode Switcher: vCard Business Cards vs General Code List */}
          <div
            role="tablist"
            aria-label="Mode generator batch"
            className="ui-well inline-flex p-1 rounded-xl"
          >
              <button
                type="button"
                role="tab"
                aria-selected={batchMode === 'vcard'}
                onClick={() => setBatchMode('vcard')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  batchMode === 'vcard'
                    ? 'ui-seg-active'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {!canBatchVcard ? (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                ) : (
                  <Contact className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>Kartu Nama & vCard</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={batchMode === 'general'}
                onClick={() => setBatchMode('general')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  batchMode === 'general'
                    ? 'ui-seg-active'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {!canBatchGeneral ? (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                ) : (
                  <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>Daftar Kode & CSV</span>
              </button>
            </div>

          <button
            type="button"
            onClick={onEditStyleInStudio}
            className="btn btn-sm h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Gaya Studio</span>
          </button>

          {batchMode === 'general' && canBatchGeneral && (
            <>
              <div className="w-44 sm:w-48">
                <ThemedSelect
                  id="batch-label-preset"
                  ariaLabel="Ukuran kertas cetak label"
                  menuTitle="Preset Thermal & Stiker"
                  value={labelPreset}
                  onChange={(val) => setLabelPreset(val as LabelPrintPresetId)}
                  options={LABEL_PRINT_PRESETS.map((p) => ({
                    value: p.id,
                    label: p.shortName,
                    hint: `${p.sizeLabel} · ${p.description}`,
                  }))}
                  triggerClassName="h-10 min-h-0 px-3 py-1 rounded-xl"
                  valueClassName="text-xs font-semibold"
                  menuMinWidth={250}
                />
              </div>

              <button
                type="button"
                onClick={() => void handleExportPdfSheet(false)}
                disabled={validItems.length === 0 || isExportingPdf}
                className="btn btn-sm h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
              >
                {canExportPdfA4 ? (
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span>{isExportingPdf ? 'Menyusun...' : canExportPdfA4 ? 'PDF' : 'PDF · Pro'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportPdfSheet(true)}
                disabled={validItems.length === 0 || isExportingPdf}
                className="btn btn-sm h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
              >
                {canExportDirectPrint ? (
                  <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span>{canExportDirectPrint ? 'Cetak' : 'Cetak · Pro'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportSvgSheet}
                disabled={validItems.length === 0}
                className="btn btn-sm h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
              >
                {canExportSvg ? (
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span>{canExportSvg ? 'Lembar SVG' : 'SVG · Pro'}</span>
              </button>

              {/* Format toggle + Primary ZIP Download CTA */}
              <div className="inline-flex items-center gap-1.5">
                <div className="ui-well inline-flex p-0.5 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setZipFormat('png')}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer ${
                      zipFormat === 'png' ? 'ui-seg-active' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => setZipFormat('svg')}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer ${
                      zipFormat === 'svg' ? 'ui-seg-active' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    SVG
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleExportZip}
                  disabled={validItems.length === 0 || isExportingZip}
                  className="btn btn-sm h-10 min-h-0 px-3.5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
                >
                  {canExportZip ? (
                    <Archive className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {isExportingZip
                      ? 'Mengemas ZIP...'
                      : canExportZip
                        ? `Unduh ZIP (${validItems.length})`
                        : 'ZIP · Pro'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {batchMode === 'vcard' ? (
        canBatchVcard ? (
          <VCardBatchWorkspace
            studioConfig={baseConfig}
            pngScale={pngScale}
            onOpenConfigInStudio={onOpenConfigInStudio}
            hasFeature={hasFeature}
            onRequirePremium={onRequirePremium}
            onNotify={onNotify}
          />
        ) : (
          <div className="ui-panel rounded-3xl p-8 sm:p-10 text-center max-w-xl mx-auto space-y-4 animate-fade-in">
            <div className="w-12 h-12 rounded-2xl ui-well flex items-center justify-center mx-auto">
              {vcardDecision === 'login_required' ? (
                <Lock className="w-6 h-6 text-[var(--accent-readable)]" aria-hidden="true" />
              ) : (
                <Crown className="w-6 h-6 text-[var(--accent-readable)]" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                {vcardDecision === 'login_required'
                  ? 'Generator Kartu Nama Massal (vCard) Memerlukan Login'
                  : 'Generator Kartu Nama Massal (vCard) Termasuk Paket Premium'}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                Buat ratusan QR vCard 3.0 &amp; ID Card karyawan sekaligus dengan impor CSV, file kontak .vcf, PDF A4, dan unduhan arsip ZIP.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRequirePremium('batch_vcard')}
              className="btn h-11 min-h-0 px-5 text-sm rounded-xl ui-btn ui-btn-primary"
            >
              {vcardDecision === 'login_required' ? (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Masuk / Daftar Gratis</span>
                </>
              ) : (
                <>
                  <Crown className="w-4 h-4" aria-hidden="true" />
                  <span>Lihat Paket Premium</span>
                </>
              )}
            </button>
          </div>
        )
      ) : !canBatchGeneral ? (
        <div className="ui-panel rounded-3xl p-8 sm:p-10 text-center max-w-xl mx-auto space-y-4 animate-fade-in">
          <div className="w-12 h-12 rounded-2xl ui-well flex items-center justify-center mx-auto">
            {batchGeneralDecision === 'login_required' ? (
              <Lock className="w-6 h-6 text-[var(--accent-readable)]" aria-hidden="true" />
            ) : (
              <Crown className="w-6 h-6 text-[var(--accent-readable)]" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {batchGeneralDecision === 'login_required'
                ? 'Generator Massal & Impor CSV Memerlukan Login'
                : 'Generator Massal & Impor CSV Termasuk Paket Premium'}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
              Impor daftar kode CSV hingga 80 baris sekaligus, buat label produk massal, dan ekspor serentak ke ZIP, SVG Sheet, atau PDF A4.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRequirePremium('batch_generator')}
            className="btn h-11 min-h-0 px-5 text-sm rounded-xl ui-btn ui-btn-primary"
          >
            {batchGeneralDecision === 'login_required' ? (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Masuk / Daftar Gratis</span>
              </>
            ) : (
              <>
                <Crown className="w-4 h-4" aria-hidden="true" />
                <span>Lihat Paket Premium</span>
              </>
            )}
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Input & CSV Importer Panel */}
        <div className="lg:col-span-4 ui-panel rounded-2xl p-4 sm:p-5 space-y-3.5 animate-fade-in-delay-1">
          {/* CSV Import Actions */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Impor CSV</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-ghost border ui-divider"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Contoh CSV</span>
            </button>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label
              htmlFor="batch-textarea"
              className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]"
            >
              Daftar Kode (maks. 80 baris)
            </label>
            <button
              type="button"
              onClick={handleFillSamples}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Isi 6 Contoh</span>
            </button>
          </div>

          <textarea
            id="batch-textarea"
            rows={10}
            value={rawLines}
            onChange={(e) => setRawLines(e.target.value)}
            placeholder={`${activeSymbology.sampleValue}\natau format CSV: kode, nama produk, Rp 50.000`}
            spellCheck={false}
            className="w-full p-3 font-mono text-base sm:text-xs leading-relaxed rounded-xl ui-input"
          />

          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Tip: Anda dapat memasukkan 1 kode per baris atau format CSV{' '}
            <span className="font-mono">kode, nama, harga</span> untuk otomatis mengisi mode Label Produk.
          </p>

          <div className="pt-3 border-t ui-divider flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] tabular-nums">
            <span>
              {validItems.length} valid · {parsedItems.length - validItems.length} tidak valid
            </span>
            <span>
              {activeSymbology.name} · {baseConfig.useGradient ? 'Gradasi' : baseConfig.lineColor}
            </span>
          </div>
        </div>

        {/* Right Preview Grid */}
        <div className="lg:col-span-8 animate-fade-in-delay-2">
          {parsedItems.length === 0 ? (
            <div className="ui-panel rounded-2xl p-10 text-center">
              <Layers className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-3" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Belum ada kode dalam antrean
              </h2>
              <p className="mt-1 text-sm text-[var(--text-muted)] max-w-sm mx-auto">
                Impor file CSV, tempel daftar kode di panel kiri, atau buat 6 kode contoh otomatis.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="btn btn-sm h-10 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-secondary"
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  <span>Impor File CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleFillSamples}
                  className="btn btn-sm h-10 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-primary"
                >
                  <Shuffle className="w-4 h-4" aria-hidden="true" />
                  <span>Buat 6 Kode Contoh</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {parsedItems.map((item) => (
                <div
                  key={item.key}
                  className="ui-panel rounded-2xl overflow-hidden flex flex-col"
                >
                  <div
                    className={`p-4 sm:p-5 min-h-[148px] flex items-center justify-center ${
                      baseConfig.transparentBg ? 'stage-checkerboard' : 'stage-dotgrid'
                    }`}
                  >
                    {item.valid ? (
                      <BarcodeSvg
                        config={item.config}
                        className="block max-w-full max-h-[140px] w-auto h-auto"
                      />
                    ) : (
                      <p className="text-xs text-red-500 text-center max-w-[220px] leading-relaxed">
                        {item.error}
                      </p>
                    )}
                  </div>

                  <div className="px-4 py-3 border-t ui-divider flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenItemInStudio(item.value)}
                        className="block font-mono text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors truncate text-left cursor-pointer max-w-full"
                        title="Buka di Studio"
                      >
                        {item.value}
                      </button>
                      {item.productName && (
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {item.productName}
                          {item.productPrice ? ` · ${item.productPrice}` : ''}
                        </p>
                      )}
                    </div>

                    {item.valid && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!canExportPng) {
                              onRequirePremium('export_png');
                              return;
                            }
                            const ok = await exportBarcodeAsPng(item.config, effectivePngScale);
                            if (ok) onNotify(`PNG ${effectivePngScale}× ${item.value} diunduh.`, 'success');
                          }}
                          className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-ghost"
                        >
                          {canExportPng ? (
                            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                          )}
                          <span>PNG</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!canExportSvg) {
                              onRequirePremium('export_svg');
                              return;
                            }
                            const ok = exportBarcodeAsSvg(item.config);
                            if (ok) onNotify(`SVG ${item.value} diunduh.`, 'success');
                          }}
                          className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-ghost"
                        >
                          {canExportSvg ? (
                            <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                          )}
                          <span>SVG</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
