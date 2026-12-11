import { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'menu-item';
  onActionComplete?: () => void;
}

export function PWAInstallButton({
  variant = 'compact',
  onActionComplete,
}: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) return null;

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
      onActionComplete?.();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'menu-item' ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => void handleClick()}
          className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-left ui-well text-[var(--text-primary)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg ui-btn-primary text-white flex items-center justify-center shrink-0">
            <Smartphone className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text-primary)]">
              Pasang Aplikasi (PWA)
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              Buka lebih cepat &amp; tetap jalan saat offline
            </div>
          </div>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Pasang GarisKode ke layar utama (bisa dipakai offline)"
          className="btn btn-sm h-10 min-h-0 px-2.5 sm:px-3 text-xs rounded-xl ui-btn ui-btn-secondary shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
          <span className="hidden lg:inline">Pasang App</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-pwa-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fade-in"
        >
          <div className="ui-panel w-full max-w-sm rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl ui-btn-primary text-white inline-flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="ios-pwa-title"
                    className="font-display text-sm font-bold text-[var(--text-primary)]"
                  >
                    Pasang GarisKode di iPhone / iPad
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Akses instan layar penuh &amp; mode offline
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Tutup panduan pasang"
                className="min-w-[32px] min-h-[32px] rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="space-y-2.5 text-xs text-[var(--text-secondary)]">
              <li className="ui-well rounded-xl p-3 flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full ui-btn-primary text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <span>
                  Ketuk ikon <strong className="text-[var(--text-primary)] inline-flex items-center gap-1">Bagikan <Share className="w-3 h-3 inline" /></strong> di bilah bawah Safari.
                </span>
              </li>
              <li className="ui-well rounded-xl p-3 flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full ui-btn-primary text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  Pilih <strong className="text-[var(--text-primary)]">Tambah ke Layar Utama</strong> (Add to Home Screen).
                </span>
              </li>
              <li className="ui-well rounded-xl p-3 flex items-center gap-2.5">
                <span className="w-5 h-5 rounded-full ui-btn-primary text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  3
                </span>
                <span>
                  Ketuk <strong className="text-[var(--text-primary)]">Tambah</strong> — ikon GarisKode langsung siap dipakai.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                onActionComplete?.();
              }}
              className="w-full btn h-10 min-h-0 rounded-xl ui-btn ui-btn-primary text-xs"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}
