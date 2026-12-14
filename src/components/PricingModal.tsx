import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crown,
  ExternalLink,
  Lock,
  Sparkles,
  Ticket,
  UserCheck,
  X,
} from 'lucide-react';
import {
  buildPerksFromIncludedFeatures,
  DEFAULT_PAYMENT_CONTACT_NOTE,
  FEATURE_CATALOG,
  formatDurationLabel,
  formatPriceIdr,
  getFeatureDefinition,
  getPackageBadgeLabels,
  type FeatureAccessMap,
  type FeatureKey,
  type FeatureLoginMap,
  type PremiumPackage,
} from '../../server/planHelpers';
import type { AuthUser, VoucherPreviewResult } from '../types/barcode';
import { formatRemainingPlanLabel, getSafeExternalUrl } from '../utils/featureAccess';
import { VoucherRedeemBox } from './VoucherRedeemBox';

interface PricingModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser | null;
  isAuthLoading?: boolean;
  featureAccess: FeatureAccessMap;
  featureLoginRequired?: FeatureLoginMap;
  premiumPackages: PremiumPackage[];
  paymentContactNote: string;
  paymentContactUrl: string;
  lockedFeatureKey: FeatureKey | null;
  onOpenAccountModal: () => void;
  onVoucherRedeemed?: (message: string) => Promise<void> | void;
}

