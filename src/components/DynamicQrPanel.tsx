import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  LogIn,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ScanLine,
  Shield,
  Shuffle,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  generateRandomSlug,
  sanitizeSlug,
  type UpsertDynamicLinkPayload,
} from '../hooks/useDynamicLinks';
import type {
  DynamicBioItem,
  DynamicBioPageData,
  DynamicBioTemplate,
  DynamicQrAnalyticsReport,
  DynamicQrContentType,
  DynamicQrLink,
  FeatureKey,
} from '../types/barcode';
import {
  formatPdfFileSize,
  isSafeHttpOrPdfUrl,
  uploadPdfFile,
} from '../utils/pdfUploadClient';
import { DynamicAnalyticsModal } from './DynamicAnalyticsModal';

interface DynamicQrPanelProps {
  slug: string;
  baseUrl: string;
  links: DynamicQrLink[];
  loadingLinks: boolean;
  isSignedIn: boolean;
  isAuthLoading?: boolean;
  hasFeature: (key: FeatureKey) => boolean;
  onRequirePremium: (key: FeatureKey) => void;
  onOpenAccountModal: () => void;
  onRefreshLinks: () => Promise<void>;
  onChangeSlug: (nextSlug: string) => void;
  onChangeBaseUrl: (nextBaseUrl: string) => void;
  onSaveLink: (payload: UpsertDynamicLinkPayload) => Promise<DynamicQrLink>;
  onToggleActive: (slug: string) => Promise<DynamicQrLink>;
  onRemoveLink: (id: string) => Promise<void>;
  onFetchAnalytics: (linkId: string, days: 7 | 30) => Promise<DynamicQrAnalyticsReport>;
  onTestDynamicScan: (slug: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const DEFAULT_BIO_TEMPLATES: Record<DynamicBioTemplate, DynamicBioPageData> = {
  bio: {
    template: 'bio',
    displayName: 'Studio GarisKode',
    subtitle: 'Kreator Digital & Brand',
    bio: 'Temukan katalog terbaru, media sosial, dan kontak cepat kami di satu halaman.',
    accentColor: '#7C3AED',
    phone: '',
    whatsapp: '6281234567890',
    email: 'halo@gariskode.my.id',
    address: '',
    website: 'https://gariskode.my.id',
    items: [
      { id: 'bio_1', label: 'Website Resmi', url: 'https://gariskode.my.id', description: 'Kunjungi halaman utama kami' },
      { id: 'bio_2', label: 'Instagram', url: 'https://instagram.com', description: 'Update promo & portofolio harian' },
    ],
  },
  menu: {
    template: 'menu',
    displayName: 'Kedai Kopi Nusantara',
    subtitle: 'Buka Setiap Hari · 08.00 - 22.00',
    bio: 'Kopi arabika pilihan sangrai segar dan camilan hangat.',
    accentColor: '#B45309',
    phone: '',
    whatsapp: '6281234567890',
    email: '',
    address: 'Jl. Melati No. 18, Jakarta',
    website: '',
    items: [
      { id: 'menu_1', label: 'Kopi Susu Gula Aren', price: 'Rp 24.000', description: 'Espresso house blend + susu segar + aren organik' },
      { id: 'menu_2', label: 'Matcha Latte Dingin', price: 'Rp 28.000', description: 'Uji matcha Jepang dengan susu creamy' },
      { id: 'menu_3', label: 'Croissant Butter', price: 'Rp 22.000', description: 'Dipanggang hangat setiap pagi' },
    ],
  },
  vcard: {
    template: 'vcard',
    displayName: 'Raka Pratama',
    subtitle: 'Product Manager · PT Nusantara Digital',
    bio: 'Hubungi saya langsung via WhatsApp, email, atau simpan kartu kontak (.vcf).',
    accentColor: '#2563EB',
    phone: '+6281234567890',
    whatsapp: '6281234567890',
    email: 'raka@perusahaan.id',
    address: 'SCBD Lot 10, Jakarta Selatan',
    website: 'https://gariskode.my.id',
    items: [
      { id: 'vc_1', label: 'Portofolio & LinkedIn', url: 'https://linkedin.com', description: 'Profil profesional' },
    ],
  },
  store: {
    template: 'store',
    displayName: 'Toko Berkah Jaya',
    subtitle: 'Grosir & Eceran Terpercaya',
    bio: 'Pesan cepat lewat WhatsApp atau kunjungi etalase marketplace resmi kami.',
    accentColor: '#059669',
    phone: '+6281234567890',
    whatsapp: '6281234567890',
    email: '',
    address: 'Ruko Sentra Niaga Blok B4',
    website: 'https://gariskode.my.id',
    items: [
      { id: 'st_1', label: 'Beri Ulasan di Google Maps', url: 'https://maps.google.com', description: 'Terima kasih atas bintang 5 Anda!' },
      { id: 'st_2', label: 'Katalog Marketplace', url: 'https://gariskode.my.id', description: 'Cek stok & harga promo' },
    ],
  },
};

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

function isoToLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function DynamicQrPanel({
  slug,
  baseUrl,
  links,
  loadingLinks,
  isSignedIn,
  isAuthLoading = false,
  hasFeature,
  onRequirePremium,
  onOpenAccountModal,
  onRefreshLinks,
  onChangeSlug,
  onChangeBaseUrl,
  onSaveLink,
  onToggleActive,
  onRemoveLink,
  onFetchAnalytics,
  onTestDynamicScan,
  onNotify,
}: DynamicQrPanelProps) {
  const canPdfUpload = hasFeature('qr_pdf_upload');
  const canBio = hasFeature('dynamic_qr_bio');
  const canSecurity = hasFeature('dynamic_qr_security');
  const canAnalytics = hasFeature('dynamic_qr_analytics');
  const cleanSlug = sanitizeSlug(slug);
  const activeRecord = links.find((item) => item.slug.toLowerCase() === cleanSlug);

  const [titleDraft, setTitleDraft] = useState(
    activeRecord?.title ?? 'Tautan Dinamis Baru'
  );
  const [contentTypeDraft, setContentTypeDraft] = useState<DynamicQrContentType>(
    activeRecord?.contentType ?? 'url'
  );
  const [targetDraft, setTargetDraft] = useState(
    activeRecord?.targetUrl ?? 'https://gariskode.my.id'
  );
  const [pdfFileIdDraft, setPdfFileIdDraft] = useState<string | null>(
    activeRecord?.pdfFileId ?? null
  );
  const [pdfFileNameDraft, setPdfFileNameDraft] = useState<string | null>(
    activeRecord?.pdfFileName ?? null
  );
  const [pdfFileSizeDraft, setPdfFileSizeDraft] = useState<number | null>(
    activeRecord?.pdfFileSize ?? null
  );
  const [bioDraft, setBioDraft] = useState<DynamicBioPageData>(
    activeRecord?.bioPage ?? DEFAULT_BIO_TEMPLATES.bio
  );
  const [noteDraft, setNoteDraft] = useState(activeRecord?.note ?? '');

  // Security & Scheduling drafts
  const [showSecurityBox, setShowSecurityBox] = useState(false);
  const [pinDraft, setPinDraft] = useState('');
  const [clearPasswordDraft, setClearPasswordDraft] = useState(false);
  const [expiresAtDraft, setExpiresAtDraft] = useState(
    isoToLocalDateTimeInput(activeRecord?.expiresAt)
  );
  const [maxScansDraft, setMaxScansDraft] = useState(
    activeRecord?.maxScans ? String(activeRecord.maxScans) : ''
  );

  const [showDomainInput, setShowDomainInput] = useState(false);
  const [analyticsModalOpen, setAnalyticsModalOpen] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [isPdfDragOver, setIsPdfDragOver] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-select the creator's first saved link if current slug isn't owned yet & links just loaded
  const hasAutoSelectedRef = useRef(false);
  useEffect(() => {
    if (!isSignedIn) {
      hasAutoSelectedRef.current = false;
      return;
    }
    if (!hasAutoSelectedRef.current && links.length > 0 && !activeRecord) {
      hasAutoSelectedRef.current = true;
      onChangeSlug(links[0].slug);
    }
  }, [isSignedIn, links, activeRecord, onChangeSlug]);

  useEffect(() => {
    if (activeRecord) {
      setTitleDraft(activeRecord.title);
      setContentTypeDraft(activeRecord.contentType);
      setTargetDraft(activeRecord.targetUrl);
      setPdfFileIdDraft(activeRecord.pdfFileId);
      setPdfFileNameDraft(activeRecord.pdfFileName);
      setPdfFileSizeDraft(activeRecord.pdfFileSize);
      setBioDraft(activeRecord.bioPage ?? DEFAULT_BIO_TEMPLATES.bio);
      setNoteDraft(activeRecord.note);
      setPinDraft('');
      setClearPasswordDraft(false);
      setExpiresAtDraft(isoToLocalDateTimeInput(activeRecord.expiresAt));
      setMaxScansDraft(activeRecord.maxScans ? String(activeRecord.maxScans) : '');
    }
  }, [
    activeRecord?.id,
    activeRecord?.slug,
    activeRecord?.title,
    activeRecord?.contentType,
    activeRecord?.targetUrl,
    activeRecord?.pdfFileId,
    activeRecord?.pdfFileName,
    activeRecord?.pdfFileSize,
    activeRecord?.bioPage,
    activeRecord?.expiresAt,
    activeRecord?.maxScans,
    activeRecord?.note,
  ]);

  const encodedPreview = cleanSlug ? `${baseUrl}${cleanSlug}` : '';

  if (isAuthLoading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Memeriksa sesi QR Dinamis"
        className="ui-well rounded-2xl p-4 sm:p-5 space-y-3 animate-pulse"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="h-3.5 w-36 rounded bg-[var(--panel-bg)]" />
          <div className="flex items-center gap-2">
            <div className="h-5 w-16 rounded-lg bg-[var(--panel-bg)]" />
            <div className="h-5 w-16 rounded-lg bg-[var(--panel-bg)]" />
          </div>
        </div>
        <div className="h-11 w-full rounded-xl bg-[var(--panel-bg)]" />
        <div className="grid grid-cols-3 gap-1.5">
          <div className="h-9 rounded-lg bg-[var(--panel-bg)]" />
          <div className="h-9 rounded-lg bg-[var(--panel-bg)]" />
          <div className="h-9 rounded-lg bg-[var(--panel-bg)]" />
        </div>
        <div className="h-11 w-full rounded-xl bg-[var(--panel-bg)]" />
        <div className="flex items-center gap-2 pt-1">
          <div className="h-10 flex-1 rounded-xl bg-[var(--panel-bg)]" />
          <div className="h-10 w-24 rounded-xl bg-[var(--panel-bg)]" />
        </div>
      </div>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="ui-well rounded-2xl p-4 sm:p-5 space-y-3 animate-fade-in">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Masuk Akun untuk QR Dinamis, Halaman Bio &amp; Analitik
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              QR Dinamis mendukung tautan URL, file PDF, hingga <strong>Halaman Mini Bio / Menu Digital</strong>{' '}
              dengan kunci PIN, tanggal kadaluarsa, batas scan, serta grafik analitik privat.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAccountModal}
          className="w-full btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm"
        >
          <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Masuk / Daftar Akun</span>
        </button>
      </div>
    );
  }

