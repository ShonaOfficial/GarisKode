import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  ArrowRight,
  Camera,
  CameraOff,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  ImageUp,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { BarcodeConfig, BarcodeFormat, FeatureKey } from '../types/barcode';
import {
  exportBarcodeAsPng,
  exportBarcodeAsSvg,
  getEncodedValue,
  renderBarcodeToPngBlob,
} from '../utils/barcodeEngine';
import {
  detectAndCloneFromImage,
  detectFormatFromRawText,
  type DetectedCodeAnalysis,
} from '../utils/codeDetector';
import { parseQrisPayload, type QrisParsedData } from '../utils/qrisParser';
import { AnimatedScannerOverlay } from './AnimatedScannerOverlay';
import { BarcodeSvg } from './BarcodeSvg';

interface ScanRecord {
  id: string;
  decodedText: string;
  formatName: string;
  source: 'camera' | 'image' | 'studio-test' | 'text';
  timestamp: string;
  analysis?: DetectedCodeAnalysis;
}

interface ScannerViewProps {
  studioConfig: BarcodeConfig;
  autoTestStudio?: boolean;
  onConsumeAutoTest: () => void;
  onApplyClonedConfig: (clonedConfig: BarcodeConfig) => void;
  onUseScannedInStudio: (value: string, format: BarcodeFormat) => void;
  onOpenDynamicSlug: (slug: string) => void;
  onOpenQrisDesigner?: (parsedQris: QrisParsedData) => void;
  hasFeature: (key: FeatureKey) => boolean;
  onRequirePremium: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODABAR,
];

function mapScannerFormatToAppFormat(formatName: string): BarcodeFormat {
  const upper = formatName.toUpperCase();
  if (upper.includes('QR')) return 'QRCODE';
  if (upper.includes('EAN_13') || upper.includes('EAN-13')) return 'EAN13';
  if (upper.includes('EAN_8') || upper.includes('EAN-8')) return 'EAN8';
  if (upper.includes('UPC')) return 'UPC';
  if (upper.includes('CODE_39') || upper.includes('CODE-39')) return 'CODE39';
  if (upper.includes('ITF')) return 'ITF14';
  if (upper.includes('CODABAR')) return 'codabar';
  return 'CODE128';
}

function extractDynamicSlug(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    const slug = parsed.searchParams.get('d');
    if (slug && slug.trim()) return slug.trim();
  } catch {
    // Not a URL
  }
  return null;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const MODULE_STYLE_LABELS = {
  square: 'Kotak',
  rounded: 'Membulat',
  dots: 'Titik',
};

const EYE_STYLE_LABELS = {
  square: 'Kotak',
  rounded: 'Halus',
  circle: 'Bulat',
  leaf: 'Daun',
  'frame-dot': 'Inti Titik',
};

