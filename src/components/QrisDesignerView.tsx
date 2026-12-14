import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Crown,
  Download,
  FileCode2,
  FileDown,
  ImagePlus,
  ImageUp,
  Lock,
  Printer,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { FeatureKey, QrEyeStyle, QrModuleStyle } from '../types/barcode';
import type { FeatureAccessDecision } from '../utils/featureAccess';
import { detectAndCloneFromImage } from '../utils/codeDetector';
import {
  buildQrisCardSvgString,
  DEFAULT_QRIS_STYLE,
  exportQrisCardAsPdf,
  exportQrisCardAsPng,
  exportQrisCardAsSvg,
  formatIdrCurrency,
  QRIS_THEMES,
  renderQrisCardToPngBlob,
  type QrisCardLayout,
  type QrisDesignStyle,
  type QrisPdfPaper,
} from '../utils/qrisCardRenderer';
import { parseQrisPayload, type QrisParsedData } from '../utils/qrisParser';
import { AnimatedScannerOverlay } from './AnimatedScannerOverlay';
import { ThemedSelect } from './ThemedSelect';

interface QrisDesignerViewProps {
  initialQris: QrisParsedData | null;
  onQrisLoaded: (parsed: QrisParsedData | null) => void;
  hasFeature: (key: FeatureKey) => boolean;
  getFeatureDecision?: (key: FeatureKey) => FeatureAccessDecision;
  onRequirePremium: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const PDF_PAPER_OPTIONS: Array<{ value: QrisPdfPaper; label: string }> = [
  { value: 'a5', label: 'A5 Tent-Card (148 × 210 mm)' },
  { value: 'a6', label: 'A6 Meja Kasir (105 × 148 mm)' },
  { value: 'a4-2up', label: 'A4 Hemat (2 Kartu / Lembar)' },
  { value: 'thermal-100x150', label: 'Thermal Resi (100 × 150 mm)' },
];

const QR_MODULE_OPTIONS: Array<{ id: QrModuleStyle; label: string }> = [
  { id: 'square', label: 'Kotak' },
  { id: 'rounded', label: 'Halus' },
  { id: 'dots', label: 'Titik' },
];

const QR_EYE_OPTIONS: Array<{ id: QrEyeStyle; label: string }> = [
  { id: 'square', label: 'Kotak' },
  { id: 'rounded', label: 'Halus' },
  { id: 'circle', label: 'Bulat' },
  { id: 'leaf', label: 'Daun' },
];

async function compressLogoFileToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar logo.'));
      el.src = objectUrl;
    });
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia.');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function QrisDesignerView({
  initialQris,
  onQrisLoaded,
  hasFeature,
  getFeatureDecision,
  onRequirePremium,
  onNotify,
}: QrisDesignerViewProps) {
  const canQrisDesigner = hasFeature('qris_designer');
  const qrisDecision: FeatureAccessDecision = getFeatureDecision
    ? getFeatureDecision('qris_designer')
    : canQrisDesigner
      ? 'allowed'
      : 'premium_required';
  const canQrisExport = hasFeature('qris_export');
  const cameraMountId = 'gariskode-qris-camera-region';
  const fileDecoderMountId = 'gariskode-qris-file-decoder';

  const cameraScannerRef = useRef<Html5Qrcode | null>(null);
  const startAttemptRef = useRef(0);
  const qrisUploadInputRef = useRef<HTMLInputElement | null>(null);
  const logoUploadInputRef = useRef<HTMLInputElement | null>(null);

  const [qrisData, setQrisData] = useState<QrisParsedData | null>(initialQris);
  const [style, setStyle] = useState<QrisDesignStyle>(DEFAULT_QRIS_STYLE);
  const [pdfPaper, setPdfPaper] = useState<QrisPdfPaper>('a5');

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [scanRejectionMsg, setScanRejectionMsg] = useState<string | null>(null);

  const [isVerifyingDesign, setIsVerifyingDesign] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    checked: boolean;
    passed: boolean;
    message: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState<'png' | 'pdf' | 'print' | null>(null);

  useEffect(() => {
    if (initialQris) {
      setQrisData(initialQris);
      setVerifyResult(null);
      setScanRejectionMsg(null);
    }
  }, [initialQris]);

  // Reset scan-test badge whenever visual style changes
  useEffect(() => {
    setVerifyResult(null);
  }, [style, qrisData]);

  const releaseVideoTracks = useCallback(() => {
    const container = document.getElementById(cameraMountId);
    if (!container) return;
    container.querySelectorAll('video').forEach((video) => {
      const stream = video.srcObject as MediaStream | null;
      if (stream) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore stop errors
          }
        });
        video.srcObject = null;
      }
    });
  }, []);

  const stopCamera = useCallback(async () => {
    startAttemptRef.current += 1;
    const instance = cameraScannerRef.current;
    cameraScannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore cleanup errors
      }
    }
    releaseVideoTracks();
    const container = document.getElementById(cameraMountId);
    if (container) container.innerHTML = '';
    setIsCameraActive(false);
    setIsStartingCamera(false);
  }, [releaseVideoTracks]);

  const ensureVideoPlayback = useCallback(async () => {
    const container = document.getElementById(cameraMountId);
    const video = container?.querySelector('video');
    if (!video) return;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'cover';
    video.style.display = 'block';
    try {
      await video.play();
    } catch {
      // Retry via metadata event below
    }
    if (video.readyState >= 2 && video.videoWidth > 0) return;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        video.removeEventListener('loadedmetadata', onReady);
        video.removeEventListener('playing', onReady);
        window.clearTimeout(timer);
        resolve();
      };
      const onReady = () => {
        void video.play().catch(() => {});
        finish();
      };
      const timer = window.setTimeout(finish, 1800);
      video.addEventListener('loadedmetadata', onReady, { once: true });
      video.addEventListener('playing', onReady, { once: true });
    });
  }, []);

  const acceptScannedText = useCallback(
    (decodedText: string): boolean => {
      const parsed = parseQrisPayload(decodedText);
      if (!parsed) {
        const msg =
          'Kode QR terbaca, tetapi bukan standar QRIS Indonesia (EMVCo 000201 / ID). Silakan pindai QRIS pembayaran toko Anda.';
        setScanRejectionMsg(msg);
        onNotify(msg, 'error');
        return false;
      }
      setScanRejectionMsg(null);
      setQrisData(parsed);
      onQrisLoaded(parsed);
      void stopCamera();
      onNotify(
        `QRIS ${parsed.merchantName} (NMID: ${parsed.nmid}) terdeteksi! Desain modern langsung dibuat.`,
        'success'
      );
      return true;
    },
    [onNotify, onQrisLoaded, stopCamera]
  );

  const startCamera = useCallback(
    async (facing: 'environment' | 'user' = cameraFacing) => {
      await stopCamera();
      const attemptId = ++startAttemptRef.current;
      setCameraError(null);
      setScanRejectionMsg(null);
      setIsStartingCamera(true);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setIsStartingCamera(false);
        setCameraError(
          !window.isSecureContext
            ? 'Akses kamera membutuhkan koneksi HTTPS. Gunakan Unggah Foto QRIS di sebelah kanan.'
            : 'Browser tidak mendukung kamera langsung. Gunakan Unggah Foto QRIS.'
        );
        return;
      }

      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      if (attemptId !== startAttemptRef.current) return;

      const mountEl = document.getElementById(cameraMountId);
      if (!mountEl) {
        setIsStartingCamera(false);
        setCameraError('Area tampilan kamera belum siap. Coba lagi.');
        return;
      }
      mountEl.innerHTML = '';

      const scanConfig = {
        fps: 10,
        disableFlip: false,
        qrbox: (vw: number, vh: number) => {
          const minEdge = Math.min(vw, vh);
          const edge = Math.max(60, Math.min(260, Math.floor(minEdge * 0.74)));
          return {
            width: Math.min(edge, Math.max(60, vw - 8)),
            height: Math.min(edge, Math.max(60, vh - 8)),
          };
        },
      };

      const onDecodedSuccess = (decodedText: string) => {
        acceptScannedText(decodedText);
      };

      try {
        const scanner = new Html5Qrcode(cameraMountId, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        cameraScannerRef.current = scanner;

        try {
          await scanner.start({ facingMode: facing }, scanConfig, onDecodedSuccess, () => {});
        } catch (primaryErr) {
          const msg = String(primaryErr ?? '').toLowerCase();
          if (msg.includes('notallowed') || msg.includes('permission') || msg.includes('denied')) {
            throw primaryErr;
          }
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) throw primaryErr;
          const preferRear = facing === 'environment';
          const picked =
            cameras.find((cam) => {
              const label = (cam.label || '').toLowerCase();
              return preferRear
                ? label.includes('back') || label.includes('rear') || label.includes('environment')
                : label.includes('front') || label.includes('user');
            }) ?? (preferRear ? cameras[cameras.length - 1] : cameras[0]);
          await scanner.start(picked.id, scanConfig, onDecodedSuccess, () => {});
        }

        if (attemptId !== startAttemptRef.current) {
          try {
            if (scanner.isScanning) await scanner.stop();
            scanner.clear();
          } catch {
            // Ignore cleanup errors
          }
          releaseVideoTracks();
          return;
        }

        await ensureVideoPlayback();
        if (attemptId !== startAttemptRef.current) return;
        setIsCameraActive(true);
      } catch (err) {
        if (attemptId !== startAttemptRef.current) return;
        cameraScannerRef.current = null;
        releaseVideoTracks();
        setIsCameraActive(false);
        const errText = String(err ?? '').toLowerCase();
        if (errText.includes('notallowed') || errText.includes('permission') || errText.includes('denied')) {
          setCameraError(
            'Izin kamera ditolak. Aktifkan izin kamera di browser atau unggah gambar/screenshot QRIS.'
          );
        } else {
          setCameraError(
            'Kamera tidak tersedia pada perangkat ini. Silakan unggah foto / screenshot QRIS Anda.'
          );
        }
      } finally {
        if (attemptId === startAttemptRef.current) {
          setIsStartingCamera(false);
        }
      }
    },
    [acceptScannedText, cameraFacing, ensureVideoPlayback, releaseVideoTracks, stopCamera]
  );

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const handleAnalyzeUploadedFile = useCallback(
    async (file: File) => {
      setIsAnalyzingImage(true);
      setScanRejectionMsg(null);
      try {
        const analysis = await detectAndCloneFromImage(file, fileDecoderMountId);
        if (!analysis || analysis.kind !== 'qr') {
          const msg =
            'QR Code tidak ditemukan di gambar tersebut. Pastikan gambar QRIS tidak terpotong dan cukup tajam.';
          setScanRejectionMsg(msg);
          onNotify(msg, 'error');
          return;
        }
        acceptScannedText(analysis.decodedText);
      } catch {
        onNotify('Gagal membaca gambar QRIS. Gunakan format PNG, JPG, atau WebP.', 'error');
      } finally {
        setIsAnalyzingImage(false);
      }
    },
    [acceptScannedText, onNotify]
  );

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Pilih file gambar PNG, JPG, atau WebP untuk logo toko.', 'error');
      return;
    }
    try {
      const dataUrl = await compressLogoFileToDataUrl(file);
      setStyle((prev) => ({ ...prev, storeLogoDataUrl: dataUrl }));
      onNotify('Logo toko dipasang di header desain QRIS.', 'success');
    } catch {
      onNotify('Gagal memuat gambar logo.', 'error');
    }
  };

  // Safe Blob URL preview for the live SVG poster
  const svgPreview = useMemo(() => {
    if (!qrisData) return null;
    return buildQrisCardSvgString(qrisData, style);
  }, [qrisData, style]);

  const [svgBlobUrl, setSvgBlobUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!svgPreview) {
      setSvgBlobUrl(null);
      return;
    }
    const blob = new Blob([svgPreview.svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setSvgBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [svgPreview]);

  const handleVerifyRedesignedScan = async () => {
    if (!qrisData) return;
    setIsVerifyingDesign(true);
    setVerifyResult(null);
    try {
      const pngResult = await renderQrisCardToPngBlob(qrisData, style, 2);
      if (!pngResult) throw new Error('Render gagal');
      const file = new File([pngResult.blob], 'qris-verify.png', { type: 'image/png' });
      const analysis = await detectAndCloneFromImage(file, fileDecoderMountId);
      if (!analysis || analysis.decodedText !== qrisData.rawPayload) {
        setVerifyResult({
          checked: true,
          passed: false,
          message:
            'Desain belum terbaca sempurna. Coba ubah warna QR ke Hitam Klasik atau gaya modul ke Kotak / Halus.',
        });
        onNotify('Uji pindai gagal. Gunakan tinta QR Hitam Klasik untuk keamanan maksimal.', 'error');
        return;
      }
      setVerifyResult({
        checked: true,
        passed: true,
        message: `Lolos uji pindai 100%! Payload EMVCo & CRC-16 (${qrisData.crcHex}) terbaca identik persis seperti QRIS asli.`,
      });
      onNotify('Desain QRIS modern terverifikasi 100% akurat & siap bayar!', 'success');
    } catch {
      setVerifyResult({
        checked: true,
        passed: false,
        message: 'Pemindai gagal menguji gambar. Coba warna tinta QR Hitam Klasik.',
      });
      onNotify('Uji pindai gagal.', 'error');
    } finally {
      setIsVerifyingDesign(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!canQrisExport) {
      onRequirePremium('qris_export');
      return;
    }
    if (!qrisData) return;
    setIsExporting('png');
    try {
      const ok = await exportQrisCardAsPng(qrisData, style);
      if (ok) onNotify('Kartu QRIS Modern (PNG HD) berhasil diunduh.', 'success');
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadSvg = () => {
    if (!canQrisExport) {
      onRequirePremium('qris_export');
      return;
    }
    if (!qrisData) return;
    exportQrisCardAsSvg(qrisData, style);
    onNotify('Desain vektor QRIS (SVG) berhasil diunduh.', 'success');
  };

  const handleExportPdf = async (directPrint: boolean) => {
    if (!canQrisExport) {
      onRequirePremium('qris_export');
      return;
    }
    if (!qrisData) return;
    setIsExporting(directPrint ? 'print' : 'pdf');
    try {
      const ok = await exportQrisCardAsPdf(qrisData, style, pdfPaper, directPrint);
      if (ok && !directPrint) {
        onNotify('Dokumen PDF siap cetak berhasil diunduh.', 'success');
      }
    } finally {
      setIsExporting(null);
    }
  };

  const handleResetToRescan = () => {
    setQrisData(null);
    onQrisLoaded(null);
    setVerifyResult(null);
    setScanRejectionMsg(null);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 md:pb-12">
      <div id={fileDecoderMountId} className="hidden" aria-hidden="true" />

      <input
        ref={qrisUploadInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleAnalyzeUploadedFile(file);
        }}
        className="hidden"
      />

      <input
        ref={logoUploadInputRef}
        type="file"
        accept="image/*"
        onChange={handleLogoUpload}
        className="hidden"
      />

      {/* Page Header */}
      <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3 animate-fade-in">
        <div>
          <h1 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] text-balance">
            Studio Desain QRIS Modern
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl">
            Ubah tampilan kartu QRIS toko Anda agar lebih cantik, rapi, dan siap cetak tanpa mengubah Nama Toko, NMID, atau data pembayaran EMVCo aslinya.
          </p>
        </div>

        {qrisData && (
          <button
            type="button"
            onClick={handleResetToRescan}
            className="btn btn-sm h-10 min-h-0 px-3.5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary shrink-0 self-start sm:self-auto"
          >
            <ScanLine className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
            <span>Pindai / Unggah QRIS Lain</span>
          </button>
        )}
      </div>

      {/* ====================================================================
          STEP 0: PREMIUM GATE FOR QRIS DESIGNER
          ==================================================================== */}
      {!canQrisDesigner ? (
        <div className="ui-panel rounded-2xl p-6 sm:p-10 text-center max-w-2xl mx-auto space-y-4 animate-fade-in">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center mx-auto">
            {qrisDecision === 'login_required' ? (
              <Lock className="w-7 h-7" aria-hidden="true" />
            ) : (
              <Crown className="w-7 h-7" aria-hidden="true" />
            )}
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
            {qrisDecision === 'login_required'
              ? 'Studio Desain QRIS Modern Memerlukan Login Akun'
              : 'Studio Desain QRIS Modern Khusus Paket Premium'}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-lg mx-auto">
            Pindai QRIS kasir Anda untuk mengekstrak Nama Toko &amp; NMID asli secara aman, lalu ubah tampilan kartu standee menjadi lebih modern, berlogo toko, dan siap cetak A5/A6/Thermal.
          </p>
          <button
            type="button"
            onClick={() => onRequirePremium('qris_designer')}
            className="btn h-11 min-h-0 px-5 text-sm rounded-xl ui-btn ui-btn-primary"
          >
            {qrisDecision === 'login_required' ? (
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
      ) : !qrisData ? (
        <div className="space-y-5 animate-fade-in">
          <div className="ui-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[var(--accent-readable)]">
                Langkah Wajib 1 dari 2 · Deteksi Identitas QRIS Asli
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                Untuk menjaga keaslian transaksi, pindai kamera atau unggah gambar/screenshot QRIS Anda terlebih dahulu. Sistem otomatis membaca <strong>Nama Toko</strong>, <strong>NMID</strong>, dan <strong>Penyelenggara</strong> lalu langsung menyusun desain modernnya.
              </p>
            </div>
          </div>

          {scanRejectionMsg && (
            <div className="ui-panel rounded-2xl p-4 border border-red-500/35 flex items-start gap-3 text-xs text-red-600 dark:text-red-400">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{scanRejectionMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Upload / Drag-Drop QRIS Screenshot */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith('image/')) {
                  void handleAnalyzeUploadedFile(file);
                }
              }}
              className={`lg:col-span-6 relative overflow-hidden ui-panel rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center border-2 border-dashed transition-colors ${
                isDragOver ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'ui-divider'
              }`}
            >
              {isAnalyzingImage && <AnimatedScannerOverlay variant="surface" fast />}
              <div className="w-14 h-14 rounded-2xl ui-well flex items-center justify-center mb-4">
                <ImageUp className="w-7 h-7 text-[var(--accent-readable)]" aria-hidden="true" />
              </div>
              <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
                Unggah Foto / Screenshot QRIS
              </h2>
              <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-muted)] max-w-md leading-relaxed">
                Mendukung screenshot dari aplikasi GoPay Merchant, BCA Merchant, BRI, Mandiri, DANA Bisnis, ShopeePay, hingga foto stiker kasir.
              </p>
              <button
                type="button"
                disabled={isAnalyzingImage}
                onClick={() => qrisUploadInputRef.current?.click()}
                className="mt-5 btn h-11 min-h-0 px-5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
              >
                <ImageUp className="w-4 h-4" aria-hidden="true" />
                <span>{isAnalyzingImage ? 'Membaca QRIS...' : 'Pilih Gambar QRIS dari Galeri'}</span>
              </button>
            </div>

            {/* Live Camera Scanner for Physical QRIS */}
            <div className="lg:col-span-6 ui-panel rounded-2xl overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b ui-divider flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                  <Camera className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
                  <span>Pindai Kamera ke QRIS Fisik</span>
                </div>

                <div className="flex items-center gap-1.5">
                  {isCameraActive && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = cameraFacing === 'environment' ? 'user' : 'environment';
                        setCameraFacing(next);
                        void startCamera(next);
                      }}
                      className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-xl ui-btn ui-btn-secondary"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Balik</span>
                    </button>
                  )}

                  {isCameraActive ? (
                    <button
                      type="button"
                      onClick={() => void stopCamera()}
                      className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary text-red-500"
                    >
                      <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Matikan</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isStartingCamera}
                      onClick={() => void startCamera(cameraFacing)}
                      className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isStartingCamera ? 'Membuka...' : 'Aktifkan Kamera'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-center bg-[var(--stage-bg)]">
                <div
                  className={`relative rounded-xl overflow-hidden bg-slate-950 ${
                    isCameraActive || isStartingCamera ? 'h-[280px] sm:h-[310px]' : 'hidden'
                  }`}
                >
                  <div id={cameraMountId} className="w-full h-full" />
                  {isStartingCamera && !isCameraActive && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950/85 text-white text-xs">
                      <RefreshCw className="w-6 h-6 animate-spin text-[var(--accent)]" aria-hidden="true" />
                      <span>Menghubungkan ke kamera...</span>
                    </div>
                  )}
                  {isCameraActive && (
                    <AnimatedScannerOverlay
                      variant="camera"
                      caption="Arahkan ke kode QRIS — otomatis mendeteksi ID toko"
                    />
                  )}
                </div>

                {!isCameraActive && !isStartingCamera && (
                  <div className="min-h-[220px] rounded-xl border border-dashed ui-divider flex flex-col items-center justify-center text-center px-5 py-6">
                    <Camera className="w-8 h-8 text-[var(--text-muted)] mb-2.5" aria-hidden="true" />
                    <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                      Scan Standee atau Stiker QRIS Meja Kasir
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)] max-w-xs leading-relaxed">
                      Begitu QRIS terbaca, Nama Toko, NMID, dan kriteria usaha langsung diekstrak ke Studio Desain.
                    </p>
                    {cameraError && (
                      <p className="mt-2.5 text-xs text-red-500 max-w-sm leading-relaxed">
                        {cameraError}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={isStartingCamera}
                      onClick={() => void startCamera(cameraFacing)}
                      className="mt-4 btn btn-sm h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                    >
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      <span>Mulai Kamera</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ====================================================================
           STEP 2: MODERN QRIS DESIGNER WORKSPACE
           ==================================================================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start animate-fade-in">
          {/* LEFT: Verified QRIS Spec + Modern Styling Controls */}
          <section className="lg:col-span-7 space-y-5">
            {/* Verified Identity Summary (Read-only, 100% preserved) */}
            <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                      {qrisData.merchantName}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {qrisData.isDynamic ? 'QRIS Dinamis' : 'QRIS Statis'} · Checksum CRC-16{' '}
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {qrisData.crcHex || '-'}
                      </span>{' '}
                      {qrisData.crcValid ? '(Valid)' : ''}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs border-t ui-divider pt-3">
                <div className="ui-well rounded-xl px-3 py-2.5">
                  <div className="text-[11px] text-[var(--text-muted)]">NMID / ID Toko</div>
                  <div className="font-mono font-bold text-[var(--text-primary)] tabular-nums mt-0.5 break-all">
                    {qrisData.nmid}
                  </div>
                </div>
                <div className="ui-well rounded-xl px-3 py-2.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Penyelenggara &amp; Terminal</div>
                  <div className="font-semibold text-[var(--text-primary)] mt-0.5 truncate">
                    {qrisData.acquirerLabel} · {qrisData.merchantCriteria} · {qrisData.terminalLabel}
                  </div>
                </div>
                {qrisData.merchantCity && (
                  <div className="ui-well rounded-xl px-3 py-2.5">
                    <div className="text-[11px] text-[var(--text-muted)]">Kota Merchant</div>
                    <div className="font-semibold text-[var(--text-primary)] mt-0.5">
                      {qrisData.merchantCity}
                    </div>
                  </div>
                )}
                {qrisData.amount && (
                  <div className="ui-well rounded-xl px-3 py-2.5">
                    <div className="text-[11px] text-[var(--text-muted)]">Nominal Terkunci</div>
                    <div className="font-mono font-bold text-[var(--accent-readable)] tabular-nums mt-0.5">
                      {formatIdrCurrency(qrisData.amount)}
                    </div>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Syarat QRIS (logo QRIS &amp; GPN, Nama Toko, NMID, kode kriteria/terminal, penyelenggara, dan string EMVCo asli) terkunci otomatis agar tetap 100% sah saat dipindai semua aplikasi bank &amp; e-wallet.
              </p>
            </div>

            {/* Theme Selection Grid */}
            <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                    1. Pilih Tema Kartu Modern
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Ganti nuansa warna &amp; estetika kartu kasir sesuai karakter usaha Anda.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStyle(DEFAULT_QRIS_STYLE);
                    onNotify('Gaya desain QRIS dikembalikan ke standar.', 'success');
                  }}
                  className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-ghost shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {QRIS_THEMES.map((theme) => {
                  const selected = style.theme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => setStyle((prev) => ({ ...prev, theme: theme.id }))}
                      className={`p-3 rounded-xl text-left border transition-all cursor-pointer ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'ui-well border-transparent hover:border-[var(--accent)]/40'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className="w-8 h-5 rounded-md border border-black/10 shrink-0"
                          style={{
                            background: `linear-gradient(135deg, ${theme.headerBg1}, ${theme.headerBg2})`,
                          }}
                        />
                        <span
                          className="w-5 h-5 rounded-md border border-black/10 shrink-0"
                          style={{ backgroundColor: theme.cardBg }}
                        />
                        <span
                          className="w-3 h-5 rounded-sm shrink-0"
                          style={{ backgroundColor: theme.accentColor }}
                        />
                      </div>
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {theme.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {theme.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* QR Style & Layout Customization */}
            <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-4">
              <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                2. Bentuk Modul QR &amp; Ukuran Kartu
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                    Proporsi Kartu Cetak
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl ui-well">
                    {(
                      [
                        { id: 'standee-portrait', label: 'Standee 3:4' },
                        { id: 'sticker-compact', label: 'Stiker 4:5' },
                      ] as Array<{ id: QrisCardLayout; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStyle((prev) => ({ ...prev, layout: opt.id }))}
                        className={`py-2 px-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                          style.layout === opt.id
                            ? 'ui-mode-active'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                    Warna Tinta Matriks QR
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl ui-well">
                    <button
                      type="button"
                      onClick={() => setStyle((prev) => ({ ...prev, qrInkMode: 'black' }))}
                      className={`py-2 px-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        style.qrInkMode === 'black'
                          ? 'ui-mode-active'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Hitam Klasik
                    </button>
                    <button
                      type="button"
                      onClick={() => setStyle((prev) => ({ ...prev, qrInkMode: 'theme' }))}
                      className={`py-2 px-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        style.qrInkMode === 'theme'
                          ? 'ui-mode-active'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Senada Tema
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                    Gaya Modul QR
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl ui-well">
                    {QR_MODULE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStyle((prev) => ({ ...prev, qrModuleStyle: opt.id }))}
                        className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                          style.qrModuleStyle === opt.id
                            ? 'ui-mode-active'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                    Gaya Sudut Mata QR
                  </label>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl ui-well">
                    {QR_EYE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStyle((prev) => ({ ...prev, qrEyeStyle: opt.id }))}
                        className={`py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                          style.qrEyeStyle === opt.id
                            ? 'ui-mode-active'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Store Tagline, CTA & Optional Header Logo */}
            <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-4">
              <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                3. Teks Ajakan &amp; Logo Toko (Opsional)
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="qris-tagline"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Teks Subjudul Header
                  </label>
                  <input
                    id="qris-tagline"
                    type="text"
                    maxLength={42}
                    value={style.tagline}
                    onChange={(e) => setStyle((prev) => ({ ...prev, tagline: e.target.value }))}
                    placeholder="Pembayaran Non-Tunai Instan"
                    className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm rounded-xl ui-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="qris-cta"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    Kalimat Ajakan Bawah
                  </label>
                  <input
                    id="qris-cta"
                    type="text"
                    maxLength={44}
                    value={style.ctaText}
                    onChange={(e) => setStyle((prev) => ({ ...prev, ctaText: e.target.value }))}
                    placeholder="Scan di sini untuk bayar"
                    className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm rounded-xl ui-input"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs text-[var(--text-muted)]">
                  Logo ditempatkan aman di pojok header agar area matriks QR tetap bersih 100%.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {style.storeLogoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setStyle((prev) => ({ ...prev, storeLogoDataUrl: null }))}
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hapus Logo</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => logoUploadInputRef.current?.click()}
                    className="btn btn-xs h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-secondary"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                    <span>{style.storeLogoDataUrl ? 'Ganti Logo Toko' : 'Pasang Logo Toko'}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT: Sticky High-Res Live Preview, Self-Scan Check & Print Export */}
          <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
            <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                    Pratinjau Kartu QRIS
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Siap cetak resolusi tinggi &amp; jernih di semua layar
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isVerifyingDesign}
                  onClick={() => void handleVerifyRedesignedScan()}
                  className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                  <span>{isVerifyingDesign ? 'Menguji...' : 'Uji Pindai'}</span>
                </button>
              </div>

              <div className="rounded-2xl stage-dotgrid border ui-divider p-3 sm:p-4 flex items-center justify-center">
                {svgBlobUrl ? (
                  <img
                    src={svgBlobUrl}
                    alt={`Pratinjau QRIS Modern ${qrisData.merchantName}`}
                    className="w-full max-w-[360px] h-auto rounded-2xl shadow-lg"
                  />
                ) : (
                  <div className="h-80 flex items-center justify-center text-xs text-[var(--text-muted)]">
                    Merender kartu QRIS...
                  </div>
                )}
              </div>

              {verifyResult && (
                <div className="ui-well rounded-xl p-3 space-y-1 text-xs">
                  <div
                    className={`flex items-center gap-1.5 font-semibold ${
                      verifyResult.passed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {verifyResult.passed ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{verifyResult.passed ? 'Lolos Verifikasi QRIS 100%' : 'Perlu Penyesuaian Kontras'}</span>
                  </div>
                  <p className="text-[var(--text-secondary)] leading-relaxed">{verifyResult.message}</p>
                </div>
              )}

              {/* Quick Image & Vector Download */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={() => void handleDownloadPng()}
                  className="btn h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
                >
                  {canQrisExport ? (
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {isExporting === 'png'
                      ? 'Memproses...'
                      : canQrisExport
                        ? 'Unduh PNG HD'
                        : 'PNG HD · Pro'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isExporting !== null}
                  onClick={handleDownloadSvg}
                  className="btn h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                >
                  {canQrisExport ? (
                    <FileCode2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                  )}
                  <span>{canQrisExport ? 'Unduh SVG' : 'SVG · Pro'}</span>
                </button>
              </div>

              {/* PDF & Direct Printer Section */}
              <div className="pt-3 border-t ui-divider space-y-2.5">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Format Cetak PDF Standee / Meja Kasir
                </label>
                <ThemedSelect
                  value={pdfPaper}
                  onChange={(val) => setPdfPaper(val as QrisPdfPaper)}
                  options={PDF_PAPER_OPTIONS}
                  ariaLabel="Pilih ukuran kertas cetak QRIS"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isExporting !== null}
                    onClick={() => void handleExportPdf(false)}
                    className="btn h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                  >
                    {canQrisExport ? (
                      <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {isExporting === 'pdf'
                        ? 'Menyiapkan...'
                        : canQrisExport
                          ? 'Unduh PDF'
                          : 'PDF · Pro'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isExporting !== null}
                    onClick={() => void handleExportPdf(true)}
                    className="btn h-10 min-h-0 px-3 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                  >
                    {canQrisExport ? (
                      <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {isExporting === 'print'
                        ? 'Mencetak...'
                        : canQrisExport
                          ? 'Cetak Langsung'
                          : 'Cetak · Pro'}
                    </span>
                  </button>
                </div>
              </div>

              {!verifyResult && (
                <button
                  type="button"
                  disabled={isVerifyingDesign}
                  onClick={() => void handleVerifyRedesignedScan()}
                  className="w-full btn btn-xs h-9 min-h-0 text-xs rounded-xl ui-btn ui-btn-ghost justify-center"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                  <span>Pastikan Desain Baru Tetap Bisa Dipindai Sebelum Cetak</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
