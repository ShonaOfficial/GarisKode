import { useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  ChevronDown,
  ChevronUp,
  Contact,
  CopyPlus,
  Download,
  FileCode2,
  FileSpreadsheet,
  Image as ImageIcon,
  Lock,
  Plus,
  Printer,
  QrCode,
  ScanBarcode,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import type { BarcodeConfig, FeatureKey, PngScale } from '../types/barcode';
import {
  exportBarcodeAsPng,
  exportBarcodeAsSvg,
  generateBarcodeSvgString,
  renderBarcodeToPngBlob,
  triggerDownload,
} from '../utils/barcodeEngine';
import { exportStickerSheetPdf } from '../utils/pdfSheetExporter';
import {
  VCARD_BATCH_PRESETS,
  buildVCardCardConfig,
  buildVCardPayload,
  buildVCardSampleCsv,
  createVCardContactId,
  instantiatePresetContacts,
  parseVCardCsvText,
  type VCardBatchCodeKind,
  type VCardBatchPreset,
  type VCardContact,
} from '../utils/vcardBatchPresets';
import { BarcodeSvg } from './BarcodeSvg';

interface VCardBatchWorkspaceProps {
  studioConfig: BarcodeConfig;
  pngScale: PngScale;
  onOpenConfigInStudio: (config: BarcodeConfig) => void;
  hasFeature: (key: FeatureKey) => boolean;
  onRequirePremium: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function sanitizeFileSlug(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'kontak'
  );
}

export function VCardBatchWorkspace({
  studioConfig,
  pngScale,
  onOpenConfigInStudio,
  hasFeature,
  onRequirePremium,
  onNotify,
}: VCardBatchWorkspaceProps) {
  const canBatchVcard = hasFeature('batch_vcard');
  const canExportPng = hasFeature('export_png');
  const canExportPngHd = hasFeature('export_png_hd');
  const canExportSvg = hasFeature('export_svg');
  const canExportPdfA4 = hasFeature('export_pdf_a4');
  const canExportZip = hasFeature('export_zip');
  const effectivePngScale: PngScale = !canExportPngHd && pngScale > 1 ? 1 : pngScale;
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(VCARD_BATCH_PRESETS[0].id);
  const [codeKind, setCodeKind] = useState<VCardBatchCodeKind>(VCARD_BATCH_PRESETS[0].codeKind);
  const [useStudioStyle, setUseStudioStyle] = useState<boolean>(false);
  const [includeVcfInZip, setIncludeVcfInZip] = useState<boolean>(true);
  const [zipFormat, setZipFormat] = useState<'png' | 'svg'>('png');
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const [contacts, setContacts] = useState<VCardContact[]>(() =>
    instantiatePresetContacts(VCARD_BATCH_PRESETS[0])
  );
  const [expandedId, setExpandedId] = useState<string | null>(() => null);

  const activePreset = useMemo<VCardBatchPreset>(
    () => VCARD_BATCH_PRESETS.find((p) => p.id === selectedPresetId) ?? VCARD_BATCH_PRESETS[0],
    [selectedPresetId]
  );

  const renderedCards = useMemo(() => {
    return contacts.slice(0, 80).map((contact, idx) => {
      const config = buildVCardCardConfig(contact, idx, {
        codeKind,
        preset: activePreset,
        useStudioStyle,
        studioConfig,
      });
      const check = generateBarcodeSvgString(config);
      const vcfPayload = buildVCardPayload(contact);
      return {
        contact,
        config,
        vcfPayload,
        valid: check.valid,
        error: check.error,
        width: check.width,
        height: check.height,
      };
    });
  }, [contacts, codeKind, activePreset, useStudioStyle, studioConfig]);

  const validCards = useMemo(() => renderedCards.filter((c) => c.valid), [renderedCards]);

  const handleApplyPreset = (preset: VCardBatchPreset) => {
    const nextContacts = instantiatePresetContacts(preset);
    setSelectedPresetId(preset.id);
    setCodeKind(preset.codeKind);
    setUseStudioStyle(false);
    setContacts(nextContacts);
    setExpandedId(null);
    onNotify(
      `Templat "${preset.name}" dimuat (${nextContacts.length} kartu siap cetak).`,
      'success'
    );
  };

  const handleAddContact = () => {
    if (contacts.length >= 80) {
      onNotify('Maksimal 80 kontak per batch agar proses ekspor tetap cepat.', 'error');
      return;
    }
    const nextNum = contacts.length + 1;
    const newContact: VCardContact = {
      id: createVCardContactId(),
      fullName: `Anggota Tim ${nextNum}`,
      title: 'Staf Profesional',
      organization: contacts[0]?.organization || 'Perusahaan Anda',
      phone: `+628120000${String(nextNum).padStart(4, '0')}`,
      email: `anggota${nextNum}@perusahaan.id`,
      website: contacts[0]?.website || 'https://perusahaan.id',
      address: contacts[0]?.address || 'Jakarta',
      employeeId: `ID-${String(nextNum).padStart(3, '0')}`,
    };
    setContacts((prev) => [newContact, ...prev]);
    setExpandedId(newContact.id);
  };

  const handleDuplicateContact = (contact: VCardContact) => {
    if (contacts.length >= 80) {
      onNotify('Batas maksimal 80 kontak tercapai.', 'error');
      return;
    }
    const copy: VCardContact = {
      ...contact,
      id: createVCardContactId(),
      fullName: `${contact.fullName} (Salinan)`,
      employeeId: contact.employeeId ? `${contact.employeeId}-B` : '',
    };
    setContacts((prev) => {
      const idx = prev.findIndex((c) => c.id === contact.id);
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setExpandedId(copy.id);
  };

  const handleUpdateContact = (id: string, patch: Partial<VCardContact>) => {
    setContacts((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleRemoveContact = (id: string) => {
    setContacts((prev) => prev.filter((c) => c.id !== id));
    if (expandedId === id) setExpandedId(null);
  };

  const handleImportVCardCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const imported = parseVCardCsvText(text);
      if (imported.length === 0) {
        onNotify(
          'Format CSV tidak dikenali. Gunakan kolom: nama, jabatan, perusahaan, telepon, email.',
          'error'
        );
        return;
      }
      setContacts(imported);
      setExpandedId(null);
      onNotify(`${imported.length} kontak kartu nama diimpor dari ${file.name}.`, 'success');
    };
    reader.onerror = () => onNotify('Gagal membaca file CSV kontak.', 'error');
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    const csv = buildVCardSampleCsv(
      contacts.length > 0 ? contacts : instantiatePresetContacts(activePreset)
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    triggerDownload(blob, `templat_vcard_${activePreset.id}.csv`);
    onNotify('Templat CSV kontak vCard berhasil diunduh.', 'success');
  };

  const handleDownloadSingleVcf = (contact: VCardContact, vcfPayload: string) => {
    if (!canBatchVcard) {
      onRequirePremium('batch_vcard');
      return;
    }
    const blob = new Blob([vcfPayload], { type: 'text/vcard;charset=utf-8' });
    triggerDownload(blob, `${sanitizeFileSlug(contact.fullName)}.vcf`);
    onNotify(`File kontak ${contact.fullName}.vcf diunduh.`, 'success');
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
    if (validCards.length === 0) {
      onNotify('Tambahkan minimal satu kontak valid terlebih dahulu.', 'error');
      return;
    }

    setIsExportingZip(true);
    try {
      const zip = new JSZip();
      const folderName = codeKind === 'qr-vcard' ? 'kartu_nama_qr_vcard' : 'kartu_id_barcode';
      const folder = zip.folder(folderName);
      const vcfFolder = includeVcfInZip ? zip.folder('file_kontak_vcf') : null;
      const manifest = ['no,nama,jabatan,perusahaan,telepon,email,id_kartu,file_kode'];

      for (let i = 0; i < validCards.length; i++) {
        const card = validCards[i];
        const prefix = String(i + 1).padStart(2, '0');
        const slug = sanitizeFileSlug(card.contact.fullName);
        let codeFileName = '';

        if (zipFormat === 'svg') {
          const res = generateBarcodeSvgString(card.config);
          if (res.valid && res.svgString) {
            codeFileName = `${prefix}_${slug}.svg`;
            folder?.file(codeFileName, res.svgString);
          }
        } else {
          const blob = await renderBarcodeToPngBlob(card.config, effectivePngScale);
          if (blob) {
            codeFileName = `${prefix}_${slug}_${effectivePngScale}x.png`;
            folder?.file(codeFileName, blob);
          }
        }

        if (vcfFolder) {
          vcfFolder.file(`${prefix}_${slug}.vcf`, card.vcfPayload);
        }

        const safe = (v: string) => `"${v.replace(/"/g, '""')}"`;
        manifest.push(
          [
            i + 1,
            safe(card.contact.fullName),
            safe(card.contact.title),
            safe(card.contact.organization),
            safe(card.contact.phone),
            safe(card.contact.email),
            safe(card.contact.employeeId),
            safe(codeFileName),
          ].join(',')
        );
      }

      zip.file('daftar_kontak.csv', manifest.join('\n'));
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerDownload(
        zipBlob,
        `gariskode_${activePreset.id}_${validCards.length}kartu_${zipFormat}.zip`
      );
      onNotify(
        `Arsip ZIP (${validCards.length} kartu ${zipFormat.toUpperCase()}${includeVcfInZip ? ' + file .vcf' : ''}) berhasil diunduh.`,
        'success'
      );
    } catch {
      onNotify('Gagal membuat arsip ZIP kartu nama.', 'error');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleExportPdf = async () => {
    if (!canExportPdfA4) {
      onRequirePremium('export_pdf_a4');
      return;
    }
    if (validCards.length === 0) {
      onNotify('Tambahkan minimal satu kontak valid untuk dicetak ke PDF.', 'error');
      return;
    }
    setIsExportingPdf(true);
    const ok = await exportStickerSheetPdf(
      validCards.map((c) => c.config),
      {
        columns: 2,
        showCutGuides: true,
        sheetTitle: `GarisKode · ${activePreset.name} (${validCards.length} Kartu)`,
      },
      `gariskode_vcard_${activePreset.id}_${validCards.length}kartu_a4.pdf`
    );
    setIsExportingPdf(false);
    if (ok) {
      onNotify(`Lembar cetak PDF A4 (${validCards.length} kartu nama) berhasil diunduh.`, 'success');
    } else {
      onNotify('Gagal mengekspor PDF A4.', 'error');
    }
  };

  const handleExportSvgSheet = () => {
    if (!canExportSvg) {
      onRequirePremium('export_svg');
      return;
    }
    if (validCards.length === 0) {
      onNotify('Tidak ada kartu valid untuk diekspor.', 'error');
      return;
    }

    const cols = Math.min(2, validCards.length);
    const cellGap = 28;
    const outerPad = 32;
    const maxW = Math.max(...validCards.map((i) => i.width), 280);
    const maxH = Math.max(...validCards.map((i) => i.height), 220);
    const rows = Math.ceil(validCards.length / cols);

    const totalW = outerPad * 2 + cols * maxW + (cols - 1) * cellGap;
    const totalH = outerPad * 2 + rows * maxH + (rows - 1) * cellGap;

    const fragments: string[] = [];
    validCards.forEach((item, idx) => {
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

    const sheetSvg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">\n<rect width="100%" height="100%" fill="#FFFFFF" />\n${fragments.join('\n')}\n</svg>`;
    const blob = new Blob([sheetSvg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `gariskode_vcard_${activePreset.id}_${validCards.length}kartu.svg`);
    onNotify(`Lembar cetak SVG (${validCards.length} kartu) berhasil diunduh.`, 'success');
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        onChange={handleImportVCardCsv}
        className="hidden"
      />

      {/* Instant Preset Templates Strip */}
      <section aria-label="Templat preset batch kartu nama dan vCard">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <div>
            <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Templat Preset Instan Kartu Nama & vCard
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Pilih 1 templat untuk langsung mengisi format kode, gaya kartu, dan contoh daftar tim siap edit.
            </p>
          </div>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {VCARD_BATCH_PRESETS.length} templat siap pakai
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {VCARD_BATCH_PRESETS.map((preset) => {
            const isSelected = preset.id === activePreset.id;
            const swatchBg = preset.secondaryHex
              ? `linear-gradient(135deg, ${preset.accentHex}, ${preset.secondaryHex})`
              : preset.accentHex;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyPreset(preset)}
                className={`text-left p-3.5 rounded-2xl transition-all duration-200 cursor-pointer flex flex-col justify-between gap-2.5 min-h-[104px] ${
                  isSelected
                    ? 'ui-panel ring-2 ring-[var(--accent)]'
                    : 'ui-panel hover:translate-y-[-1px]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center text-white shadow-xs"
                    style={{ background: swatchBg }}
                    aria-hidden="true"
                  >
                    {preset.codeKind === 'qr-vcard' ? (
                      <QrCode className="w-4 h-4" />
                    ) : (
                      <ScanBarcode className="w-4 h-4" />
                    )}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                    {preset.contacts.length} contoh
                  </span>
                </div>

                <div>
                  <p className="text-xs sm:text-[13px] font-bold text-[var(--text-primary)] leading-snug">
                    {preset.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                    {preset.formatLabel}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Batch Toolbar: Code Mode, Style Source & Mass Export */}
      <div className="ui-panel rounded-2xl p-3.5 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* QR vCard vs 1D Barcode ID toggle */}
          <div
            role="group"
            aria-label="Jenis kode kartu nama"
            className="ui-well inline-flex p-1 rounded-xl"
          >
            <button
              type="button"
              onClick={() => setCodeKind('qr-vcard')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                codeKind === 'qr-vcard'
                  ? 'ui-seg-active'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>QR vCard 3.0</span>
            </button>
            <button
              type="button"
              onClick={() => setCodeKind('barcode-id')}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                codeKind === 'barcode-id'
                  ? 'ui-seg-active'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ScanBarcode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Barcode 1D ID</span>
            </button>
          </div>

          {/* Preset Style vs Custom Studio Style */}
          <div
            role="group"
            aria-label="Sumber tampilan kartu"
            className="ui-well inline-flex p-1 rounded-xl"
          >
            <button
              type="button"
              onClick={() => setUseStudioStyle(false)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                !useStudioStyle
                  ? 'ui-seg-active'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Gaya Templat
            </button>
            <button
              type="button"
              onClick={() => setUseStudioStyle(true)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                useStudioStyle
                  ? 'ui-seg-active'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Gaya Studio
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none pl-1">
            <input
              type="checkbox"
              checked={includeVcfInZip}
              onChange={(e) => setIncludeVcfInZip(e.target.checked)}
              className="checkbox checkbox-xs rounded"
            />
            <span>Sertakan file .vcf di ZIP</span>
          </label>
        </div>

        {/* Mass Export Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={validCards.length === 0 || isExportingPdf}
            className="btn btn-sm h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
          >
            {canExportPdfA4 ? (
              <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            )}
            <span>
              {isExportingPdf ? 'Menyusun PDF...' : canExportPdfA4 ? 'PDF A4' : 'PDF A4 · Pro'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportSvgSheet}
            disabled={validCards.length === 0}
            className="btn btn-sm h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
          >
            {canExportSvg ? (
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            )}
            <span>{canExportSvg ? 'Lembar SVG' : 'SVG · Pro'}</span>
          </button>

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
              disabled={validCards.length === 0 || isExportingZip}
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
                    ? `Unduh ZIP (${validCards.length})`
                    : 'ZIP · Pro'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Left Contact List & Editor / Right Live Business Card Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Contact Manager Panel */}
        <div className="lg:col-span-5 ui-panel rounded-2xl p-4 sm:p-5 space-y-4">
          {/* CSV Import / Template / Add Contact Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
            >
              <Upload className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
              <span>Impor CSV</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-ghost border ui-divider"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Contoh CSV</span>
            </button>
            <button
              type="button"
              onClick={handleAddContact}
              className="col-span-2 sm:col-span-1 btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Tambah</span>
            </button>
          </div>

          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] pt-1 border-t ui-divider">
            <span className="font-semibold text-[var(--text-primary)]">
              Daftar Kontak ({contacts.length}/80)
            </span>
            <span>Klik baris untuk ubah data</span>
          </div>

          {contacts.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <UserPlus className="w-7 h-7 text-[var(--text-muted)] mx-auto" aria-hidden="true" />
              <p className="text-xs text-[var(--text-muted)] max-w-xs mx-auto">
                Belum ada kontak. Pilih salah satu templat preset di atas, impor CSV, atau tambahkan kontak baru.
              </p>
              <button
                type="button"
                onClick={handleAddContact}
                className="btn btn-sm h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tambah Kontak Pertama</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2 max-h-[640px] overflow-y-auto pr-0.5">
              {contacts.map((contact, idx) => {
                const isOpen = expandedId === contact.id;
                return (
                  <div
                    key={contact.id}
                    className="rounded-xl border ui-divider overflow-hidden transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : contact.id)}
                        className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
                      >
                        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0 w-5">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                            {contact.fullName || 'Tanpa Nama'}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            {[contact.title, contact.organization].filter(Boolean).join(' · ') ||
                              contact.phone ||
                              'Lengkapi detail kontak'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDuplicateContact(contact)}
                          className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          title="Duplikat kontak"
                          aria-label={`Duplikat ${contact.fullName}`}
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveContact(contact.id)}
                          className="p-2 rounded-lg text-[var(--text-muted)] hover:text-red-500 transition-colors cursor-pointer"
                          title="Hapus kontak"
                          aria-label={`Hapus ${contact.fullName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : contact.id)}
                          className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          aria-expanded={isOpen}
                          aria-label="Buka editor kontak"
                        >
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="px-3 pb-3.5 pt-2 border-t ui-divider space-y-2.5 animate-fade-in">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              Nama Lengkap
                            </label>
                            <input
                              type="text"
                              value={contact.fullName}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { fullName: e.target.value })
                              }
                              placeholder="Raka Pratama"
                              className="w-full min-h-[38px] px-2.5 py-1.5 text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              ID Kartu / Kode Pegawai
                            </label>
                            <input
                              type="text"
                              value={contact.employeeId}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { employeeId: e.target.value })
                              }
                              placeholder="EMP-2026-001"
                              className="w-full min-h-[38px] px-2.5 py-1.5 font-mono text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              Jabatan / Peran
                            </label>
                            <input
                              type="text"
                              value={contact.title}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { title: e.target.value })
                              }
                              placeholder="Direktur Produk"
                              className="w-full min-h-[38px] px-2.5 py-1.5 text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              Perusahaan / Instansi
                            </label>
                            <input
                              type="text"
                              value={contact.organization}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { organization: e.target.value })
                              }
                              placeholder="PT Nusantara Digital"
                              className="w-full min-h-[38px] px-2.5 py-1.5 text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              Telepon / WhatsApp
                            </label>
                            <input
                              type="tel"
                              value={contact.phone}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { phone: e.target.value })
                              }
                              placeholder="+6281234567890"
                              className="w-full min-h-[38px] px-2.5 py-1.5 font-mono text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              Email
                            </label>
                            <input
                              type="email"
                              value={contact.email}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { email: e.target.value })
                              }
                              placeholder="nama@perusahaan.id"
                              className="w-full min-h-[38px] px-2.5 py-1.5 text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              Website / Portofolio
                            </label>
                            <input
                              type="url"
                              value={contact.website}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { website: e.target.value })
                              }
                              placeholder="https://perusahaan.id"
                              className="w-full min-h-[38px] px-2.5 py-1.5 text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                              Kota / Alamat Singkat
                            </label>
                            <input
                              type="text"
                              value={contact.address}
                              onChange={(e) =>
                                handleUpdateContact(contact.id, { address: e.target.value })
                              }
                              placeholder="Jakarta Selatan"
                              className="w-full min-h-[38px] px-2.5 py-1.5 text-sm sm:text-xs rounded-lg ui-input"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed pt-1 border-t ui-divider">
            Kolom CSV yang didukung:{' '}
            <span className="font-mono">
              nama, jabatan, perusahaan, telepon, email, website, alamat, id_kartu
            </span>
            . Pemindaian QR vCard langsung menawarkan simpan kontak otomatis di Android & iOS.
          </p>
        </div>

        {/* Right Live Preview Grid */}
        <div className="lg:col-span-7">
          {renderedCards.length === 0 ? (
            <div className="ui-panel rounded-2xl p-10 text-center">
              <Contact className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-3" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Belum ada kartu nama dalam antrean
              </h3>
              <p className="mt-1 text-sm text-[var(--text-muted)] max-w-sm mx-auto">
                Pilih salah satu templat preset di atas atau impor file CSV kontak untuk membuat kartu nama digital secara massal.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {renderedCards.map(({ contact, config, vcfPayload, valid, error }) => (
                <div
                  key={contact.id}
                  className="ui-panel rounded-2xl overflow-hidden flex flex-col"
                >
                  <div
                    className={`p-4 sm:p-5 min-h-[190px] flex items-center justify-center ${
                      config.transparentBg ? 'stage-checkerboard' : 'stage-dotgrid'
                    }`}
                  >
                    {valid ? (
                      <BarcodeSvg
                        config={config}
                        className="block max-w-full max-h-[210px] w-auto h-auto"
                      />
                    ) : (
                      <p className="text-xs text-red-500 text-center max-w-[220px] leading-relaxed">
                        {error}
                      </p>
                    )}
                  </div>

                  <div className="px-4 py-3 border-t ui-divider space-y-2.5">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenConfigInStudio(config)}
                        className="block text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors truncate text-left cursor-pointer max-w-full"
                        title="Buka dan ubah kartu ini di Studio"
                      >
                        {contact.fullName || 'Tanpa Nama'}
                      </button>
                      <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {[contact.title, contact.organization].filter(Boolean).join(' · ') ||
                          'Kartu Nama Digital'}
                      </p>
                      {(contact.phone || contact.email) && (
                        <p className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5 tabular-nums">
                          {[contact.phone, contact.email].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>

                    {valid && (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t ui-divider">
                        <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                          {codeKind === 'qr-vcard' ? 'vCard 3.0' : config.value}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!canExportPng) {
                                onRequirePremium('export_png');
                                return;
                              }
                              const ok = await exportBarcodeAsPng(config, effectivePngScale);
                              if (ok) onNotify(`PNG ${effectivePngScale}× ${contact.fullName} diunduh.`, 'success');
                            }}
                            className="btn btn-xs h-8 min-h-0 px-2 text-xs rounded-lg ui-btn ui-btn-ghost"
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
                              const ok = exportBarcodeAsSvg(config);
                              if (ok) onNotify(`SVG ${contact.fullName} diunduh.`, 'success');
                            }}
                            className="btn btn-xs h-8 min-h-0 px-2 text-xs rounded-lg ui-btn ui-btn-ghost"
                          >
                            {canExportSvg ? (
                              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                            )}
                            <span>SVG</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadSingleVcf(contact, vcfPayload)}
                            className="btn btn-xs h-8 min-h-0 px-2 text-xs rounded-lg ui-btn ui-btn-ghost"
                            title="Unduh file kontak .vcf standar"
                          >
                            <Contact className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>VCF</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
