import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  FileCode2,
  Image as ImageIcon,
  Lock,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SYMBOLOGIES } from '../data/barcodePresets';
import type { FeatureAccessDecision } from '../utils/featureAccess';
import type {
  BarcodeConfig,
  BarcodeFormat,
  FeatureKey,
  PngScale,
  SavedBarcodeItem,
} from '../types/barcode';
import { exportBarcodeAsPng, exportBarcodeAsSvg } from '../utils/barcodeEngine';
import { BarcodeSvg } from './BarcodeSvg';
import { ThemedSelect } from './ThemedSelect';

interface HistoryViewProps {
  items: SavedBarcodeItem[];
  pngScale: PngScale;
  onLoadInStudio: (config: BarcodeConfig) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onGoToStudio: () => void;
  isAuthLoading?: boolean;
  hasFeature: (key: FeatureKey) => boolean;
  getFeatureDecision?: (key: FeatureKey) => FeatureAccessDecision;
  onRequirePremium: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function formatDateId(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function HistoryView({
  items,
  pngScale,
  onLoadInStudio,
  onRemoveItem,
  onClearAll,
  onGoToStudio,
  isAuthLoading = false,
  hasFeature,
  getFeatureDecision,
  onRequirePremium,
  onNotify,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'ALL' | BarcodeFormat>('ALL');
  const canHistoryWorkspace = hasFeature('history_workspace');
  const historyDecision: FeatureAccessDecision = getFeatureDecision
    ? getFeatureDecision('history_workspace')
    : canHistoryWorkspace
      ? 'allowed'
      : 'premium_required';
  const canExportPng = hasFeature('export_png');
  const canExportSvg = hasFeature('export_svg');
  const effectivePngScale: PngScale =
    !hasFeature('export_png_hd') && pngScale > 1 ? 1 : pngScale;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (formatFilter !== 'ALL' && item.config.format !== formatFilter) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.config.value.toLowerCase().includes(q) ||
        item.config.format.toLowerCase().includes(q)
      );
    });
  }, [items, query, formatFilter]);

  if (isAuthLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-10 space-y-5 animate-pulse">
        <div className="h-7 w-60 rounded-xl bg-[var(--well-bg)]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="ui-panel rounded-2xl h-48 bg-[var(--well-bg)]/50" />
          ))}
        </div>
      </div>
    );
  }

  if (!canHistoryWorkspace) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-24 md:pb-12">
        <div className="ui-panel rounded-2xl p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
            {historyDecision === 'login_required'
              ? 'Halaman Riwayat memerlukan login akun'
              : 'Halaman Riwayat khusus paket Premium'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            {historyDecision === 'login_required'
              ? 'Masuk atau daftar akun gratis untuk membuka daftar preset barcode & QR Code tersimpan Anda.'
              : 'Aktifkan paket Premium untuk mengakses riwayat desain tersimpan dan sinkronisasi lintas perangkat.'}
          </p>
          <button
            type="button"
            onClick={() => onRequirePremium('history_workspace')}
            className="btn btn-sm h-10 min-h-0 px-5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
          >
            {historyDecision === 'login_required' ? (
              <>
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Masuk / Daftar Gratis</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Buka Paket Premium</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-10">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-in">
        <div>
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] text-balance">
            Riwayat Tersimpan
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Preset warna, barcode, dan QR Code yang tersimpan secara lokal di browser Anda.
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onClearAll();
              onNotify('Seluruh riwayat telah dihapus.', 'success');
            }}
            className="btn btn-sm h-10 min-h-0 px-3.5 text-sm rounded-xl ui-btn ui-btn-secondary self-start sm:self-auto"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Hapus Semua</span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      {items.length > 0 && (
        <div className="mb-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 animate-fade-in-delay-1">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama preset atau nilai kode..."
              className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl ui-input"
            />
          </div>

          <ThemedSelect
            ariaLabel="Filter berdasarkan simbologi"
            menuTitle="Filter Simbologi"
            value={formatFilter}
            onChange={(val) => setFormatFilter(val as 'ALL' | BarcodeFormat)}
            options={[
              { value: 'ALL', label: `Semua Format (${items.length})` },
              ...SYMBOLOGIES.map((sym) => ({
                value: sym.id,
                label: sym.name,
                hint: sym.shortDesc,
              })),
            ]}
            className="sm:w-56 shrink-0"
            triggerClassName="min-h-[42px] px-3.5 py-2.5 rounded-xl"
            valueClassName="text-sm font-medium"
            menuMinWidth={230}
            align="right"
          />
        </div>
      )}

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="ui-panel rounded-2xl p-12 text-center animate-fade-in-delay-1">
          <Bookmark className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-3" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Belum ada desain tersimpan
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)] max-w-sm mx-auto">
            Simpan konfigurasi warna, barcode, atau QR Code favorit Anda dari Studio agar dapat digunakan kembali kapan saja.
          </p>
          <button
            type="button"
            onClick={onGoToStudio}
            className="mt-4 btn btn-sm h-10 min-h-0 px-4 text-sm rounded-xl ui-btn ui-btn-primary"
          >
            <span>Buka Studio</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="ui-panel rounded-2xl p-10 text-center animate-fade-in">
          <p className="text-sm text-[var(--text-secondary)]">
            Tidak ada preset yang cocok dengan pencarian Anda.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFormatFilter('ALL');
            }}
            className="mt-3 text-sm font-medium text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer"
          >
            Atur ulang filter
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-fade-in-delay-2">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="ui-panel rounded-2xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
            >
              {/* Thumbnail */}
              <div
                className={`p-5 h-[160px] flex items-center justify-center ${
                  item.config.transparentBg ? 'stage-checkerboard' : 'stage-dotgrid'
                }`}
              >
                <BarcodeSvg
                  config={item.config}
                  className="block max-w-full max-h-[120px] w-auto h-auto"
                />
              </div>

              {/* Clean unboxed metadata + Actions */}
              <div className="p-4 border-t ui-divider flex-1 flex flex-col justify-between gap-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                    {item.label}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                    <span>{item.config.format}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono truncate max-w-[160px]">{item.config.value}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateId(item.createdAt)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t ui-divider">
                  <button
                    type="button"
                    onClick={() => onLoadInStudio(item.config)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
                  >
                    <span>Muat di Studio</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!canExportPng) {
                          onRequirePremium('export_png');
                          return;
                        }
                        const ok = await exportBarcodeAsPng(item.config, effectivePngScale);
                        if (ok) onNotify(`PNG ${effectivePngScale}× (${item.label}) diunduh.`, 'success');
                      }}
                      title={canExportPng ? 'Unduh PNG' : 'Unduh PNG khusus Premium'}
                      className="btn btn-xs h-7 min-h-0 px-2 text-xs rounded-lg ui-btn ui-btn-ghost"
                    >
                      {canExportPng ? (
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                      )}
                      <span>PNG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!canExportSvg) {
                          onRequirePremium('export_svg');
                          return;
                        }
                        const ok = exportBarcodeAsSvg(item.config);
                        if (ok) onNotify(`SVG ${item.label} diunduh.`, 'success');
                      }}
                      title={canExportSvg ? 'Unduh SVG' : 'Ekspor SVG khusus Premium'}
                      className="btn btn-xs h-7 min-h-0 px-2 text-xs rounded-lg ui-btn ui-btn-ghost"
                    >
                      {canExportSvg ? (
                        <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Lock className="w-3 h-3 text-[var(--accent-readable)]" aria-hidden="true" />
                      )}
                      <span>SVG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveItem(item.id);
                        onNotify('Item dihapus dari Riwayat.', 'success');
                      }}
                      aria-label={`Hapus ${item.label}`}
                      className="btn btn-xs h-7 min-h-0 px-1.5 text-[var(--text-muted)] hover:text-red-500 rounded-lg ui-btn ui-btn-ghost"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
