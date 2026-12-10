import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Loader2,
  Lock,
  LogIn,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ScanLine,
  Shuffle,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  generateRandomSlug,
  sanitizeSlug,
  type UpsertDynamicLinkPayload,
} from '../hooks/useDynamicLinks';
import type { DynamicQrContentType, DynamicQrLink } from '../types/barcode';
import {
  formatPdfFileSize,
  isSafeHttpOrPdfUrl,
  uploadPdfFile,
} from '../utils/pdfUploadClient';

interface DynamicQrPanelProps {
  slug: string;
  baseUrl: string;
  links: DynamicQrLink[];
  loadingLinks: boolean;
  isSignedIn: boolean;
  onOpenAccountModal: () => void;
  onRefreshLinks: () => Promise<void>;
  onChangeSlug: (nextSlug: string) => void;
  onChangeBaseUrl: (nextBaseUrl: string) => void;
  onSaveLink: (payload: UpsertDynamicLinkPayload) => Promise<DynamicQrLink>;
  onToggleActive: (slug: string) => Promise<DynamicQrLink>;
  onRemoveLink: (id: string) => Promise<void>;
  onTestDynamicScan: (slug: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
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

export function DynamicQrPanel({
  slug,
  baseUrl,
  links,
  loadingLinks,
  isSignedIn,
  onOpenAccountModal,
  onRefreshLinks,
  onChangeSlug,
  onChangeBaseUrl,
  onSaveLink,
  onToggleActive,
  onRemoveLink,
  onTestDynamicScan,
  onNotify,
}: DynamicQrPanelProps) {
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
  const [noteDraft, setNoteDraft] = useState(activeRecord?.note ?? '');
  const [showDomainInput, setShowDomainInput] = useState(false);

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
      setNoteDraft(activeRecord.note);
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
    activeRecord?.note,
  ]);

  const encodedPreview = cleanSlug ? `${baseUrl}${cleanSlug}` : '';

  if (!isSignedIn) {
    return (
      <div className="ui-well rounded-2xl p-4 sm:p-5 space-y-3 animate-fade-in">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Masuk Akun untuk QR Dinamis &amp; Statistik Privat
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              QR Dinamis mendukung tautan URL maupun berkas PDF yang bisa diubah kapan saja tanpa
              cetak ulang QR. Statistik jumlah <strong>Scan</strong> dan <strong>View</strong>{' '}
              dilacak otomatis dan <strong>hanya terlihat oleh akun Anda sebagai pembuatnya</strong>.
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

  const handleUploadDynamicPdf = async (file: File | null | undefined) => {
    if (!file) return;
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
      if (!pdfFileIdDraft && !targetDraft.trim()) {
        onNotify('Unggah berkas PDF atau masukkan URL PDF terlebih dahulu.', 'error');
        return;
      }
    } else if (!targetDraft.trim()) {
      onNotify('Masukkan URL tujuan terlebih dahulu.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const saved = await onSaveLink({
        slug: cleanSlug,
        title: titleDraft,
        contentType: contentTypeDraft,
        targetUrl:
          contentTypeDraft === 'pdf' && pdfFileIdDraft
            ? `/api/pdf-files/${pdfFileIdDraft}`
            : targetDraft.trim(),
        pdfFileId: contentTypeDraft === 'pdf' ? pdfFileIdDraft : null,
        pdfFileName: contentTypeDraft === 'pdf' ? pdfFileNameDraft : null,
        pdfFileSize: contentTypeDraft === 'pdf' ? pdfFileSizeDraft : null,
        note: noteDraft,
        active: activeRecord?.active ?? true,
      });
      onChangeSlug(saved.slug);
      onNotify(
        saved.contentType === 'pdf'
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
    setNoteDraft('');
    onNotify(`Slug baru /${freshSlug} siap diisi URL atau file PDF lalu disimpan.`, 'success');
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
                {item.contentType === 'pdf' && (
                  <FileText className="w-3.5 h-3.5 text-red-500 shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono">/{item.slug}</span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  · {item.scanCount} scan · {item.viewCount} view
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Creator-Only Private Scan & View Statistics Card */}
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
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-readable)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-md shrink-0">
              <Lock className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Hanya Pembuat</span>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[var(--panel-bg)] border border-[var(--divider)] px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)]">
                <ScanLine className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                <span>Total Scan</span>
              </div>
              <p className="mt-0.5 font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                {activeRecord.scanCount.toLocaleString('id-ID')}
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

      {/* Destination Type Switcher: URL vs PDF */}
      <div>
        <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
          Tipe Konten Tujuan
        </span>
        <div
          role="group"
          aria-label="Tipe konten QR Dinamis"
          className="ui-well grid grid-cols-2 gap-1 p-1 rounded-xl"
        >
          <button
            type="button"
            onClick={() => {
              setContentTypeDraft('url');
              if (targetDraft.startsWith('/api/pdf-files/')) {
                setTargetDraft('https://gariskode.my.id');
              }
            }}
            className={`min-h-[38px] py-1.5 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
              contentTypeDraft === 'url'
                ? 'ui-seg-active'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Tautan URL</span>
          </button>
          <button
            type="button"
            onClick={() => setContentTypeDraft('pdf')}
            className={`min-h-[38px] py-1.5 px-2.5 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
              contentTypeDraft === 'pdf'
                ? 'ui-seg-active'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>File PDF</span>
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
            placeholder={contentTypeDraft === 'pdf' ? 'Katalog Produk 2026' : 'Menu Digital Kedai Kopi'}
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
        ) : (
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
        )}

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
        Pola QR tetap sama saat URL atau berkas PDF diganti. Statistik Scan &amp; View tersimpan
        aman di server dan hanya dapat dilihat oleh akun Anda.
      </p>
    </div>
  );
}
