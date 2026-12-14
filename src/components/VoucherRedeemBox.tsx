import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Sparkles,
  Ticket,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { formatPriceIdr } from '../../server/planHelpers';
import type {
  AuthUser,
  VoucherDiscountClaimReceipt,
  VoucherPreviewResult,
} from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';
import { getSafeExternalUrl } from '../utils/featureAccess';

interface VoucherRedeemBoxProps {
  user: AuthUser | null;
  isAuthLoading?: boolean;
  preferredPackageId?: string | null;
  preferredPackageName?: string | null;
  paymentContactUrl?: string;
  onClearPreferredPackage?: () => void;
  onPreviewChange?: (preview: VoucherPreviewResult | null) => void;
  onOpenAccountModal: () => void;
  onRedeemed: (message: string) => Promise<void> | void;
  compact?: boolean;
  surface?: 'well' | 'panel';
}

function formatExpiryShort(iso: string | null): string {
  if (!iso) return 'Permanen';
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
  paymentContactUrl = '',
  onClearPreferredPackage,
  onPreviewChange,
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
  const [claimReceipt, setClaimReceipt] = useState<VoucherDiscountClaimReceipt | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const safeContactHref = getSafeExternalUrl(paymentContactUrl);

  const updatePreviewState = (next: VoucherPreviewResult | null) => {
    setPreview(next);
    onPreviewChange?.(next);
  };

  useEffect(() => {
    if (preferredPackageId) {
      setSelectedPkgId(preferredPackageId);
      setPreview(null);
      onPreviewChange?.(null);
      setErrorMsg(null);
    }
  }, [onPreviewChange, preferredPackageId]);

  const handleCheckVoucher = async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setErrorMsg('Masukkan kode voucher terlebih dahulu.');
      return;
    }
    setChecking(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setClaimReceipt(null);
    updatePreviewState(null);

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
      updatePreviewState(data.preview);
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
        mode?: 'free_package' | 'discount';
        message?: string;
        discountClaim?: VoucherDiscountClaimReceipt;
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menukarkan voucher.');
      }
      const msg = data.message || 'Voucher berhasil ditukarkan!';
      setSuccessMsg(msg);
      if (data.mode === 'discount' && data.discountClaim) {
        setClaimReceipt(data.discountClaim);
      } else {
        setClaimReceipt(null);
      }
      setCode('');
      updatePreviewState(null);
      await onRedeemed(msg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menukarkan kode voucher.');
    } finally {
      setRedeeming(false);
    }
  };

  const handleCopyDiscountReceipt = async (receipt: VoucherDiscountClaimReceipt) => {
    const summaryText = [
      'Halo Admin GarisKode, saya ingin konfirmasi aktivasi paket dengan voucher diskon:',
      `- Email Akun: ${receipt.userEmail}`,
      `- Paket: ${receipt.packageName} (${receipt.durationLabel})`,
      `- Kode Voucher: ${receipt.code} (${receipt.rewardLabel})`,
      `- Harga Normal: ${formatPriceIdr(receipt.originalPriceIdr)}`,
      `- Potongan: -${formatPriceIdr(receipt.discountAmountIdr)}`,
      `- Total Bayar: ${formatPriceIdr(receipt.finalPriceIdr)}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 2000);
    } catch {
      setErrorMsg('Gagal menyalin rincian ke clipboard.');
    }
  };

  const selectedEligiblePkg = preview
    ? (preview.eligiblePackages.find((p) => p.id === selectedPkgId) ??
      preview.eligiblePackages[0] ??
      null)
    : null;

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
              Punya Kode Voucher atau Diskon?
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              {preferredPackageName
                ? `Cek kode promo atau voucher aktivasi untuk ${preferredPackageName}.`
                : 'Masukkan kode voucher aktivasi gratis atau kode diskon potongan harga paket Premium.'}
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
            Masuk atau daftar akun terlebih dahulu untuk menukarkan kode voucher atau diskon.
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
                setClaimReceipt(null);
                updatePreviewState(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !checking && !redeeming) {
                  e.preventDefault();
                  void handleCheckVoucher();
                }
              }}
              placeholder="Masukkan kode voucher / diskon (mis. HEMAT25)"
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

          {claimReceipt && (
            <div className="ui-panel rounded-xl p-4 space-y-3 border border-emerald-500/40">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  Klaim Diskon Tercatat · {claimReceipt.code}
                </div>
                <div className="font-mono text-[11px] text-[var(--text-muted)]">
                  {claimReceipt.rewardLabel}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t ui-divider text-xs">
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Paket</div>
                  <div className="font-semibold text-[var(--text-primary)] truncate">
                    {claimReceipt.packageName}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Harga Normal</div>
                  <div className="font-mono tabular-nums text-[var(--text-muted)] line-through">
                    {formatPriceIdr(claimReceipt.originalPriceIdr)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Potongan</div>
                  <div className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                    -{formatPriceIdr(claimReceipt.discountAmountIdr)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[var(--text-muted)]">Total Bayar</div>
                  <div className="font-mono tabular-nums font-bold text-[var(--text-primary)]">
                    {formatPriceIdr(claimReceipt.finalPriceIdr)}
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Kirim rincian di atas ke Admin bersama bukti pembayaran agar paket segera diaktifkan
                untuk akun <span className="font-mono font-semibold">{claimReceipt.userEmail}</span>.
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyDiscountReceipt(claimReceipt)}
                  className="btn btn-sm h-9 min-h-0 px-3.5 rounded-xl ui-btn ui-btn-secondary text-xs font-semibold"
                >
                  {copiedReceipt ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedReceipt ? 'Rincian Disalin' : 'Salin Rincian ke Admin'}</span>
                </button>
                {safeContactHref && (
                  <a
                    href={safeContactHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-sm h-9 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs font-semibold no-underline"
                  >
                    <span>Hubungi Admin</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          )}

          {preview && (
            <div className="ui-panel rounded-xl p-4 space-y-3 border border-[var(--accent)]/40">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[var(--accent-readable)]">
                    Voucher Valid: {preview.code}
                  </span>
                  <span className="text-[var(--text-muted)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {preview.rewardLabel}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {preview.expiresAt
                      ? `Berlaku s/d ${formatExpiryShort(preview.expiresAt)}`
                      : 'Berlaku Permanen'}
                  </span>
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
                  Paket tujuan:{' '}
                  <strong>
                    {preview.eligiblePackages[0].name} ({preview.eligiblePackages[0].durationLabel})
                  </strong>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-primary)] block">
                    Pilih Paket Tujuan
                  </label>
                  <select
                    value={selectedPkgId}
                    onChange={(e) => setSelectedPkgId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl text-xs font-medium ui-input cursor-pointer"
                  >
                    {preview.eligiblePackages.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name} — {pkg.durationLabel} (
                        {preview.rewardType === 'free_package'
                          ? `Gratis dari ${formatPriceIdr(pkg.priceIdr)}`
                          : `${formatPriceIdr(pkg.finalPriceIdr)} dari ${formatPriceIdr(pkg.priceIdr)}`}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedEligiblePkg && preview.rewardType !== 'free_package' && (
                <div className="grid grid-cols-3 gap-3 py-2.5 border-y ui-divider text-xs">
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">Harga Normal</div>
                    <div className="font-mono tabular-nums text-[var(--text-muted)] line-through">
                      {formatPriceIdr(selectedEligiblePkg.priceIdr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">Potongan</div>
                    <div className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                      -{formatPriceIdr(selectedEligiblePkg.discountAmountIdr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[var(--text-muted)]">Total Bayar</div>
                    <div className="font-mono tabular-nums font-bold text-[var(--text-primary)]">
                      {formatPriceIdr(selectedEligiblePkg.finalPriceIdr)}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleRedeem()}
                disabled={redeeming || (!selectedPkgId && preview.eligiblePackages.length > 1)}
                className="w-full btn h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs sm:text-sm font-semibold"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>
                  {redeeming
                    ? 'Memproses Voucher...'
                    : preview.rewardType === 'free_package'
                      ? 'Tukar & Aktifkan Paket'
                      : 'Klaim Diskon & Lihat Rincian Bayar'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

