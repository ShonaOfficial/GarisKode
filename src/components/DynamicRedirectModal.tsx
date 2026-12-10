import { ExternalLink, Link2, PauseCircle, QrCode, X } from 'lucide-react';
import type { DynamicQrLink } from '../types/barcode';

interface DynamicRedirectModalProps {
  slug: string;
  link: DynamicQrLink | null;
  onClose: () => void;
  onEditInStudio: (link: DynamicQrLink) => void;
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function DynamicRedirectModal({
  slug,
  link,
  onClose,
  onEditInStudio,
}: DynamicRedirectModalProps) {
  const safeHref = link && isSafeExternalUrl(link.targetUrl) ? link.targetUrl : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dynamic-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fade-in"
    >
      <div className="ui-panel w-full max-w-md rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl ui-btn-primary inline-flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4 text-white" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="dynamic-modal-title"
                className="font-display text-base font-bold text-[var(--text-primary)]"
              >
                QR Dinamis Terdeteksi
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

        {!link ? (
          <div className="space-y-3 pt-1">
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Slug <span className="font-mono font-semibold">{slug}</span> belum terdaftar di
              penyimpanan QR Dinamis pada perangkat ini.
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
                  Tautan QR Dinamis ini sedang dijeda. Aktifkan kembali dari Studio untuk meneruskan pemindaian.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onEditInStudio(link)}
                className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm"
              >
                Kelola di Studio
              </button>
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
            <div className="ui-well rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--text-primary)] truncate">
                  {link.title}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {link.scanCount} pindai
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono text-[var(--accent)] break-all">
                <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{link.targetUrl}</span>
              </div>

              {link.note && (
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1">
                  {link.note}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {safeHref ? (
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm no-underline"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Buka Tujuan</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm"
                >
                  Selesai
                </button>
              )}

              <button
                type="button"
                onClick={() => onEditInStudio(link)}
                className="btn h-11 min-h-0 rounded-xl ui-btn ui-btn-secondary text-sm"
              >
                Ubah Tujuan
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
