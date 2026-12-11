import { useEffect, useState } from 'react';
import {
  BarChart3,
  Clock,
  Download,
  Eye,
  Globe,
  Laptop,
  Loader2,
  Lock,
  ScanLine,
  Smartphone,
  X,
} from 'lucide-react';
import type { DynamicQrAnalyticsReport, FeatureKey } from '../types/barcode';
import { triggerDownload } from '../utils/barcodeEngine';

interface DynamicAnalyticsModalProps {
  open: boolean;
  linkId: string;
  slug: string;
  title: string;
  onClose: () => void;
  onFetchAnalytics: (linkId: string, days: 7 | 30) => Promise<DynamicQrAnalyticsReport>;
  hasFeature?: (key: FeatureKey) => boolean;
  onRequirePremium?: (key: FeatureKey) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function csvSafeCell(value: string | number): string {
  const str = String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function formatShortDay(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function formatDateTimeId(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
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

export function DynamicAnalyticsModal({
  open,
  linkId,
  slug,
  title,
  onClose,
  onFetchAnalytics,
  hasFeature,
  onRequirePremium,
  onNotify,
}: DynamicAnalyticsModalProps) {
  const canAnalytics = hasFeature ? hasFeature('dynamic_qr_analytics') : true;
  const [days, setDays] = useState<7 | 30>(30);
  const [report, setReport] = useState<DynamicQrAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !linkId) return;
    let active = true;
    setLoading(true);
    setError(null);
    onFetchAnalytics(linkId, days)
      .then((data) => {
        if (active) setReport(data);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat laporan analitik.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, linkId, days, onFetchAnalytics]);

  if (!open) return null;

  const handleExportCsv = () => {
    if (!canAnalytics) {
      onRequirePremium?.('dynamic_qr_analytics');
      return;
    }
    if (!report) return;
    const lines: string[] = [
      'Bagian,Label,Jumlah,Keterangan',
      `Ringkasan,${csvSafeCell(`/${report.slug}`)},${report.totalScans},Total Scan Sepanjang Waktu`,
      `Ringkasan,${csvSafeCell(`/${report.slug}`)},${report.totalViews},Total View Sepanjang Waktu`,
      '',
      'Tanggal,Scan,View,Total',
      ...report.daily.map(
        (pt) => `${csvSafeCell(pt.date)},${pt.scans},${pt.views},${pt.scans + pt.views}`
      ),
      '',
      'Kategori,Nama,Jumlah,Persentase',
      ...report.devices.map(
        (item) => `Perangkat,${csvSafeCell(item.name)},${item.count},${item.percent}%`
      ),
      ...report.os.map(
        (item) => `Sistem Operasi,${csvSafeCell(item.name)},${item.count},${item.percent}%`
      ),
      ...report.browsers.map(
        (item) => `Browser,${csvSafeCell(item.name)},${item.count},${item.percent}%`
      ),
    ];

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    triggerDownload(blob, `analitik_qr_${report.slug}_${report.days}hari.csv`);
    onNotify(`Laporan analitik CSV (${report.days} hari) berhasil diunduh.`, 'success');
  };

  const maxDailyVal = report
    ? Math.max(1, ...report.daily.map((pt) => Math.max(pt.scans, pt.views)))
    : 1;

  const viewRate =
    report && report.totalScans > 0
      ? Math.min(999, Math.round((report.totalViews / report.totalScans) * 100))
      : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="analytics-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm animate-fade-in"
    >
      <div className="ui-panel w-full max-w-3xl rounded-2xl p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl ui-btn-primary inline-flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="analytics-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] truncate"
                >
                  Analitik Mendalam · {title}
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-readable)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-md">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Privat Pembuat</span>
                </span>
              </div>
              <p className="font-mono text-xs text-[var(--text-muted)]">/?d={slug}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="ui-well inline-flex p-0.5 rounded-xl">
              <button
                type="button"
                onClick={() => setDays(7)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  days === 7 ? 'ui-seg-active' : 'text-[var(--text-muted)]'
                }`}
              >
                7 Hari
              </button>
              <button
                type="button"
                onClick={() => setDays(30)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                  days === 30 ? 'ui-seg-active' : 'text-[var(--text-muted)]'
                }`}
              >
                30 Hari
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report || loading}
              className="btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
            >
              {canAnalytics ? (
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{canAnalytics ? 'Ekspor CSV' : 'Ekspor CSV · Pro'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup analitik"
              className="min-w-[36px] min-h-[36px] rounded-xl inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-14 flex flex-col items-center justify-center gap-2.5 text-sm text-[var(--text-secondary)]">
            <Loader2 className="w-6 h-6 text-[var(--accent)] animate-spin" aria-hidden="true" />
            <span>Menyusun laporan analitik {days} hari...</span>
          </div>
        ) : error ? (
          <div className="ui-well rounded-xl p-5 text-center space-y-2">
            <p className="text-sm font-semibold text-red-500">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="btn btn-sm h-9 px-4 rounded-xl ui-btn ui-btn-secondary text-xs"
            >
              Tutup
            </button>
          </div>
        ) : report ? (
          <div className="space-y-5">
            {/* KPI Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="ui-well rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <ScanLine className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                  <span>Total Scan</span>
                </div>
                <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                  {report.totalScans.toLocaleString('id-ID')}
                </p>
              </div>
              <div className="ui-well rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <Eye className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Total View</span>
                </div>
                <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                  {report.totalViews.toLocaleString('id-ID')}
                </p>
              </div>
              <div className="ui-well rounded-xl p-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  Scan ({report.days} hari)
                </div>
                <p className="mt-1 font-mono text-xl font-bold text-[var(--accent-readable)] tabular-nums">
                  {report.periodScans.toLocaleString('id-ID')}
                </p>
              </div>
              <div className="ui-well rounded-xl p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Rasio Buka Tujuan</div>
                <p className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)] tabular-nums">
                  {viewRate}%
                </p>
              </div>
            </div>

            {/* Daily Trend Bar Chart */}
            <div className="ui-well rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[var(--text-primary)]">
                  Tren Harian ({report.days} Hari Terakhir)
                </h3>
                <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#7C3AED]" />
                    <span>Scan ({report.periodScans})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
                    <span>View ({report.periodViews})</span>
                  </span>
                </div>
              </div>

              <div className="w-full overflow-x-auto pb-1">
                <div className="min-w-[420px] h-44 flex items-end gap-1 pt-4">
                  {report.daily.map((pt, idx) => {
                    const scanPct = Math.round((pt.scans / maxDailyVal) * 100);
                    const viewPct = Math.round((pt.views / maxDailyVal) * 100);
                    const showLabel =
                      report.days === 7 || idx % 5 === 0 || idx === report.daily.length - 1;
                    return (
                      <div
                        key={pt.date}
                        title={`${pt.date} · ${pt.scans} scan · ${pt.views} view`}
                        className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                      >
                        <div className="w-full flex items-end justify-center gap-[2px] flex-1">
                          <div
                            className="w-1/2 max-w-[14px] rounded-t-sm bg-[#7C3AED] transition-all"
                            style={{ height: `${pt.scans > 0 ? Math.max(8, scanPct) : 2}%`, opacity: pt.scans > 0 ? 1 : 0.18 }}
                          />
                          <div
                            className="w-1/2 max-w-[14px] rounded-t-sm bg-[#10B981] transition-all"
                            style={{ height: `${pt.views > 0 ? Math.max(8, viewPct) : 2}%`, opacity: pt.views > 0 ? 1 : 0.18 }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-[var(--text-muted)] h-3.5">
                          {showLabel ? formatShortDay(pt.date) : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Breakdown Cards: Device / OS / Browser */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                { title: 'Perangkat', Icon: Smartphone, items: report.devices },
                { title: 'Sistem Operasi', Icon: Laptop, items: report.os },
                { title: 'Browser', Icon: Globe, items: report.browsers },
              ].map(({ title: cardTitle, Icon, items }) => (
                <div key={cardTitle} className="ui-well rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <Icon className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                    <span>{cardTitle}</span>
                  </div>
                  {items.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] py-2">
                      Belum ada data pada periode ini.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {items.slice(0, 5).map((item) => (
                        <div key={item.name} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[var(--text-secondary)] truncate">{item.name}</span>
                            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                              {item.count} ({item.percent}%)
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[var(--divider)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--accent)]"
                              style={{ width: `${Math.max(4, item.percent)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Recent Events */}
            {report.recentEvents.length > 0 && (
              <div className="ui-well rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                  <Clock className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                  <span>Aktivitas Terbaru</span>
                </div>
                <div className="divide-y ui-divider">
                  {report.recentEvents.slice(0, 8).map((ev, i) => (
                    <div
                      key={`${ev.createdAt}-${i}`}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            ev.eventType === 'scan'
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-readable)]'
                              : 'bg-emerald-500/12 text-emerald-500'
                          }`}
                        >
                          {ev.eventType}
                        </span>
                        <span className="text-[var(--text-secondary)] truncate">
                          {ev.deviceType === 'mobile'
                            ? 'HP'
                            : ev.deviceType === 'tablet'
                              ? 'Tablet'
                              : 'Desktop'}{' '}
                          · {ev.os} · {ev.browser}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                        {formatDateTimeId(ev.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