export function PricingModal({
  open,
  onClose,
  user,
  isAuthLoading = false,
  featureAccess,
  featureLoginRequired,
  premiumPackages,
  paymentContactNote,
  paymentContactUrl,
  lockedFeatureKey,
  onOpenAccountModal,
  onVoucherRedeemed,
}: PricingModalProps) {
  const [selectedVoucherPkg, setSelectedVoucherPkg] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [activeVoucherPreview, setActiveVoucherPreview] = useState<VoucherPreviewResult | null>(null);
  const voucherBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedVoucherPkg(null);
      setActiveVoucherPreview(null);
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const lockedDef = lockedFeatureKey ? getFeatureDefinition(lockedFeatureKey) : null;
  const safeContactHref = getSafeExternalUrl(paymentContactUrl);
  const freeFeatures = FEATURE_CATALOG.filter((f) => featureAccess[f.key] !== 'premium');
  const premiumFeatures = FEATURE_CATALOG.filter((f) => featureAccess[f.key] === 'premium');
  const planStatusText = isAuthLoading
    ? 'Memeriksa status akun...'
    : formatRemainingPlanLabel(user);
  const isUserPremium = Boolean(user && (user.role === 'admin' || user.isPremiumActive));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paket & Fitur GarisKode"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto ui-dropdown rounded-3xl shadow-2xl">
        {/* Sticky Header */}
        <div className="px-5 sm:px-7 py-4 border-b ui-divider flex items-center justify-between gap-3 sticky top-0 ui-dropdown z-10">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl ui-btn-primary inline-flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4 text-white" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
                Paket Langganan &amp; Akses Fitur
              </h2>
              <p className="text-xs text-[var(--text-muted)] truncate tabular-nums">
                Status akun Anda: <strong className="text-[var(--text-primary)]">{planStatusText}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela paket"
            className="w-8 h-8 rounded-xl ui-btn ui-btn-ghost flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-7 space-y-6">
          {/* Contextual Locked Feature Callout */}
          {lockedDef && !isUserPremium && (
            <div className="ui-well rounded-2xl p-4 border border-[var(--accent)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center shrink-0 mt-0.5">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                    Fitur &ldquo;{lockedDef.label}&rdquo; termasuk dalam Paket Premium
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {lockedDef.description}
                  </p>
                </div>
              </div>
              {!isAuthLoading && !user && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccountModal();
                  }}
                  className="btn btn-sm h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Masuk / Daftar Akun</span>
                </button>
              )}
            </div>
          )}

          {/* Active Premium Packages */}
          {premiumPackages.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
                  Pilihan Paket Premium
                </h3>
                <span className="text-xs text-[var(--text-muted)]">
                  Fleksibel harian, bulanan, hingga tahunan
                </span>
              </div>

              <div
                className={`grid gap-4 ${
                  premiumPackages.length === 1
                    ? 'grid-cols-1 max-w-md'
                    : premiumPackages.length === 2
                      ? 'grid-cols-1 md:grid-cols-2'
                      : 'grid-cols-1 md:grid-cols-3'
                }`}
              >
                {premiumPackages.map((pkg) => {
                  const { customBadge, savingsLabel } = getPackageBadgeLabels(
                    pkg,
                    premiumPackages
                  );
                  const displayFeatures = Array.isArray(pkg.includedFeatures)
                    ? buildPerksFromIncludedFeatures(pkg.includedFeatures, featureAccess)
                    : pkg.perks;

                  const discountedMatch =
                    activeVoucherPreview?.eligiblePackages.find((ep) => ep.id === pkg.id) ?? null;

                  return (
                    <div
                      key={pkg.id}
                      className={`rounded-2xl p-5 flex flex-col justify-between gap-4 border transition-colors ${
                        pkg.highlighted
                          ? 'ui-panel border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                          : 'ui-well border-[var(--divider)]'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[var(--accent-readable)] uppercase tracking-wide">
                            {formatDurationLabel(pkg.durationValue, pkg.durationUnit)}
                          </span>
                          {(customBadge || savingsLabel) && (
                            <span className="text-[11px] font-semibold flex items-center gap-1.5 tabular-nums">
                              {customBadge && (
                                <span className="text-[var(--accent-readable)]">{customBadge}</span>
                              )}
                              {customBadge && savingsLabel && (
                                <span className="text-[var(--text-muted)]" aria-hidden="true">
                                  ·
                                </span>
                              )}
                              {savingsLabel && (
                                <span className="text-emerald-400 font-bold">{savingsLabel}</span>
                              )}
                            </span>
                          )}
                        </div>

                        <div>
                          <h4 className="font-display text-base font-bold text-[var(--text-primary)]">
                            {pkg.name}
                          </h4>
                          {pkg.tagline && (
                            <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                              {pkg.tagline}
                            </p>
                          )}
                        </div>

                        {discountedMatch && activeVoucherPreview ? (
                          <div className="pt-1 space-y-0.5 tabular-nums">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="font-display text-2xl font-bold text-emerald-500">
                                {activeVoucherPreview.rewardType === 'free_package'
                                  ? 'Rp 0'
                                  : formatPriceIdr(discountedMatch.finalPriceIdr)}
                              </span>
                              <span className="text-xs font-mono text-[var(--text-muted)] line-through">
                                {formatPriceIdr(pkg.priceIdr)}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-emerald-500 font-semibold">
                              {activeVoucherPreview.code} · {activeVoucherPreview.rewardLabel}
                            </div>
                          </div>
                        ) : (
                          <div className="pt-1 font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                            {formatPriceIdr(pkg.priceIdr)}
                          </div>
                        )}

                        {displayFeatures.length > 0 && (
                          <ul className="space-y-1.5 pt-2 border-t ui-divider">
                            {displayFeatures.map((perk, idx) => (
                              <li
                                key={`${pkg.id}-perk-${idx}`}
                                className="flex items-start gap-2 text-xs text-[var(--text-secondary)]"
                              >
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
                                  aria-hidden="true"
                                />
                                <span>{perk}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                    <div className="space-y-2">
                      {safeContactHref ? (
                        <a
                          href={safeContactHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`w-full btn h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn no-underline ${
                            pkg.highlighted ? 'ui-btn-primary' : 'ui-btn-secondary'
                          }`}
                        >
                          <span>Pilih {pkg.name}</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled={isAuthLoading}
                          onClick={() => {
                            if (!isAuthLoading && !user) {
                              onClose();
                              onOpenAccountModal();
                            }
                          }}
                          className={`w-full btn h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ${
                            pkg.highlighted ? 'ui-btn-primary' : 'ui-btn-secondary'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {isAuthLoading
                              ? 'Memeriksa sesi...'
                              : user
                                ? 'Hubungi Admin untuk Aktivasi'
                                : 'Masuk untuk Aktivasi'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedVoucherPkg({ id: pkg.id, name: pkg.name });
                          voucherBoxRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          });
                        }}
                        className="w-full py-1.5 text-[11px] font-semibold text-[var(--accent-readable)] hover:underline inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Pakai Voucher untuk Paket Ini</span>
                      </button>
                    </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Voucher Redemption Box */}
          <div ref={voucherBoxRef}>
            <VoucherRedeemBox
              user={user}
              isAuthLoading={isAuthLoading}
              preferredPackageId={selectedVoucherPkg?.id ?? null}
              preferredPackageName={selectedVoucherPkg?.name ?? null}
              paymentContactUrl={paymentContactUrl}
              onClearPreferredPackage={() => setSelectedVoucherPkg(null)}
              onPreviewChange={setActiveVoucherPreview}
              onOpenAccountModal={() => {
                onClose();
                onOpenAccountModal();
              }}
              onRedeemed={async (message) => {
                if (onVoucherRedeemed) {
                  await onVoucherRedeemed(message);
                }
              }}
              compact
            />
          </div>

          {/* Live Feature Breakdown: Free vs Premium */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t ui-divider">
            <div className="ui-well rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                <span>Fitur Gratis (Free)</span>
                <span className="font-mono text-[var(--text-muted)] tabular-nums">
                  {freeFeatures.length} fitur
                </span>
              </div>
              {freeFeatures.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Semua fitur saat ini diatur ke mode Premium oleh Admin.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {freeFeatures.map((f) => {
                    const needsLogin = Boolean(featureLoginRequired?.[f.key]);
                    return (
                      <li key={f.key} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                        <Check
                          className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>
                          {f.label}
                          {needsLogin && (
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {' '}
                              · Perlu login gratis
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="ui-well rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[var(--accent-readable)]">
                <span className="inline-flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Fitur Eksklusif Premium</span>
                </span>
                <span className="font-mono tabular-nums">{premiumFeatures.length} fitur</span>
              </div>
              {premiumFeatures.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Saat ini seluruh fitur dibuka gratis untuk semua pengguna!
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {premiumFeatures.map((f) => (
                    <li key={f.key} className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                      <Crown
                        className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{f.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Payment / Activation Instructions Footer */}
          <div className="ui-well rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {paymentContactNote || DEFAULT_PAYMENT_CONTACT_NOTE}
              {user && (
                <>
                  {' '}
                  Sertakan email akun Anda:{' '}
                  <strong className="font-mono text-[var(--text-primary)]">{user.email}</strong>.
                </>
              )}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              {!isAuthLoading && !user && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccountModal();
                  }}
                  className="btn btn-sm h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-secondary"
                >
                  Masuk / Daftar
                </button>
              )}
              {safeContactHref && (
                <a
                  href={safeContactHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-sm h-9 min-h-0 px-4 text-xs rounded-xl ui-btn ui-btn-primary no-underline"
                >
                  <span>Hubungi Admin</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
