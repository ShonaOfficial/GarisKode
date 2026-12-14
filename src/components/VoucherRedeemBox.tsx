import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Sparkles,
  Ticket,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { formatPriceIdr } from '../../server/planHelpers';
import type { AuthUser, VoucherPreviewResult } from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

interface VoucherRedeemBoxProps {
  user: AuthUser | null;
  isAuthLoading?: boolean;
  preferredPackageId?: string | null;
  preferredPackageName?: string | null;
  onClearPreferredPackage?: () => void;
  onOpenAccountModal: () => void;
  onRedeemed: (message: string) => Promise<void> | void;
  compact?: boolean;
  surface?: 'well' | 'panel';
}

function formatExpiryShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function VoucherRedeemBox({
  user,
  isAuthLoading = false,
  preferredPackageId,
  preferredPackageName,
  onClearPreferredPackage,
  onOpenAccountModal,
  onRedeemed,
  compact = false,
  surface = 'well',
}: VoucherRedeemBoxProps) {
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [preview, setPreview] = useState<VoucherPreviewResult | null>(null);
  const [selectedPkgId, setSelectedPkgId] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (preferredPackageId) {
      setSelectedPkgId(preferredPackageId);
      setPreview(null);
      setErrorMsg(null);
    }
  }, [preferredPackageId]);

  const handleCheckVoucher = async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setErrorMsg('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    setChecking(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setPreview(null);

    try {
      const res = await fetch('/api/vouchers/preview', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: trimmed,
          packageId: preferredPackageId || undefined,
        }),
      });
      const data = await parseApiJson<{ preview?: VoucherPreviewResult; error?: string }>(res);
      if (!res.ok || !data.preview) {
        throw new Error(data.error || 'Kode voucher tidak valid atau sudah hangus.');
      }
      setPreview(data.preview);
      setSelectedPkgId(
        data.preview.autoSelectedPackageId ||
          preferredPackageId ||
          data.preview.eligiblePackages[0]?.id ||
          ''
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memeriksa kode voucher.');
    } finally {
      setChecking(false);
    }
  };

  const handleRedeem = async () => {
    const trimmed = (preview?.code || code).trim().toUpperCase();
    if (!trimmed) {
      setErrorMsg('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    const targetPkgId = selectedPkgId || preferredPackageId || preview?.autoSelectedPackageId || '';
    setRedeeming(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/vouchers/redeem', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: trimmed,
          packageId: targetPkgId || undefined,
        }),
      });
      const data = await parseApiJson<{
        message?: string;
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menukarkan voucher.');
      }
      const msg = data.message || 'Voucher berhasil ditukarkan dan paket Premium Anda aktif!';
      setSuccessMsg(msg);
      setCode('');
      setPreview(null);
      await onRedeemed(msg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menukarkan kode voucher.');
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div
      className={`${surface === 'panel' ? 'ui-panel' : 'ui-well'} rounded-2xl ${compact ? 'p-4' : 'p-5 sm:p-6'} space-y-3.5`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center shrink-0 mt-0.5">
            <Ticket className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
              Punya Kode Voucher?
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {preferredPackageName
                ? `Gunakan voucher untuk mengaktifkan ${preferredPackageName}.`
                : 'Masukkan kode voucher dari Admin untuk langsung mengaktifkan paket Premium.'}
            </p>
          </div>
        </div>
        {preferredPackageName && onClearPreferredPackage && (
          <button
            type="button"
            onClick={onClearPreferredPackage}
            className="text-[11px] font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer self-start sm:self-auto shrink-0"
          >
            Ganti paket
          </button>
        )}
      </div>

      {isAuthLoading && !user ? (
        <div
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 animate-pulse"
          aria-busy="true"
          aria-label="Memeriksa status akun"
        >
          <div className="h-4 w-64 max-w-full rounded-md bg-[var(--divider)]" />
          <div className="h-9 w-32 rounded-xl bg-[var(--divider)] shrink-0" />
        </div>
      ) : !user ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[var(--text-secondary)]">
            Masuk atau daftar akun terlebih dahulu untuk menukarkan kode voucher.
          </p>
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="btn btn-sm h-9 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs shrink-0"
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Masuk / Daftar</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={code}
              onChange={(e) => {
                setCode(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9_-]/g, '')
                    .slice(0, 32)
                );
                setErrorMsg(null);
                setSuccessMsg(null);
                setPreview(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !checking && !redeeming) {
                  e.preventDefault();
                  void handleCheckVoucher();
                }
              }}
              placeholder="Masukkan kode voucher (mis. GK-7K9M-X4P2)"
              aria-label="Kode voucher"
              className="flex-1 h-10 px-3.5 rounded-xl text-xs sm:text-sm font-mono uppercase ui-input min-w-0"
            />
            <button
              type="button"
              onClick={() => void handleCheckVoucher()}
              disabled={checking || redeeming || !code.trim()}
              className="btn h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-secondary text-xs font-semibold shrink-0 whitespace-nowrap"
            >
              {checking ? 'Memeriksa...' : 'Cek Voucher'}
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs text-red-500 font-medium"
            >
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-semibold"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {preview && (
            <div className="ui-panel rounded-xl p-4 space-y-3 border border-[var(--accent)]/40">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono font-bold text-[var(--accent-readable)]">
                  Voucher Valid: {preview.code}
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Berlaku s/d {formatExpiryShort(preview.expiresAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sisa {preview.remainingUses}/{preview.maxUses} user
                  </span>
                </div>
              </div>

              {preview.note && (
                <p className="text-xs text-[var(--text-secondary)]">{preview.note}</p>
              )}

              {preview.eligiblePackages.length === 1 ? (
                <div className="text-xs text-[var(--text-primary)]">
                  Paket yang diaktifkan:{' '}
                  <strong>
                    {preview.eligiblePackages[0].name} ({preview.eligiblePackages[0].durationLabel})
                  </strong>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-primary)] block">
                    Pilih Paket yang Ingin Diaktifkan
                  </label>
                  <select
                    value={selectedPkgId}
                    onChange={(e) => setSelectedPkgId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl text-xs font-medium ui-input cursor-pointer"
                  >
                    {preview.eligiblePackages.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name} — {pkg.durationLabel} ({formatPriceIdr(pkg.priceIdr)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleRedeem()}
                disabled={redeeming || (!selectedPkgId && preview.eligiblePackages.length > 1)}
                className="w-full btn h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs sm:text-sm font-semibold"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>{redeeming ? 'Mengaktifkan Paket...' : 'Tukar & Aktifkan Paket'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