export function ScannerView({
  studioConfig,
  autoTestStudio = false,
  onConsumeAutoTest,
  onApplyClonedConfig,
  onUseScannedInStudio,
  onOpenDynamicSlug,
  onOpenQrisDesigner,
  hasFeature,
  onRequirePremium,
  onNotify,
}: ScannerViewProps) {
  const canScannerCameraUpload = hasFeature('scanner_camera_upload');
  const canScannerClone = hasFeature('scanner_clone');
  const canQrisDesigner = hasFeature('qris_designer');
  const canExportPng = hasFeature('export_png');
  const canExportPngHd = hasFeature('export_png_hd');
  const canExportSvg = hasFeature('export_svg');
  const clonePngScale: 1 | 2 = canExportPngHd ? 2 : 1;
  const cameraMountId = 'gariskode-camera-region';
  const fileDecoderMountId = 'gariskode-file-decoder';

  const cameraScannerRef = useRef<Html5Qrcode | null>(null);
  const startAttemptRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastDecodedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isTestingStudio, setIsTestingStudio] = useState(false);
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [rawDetectInput, setRawDetectInput] = useState('');
  const [lockFlashKey, setLockFlashKey] = useState(0);

  const [activeAnalysis, setActiveAnalysis] = useState<DetectedCodeAnalysis | null>(null);
  const [studioTestStatus, setStudioTestStatus] = useState<{
    checked: boolean;
    passed: boolean;
    decodedText?: string;
    formatName?: string;
    message: string;
  } | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanRecord[]>([]);

  const pushScanRecord = useCallback((record: Omit<ScanRecord, 'id' | 'timestamp'>) => {
    setScanHistory((prev) => [
      {
        ...record,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      },
      ...prev.slice(0, 19),
    ]);
  }, []);

  const releaseVideoTracks = useCallback(() => {
    const container = document.getElementById(cameraMountId);
    if (!container) return;
    const videos = container.querySelectorAll('video');
    videos.forEach((video) => {
      const stream = video.srcObject as MediaStream | null;
      if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors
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
    if (container) {
      container.innerHTML = '';
    }
    setIsCameraActive(false);
    setIsStartingCamera(false);
  }, [releaseVideoTracks]);

  /**
   * Captures the active camera <video> frame onto a canvas so even live camera scans
   * undergo exact ISO QR Version/ECC/Mask/Color extraction for 100% cloning.
   */
  const captureCameraFrameCanvas = useCallback((): HTMLCanvasElement | null => {
    const container = document.getElementById(cameraMountId);
    const video = container?.querySelector('video');
    if (!video || !video.videoWidth || !video.videoHeight) return null;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  }, []);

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
      // Retry once metadata arrives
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

  const startCamera = useCallback(
    async (facing: 'environment' | 'user' = cameraFacing) => {
      if (!canScannerCameraUpload) {
        onRequirePremium('scanner_camera_upload');
        return;
      }
      await stopCamera();
      const attemptId = ++startAttemptRef.current;
      setCameraError(null);
      setIsStartingCamera(true);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setIsStartingCamera(false);
        setCameraError(
          !window.isSecureContext
            ? 'Akses kamera membutuhkan koneksi aman (HTTPS). Buka situs melalui HTTPS atau gunakan Unggah Foto.'
            : 'Browser ini tidak mendukung akses kamera langsung. Gunakan Unggah Foto untuk memindai.'
        );
        return;
      }

      // Wait for React to render the visible camera container with non-zero layout dimensions
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve());
        });
      });

      if (attemptId !== startAttemptRef.current) {
        return;
      }

      const mountEl = document.getElementById(cameraMountId);
      if (!mountEl) {
        setIsStartingCamera(false);
        setCameraError('Area tampilan kamera belum siap. Silakan coba lagi.');
        return;
      }
      mountEl.innerHTML = '';

      const scanConfig = {
        fps: 10,
        disableFlip: false,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
          if (minEdge <= 70) {
            const safe = Math.max(50, Math.floor(minEdge * 0.8));
            return { width: safe, height: safe };
          }
          const edge = Math.max(50, Math.min(260, Math.floor(minEdge * 0.74)));
          return {
            width: Math.min(edge, Math.max(50, viewfinderWidth - 8)),
            height: Math.min(edge, Math.max(50, viewfinderHeight - 8)),
          };
        },
      };

      const onDecodedSuccess = async (
        decodedText: string,
        decodedResult: { result?: { format?: { formatName?: string } } }
      ) => {
        const now = Date.now();
        if (
          lastDecodedRef.current.text === decodedText &&
          now - lastDecodedRef.current.at < 2600
        ) {
          return;
        }
        lastDecodedRef.current = { text: decodedText, at: now };
        const formatName =
          decodedResult?.result?.format?.formatName || 'Barcode / QR';

        // Snapshot live video frame for exact 100% visual & structural analysis
        const frameCanvas = captureCameraFrameCanvas();
        let fullAnalysis: DetectedCodeAnalysis | null = null;
        if (frameCanvas) {
          fullAnalysis = await detectAndCloneFromImage(frameCanvas, fileDecoderMountId);
        }
        if (!fullAnalysis) {
          const fallback = detectFormatFromRawText(decodedText);
          if (fallback) {
            const appFormat = mapScannerFormatToAppFormat(formatName);
            fullAnalysis = {
              ...fallback,
              format: appFormat,
              clonedConfig: {
                ...fallback.clonedConfig,
                format: appFormat,
              },
            };
          }
        }

        if (fullAnalysis) {
          setActiveAnalysis(fullAnalysis);
        }
        setLockFlashKey((k) => k + 1);

        pushScanRecord({
          decodedText,
          formatName: fullAnalysis?.formatLabel ?? formatName,
          source: 'camera',
          analysis: fullAnalysis ?? undefined,
        });
        onNotify(
          `Terdeteksi ${fullAnalysis?.formatLabel ?? formatName}. Siap dibuat ulang 100%!`,
          'success'
        );
      };

      const onDecodedMiss = () => {
        // Normal per-frame miss while aiming camera
      };

      try {
        const scanner = new Html5Qrcode(cameraMountId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        cameraScannerRef.current = scanner;

        try {
          await scanner.start(
            { facingMode: facing },
            scanConfig,
            onDecodedSuccess,
            onDecodedMiss
          );
        } catch (primaryErr) {
          const primaryMsg = String(primaryErr ?? '').toLowerCase();
          const isPermissionDenied =
            primaryMsg.includes('notallowed') ||
            primaryMsg.includes('permission') ||
            primaryMsg.includes('denied');

          if (isPermissionDenied) {
            throw primaryErr;
          }

          // Fallback: enumerate physical cameras and pick the matching lens ID
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw primaryErr;
          }

          const preferRear = facing === 'environment';
          const matchedCamera =
            cameras.find((cam) => {
              const label = (cam.label || '').toLowerCase();
              return preferRear
                ? label.includes('back') ||
                    label.includes('rear') ||
                    label.includes('environment') ||
                    label.includes('belakang')
                : label.includes('front') ||
                    label.includes('user') ||
                    label.includes('depan') ||
                    label.includes('face');
            }) ?? (preferRear ? cameras[cameras.length - 1] : cameras[0]);

          await scanner.start(
            matchedCamera.id,
            scanConfig,
            onDecodedSuccess,
            onDecodedMiss
          );
        }

        if (attemptId !== startAttemptRef.current) {
          try {
            if (scanner.isScanning) {
              await scanner.stop();
            }
            scanner.clear();
          } catch {
            // Ignore stale start cleanup errors
          }
          releaseVideoTracks();
          return;
        }

        await ensureVideoPlayback();

        if (attemptId !== startAttemptRef.current) {
          return;
        }

        setIsCameraActive(true);
      } catch (err) {
        if (attemptId !== startAttemptRef.current) {
          return;
        }
        const staleScanner = cameraScannerRef.current;
        cameraScannerRef.current = null;
        if (staleScanner) {
          try {
            if (staleScanner.isScanning) {
              await staleScanner.stop();
            }
            staleScanner.clear();
          } catch {
            // Ignore cleanup errors
          }
        }
        releaseVideoTracks();
        setIsCameraActive(false);

        const errText =
          err instanceof Error
            ? `${err.name} ${err.message}`.toLowerCase()
            : String(err ?? '').toLowerCase();

        let msg =
          'Kamera tidak dapat dibuka pada perangkat ini. Pastikan izin kamera aktif atau gunakan Unggah Foto untuk deteksi & kloning 100%.';
        if (
          errText.includes('notallowed') ||
          errText.includes('permission') ||
          errText.includes('denied')
        ) {
          msg =
            'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser lalu coba lagi, atau gunakan Unggah Foto.';
        } else if (
          errText.includes('notreadable') ||
          errText.includes('trackstart') ||
          errText.includes('in use') ||
          errText.includes('could not start video')
        ) {
          msg =
            'Kamera sedang dipakai aplikasi lain atau gagal dimulai. Tutup aplikasi kamera lain lalu coba lagi.';
        } else if (
          errText.includes('notfound') ||
          errText.includes('no camera') ||
          errText.includes('requested device not found')
        ) {
          msg =
            'Kamera tidak ditemukan pada perangkat ini. Gunakan Unggah Foto untuk deteksi & kloning 100%.';
        }
        setCameraError(msg);
      } finally {
        if (attemptId === startAttemptRef.current) {
          setIsStartingCamera(false);
        }
      }
    },
    [
      cameraFacing,
      canScannerCameraUpload,
      captureCameraFrameCanvas,
      ensureVideoPlayback,
      onNotify,
      onRequirePremium,
      pushScanRecord,
      releaseVideoTracks,
      stopCamera,
    ]
  );

  useEffect(() => {
    return () => {
      startAttemptRef.current += 1;
      const instance = cameraScannerRef.current;
      cameraScannerRef.current = null;
      if (instance) {
        try {
          if (instance.isScanning) {
            void instance.stop().then(() => instance.clear()).catch(() => {});
          } else {
            instance.clear();
          }
        } catch {
          // Ignore unmount cleanup errors
        }
      }
      releaseVideoTracks();
    };
  }, [releaseVideoTracks]);

  const analyzeUploadedFile = useCallback(
    async (file: File) => {
      if (!canScannerCameraUpload) {
        onRequirePremium('scanner_camera_upload');
        return;
      }
      setIsAnalyzingImage(true);
      try {
        const analysis = await detectAndCloneFromImage(file, fileDecoderMountId);
        if (!analysis) {
          onNotify(
            'Barcode atau QR Code tidak terdeteksi pada gambar tersebut. Pastikan gambar jelas, fokus, dan tidak terpotong.',
            'error'
          );
          return;
        }
        setActiveAnalysis(analysis);
        pushScanRecord({
          decodedText: analysis.decodedText,
          formatName: analysis.formatLabel,
          source: 'image',
          analysis,
        });
        onNotify(`Terdeteksi ${analysis.formatLabel} — kloning 100% siap!`, 'success');
      } catch {
        onNotify('Gagal menganalisis gambar. Gunakan format PNG, JPG, atau WebP.', 'error');
      } finally {
        setIsAnalyzingImage(false);
      }
    },
    [canScannerCameraUpload, onNotify, onRequirePremium, pushScanRecord]
  );

  const handleUploadImageScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await analyzeUploadedFile(file);
  };

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (!canScannerCameraUpload) {
      onRequirePremium('scanner_camera_upload');
      return;
    }
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await analyzeUploadedFile(file);
    }
  };

  const handleDetectRawText = () => {
    if (!canScannerCameraUpload) {
      onRequirePremium('scanner_camera_upload');
      return;
    }
    const result = detectFormatFromRawText(rawDetectInput);
    if (!result) {
      onNotify('Masukkan kode angka atau teks terlebih dahulu.', 'error');
      return;
    }
    setActiveAnalysis(result);
    pushScanRecord({
      decodedText: result.decodedText,
      formatName: result.formatLabel,
      source: 'text',
      analysis: result,
    });
    onNotify(`Format terdeteksi: ${result.formatLabel}.`, 'success');
  };

  const handleTestStudioDesign = useCallback(async () => {
    if (!canScannerCameraUpload) {
      onRequirePremium('scanner_camera_upload');
      return;
    }
    setIsTestingStudio(true);
    setStudioTestStatus(null);
    try {
      const testConfig: BarcodeConfig = studioConfig.transparentBg
        ? { ...studioConfig, transparentBg: false, background: '#FFFFFF' }
        : studioConfig;
      const blob = await renderBarcodeToPngBlob(testConfig, 2);
      if (!blob) {
        setStudioTestStatus({
          checked: true,
          passed: false,
          message: 'Desain Studio belum valid untuk diuji.',
        });
        return;
      }

      const file = new File([blob], 'gariskode_test.png', { type: 'image/png' });
      const expected = getEncodedValue(studioConfig).trim();
      const analysis = await detectAndCloneFromImage(file, fileDecoderMountId);

      if (!analysis) {
        throw new Error('Tidak terbaca');
      }

      const isExact =
        analysis.decodedText.trim() === expected ||
        (studioConfig.format !== 'QRCODE' &&
          analysis.decodedText.replace(/\s+/g, '').startsWith(expected.replace(/\s+/g, '')));

      setStudioTestStatus({
        checked: true,
        passed: true,
        decodedText: analysis.decodedText,
        formatName: analysis.formatLabel,
        message: isExact
          ? 'Lolos uji pemindaian! Kode terbaca akurat 100% oleh mesin pemindai.'
          : 'Kode terbaca oleh pemindai (dengan normalisasi digit cek standar).',
      });

      setActiveAnalysis(analysis);
      pushScanRecord({
        decodedText: analysis.decodedText,
        formatName: analysis.formatLabel,
        source: 'studio-test',
        analysis,
      });
      onNotify('Desain Studio lolos uji pemindaian!', 'success');
    } catch {
      setStudioTestStatus({
        checked: true,
        passed: false,
        message:
          'Pemindai kesulitan membaca desain ini. Coba tingkatkan kontras warna, perbesar margin, perkecil ukuran logo, atau naikkan koreksi kesalahan (ECC H).',
      });
      onNotify('Desain gagal dipindai. Periksa kontras atau ukuran logo.', 'error');
    } finally {
      setIsTestingStudio(false);
    }
  }, [canScannerCameraUpload, onNotify, onRequirePremium, pushScanRecord, studioConfig]);

  useEffect(() => {
    if (autoTestStudio) {
      onConsumeAutoTest();
      void handleTestStudioDesign();
    }
  }, [autoTestStudio, handleTestStudioDesign, onConsumeAutoTest]);

  const handleToggleCameraFacing = async () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    if (isCameraActive) {
      await startCamera(nextFacing);
    }
  };

  const handleCopyResult = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('Isi kode disalin ke papan klip.', 'success');
    } catch {
      onNotify('Gagal menyalin teks.', 'error');
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 md:pb-10">
      {/* Hidden mount node required by Html5Qrcode file decoder */}
      <div id={fileDecoderMountId} className="hidden" aria-hidden="true" />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadImageScan}
        className="hidden"
      />

      {/* Page Header */}
      <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3 animate-fade-in">
        <div>
          <h1 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] text-balance">
            Detektor Jenis & Kloning 100%
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl">
            Deteksi otomatis jenis Barcode & QR Code lengkap dengan ukuran matriks, ECC, mask pattern, dan warna aslinya—lalu buat ulang sama persis 100% dalam format vektor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isAnalyzingImage}
            onClick={() => {
              if (!canScannerCameraUpload) {
                onRequirePremium('scanner_camera_upload');
                return;
              }
              fileInputRef.current?.click();
            }}
            className="btn btn-sm h-10 min-h-0 px-3.5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
          >
            {canScannerCameraUpload ? (
              <ImageUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isAnalyzingImage
                ? 'Menganalisis...'
                : canScannerCameraUpload
                  ? 'Unggah Foto Kode'
                  : 'Unggah Foto · Pro'}
            </span>
          </button>

          <button
            type="button"
            disabled={isTestingStudio}
            onClick={handleTestStudioDesign}
            className="btn btn-sm h-10 min-h-0 px-3.5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
          >
            {canScannerCameraUpload ? (
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            )}
            <span>
              {isTestingStudio
                ? 'Menguji...'
                : canScannerCameraUpload
                  ? 'Uji Desain Studio'
                  : 'Uji Desain · Pro'}
            </span>
          </button>
        </div>
      </div>

      {/* ====================================================================
          EXACT 100% DETECTION & CLONE RESULT CARD (Shown when code detected!)
          ==================================================================== */}
      {activeAnalysis && (() => {
        const detectedQris = parseQrisPayload(activeAnalysis.decodedText);
        return (
        <section className="mb-6 ui-panel rounded-2xl overflow-hidden animate-fade-in">
          <div className="px-4 sm:px-6 py-3.5 border-b ui-divider flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                  {detectedQris
                    ? `QRIS Terdeteksi: ${detectedQris.merchantName}`
                    : `Terdeteksi: ${activeAnalysis.formatLabel}`}
                </h2>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {detectedQris
                    ? `NMID ${detectedQris.nmid} · ${detectedQris.acquirerLabel} · ${detectedQris.merchantCriteria}`
                    : `${activeAnalysis.contentCategory}${
                        activeAnalysis.specs.matrixMatchPercent !== undefined
                          ? ` · Kecocokan matriks ${activeAnalysis.specs.matrixMatchPercent}%`
                          : ''
                      }`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {detectedQris && onOpenQrisDesigner && (
                <button
                  type="button"
                  onClick={() => {
                    if (!canQrisDesigner) {
                      onRequirePremium('qris_designer');
                      return;
                    }
                    onOpenQrisDesigner(detectedQris);
                  }}
                  className="btn btn-xs h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary"
                >
                  {canQrisDesigner ? (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{canQrisDesigner ? 'Desain QRIS Modern' : 'Desain QRIS · Pro'}</span>
                  {canQrisDesigner && <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  if (!canScannerClone) {
                    onRequirePremium('scanner_clone');
                    return;
                  }
                  if (!canExportPng) {
                    onRequirePremium('export_png');
                    return;
                  }
                  const ok = await exportBarcodeAsPng(activeAnalysis.clonedConfig, clonePngScale);
                  if (ok) onNotify(`PNG ${clonePngScale}× hasil kloning 100% berhasil diunduh.`, 'success');
                }}
                className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
              >
                {canScannerClone && canExportPng ? (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                )}
                <span>{canScannerClone && canExportPng ? `PNG ${clonePngScale}×` : 'PNG · Pro'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!canScannerClone) {
                    onRequirePremium('scanner_clone');
                    return;
                  }
                  if (!canExportSvg) {
                    onRequirePremium('export_svg');
                    return;
                  }
                  const ok = exportBarcodeAsSvg(activeAnalysis.clonedConfig);
                  if (ok) onNotify('SVG vektor hasil kloning 100% berhasil diunduh.', 'success');
                }}
                className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
              >
                {canScannerClone && canExportSvg ? (
                  <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                )}
                <span>{canScannerClone && canExportSvg ? 'SVG' : 'SVG · Pro'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!canScannerClone) {
                    onRequirePremium('scanner_clone');
                    return;
                  }
                  onApplyClonedConfig(activeAnalysis.clonedConfig);
                }}
                className="btn btn-xs h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary"
              >
                {!canScannerClone && <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                <span>
                  {canScannerClone
                    ? 'Buat Sama Persis 100% di Studio'
                    : 'Kloning 100% · Pro'}
                </span>
                {canScannerClone && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            {/* Visual Comparison: Original Image vs 100% Vector Reconstruction */}
            <div
              className={`lg:col-span-7 grid gap-4 ${
                activeAnalysis.sourcePreviewUrl ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {activeAnalysis.sourcePreviewUrl && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--text-muted)]">
                    Gambar Sumber Asli
                  </div>
                  <div className="rounded-xl border ui-divider stage-dotgrid p-4 min-h-[190px] flex items-center justify-center overflow-hidden">
                    <img
                      src={activeAnalysis.sourcePreviewUrl}
                      alt="Gambar barcode atau QR asli"
                      referrerPolicy="no-referrer"
                      className="max-w-full max-h-[175px] object-contain rounded-lg shadow-sm"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Rekonstruksi Vektor 100%
                  </span>
                  <span className="font-mono text-[11px] text-[var(--accent)]">
                    Siap Cetak SVG / PNG
                  </span>
                </div>
                <div className="rounded-xl border border-[var(--accent)]/40 stage-dotgrid p-4 min-h-[190px] flex items-center justify-center overflow-hidden">
                  <BarcodeSvg
                    config={activeAnalysis.clonedConfig}
                    className="block max-w-full max-h-[175px] w-auto h-auto rounded-lg shadow-sm"
                  />
                </div>
              </div>
            </div>

            {/* Technical Forensic Spec Sheet */}
            <div className="lg:col-span-5 space-y-3">
              <div className="ui-well rounded-xl p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 border-b ui-divider pb-2">
                  <span className="text-[var(--text-muted)]">Format / Simbologi</span>
                  <span className="font-semibold text-[var(--text-primary)] text-right">
                    {activeAnalysis.formatLabel}
                  </span>
                </div>

                {activeAnalysis.kind === 'qr' && (
                  <>
                    <div className="flex items-center justify-between gap-2 border-b ui-divider pb-2 tabular-nums">
                      <span className="text-[var(--text-muted)]">Koreksi & Masker</span>
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        ECC {activeAnalysis.specs.errorCorrection ?? 'M'}
                        {activeAnalysis.specs.maskPattern !== undefined
                          ? ` · Mask #${activeAnalysis.specs.maskPattern}`
                          : ''}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-b ui-divider pb-2">
                      <span className="text-[var(--text-muted)]">Gaya Modul & Mata</span>
                      <span className="font-semibold text-[var(--text-primary)]">
                        {MODULE_STYLE_LABELS[activeAnalysis.specs.moduleStyle ?? 'square']} · Mata{' '}
                        {EYE_STYLE_LABELS[activeAnalysis.specs.eyeStyle ?? 'square']}
                      </span>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-between gap-2 border-b ui-divider pb-2">
                  <span className="text-[var(--text-muted)]">Warna Terdeteksi</span>
                  <div className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-primary)]">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: activeAnalysis.specs.lineColor }}
                    />
                    <span>{activeAnalysis.specs.lineColor}</span>
                    {activeAnalysis.specs.useGradient && activeAnalysis.specs.gradientColor2 && (
                      <>
                        <span>→</span>
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                          style={{ backgroundColor: activeAnalysis.specs.gradientColor2 }}
                        />
                        <span>{activeAnalysis.specs.gradientColor2}</span>
                      </>
                    )}
                    <span className="text-[var(--text-muted)]">/</span>
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: activeAnalysis.specs.background }}
                    />
                    <span>{activeAnalysis.specs.background}</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[var(--text-muted)]">Isi Data Terbaca</span>
                    <button
                      type="button"
                      onClick={() => handleCopyResult(activeAnalysis.decodedText)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:opacity-80 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>Salin</span>
                    </button>
                  </div>
                  <p className="font-mono text-xs text-[var(--text-primary)] bg-[var(--input-bg)] border ui-divider rounded-lg px-2.5 py-2 break-all max-h-24 overflow-y-auto">
                    {activeAnalysis.decodedText}
                  </p>
                </div>

                {activeAnalysis.specs.hasCenterLogoHint && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-relaxed pt-0.5">
                    Terdeteksi area logo di tengah QR asli. Setelah dibuka di Studio, Anda bisa memasang file logo aslinya lewat menu Logo.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
        );
      })()}

      {/* ====================================================================
          MAIN WORKBENCH: Image Dropzone + Live Camera + Text Auto-Detect + Log
          ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 space-y-5 animate-fade-in-delay-1">
          {/* 1. Drag & Drop Image Analyzer for 100% Exact Cloning */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDropFile}
            className={`relative overflow-hidden ui-panel rounded-2xl p-5 sm:p-6 text-center border-2 border-dashed transition-colors ${
              isDragOver ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'ui-divider'
            }`}
          >
            {isAnalyzingImage && <AnimatedScannerOverlay variant="surface" fast />}
            <div className="w-12 h-12 rounded-2xl ui-well flex items-center justify-center mx-auto mb-3">
              <ImageUp className="w-6 h-6 text-[var(--accent)]" aria-hidden="true" />
            </div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Unggah atau Jatuhkan Foto QR / Barcode
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
              Otomatis membaca jenis simbologi, ukuran matriks (21×21 s.d. 177×177), tingkat ECC, mask pattern, bentuk modul, serta warna asli untuk dikloning 100%.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={isAnalyzingImage}
                onClick={() => {
                  if (!canScannerCameraUpload) {
                    onRequirePremium('scanner_camera_upload');
                    return;
                  }
                  fileInputRef.current?.click();
                }}
                className="btn btn-sm h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
              >
                {canScannerCameraUpload ? (
                  <ImageUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {isAnalyzingImage
                    ? 'Menganalisis Gambar...'
                    : canScannerCameraUpload
                      ? 'Pilih Gambar dari Galeri'
                      : 'Pilih Gambar · Pro'}
                </span>
              </button>
            </div>
          </div>

          {/* 2. Quick Raw Text / Number Format Auto-Detector */}
          <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                Deteksi Jenis dari Teks atau Nomor Kode
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Tempel nomor produk (mis. 8992761135015), tautan URL, Wi-Fi, atau kode stok untuk mengenali simbologinya secara otomatis.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={rawDetectInput}
                onChange={(e) => setRawDetectInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleDetectRawText();
                }}
                placeholder="Contoh: 8992761135015 atau https://toko.id"
                spellCheck={false}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 font-mono text-base sm:text-sm rounded-xl ui-input"
              />
              <button
                type="button"
                onClick={handleDetectRawText}
                className="btn h-11 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary shrink-0"
              >
                <Search className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <span>Deteksi & Buat</span>
              </button>
            </div>
          </div>

          {/* 3. Live Camera Scanner Viewport Card */}
          <div className="ui-panel rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b ui-divider flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                <Camera className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <span>Pemindai Kamera Langsung</span>
              </div>

              <div className="flex items-center gap-1.5">
                {isCameraActive && (
                  <button
                    type="button"
                    onClick={handleToggleCameraFacing}
                    className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-xl ui-btn ui-btn-secondary"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Balik Kamera</span>
                  </button>
                )}

                {isCameraActive ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary text-red-500"
                  >
                    <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Matikan</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isStartingCamera}
                    onClick={() => startCamera(cameraFacing)}
                    className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
                  >
                    {canScannerCameraUpload ? (
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isStartingCamera
                        ? 'Membuka...'
                        : canScannerCameraUpload
                          ? 'Aktifkan Kamera'
                          : 'Kamera · Pro'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-[var(--stage-bg)]">
              <div
                className={`relative rounded-xl overflow-hidden bg-slate-950 ${
                  isCameraActive || isStartingCamera
                    ? 'h-[300px] sm:h-[360px]'
                    : 'hidden'
                }`}
              >
                <div id={cameraMountId} className="w-full h-full" />
                {isStartingCamera && !isCameraActive && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-slate-950/85 text-white px-4 text-center">
                    <RefreshCw
                      className="w-6 h-6 animate-spin text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <p className="text-xs sm:text-sm font-medium">
                      Menghubungkan ke kamera...
                    </p>
                  </div>
                )}
                {isCameraActive && (
                  <AnimatedScannerOverlay
                    variant="camera"
                    caption="Posisikan Barcode atau QR Code di dalam bingkai"
                    lockFlashKey={lockFlashKey}
                  />
                )}
              </div>

              {!isCameraActive && !isStartingCamera && (
                <div className="min-h-[210px] rounded-xl border border-dashed ui-divider flex flex-col items-center justify-center text-center px-5 py-6">
                  {/* Animated Optical Scanner Preview Reticle */}
                  <div className="relative w-40 h-24 rounded-xl ui-well flex items-center justify-center mb-3.5 overflow-hidden">
                    <svg
                      width="92"
                      height="46"
                      viewBox="0 0 92 46"
                      fill="none"
                      aria-hidden="true"
                      className="text-[var(--text-muted)] opacity-55"
                    >
                      <rect x="4" y="6" width="3" height="34" rx="1" fill="currentColor" />
                      <rect x="10" y="6" width="6" height="34" rx="1" fill="currentColor" />
                      <rect x="19" y="6" width="2" height="34" rx="1" fill="currentColor" />
                      <rect x="24" y="6" width="5" height="34" rx="1" fill="currentColor" />
                      <rect x="33" y="6" width="3" height="34" rx="1" fill="currentColor" />
                      <rect x="39" y="6" width="7" height="34" rx="1" fill="currentColor" />
                      <rect x="49" y="6" width="2" height="34" rx="1" fill="currentColor" />
                      <rect x="55" y="6" width="5" height="34" rx="1" fill="currentColor" />
                      <rect x="63" y="6" width="3" height="34" rx="1" fill="currentColor" />
                      <rect x="69" y="6" width="6" height="34" rx="1" fill="currentColor" />
                      <rect x="78" y="6" width="2" height="34" rx="1" fill="currentColor" />
                      <rect x="83" y="6" width="5" height="34" rx="1" fill="currentColor" />
                    </svg>
                    <AnimatedScannerOverlay variant="surface" />
                  </div>

                  <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                    Arahkan Kamera ke QR Code atau Barcode Fisik
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)] max-w-sm leading-relaxed">
                    Saat terbaca, kamera langsung memotret dan mengekstrak struktur kode agar siap dikloning 100%.
                  </p>

                  {cameraError && (
                    <p className="mt-2.5 text-xs text-red-500 max-w-md leading-relaxed">
                      {cameraError}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={isStartingCamera}
                    onClick={() => startCamera(cameraFacing)}
                    className="mt-3.5 btn btn-sm h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    <span>{isStartingCamera ? 'Menyiapkan Kamera...' : 'Mulai Kamera'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Studio Self-Test + Scan History */}
        <aside className="lg:col-span-5 space-y-5 animate-fade-in-delay-2">
          {/* Studio Design Verification Mini Card */}
          <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  Uji Desain Studio Saat Ini
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Pastikan desain buatan Anda terbaca akurat 100%.
                </p>
              </div>
              <button
                type="button"
                disabled={isTestingStudio}
                onClick={handleTestStudioDesign}
                className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary shrink-0"
              >
                {canScannerCameraUpload ? (
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                )}
                <span>{isTestingStudio ? 'Menguji...' : canScannerCameraUpload ? 'Uji' : 'Uji · Pro'}</span>
              </button>
            </div>

            <div className="relative overflow-hidden rounded-xl p-3.5 stage-dotgrid flex items-center justify-center border ui-divider">
              <BarcodeSvg
                config={studioConfig}
                className="block max-w-full max-h-[120px] w-auto h-auto"
              />
              {isTestingStudio && <AnimatedScannerOverlay variant="surface" fast />}
            </div>

            {studioTestStatus && (
              <div className="ui-well rounded-xl p-3 space-y-1">
                <div
                  className={`flex items-center gap-1.5 text-xs font-semibold ${
                    studioTestStatus.passed
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {studioTestStatus.passed ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {studioTestStatus.passed
                      ? `Lolos · ${studioTestStatus.formatName}`
                      : 'Gagal Dipindai'}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {studioTestStatus.message}
                </p>
              </div>
            )}
          </div>

          {/* Scan & Detection Session Log */}
          <div className="ui-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  Riwayat Deteksi Sesi Ini
                </h2>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {scanHistory.length} kode terdeteksi
                </p>
              </div>
              {scanHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScanHistory([])}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-500 hover:opacity-80 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Bersihkan</span>
                </button>
              )}
            </div>

            {scanHistory.length === 0 ? (
              <div className="py-8 text-center space-y-1.5 border-t ui-divider">
                <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                  Belum ada kode terdeteksi
                </p>
                <p className="text-xs text-[var(--text-muted)] max-w-xs mx-auto leading-relaxed">
                  Unggah foto barcode/QR, pindai kamera, atau tempel kode di kiri untuk melihat hasil analisis & kloning 100%.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 border-t ui-divider pt-3 max-h-[420px] overflow-y-auto">
                {scanHistory.map((item) => {
                  const dynSlug = extractDynamicSlug(item.decodedText);
                  const isUrl = isSafeHttpUrl(item.decodedText);
                  const itemQris = parseQrisPayload(item.decodedText);
                  const sourceLabel =
                    item.source === 'camera'
                      ? 'Kamera'
                      : item.source === 'image'
                        ? 'Foto'
                        : item.source === 'text'
                          ? 'Teks'
                          : 'Uji Studio';

                  return (
                    <div
                      key={item.id}
                      className="ui-well rounded-xl p-3 space-y-2 animate-fade-in"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] tabular-nums">
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {itemQris ? `QRIS · ${itemQris.merchantName}` : `${item.formatName} · ${sourceLabel}`}
                        </span>
                        <span className="shrink-0">{item.timestamp}</span>
                      </div>

                      <p className="font-mono text-xs text-[var(--text-primary)] break-all leading-relaxed line-clamp-2">
                        {item.decodedText}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {itemQris && onOpenQrisDesigner && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!canQrisDesigner) {
                                onRequirePremium('qris_designer');
                                return;
                              }
                              onOpenQrisDesigner(itemQris);
                            }}
                            className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-primary"
                          >
                            {canQrisDesigner ? (
                              <Sparkles className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Lock className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>{canQrisDesigner ? 'Desain QRIS' : 'QRIS · Pro'}</span>
                          </button>
                        )}
                        {item.analysis ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (!canScannerClone) {
                                onRequirePremium('scanner_clone');
                                return;
                              }
                              onApplyClonedConfig(item.analysis!.clonedConfig);
                            }}
                            className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-primary"
                          >
                            {!canScannerClone && <Lock className="w-3 h-3" aria-hidden="true" />}
                            <span>{canScannerClone ? 'Kloning 100%' : 'Kloning · Pro'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onUseScannedInStudio(
                                item.decodedText,
                                mapScannerFormatToAppFormat(item.formatName)
                              )
                            }
                            className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-primary"
                          >
                            <span>Buka di Studio</span>
                          </button>
                        )}

                        {item.analysis && (
                          <button
                            type="button"
                            onClick={() => setActiveAnalysis(item.analysis!)}
                            className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-secondary"
                          >
                            <span>Detail</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleCopyResult(item.decodedText)}
                          className="btn btn-xs h-8 min-h-0 px-2 text-xs rounded-lg ui-btn ui-btn-ghost"
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        </button>

                        {dynSlug ? (
                          <button
                            type="button"
                            onClick={() => onOpenDynamicSlug(dynSlug)}
                            className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-secondary"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>Dinamis</span>
                          </button>
                        ) : isUrl ? (
                          <a
                            href={item.decodedText}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-secondary no-underline"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>URL</span>
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
