import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Clock,
  Contact,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  PauseCircle,
  Phone,
  QrCode,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { DynamicBioPageData, PublicDynamicQrResolution } from '../types/barcode';
import { triggerDownload } from '../utils/barcodeEngine';
import { formatPdfFileSize, isSafeHttpOrPdfUrl } from '../utils/pdfUploadClient';

interface DynamicRedirectModalProps {
  slug: string;
  link: PublicDynamicQrResolution | null;
  loading: boolean;
  onClose: () => void;
  onEditInStudio: (slug: string) => void;
  onRecordView: (slug: string) => Promise<void>;
  onUnlockLink: (slug: string, password: string) => Promise<PublicDynamicQrResolution>;
  onUnlockedState: (unlocked: PublicDynamicQrResolution) => void;
}

function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return 'Belum ada';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Belum ada';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

function buildBioVcardString(bio: DynamicBioPageData): string {
  const esc = (v: string) => v.replace(/[\r\n]/g, ' ').replace(/([,;\\])/g, '\\$1');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${esc(bio.displayName)}`];
  if (bio.subtitle) lines.push(`TITLE:${esc(bio.subtitle)}`);
  if (bio.phone) lines.push(`TEL;TYPE=CELL:${bio.phone.replace(/[^0-9+]/g, '')}`);
  else if (bio.whatsapp) lines.push(`TEL;TYPE=CELL:+${bio.whatsapp.replace(/[^0-9]/g, '')}`);
  if (bio.email) lines.push(`EMAIL:${esc(bio.email)}`);
  if (bio.address) lines.push(`ADR:;;${esc(bio.address)};;;;`);
  if (bio.website) lines.push(`URL:${bio.website}`);
  if (bio.bio) lines.push(`NOTE:${esc(bio.bio)}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'GK'
  );
}

