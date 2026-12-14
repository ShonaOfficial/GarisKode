import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Edit3,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Ticket,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  formatDurationLabel,
  formatPriceIdr,
  type PremiumPackage,
} from '../../server/planHelpers';
import { generateVoucherCode } from '../../server/voucherHelpers';
import type { AdminVoucherItem, VoucherRewardType, VoucherStatus } from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

interface AdminVoucherPanelProps {
  premiumPackages: PremiumPackage[];
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface VoucherStats {
  total: number;
  active: number;
  expired: number;
  exhausted: number;
  disabled: number;
  totalRedemptions: number;
}

type StatusFilter = 'all' | VoucherStatus;

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getPresetDatetimeLocal(hoursFromNow: number): string {
  const d = new Date(Date.now() + hoursFromNow * 3600 * 1000);
  d.setSeconds(0, 0);
  return toLocalDatetimeInputValue(d);
}

function formatDateTimeId(iso: string | null): string {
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

function getStatusMeta(status: VoucherStatus): { label: string; className: string } {
  switch (status) {
    case 'active':
      return { label: 'Aktif', className: 'text-emerald-600 dark:text-emerald-400' };
    case 'expired':
      return { label: 'Hangus', className: 'text-red-500' };
    case 'exhausted':
      return { label: 'Kuota Habis', className: 'text-amber-600 dark:text-amber-400' };
    case 'disabled':
      return { label: 'Nonaktif', className: 'text-[var(--text-muted)]' };
  }
}

export function AdminVoucherPanel({ premiumPackages, onNotify }: AdminVoucherPanelProps) {
  const [vouchers, setVouchers] = useState<AdminVoucherItem[]>([]);
  const [stats, setStats] = useState<VoucherStats>({
    total: 0,
    active: 0,
    expired: 0,
    exhausted: 0,
    disabled: 0,
    totalRedemptions: 0,
  });
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  // Create form state
  const [createMode, setCreateMode] = useState<'manual' | 'auto'>('auto');
  const [manualCode, setManualCode] = useState('');
  const [autoPrefix, setAutoPrefix] = useState('GK');
  const [autoQuantity, setAutoQuantity] = useState<number>(1);
  const [rewardType, setRewardType] = useState<VoucherRewardType>('free_package');
  const [discountValue, setDiscountValue] = useState<number>(20);
  const [packageScope, setPackageScope] = useState<'specific' | 'all'>(() =>
    premiumPackages.length > 0 ? 'specific' : 'all'
  );
  const [selectedPackageIds, setSelectedPackageIds] = useState<string[]>(() =>
    premiumPackages[0]?.id ? [premiumPackages[0].id] : []
  );
  const [maxUses, setMaxUses] = useState<number>(10);
  const [isPermanent, setIsPermanent] = useState<boolean>(false);
  const [expiresLocal, setExpiresLocal] = useState<string>(() => getPresetDatetimeLocal(24 * 7));
  const [note, setNote] = useState('');

  // Recently generated batch preview (for instant copy)
  const [lastCreatedCodes, setLastCreatedCodes] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // List filter & interaction state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Edit voucher modal state
  const [editingVoucher, setEditingVoucher] = useState<AdminVoucherItem | null>(null);
  const [editRewardType, setEditRewardType] = useState<VoucherRewardType>('free_package');
  const [editDiscountValue, setEditDiscountValue] = useState<number>(20);
  const [editScope, setEditScope] = useState<'specific' | 'all'>('all');
  const [editPackageIds, setEditPackageIds] = useState<string[]>([]);
  const [editMaxUses, setEditMaxUses] = useState<number>(1);
  const [editIsPermanent, setEditIsPermanent] = useState<boolean>(false);
  const [editExpiresLocal, setEditExpiresLocal] = useState<string>('');
  const [editActive, setEditActive] = useState<boolean>(true);
  const [editNote, setEditNote] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadVouchers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/vouchers', { credentials: 'include' });
      const data = await parseApiJson<{
        vouchers?: AdminVoucherItem[];
        stats?: VoucherStats;
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat daftar voucher.');
      }
      setVouchers(Array.isArray(data.vouchers) ? data.vouchers : []);
      if (data.stats) setStats(data.stats);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar voucher.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadVouchers();
  }, [loadVouchers]);

  // Keep selectedPackageIds aligned if packages load after initial mount
  useEffect(() => {
    if (
      packageScope === 'specific' &&
      selectedPackageIds.length === 0 &&
      premiumPackages.length > 0
    ) {
      setSelectedPackageIds([premiumPackages[0].id]);
    }
  }, [packageScope, premiumPackages, selectedPackageIds.length]);

