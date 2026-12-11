import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-500/30 bg-amber-500/15 text-amber-950 dark:text-amber-200"
    >
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-center gap-2 text-xs font-medium">
        <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="text-center">
          Mode Offline aktif — Pembuatan Barcode 1D, QR Statis, PNG/SVG &amp; cetak label PDF tetap berjalan normal.
        </span>
      </div>
    </div>
  );
}
