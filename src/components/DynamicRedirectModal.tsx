import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Loader2,
  Lock,
  PauseCircle,
  QrCode,
  ScanLine,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { PublicDynamicQrResolution } from '../types/barcode';
import { formatPdfFileSize, isSafeHttpOrPdfUrl } from '../utils/pdfUploadClient';

interface DynamicRedirectModalProps {
  slug: string;
  link: PublicDynamicQrResolution | null;
  loading: boolean;
  onClose: () => void;
  onEditInStudio: (slug: string) => void;
  onRecordView: (slug: string) => Promise<void>;
}

function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return 'Belum ada';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Belum ada';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function DynamicRedirectModal({
  slug,
  link,
  loading,
  onClose,
  onEditInStudio,
  onRecordView,
}: DynamicRedirectModalProps) {
  const [showInlinePdf, setShowInlinePdf] = useState(false);
  const viewRecordedRef = useRef(false);

  useEffect(() => {
    setShowInlinePdf(false);
    viewRecordedRef.current = false;
  }, [slug]);

  const safeHref = link && isSafeHttpOrPdfUrl(link.targetUrl) ? link.targetUrl : null;
  const isPdf = link?.contentType === 'pdf';
  const isHostedPdf = Boolean(safeHref && safeHref.startsWith('/api/pdf-files/'));
  const downloadHref = safeHref
    ? isHostedPdf
      ? `${safeHref}?download=1`
      : safeHref
    : null;

  const triggerViewOnce = () => {
    if (!link || !link.active || viewRecordedRef.current) return;
    viewRecordedRef.current = true;
    void onRecordView(link.slug);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dynamic-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fade-in"
    >
      <div
        className={`ui-panel w-full rounded-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto ${
          showInlinePdf ? 'max-w-2xl' : 'max-w-md'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl ui-btn-primary inline-flex items-center justify-center shrink-0">
              {isPdf ? (
                <FileText className="w-4 h-4 text-white" aria-hidden="true" />
              ) : (
                <QrCode className="w-4 h-4 text-white" aria-hidden="true" />
              )}
            </span>
            <div>
              <h2
                id="dynamic-modal-title"
                className="font-display text-base font-bold text-[var(--text-primary)]"
              >
                {isPdf ? 'Dokumen PDF · QR Dinamis' : 'QR Dinamis Terdeteksi'}
              </h2>
              <p className="font-mono text-xs text-[var(--text-muted)]">/?d={slug}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="min-w-[36px] min-h-[36px] rounded-xl inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2.5 text-sm text-[var(--text-secondary)]">
            <Loader2 className="w-6 h-6 text-[var(--accent)] animate-spin" aria-hidden="true" />
            <span>Memuat tujuan QR Dinamis...</span>
          </div>
        ) : !link ? (
          <div className="space-y-3 pt-1">
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Slug <span className="font-mono font-semibold">{slug}</span> tidak ditemukan atau
              sudah dihapus oleh pembuatnya.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm"
            >
              Kembali ke Studio
            </button>
          </div>
        ) : !link.active ? (
          <div className="space-y-3 pt-1">
            <div className="ui-well rounded-xl p-3.5 flex items-start gap-2.5">
              <PauseCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs sm:text-sm text-[var(--text-secondary)]">
                <p className="font-semibold text-[var(--text-primary)]">{link.title}</p>
                <p className="mt-1">
                  Tautan QR Dinamis ini sedang dijeda sementara oleh pembuatnya.
                </p>
              </div>
            </div>
            <div className={`grid gap-2.5 ${link.isOwner ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {link.isOwner && (
                <button
                  type="button"
                  onClick={() => onEditInStudio(link.slug)}
                  className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm"
                >
                  Kelola di Studio
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-secondary text-sm"
              >
                Tutup
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Destination Card */}
            <div className="ui-well rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                  {link.title}
                </span>
                {isPdf && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-red-500/12 text-red-500 shrink-0">
                    PDF
                  </span>
                )}
              </div>

              {isPdf ? (
                <div className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
                  <FileText className="w-4 h-4 text-red-500 shrink-0" aria-hidden="true" />
                  <span className="font-medium truncate">
                    {link.pdfFileName || link.targetUrl}
                  </span>
                  {link.pdfFileSize ? (
                    <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                      · {formatPdfFileSize(link.pdfFileSize)}
                    </span>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs font-mono text-[var(--accent)] break-all">
                  <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{link.targetUrl}</span>
                </div>
              )}

              {link.note && (
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1 border-t ui-divider">
                  {link.note}
                </p>
              )}
            </div>

            {/* Inline PDF Viewer when requested */}
            {isPdf && showInlinePdf && safeHref && (
              <div className="rounded-xl overflow-hidden border border-[var(--divider)] bg-white">
                <iframe
                  src={safeHref}
                  title={link.pdfFileName || link.title}
                  className="w-full h-[380px] sm:h-[460px] block"
                />
              </div>
            )}

            {/* Visitor Action Buttons */}
            {isPdf && safeHref ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    triggerViewOnce();
                    setShowInlinePdf((prev) => !prev);
                  }}
                  className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-xs sm:text-sm"
                >
                  <Eye className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{showInlinePdf ? 'Tutup Pratinjau' : 'Lihat PDF'}</span>
                </button>

                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={triggerViewOnce}
                  className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-secondary text-xs sm:text-sm no-underline"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Tab Baru</span>
                </a>

                {downloadHref && (
                  <a
                    href={downloadHref}
                    download={link.pdfFileName || 'dokumen.pdf'}
                    onClick={triggerViewOnce}
                    className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-secondary text-xs sm:text-sm no-underline"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Unduh</span>
                  </a>
                )}
              </div>
            ) : safeHref ? (
              <div className="grid grid-cols-1 gap-2.5">
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={triggerViewOnce}
                  className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm no-underline"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Buka Tujuan</span>
                </a>
              </div>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="w-full btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm"
              >
                Selesai
              </button>
            )}

            {/* STRICT CREATOR-ONLY STATISTICS & STUDIO CONTROLS */}
            {link.isOwner && link.stats && (
              <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/50 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <BarChart3
                      className="w-3.5 h-3.5 text-[var(--accent-readable)]"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Statistik Pembuat
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-readable)]">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>Hanya terlihat oleh Anda</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-[var(--panel-bg)] border border-[var(--divider)] px-3 py-2">
                    <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      <ScanLine className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                      <span>Total Scan</span>
                    </div>
                    <p className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                      {link.stats.scanCount.toLocaleString('id-ID')}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                      {formatDateTimeId(link.stats.lastScannedAt)}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[var(--panel-bg)] border border-[var(--divider)] px-3 py-2">
                    <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      <Eye className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                      <span>Total View</span>
                    </div>
                    <p className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                      {link.stats.viewCount.toLocaleString('id-ID')}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                      {formatDateTimeId(link.stats.lastViewedAt)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onEditInStudio(link.slug)}
                  className="w-full btn btn-sm h-9 min-h-0 rounded-xl ui-btn ui-btn-secondary text-xs"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Ubah Tujuan / Kelola di Studio</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
