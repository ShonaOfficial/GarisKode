import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Contrast,
  Download,
  Lock,
  Printer,
  Ruler,
  Sparkles,
  Tag,
} from 'lucide-react';
import type { BarcodeConfig, FeatureKey } from '../types/barcode';
import type { FeatureAccessDecision } from '../utils/featureAccess';
import { BarcodeSvg } from './BarcodeSvg';

type ThermalStickerSizeId = 'thermal-50x30' | 'thermal-40x25';
type ThermalPreviewScale = 1 | 1.5 | 2;

interface ThermalSizeMeta {
  id: ThermalStickerSizeId;
  label: string;
  widthMm: number;
  heightMm: number;
  padMm: number;
  useCase: string;
}

const THERMAL_SIZES: Record<ThermalStickerSizeId, ThermalSizeMeta> = {
  'thermal-50x30': {
    id: 'thermal-50x30',
    label: '50 × 30 mm',
    widthMm: 50,
    heightMm: 30,
    padMm: 2.2,
    useCase: 'Standar label produk, rak & kemasan UMKM',
  },
  'thermal-40x25': {
    id: 'thermal-40x25',
    label: '40 × 25 mm',
    widthMm: 40,
    heightMm: 25,
    padMm: 1.8,
    useCase: 'Label barcode SKU mini, harga & apotek',
  },
};

const COPY_OPTIONS = [1, 2, 5, 10, 20] as const;
const ZOOM_OPTIONS: ThermalPreviewScale[] = [1, 1.5, 2];

// 1 mm at 96 CSS DPI ≈ 3.7795 px (we use 3.8 px as clean base physical-scale ratio)
const BASE_PX_PER_MM = 3.8;

interface ThermalLabelPreviewSectionProps {
  config: BarcodeConfig;
  isValid: boolean;
  isExportingPdf: boolean;
  isAuthLoading: boolean;
  hasFeature: (key: FeatureKey) => boolean;
  getFeatureDecision?: (key: FeatureKey) => FeatureAccessDecision;
  onRequirePremium: (key: FeatureKey) => void;
  onExportThermalPdf: (copies: number, preset: ThermalStickerSizeId, directPrint: boolean) => void;
}