  const updateBioField = <K extends keyof DynamicBioPageData>(
    key: K,
    value: DynamicBioPageData[K]
  ) => {
    setBioDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateBioItem = (idx: number, patch: Partial<DynamicBioItem>) => {
    setBioDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const addBioItem = () => {
    if (bioDraft.items.length >= 20) {
      onNotify('Maksimal 20 item per halaman Bio/Menu.', 'error');
      return;
    }
    const newItem: DynamicBioItem =
      bioDraft.template === 'menu'
        ? { id: `m_${Date.now()}`, label: '', price: 'Rp ', description: '' }
        : { id: `l_${Date.now()}`, label: '', url: 'https://', description: '' };
    setBioDraft((prev) => ({ ...prev, items: [...prev.items, newItem] }));
  };

  const removeBioItem = (idx: number) => {
    setBioDraft((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
  };

  const handleUploadDynamicPdf = async (file: File | null | undefined) => {
    if (!file) return;
    if (!canPdfUpload) {
      onRequirePremium('qr_pdf_upload');
      return;
    }
    setIsUploadingPdf(true);
    try {
      const uploaded = await uploadPdfFile(file);
      setContentTypeDraft('pdf');
      setPdfFileIdDraft(uploaded.id);
      setPdfFileNameDraft(uploaded.filename);
      setPdfFileSizeDraft(uploaded.sizeBytes);
      setTargetDraft(uploaded.url);
      if (!titleDraft.trim() || titleDraft === 'Tautan Dinamis Baru') {
        setTitleDraft(uploaded.filename.replace(/\.pdf$/i, ''));
      }
      onNotify(
        `PDF "${uploaded.filename}" siap dilampirkan. Klik "Simpan Tujuan" untuk menerapkan.`,
        'success'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal mengunggah berkas PDF.',
        'error'
      );
    } finally {
      setIsUploadingPdf(false);
      if (pdfInputRef.current) {
        pdfInputRef.current.value = '';
      }
    }
  };

  const handleSaveDestination = async () => {
    if (!cleanSlug || cleanSlug.length < 2) {
      onNotify('Masukkan slug singkat minimal 2 karakter terlebih dahulu.', 'error');
      return;
    }
    if (contentTypeDraft === 'pdf') {
      if (!canPdfUpload) {
        onRequirePremium('qr_pdf_upload');
        return;
      }
      if (!pdfFileIdDraft && !targetDraft.trim()) {
        onNotify('Unggah berkas PDF atau masukkan URL PDF terlebih dahulu.', 'error');
        return;
      }
    } else if (contentTypeDraft === 'bio') {
      if (!canBio) {
        onRequirePremium('dynamic_qr_bio');
        return;
      }
      if (!bioDraft.displayName.trim()) {
        onNotify('Masukkan Nama / Judul Halaman Bio terlebih dahulu.', 'error');
        return;
      }
    } else if (!targetDraft.trim()) {
      onNotify('Masukkan URL tujuan terlebih dahulu.', 'error');
      return;
    }

    const hasSecurityPayload =
      Boolean(pinDraft.trim()) || Boolean(expiresAtDraft.trim()) || Boolean(maxScansDraft.trim());
    if (hasSecurityPayload && !canSecurity) {
      onRequirePremium('dynamic_qr_security');
      return;
    }

    if (pinDraft.trim() && (pinDraft.trim().length < 4 || pinDraft.trim().length > 32)) {
      onNotify('PIN / kata sandi QR minimal 4 karakter (maksimal 32).', 'error');
      return;
    }

    const parsedMaxScans = maxScansDraft.trim() ? parseInt(maxScansDraft.trim(), 10) : null;
    if (maxScansDraft.trim() && (!Number.isFinite(parsedMaxScans) || (parsedMaxScans ?? 0) <= 0)) {
      onNotify('Batas maksimal scan harus berupa angka positif.', 'error');
      return;
    }

    const parsedExpiresIso = expiresAtDraft.trim()
      ? new Date(expiresAtDraft.trim()).toISOString()
      : null;

    setIsSaving(true);
    try {
      const saved = await onSaveLink({
        slug: cleanSlug,
        title:
          titleDraft.trim() ||
          (contentTypeDraft === 'bio' ? bioDraft.displayName : `Tautan ${cleanSlug}`),
        contentType: contentTypeDraft,
        targetUrl:
          contentTypeDraft === 'bio'
            ? `bio://${cleanSlug}`
            : contentTypeDraft === 'pdf' && pdfFileIdDraft
              ? `/api/pdf-files/${pdfFileIdDraft}`
              : targetDraft.trim(),
        pdfFileId: contentTypeDraft === 'pdf' ? pdfFileIdDraft : null,
        pdfFileName: contentTypeDraft === 'pdf' ? pdfFileNameDraft : null,
        pdfFileSize: contentTypeDraft === 'pdf' ? pdfFileSizeDraft : null,
        bioPage: contentTypeDraft === 'bio' ? bioDraft : null,
        password: pinDraft.trim() ? pinDraft.trim() : undefined,
        clearPassword: clearPasswordDraft,
        expiresAt: parsedExpiresIso,
        maxScans: parsedMaxScans,
        note: noteDraft,
        active: activeRecord?.active ?? true,
      });
      setPinDraft('');
      setClearPasswordDraft(false);
      onChangeSlug(saved.slug);
      onNotify(
        saved.contentType === 'bio'
          ? 'Halaman Mini Bio / Menu Dinamis berhasil disimpan!'
          : saved.contentType === 'pdf'
            ? 'QR Dinamis PDF disimpan tanpa mengubah pola QR.'
            : 'Tujuan QR Dinamis disimpan tanpa mengubah pola QR.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan QR Dinamis.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateNew = () => {
    const freshSlug = generateRandomSlug();
    onChangeSlug(freshSlug);
    setTitleDraft(`QR Dinamis ${freshSlug}`);
    setContentTypeDraft('url');
    setTargetDraft('https://gariskode.my.id');
    setPdfFileIdDraft(null);
    setPdfFileNameDraft(null);
    setPdfFileSizeDraft(null);
    setBioDraft(DEFAULT_BIO_TEMPLATES.bio);
    setPinDraft('');
    setClearPasswordDraft(false);
    setExpiresAtDraft('');
    setMaxScansDraft('');
    setNoteDraft('');
    onNotify(`Slug baru /${freshSlug} siap diisi URL, PDF, atau Halaman Bio.`, 'success');
  };

  const handleToggleStatus = async () => {
    if (!activeRecord) return;
    setIsToggling(true);
    try {
      const updated = await onToggleActive(activeRecord.slug);
      onNotify(
        updated.active ? 'QR Dinamis diaktifkan kembali.' : 'QR Dinamis dijeda sementara.',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    } finally {
      setIsToggling(false);
    }
  };

  const handleDelete = async () => {
    if (!activeRecord) return;
    setIsDeleting(true);
    try {
      const fallback = links.find((l) => l.id !== activeRecord.id);
      await onRemoveLink(activeRecord.id);
      if (fallback) {
        onChangeSlug(fallback.slug);
      } else {
        onChangeSlug(generateRandomSlug());
      }
      onNotify('QR Dinamis dihapus.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus QR Dinamis.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const viewRate =
    activeRecord && activeRecord.scanCount > 0
      ? Math.min(999, Math.round((activeRecord.viewCount / activeRecord.scanCount) * 100))
      : 0;

  const pdfPreviewHref =
    pdfFileIdDraft
      ? `/api/pdf-files/${pdfFileIdDraft}`
      : contentTypeDraft === 'pdf' && isSafeHttpOrPdfUrl(targetDraft)
        ? targetDraft.trim()
        : null;

  const activeSecurityCount =
    ((activeRecord?.hasPassword && !clearPasswordDraft) || Boolean(pinDraft.trim()) ? 1 : 0) +
    (expiresAtDraft.trim() ? 1 : 0) +
    (maxScansDraft.trim() ? 1 : 0);

  return (
    <div className="space-y-3 animate-fade-in">
      {/* Saved Dynamic Links Selector */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">
          QR Dinamis Milik Anda ({links.length})
        </span>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void onRefreshLinks()}
            disabled={loadingLinks}
            title="Segarkan statistik Scan & View"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingLinks ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Buat Baru</span>
          </button>
        </div>
      </div>

      {links.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {links.map((item) => {
            const isSelected = item.slug.toLowerCase() === cleanSlug;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSlug(item.slug)}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                }`}
              >
                {item.hasPassword && (
                  <Lock className="w-3 h-3 text-amber-500 shrink-0" aria-hidden="true" />
                )}
                {item.contentType === 'pdf' && (
                  <FileText className="w-3.5 h-3.5 text-red-500 shrink-0" aria-hidden="true" />
                )}
                {item.contentType === 'bio' && (
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono">/{item.slug}</span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  · {item.scanCount} scan
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Creator-Only Private Scan & View Statistics Card + Deep Analytics Trigger */}
      {activeRecord && (
        <div className="ui-well rounded-2xl p-3.5 space-y-2.5 border border-[var(--accent)]/25">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <BarChart3
                className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                Statistik Pelacakan
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!canAnalytics) {
                  onRequirePremium('dynamic_qr_analytics');
                  return;
                }
                setAnalyticsModalOpen(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-readable)] bg-[var(--accent-soft)] hover:opacity-85 px-2.5 py-1 rounded-lg shrink-0 cursor-pointer"
            >
              {canAnalytics ? (
                <BarChart3 className="w-3 h-3" aria-hidden="true" />
              ) : (
                <Lock className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{canAnalytics ? 'Grafik & CSV' : 'Grafik & CSV · Pro'}</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[var(--panel-bg)] border border-[var(--divider)] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)]">
                <ScanLine className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                <span>Total Scan</span>
              </div>
              <p className="mt-0.5 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                {activeRecord.scanCount.toLocaleString('id-ID')}
                {activeRecord.maxScans ? (
                  <span className="text-[10px] font-normal text-[var(--text-muted)]">
                    /{activeRecord.maxScans}
                  </span>
                ) : null}
              </p>
            </div>

            <div className="rounded-xl bg-[var(--panel-bg)] border border-[var(--divider)] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)]">
                <Eye className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                <span>Total View</span>
              </div>
              <p className="mt-0.5 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                {activeRecord.viewCount.toLocaleString('id-ID')}
              </p>
            </div>

            <div className="rounded-xl bg-[var(--panel-bg)] border border-[var(--divider)] px-2.5 py-2">
              <div className="text-[10px] font-medium text-[var(--text-muted)] truncate">
                Rasio Buka
              </div>
              <p className="mt-0.5 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                {viewRate}%
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)] px-0.5">
            <span>Scan terakhir: {formatDateTimeId(activeRecord.lastScannedAt)}</span>
            <span>View terakhir: {formatDateTimeId(activeRecord.lastViewedAt)}</span>
          </div>
        </div>
      )}

      {/* Short Slug Field */}
      <div>
        <div className="ui-input flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded-xl">
          <label
            htmlFor="dynamic-slug-input"
            className="text-xs text-[var(--text-muted)] whitespace-nowrap shrink-0"
          >
            Slug:
          </label>
          <input
            id="dynamic-slug-input"
            type="text"
            value={slug}
            onChange={(e) => onChangeSlug(e.target.value)}
            placeholder="menu-kopi"
            spellCheck={false}
            className="flex-1 min-w-0 bg-transparent font-mono text-base sm:text-sm font-medium text-[var(--text-primary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onChangeSlug(generateRandomSlug())}
            title="Acak slug pendek"
            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer rounded-lg"
          >
            <Shuffle className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 px-0.5 text-[11px] text-[var(--text-muted)]">
          <span className="font-mono truncate" title={encodedPreview}>
            Tautan QR: {encodedPreview || '—'}
          </span>
          <button
            type="button"
            onClick={() => setShowDomainInput((v) => !v)}
            className="text-[var(--accent)] font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showDomainInput ? 'Sembunyikan' : 'Domain'}
          </button>
        </div>
      </div>

      {showDomainInput && (
        <div className="animate-fade-in">
          <label
            htmlFor="dynamic-base-url"
            className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
          >
            Prefix Domain Pengalihan
          </label>
          <input
            id="dynamic-base-url"
            type="url"
            value={baseUrl}
            onChange={(e) => onChangeBaseUrl(e.target.value)}
            placeholder="https://domain-anda.id/?d="
            spellCheck={false}
            className="w-full min-h-[42px] px-3 py-1.5 font-mono text-base sm:text-xs rounded-xl ui-input"
          />
        </div>
      )}

      {/* 3-Way Destination Type Switcher: URL vs PDF vs Mini Bio / Menu */}
      <div>
        <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
          Tipe Konten Tujuan
        </span>
        <div
          role="group"
          aria-label="Tipe konten QR Dinamis"
          className="ui-well grid grid-cols-3 gap-1 p-1 rounded-xl"
        >
          <button
            type="button"
            onClick={() => {
              setContentTypeDraft('url');
              if (targetDraft.startsWith('/api/pdf-files/') || targetDraft.startsWith('bio://')) {
                setTargetDraft('https://gariskode.my.id');
              }
            }}
            className={`min-h-[38px] py-1.5 px-2 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
              contentTypeDraft === 'url'
                ? 'ui-seg-active'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>URL</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!canPdfUpload) {
                onRequirePremium('qr_pdf_upload');
                return;
              }
              setContentTypeDraft('pdf');
            }}
            className={`min-h-[38px] py-1.5 px-2 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
              contentTypeDraft === 'pdf' && canPdfUpload
                ? 'ui-seg-active'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {canPdfUpload ? (
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            )}
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!canBio) {
                onRequirePremium('dynamic_qr_bio');
                return;
              }
              setContentTypeDraft('bio');
            }}
            className={`min-h-[38px] py-1.5 px-2 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
              contentTypeDraft === 'bio' && canBio
                ? 'ui-seg-active'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {canBio ? (
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            )}
            <span>Bio / Menu</span>
          </button>
        </div>
      </div>

      {/* Editable Target Destination */}
      <div className="space-y-2.5 pt-0.5">
        <div>
          <label
            htmlFor="dynamic-title"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            Nama Kampanye / Dokumen
          </label>
          <input
            id="dynamic-title"
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            placeholder={
              contentTypeDraft === 'pdf'
                ? 'Katalog Produk 2026'
                : contentTypeDraft === 'bio'
                  ? 'Menu Digital Kedai Kopi'
                  : 'Tautan Promo Resmi'
            }
            className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
          />
        </div>

        {contentTypeDraft === 'url' ? (
          <div>
            <label
              htmlFor="dynamic-target-url"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              URL Tujuan Aktif (Bisa Diubah Kapan Saja)
            </label>
            <input
              id="dynamic-target-url"
              type="url"
              value={targetDraft}
              onChange={(e) => setTargetDraft(e.target.value)}
              placeholder="https://toko-anda.id/menu-baru"
              spellCheck={false}
              className="w-full min-h-[44px] px-3 py-2 font-mono text-base sm:text-sm rounded-xl ui-input"
            />
          </div>
        ) : contentTypeDraft === 'pdf' ? (
          <div className="space-y-2.5">
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => void handleUploadDynamicPdf(e.target.files?.[0])}
            />

            <div
              role="button"
              tabIndex={0}
              onClick={() => !isUploadingPdf && pdfInputRef.current?.click()}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !isUploadingPdf) {
                  e.preventDefault();
                  pdfInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsPdfDragOver(true);
              }}
              onDragLeave={() => setIsPdfDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsPdfDragOver(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void handleUploadDynamicPdf(dropped);
              }}
              className={`rounded-xl border-2 border-dashed px-4 py-3.5 text-center transition-all cursor-pointer ${
                isPdfDragOver
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--divider)] bg-[var(--input-bg)] hover:border-[var(--accent)]'
              }`}
            >
              {isUploadingPdf ? (
                <div className="flex flex-col items-center gap-1.5 py-1">
                  <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Mengunggah berkas PDF...
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1">
                  <UploadCloud className="w-5 h-5 text-[var(--accent-readable)]" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {pdfFileIdDraft ? 'Ganti File PDF (Pola QR Tetap)' : 'Unggah File PDF'}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Seret berkas .pdf atau klik untuk memilih (maks. 5 MB)
                  </p>
                </div>
              )}
            </div>

            {pdfFileNameDraft && (
              <div className="ui-well rounded-xl p-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-red-500/12 text-red-500 inline-flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {pdfFileNameDraft}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] font-mono">
                      PDF · {formatPdfFileSize(pdfFileSizeDraft)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {pdfPreviewHref && (
                    <a
                      href={pdfPreviewHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Lihat PDF"
                      className="min-w-[32px] min-h-[32px] rounded-lg inline-flex items-center justify-center text-[var(--accent-readable)] hover:bg-[var(--accent-soft)] transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPdfFileIdDraft(null);
                      setPdfFileNameDraft(null);
                      setPdfFileSizeDraft(null);
                      setTargetDraft('');
                    }}
                    title="Lepas PDF"
                    className="min-w-[32px] min-h-[32px] rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {!pdfFileIdDraft && (
              <div>
                <label
                  htmlFor="dynamic-pdf-url"
                  className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
                >
                  Atau Tempel URL PDF Eksternal
                </label>
                <input
                  id="dynamic-pdf-url"
                  type="url"
                  value={targetDraft}
                  onChange={(e) => setTargetDraft(e.target.value)}
                  placeholder="https://domain-anda.id/brosur.pdf"
                  spellCheck={false}
                  className="w-full min-h-[42px] px-3 py-2 font-mono text-base sm:text-xs rounded-xl ui-input"
                />
              </div>
            )}
          </div>
        ) : (
          /* Hosted Mini Bio / Digital Menu / Online vCard Builder */
          <div className="ui-well rounded-2xl p-3.5 space-y-3 border border-[var(--accent)]/20">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                Editor Halaman Mini (Tanpa Website Sendiri)
              </span>
              <button
                type="button"
                onClick={() => {
                  const sample = DEFAULT_BIO_TEMPLATES[bioDraft.template];
                  setBioDraft({ ...sample, items: sample.items.map((x) => ({ ...x })) });
                  setTitleDraft(sample.displayName);
                  onNotify('Contoh template dimuat. Silakan ubah sesuai kebutuhan.', 'success');
                }}
                className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Isi Contoh
              </button>
            </div>

            {/* Template Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'bio', label: 'Bio & Link' },
                  { id: 'menu', label: 'Menu Kafe' },
                  { id: 'vcard', label: 'Kartu Nama' },
                  { id: 'store', label: 'Toko / Maps' },
                ] as { id: DynamicBioTemplate; label: string }[]
              ).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => updateBioField('template', tpl.id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition-all ${
                    bioDraft.template === tpl.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--divider)] bg-[var(--panel-bg)] text-[var(--text-muted)]'
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Nama / Judul Halaman *
                </label>
                <input
                  type="text"
                  value={bioDraft.displayName}
                  onChange={(e) => updateBioField('displayName', e.target.value)}
                  placeholder="Kedai Kopi Nusantara"
                  className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-xl ui-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Subjudul / Jabatan / Jam Buka
                </label>
                <input
                  type="text"
                  value={bioDraft.subtitle}
                  onChange={(e) => updateBioField('subtitle', e.target.value)}
                  placeholder="Buka 08.00 - 22.00"
                  className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-xl ui-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Deskripsi Singkat
                </label>
                <input
                  type="text"
                  value={bioDraft.bio}
                  onChange={(e) => updateBioField('bio', e.target.value)}
                  placeholder="Deskripsi singkat profil, menu, atau layanan Anda"
                  className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-xl ui-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Warna Tema
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="Warna tema halaman bio"
                    value={bioDraft.accentColor}
                    onChange={(e) => updateBioField('accentColor', e.target.value.toUpperCase())}
                    className="w-9 h-9 rounded-lg border ui-divider cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {bioDraft.accentColor}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  WhatsApp (angka, cth: 62812...)
                </label>
                <input
                  type="text"
                  value={bioDraft.whatsapp}
                  onChange={(e) => updateBioField('whatsapp', e.target.value)}
                  placeholder="6281234567890"
                  className="w-full min-h-[38px] px-2.5 py-1.5 font-mono text-xs rounded-xl ui-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Telepon / Email
                </label>
                <input
                  type="text"
                  value={bioDraft.email}
                  onChange={(e) => updateBioField('email', e.target.value)}
                  placeholder="halo@domain.id"
                  className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-xl ui-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Nomor Telepon (untuk vCard)
                </label>
                <input
                  type="text"
                  value={bioDraft.phone}
                  onChange={(e) => updateBioField('phone', e.target.value)}
                  placeholder="+6281234567890"
                  className="w-full min-h-[38px] px-2.5 py-1.5 font-mono text-xs rounded-xl ui-input"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  Alamat / Lokasi
                </label>
                <input
                  type="text"
                  value={bioDraft.address}
                  onChange={(e) => updateBioField('address', e.target.value)}
                  placeholder="Jl. Melati No. 18, Jakarta"
                  className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-xl ui-input"
                />
              </div>
            </div>

            {/* Items Editor (Menu Items or Links) */}
            <div className="space-y-2 pt-1 border-t ui-divider">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {bioDraft.template === 'menu'
                    ? `Daftar Menu (${bioDraft.items.length})`
                    : `Daftar Tautan (${bioDraft.items.length})`}
                </span>
                <button
                  type="button"
                  onClick={addBioItem}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>{bioDraft.template === 'menu' ? 'Tambah Menu' : 'Tambah Tautan'}</span>
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {bioDraft.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[var(--panel-bg)] border border-[var(--divider)] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) => updateBioItem(idx, { label: e.target.value })}
                        placeholder={bioDraft.template === 'menu' ? 'Nama menu...' : 'Judul tombol...'}
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg ui-input"
                      />
                      {bioDraft.template === 'menu' ? (
                        <input
                          type="text"
                          value={item.price || ''}
                          onChange={(e) => updateBioItem(idx, { price: e.target.value })}
                          placeholder="Rp 25.000"
                          className="w-24 px-2 py-1.5 font-mono text-xs rounded-lg ui-input"
                        />
                      ) : null}
                      <button
                        type="button"
                        onClick={() => removeBioItem(idx)}
                        aria-label="Hapus item"
                        className="p-1.5 text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {bioDraft.template === 'menu' ? (
                      <input
                        type="text"
                        value={item.description || ''}
                        onChange={(e) => updateBioItem(idx, { description: e.target.value })}
                        placeholder="Keterangan singkat menu (opsional)"
                        className="w-full px-2.5 py-1.5 text-[11px] rounded-lg ui-input"
                      />
                    ) : (
                      <input
                        type="url"
                        value={item.url || ''}
                        onChange={(e) => updateBioItem(idx, { url: e.target.value })}
                        placeholder="https://instagram.com/tokoanda"
                        spellCheck={false}
                        className="w-full px-2.5 py-1.5 font-mono text-[11px] rounded-lg ui-input"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Security & Scheduling Controls (PIN Lock, Expiration, Max Scans) */}
        <div className="rounded-xl border border-[var(--divider)] bg-[var(--input-bg)] overflow-hidden">
          <button
            type="button"
            onClick={() => {
              if (!canSecurity) {
                onRequirePremium('dynamic_qr_security');
                return;
              }
              setShowSecurityBox((v) => !v);
            }}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer hover:bg-[var(--accent-soft)]/40 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              {canSecurity ? (
                <Shield className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                Keamanan &amp; Jadwal (PIN · Kadaluarsa · Batas Scan){!canSecurity ? ' · Pro' : ''}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {activeSecurityCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-readable)] text-[10px] font-bold">
                  {activeSecurityCount} aktif
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
                  showSecurityBox && canSecurity ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </div>
          </button>

          {showSecurityBox && canSecurity && (
            <div className="px-3.5 pb-3.5 pt-2 border-t ui-divider space-y-3 animate-fade-in">
              {/* PIN / Password Lock */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="dynamic-pin-input"
                    className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                    <span>Kunci PIN / Kata Sandi (Opsional)</span>
                  </label>
                  {activeRecord?.hasPassword && !clearPasswordDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        setClearPasswordDraft(true);
                        setPinDraft('');
                      }}
                      className="text-[11px] font-semibold text-red-500 hover:underline cursor-pointer"
                    >
                      Hapus PIN
                    </button>
                  )}
                </div>
                <input
                  id="dynamic-pin-input"
                  type="password"
                  value={pinDraft}
                  onChange={(e) => {
                    setPinDraft(e.target.value);
                    if (e.target.value) setClearPasswordDraft(false);
                  }}
                  placeholder={
                    activeRecord?.hasPassword && !clearPasswordDraft
                      ? 'PIN sudah aktif (isi untuk mengganti)'
                      : 'Minimal 4 karakter, misal: 2026'
                  }
                  autoComplete="new-password"
                  className="w-full min-h-[38px] px-3 py-1.5 font-mono text-xs rounded-xl ui-input"
                />
                {clearPasswordDraft && (
                  <p className="text-[11px] text-amber-500">
                    PIN akan dihapus saat Anda menekan &quot;Simpan Tujuan&quot;.
                  </p>
                )}
              </div>

              {/* Expiration Date & Max Scans */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="dynamic-expires-at"
                    className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1 mb-1"
                  >
                    <Clock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                    <span>Kadaluarsa Otomatis</span>
                  </label>
                  <input
                    id="dynamic-expires-at"
                    type="datetime-local"
                    value={expiresAtDraft}
                    onChange={(e) => setExpiresAtDraft(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 text-xs rounded-xl ui-input"
                  />
                </div>
                <div>
                  <label
                    htmlFor="dynamic-max-scans"
                    className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1 mb-1"
                  >
                    <ScanLine className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                    <span>Batas Maksimal Scan</span>
                  </label>
                  <input
                    id="dynamic-max-scans"
                    type="number"
                    min={1}
                    max={1000000}
                    value={maxScansDraft}
                    onChange={(e) => setMaxScansDraft(e.target.value)}
                    placeholder="Kosongkan = Tanpa batas"
                    className="w-full min-h-[38px] px-2.5 py-1.5 font-mono text-xs rounded-xl ui-input"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="dynamic-note"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            Catatan Singkat (Opsional)
          </label>
          <input
            id="dynamic-note"
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Katalog terbaru berlaku bulan ini"
            className="w-full min-h-[42px] px-3 py-2 text-base sm:text-xs rounded-xl ui-input"
          />
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => void handleSaveDestination()}
          disabled={isSaving || isUploadingPdf}
          className="flex-1 btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{isSaving ? 'Menyimpan...' : 'Simpan Tujuan'}</span>
        </button>

        <button
          type="button"
          onClick={() => onTestDynamicScan(cleanSlug)}
          disabled={!cleanSlug || !activeRecord}
          title={
            activeRecord
              ? 'Uji pemindaian & pembukaan tujuan'
              : 'Simpan QR Dinamis terlebih dahulu sebelum menguji'
          }
          className="btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
        >
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Uji Arah</span>
        </button>

        {activeRecord && (
          <>
            <button
              type="button"
              onClick={() => void handleToggleStatus()}
              disabled={isToggling}
              title={activeRecord.active ? 'Jeda tautan' : 'Aktifkan tautan'}
              className="btn btn-sm h-10 min-h-0 px-2.5 text-xs rounded-xl ui-btn ui-btn-secondary"
            >
              {activeRecord.active ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={isDeleting}
              title="Hapus tautan dinamis"
              className="btn btn-sm h-10 min-h-0 px-2.5 text-xs rounded-xl ui-btn ui-btn-ghost text-red-500"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed px-0.5">
        Pola QR tetap sama saat URL, file PDF, atau Halaman Bio diperbarui. PIN, jadwal kadaluarsa,
        dan analitik dijaga di server.
      </p>

      {/* Deep Analytics Modal */}
      {activeRecord && (
        <DynamicAnalyticsModal
          open={analyticsModalOpen}
          linkId={activeRecord.id}
          slug={activeRecord.slug}
          title={activeRecord.title}
          onClose={() => setAnalyticsModalOpen(false)}
          onFetchAnalytics={onFetchAnalytics}
          hasFeature={hasFeature}
          onRequirePremium={onRequirePremium}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
