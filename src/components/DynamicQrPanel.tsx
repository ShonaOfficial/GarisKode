import { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Pause,
  Play,
  Plus,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { generateRandomSlug, sanitizeSlug } from '../hooks/useDynamicLinks';
import type { DynamicQrLink } from '../types/barcode';

interface DynamicQrPanelProps {
  slug: string;
  baseUrl: string;
  links: DynamicQrLink[];
  onChangeSlug: (nextSlug: string) => void;
  onChangeBaseUrl: (nextBaseUrl: string) => void;
  onSaveLink: (payload: {
    slug: string;
    title: string;
    targetUrl: string;
    note?: string;
    active?: boolean;
  }) => DynamicQrLink;
  onToggleActive: (slug: string) => void;
  onRemoveLink: (id: string) => void;
  onTestDynamicScan: (slug: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function DynamicQrPanel({
  slug,
  baseUrl,
  links,
  onChangeSlug,
  onChangeBaseUrl,
  onSaveLink,
  onToggleActive,
  onRemoveLink,
  onTestDynamicScan,
  onNotify,
}: DynamicQrPanelProps) {
  const activeRecord = links.find(
    (item) => item.slug.toLowerCase() === sanitizeSlug(slug)
  );

  const [titleDraft, setTitleDraft] = useState(
    activeRecord?.title ?? 'Tautan Dinamis Baru'
  );
  const [targetDraft, setTargetDraft] = useState(
    activeRecord?.targetUrl ?? 'https://gariskode.my.id/promo'
  );
  const [noteDraft, setNoteDraft] = useState(activeRecord?.note ?? '');
  const [showDomainInput, setShowDomainInput] = useState(false);

  useEffect(() => {
    if (activeRecord) {
      setTitleDraft(activeRecord.title);
      setTargetDraft(activeRecord.targetUrl);
      setNoteDraft(activeRecord.note);
    }
  }, [activeRecord?.id, activeRecord?.slug, activeRecord?.targetUrl, activeRecord?.title, activeRecord?.note]);

  const cleanSlug = sanitizeSlug(slug);
  const encodedPreview = cleanSlug ? `${baseUrl}${cleanSlug}` : '';

  const handleSaveDestination = () => {
    if (!cleanSlug) {
      onNotify('Masukkan slug singkat yang valid terlebih dahulu.', 'error');
      return;
    }
    if (!targetDraft.trim()) {
      onNotify('Masukkan URL atau isi tujuan terlebih dahulu.', 'error');
      return;
    }
    const saved = onSaveLink({
      slug: cleanSlug,
      title: titleDraft,
      targetUrl: targetDraft,
      note: noteDraft,
      active: activeRecord?.active ?? true,
    });
    onChangeSlug(saved.slug);
    onNotify('Tujuan QR Dinamis disimpan tanpa mengubah pola QR.', 'success');
  };

  const handleCreateNew = () => {
    const freshSlug = generateRandomSlug();
    const saved = onSaveLink({
      slug: freshSlug,
      title: `QR Dinamis ${freshSlug}`,
      targetUrl: 'https://gariskode.my.id',
      note: '',
      active: true,
    });
    onChangeSlug(saved.slug);
    setTitleDraft(saved.title);
    setTargetDraft(saved.targetUrl);
    setNoteDraft('');
    onNotify(`Slug dinamis baru /?d=${saved.slug} siap dipakai.`, 'success');
  };

  return (
    <div className="space-y-3 animate-fade-in">
      {/* Saved Dynamic Links Selector */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">
          Pilih / Kelola QR Dinamis
        </span>
        <button
          type="button"
          onClick={handleCreateNew}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Buat Baru</span>
        </button>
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
                <span className="font-mono">/{item.slug}</span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  · {item.scanCount}
                </span>
              </button>
            );
          })}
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

      {/* Editable Target Destination */}
      <div className="space-y-2.5 pt-1">
        <div>
          <label
            htmlFor="dynamic-title"
            className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
          >
            Nama Kampanye / Label
          </label>
          <input
            id="dynamic-title"
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            placeholder="Menu Digital Kedai Kopi"
            className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
          />
        </div>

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
            placeholder="Promo berlaku hingga akhir bulan"
            className="w-full min-h-[42px] px-3 py-2 text-base sm:text-xs rounded-xl ui-input"
          />
        </div>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={handleSaveDestination}
          className="flex-1 btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-primary"
        >
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Simpan Tujuan</span>
        </button>

        <button
          type="button"
          onClick={() => onTestDynamicScan(cleanSlug)}
          disabled={!cleanSlug}
          className="btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
        >
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Uji Arah</span>
        </button>

        {activeRecord && (
          <>
            <button
              type="button"
              onClick={() => {
                onToggleActive(activeRecord.slug);
                onNotify(
                  activeRecord.active
                    ? 'QR Dinamis dijeda sementara.'
                    : 'QR Dinamis diaktifkan kembali.',
                  'success'
                );
              }}
              title={activeRecord.active ? 'Jeda tautan' : 'Aktifkan tautan'}
              className="btn btn-sm h-10 min-h-0 px-2.5 text-xs rounded-xl ui-btn ui-btn-secondary"
            >
              {activeRecord.active ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            {links.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const fallback = links.find((l) => l.id !== activeRecord.id);
                  onRemoveLink(activeRecord.id);
                  if (fallback) onChangeSlug(fallback.slug);
                  onNotify('Tautan dinamis dihapus.', 'success');
                }}
                title="Hapus tautan dinamis"
                className="btn btn-sm h-10 min-h-0 px-2.5 text-xs rounded-xl ui-btn ui-btn-ghost text-red-500"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </>
        )}
      </div>

      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed px-0.5">
        Pola QR tetap ringkas & tidak berubah saat URL tujuan diperbarui (tersimpan lokal di browser ini).
      </p>
    </div>
  );
}
