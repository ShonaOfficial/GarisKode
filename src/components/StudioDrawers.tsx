import { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  ImagePlus,
  Lock,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  BAR_SWATCHES,
  BG_SWATCHES,
  COLOR_PALETTES,
  FRAME_CTA_PRESETS,
  GRADIENT_PRESETS,
  QR_MATRIX_VERSIONS,
} from '../data/barcodePresets';
import {
  BUILTIN_QR_LOGOS,
  readAndOptimizeLogoFile,
} from '../data/qrLogos';
import type {
  BarcodeConfig,
  BarcodeFontFamily,
  FeatureKey,
  FrameMode,
  GradientType,
  QrErrorCorrection,
  QrEyeStyle,
  QrLogoPreset,
  QrMaskPatternOption,
  QrModuleStyle,
  QrVersionOption,
  TextAlign,
  TextPosition,
} from '../types/barcode';
import { isValidHex } from '../utils/barcodeEngine';
import {
  LABEL_PRINT_PRESETS,
  getLabelPrintPreset,
  type LabelPrintPresetId,
} from '../utils/pdfSheetExporter';
import { ThemedSelect } from './ThemedSelect';

export type StudioDrawerTab = 'none' | 'color' | 'logo' | 'frame' | 'layout';

interface StudioDrawersProps {
  activeDrawer: StudioDrawerTab;
  config: BarcodeConfig;
  isQr: boolean;
  matrixSize?: number;
  barHexDraft: string;
  bgHexDraft: string;
  textHexDraft: string;
  eyeHexDraft: string;
  grad2HexDraft: string;
  frameHexDraft: string;
  onBarHexDraft: (v: string) => void;
  onBgHexDraft: (v: string) => void;
  onTextHexDraft: (v: string) => void;
  onEyeHexDraft: (v: string) => void;
  onGrad2HexDraft: (v: string) => void;
  onFrameHexDraft: (v: string) => void;
  onUpdateConfig: (patch: Partial<BarcodeConfig>) => void;
  onSwapColors: () => void;
  onExportA4Pdf: (
    copies: number,
    cols: 2 | 3 | 4,
    preset?: LabelPrintPresetId,
    directPrint?: boolean
  ) => Promise<void>;
  isExportingPdf: boolean;
  canExport: boolean;
  hasFeature: (key: FeatureKey) => boolean;
  onRequirePremium: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function StudioDrawers({
  activeDrawer,
  config,
  isQr,
  matrixSize,
  barHexDraft,
  bgHexDraft,
  textHexDraft,
  eyeHexDraft,
  grad2HexDraft,
  frameHexDraft,
  onBarHexDraft,
  onBgHexDraft,
  onTextHexDraft,
  onEyeHexDraft,
  onGrad2HexDraft,
  onFrameHexDraft,
  onUpdateConfig,
  onSwapColors,
  onExportA4Pdf,
  isExportingPdf,
  canExport,
  hasFeature,
  onRequirePremium,
  onNotify,
}: StudioDrawersProps) {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [pdfCopies, setPdfCopies] = useState<number>(12);
  const [pdfCols, setPdfCols] = useState<2 | 3 | 4>(3);
  const [labelPreset, setLabelPreset] = useState<LabelPrintPresetId>('a4-grid');

  const handleHexInput = (
    raw: string,
    field:
      | 'lineColor'
      | 'background'
      | 'textColor'
      | 'qrEyeColor'
      | 'gradientColor2'
      | 'frameColor',
    setDraft: (v: string) => void
  ) => {
    let val = raw.trim();
    if (val && !val.startsWith('#')) {
      val = `#${val}`;
    }
    setDraft(val);
    if (isValidHex(val)) {
      if (field === 'background') {
        onUpdateConfig({ background: val.toUpperCase(), transparentBg: false });
      } else {
        onUpdateConfig({ [field]: val.toUpperCase() });
      }
    }
  };

  const handleSelectLogoPreset = (preset: QrLogoPreset) => {
    if (preset === 'none') {
      onUpdateConfig({ qrLogoPreset: 'none' });
      return;
    }
    const patch: Partial<BarcodeConfig> = { qrLogoPreset: preset };
    if (config.qrErrorCorrection !== 'H') {
      patch.qrErrorCorrection = 'H';
      onNotify('ECC otomatis diatur ke H (30%) agar QR berlogo tetap mudah dipindai.', 'success');
    }
    onUpdateConfig(patch);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify('Ukuran file logo maksimal 5 MB.', 'error');
      return;
    }
    try {
      const dataUrl = await readAndOptimizeLogoFile(file);
      const patch: Partial<BarcodeConfig> = {
        qrLogoPreset: 'custom',
        qrLogoDataUrl: dataUrl,
      };
      if (config.qrErrorCorrection !== 'H') {
        patch.qrErrorCorrection = 'H';
      }
      onUpdateConfig(patch);
      onNotify('Logo berhasil dipasang di tengah QR (ECC otomatis H 30%).', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal memuat gambar logo.',
        'error'
      );
    }
  };

  if (activeDrawer === 'none') return null;