  const copyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(label, 'success');
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      onNotify('Gagal menyalin ke clipboard.', 'error');
    }
  };

  const toggleCreatePackage = (pkgId: string) => {
    setSelectedPackageIds((prev) =>
      prev.includes(pkgId) ? prev.filter((id) => id !== pkgId) : [...prev, pkgId]
    );
  };

  const toggleEditPackage = (pkgId: string) => {
    setEditPackageIds((prev) =>
      prev.includes(pkgId) ? prev.filter((id) => id !== pkgId) : [...prev, pkgId]
    );
  };

  const handleCreate = async () => {
    if (packageScope === 'specific' && selectedPackageIds.length === 0) {
      onNotify('Pilih minimal satu paket tujuan, atau pilih "Semua Paket Aktif".', 'error');
      return;
    }
    let resolvedExpiresAt: string | null = null;
    if (!isPermanent) {
      if (!expiresLocal) {
        onNotify('Tentukan tanggal & waktu hangus voucher terlebih dahulu.', 'error');
        return;
      }
      const expDate = new Date(expiresLocal);
      if (!Number.isFinite(expDate.getTime()) || expDate.getTime() <= Date.now()) {
        onNotify('Tanggal hangus voucher harus berada di masa mendatang.', 'error');
        return;
      }
      resolvedExpiresAt = expDate.toISOString();
    }
    if (createMode === 'manual' && !manualCode.trim()) {
      onNotify('Masukkan kode voucher manual atau gunakan mode Generate Otomatis.', 'error');
      return;
    }

    if (rewardType === 'discount_percent' && (discountValue < 1 || discountValue > 99)) {
      onNotify('Diskon persentase harus antara 1% hingga 99%.', 'error');
      return;
    }
    if (rewardType === 'discount_fixed' && (discountValue < 1 || discountValue > 100_000_000)) {
      onNotify('Nominal potongan harga harus antara Rp 1 hingga Rp 100.000.000.', 'error');
      return;
    }

    setCreating(true);
    try {
      const res = await fetch('/api/admin/vouchers', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: createMode,
          code: createMode === 'manual' ? manualCode.trim() : undefined,
          prefix: createMode === 'auto' ? autoPrefix.trim() || 'GK' : undefined,
          quantity: createMode === 'auto' ? autoQuantity : 1,
          rewardType,
          discountValue: rewardType === 'free_package' ? 0 : discountValue,
          applicablePackageIds: packageScope === 'all' ? [] : selectedPackageIds,
          maxUses,
          permanent: isPermanent,
          expiresAt: resolvedExpiresAt,
          note: note.trim(),
        }),
      });
      const data = await parseApiJson<{
        vouchers?: AdminVoucherItem[];
        createdCount?: number;
        error?: string;
      }>(res);
      if (!res.ok || !data.vouchers) {
        throw new Error(data.error || 'Gagal membuat voucher.');
      }

      const codes = data.vouchers.map((v) => v.code);
      setLastCreatedCodes(codes);
      if (createMode === 'manual') {
        setManualCode('');
      }
      setNote('');
      onNotify(
        codes.length === 1
          ? `Voucher ${codes[0]} berhasil dibuat.`
          : `${codes.length} kode voucher berhasil digenerate otomatis.`,
        'success'
      );
      await loadVouchers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat voucher.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (item: AdminVoucherItem) => {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/vouchers/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !item.active }),
      });
      const data = await parseApiJson<{ voucher?: AdminVoucherItem; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengubah status voucher.');
      }
      onNotify(
        !item.active
          ? `Voucher ${item.code} diaktifkan kembali.`
          : `Voucher ${item.code} dinonaktifkan.`,
        'success'
      );
      await loadVouchers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status voucher.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: AdminVoucherItem) => {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/vouchers/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await parseApiJson<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menghapus voucher.');
      }
      setConfirmDeleteId(null);
      onNotify(`Voucher ${item.code} dihapus.`, 'success');
      await loadVouchers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus voucher.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (item: AdminVoucherItem) => {
    setEditingVoucher(item);
    setEditRewardType(item.rewardType ?? 'free_package');
    setEditDiscountValue(
      item.rewardType === 'discount_fixed'
        ? Math.max(1000, item.discountValue || 10000)
        : item.rewardType === 'discount_percent'
          ? Math.min(99, Math.max(1, item.discountValue || 20))
          : 20
    );
    setEditScope(item.applicablePackageIds.length === 0 ? 'all' : 'specific');
    setEditPackageIds([...item.applicablePackageIds]);
    setEditMaxUses(item.maxUses);
    const permanentFlag = !item.expiresAt;
    setEditIsPermanent(permanentFlag);
    const parsedExp = item.expiresAt ? new Date(item.expiresAt) : null;
    setEditExpiresLocal(
      parsedExp && Number.isFinite(parsedExp.getTime())
        ? toLocalDatetimeInputValue(parsedExp)
        : getPresetDatetimeLocal(24 * 7)
    );
    setEditActive(item.active);
    setEditNote(item.note);
  };

  const handleSaveEdit = async () => {
    if (!editingVoucher) return;
    if (editScope === 'specific' && editPackageIds.length === 0) {
      onNotify('Pilih minimal satu paket tujuan atau pilih Semua Paket Aktif.', 'error');
      return;
    }
    if (
      editRewardType === 'discount_percent' &&
      (editDiscountValue < 1 || editDiscountValue > 99)
    ) {
      onNotify('Diskon persentase harus antara 1% hingga 99%.', 'error');
      return;
    }
    if (
      editRewardType === 'discount_fixed' &&
      (editDiscountValue < 1 || editDiscountValue > 100_000_000)
    ) {
      onNotify('Nominal potongan harga harus antara Rp 1 hingga Rp 100.000.000.', 'error');
      return;
    }
    let resolvedEditExpiresAt: string | null = null;
    if (!editIsPermanent) {
      const expDate = new Date(editExpiresLocal);
      if (!Number.isFinite(expDate.getTime())) {
        onNotify('Format tanggal masa berlaku tidak valid.', 'error');
        return;
      }
      resolvedEditExpiresAt = expDate.toISOString();
    }

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/vouchers/${encodeURIComponent(editingVoucher.id)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rewardType: editRewardType,
          discountValue: editRewardType === 'free_package' ? 0 : editDiscountValue,
          applicablePackageIds: editScope === 'all' ? [] : editPackageIds,
          maxUses: editMaxUses,
          permanent: editIsPermanent,
          expiresAt: resolvedEditExpiresAt,
          active: editActive,
          note: editNote.trim(),
        }),
      });
      const data = await parseApiJson<{ voucher?: AdminVoucherItem; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui voucher.');
      }
      setEditingVoucher(null);
      onNotify(`Pengaturan voucher ${editingVoucher.code} diperbarui.`, 'success');
      await loadVouchers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui voucher.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const filteredVouchers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.code.toLowerCase().includes(q) ||
        v.note.toLowerCase().includes(q) ||
        v.packageLabels.some((lbl) => lbl.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, statusFilter, vouchers]);

  return (
    <div className="space-y-8">
      {/* Section Header + KPI Strip */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Manajemen Voucher Paket Premium
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              Buat kode voucher manual atau generate otomatis massal, tentukan paket tujuan, kuota
              jumlah pengguna, serta masa berlaku hangusnya.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadVouchers()}
            disabled={loading}
            className="btn btn-sm h-9 min-h-0 px-3.5 rounded-xl ui-btn ui-btn-secondary text-xs shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Segarkan</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 py-4 border-y ui-divider">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Total Voucher</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)] mt-0.5">
              {stats.total.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">kode terdaftar</div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Voucher Aktif</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {stats.active.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">siap ditukarkan</div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Hangus / Habis</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
              {(stats.expired + stats.exhausted).toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {stats.expired} hangus · {stats.exhausted} habis
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Total Penukaran</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--accent-readable)] mt-0.5">
              {stats.totalRedemptions.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">pengguna mengaktifkan</div>
          </div>
        </div>
      </div>

      {/* Create / Generate Voucher Form */}
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
              Buat Voucher Baru
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Pilih mode Generate Otomatis untuk membuat kode acak aman (bisa sekaligus banyak)
              atau Manual untuk kode promo kustom.
            </p>
          </div>

          <div
            role="group"
            aria-label="Mode pembuatan kode voucher"
            className="ui-well inline-flex p-1 rounded-xl shrink-0 self-start sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setCreateMode('auto')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                createMode === 'auto'
                  ? 'ui-seg-active text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
              <span>Generate Otomatis</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateMode('manual')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                createMode === 'manual'
                  ? 'ui-seg-active text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kode Manual</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
          {/* Left Column: Code / Prefix + Quota + Expiry */}
          <div className="lg:col-span-7 space-y-4">
            {createMode === 'manual' ? (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-primary)] block">
                  Kode Voucher Manual
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualCode}
                    onChange={(e) =>
                      setManualCode(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9_-]/g, '')
                          .slice(0, 32)
                      )
                    }
                    placeholder="Contoh: PROMO-PRO2026 atau UMKMHEMAT"
                    className="flex-1 h-10 px-3.5 rounded-xl text-xs sm:text-sm font-mono uppercase ui-input min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setManualCode(generateVoucherCode(autoPrefix || 'GK'))}
                    className="h-10 px-3.5 rounded-xl ui-btn ui-btn-secondary text-xs font-semibold shrink-0 whitespace-nowrap"
                  >
                    Acak Kode
                  </button>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  4–32 karakter: huruf kapital (A–Z), angka (0–9), tanda hubung (-), atau garis bawah (_).
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-primary)] block">
                    Awalan Kode (Prefix)
                  </label>
                  <input
                    type="text"
                    value={autoPrefix}
                    onChange={(e) =>
                      setAutoPrefix(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 8)
                      )
                    }
                    placeholder="GK"
                    className="w-full h-10 px-3.5 rounded-xl text-xs sm:text-sm font-mono uppercase ui-input"
                  />
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    Contoh: {(autoPrefix || 'GK')}-7K9M-X4P2
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-primary)] block">
                    Jumlah Kode Digenerate
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={autoQuantity}
                      onChange={(e) =>
                        setAutoQuantity(Math.min(50, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="w-24 h-10 px-3 rounded-xl text-xs sm:text-sm font-mono tabular-nums ui-input"
                    />
                    <div className="flex flex-wrap gap-1">
                      {[1, 5, 10, 25].map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          onClick={() => setAutoQuantity(qty)}
                          className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold font-mono tabular-nums cursor-pointer transition-colors ${
                            autoQuantity === qty
                              ? 'ui-mode-active'
                              : 'ui-well text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {qty}x
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Maksimal 50 kode unik sekaligus dalam satu klik.
                  </p>
                </div>
              </div>
            )}

            {/* Quota + Expiry */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-primary)] block">
                  Kuota Pengguna (Maks. User per Kode)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={maxUses}
                  onChange={(e) =>
                    setMaxUses(Math.min(100000, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="w-full h-10 px-3.5 rounded-xl text-xs sm:text-sm font-mono tabular-nums ui-input"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {[1, 5, 25, 100].map((quota) => (
                    <button
                      key={quota}
                      type="button"
                      onClick={() => setMaxUses(quota)}
                      className={`h-7 px-2 rounded-lg text-[11px] font-semibold tabular-nums cursor-pointer transition-colors ${
                        maxUses === quota
                          ? 'ui-mode-active'
                          : 'ui-well text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {quota} user
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Setiap akun hanya dapat menukarkan 1 kode yang sama sebanyak 1 kali.
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[var(--text-primary)]">
                    Masa Berlaku Voucher
                  </label>
                  <div
                    role="group"
                    aria-label="Jenis masa berlaku voucher"
                    className="ui-well inline-flex p-0.5 rounded-xl"
                  >
                    <button
                      type="button"
                      onClick={() => setIsPermanent(false)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        !isPermanent
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Batas Waktu
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPermanent(true)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        isPermanent
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Permanen
                    </button>
                  </div>
                </div>

                {isPermanent ? (
                  <div className="ui-well rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                    Voucher aktif permanen tanpa tanggal hangus hingga dinonaktifkan atau kuota user habis.
                  </div>
                ) : (
                  <>
                    <input
                      type="datetime-local"
                      value={expiresLocal}
                      onChange={(e) => setExpiresLocal(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl text-xs sm:text-sm font-mono tabular-nums ui-input"
                    />
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {[
                        { label: '+24 Jam', hours: 24 },
                        { label: '+7 Hari', hours: 24 * 7 },
                        { label: '+30 Hari', hours: 24 * 30 },
                        { label: '+90 Hari', hours: 24 * 90 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setExpiresLocal(getPresetDatetimeLocal(preset.hours))}
                          className="h-7 px-2 rounded-lg text-[11px] font-semibold ui-well text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Voucher otomatis hangus dan ditolak server melewati batas waktu ini.
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Voucher Reward Type: Free Activation vs Discount % vs Fixed Rp */}
            <div className="space-y-2.5 pt-1">
              <label className="text-xs font-semibold text-[var(--text-primary)] block">
                Jenis Manfaat Voucher
              </label>
              <div
                role="group"
                aria-label="Jenis manfaat voucher"
                className="ui-well inline-flex flex-wrap p-1 rounded-xl"
              >
                <button
                  type="button"
                  onClick={() => setRewardType('free_package')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    rewardType === 'free_package'
                      ? 'ui-seg-active text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Gratis 100% (Aktivasi)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRewardType('discount_percent');
                    setDiscountValue((prev) => (prev >= 1 && prev <= 99 ? prev : 20));
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    rewardType === 'discount_percent'
                      ? 'ui-seg-active text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Diskon Persen (%)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRewardType('discount_fixed');
                    setDiscountValue((prev) => (prev >= 1000 ? prev : 15000));
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                    rewardType === 'discount_fixed'
                      ? 'ui-seg-active text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Potongan Harga (Rp)
                </button>
              </div>

              {rewardType === 'free_package' ? (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Pengguna yang menukarkan kode ini langsung mendapat akses Premium gratis sesuai durasi paket yang dipilih.
                </p>
              ) : rewardType === 'discount_percent' ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-32">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={discountValue}
                        onChange={(e) =>
                          setDiscountValue(Math.min(99, Math.max(1, Number(e.target.value) || 1)))
                        }
                        aria-label="Persentase diskon"
                        className="w-full h-10 pl-3.5 pr-8 rounded-xl text-xs sm:text-sm font-mono tabular-nums ui-input"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[var(--text-muted)]">
                        %
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[10, 20, 30, 50, 75].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setDiscountValue(pct)}
                          className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold font-mono tabular-nums cursor-pointer transition-colors ${
                            discountValue === pct
                              ? 'ui-mode-active'
                              : 'ui-well text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Memotong harga paket sebesar {discountValue}% saat pengguna mengecek/mengklaim kode sebelum pembayaran ke Admin.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-44">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[var(--text-muted)]">
                        Rp
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={100000000}
                        step={1000}
                        value={discountValue}
                        onChange={(e) =>
                          setDiscountValue(
                            Math.min(100_000_000, Math.max(1, Number(e.target.value) || 1000))
                          )
                        }
                        aria-label="Nominal potongan harga"
                        className="w-full h-10 pl-9 pr-3.5 rounded-xl text-xs sm:text-sm font-mono tabular-nums ui-input"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[10000, 20000, 50000, 100000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setDiscountValue(amt)}
                          className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold font-mono tabular-nums cursor-pointer transition-colors ${
                            discountValue === amt
                              ? 'ui-mode-active'
                              : 'ui-well text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {formatPriceIdr(amt)}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Mengurangi harga paket sebesar {formatPriceIdr(discountValue)} (maksimal sebesar harga paket).
                  </p>
                </div>
              )}
            </div>

            {/* Optional campaign note */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--text-primary)] block">
                Catatan / Nama Kampanye (Opsional)
              </label>
              <input
                type="text"
                value={note}
                maxLength={120}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Promo Launching, Bonus Mitra UMKM, Hadiah Giveaway"
                className="w-full h-10 px-3.5 rounded-xl text-xs sm:text-sm ui-input"
              />
            </div>
          </div>

          {/* Right Column: Target Package Selector */}
          <div className="lg:col-span-5 space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--text-primary)] block">
                Berlaku untuk Paket Mana?
              </label>
              <div className="ui-well inline-flex p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setPackageScope('specific')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    packageScope === 'specific'
                      ? 'ui-seg-active text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Paket Tertentu
                </button>
                <button
                  type="button"
                  onClick={() => setPackageScope('all')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    packageScope === 'all'
                      ? 'ui-seg-active text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Semua Paket Aktif
                </button>
              </div>
            </div>

            {packageScope === 'all' ? (
              <div className="ui-well rounded-2xl p-4 text-xs text-[var(--text-secondary)] leading-relaxed">
                Voucher ini dapat ditukarkan untuk memilih salah satu dari seluruh paket Premium
                yang sedang aktif ({premiumPackages.filter((p) => p.active).length} paket).
              </div>
            ) : premiumPackages.length === 0 ? (
              <div className="ui-well rounded-2xl p-4 text-xs text-[var(--text-muted)]">
                Belum ada paket Premium dikonfigurasi. Tambahkan paket di tab Paket &amp; Akses Fitur.
              </div>
            ) : (
              <div className="divide-y divide-[var(--divider)] border-y ui-divider">
                {premiumPackages.map((pkg) => {
                  const checked = selectedPackageIds.includes(pkg.id);
                  return (
                    <label
                      key={pkg.id}
                      className="py-2.5 flex items-start gap-3 cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCreatePackage(pkg.id)}
                        className="mt-0.5 checkbox checkbox-xs checkbox-primary"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {pkg.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                          {formatDurationLabel(pkg.durationValue, pkg.durationUnit)} ·{' '}
                          {formatPriceIdr(pkg.priceIdr)}
                          {!pkg.active && ' · Nonaktif'}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={creating}
              className="w-full btn h-11 min-h-0 px-5 rounded-xl ui-btn ui-btn-primary text-xs sm:text-sm font-semibold"
            >
              {createMode === 'auto' ? (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {creating
                  ? 'Membuat Voucher...'
                  : createMode === 'auto'
                    ? autoQuantity > 1
                      ? `Generate ${autoQuantity} Voucher Otomatis`
                      : 'Generate Voucher Otomatis'
                    : 'Simpan Voucher Manual'}
              </span>
            </button>
          </div>
        </div>

        {/* Just-generated codes quick copy strip */}
        {lastCreatedCodes.length > 0 && (
          <div className="ui-well rounded-2xl p-4 space-y-2.5 border border-emerald-500/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {lastCreatedCodes.length === 1
                  ? 'Kode Voucher Baru Siap Dibagikan'
                  : `${lastCreatedCodes.length} Kode Voucher Baru Siap Dibagikan`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      lastCreatedCodes.join('\n'),
                      'batch-all',
                      `${lastCreatedCodes.length} kode voucher disalin.`
                    )
                  }
                  className="btn btn-xs h-8 min-h-0 px-3 rounded-lg ui-btn ui-btn-primary text-xs"
                >
                  {copiedKey === 'batch-all' ? (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Salin Semua</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLastCreatedCodes([])}
                  aria-label="Tutup daftar kode baru"
                  className="w-7 h-7 rounded-lg ui-btn ui-btn-ghost inline-flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {lastCreatedCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => void copyText(code, `new-${code}`, `Kode ${code} disalin.`)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg ui-panel text-xs font-mono font-bold text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                >
                  <span>{code}</span>
                  {copiedKey === `new-${code}` ? (
                    <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Voucher Inventory & Filters */}
      <div className="space-y-4 pt-6 border-t ui-divider">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode voucher, paket, atau catatan..."
              className="w-full h-10 pl-10 pr-3.5 rounded-xl text-xs sm:text-sm ui-input"
            />
          </div>

          <div
            role="group"
            aria-label="Filter status voucher"
            className="ui-well inline-flex flex-wrap p-0.5 rounded-xl shrink-0"
          >
            {(
              [
                { id: 'all', label: `Semua (${stats.total})` },
                { id: 'active', label: `Aktif (${stats.active})` },
                { id: 'expired', label: `Hangus (${stats.expired})` },
                { id: 'exhausted', label: `Habis (${stats.exhausted})` },
                { id: 'disabled', label: `Nonaktif (${stats.disabled})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  statusFilter === tab.id
                    ? 'ui-seg-active text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs sm:text-sm text-[var(--text-muted)]">
            Memuat daftar voucher...
          </div>
        ) : filteredVouchers.length === 0 ? (
          <div className="py-10 text-center border-t ui-divider space-y-1.5">
            <Ticket className="w-7 h-7 text-[var(--text-muted)] mx-auto opacity-60" aria-hidden="true" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {vouchers.length === 0
                ? 'Belum ada voucher yang dibuat'
                : 'Tidak ada voucher yang sesuai filter'}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {vouchers.length === 0
                ? 'Gunakan formulir di atas untuk membuat voucher manual atau generate otomatis.'
                : 'Coba ubah kata kunci pencarian atau pilih tab status lainnya.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--divider)] border-y ui-divider">
            {filteredVouchers.map((item) => {
              const statusMeta = getStatusMeta(item.status);
              const pct = Math.min(100, Math.round((item.usedCount / Math.max(1, item.maxUses)) * 100));
              const isExpanded = expandedId === item.id;
              const redemptions = item.redemptions ?? [];
              const isBusy = busyId === item.id;

              return (
                <div key={item.id} className="py-4 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(item.code, item.id, `Kode ${item.code} disalin.`)
                          }
                          title="Klik untuk menyalin kode voucher"
                          className="inline-flex items-center gap-1.5 font-mono text-sm sm:text-base font-bold text-[var(--text-primary)] hover:text-[var(--accent-readable)] transition-colors cursor-pointer"
                        >
                          <span>{item.code}</span>
                          {copiedKey === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                          )}
                        </button>
                        <span className="text-[var(--text-muted)]" aria-hidden="true">
                          ·
                        </span>
                        <span className={`text-xs font-bold ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                        <span className="text-[var(--text-muted)]" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`text-xs font-semibold font-mono tabular-nums ${
                            item.rewardType === 'free_package'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-[var(--accent-readable)]'
                          }`}
                        >
                          {item.rewardLabel}
                        </span>
                        {item.note && (
                          <>
                            <span className="text-[var(--text-muted)]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-xs text-[var(--text-secondary)] truncate max-w-[260px]">
                              {item.note}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                        <span className="text-[var(--text-secondary)] font-medium">
                          Paket: {item.packageLabels.join(', ')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {item.usedCount}/{item.maxUses} user (sisa {item.remainingUses})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          {item.expiresAt
                            ? `${item.isExpired ? 'Hangus: ' : 'Berlaku s/d '}${formatDateTimeId(item.expiresAt)}`
                            : 'Berlaku Permanen'}
                        </span>
                      </div>

                      <div className="w-full max-w-xs h-1 rounded-full bg-[var(--divider)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            item.isExhausted
                              ? 'bg-amber-500'
                              : item.isExpired
                                ? 'bg-red-500'
                                : 'bg-[var(--accent)]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="h-8 px-2.5 rounded-lg ui-btn ui-btn-secondary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer tabular-nums"
                      >
                        <span>Riwayat ({redemptions.length})</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        disabled={isBusy}
                        className="h-8 px-2.5 rounded-lg ui-btn ui-btn-secondary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleActive(item)}
                        disabled={isBusy}
                        title={item.active ? 'Nonaktifkan sementara' : 'Aktifkan kembali'}
                        className="h-8 px-2.5 rounded-lg ui-btn ui-btn-secondary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {item.active ? (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Jeda</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                            <span>Aktifkan</span>
                          </>
                        )}
                      </button>

                      {confirmDeleteId === item.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            disabled={isBusy}
                            className="h-8 px-2.5 rounded-lg bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Hapus?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2 rounded-lg ui-btn ui-btn-secondary text-[11px] cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          disabled={isBusy}
                          aria-label={`Hapus voucher ${item.code}`}
                          title="Hapus voucher"
                          className="h-8 w-8 rounded-lg ui-btn ui-btn-secondary text-red-500 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Redemptions List */}
                  {isExpanded && (
                    <div className="ui-well rounded-xl p-3.5 space-y-2">
                      <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                        Riwayat Pengguna yang Menukarkan Voucher {item.code}
                      </div>
                      {redemptions.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)]">
                          Belum ada pengguna yang menukarkan kode voucher ini.
                        </p>
                      ) : (
                        <div className="divide-y divide-[var(--divider)]">
                          {redemptions.map((r) => (
                            <div
                              key={r.id}
                              className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {r.userName || 'Pengguna'}
                                </span>{' '}
                                <span className="text-[var(--text-muted)] font-mono">
                                  ({r.userEmail})
                                </span>
                              </div>
                              <div className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums shrink-0">
                                {r.packageName} ({formatDurationLabel(r.durationValue, r.durationUnit)})
                                {r.rewardType && r.rewardType !== 'free_package'
                                  ? ` · ${formatPriceIdr(r.originalPriceIdr)} → ${formatPriceIdr(r.finalPriceIdr)} (Hemat ${formatPriceIdr(r.discountAmountIdr)})`
                                  : ' · Gratis 100%'}{' '}
                                · {formatDateTimeId(r.redeemedAt)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Voucher Modal */}
      {editingVoucher && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit voucher ${editingVoucher.code}`}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingVoucher(null);
          }}
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto ui-dropdown rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Edit Voucher <span className="font-mono">{editingVoucher.code}</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  Sudah dipakai {editingVoucher.usedCount} dari {editingVoucher.maxUses} user.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingVoucher(null)}
                aria-label="Tutup dialog edit"
                className="w-8 h-8 rounded-xl ui-btn ui-btn-ghost flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[var(--text-primary)] block">
                    Kuota Maksimal User
                  </label>
                  <input
                    type="number"
                    min={Math.max(1, editingVoucher.usedCount)}
                    max={100000}
                    value={editMaxUses}
                    onChange={(e) =>
                      setEditMaxUses(
                        Math.max(editingVoucher.usedCount, Number(e.target.value) || 1)
                      )
                    }
                    className="w-full h-10 px-3 rounded-xl text-xs font-mono tabular-nums ui-input"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[var(--text-primary)]">
                      Masa Berlaku
                    </label>
                    <div
                      role="group"
                      aria-label="Jenis masa berlaku edit voucher"
                      className="ui-well inline-flex p-0.5 rounded-lg"
                    >
                      <button
                        type="button"
                        onClick={() => setEditIsPermanent(false)}
                        className={`h-6 px-2 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          !editIsPermanent
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Batas Waktu
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditIsPermanent(true)}
                        className={`h-6 px-2 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          editIsPermanent
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Permanen
                      </button>
                    </div>
                  </div>
                  {editIsPermanent ? (
                    <div className="ui-well rounded-xl h-10 px-3 flex items-center text-xs text-[var(--text-secondary)]">
                      Permanen — tidak pernah hangus
                    </div>
                  ) : (
                    <input
                      type="datetime-local"
                      value={editExpiresLocal}
                      onChange={(e) => setEditExpiresLocal(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl text-xs font-mono tabular-nums ui-input"
                    />
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-[var(--text-primary)] block">
                  Jenis Manfaat Voucher
                </label>
                <div className="ui-well inline-flex flex-wrap p-0.5 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setEditRewardType('free_package')}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      editRewardType === 'free_package'
                        ? 'ui-seg-active text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Gratis 100%
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditRewardType('discount_percent');
                      setEditDiscountValue((prev) => (prev >= 1 && prev <= 99 ? prev : 20));
                    }}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      editRewardType === 'discount_percent'
                        ? 'ui-seg-active text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Diskon (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditRewardType('discount_fixed');
                      setEditDiscountValue((prev) => (prev >= 1000 ? prev : 15000));
                    }}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      editRewardType === 'discount_fixed'
                        ? 'ui-seg-active text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Potongan (Rp)
                  </button>
                </div>

                {editRewardType === 'discount_percent' && (
                  <div className="relative w-32">
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={editDiscountValue}
                      onChange={(e) =>
                        setEditDiscountValue(Math.min(99, Math.max(1, Number(e.target.value) || 1)))
                      }
                      aria-label="Edit persentase diskon"
                      className="w-full h-10 pl-3 pr-8 rounded-xl text-xs font-mono tabular-nums ui-input"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[var(--text-muted)]">
                      %
                    </span>
                  </div>
                )}

                {editRewardType === 'discount_fixed' && (
                  <div className="relative w-44">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[var(--text-muted)]">
                      Rp
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={100000000}
                      step={1000}
                      value={editDiscountValue}
                      onChange={(e) =>
                        setEditDiscountValue(
                          Math.min(100_000_000, Math.max(1, Number(e.target.value) || 1000))
                        )
                      }
                      aria-label="Edit nominal potongan harga"
                      className="w-full h-10 pl-9 pr-3 rounded-xl text-xs font-mono tabular-nums ui-input"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-primary)] block">
                  Berlaku untuk Paket
                </label>
                <div className="ui-well inline-flex p-0.5 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setEditScope('specific')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      editScope === 'specific'
                        ? 'ui-seg-active text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Paket Tertentu
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditScope('all')}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      editScope === 'all'
                        ? 'ui-seg-active text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Semua Paket Aktif
                  </button>
                </div>

                {editScope === 'specific' && (
                  <div className="divide-y divide-[var(--divider)] border-y ui-divider mt-2">
                    {premiumPackages.map((pkg) => (
                      <label
                        key={pkg.id}
                        className="py-2 flex items-center gap-2.5 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={editPackageIds.includes(pkg.id)}
                          onChange={() => toggleEditPackage(pkg.id)}
                          className="checkbox checkbox-xs checkbox-primary"
                        />
                        <span className="font-medium text-[var(--text-primary)]">{pkg.name}</span>
                        <span className="text-[var(--text-muted)] font-mono text-[11px]">
                          ({formatDurationLabel(pkg.durationValue, pkg.durationUnit)})
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-primary)] block">
                  Catatan Promo
                </label>
                <input
                  type="text"
                  value={editNote}
                  maxLength={120}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl text-xs ui-input"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="checkbox checkbox-xs checkbox-primary"
                />
                <span>Status voucher aktif (dapat ditukarkan sebelum tanggal hangus)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t ui-divider">
              <button
                type="button"
                onClick={() => setEditingVoucher(null)}
                className="btn btn-sm h-9 min-h-0 px-4 rounded-xl ui-btn ui-btn-secondary text-xs"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                disabled={savingEdit}
                className="btn btn-sm h-9 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