export function DynamicRedirectModal({
  slug,
  link,
  loading,
  onClose,
  onEditInStudio,
  onRecordView,
  onUnlockLink,
  onUnlockedState,
}: DynamicRedirectModalProps) {
  const [showInlinePdf, setShowInlinePdf] = useState(false);
  const [pinDraft, setPinDraft] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const viewRecordedRef = useRef(false);

  useEffect(() => {
    setShowInlinePdf(false);
    setPinDraft('');
    setUnlockError(null);
    viewRecordedRef.current = false;
  }, [slug]);

  const isUnavailable = Boolean(link?.unavailableReason || (link && !link.active));
  const isLocked = Boolean(link && !isUnavailable && link.locked);
  const isBio = link?.contentType === 'bio' && Boolean(link.bioPage);
  const isPdf = link?.contentType === 'pdf';
  const safeHref = link && isSafeHttpOrPdfUrl(link.targetUrl) ? link.targetUrl : null;
  const isHostedPdf = Boolean(safeHref && safeHref.startsWith('/api/pdf-files/'));
  const downloadHref = safeHref
    ? isHostedPdf
      ? `${safeHref}?download=1`
      : safeHref
    : null;

  const triggerViewOnce = () => {
    if (!link || isUnavailable || isLocked || viewRecordedRef.current) return;
    viewRecordedRef.current = true;
    void onRecordView(link.slug);
  };

  // Auto-record view once a Bio page is cleanly visible & unlocked
  useEffect(() => {
    if (link && isBio && !isUnavailable && !isLocked && !viewRecordedRef.current) {
      viewRecordedRef.current = true;
      void onRecordView(link.slug);
    }
  }, [link, isBio, isUnavailable, isLocked, onRecordView]);

  const handleSubmitUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!link || !pinDraft.trim()) {
      setUnlockError('Masukkan PIN / kata sandi terlebih dahulu.');
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      const unlocked = await onUnlockLink(link.slug, pinDraft.trim());
      onUnlockedState(unlocked);
      setPinDraft('');
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'PIN / kata sandi salah.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleDownloadBioVcard = (bio: DynamicBioPageData) => {
    triggerViewOnce();
    const vcf = buildBioVcardString(bio);
    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    const safeFile =
      bio.displayName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32) || slug;
    triggerDownload(blob, `${safeFile}.vcf`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dynamic-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-fade-in"
    >
      <div
        className={`ui-panel w-full rounded-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto ${
          showInlinePdf ? 'max-w-2xl' : isBio && !isLocked && !isUnavailable ? 'max-w-lg' : 'max-w-md'
        }`}
      >
        {/* Top Modal Bar */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl ui-btn-primary inline-flex items-center justify-center shrink-0">
              {isLocked ? (
                <Lock className="w-4 h-4 text-white" aria-hidden="true" />
              ) : isPdf ? (
                <FileText className="w-4 h-4 text-white" aria-hidden="true" />
              ) : isBio ? (
                <Sparkles className="w-4 h-4 text-white" aria-hidden="true" />
              ) : (
                <QrCode className="w-4 h-4 text-white" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <h2
                id="dynamic-modal-title"
                className="font-display text-base font-bold text-[var(--text-primary)] truncate"
              >
                {isLocked
                  ? 'QR Terkunci PIN'
                  : isPdf
                    ? 'Dokumen PDF · QR Dinamis'
                    : isBio
                      ? link?.bioPage?.displayName || link?.title || 'Halaman Mini Bio'
                      : 'QR Dinamis Terdeteksi'}
              </h2>
              <p className="font-mono text-xs text-[var(--text-muted)]">/?d={slug}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="min-w-[36px] min-h-[36px] rounded-xl inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer shrink-0"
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
        ) : isUnavailable ? (
          <div className="space-y-3 pt-1">
            <div className="ui-well rounded-xl p-4 flex items-start gap-3">
              {link.unavailableReason === 'expired' ? (
                <Clock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
              ) : link.unavailableReason === 'limit_reached' ? (
                <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <PauseCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="text-xs sm:text-sm text-[var(--text-secondary)] space-y-1">
                <p className="font-semibold text-[var(--text-primary)]">{link.title}</p>
                {link.unavailableReason === 'expired' ? (
                  <p>
                    QR Dinamis ini sudah melewati masa berlaku (berakhir{' '}
                    {formatDateTimeId(link.expiresAt)}).
                  </p>
                ) : link.unavailableReason === 'limit_reached' ? (
                  <p>
                    Batas maksimal pemindaian ({link.maxScans?.toLocaleString('id-ID')} scan) untuk
                    QR Dinamis ini telah tercapai.
                  </p>
                ) : (
                  <p>Tautan QR Dinamis ini sedang dijeda sementara oleh pembuatnya.</p>
                )}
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
        ) : isLocked ? (
          <form onSubmit={(e) => void handleSubmitUnlock(e)} className="space-y-4 pt-1">
            <div className="ui-well rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <KeyRound className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
                <span>{link.title}</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Konten QR Dinamis ini dilindungi PIN atau kata sandi oleh pembuatnya. Masukkan PIN
                untuk membuka tujuan.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dynamic-unlock-pin"
                className="block text-xs font-semibold text-[var(--text-secondary)]"
              >
                PIN / Kata Sandi Akses
              </label>
              <div className="ui-input flex items-center gap-2 rounded-xl px-3 min-h-[46px]">
                <input
                  id="dynamic-unlock-pin"
                  type={showPin ? 'text' : 'password'}
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value)}
                  placeholder="Masukkan PIN..."
                  autoFocus
                  autoComplete="off"
                  className="flex-1 min-w-0 bg-transparent text-base sm:text-sm font-mono text-[var(--text-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {unlockError && <p className="text-xs font-medium text-red-500">{unlockError}</p>}
            </div>

            <button
              type="submit"
              disabled={unlocking || !pinDraft.trim()}
              className="w-full btn h-11 min-h-0 rounded-xl ui-btn ui-btn-primary text-sm"
            >
              {unlocking ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Lock className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{unlocking ? 'Memverifikasi...' : 'Buka Kunci Konten'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Hosted Mini Bio / Digital Menu / Online vCard View */}
            {isBio && link.bioPage ? (
              <div className="space-y-4">
                {/* Brand Banner Header */}
                <div
                  className="rounded-2xl p-5 text-white relative overflow-hidden"
                  style={{
                    background: `linear-gradient(135deg, ${link.bioPage.accentColor}, #1E1B4B)`,
                  }}
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/30 flex items-center justify-center font-display text-lg font-bold shrink-0">
                      {link.bioPage.template === 'menu' ? (
                        <UtensilsCrossed className="w-6 h-6 text-white" aria-hidden="true" />
                      ) : (
                        getInitials(link.bioPage.displayName)
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-bold leading-tight truncate">
                        {link.bioPage.displayName}
                      </h3>
                      {link.bioPage.subtitle && (
                        <p className="text-xs text-white/85 mt-0.5 truncate">
                          {link.bioPage.subtitle}
                        </p>
                      )}
                    </div>
                  </div>
                  {link.bioPage.bio && (
                    <p className="mt-3 text-xs text-white/90 leading-relaxed">
                      {link.bioPage.bio}
                    </p>
                  )}
                </div>

                {/* Quick Contact & vCard Download Bar */}
                {(link.bioPage.whatsapp ||
                  link.bioPage.phone ||
                  link.bioPage.email ||
                  link.bioPage.website ||
                  link.bioPage.template === 'vcard') && (
                  <div className="flex flex-wrap gap-2">
                    {link.bioPage.whatsapp && (
                      <a
                        href={`https://wa.me/${link.bioPage.whatsapp.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={triggerViewOnce}
                        className="flex-1 min-w-[120px] btn btn-sm h-10 min-h-0 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white border-0 text-xs no-underline"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {link.bioPage.phone && (
                      <a
                        href={`tel:${link.bioPage.phone.replace(/[^0-9+]/g, '')}`}
                        onClick={triggerViewOnce}
                        className="flex-1 min-w-[110px] btn btn-sm h-10 min-h-0 rounded-xl ui-btn ui-btn-secondary text-xs no-underline"
                      >
                        <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Telepon</span>
                      </a>
                    )}
                    {link.bioPage.email && (
                      <a
                        href={`mailto:${link.bioPage.email}`}
                        onClick={triggerViewOnce}
                        className="flex-1 min-w-[110px] btn btn-sm h-10 min-h-0 rounded-xl ui-btn ui-btn-secondary text-xs no-underline"
                      >
                        <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Email</span>
                      </a>
                    )}
                    {link.bioPage.website && isSafeHttpOrPdfUrl(link.bioPage.website) && (
                      <a
                        href={link.bioPage.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={triggerViewOnce}
                        className="flex-1 min-w-[110px] btn btn-sm h-10 min-h-0 rounded-xl ui-btn ui-btn-secondary text-xs no-underline"
                      >
                        <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Website</span>
                      </a>
                    )}
                    {(link.bioPage.template === 'vcard' ||
                      link.bioPage.phone ||
                      link.bioPage.whatsapp ||
                      link.bioPage.email) && (
                      <button
                        type="button"
                        onClick={() => handleDownloadBioVcard(link.bioPage!)}
                        className="w-full btn btn-sm h-10 min-h-0 rounded-xl ui-btn ui-btn-primary text-xs"
                      >
                        <Contact className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Simpan Kontak (.vcf)</span>
                      </button>
                    )}
                  </div>
                )}

                {link.bioPage.address && (
                  <div className="ui-well rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                    <MapPin className="w-4 h-4 text-[var(--accent-readable)] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{link.bioPage.address}</span>
                  </div>
                )}

                {/* Items: Menu list or Clickable Links */}
                {link.bioPage.items.length > 0 && (
                  <div className="space-y-2">
                    {link.bioPage.items.map((item) => {
                      const hasSafeUrl = Boolean(item.url && isSafeHttpOrPdfUrl(item.url));
                      if (link.bioPage!.template === 'menu') {
                        return (
                          <div
                            key={item.id}
                            className="ui-well rounded-xl p-3 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)]">
                                {item.label}
                              </p>
                              {item.description && (
                                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                                  {item.description}
                                </p>
                              )}
                            </div>
                            {item.price && (
                              <span className="font-mono text-xs font-bold text-[var(--accent-readable)] whitespace-nowrap shrink-0">
                                {item.price}
                              </span>
                            )}
                          </div>
                        );
                      }

                      if (hasSafeUrl) {
                        return (
                          <a
                            key={item.id}
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={triggerViewOnce}
                            className="w-full ui-well hover:border-[var(--accent)] border border-[var(--divider)] rounded-xl px-4 py-3 flex items-center justify-between gap-3 transition-all no-underline"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                {item.label}
                              </p>
                              {item.description && (
                                <p className="text-[11px] text-[var(--text-muted)] truncate">
                                  {item.description}
                                </p>
                              )}
                            </div>
                            <ExternalLink
                              className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                              aria-hidden="true"
                            />
                          </a>
                        );
                      }

                      return (
                        <div key={item.id} className="ui-well rounded-xl px-4 py-3">
                          <p className="text-sm font-semibold text-[var(--text-primary)]">
                            {item.label}
                          </p>
                          {item.description && (
                            <p className="text-xs text-[var(--text-muted)] mt-0.5">
                              {item.description}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* URL / PDF Destination Card */}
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
              </>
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