export function ThermalLabelPreviewSection({
  config,
  isValid,
  isExportingPdf,
  isAuthLoading,
  hasFeature,
  getFeatureDecision,
  onRequirePremium,
  onExportThermalPdf,
}: ThermalLabelPreviewSectionProps) {
  const [selectedSize, setSelectedSize] = useState<ThermalStickerSizeId>('thermal-50x30');
  const [copies, setCopies] = useState<number>(2);
  const [previewScale, setPreviewScale] = useState<ThermalPreviewScale>(1.5);
  const [showMarginGuide, setShowMarginGuide] = useState(true);
  const [simulateMonoThermal, setSimulateMonoThermal] = useState(false);

  const previewAllowed = hasFeature('studio_thermal_preview');
  const previewDecision: FeatureAccessDecision = getFeatureDecision
    ? getFeatureDecision('studio_thermal_preview')
    : previewAllowed
      ? 'allowed'
      : 'premium_required';

  const canExportPdf = hasFeature('export_pdf_a4');
  const canDirectPrint = hasFeature('export_direct_print');
  const meta = THERMAL_SIZES[selectedSize];

  const pxPerMm = BASE_PX_PER_MM * previewScale;
  const labelWidthPx = Math.round(meta.widthMm * pxPerMm);
  const labelHeightPx = Math.round(meta.heightMm * pxPerMm);
  const padPx = Math.max(4, Math.round(meta.padMm * pxPerMm));

  const visibleCount = Math.min(copies, 4);
  const remainingCopies = Math.max(0, copies - visibleCount);

  const printableAreaMm = useMemo(() => {
    const innerW = (meta.widthMm - meta.padMm * 2).toFixed(1);
    const innerH = (meta.heightMm - meta.padMm * 2).toFixed(1);
    return `${innerW} × ${innerH} mm`;
  }, [meta.heightMm, meta.padMm, meta.widthMm]);

  const densityWarning = useMemo(() => {
    if (!isValid) return null;
    if (selectedSize === 'thermal-40x25') {
      if (config.format === 'QRCODE' && config.value.trim().length > 90) {
        return 'Payload QR cukup padat untuk 40×25 mm — gunakan QR Dinamis atau teks ringkas agar mudah dipindai.';
      }
      if (config.format !== 'QRCODE' && config.value.trim().length > 18) {
        return 'Kode 1D cukup panjang untuk lebar 40 mm — pertimbangkan ukuran 50×30 mm atau kecilkan lebar batang.';
      }
    }
    return null;
  }, [config.format, config.value, isValid, selectedSize]);

  return (
    <section
      aria-labelledby="thermal-preview-heading"
      className="mt-5 sm:mt-6 ui-panel rounded-2xl overflow-hidden animate-fade-in-delay-2"
    >
      {/* Header bar */}
      <div className="px-4 sm:px-6 py-4 border-b ui-divider flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--accent-readable)] mb-1">
            <Tag className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Pratinjau Cetak Label Stiker Thermal</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">50×30 &amp; 40×25 mm</span>
          </div>
          <h2
            id="thermal-preview-heading"
            className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]"
          >
            Simulasi Gulungan Stiker Thermal Presisi
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {meta.useCase} · Area cetak aman {printableAreaMm}
          </p>
        </div>

        {/* Size Switcher + Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Pilih ukuran label stiker thermal"
            className="ui-well inline-flex items-center p-1 rounded-xl gap-1"
          >
            {(['thermal-50x30', 'thermal-40x25'] as ThermalStickerSizeId[]).map((sizeId) => {
              const item = THERMAL_SIZES[sizeId];
              const active = selectedSize === sizeId;
              return (
                <button
                  key={sizeId}
                  type="button"
                  onClick={() => setSelectedSize(sizeId)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Skala tampilan label"
            className="ui-well hidden sm:inline-flex items-center p-1 rounded-xl gap-0.5"
          >
            {ZOOM_OPTIONS.map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setPreviewScale(z)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                  previewScale === z
                    ? 'ui-seg-active'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {Math.round(z * 100)}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Body */}
      {isAuthLoading ? (
        <div className="p-6 space-y-4">
          <div className="h-4 w-48 rounded-lg bg-[var(--well-bg)] animate-pulse" />
          <div className="h-44 rounded-2xl bg-[var(--well-bg)] animate-pulse" />
        </div>
      ) : !previewAllowed ? (
        <div className="p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-xl">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <Lock className="w-4 h-4 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
              <span>
                {previewDecision === 'login_required'
                  ? 'Pratinjau Stiker Thermal memerlukan akun terdaftar'
                  : 'Pratinjau Cetak Stiker Thermal khusus pengguna Premium'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              {previewDecision === 'login_required'
                ? 'Masuk atau daftar akun gratis untuk membuka simulasi ukuran stiker thermal 50×30 mm dan 40×25 mm langsung di Studio.'
                : 'Aktifkan paket Premium untuk mensimulasikan tata letak label thermal 50×30 mm & 40×25 mm serta mencetaknya ke printer roll.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRequirePremium('studio_thermal_preview')}
            className="btn btn-sm h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary whitespace-nowrap shrink-0"
          >
            {previewDecision === 'login_required' ? (
              <>
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Masuk / Daftar Gratis</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Buka Paket Premium</span>
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-4">
          {/* Toolbar: Copies + Visual Helpers + Actions */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                  Jumlah Cetak:
                </span>
                <div
                  role="group"
                  aria-label="Jumlah salinan label thermal"
                  className="ui-well inline-flex items-center p-0.5 rounded-xl gap-0.5"
                >
                  {COPY_OPTIONS.map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      onClick={() => setCopies(qty)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer tabular-nums whitespace-nowrap shrink-0 ${
                        copies === qty
                          ? 'ui-seg-active'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {qty}×
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowMarginGuide((v) => !v)}
                className={`btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-xl ui-btn whitespace-nowrap shrink-0 ${
                  showMarginGuide ? 'ui-btn-primary' : 'ui-btn-secondary'
                }`}
              >
                <Ruler className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Panduan Margin</span>
              </button>

              <button
                type="button"
                onClick={() => setSimulateMonoThermal((v) => !v)}
                title="Simulasi cetak monokrom hitam-putih printer thermal"
                className={`btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-xl ui-btn whitespace-nowrap shrink-0 ${
                  simulateMonoThermal ? 'ui-btn-primary' : 'ui-btn-secondary'
                }`}
              >
                <Contrast className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Mode Thermal B/W</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={!isValid || isExportingPdf}
                onClick={() => {
                  if (!canExportPdf) {
                    onRequirePremium('export_pdf_a4');
                    return;
                  }
                  onExportThermalPdf(copies, selectedSize, false);
                }}
                className="btn btn-sm h-10 min-h-0 px-3.5 text-xs font-semibold rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
              >
                {canExportPdf ? (
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isExportingPdf
                    ? 'Menyusun PDF...'
                    : canExportPdf
                      ? `Unduh PDF ${meta.label} (${copies}×)`
                      : `PDF ${meta.label} · Pro`}
                </span>
              </button>

              <button
                type="button"
                disabled={!isValid || isExportingPdf}
                onClick={() => {
                  if (!canDirectPrint) {
                    onRequirePremium('export_direct_print');
                    return;
                  }
                  onExportThermalPdf(copies, selectedSize, true);
                }}
                className="btn btn-sm h-10 min-h-0 px-3.5 text-xs font-semibold rounded-xl ui-btn ui-btn-primary whitespace-nowrap shrink-0"
              >
                {canDirectPrint ? (
                  <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {canDirectPrint ? `Cetak ${meta.label}` : 'Cetak Thermal · Pro'}
                </span>
              </button>
            </div>
          </div>

          {/* Physical-scale Die-Cut Roll Backing Stage */}
          <div className="stage-dotgrid rounded-2xl border ui-divider p-4 sm:p-6 overflow-x-auto">
            {!isValid ? (
              <div className="py-8 text-center text-xs sm:text-sm text-[var(--text-muted)]">
                Perbaiki format isi kode di Studio terlebih dahulu untuk melihat pratinjau stiker thermal.
              </div>
            ) : (
              <div className="min-w-max mx-auto flex flex-col items-center gap-3">
                {/* Thermal Roll Carrier Strip */}
                <div className="inline-flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-slate-200/80 dark:bg-slate-800/75 border border-slate-300/80 dark:border-slate-700/80 shadow-inner">
                  {Array.from({ length: visibleCount }).map((_, idx) => (
                    <div key={idx} className="flex flex-col items-center gap-1.5 shrink-0">
                      {/* Top millimeter ruler caption */}
                      <div className="w-full flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-300 px-0.5">
                        <span>#{idx + 1}</span>
                        <span>{meta.widthMm} mm</span>
                      </div>

                      {/* Die-Cut Sticker Body */}
                      <div
                        className="relative bg-white rounded-[8px] shadow-[0_3px_10px_rgba(15,23,42,0.18)] border border-slate-300 overflow-hidden flex items-center justify-center shrink-0"
                        style={{
                          width: `${labelWidthPx}px`,
                          height: `${labelHeightPx}px`,
                          padding: `${padPx}px`,
                        }}
                      >
                        {/* Dashed Safe Print Margin Guide */}
                        {showMarginGuide && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute border border-dashed border-sky-400/75 rounded-[4px]"
                            style={{
                              inset: `${padPx}px`,
                            }}
                          />
                        )}

                        {/* Rendered Barcode / QR centered inside exact printable box */}
                        <div
                          className="relative w-full h-full flex items-center justify-center overflow-hidden"
                          style={
                            simulateMonoThermal
                              ? { filter: 'grayscale(100%) contrast(175%)' }
                              : undefined
                          }
                        >
                          <BarcodeSvg
                            config={config}
                            className="max-w-full max-h-full w-auto h-auto object-contain block"
                          />
                        </div>
                      </div>

                      {/* Side height indicator */}
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Tinggi {meta.heightMm} mm
                      </div>
                    </div>
                  ))}

                  {remainingCopies > 0 && (
                    <div className="px-3 py-2 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-dashed border-slate-400/70 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 tabular-nums">
                      +{remainingCopies} label berikutnya di PDF
                    </div>
                  )}
                </div>

                {/* Readiness & Density Advisory Footer */}
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] sm:text-xs">
                  {densityWarning ? (
                    <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{densityWarning}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Proporsional untuk kertas thermal {meta.label} · 1 halaman PDF per stiker
                      </span>
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
