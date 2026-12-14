import { useCallback, useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  Archive,
  Barcode as BarcodeIcon,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  Frame,
  Grid2x2,
  ImagePlus,
  Lock,
  Maximize2,
  Printer,
  QrCode,
  RotateCcw,
  ScanLine,
  Shuffle,
  SlidersHorizontal,
  Upload,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {
  DEFAULT_BARCODE_CONFIG,
  QR_MATRIX_VERSIONS,
  SYMBOLOGIES,
} from '../data/barcodePresets';
import type {
  BarcodeConfig,
  BarcodeFormat,
  DynamicQrAnalyticsReport,
  DynamicQrLink,
  FeatureKey,
  PngScale,
  QrVersionOption,
} from '../types/barcode';
import {
  analyzeScanContrast,
  buildExportFilename,
  copyBarcodePngToClipboard,
  copyBarcodeSvgToClipboard,
  exportBarcodeAsPng,
  exportBarcodeAsSvg,
  generateBarcodeSvgString,
  renderBarcodeToPngBlob,
  triggerDownload,
  type RenderResult,
} from '../utils/barcodeEngine';
import {
  exportStickerSheetPdf,
  generateSingleDesignPdfBlob,
  getLabelPrintPreset,
  printStickerSheetPdf,
  type LabelPrintPresetId,
} from '../utils/pdfSheetExporter';
import { AnimatedScannerOverlay } from './AnimatedScannerOverlay';
import { BarcodeSvg } from './BarcodeSvg';
import { DynamicQrPanel } from './DynamicQrPanel';
import { QrTemplateBuilder } from './QrTemplateBuilder';
import { StudioDrawers, type StudioDrawerTab } from './StudioDrawers';
import { ThemedSelect } from './ThemedSelect';
import { ThermalLabelPreviewSection } from './ThermalLabelPreviewSection';
import type { FeatureAccessDecision } from '../utils/featureAccess';

import type { UpsertDynamicLinkPayload } from '../hooks/useDynamicLinks';

type ZoomLevel = 'fit' | '100' | '150';

interface StudioViewProps {
  config: BarcodeConfig;
  onChangeConfig: (next: BarcodeConfig) => void;
  pngScale: PngScale;
  onChangePngScale: (scale: PngScale) => void;
  onRenderStateChange: (result: RenderResult) => void;
  onSaveToHistory: (config: BarcodeConfig, label?: string) => void;
  dynamicLinks: DynamicQrLink[];
  loadingDynamicLinks: boolean;
  onRefreshDynamicLinks: () => Promise<void>;
  onSaveDynamicLink: (payload: UpsertDynamicLinkPayload) => Promise<DynamicQrLink>;
  onToggleDynamicActive: (slug: string) => Promise<DynamicQrLink>;
  onRemoveDynamicLink: (id: string) => Promise<void>;
  onFetchDynamicAnalytics: (linkId: string, days: 7 | 30) => Promise<DynamicQrAnalyticsReport>;
  onTestDynamicScan: (slug: string) => void;
  onOpenScannerTest: () => void;
  onOpenAccountModal: () => void;
  isSignedIn: boolean;
  isAuthLoading?: boolean;
  hasFeature: (key: FeatureKey) => boolean;
  getFeatureDecision?: (key: FeatureKey) => FeatureAccessDecision;
  onRequirePremium: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function StudioView({
  config,
  onChangeConfig,
  pngScale,
  onChangePngScale,
  onRenderStateChange,
  onSaveToHistory,
  dynamicLinks,
  loadingDynamicLinks,
  onRefreshDynamicLinks,
  onSaveDynamicLink,
  onToggleDynamicActive,
  onRemoveDynamicLink,
  onFetchDynamicAnalytics,
  onTestDynamicScan,
  onOpenScannerTest,
  onOpenAccountModal,
  isSignedIn,
  isAuthLoading = false,
  hasFeature,
  getFeatureDecision,
  onRequirePremium,
  onNotify,
}: StudioViewProps) {
  const [activeDrawer, setActiveDrawer] = useState<StudioDrawerTab>('none');
  const [zoom, setZoom] = useState<ZoomLevel>('fit');
  const [forceCheckerboard, setForceCheckerboard] = useState(false);
  const [showScanLaser, setShowScanLaser] = useState(false);
  const [renderResult, setRenderResult] = useState<RenderResult>({
    valid: true,
    error: null,
    width: 0,
    height: 0,
  });
  const [saveLabel, setSaveLabel] = useState('');
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [copiedType, setCopiedType] = useState<'svg' | 'png' | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);

  const [barHexDraft, setBarHexDraft] = useState(config.lineColor);
  const [bgHexDraft, setBgHexDraft] = useState(config.background);
  const [textHexDraft, setTextHexDraft] = useState(config.textColor);
  const [eyeHexDraft, setEyeHexDraft] = useState(config.qrEyeColor);
  const [grad2HexDraft, setGrad2HexDraft] = useState(config.gradientColor2);
  const [frameHexDraft, setFrameHexDraft] = useState(config.frameColor);

  const [last1dState, setLast1dState] = useState<{ format: BarcodeFormat; value: string }>({
    format: config.format === 'QRCODE' ? 'CODE128' : config.format,
    value: config.format === 'QRCODE' ? DEFAULT_BARCODE_CONFIG.value : config.value,
  });
  const [lastQrValue, setLastQrValue] = useState<string>(
    config.format === 'QRCODE'
      ? config.value
      : SYMBOLOGIES.find((s) => s.id === 'QRCODE')?.sampleValue ?? 'https://gariskode.my.id'
  );

  useEffect(() => setBarHexDraft(config.lineColor), [config.lineColor]);
  useEffect(() => setBgHexDraft(config.background), [config.background]);
  useEffect(() => setTextHexDraft(config.textColor), [config.textColor]);
  useEffect(() => setEyeHexDraft(config.qrEyeColor), [config.qrEyeColor]);
  useEffect(() => setGrad2HexDraft(config.gradientColor2), [config.gradientColor2]);
  useEffect(() => setFrameHexDraft(config.frameColor), [config.frameColor]);

  const isQr = config.format === 'QRCODE';

  useEffect(() => {
    if (!isQr && activeDrawer === 'logo') {
      setActiveDrawer('none');
    }
  }, [isQr, activeDrawer]);

  const canQrStatic = hasFeature('studio_qr_static');
  const canBarcode1d = hasFeature('studio_barcode_1d');
  const canColorGradient = hasFeature('studio_color_gradient');
  const canLogo = hasFeature('studio_logo');
  const canFrame = hasFeature('studio_frame');
  const canQrStyle = hasFeature('studio_qr_style');
  const canLayout1d = hasFeature('studio_layout_1d');
  const canDynamicQr = hasFeature('studio_qr_dynamic');
  const canExportPng = hasFeature('export_png');
  const canExportSvg = hasFeature('export_svg');
  const canExportPngHd = hasFeature('export_png_hd');
  const canExportPdfA4 = hasFeature('export_pdf_a4');
  const canExportDirectPrint = hasFeature('export_direct_print');
  const canExportZip = hasFeature('export_zip');
  const canScannerTest = hasFeature('scanner_camera_upload');
  const canCloudHistory = !isSignedIn || hasFeature('cloud_history');

  const effectivePngScale: PngScale = !canExportPngHd && pngScale > 1 ? 1 : pngScale;

  useEffect(() => {
    if (isAuthLoading) return;
    if (activeDrawer === 'color' && !canColorGradient) setActiveDrawer('none');
    if (activeDrawer === 'logo' && !canLogo) setActiveDrawer('none');
    if (activeDrawer === 'frame' && !canFrame) setActiveDrawer('none');
    if (activeDrawer === 'layout' && !isQr && !canLayout1d) setActiveDrawer('none');
  }, [activeDrawer, canColorGradient, canFrame, canLayout1d, canLogo, isAuthLoading, isQr]);

  const linearSymbologies = useMemo(
    () => SYMBOLOGIES.filter((s) => s.id !== 'QRCODE'),
    []
  );

  const activeSymbology = useMemo(
    () => SYMBOLOGIES.find((s) => s.id === config.format) ?? SYMBOLOGIES[0],
    [config.format]
  );

  const contrast = useMemo(
    () =>
      analyzeScanContrast(
        config.lineColor,
        config.background,
        config.transparentBg,
        config.useGradient,
        config.gradientColor2
      ),
    [
      config.lineColor,
      config.background,
      config.transparentBg,
      config.useGradient,
      config.gradientColor2,
    ]
  );

  const updateConfig = useCallback(
    (patch: Partial<BarcodeConfig>) => {
      const next = { ...config, ...patch };
      if (patch.lineColor) setBarHexDraft(patch.lineColor);
      if (patch.background) setBgHexDraft(patch.background);
      if (patch.textColor) setTextHexDraft(patch.textColor);
      if (patch.qrEyeColor) setEyeHexDraft(patch.qrEyeColor);
      if (patch.gradientColor2) setGrad2HexDraft(patch.gradientColor2);
      if (patch.frameColor) setFrameHexDraft(patch.frameColor);
      onChangeConfig(next);
    },
    [config, onChangeConfig]
  );

  const handleRenderResult = useCallback(
    (result: RenderResult) => {
      setRenderResult((prev) => {
        if (
          prev.valid === result.valid &&
          prev.error === result.error &&
          prev.width === result.width &&
          prev.height === result.height &&
          prev.matrixSize === result.matrixSize
        ) {
          return prev;
        }
        return result;
      });
      onRenderStateChange(result);
    },
    [onRenderStateChange]
  );

  const handleSwitchMode = (targetMode: '1d' | 'qr') => {
    if (targetMode === 'qr' && !canQrStatic && !canDynamicQr) {
      onRequirePremium('studio_qr_static');
      return;
    }
    if (targetMode === '1d' && !canBarcode1d) {
      onRequirePremium('studio_barcode_1d');
      return;
    }
    if (targetMode === 'qr' && !isQr) {
      setLast1dState({ format: config.format, value: config.value });
      updateConfig({
        format: 'QRCODE',
        value: lastQrValue,
        qrMode: !canQrStatic && canDynamicQr ? 'dynamic' : config.qrMode,
      });
    } else if (targetMode === '1d' && isQr) {
      setLastQrValue(config.value);
      updateConfig({
        format: last1dState.format,
        value: last1dState.value,
      });
    }
  };

  const handleFormatChange = (nextFormat: BarcodeFormat) => {
    if (nextFormat !== 'QRCODE' && !canBarcode1d) {
      onRequirePremium('studio_barcode_1d');
      return;
    }
    const sym = SYMBOLOGIES.find((s) => s.id === nextFormat);
    const nextValue = sym ? sym.sampleValue : config.value;
    if (nextFormat !== 'QRCODE') {
      setLast1dState({ format: nextFormat, value: nextValue });
    }
    updateConfig({
      format: nextFormat,
      value: nextValue,
    });
  };

  const handleGenerateRandom = () => {
    if (isQr && !canQrStatic) {
      onRequirePremium('studio_qr_static');
      return;
    }
    if (!isQr && !canBarcode1d) {
      onRequirePremium('studio_barcode_1d');
      return;
    }
    updateConfig({ value: activeSymbology.generateRandom(), qrVersion: 'auto' });
  };

  const handleSwapColors = () => {
    const nextLine = config.background;
    const nextBg = config.lineColor;
    updateConfig({
      lineColor: nextLine,
      background: nextBg,
      transparentBg: false,
      textColor: config.syncTextColor ? nextLine : config.textColor,
      qrEyeColor: config.syncQrEyeColor ? nextLine : config.qrEyeColor,
      frameColor: config.syncFrameColor ? nextLine : config.frameColor,
    });
  };

  const handleDownloadSvg = () => {
    if (!canExportSvg) {
      onRequirePremium('export_svg');
      return;
    }
    const ok = exportBarcodeAsSvg(config);
    if (ok) {
      onNotify('File vektor SVG berhasil diunduh.', 'success');
    } else {
      onNotify('Gagal mengekspor SVG. Periksa validitas kode.', 'error');
    }
  };

  const handleDownloadPng = async () => {
    if (!canExportPng) {
      onRequirePremium('export_png');
      return;
    }
    setIsExportingPng(true);
    const ok = await exportBarcodeAsPng(config, effectivePngScale);
    setIsExportingPng(false);
    if (ok) {
      onNotify(`Gambar PNG ${effectivePngScale}× berhasil diunduh.`, 'success');
    } else {
      onNotify('Gagal mengekspor PNG. Periksa validitas kode.', 'error');
    }
  };

  const handleExportA4Pdf = async (
    copies = 12,
    cols: 2 | 3 | 4 = 3,
    preset: LabelPrintPresetId = 'a4-grid',
    directPrint = false
  ) => {
    if (directPrint && !canExportDirectPrint) {
      onRequirePremium('export_direct_print');
      return;
    }
    if (!directPrint && !canExportPdfA4) {
      onRequirePremium('export_pdf_a4');
      return;
    }
    if (!renderResult.valid) return;
    setIsExportingPdf(true);
    const list = Array.from({ length: copies }, () => config);
    const presetSpec = getLabelPrintPreset(preset);
    const sheetOptions = {
      columns: cols,
      showCutGuides: true,
      preset,
      sheetTitle: `GarisKode · ${activeSymbology.name} (${copies}× ${presetSpec.shortName})`,
    };
    const ok = directPrint
      ? await printStickerSheetPdf(list, sheetOptions)
      : await exportStickerSheetPdf(
          list,
          sheetOptions,
          buildExportFilename(config, 'pdf').replace(
            '.pdf',
            `_${preset}_${copies}label.pdf`
          )
        );
    setIsExportingPdf(false);
    if (ok) {
      onNotify(
        directPrint
          ? `Dialog cetak ${presetSpec.shortName} (${copies} label) siap dicetak.`
          : `PDF ${presetSpec.shortName} (${copies} label) berhasil diunduh.`,
        'success'
      );
    } else {
      onNotify('Gagal menyusun PDF cetak label.', 'error');
    }
  };

  const handleDownloadAllZip = async () => {
    if (!canExportZip) {
      onRequirePremium('export_zip');
      return;
    }
    if (!renderResult.valid) return;
    setIsExportingZip(true);
    try {
      const [pngBlob, pdfBlob] = await Promise.all([
        renderBarcodeToPngBlob(config, effectivePngScale),
        generateSingleDesignPdfBlob(config, activeSymbology.name),
      ]);
      const svgResult = generateBarcodeSvgString(config);

      if (!pngBlob || !svgResult.valid || !svgResult.svgString || !pdfBlob) {
        onNotify('Gagal menyiapkan paket ZIP. Pastikan kode valid.', 'error');
        return;
      }

      const zip = new JSZip();
      zip.file(buildExportFilename(config, 'png', effectivePngScale), pngBlob);
      zip.file(buildExportFilename(config, 'svg'), svgResult.svgString);
      zip.file(buildExportFilename(config, 'pdf'), pdfBlob);

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const zipFilename = buildExportFilename(config, 'zip').replace('.zip', '_paket_lengkap.zip');
      triggerDownload(zipBlob, zipFilename);
      onNotify(`Paket ZIP (PNG ${effectivePngScale}×, SVG, dan PDF) berhasil diunduh.`, 'success');
    } catch {
      onNotify('Gagal membuat arsip ZIP.', 'error');
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleCopySvg = async () => {
    if (!canExportSvg) {
      onRequirePremium('export_svg');
      return;
    }
    const ok = await copyBarcodeSvgToClipboard(config);
    if (ok) {
      setCopiedType('svg');
      onNotify('Kode SVG disalin ke papan klip.', 'success');
      setTimeout(() => setCopiedType(null), 1800);
    } else {
      onNotify('Gagal menyalin kode SVG.', 'error');
    }
  };

  const handleCopyPng = async () => {
    if (!canExportPng) {
      onRequirePremium('export_png');
      return;
    }
    const ok = await copyBarcodePngToClipboard(config, effectivePngScale);
    if (ok) {
      setCopiedType('png');
      onNotify(`Gambar PNG (${effectivePngScale}×) disalin ke papan klip.`, 'success');
      setTimeout(() => setCopiedType(null), 1800);
    } else {
      onNotify('Browser tidak mendukung salin gambar langsung. Gunakan Unduh PNG.', 'error');
    }
  };

  const handleConfirmSave = () => {
    if (!renderResult.valid) return;
    if (!canCloudHistory) {
      onRequirePremium('cloud_history');
      return;
    }
    onSaveToHistory(config, saveLabel);
    setSaveLabel('');
    setShowSaveInput(false);
    onNotify('Desain disimpan ke Riwayat.', 'success');
  };

  const handleReset = () => {
    const nextConfig: BarcodeConfig = isQr
      ? {
          ...DEFAULT_BARCODE_CONFIG,
          format: 'QRCODE',
          value:
            SYMBOLOGIES.find((s) => s.id === 'QRCODE')?.sampleValue ??
            'https://gariskode.my.id/produk/GK-2026',
        }
      : { ...DEFAULT_BARCODE_CONFIG };
    onChangeConfig(nextConfig);
    onNotify('Pengaturan dikembalikan ke standar.', 'success');
  };

  const cycleZoom = () => {
    const order: ZoomLevel[] = ['fit', '100', '150'];
    setZoom(order[(order.indexOf(zoom) + 1) % order.length]);
  };

  const isClassicBlack =
    !config.useGradient &&
    !config.transparentBg &&
    config.background.toUpperCase() === '#FFFFFF' &&
    (config.lineColor.toUpperCase() === '#111827' || config.lineColor.toUpperCase() === '#000000');

  const isIndigoPreset =
    !config.useGradient &&
    !config.transparentBg &&
    config.background.toUpperCase() === '#FFFFFF' &&
    config.lineColor.toUpperCase() === '#4F46E5';

  const scaledWidth = Math.round(renderResult.width * effectivePngScale);
  const scaledHeight = Math.round(renderResult.height * effectivePngScale);
  const useCheckerSurface = config.transparentBg || forceCheckerboard;
  const zoomLabel = zoom === 'fit' ? '100%' : `${zoom}%`;

  const toggleDrawer = (tab: StudioDrawerTab) => {
    if (tab === 'color' && !canColorGradient) {
      onRequirePremium('studio_color_gradient');
      return;
    }
    if (tab === 'logo' && !canLogo) {
      onRequirePremium('studio_logo');
      return;
    }
    if (tab === 'frame' && !canFrame) {
      onRequirePremium('studio_frame');
      return;
    }
    if (tab === 'layout' && !isQr && !canLayout1d) {
      onRequirePremium('studio_layout_1d');
      return;
    }
    setActiveDrawer((prev) => (prev === tab ? 'none' : tab));
  };

  return (
    <div className="max-w-[1360px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 md:pb-10">
      {/* Studio Workspace Header */}
      <div className="mb-5 sm:mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 animate-fade-in">
        <div className="min-w-0">
          <div className="text-[11px] sm:text-xs font-semibold text-[var(--accent-readable)] tracking-wide mb-1">
            Studio Desain · Barcode 1D & QR Code 2D
          </div>
          <h1 className="font-display text-2xl sm:text-[30px] font-bold tracking-tight text-[var(--text-primary)] text-balance leading-tight">
            Generator Barcode{' '}
            <span className="ui-brand-gradient">&amp; QR Code Presisi</span>
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed max-w-2xl">
            Atur gradasi warna, logo tengah, bingkai CTA, hingga cetak stiker PDF A4 siap pakai.
          </p>
        </div>

        {/* High-Contrast Mode Switcher: Barcode 1D | QR Code */}
        <div
          role="group"
          aria-label="Pilih tipe kode"
          className="ui-well grid grid-cols-2 p-1.5 rounded-2xl gap-1.5 w-full sm:w-[340px] lg:w-[320px] shrink-0"
        >
          <button
            type="button"
            onClick={() => handleSwitchMode('1d')}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-3 sm:px-4 text-sm font-semibold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
              !isQr && canBarcode1d
                ? 'ui-mode-active'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {canBarcode1d ? (
              <BarcodeIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            )}
            <span>Barcode 1D</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('qr')}
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-3 sm:px-4 text-sm font-semibold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
              isQr && (canQrStatic || canDynamicQr)
                ? 'ui-mode-active'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {canQrStatic || canDynamicQr ? (
              <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            )}
            <span>QR Code</span>
          </button>
        </div>
      </div>

      {/* Main Responsive Workbench: 2-Column on Desktop, Vertical Stack on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* LEFT COLUMN (Desktop) / TOP CARD (Mobile): Precision Drafting-Ruler Preview Stage */}
        <section className="lg:col-span-7 animate-fade-in-delay-1">
          <div className="ui-panel rounded-2xl overflow-hidden">
            {/* Stage Top Toolbar: Always 1 clean row on mobile & desktop */}
            <div className="px-3.5 sm:px-5 py-3 border-b ui-divider flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] sm:text-xs text-[var(--text-muted)] tabular-nums min-w-0 truncate">
                <span className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/35 font-semibold text-[var(--accent-readable)] shrink-0">
                  {isQr
                    ? config.qrMode === 'dynamic'
                      ? 'QR Dinamis'
                      : 'QR Statis'
                    : activeSymbology.name}
                </span>
                {isQr && renderResult.valid && renderResult.matrixSize && (
                  <>
                    <span className="font-mono font-medium text-[var(--accent-readable)] shrink-0">
                      {renderResult.matrixSize}×{renderResult.matrixSize}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="truncate font-mono">
                  {renderResult.valid && renderResult.width > 0
                    ? `${renderResult.width}×${renderResult.height} px`
                    : 'Tidak valid'}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  ·
                </span>
                <span className="hidden sm:inline shrink-0 font-mono">{contrast.ratio}:1</span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowScanLaser((v) => !v)}
                  title="Pratinjau animasi laser pemindai"
                  className={`btn btn-xs h-9 sm:h-8 min-h-0 px-2.5 text-xs font-semibold rounded-xl ui-btn ${
                    showScanLaser ? 'ui-btn-primary' : 'ui-btn-secondary'
                  }`}
                >
                  <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Laser</span>
                </button>

                <button
                  type="button"
                  onClick={() => setForceCheckerboard((v) => !v)}
                  title="Tampilkan pola transparansi"
                  className={`btn btn-xs h-9 sm:h-8 min-h-0 px-2.5 text-xs font-semibold rounded-xl ui-btn ${
                    useCheckerSurface ? 'ui-btn-primary' : 'ui-btn-secondary'
                  }`}
                >
                  <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Grid</span>
                </button>

                <div
                  role="group"
                  aria-label="Skala pratinjau"
                  className="hidden sm:inline-flex ui-well items-center p-0.5 rounded-xl"
                >
                  {(['fit', '100', '150'] as ZoomLevel[]).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setZoom(level)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
                        zoom === level
                          ? 'ui-seg-active'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {level === 'fit' ? 'Pas' : `${level}%`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Drafting-Ruler Preview Canvas */}
            <div className="relative overflow-hidden">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-4 sm:left-5 right-0 h-4 sm:h-5 ruler-top z-10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-4 sm:top-5 left-0 bottom-0 w-4 sm:w-5 ruler-left z-10"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 w-4 sm:w-5 h-4 sm:h-5 border-r border-b border-[var(--ruler-line)] z-10"
              />

              <div
                className={`relative min-h-[280px] sm:min-h-[400px] pt-10 pb-16 pl-8 pr-4 sm:pt-12 sm:pb-16 sm:px-14 flex items-center justify-center overflow-auto transition-colors duration-200 ${
                  useCheckerSurface ? 'stage-checkerboard' : 'stage-dotgrid'
                }`}
              >
                {!useCheckerSurface && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 ui-stage-spotlight"
                  />
                )}
                {renderResult.valid ? (
                  <div
                    className={`transition-transform duration-200 ease-out origin-center ${
                      zoom === 'fit' ? 'max-w-full' : ''
                    }`}
                    style={{
                      transform:
                        zoom === '150' ? 'scale(1.22)' : zoom === '100' ? 'scale(1)' : 'scale(1)',
                    }}
                  >
                    <div
                      className={`relative rounded-xl overflow-hidden transition-shadow duration-200 max-w-full ${
                        config.transparentBg && config.frameMode === 'none'
                          ? ''
                          : 'shadow-[0_14px_34px_-10px_rgba(15,23,42,0.22),0_2px_8px_rgba(15,23,42,0.06)]'
                      }`}
                    >
                      <BarcodeSvg
                        config={config}
                        onRenderResult={handleRenderResult}
                        className={`block h-auto ${zoom === 'fit' ? 'max-w-full' : 'max-w-none'}`}
                      />
                      {showScanLaser && <AnimatedScannerOverlay variant="surface" />}
                    </div>
                  </div>
                ) : (
                  <div className="ui-panel max-w-sm text-center px-5 py-6 rounded-2xl animate-fade-in">
                    <XCircle className="w-8 h-8 text-red-500 mx-auto mb-2.5" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      Format kode belum sesuai
                    </h2>
                    <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      {renderResult.error}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      {isQr && config.qrVersion !== 'auto' ? (
                        <button
                          type="button"
                          onClick={() => updateConfig({ qrVersion: 'auto' })}
                          className="btn btn-sm h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
                        >
                          Atur Matriks Otomatis
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleGenerateRandom}
                          className="btn btn-sm h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
                        >
                          <Shuffle className="w-4 h-4" aria-hidden="true" />
                          <span>Gunakan Contoh {activeSymbology.name}</span>
                        </button>
                      )}
                    </div>
                    <div className="hidden">
                      <BarcodeSvg config={config} onRenderResult={handleRenderResult} />
                    </div>
                  </div>
                )}
              </div>

              {/* Floating Bottom Stage Status Bar */}
              <div className="pointer-events-none absolute inset-x-0 bottom-2.5 sm:bottom-3 pl-6 pr-3 sm:px-5 flex items-center justify-between gap-2 z-10">
                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={cycleZoom}
                    title="Ganti skala pratinjau"
                    className="ui-btn ui-btn-secondary min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-medium tabular-nums"
                  >
                    <ZoomIn className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                    <span>{zoom === 'fit' ? 'Pas' : zoomLabel}</span>
                    <span className="hidden sm:inline-block h-3.5 w-px bg-[var(--divider)] mx-0.5" aria-hidden="true" />
                    <Maximize2 className="hidden sm:inline-block w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  </button>

                  {renderResult.valid && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!canScannerTest) {
                          onRequirePremium('scanner_camera_upload');
                          return;
                        }
                        onOpenScannerTest();
                      }}
                      title="Uji pemindaian langsung pada desain ini"
                      className="ui-btn ui-btn-secondary min-h-[34px] px-2.5 sm:px-3 py-1 rounded-xl text-[11px] sm:text-xs font-semibold"
                    >
                      {canScannerTest ? (
                        <ScanLine className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                      ) : (
                        <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                      )}
                      <span>{canScannerTest ? 'Uji Pindai' : 'Uji Pindai · Pro'}</span>
                    </button>
                  )}
                </div>

                <div
                  className={`pointer-events-auto min-h-[34px] px-3 py-1 rounded-xl flex items-center gap-1.5 text-[11px] sm:text-xs ${
                    renderResult.valid && contrast.level === 'optimal'
                      ? 'bg-emerald-500/12 border border-emerald-500/35 shadow-sm'
                      : 'ui-panel'
                  }`}
                >
                  {!renderResult.valid ? (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-red-600 dark:text-red-400">
                        Belum Valid
                      </span>
                    </>
                  ) : contrast.level === 'optimal' ? (
                    <>
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                        Siap Diunduh
                      </span>
                      <span aria-hidden="true" className="hidden sm:inline text-emerald-600/70 dark:text-emerald-300/60">
                        ·
                      </span>
                      <span className="hidden sm:inline text-emerald-700/80 dark:text-emerald-200/80">
                        PNG · SVG · PDF · ZIP
                      </span>
                    </>
                  ) : contrast.level === 'caution' ? (
                    <>
                      <AlertTriangle
                        className="w-3.5 h-3.5 text-amber-500 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        {contrast.label}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">
                        ·
                      </span>
                      <span className="font-mono text-[var(--text-muted)] tabular-nums">
                        {contrast.ratio}:1
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" aria-hidden="true" />
                      <span className="font-semibold text-red-600 dark:text-red-400">
                        Kontras {contrast.ratio}:1
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (Desktop) / SECOND CARD (Mobile): Kustomisasi & Input */}
        <aside className="lg:col-span-5 ui-panel rounded-2xl p-4 sm:p-6 space-y-4 animate-fade-in-delay-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
              Kustomisasi & Input
            </h2>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>

          {/* 1. Primary Input Area */}
          {isQr ? (
            <div className="space-y-3.5">
              {/* Static vs Dynamic QR Switch + Inline Matrix Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div
                  role="group"
                  aria-label="Versi QR Statis atau Dinamis"
                  className="ui-well grid grid-cols-2 gap-1 p-1 rounded-xl"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!canQrStatic) {
                        onRequirePremium('studio_qr_static');
                        return;
                      }
                      updateConfig({ qrMode: 'static' });
                    }}
                    className={`min-h-[38px] py-1.5 px-2 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
                      config.qrMode === 'static' && canQrStatic
                        ? 'ui-seg-active'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {!canQrStatic && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                    <span>QR Statis</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!canDynamicQr) {
                        onRequirePremium('studio_qr_dynamic');
                        return;
                      }
                      updateConfig({ qrMode: 'dynamic' });
                    }}
                    className={`min-h-[38px] py-1.5 px-2 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
                      config.qrMode === 'dynamic' && canDynamicQr
                        ? 'ui-seg-active'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {!canDynamicQr && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                    <span>QR Dinamis</span>
                  </button>
                </div>

                {/* Quick Matrix Version Picker (21x21, 25x25, etc.) */}
                <ThemedSelect
                  id="quick-qr-matrix"
                  ariaLabel="Ukuran Matriks QR"
                  prefixLabel="Matriks:"
                  menuTitle="Ukuran Matriks QR"
                  value={String(config.qrVersion)}
                  onChange={(raw) => {
                    if (!canQrStyle) {
                      onRequirePremium('studio_qr_style');
                      return;
                    }
                    const next: QrVersionOption =
                      raw === 'auto' ? 'auto' : (parseInt(raw, 10) as QrVersionOption);
                    updateConfig({ qrVersion: next });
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
                  triggerClassName="min-h-[44px] px-3 py-1 rounded-xl"
                  valueClassName="font-mono text-base sm:text-xs font-semibold"
                  menuMinWidth={260}
                  align="right"
                />
              </div>

              {config.qrMode === 'dynamic' && (isAuthLoading || canDynamicQr) ? (
                <DynamicQrPanel
                  slug={config.dynamicSlug}
                  baseUrl={config.dynamicBaseUrl}
                  links={dynamicLinks}
                  loadingLinks={loadingDynamicLinks}
                  isSignedIn={isSignedIn}
                  isAuthLoading={isAuthLoading}
                  hasFeature={hasFeature}
                  onRequirePremium={onRequirePremium}
                  onOpenAccountModal={onOpenAccountModal}
                  onRefreshLinks={onRefreshDynamicLinks}
                  onChangeSlug={(nextSlug) => updateConfig({ dynamicSlug: nextSlug })}
                  onChangeBaseUrl={(nextBaseUrl) =>
                    updateConfig({ dynamicBaseUrl: nextBaseUrl })
                  }
                  onSaveLink={onSaveDynamicLink}
                  onToggleActive={onToggleDynamicActive}
                  onRemoveLink={onRemoveDynamicLink}
                  onFetchAnalytics={onFetchDynamicAnalytics}
                  onTestDynamicScan={onTestDynamicScan}
                  onNotify={onNotify}
                />
              ) : canQrStatic ? (
                <QrTemplateBuilder
                  value={config.value}
                  onChangeValue={(val) => updateConfig({ value: val })}
                  valid={renderResult.valid}
                  onRandomSample={handleGenerateRandom}
                  hasFeature={hasFeature}
                  onRequirePremium={onRequirePremium}
                  onNotify={onNotify}
                />
              ) : (
                <div className="ui-well rounded-2xl p-4 space-y-2.5 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                    <Lock className="w-4 h-4 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                    <span>Generator QR Code Statis khusus paket Premium</span>
                  </div>
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    Aktifkan paket Premium untuk membuat dan mengedit QR Code statis secara bebas.
                  </p>
                  <button
                    type="button"
                    onClick={() => onRequirePremium('studio_qr_static')}
                    className="btn btn-sm h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary"
                  >
                    Buka Paket Premium
                  </button>
                </div>
              )}
            </div>
          ) : !canBarcode1d ? (
            <div className="ui-well rounded-2xl p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                <Lock className="w-4 h-4 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                <span>Generator Barcode 1D khusus paket Premium</span>
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Aktifkan paket Premium untuk membuat barcode produk EAN-13, Code 128, UPC, dan simbologi 1D lainnya.
              </p>
              <button
                type="button"
                onClick={() => onRequirePremium('studio_barcode_1d')}
                className="btn btn-sm h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary"
              >
                Buka Paket Premium
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <div
                  className={`ui-input flex items-center gap-2.5 min-h-[46px] px-3.5 py-2 rounded-xl ${
                    !renderResult.valid ? '!border-red-500' : ''
                  }`}
                >
                  <label
                    htmlFor="barcode-value"
                    className="text-xs sm:text-sm text-[var(--text-muted)] whitespace-nowrap shrink-0"
                  >
                    Isi Kode:
                  </label>
                  <input
                    id="barcode-value"
                    type="text"
                    value={config.value}
                    onChange={(e) => updateConfig({ value: e.target.value })}
                    placeholder={activeSymbology.sampleValue}
                    spellCheck={false}
                    className="flex-1 min-w-0 bg-transparent font-mono text-base sm:text-sm font-medium text-[var(--text-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateRandom}
                    title="Buat contoh kode valid"
                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer shrink-0 rounded-lg"
                  >
                    <Shuffle className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-[var(--text-muted)] px-1">
                  <span>Teks / Nilai Barcode</span>
                  <span className="font-mono tabular-nums">{config.value.length} kar</span>
                </div>
              </div>

              <ThemedSelect
                id="barcode-format"
                ariaLabel="Tipe Simbologi Barcode"
                prefixLabel="Tipe:"
                menuTitle="Simbologi Barcode 1D"
                value={config.format}
                onChange={(val) => handleFormatChange(val as BarcodeFormat)}
                options={linearSymbologies.map((sym) => ({
                  value: sym.id,
                  label: sym.name,
                  hint: sym.shortDesc,
                }))}
                triggerClassName="min-h-[46px] px-3.5 py-2 rounded-xl"
                valueClassName="text-base sm:text-sm font-medium"
                menuMinWidth={270}
              />
            </div>
          )}

          {/* 2. Symmetrical Quick Color & Feature Studio Drawers */}
          <div className="space-y-2 pt-1">
            {/* Row 1: Quick Color Presets */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateConfig({
                    useGradient: false,
                    lineColor: '#111827',
                    background: '#FFFFFF',
                    transparentBg: false,
                    textColor: '#111827',
                    syncTextColor: true,
                    qrEyeColor: '#111827',
                    syncQrEyeColor: true,
                  })
                }
                className={`ui-btn min-h-[42px] px-2.5 py-2 text-xs rounded-xl border ${
                  isClassicBlack
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'ui-btn-secondary'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full bg-[#111827] border border-black/15 shrink-0"
                />
                <span>Hitam</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateConfig({
                    useGradient: false,
                    lineColor: '#4F46E5',
                    background: '#FFFFFF',
                    transparentBg: false,
                    textColor: '#4F46E5',
                    syncTextColor: true,
                    qrEyeColor: '#4F46E5',
                    syncQrEyeColor: true,
                  })
                }
                className={`ui-btn min-h-[42px] px-2.5 py-2 text-xs rounded-xl border ${
                  isIndigoPreset
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'ui-btn-secondary'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full bg-[#4F46E5] shrink-0"
                />
                <span>Indigo</span>
              </button>

              <button
                type="button"
                onClick={() => toggleDrawer('color')}
                className={`ui-btn min-h-[42px] px-2.5 py-2 text-xs rounded-xl border ${
                  activeDrawer === 'color' || config.useGradient || (!isClassicBlack && !isIndigoPreset)
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'ui-btn-secondary'
                }`}
              >
                {canColorGradient ? (
                  <span
                    aria-hidden="true"
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{
                      background:
                        'conic-gradient(#EF4444, #F59E0B, #10B981, #3B82F6, #8B5CF6, #EF4444)',
                    }}
                  />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span>{config.useGradient ? 'Gradasi' : 'Warna'}</span>
              </button>
            </div>

            {/* Row 2: Studio Feature Drawers (Logo [QR], Bingkai/Label, Gaya & Ukuran) */}
            <div className={`grid gap-2 ${isQr ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {isQr && (
                <button
                  type="button"
                  onClick={() => toggleDrawer('logo')}
                  className={`ui-btn min-h-[42px] px-2.5 py-2 text-xs rounded-xl border ${
                    activeDrawer === 'logo' || config.qrLogoPreset !== 'none'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'ui-btn-secondary'
                  }`}
                >
                  {canLogo ? (
                    <ImagePlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                  )}
                  <span>Logo</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => toggleDrawer('frame')}
                className={`ui-btn min-h-[42px] px-2.5 py-2 text-xs rounded-xl border ${
                  activeDrawer === 'frame' || config.frameMode !== 'none'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'ui-btn-secondary'
                }`}
              >
                {canFrame ? (
                  <Frame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span>Bingkai</span>
              </button>

              <button
                type="button"
                onClick={() => toggleDrawer('layout')}
                className={`ui-btn min-h-[42px] px-2.5 py-2 text-xs rounded-xl border ${
                  activeDrawer === 'layout'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'ui-btn-secondary'
                }`}
              >
                {!isQr && !canLayout1d ? (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                ) : (
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{isQr ? 'Gaya & Mata' : 'Tata Letak'}</span>
              </button>
            </div>
          </div>

          {/* 3. Active Expandable Drawer */}
          <StudioDrawers
            activeDrawer={activeDrawer}
            config={config}
            isQr={isQr}
            matrixSize={renderResult.matrixSize}
            barHexDraft={barHexDraft}
            bgHexDraft={bgHexDraft}
            textHexDraft={textHexDraft}
            eyeHexDraft={eyeHexDraft}
            grad2HexDraft={grad2HexDraft}
            frameHexDraft={frameHexDraft}
            onBarHexDraft={setBarHexDraft}
            onBgHexDraft={setBgHexDraft}
            onTextHexDraft={setTextHexDraft}
            onEyeHexDraft={setEyeHexDraft}
            onGrad2HexDraft={setGrad2HexDraft}
            onFrameHexDraft={setFrameHexDraft}
            onUpdateConfig={updateConfig}
            onSwapColors={handleSwapColors}
            onExportA4Pdf={handleExportA4Pdf}
            isExportingPdf={isExportingPdf}
            canExport={renderResult.valid}
            hasFeature={hasFeature}
            onRequirePremium={onRequirePremium}
            onNotify={onNotify}
          />

          {/* 4. Prominent Export Buttons + All-in-One ZIP Bundle (PNG + SVG + PDF) */}
          <div className="pt-2 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!renderResult.valid || isExportingPng}
                className="btn h-12 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-primary tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                {canExportPng ? (
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {isExportingPng
                    ? 'Memproses...'
                    : !canExportPng
                      ? 'Unduh PNG · Pro'
                      : renderResult.valid && scaledWidth > 0
                        ? `Unduh PNG (${scaledWidth}×${scaledHeight}px)`
                        : 'Unduh PNG'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadSvg}
                disabled={!renderResult.valid}
                className="btn h-12 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
              >
                {canExportSvg ? (
                  <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span>{canExportSvg ? 'Ekspor SVG' : 'Ekspor SVG · Pro'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleDownloadAllZip}
              disabled={!renderResult.valid || isExportingZip}
              className="w-full btn h-11 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary border-[var(--accent)]/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              {canExportZip ? (
                <Archive className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
              )}
              <span>
                {isExportingZip
                  ? 'Mengemas PNG, SVG & PDF...'
                  : canExportZip
                    ? 'Unduh Paket ZIP (PNG · SVG · PDF)'
                    : 'Paket ZIP (PNG · SVG · PDF) · Pro'}
              </span>
            </button>
          </div>

          {/* 5. Compact Scale, PDF A4, Clipboard & Save Utility Strip */}
          <div className="pt-3 border-t ui-divider flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label="Skala PNG"
              className="ui-well inline-flex items-center p-0.5 rounded-lg"
            >
              {([1, 2, 4] as PngScale[]).map((s) => {
                const lockedScale = s > 1 && !canExportPngHd;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      if (lockedScale) {
                        onRequirePremium('export_png_hd');
                        return;
                      }
                      onChangePngScale(s);
                    }}
                    title={lockedScale ? `Resolusi HD ${s}× khusus Premium` : `Skala PNG ${s}×`}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-all cursor-pointer tabular-nums inline-flex items-center gap-1 ${
                      effectivePngScale === s
                        ? 'ui-seg-active'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span>{s}×</span>
                    {lockedScale && <Lock className="w-2.5 h-2.5 opacity-75" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => handleExportA4Pdf(12, 3)}
                disabled={!renderResult.valid || isExportingPdf}
                title="Unduh lembar stiker A4 siap cetak (12 stiker)"
                className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-ghost"
              >
                {canExportPdfA4 ? (
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                )}
                <span>{isExportingPdf ? 'PDF...' : 'PDF A4'}</span>
              </button>

              <button
                type="button"
                onClick={handleCopyPng}
                disabled={!renderResult.valid}
                className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-ghost"
              >
                {copiedType === 'png' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                ) : canExportPng ? (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                )}
                <span>Salin</span>
              </button>

              <button
                type="button"
                onClick={handleCopySvg}
                disabled={!renderResult.valid}
                className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-ghost"
              >
                {copiedType === 'svg' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                ) : canExportSvg ? (
                  <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                )}
                <span>SVG</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!canCloudHistory) {
                    onRequirePremium('cloud_history');
                    return;
                  }
                  setShowSaveInput((v) => !v);
                }}
                disabled={!renderResult.valid}
                className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-ghost"
              >
                {canCloudHistory ? (
                  <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                )}
                <span>Simpan</span>
              </button>
            </div>
          </div>

          {/* Inline Save Preset Drawer */}
          {showSaveInput && (
            <div className="pt-3 border-t ui-divider flex items-center gap-2 animate-fade-in">
              <input
                type="text"
                value={saveLabel}
                onChange={(e) => setSaveLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleConfirmSave();
                }}
                placeholder={`Nama preset (mis. ${config.value.slice(0, 16)})`}
                className="flex-1 min-w-0 px-3 py-2 text-base sm:text-xs rounded-xl ui-input"
              />
              <button
                type="button"
                onClick={handleConfirmSave}
                className="btn btn-xs h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary"
              >
                Simpan
              </button>
            </div>
          )}
        </aside>
      </div>

      <ThermalLabelPreviewSection
        config={config}
        isValid={renderResult.valid}
        isExportingPdf={isExportingPdf}
        isAuthLoading={isAuthLoading}
        hasFeature={hasFeature}
        getFeatureDecision={getFeatureDecision}
        onRequirePremium={onRequirePremium}
        onExportThermalPdf={(copies, preset, directPrint) => {
          void handleExportA4Pdf(copies, 3, preset, directPrint);
        }}
      />
    </div>
  );
}