  /* =========================================================================
     1. COLOR & GRADIENT STUDIO DRAWER
     ========================================================================= */
  if (activeDrawer === 'color') {
    return (
      <div className="pt-4 border-t ui-divider space-y-4 animate-fade-in">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Warna & Gradasi Presisi
          </span>
          <button
            type="button"
            onClick={onSwapColors}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:opacity-80 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tukar Warna</span>
          </button>
        </div>

        {/* Solid vs Gradient Toggle */}
        <div className="ui-well grid grid-cols-2 gap-1 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => onUpdateConfig({ useGradient: false })}
            className={`min-h-[36px] py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              !config.useGradient ? 'ui-seg-active' : 'text-[var(--text-muted)]'
            }`}
          >
            Warna Solid
          </button>
          <button
            type="button"
            onClick={() => onUpdateConfig({ useGradient: true })}
            className={`min-h-[36px] py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              config.useGradient ? 'ui-seg-active' : 'text-[var(--text-muted)]'
            }`}
          >
            Warna Gradasi
          </button>
        </div>

        {/* Gradient Presets & Direction */}
        {config.useGradient && (
          <div className="space-y-3 animate-fade-in">
            <div className="grid grid-cols-2 gap-2">
              {GRADIENT_PRESETS.map((preset) => {
                const isSelected =
                  config.lineColor.toUpperCase() === preset.color1 &&
                  config.gradientColor2.toUpperCase() === preset.color2;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        useGradient: true,
                        lineColor: preset.color1,
                        gradientColor2: preset.color2,
                        gradientType: preset.type,
                      })
                    }
                    className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--divider)] bg-[var(--input-bg)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-8 h-6 rounded-md shrink-0 border border-black/10 bg-white flex items-center justify-center p-0.5"
                    >
                      <svg viewBox="0 0 18 18" className="w-4 h-4">
                        <defs>
                          <linearGradient id={`prev-grad-${preset.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor={preset.color1} />
                            <stop offset="100%" stopColor={preset.color2} />
                          </linearGradient>
                        </defs>
                        {isQr ? (
                          <g fill={`url(#prev-grad-${preset.id})`}>
                            <path d="M1 1h6v6H1V1zm1.5 1.5v3h3v-3h-3zM3 3h1.5v1.5H3V3z" />
                            <path d="M11 1h6v6h-6V1zm1.5 1.5v3h3v-3h-3zM13 3h1.5v1.5H13V3z" />
                            <path d="M1 11h6v6H1v-6zm1.5 1.5v3h3v-3h-3zM3 13h1.5v1.5H3V13z" />
                            <rect x="8.5" y="1" width="1.5" height="2" />
                            <rect x="8.5" y="4.5" width="1.5" height="2.5" />
                            <rect x="1" y="8.5" width="2.5" height="1.5" />
                            <rect x="5" y="8.5" width="2" height="1.5" />
                            <rect x="8.5" y="8.5" width="2.5" height="2.5" />
                            <rect x="12.5" y="8.5" width="2" height="1.5" />
                            <rect x="15.5" y="8.5" width="1.5" height="3" />
                            <rect x="8.5" y="12.5" width="1.5" height="4.5" />
                            <rect x="11.5" y="11.5" width="2.5" height="2.5" />
                            <rect x="15" y="13" width="2" height="4" />
                            <rect x="11.5" y="15.5" width="2.5" height="1.5" />
                          </g>
                        ) : (
                          <g fill={`url(#prev-grad-${preset.id})`}>
                            <rect x="1.5" y="2" width="2" height="14" />
                            <rect x="5" y="2" width="1.2" height="14" />
                            <rect x="7.5" y="2" width="2.8" height="14" />
                            <rect x="11.8" y="2" width="1.4" height="14" />
                            <rect x="14.5" y="2" width="2" height="14" />
                          </g>
                        )}
                      </svg>
                    </span>
                    <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="grad2-hex-input"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Warna Gradasi 2
                </label>
                <div className="flex items-center gap-2">
                  <label className="relative w-9 h-9 rounded-xl border ui-divider overflow-hidden shrink-0 cursor-pointer">
                    <input
                      type="color"
                      aria-label="Pilih warna gradasi kedua"
                      value={
                        isValidHex(config.gradientColor2)
                          ? config.gradientColor2
                          : '#7C3AED'
                      }
                      onChange={(e) =>
                        onUpdateConfig({ gradientColor2: e.target.value.toUpperCase() })
                      }
                      className="absolute -inset-2 w-13 h-13 cursor-pointer"
                    />
                  </label>
                  <input
                    id="grad2-hex-input"
                    type="text"
                    value={grad2HexDraft}
                    onChange={(e) =>
                      handleHexInput(e.target.value, 'gradientColor2', onGrad2HexDraft)
                    }
                    onBlur={() => onGrad2HexDraft(config.gradientColor2)}
                    maxLength={7}
                    spellCheck={false}
                    className="flex-1 min-w-0 px-2.5 py-2 font-mono text-xs uppercase rounded-xl ui-input"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Arah Gradasi
                </span>
                <div className="ui-well grid grid-cols-2 gap-1 p-1 rounded-xl">
                  {(
                    [
                      { id: 'linear-diag', label: 'Diagonal' },
                      { id: 'linear-h', label: 'Mendatar' },
                      { id: 'linear-v', label: 'Tegak' },
                      { id: 'radial', label: 'Radial' },
                    ] as { id: GradientType; label: string }[]
                  ).map((dir) => (
                    <button
                      key={dir.id}
                      type="button"
                      onClick={() => onUpdateConfig({ gradientType: dir.id })}
                      className={`py-1 text-[11px] font-semibold rounded-lg transition-all cursor-pointer ${
                        config.gradientType === dir.id
                          ? 'ui-seg-active'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {dir.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 8 Curated Print Palettes */}
        {!config.useGradient && (
          <div className="grid grid-cols-2 gap-2">
            {COLOR_PALETTES.map((palette) => {
              const isSelected =
                !config.useGradient &&
                config.lineColor.toUpperCase() === palette.lineColor.toUpperCase() &&
                config.transparentBg === palette.transparentBg &&
                (palette.transparentBg ||
                  config.background.toUpperCase() === palette.background.toUpperCase());

              return (
                <button
                  key={palette.id}
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      useGradient: false,
                      lineColor: palette.lineColor,
                      background: palette.background,
                      transparentBg: palette.transparentBg,
                      textColor: palette.textColor,
                      syncTextColor: palette.syncTextColor,
                    })
                  }
                  className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-all duration-200 hover:-translate-y-[1px] cursor-pointer ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--divider)] bg-[var(--input-bg)] hover:border-[var(--accent)]'
                  }`}
                >
                  <span
                    className={`w-8 h-6 rounded-md border border-black/10 shrink-0 flex items-center justify-center gap-[1.5px] px-1 ${
                      palette.transparentBg ? 'stage-checkerboard' : ''
                    }`}
                    style={
                      palette.transparentBg
                        ? undefined
                        : { backgroundColor: palette.background }
                    }
                    aria-hidden="true"
                  >
                    {isQr ? (
                      <svg viewBox="0 0 18 18" className="w-4 h-4" fill={palette.lineColor}>
                        <path d="M1 1h6v6H1V1zm1.5 1.5v3h3v-3h-3zM3 3h1.5v1.5H3V3z" />
                        <path d="M11 1h6v6h-6V1zm1.5 1.5v3h3v-3h-3zM13 3h1.5v1.5H13V3z" />
                        <path d="M1 11h6v6H1v-6zm1.5 1.5v3h3v-3h-3zM3 13h1.5v1.5H3V13z" />
                        <rect x="8.5" y="1" width="1.5" height="2" />
                        <rect x="8.5" y="4.5" width="1.5" height="2.5" />
                        <rect x="1" y="8.5" width="2.5" height="1.5" />
                        <rect x="5" y="8.5" width="2" height="1.5" />
                        <rect x="8.5" y="8.5" width="2.5" height="2.5" />
                        <rect x="12.5" y="8.5" width="2" height="1.5" />
                        <rect x="15.5" y="8.5" width="1.5" height="3" />
                        <rect x="8.5" y="12.5" width="1.5" height="4.5" />
                        <rect x="11.5" y="11.5" width="2.5" height="2.5" />
                        <rect x="15" y="13" width="2" height="4" />
                        <rect x="11.5" y="15.5" width="2.5" height="1.5" />
                      </svg>
                    ) : (
                      <>
                        <span className="w-[2px] h-3.5" style={{ backgroundColor: palette.lineColor }} />
                        <span className="w-[1px] h-3.5" style={{ backgroundColor: palette.lineColor }} />
                        <span className="w-[2.5px] h-3.5" style={{ backgroundColor: palette.lineColor }} />
                        <span className="w-[1.5px] h-3.5" style={{ backgroundColor: palette.lineColor }} />
                      </>
                    )}
                  </span>
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {palette.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Foreground & Background Pickers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="space-y-2">
            <label
              htmlFor="bar-hex-input"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              {config.useGradient
                ? 'Warna Gradasi 1'
                : isQr
                  ? 'Warna Modul QR'
                  : 'Warna Batang'}
            </label>
            <div className="flex items-center gap-2">
              <label className="relative w-9 h-9 rounded-xl border ui-divider overflow-hidden shrink-0 cursor-pointer">
                <input
                  type="color"
                  aria-label="Pilih warna utama"
                  value={isValidHex(config.lineColor) ? config.lineColor : '#111827'}
                  onChange={(e) =>
                    onUpdateConfig({ lineColor: e.target.value.toUpperCase() })
                  }
                  className="absolute -inset-2 w-13 h-13 cursor-pointer"
                />
              </label>
              <input
                id="bar-hex-input"
                type="text"
                value={barHexDraft}
                onChange={(e) =>
                  handleHexInput(e.target.value, 'lineColor', onBarHexDraft)
                }
                onBlur={() => onBarHexDraft(config.lineColor)}
                maxLength={7}
                spellCheck={false}
                className="flex-1 min-w-0 px-2.5 py-2 font-mono text-xs uppercase rounded-xl ui-input"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {BAR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Warna ${hex}`}
                  onClick={() => onUpdateConfig({ lineColor: hex })}
                  className={`w-5 h-5 rounded-full border transition-transform hover:scale-115 cursor-pointer ${
                    config.lineColor.toUpperCase() === hex
                      ? 'ring-2 ring-offset-1 ring-[var(--accent)] border-white'
                      : 'border-black/15'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="bg-hex-input"
                className="text-xs font-semibold text-[var(--text-secondary)]"
              >
                Latar Belakang
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] cursor-pointer select-none">
                <span>Transparan</span>
                <input
                  type="checkbox"
                  checked={config.transparentBg}
                  onChange={(e) => onUpdateConfig({ transparentBg: e.target.checked })}
                  className="toggle toggle-xs checked:bg-[var(--accent)] checked:border-[var(--accent)] cursor-pointer"
                />
              </label>
            </div>
            <div
              className={`flex items-center gap-2 transition-opacity ${
                config.transparentBg ? 'opacity-45' : ''
              }`}
            >
              <label className="relative w-9 h-9 rounded-xl border ui-divider overflow-hidden shrink-0 cursor-pointer">
                <input
                  type="color"
                  aria-label="Pilih warna latar"
                  value={isValidHex(config.background) ? config.background : '#FFFFFF'}
                  onChange={(e) =>
                    onUpdateConfig({
                      background: e.target.value.toUpperCase(),
                      transparentBg: false,
                    })
                  }
                  className="absolute -inset-2 w-13 h-13 cursor-pointer"
                />
              </label>
              <input
                id="bg-hex-input"
                type="text"
                value={bgHexDraft}
                onChange={(e) =>
                  handleHexInput(e.target.value, 'background', onBgHexDraft)
                }
                onBlur={() => onBgHexDraft(config.background)}
                maxLength={7}
                spellCheck={false}
                className="flex-1 min-w-0 px-2.5 py-2 font-mono text-xs uppercase rounded-xl ui-input"
              />
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {BG_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Latar ${hex}`}
                  onClick={() => onUpdateConfig({ background: hex, transparentBg: false })}
                  className={`w-5 h-5 rounded-full border transition-transform hover:scale-115 cursor-pointer ${
                    !config.transparentBg && config.background.toUpperCase() === hex
                      ? 'ring-2 ring-offset-1 ring-[var(--accent)] border-neutral-400'
                      : 'border-neutral-400/50'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* QR Eye Color & Label Text Color */}
        <div className="pt-2 border-t ui-divider space-y-2.5">
          {isQr && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  Warna Pola Sudut QR
                </span>
                <label className="inline-flex items-center gap-1.5 text-[var(--text-muted)] cursor-pointer">
                  <span>Ikuti modul</span>
                  <input
                    type="checkbox"
                    checked={config.syncQrEyeColor}
                    onChange={(e) =>
                      onUpdateConfig({
                        syncQrEyeColor: e.target.checked,
                        qrEyeColor: e.target.checked ? config.lineColor : config.qrEyeColor,
                      })
                    }
                    className="toggle toggle-xs checked:bg-[var(--accent)] checked:border-[var(--accent)] cursor-pointer"
                  />
                </label>
              </div>
              {!config.syncQrEyeColor && (
                <div className="flex items-center gap-2">
                  <label className="relative w-8 h-8 rounded-lg border ui-divider overflow-hidden shrink-0 cursor-pointer">
                    <input
                      type="color"
                      aria-label="Warna pola sudut QR"
                      value={isValidHex(config.qrEyeColor) ? config.qrEyeColor : config.lineColor}
                      onChange={(e) =>
                        onUpdateConfig({ qrEyeColor: e.target.value.toUpperCase() })
                      }
                      className="absolute -inset-2 w-12 h-12 cursor-pointer"
                    />
                  </label>
                  <input
                    type="text"
                    value={eyeHexDraft}
                    onChange={(e) =>
                      handleHexInput(e.target.value, 'qrEyeColor', onEyeHexDraft)
                    }
                    onBlur={() => onEyeHexDraft(config.qrEyeColor)}
                    maxLength={7}
                    spellCheck={false}
                    className="flex-1 px-2.5 py-1.5 font-mono text-xs uppercase rounded-xl ui-input"
                  />
                </div>
              )}
            </div>
          )}

          {config.displayValue && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">
                  Warna Teks Label
                </span>
                <label className="inline-flex items-center gap-1.5 text-[var(--text-muted)] cursor-pointer">
                  <span>{isQr ? 'Ikuti modul' : 'Ikuti batang'}</span>
                  <input
                    type="checkbox"
                    checked={config.syncTextColor}
                    onChange={(e) =>
                      onUpdateConfig({
                        syncTextColor: e.target.checked,
                        textColor: e.target.checked ? config.lineColor : config.textColor,
                      })
                    }
                    className="toggle toggle-xs checked:bg-[var(--accent)] checked:border-[var(--accent)] cursor-pointer"
                  />
                </label>
              </div>
              {!config.syncTextColor && (
                <div className="flex items-center gap-2">
                  <label className="relative w-8 h-8 rounded-lg border ui-divider overflow-hidden shrink-0 cursor-pointer">
                    <input
                      type="color"
                      aria-label="Warna teks label"
                      value={isValidHex(config.textColor) ? config.textColor : config.lineColor}
                      onChange={(e) =>
                        onUpdateConfig({ textColor: e.target.value.toUpperCase() })
                      }
                      className="absolute -inset-2 w-12 h-12 cursor-pointer"
                    />
                  </label>
                  <input
                    type="text"
                    value={textHexDraft}
                    onChange={(e) =>
                      handleHexInput(e.target.value, 'textColor', onTextHexDraft)
                    }
                    onBlur={() => onTextHexDraft(config.textColor)}
                    maxLength={7}
                    spellCheck={false}
                    className="flex-1 px-2.5 py-1.5 font-mono text-xs uppercase rounded-xl ui-input"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* =========================================================================
     2. QR CENTER LOGO & CUSTOM UPLOAD DRAWER
     ========================================================================= */
  if (activeDrawer === 'logo' && isQr) {
    return (
      <div className="pt-4 border-t ui-divider space-y-4 animate-fade-in">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            Logo & Ikon di Tengah QR
          </span>
          {config.qrLogoPreset !== 'none' && (
            <button
              type="button"
              onClick={() => onUpdateConfig({ qrLogoPreset: 'none' })}
              className="inline-flex items-center gap-1 text-xs font-medium text-red-500 hover:opacity-80 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lepas Logo</span>
            </button>
          )}
        </div>

        {/* Upload Custom Logo Button */}
        <input
          ref={logoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={handleLogoFileChange}
          className="hidden"
        />

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => logoInputRef.current?.click()}
            className={`flex-1 min-h-[48px] px-3.5 py-2.5 rounded-xl border border-dashed flex items-center justify-center gap-2 text-xs font-semibold transition-all cursor-pointer ${
              config.qrLogoPreset === 'custom' && config.qrLogoDataUrl
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
            }`}
          >
            <ImagePlus className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
            <span>
              {config.qrLogoDataUrl ? 'Ganti Logo Unggahan' : 'Unggah Logo Sendiri (PNG/JPG/SVG)'}
            </span>
          </button>

          {config.qrLogoDataUrl && (
            <button
              type="button"
              onClick={() => handleSelectLogoPreset('custom')}
              title="Gunakan logo unggahan"
              className={`w-12 h-12 rounded-xl border p-1 bg-white shrink-0 overflow-hidden cursor-pointer ${
                config.qrLogoPreset === 'custom'
                  ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]'
                  : 'border-[var(--divider)]'
              }`}
            >
              <img
                src={config.qrLogoDataUrl}
                alt="Logo kustom"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-lg"
              />
            </button>
          )}
        </div>

        {/* Built-in Quick Icons */}
        <div>
          <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
            Atau Pilih Ikon Bawaan
          </span>
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => handleSelectLogoPreset('none')}
              className={`min-h-[42px] px-2 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                config.qrLogoPreset === 'none'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-muted)] hover:border-[var(--accent)]'
              }`}
            >
              Tanpa
            </button>
            {BUILTIN_QR_LOGOS.map((item) => {
              const active = config.qrLogoPreset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLogoPreset(item.id)}
                  className={`min-h-[42px] px-2 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.bgColor }}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Logo Shape & Size Controls */}
        {config.qrLogoPreset !== 'none' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Bentuk Area Logo
              </span>
              <div className="ui-well grid grid-cols-2 gap-1 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ qrLogoShape: 'rounded' })}
                  className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    config.qrLogoShape === 'rounded'
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Membulat
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ qrLogoShape: 'circle' })}
                  className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                    config.qrLogoShape === 'circle'
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Lingkaran
                </button>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="range-logo-size" className="font-medium text-[var(--text-secondary)]">
                  Ukuran Logo
                </label>
                <span className="font-mono text-[var(--text-muted)] tabular-nums">
                  {config.qrLogoSize}%
                </span>
              </div>
              <input
                id="range-logo-size"
                type="range"
                min={16}
                max={27}
                step={1}
                value={config.qrLogoSize}
                onChange={(e) =>
                  onUpdateConfig({ qrLogoSize: parseInt(e.target.value, 10) })
                }
                className="w-full"
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  /* =========================================================================
     3. SCAN ME FRAME, PRODUCT LABEL & A4 STICKER PDF DRAWER
     ========================================================================= */
  if (activeDrawer === 'frame') {
    const isCtaFrame =
      config.frameMode === 'scan-bottom' ||
      config.frameMode === 'scan-top' ||
      config.frameMode === 'badge-card';

    return (
      <div className="pt-4 border-t ui-divider space-y-4 animate-fade-in">
        <div>
          <span className="block text-xs font-semibold text-[var(--text-primary)] mb-2">
            Bingkai Pindai & Label Produk
          </span>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {(
              [
                { id: 'none', label: 'Polos' },
                { id: 'scan-bottom', label: 'CTA Bawah' },
                { id: 'scan-top', label: 'CTA Atas' },
                { id: 'badge-card', label: 'Kartu' },
                { id: 'product-label', label: 'Label Produk' },
              ] as { id: FrameMode; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateConfig({ frameMode: opt.id })}
                className={`min-h-[40px] px-2 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                  config.frameMode === opt.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* CTA Scan Frame Controls */}
        {isCtaFrame && (
          <div className="space-y-3 animate-fade-in">
            <div>
              <label
                htmlFor="frame-cta-text"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Teks Ajakan Pindai
              </label>
              <input
                id="frame-cta-text"
                type="text"
                value={config.frameText}
                onChange={(e) => onUpdateConfig({ frameText: e.target.value })}
                placeholder="SCAN ME"
                maxLength={26}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm font-semibold rounded-xl ui-input"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {FRAME_CTA_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateConfig({ frameText: preset })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      config.frameText.toUpperCase() === preset
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Product Label Designer Controls */}
        {config.frameMode === 'product-label' && (
          <div className="space-y-2.5 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="label-prod-name"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Nama Produk
                </label>
                <input
                  id="label-prod-name"
                  type="text"
                  value={config.productName}
                  onChange={(e) => onUpdateConfig({ productName: e.target.value })}
                  placeholder="Kopi Arabika Gayo 250g"
                  className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
                />
              </div>
              <div>
                <label
                  htmlFor="label-prod-price"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  Harga
                </label>
                <input
                  id="label-prod-price"
                  type="text"
                  value={config.productPrice}
                  onChange={(e) => onUpdateConfig({ productPrice: e.target.value })}
                  placeholder="Rp 85.000"
                  className="w-full min-h-[44px] px-3 py-2 font-mono text-base sm:text-sm rounded-xl ui-input"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="label-prod-meta"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Info Tambahan (Varian / SKU / Kedaluwarsa)
              </label>
              <input
                id="label-prod-meta"
                type="text"
                value={config.productMeta}
                onChange={(e) => onUpdateConfig({ productMeta: e.target.value })}
                placeholder="SKU GK-2026 · Exp 12/2027"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-xs rounded-xl ui-input"
              />
            </div>
          </div>
        )}

        {/* Frame / Accent Color */}
        {config.frameMode !== 'none' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-secondary)]">
                Warna Aksen Bingkai
              </span>
              <label className="inline-flex items-center gap-1.5 text-[var(--text-muted)] cursor-pointer">
                <span>Ikuti warna kode</span>
                <input
                  type="checkbox"
                  checked={config.syncFrameColor}
                  onChange={(e) =>
                    onUpdateConfig({
                      syncFrameColor: e.target.checked,
                      frameColor: e.target.checked ? config.lineColor : config.frameColor,
                    })
                  }
                  className="toggle toggle-xs checked:bg-[var(--accent)] checked:border-[var(--accent)] cursor-pointer"
                />
              </label>
            </div>
            {!config.syncFrameColor && (
              <div className="flex items-center gap-2">
                <label className="relative w-8 h-8 rounded-lg border ui-divider overflow-hidden shrink-0 cursor-pointer">
                  <input
                    type="color"
                    aria-label="Warna aksen bingkai"
                    value={isValidHex(config.frameColor) ? config.frameColor : config.lineColor}
                    onChange={(e) =>
                      onUpdateConfig({ frameColor: e.target.value.toUpperCase() })
                    }
                    className="absolute -inset-2 w-12 h-12 cursor-pointer"
                  />
                </label>
                <input
                  type="text"
                  value={frameHexDraft}
                  onChange={(e) =>
                    handleHexInput(e.target.value, 'frameColor', onFrameHexDraft)
                  }
                  onBlur={() => onFrameHexDraft(config.frameColor)}
                  maxLength={7}
                  spellCheck={false}
                  className="flex-1 px-2.5 py-1.5 font-mono text-xs uppercase rounded-xl ui-input"
                />
              </div>
            )}
          </div>
        )}

        {/* Precision Thermal & Sticker Print Sheet PDF Exporter */}
        <div className="pt-3 border-t ui-divider space-y-2.5">
          <div className="flex items-center justify-between text-xs gap-2">
            <span className="font-semibold text-[var(--text-primary)]">
              Cetak Label Thermal &amp; Stiker Presisi (mm)
            </span>
            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
              {getLabelPrintPreset(labelPreset).sizeLabel}
            </span>
          </div>

          <ThemedSelect
            id="studio-label-preset"
            ariaLabel="Pilih ukuran kertas atau stiker label"
            prefixLabel="Ukuran:"
            menuTitle="Preset Kertas Thermal & Stiker"
            value={labelPreset}
            onChange={(val) => {
              const next = val as LabelPrintPresetId;
              setLabelPreset(next);
              if (next.startsWith('thermal-')) {
                setPdfCopies(1);
              } else if (next === 'tj-103') {
                setPdfCopies(12);
              } else if (next === 'tj-121') {
                setPdfCopies(10);
              } else {
                setPdfCopies(12);
              }
            }}
            options={LABEL_PRINT_PRESETS.map((p) => ({
              value: p.id,
              label: p.name,
              hint: p.description,
            }))}
            triggerClassName="min-h-[42px] px-3 py-1.5 rounded-xl"
            valueClassName="text-xs font-semibold"
            menuMinWidth={260}
          />

          <div className={`grid gap-2 ${labelPreset === 'a4-grid' ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <div className="ui-well grid grid-cols-4 gap-0.5 p-0.5 rounded-xl">
              {(labelPreset.startsWith('thermal-')
                ? [1, 5, 10, 20]
                : labelPreset === 'tj-121'
                  ? [10, 20, 30, 50]
                  : [6, 12, 18, 24]
              ).map((qty) => (
                <button
                  key={qty}
                  type="button"
                  onClick={() => setPdfCopies(qty)}
                  className={`py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer tabular-nums ${
                    pdfCopies === qty ? 'ui-seg-active' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {qty}×
                </button>
              ))}
            </div>
            {labelPreset === 'a4-grid' && (
              <div className="ui-well grid grid-cols-3 gap-0.5 p-0.5 rounded-xl">
                {([2, 3, 4] as (2 | 3 | 4)[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setPdfCols(c)}
                    className={`py-1.5 text-[11px] font-semibold rounded-lg cursor-pointer tabular-nums ${
                      pdfCols === c ? 'ui-seg-active' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {c} kol
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!canExport || isExportingPdf}
              onClick={() => {
                if (!hasFeature('export_pdf_a4')) {
                  onRequirePremium('export_pdf_a4');
                  return;
                }
                void onExportA4Pdf(pdfCopies, pdfCols, labelPreset, false);
              }}
              className="w-full btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
            >
              {hasFeature('export_pdf_a4') ? (
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
              )}
              <span>
                {isExportingPdf
                  ? 'Menyusun PDF...'
                  : hasFeature('export_pdf_a4')
                    ? `Unduh PDF (${pdfCopies}×)`
                    : `Unduh PDF · Pro`}
              </span>
            </button>

            <button
              type="button"
              disabled={!canExport || isExportingPdf}
              onClick={() => {
                if (!hasFeature('export_direct_print')) {
                  onRequirePremium('export_direct_print');
                  return;
                }
                void onExportA4Pdf(pdfCopies, pdfCols, labelPreset, true);
              }}
              className="w-full btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
            >
              {hasFeature('export_direct_print') ? (
                <Printer className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {hasFeature('export_direct_print') ? 'Cetak Langsung' : 'Cetak Langsung · Pro'}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* =========================================================================
     4. LAYOUT, QR EYE STYLE, MATRIX VERSION & TYPOGRAPHY DRAWER
     ========================================================================= */
  return (
    <div className="pt-4 border-t ui-divider space-y-4 animate-fade-in">
      {isQr ? (
        <>
          {!hasFeature('studio_qr_style') && (
            <div className="ui-well rounded-xl p-3 flex items-center justify-between gap-2.5 text-xs">
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                <span>Gaya modul, mata QR, matriks &amp; masker khusus paket Premium.</span>
              </div>
              <button
                type="button"
                onClick={() => onRequirePremium('studio_qr_style')}
                className="btn btn-xs h-7 min-h-0 px-2.5 text-[11px] rounded-lg ui-btn ui-btn-primary shrink-0"
              >
                Buka Pro
              </button>
            </div>
          )}

          {/* QR Module Style */}
          <div>
            <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Gaya Modul QR
            </span>
            <div className="ui-well grid grid-cols-3 gap-1 p-1 rounded-xl">
              {(
                [
                  { id: 'square', label: 'Kotak' },
                  { id: 'rounded', label: 'Membulat' },
                  { id: 'dots', label: 'Titik' },
                ] as { id: QrModuleStyle; label: string }[]
              ).map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => {
                    if (!hasFeature('studio_qr_style')) {
                      onRequirePremium('studio_qr_style');
                      return;
                    }
                    onUpdateConfig({ qrModuleStyle: style.id });
                  }}
                  className={`min-h-[36px] py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    config.qrModuleStyle === style.id
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {style.label}
                </button>
              ))}
            </div>
          </div>

          {/* QR Eye Frame Style */}
          <div>
            <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Bentuk Mata Sudut QR
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {(
                [
                  { id: 'square', label: 'Kotak' },
                  { id: 'rounded', label: 'Halus' },
                  { id: 'circle', label: 'Bulat' },
                  { id: 'leaf', label: 'Daun' },
                  { id: 'frame-dot', label: 'Inti Titik' },
                ] as { id: QrEyeStyle; label: string }[]
              ).map((eye) => (
                <button
                  key={eye.id}
                  type="button"
                  onClick={() => {
                    if (!hasFeature('studio_qr_style')) {
                      onRequirePremium('studio_qr_style');
                      return;
                    }
                    onUpdateConfig({ qrEyeStyle: eye.id });
                  }}
                  className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                    config.qrEyeStyle === eye.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                  }`}
                >
                  {eye.label}
                </button>
              ))}
            </div>
          </div>

          {/* QR Matrix Size / Version Selector */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label
                htmlFor="qr-matrix-select"
                className="font-semibold text-[var(--text-secondary)]"
              >
                Jumlah Matriks QR (Versi)
              </label>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                Aktif: {matrixSize ? `${matrixSize}×${matrixSize}` : '—'}
              </span>
            </div>
            <ThemedSelect
              id="qr-matrix-select"
              ariaLabel="Jumlah Matriks QR (Versi)"
              menuTitle="Jumlah Matriks QR (Versi)"
              value={String(config.qrVersion)}
              onChange={(raw) => {
                if (!hasFeature('studio_qr_style')) {
                  onRequirePremium('studio_qr_style');
                  return;
                }
                const next: QrVersionOption =
                  raw === 'auto' ? 'auto' : (parseInt(raw, 10) as QrVersionOption);
                onUpdateConfig({ qrVersion: next });
              }}
              options={[
                ...QR_MATRIX_VERSIONS.map((item) => ({
                  value: String(item.id),
                  label: item.label,
                  hint: item.hint,
                })),
                ...(typeof config.qrVersion === 'number' &&
                !QR_MATRIX_VERSIONS.some((item) => item.id === config.qrVersion)
                  ? [
                      {
                        value: String(config.qrVersion),
                        label: `${config.qrVersion * 4 + 17}×${config.qrVersion * 4 + 17} (V${config.qrVersion})`,
                        hint: 'Hasil kloning presisi',
                      },
                    ]
                  : []),
              ]}
              triggerClassName="min-h-[44px] px-3 py-2 rounded-xl"
              valueClassName="text-base sm:text-sm font-medium"
              menuMinWidth={260}
            />
          </div>

          {/* Error Correction Level */}
          <div>
            <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Koreksi Kesalahan (ECC)
            </span>
            <div className="ui-well grid grid-cols-4 gap-1 p-1 rounded-xl">
              {(
                [
                  { id: 'L', label: 'L 7%' },
                  { id: 'M', label: 'M 15%' },
                  { id: 'Q', label: 'Q 25%' },
                  { id: 'H', label: 'H 30%' },
                ] as { id: QrErrorCorrection; label: string }[]
              ).map((ecc) => (
                <button
                  key={ecc.id}
                  type="button"
                  onClick={() => {
                    if (!hasFeature('studio_qr_style')) {
                      onRequirePremium('studio_qr_style');
                      return;
                    }
                    onUpdateConfig({ qrErrorCorrection: ecc.id });
                  }}
                  className={`min-h-[36px] py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer tabular-nums ${
                    config.qrErrorCorrection === ecc.id
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {ecc.label}
                </button>
              ))}
            </div>
          </div>

          {/* QR Mask Pattern (0-7 for 100% bit-exact cloning) */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-[var(--text-secondary)]">
                Pola Masker QR (Mask Pattern)
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {config.qrMaskPattern === 'auto' ? 'Otomatis' : `Mask #${config.qrMaskPattern}`}
              </span>
            </div>
            <div className="ui-well grid grid-cols-9 gap-0.5 p-1 rounded-xl">
              {(
                ['auto', 0, 1, 2, 3, 4, 5, 6, 7] as QrMaskPatternOption[]
              ).map((mask) => (
                <button
                  key={String(mask)}
                  type="button"
                  onClick={() => {
                    if (!hasFeature('studio_qr_style')) {
                      onRequirePremium('studio_qr_style');
                      return;
                    }
                    onUpdateConfig({ qrMaskPattern: mask });
                  }}
                  className={`min-h-[34px] py-1 text-[11px] font-mono font-semibold rounded-lg transition-all cursor-pointer ${
                    config.qrMaskPattern === mask
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {mask === 'auto' ? 'Auto' : mask}
                </button>
              ))}
            </div>
          </div>

          {/* QR Pixel Size */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="range-qrsize" className="font-medium text-[var(--text-secondary)]">
                Ukuran QR
              </label>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                {config.qrSize} px
              </span>
            </div>
            <input
              id="range-qrsize"
              type="range"
              min={160}
              max={400}
              step={8}
              value={config.qrSize}
              onChange={(e) => onUpdateConfig({ qrSize: parseInt(e.target.value, 10) })}
              className="w-full"
            />
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="range-width" className="font-medium text-[var(--text-secondary)]">
                Lebar Batang
              </label>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                {config.width.toFixed(1)} px
              </span>
            </div>
            <input
              id="range-width"
              type="range"
              min={1}
              max={4}
              step={0.5}
              value={config.width}
              onChange={(e) => onUpdateConfig({ width: parseFloat(e.target.value) })}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="range-height" className="font-medium text-[var(--text-secondary)]">
                Tinggi
              </label>
              <span className="font-mono text-[var(--text-muted)] tabular-nums">
                {config.height} px
              </span>
            </div>
            <input
              id="range-height"
              type="range"
              min={40}
              max={200}
              step={2}
              value={config.height}
              onChange={(e) => onUpdateConfig({ height: parseInt(e.target.value, 10) })}
              className="w-full"
            />
          </div>
        </div>
      )}

      <div>
        <div className="flex justify-between text-xs mb-1.5">
          <label htmlFor="range-margin" className="font-medium text-[var(--text-secondary)]">
            Margin (Quiet Zone)
          </label>
          <span className="font-mono text-[var(--text-muted)] tabular-nums">
            {config.margin} px
          </span>
        </div>
        <input
          id="range-margin"
          type="range"
          min={0}
          max={48}
          step={2}
          value={config.margin}
          onChange={(e) => onUpdateConfig({ margin: parseInt(e.target.value, 10) })}
          className="w-full"
        />
      </div>

      <label className="flex items-center justify-between text-xs pt-2 border-t ui-divider cursor-pointer">
        <span className="font-medium text-[var(--text-secondary)]">
          Tampilkan teks label di bawah/atas kode
        </span>
        <input
          type="checkbox"
          checked={config.displayValue}
          onChange={(e) => onUpdateConfig({ displayValue: e.target.checked })}
          className="toggle toggle-xs checked:bg-[var(--accent)] checked:border-[var(--accent)] cursor-pointer"
        />
      </label>

      {config.displayValue && (
        <div className="space-y-3">
          <input
            type="text"
            value={config.text}
            onChange={(e) => onUpdateConfig({ text: e.target.value })}
            placeholder="Teks label kustom (opsional)"
            className="w-full min-h-[42px] px-3 py-2 text-base sm:text-xs rounded-xl ui-input"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <ThemedSelect
              ariaLabel="Jenis huruf"
              menuTitle="Jenis Huruf Label"
              value={config.fontFamily}
              onChange={(val) =>
                onUpdateConfig({ fontFamily: val as BarcodeFontFamily })
              }
              options={[
                { value: 'JetBrains Mono', label: 'JetBrains Mono', fontFamily: 'JetBrains Mono, monospace' },
                { value: 'DM Sans', label: 'DM Sans', fontFamily: 'DM Sans, sans-serif' },
                { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', fontFamily: 'Plus Jakarta Sans, sans-serif' },
                { value: 'monospace', label: 'System Mono', fontFamily: 'monospace' },
              ]}
              triggerClassName="min-h-[40px] px-2.5 py-2 rounded-xl"
              valueClassName="text-xs font-medium"
              menuMinWidth={200}
            />

            <div className="ui-well grid grid-cols-2 gap-0.5 p-0.5 rounded-xl">
              {(
                [
                  { id: 'bottom', label: 'Bawah' },
                  { id: 'top', label: 'Atas' },
                ] as { id: TextPosition; label: string }[]
              ).map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => onUpdateConfig({ textPosition: pos.id })}
                  className={`py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                    config.textPosition === pos.id
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 items-center">
            <div className="ui-well grid grid-cols-3 gap-0.5 p-0.5 rounded-xl">
              {(
                [
                  { id: 'left', label: 'Kiri' },
                  { id: 'center', label: 'Tengah' },
                  { id: 'right', label: 'Kanan' },
                ] as { id: TextAlign; label: string }[]
              ).map((align) => (
                <button
                  key={align.id}
                  type="button"
                  onClick={() => onUpdateConfig({ textAlign: align.id })}
                  className={`py-1.5 text-[11px] font-medium rounded-lg cursor-pointer ${
                    config.textAlign === align.id
                      ? 'ui-seg-active'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {align.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                {config.fontSize}px
              </span>
              <input
                aria-label="Ukuran huruf"
                type="range"
                min={10}
                max={28}
                step={1}
                value={config.fontSize}
                onChange={(e) =>
                  onUpdateConfig({ fontSize: parseInt(e.target.value, 10) })
                }
                className="w-full"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
