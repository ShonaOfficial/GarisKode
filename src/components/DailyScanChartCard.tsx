import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Minus,
  RefreshCw,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type {
  AppView,
  AuthUser,
  DynamicAnalyticsDailyPoint,
  DynamicQrLink,
  UserDailyScanSummary,
} from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

interface DailyScanChartCardProps {
  user: AuthUser;
  dynamicLinks: DynamicQrLink[];
  onNavigate: (view: AppView) => void;
}

type RangeMode = '7' | '14' | '30' | '90' | 'custom';
type ChartType = 'area' | 'bar';

interface CustomDateRange {
  startDate: string;
  endDate: string;
}

const EASE_SETTLE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const MAX_CUSTOM_DAYS = 90;

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const RANGE_OPTIONS: ReadonlyArray<{ id: RangeMode; label: string }> = [
  { id: '7', label: '7 Hari' },
  { id: '14', label: '14 Hari' },
  { id: '30', label: '30 Hari' },
  { id: '90', label: '90 Hari' },
  { id: 'custom', label: 'Kustom' },
];

function getUtcDateStringOffset(daysOffset: number): string {
  const now = new Date();
  const utc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysOffset)
  );
  return utc.toISOString().slice(0, 10);
}

function parseUtcIsoDate(isoDate: string): Date | null {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (
    d.getUTCFullYear() !== parts[0] ||
    d.getUTCMonth() !== parts[1] - 1 ||
    d.getUTCDate() !== parts[2]
  ) {
    return null;
  }
  return d;
}

function getDateSpanDays(startDate: string, endDate: string): number | null {
  const start = parseUtcIsoDate(startDate);
  const end = parseUtcIsoDate(endDate);
  if (!start || !end) return null;
  return Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

function formatAxisDate(isoDate: string): string {
  const d = parseUtcIsoDate(isoDate);
  if (!d) return isoDate;
  return `${d.getUTCDate()} ${MONTH_SHORT_ID[d.getUTCMonth()]}`;
}

function formatFullDateId(isoDate: string): string {
  const d = parseUtcIsoDate(isoDate);
  if (!d) return isoDate;
  return `${WEEKDAY_SHORT_ID[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTH_SHORT_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function formatRangeWindowId(startDate: string, endDate: string): string {
  const s = parseUtcIsoDate(startDate);
  const e = parseUtcIsoDate(endDate);
  if (!s || !e) return `${startDate} – ${endDate}`;
  const sameYear = s.getUTCFullYear() === e.getUTCFullYear();
  const startLabel = sameYear
    ? `${s.getUTCDate()} ${MONTH_SHORT_ID[s.getUTCMonth()]}`
    : `${s.getUTCDate()} ${MONTH_SHORT_ID[s.getUTCMonth()]} ${s.getUTCFullYear()}`;
  const endLabel = `${e.getUTCDate()} ${MONTH_SHORT_ID[e.getUTCMonth()]} ${e.getUTCFullYear()}`;
  return `${startLabel} – ${endLabel}`;
}

function computeNiceMax(rawMax: number): number {
  if (rawMax <= 4) return 4;
  if (rawMax <= 8) return 8;
  if (rawMax <= 12) return 12;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  if (normalized <= 1.2) return Math.ceil(1.2 * magnitude);
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 4) return 4 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  if (normalized <= 8) return 8 * magnitude;
  return 10 * magnitude;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    const clampedCp1y = Math.min(maxY, Math.max(minY, cp1y));
    const clampedCp2y = Math.min(maxY, Math.max(minY, cp2y));

    d += ` C ${cp1x.toFixed(2)} ${clampedCp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${clampedCp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function DailyScanChartCard({
  user,
  dynamicLinks,
  onNavigate,
}: DailyScanChartCardProps) {
  const uid = useId().replace(/:/g, '');
  const prefersReducedMotion = useReducedMotion();

  const todayIso = useMemo(() => getUtcDateStringOffset(0), []);
  const [rangeMode, setRangeMode] = useState<RangeMode>('14');
  const [customStart, setCustomStart] = useState<string>(() => getUtcDateStringOffset(-13));
  const [customEnd, setCustomEnd] = useState<string>(() => getUtcDateStringOffset(0));
  const [appliedCustomRange, setAppliedCustomRange] = useState<CustomDateRange>(() => ({
    startDate: getUtcDateStringOffset(-13),
    endDate: getUtcDateStringOffset(0),
  }));
  const [customRangeError, setCustomRangeError] = useState<string | null>(null);

  const [chartType, setChartType] = useState<ChartType>('area');
  const [selectedLinkId, setSelectedLinkId] = useState<string>('');
  const [showScans, setShowScans] = useState(true);
  const [showViews, setShowViews] = useState(true);

  const [summary, setSummary] = useState<UserDailyScanSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [renderSeq, setRenderSeq] = useState(0);

  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartWidth, setChartWidth] = useState(720);

  useEffect(() => {
    const el = chartBoxRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = Math.max(300, Math.floor(el.getBoundingClientRect().width));
      setChartWidth(next);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Reset selectedLinkId if that link was deleted
  useEffect(() => {
    if (selectedLinkId && !dynamicLinks.some((item) => item.id === selectedLinkId)) {
      setSelectedLinkId('');
    }
  }, [dynamicLinks, selectedLinkId]);

  const handleSelectRangeMode = (nextMode: RangeMode) => {
    setCustomRangeError(null);
    if (nextMode === 'custom') {
      if (rangeMode !== 'custom' && summary?.startDate && summary?.endDate) {
        setCustomStart(summary.startDate);
        setCustomEnd(summary.endDate);
        setAppliedCustomRange({
          startDate: summary.startDate,
          endDate: summary.endDate,
        });
      }
      setRangeMode('custom');
      return;
    }
    setRangeMode(nextMode);
  };

  const handleApplyCustomRange = () => {
    const span = getDateSpanDays(customStart, customEnd);
    if (span === null) {
      setCustomRangeError('Pilih tanggal awal dan tanggal akhir yang valid.');
      return;
    }
    if (span <= 0) {
      setCustomRangeError('Tanggal awal tidak boleh lebih besar dari tanggal akhir.');
      return;
    }
    if (span > MAX_CUSTOM_DAYS) {
      setCustomRangeError(`Rentang waktu kustom maksimal ${MAX_CUSTOM_DAYS} hari.`);
      return;
    }
    setCustomRangeError(null);
    setAppliedCustomRange({ startDate: customStart, endDate: customEnd });
  };

  const draftCustomSpan = useMemo(
    () => getDateSpanDays(customStart, customEnd),
    [customStart, customEnd]
  );

  const isCustomDraftDirty =
    rangeMode === 'custom' &&
    (customStart !== appliedCustomRange.startDate || customEnd !== appliedCustomRange.endDate);

  const fetchSummary = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const params = new URLSearchParams();
        if (rangeMode === 'custom') {
          params.set('startDate', appliedCustomRange.startDate);
          params.set('endDate', appliedCustomRange.endDate);
        } else {
          params.set('days', rangeMode);
        }
        if (selectedLinkId) params.set('linkId', selectedLinkId);

        const res = await fetch(`/api/dynamic-links/analytics/summary?${params.toString()}`, {
          credentials: 'include',
        });
        const data = await parseApiJson<{ summary?: UserDailyScanSummary; error?: string }>(res);
        if (!res.ok || !data.summary) {
          throw new Error(data.error || 'Gagal memuat grafik statistik pemindaian harian.');
        }
        setSummary(data.summary);
        setActiveIdx(null);
        setRenderSeq((s) => s + 1);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Gagal memuat statistik pemindaian harian.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [appliedCustomRange.endDate, appliedCustomRange.startDate, rangeMode, selectedLinkId]
  );

  useEffect(() => {
    void fetchSummary(false);
  }, [fetchSummary, user.id]);

  const daily: DynamicAnalyticsDailyPoint[] = useMemo(
    () => summary?.daily ?? [],
    [summary]
  );

  const toggleSeries = (series: 'scans' | 'views') => {
    if (series === 'scans') {
      if (showScans && !showViews) return;
      setShowScans((v) => !v);
    } else {
      if (showViews && !showScans) return;
      setShowViews((v) => !v);
    }
  };

  // Chart layout math
  const chartHeight = 232;
  const padTop = 16;
  const padRight = 14;
  const padBottom = 30;
  const padLeft = 36;
  const innerW = Math.max(180, chartWidth - padLeft - padRight);
  const innerH = chartHeight - padTop - padBottom;

  const rawMax = useMemo(() => {
    let maxVal = 0;
    for (const pt of daily) {
      if (showScans && pt.scans > maxVal) maxVal = pt.scans;
      if (showViews && pt.views > maxVal) maxVal = pt.views;
    }
    return maxVal;
  }, [daily, showScans, showViews]);

  const yMax = useMemo(() => computeNiceMax(rawMax), [rawMax]);
  const yTicks = useMemo(
    () => [0, Math.round(yMax * 0.25), Math.round(yMax * 0.5), Math.round(yMax * 0.75), yMax],
    [yMax]
  );

  const scanPoints = useMemo(() => {
    if (daily.length === 0) return [];
    const step = daily.length > 1 ? innerW / (daily.length - 1) : 0;
    return daily.map((pt, idx) => ({
      x: daily.length > 1 ? padLeft + idx * step : padLeft + innerW / 2,
      y: padTop + innerH - (pt.scans / yMax) * innerH,
    }));
  }, [daily, innerH, innerW, yMax]);

  const viewPoints = useMemo(() => {
    if (daily.length === 0) return [];
    const step = daily.length > 1 ? innerW / (daily.length - 1) : 0;
    return daily.map((pt, idx) => ({
      x: daily.length > 1 ? padLeft + idx * step : padLeft + innerW / 2,
      y: padTop + innerH - (pt.views / yMax) * innerH,
    }));
  }, [daily, innerH, innerW, yMax]);

  const scanLinePath = useMemo(() => buildSmoothPath(scanPoints), [scanPoints]);
  const viewLinePath = useMemo(() => buildSmoothPath(viewPoints), [viewPoints]);

  const scanAreaPath = useMemo(() => {
    if (!scanLinePath || scanPoints.length === 0) return '';
    const baseY = padTop + innerH;
    const first = scanPoints[0];
    const last = scanPoints[scanPoints.length - 1];
    return `${scanLinePath} L ${last.x.toFixed(2)} ${baseY.toFixed(2)} L ${first.x.toFixed(2)} ${baseY.toFixed(2)} Z`;
  }, [scanLinePath, scanPoints, innerH]);

  const viewAreaPath = useMemo(() => {
    if (!viewLinePath || viewPoints.length === 0) return '';
    const baseY = padTop + innerH;
    const first = viewPoints[0];
    const last = viewPoints[viewPoints.length - 1];
    return `${viewLinePath} L ${last.x.toFixed(2)} ${baseY.toFixed(2)} L ${first.x.toFixed(2)} ${baseY.toFixed(2)} Z`;
  }, [viewLinePath, viewPoints, innerH]);

  const xLabelStride = useMemo(() => {
    if (daily.length <= 7) return 1;
    if (chartWidth < 460) {
      if (daily.length <= 14) return 3;
      if (daily.length <= 35) return 7;
      return 18;
    }
    if (daily.length <= 14) return 2;
    if (daily.length <= 35) return 5;
    if (daily.length <= 65) return 9;
    return 14;
  }, [daily.length, chartWidth]);

  const inspectedPoint =
    activeIdx !== null && daily[activeIdx]
      ? daily[activeIdx]
      : summary?.peakDay ?? daily[daily.length - 1] ?? null;

  const isInspectedHover = activeIdx !== null && Boolean(daily[activeIdx]);
  const hasAnyPeriodActivity = Boolean(
    summary && (summary.periodScans > 0 || summary.periodViews > 0)
  );

  const selectedLinkObj = selectedLinkId
    ? dynamicLinks.find((l) => l.id === selectedLinkId) ?? null
    : null;

  const isUpdatingExisting = Boolean(summary) && (loading || refreshing);

  const activeWindowLabel = useMemo(() => {
    if (!summary) return null;
    return `${formatRangeWindowId(summary.startDate, summary.endDate)} · ${summary.days} hari`;
  }, [summary]);

  const metricAnimKey = summary
    ? `${summary.startDate}_${summary.endDate}_${summary.selectedLinkId ?? 'all'}_${renderSeq}`
    : 'empty';

  const chartAnimKey = `${chartType}_${summary?.startDate ?? ''}_${summary?.endDate ?? ''}_${selectedLinkId || 'all'}_${renderSeq}`;

  const trendLabel = useMemo(() => {
    if (!summary || summary.trendPercent === null) return null;
    if (summary.trendPercent > 0) {
      return {
        text: `+${summary.trendPercent}% dibanding paruh awal`,
        tone: 'text-emerald-600 dark:text-emerald-400',
        Icon: ArrowUpRight,
      };
    }
    if (summary.trendPercent < 0) {
      return {
        text: `${summary.trendPercent}% dibanding paruh awal`,
        tone: 'text-amber-600 dark:text-amber-400',
        Icon: ArrowDownRight,
      };
    }
    return {
      text: 'Stabil dibanding paruh awal',
      tone: 'text-[var(--text-muted)]',
      Icon: Minus,
    };
  }, [summary]);

  const segTransition = prefersReducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 460, damping: 36, mass: 0.7 };

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.38, ease: EASE_SETTLE }}
      className="ui-panel rounded-2xl p-5 sm:p-6 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] tracking-tight">
              Statistik Pemindaian Harian
            </h2>
            {activeWindowLabel && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                {activeWindowLabel}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            {selectedLinkObj
              ? `Tren pindai dan kunjungan harian untuk /?d=${selectedLinkObj.slug}`
              : 'Visualisasi aktivitas pindai dan kunjungan harian seluruh QR Dinamis Anda.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Dynamic link scope filter */}
          {dynamicLinks.length > 0 && (
            <select
              aria-label="Filter QR Dinamis"
              value={selectedLinkId}
              onChange={(e) => setSelectedLinkId(e.target.value)}
              className="h-9 px-3 rounded-xl text-xs font-medium ui-input max-w-[210px] truncate cursor-pointer"
            >
              <option value="">Semua QR Dinamis ({dynamicLinks.length})</option>
              {dynamicLinks.map((link) => (
                <option key={link.id} value={link.id}>
                  {link.title} (/?d={link.slug})
                </option>
              ))}
            </select>
          )}

          {/* Period segmented buttons with sliding highlight */}
          <div
            role="group"
            aria-label="Filter rentang waktu grafik"
            className="ui-well inline-flex flex-wrap sm:flex-nowrap p-0.5 rounded-xl shrink-0"
          >
            {RANGE_OPTIONS.map((opt) => {
              const isActive = rangeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectRangeMode(opt.id)}
                  aria-pressed={isActive}
                  className={`relative h-8 px-2.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId={`range-active-${uid}`}
                      transition={segTransition}
                      className="absolute inset-0 rounded-lg ui-seg-active pointer-events-none"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1">
                    {opt.id === 'custom' && (
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{opt.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Chart style toggle with sliding highlight */}
          <div
            role="group"
            aria-label="Tipe grafik"
            className="ui-well inline-flex p-0.5 rounded-xl shrink-0"
          >
            <button
              type="button"
              onClick={() => setChartType('area')}
              aria-label="Tampilan grafik area"
              aria-pressed={chartType === 'area'}
              title="Grafik Area"
              className={`relative h-8 px-2.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                chartType === 'area'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {chartType === 'area' && (
                <motion.span
                  layoutId={`chart-type-active-${uid}`}
                  transition={segTransition}
                  className="absolute inset-0 rounded-lg ui-seg-active pointer-events-none"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1">
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Area</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setChartType('bar')}
              aria-label="Tampilan grafik batang"
              aria-pressed={chartType === 'bar'}
              title="Grafik Batang"
              className={`relative h-8 px-2.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                chartType === 'bar'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {chartType === 'bar' && (
                <motion.span
                  layoutId={`chart-type-active-${uid}`}
                  transition={segTransition}
                  className="absolute inset-0 rounded-lg ui-seg-active pointer-events-none"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1">
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Batang</span>
              </span>
            </button>
          </div>

          {/* Refresh button */}
          <button
            type="button"
            onClick={() => void fetchSummary(true)}
            disabled={loading || refreshing}
            aria-label="Segarkan data statistik harian"
            title="Segarkan data"
            className="h-9 w-9 rounded-xl ui-btn ui-btn-secondary inline-flex items-center justify-center shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Collapsible Custom Date Range Filter Bar */}
      <AnimatePresence initial={false}>
        {rangeMode === 'custom' && (
          <motion.div
            key="custom-date-bar"
            initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: EASE_SETTLE }}
            className="overflow-hidden"
          >
            <div className="pt-1 pb-1 flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-t ui-divider">
              <div className="flex flex-wrap items-end gap-3 pt-3">
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                    Dari Tanggal
                  </span>
                  <input
                    type="date"
                    value={customStart}
                    max={customEnd || todayIso}
                    onChange={(e) => {
                      setCustomStart(e.target.value);
                      setCustomRangeError(null);
                    }}
                    className="h-9 px-3 rounded-xl text-xs font-mono tabular-nums ui-input"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                    Sampai Tanggal
                  </span>
                  <input
                    type="date"
                    value={customEnd}
                    min={customStart || undefined}
                    max={todayIso}
                    onChange={(e) => {
                      setCustomEnd(e.target.value);
                      setCustomRangeError(null);
                    }}
                    className="h-9 px-3 rounded-xl text-xs font-mono tabular-nums ui-input"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleApplyCustomRange}
                  disabled={loading || refreshing}
                  className={`h-9 px-4 rounded-xl text-xs font-semibold ui-btn cursor-pointer ${
                    isCustomDraftDirty ? 'ui-btn-primary' : 'ui-btn-secondary'
                  }`}
                >
                  Terapkan
                </button>
              </div>

              <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] sm:pb-2">
                {customRangeError ? (
                  <span className="text-red-500 font-sans font-medium">{customRangeError}</span>
                ) : draftCustomSpan !== null && draftCustomSpan > 0 ? (
                  <span>
                    {draftCustomSpan} hari dipilih · maks. {MAX_CUSTOM_DAYS} hari
                  </span>
                ) : (
                  <span>Pilih rentang tanggal (maks. {MAX_CUSTOM_DAYS} hari)</span>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Summary Metric Strip (flat hairline dividers, smooth crossfade on filter change) */}
      {loading && !summary ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y ui-divider animate-pulse">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-24 rounded bg-[var(--divider)]" />
              <div className="h-7 w-16 rounded bg-[var(--divider)]" />
              <div className="h-3 w-28 rounded bg-[var(--divider)]" />
            </div>
          ))}
        </div>
      ) : summary ? (
        <motion.div
          key={metricAnimKey}
          initial={prefersReducedMotion ? false : { opacity: 0.45, y: 4 }}
          animate={{ opacity: isUpdatingExisting ? 0.6 : 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: EASE_SETTLE }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 py-4 border-y ui-divider"
        >
          <div className="space-y-1">
            <div className="text-xs text-[var(--text-muted)]">
              {rangeMode === 'custom'
                ? `Pindai (${summary.days} hari kustom)`
                : `Pindai (${summary.days} hari terakhir)`}
            </div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {summary.periodScans.toLocaleString('id-ID')}
            </div>
            {trendLabel ? (
              <div
                className={`inline-flex items-center gap-1 text-[11px] font-medium ${trendLabel.tone}`}
              >
                <trendLabel.Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{trendLabel.text}</span>
              </div>
            ) : (
              <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {summary.periodViews.toLocaleString('id-ID')} kunjungan tujuan
              </div>
            )}
          </div>

          <div className="space-y-1">
            <div className="text-xs text-[var(--text-muted)]">Aktivitas Hari Ini</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--accent-readable)]">
              {summary.todayScans.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
              {summary.todayViews.toLocaleString('id-ID')} dilihat hari ini
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-[var(--text-muted)]">Rata-rata Harian</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {summary.averageDailyScans.toLocaleString('id-ID', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">pindai per hari</div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-[var(--text-muted)]">Puncak Harian</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {summary.peakDay ? summary.peakDay.scans.toLocaleString('id-ID') : '0'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              {summary.peakDay
                ? formatAxisDate(summary.peakDay.date)
                : 'Belum ada puncak pindai'}
            </div>
          </div>
        </motion.div>
      ) : null}

      {/* Main Chart Viewport */}
      {error ? (
        <div className="py-10 text-center space-y-3">
          <p className="text-sm font-semibold text-red-500">{error}</p>
          <button
            type="button"
            onClick={() => void fetchSummary(false)}
            className="btn btn-sm h-9 min-h-0 px-4 rounded-xl ui-btn ui-btn-secondary text-xs"
          >
            Coba Lagi
          </button>
        </div>
      ) : loading && !summary ? (
        <div className="h-[260px] rounded-xl bg-[var(--well-bg)]/50 animate-pulse" />
      ) : dynamicLinks.length === 0 ? (
        <div className="py-10 text-center space-y-3">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Belum ada data pemindaian harian
          </p>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
            Buat QR Code Dinamis pertama Anda di Studio. Setiap kali QR dipindai atau dibuka,
            grafik tren harian ini akan terisi otomatis secara langsung.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="btn btn-sm h-9 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs"
          >
            <span>Buat QR Dinamis di Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div
          className={`space-y-3 transition-opacity duration-200 ${
            isUpdatingExisting ? 'opacity-60' : 'opacity-100'
          }`}
        >
          {/* Interactive Legend + Active Day Readout */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => toggleSeries('scans')}
                aria-pressed={showScans}
                className={`inline-flex items-center gap-2 font-medium transition-opacity cursor-pointer ${
                  showScans
                    ? 'text-[var(--text-primary)] opacity-100'
                    : 'text-[var(--text-muted)] opacity-45'
                }`}
              >
                <span
                  className="w-3 h-1.5 rounded-sm bg-[var(--accent)]"
                  aria-hidden="true"
                />
                <span className="tabular-nums">
                  Pemindaian ({(summary?.periodScans ?? 0).toLocaleString('id-ID')})
                </span>
              </button>

              <button
                type="button"
                onClick={() => toggleSeries('views')}
                aria-pressed={showViews}
                className={`inline-flex items-center gap-2 font-medium transition-opacity cursor-pointer ${
                  showViews
                    ? 'text-[var(--text-primary)] opacity-100'
                    : 'text-[var(--text-muted)] opacity-45'
                }`}
              >
                <span className="w-3 h-1.5 rounded-sm bg-emerald-500" aria-hidden="true" />
                <span className="tabular-nums">
                  Kunjungan ({(summary?.periodViews ?? 0).toLocaleString('id-ID')})
                </span>
              </button>
            </div>

            {inspectedPoint && (
              <div className="text-[11px] sm:text-xs font-mono tabular-nums text-[var(--text-secondary)] transition-opacity duration-150">
                <span className="text-[var(--text-muted)]">
                  {isInspectedHover ? '' : summary?.peakDay ? 'Puncak · ' : 'Terbaru · '}
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {formatFullDateId(inspectedPoint.date)}
                </span>
                <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[var(--accent-readable)] font-semibold">
                  {inspectedPoint.scans.toLocaleString('id-ID')} pindai
                </span>
                <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {inspectedPoint.views.toLocaleString('id-ID')} dilihat
                </span>
              </div>
            )}
          </div>

          {/* Responsive SVG Chart Container */}
          <div
            ref={chartBoxRef}
            className="w-full relative select-none"
            onMouseLeave={() => setActiveIdx(null)}
          >
            <svg
              role="img"
              aria-label={
                summary
                  ? `Grafik pemindaian harian ${formatRangeWindowId(summary.startDate, summary.endDate)}`
                  : 'Grafik pemindaian harian'
              }
              width={chartWidth}
              height={chartHeight}
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-auto block overflow-visible"
            >
              <defs>
                <linearGradient id={`scanAreaGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
                </linearGradient>
                <linearGradient id={`viewAreaGrad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines & Y-Axis Labels */}
              {yTicks.map((tickVal, tIdx) => {
                const y = padTop + innerH - (tickVal / yMax) * innerH;
                return (
                  <g key={`ytick-${tIdx}-${tickVal}`}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartWidth - padRight}
                      y2={y}
                      stroke="var(--divider)"
                      strokeWidth={tIdx === 0 ? 1.2 : 1}
                      strokeDasharray={tIdx === 0 ? undefined : '3 4'}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="var(--text-muted)"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                    >
                      {tickVal}
                    </text>
                  </g>
                );
              })}

              {/* Animated Series Layer */}
              <AnimatePresence mode="wait">
                {chartType === 'area' ? (
                  <motion.g
                    key={`area-${chartAnimKey}`}
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: EASE_SETTLE }}
                  >
                    {showViews && viewAreaPath && (
                      <motion.path
                        d={viewAreaPath}
                        fill={`url(#viewAreaGrad-${uid})`}
                        initial={prefersReducedMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{
                          duration: prefersReducedMotion ? 0 : 0.55,
                          delay: prefersReducedMotion ? 0 : 0.14,
                          ease: EASE_SETTLE,
                        }}
                      />
                    )}
                    {showScans && scanAreaPath && (
                      <motion.path
                        d={scanAreaPath}
                        fill={`url(#scanAreaGrad-${uid})`}
                        initial={prefersReducedMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{
                          duration: prefersReducedMotion ? 0 : 0.55,
                          delay: prefersReducedMotion ? 0 : 0.12,
                          ease: EASE_SETTLE,
                        }}
                      />
                    )}
                    {showViews && viewLinePath && (
                      <motion.path
                        d={viewLinePath}
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.25 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{
                          pathLength: {
                            duration: prefersReducedMotion ? 0 : 0.72,
                            ease: EASE_SETTLE,
                          },
                          opacity: { duration: prefersReducedMotion ? 0 : 0.25 },
                        }}
                      />
                    )}
                    {showScans && scanLinePath && (
                      <motion.path
                        d={scanLinePath}
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.25 }}
                        animate={{ pathLength: 1, opacity: 1 }}
                        transition={{
                          pathLength: {
                            duration: prefersReducedMotion ? 0 : 0.68,
                            ease: EASE_SETTLE,
                          },
                          opacity: { duration: prefersReducedMotion ? 0 : 0.25 },
                        }}
                      />
                    )}

                    {/* Subtle entrance markers for non-zero points on short windows */}
                    {daily.length <= 14 &&
                      daily.map((pt, idx) => {
                        if (pt.scans === 0 && pt.views === 0) return null;
                        const dotDelay = prefersReducedMotion ? 0 : 0.26 + idx * 0.022;
                        return (
                          <g key={`static-dot-${pt.date}`}>
                            {showViews && viewPoints[idx] && pt.views > 0 && (
                              <motion.circle
                                cx={viewPoints[idx].x}
                                cy={viewPoints[idx].y}
                                r={2.8}
                                fill="#10B981"
                                stroke="var(--panel-bg)"
                                strokeWidth={1.5}
                                style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                                initial={prefersReducedMotion ? false : { scale: 0, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{
                                  duration: prefersReducedMotion ? 0 : 0.28,
                                  delay: dotDelay,
                                  ease: EASE_SETTLE,
                                }}
                              />
                            )}
                            {showScans && scanPoints[idx] && pt.scans > 0 && (
                              <motion.circle
                                cx={scanPoints[idx].x}
                                cy={scanPoints[idx].y}
                                r={3.2}
                                fill="var(--accent)"
                                stroke="var(--panel-bg)"
                                strokeWidth={1.5}
                                style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                                initial={prefersReducedMotion ? false : { scale: 0, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={{
                                  duration: prefersReducedMotion ? 0 : 0.28,
                                  delay: dotDelay,
                                  ease: EASE_SETTLE,
                                }}
                              />
                            )}
                          </g>
                        );
                      })}
                  </motion.g>
                ) : (
                  <motion.g
                    key={`bar-${chartAnimKey}`}
                    initial={prefersReducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: EASE_SETTLE }}
                  >
                    {daily.length > 0 &&
                      (() => {
                        const slotW = innerW / daily.length;
                        const activeSeriesCount = (showScans ? 1 : 0) + (showViews ? 1 : 0);
                        const maxGroupW = Math.min(28, slotW * 0.76);
                        const barGap =
                          activeSeriesCount === 2 ? Math.min(3, maxGroupW * 0.14) : 0;
                        const minBarW = daily.length > 45 ? 1.5 : 3;
                        const barW = Math.max(
                          minBarW,
                          activeSeriesCount === 2 ? (maxGroupW - barGap) / 2 : maxGroupW
                        );
                        const baseY = padTop + innerH;

                        return daily.map((pt, idx) => {
                          const centerX = padLeft + idx * slotW + slotW / 2;
                          const isHovered = activeIdx === idx;
                          const scanH =
                            pt.scans > 0 ? Math.max(4, (pt.scans / yMax) * innerH) : 2;
                          const viewH =
                            pt.views > 0 ? Math.max(4, (pt.views / yMax) * innerH) : 2;

                          const scanX =
                            activeSeriesCount === 2
                              ? centerX - barW - barGap / 2
                              : centerX - barW / 2;
                          const viewX =
                            activeSeriesCount === 2
                              ? centerX + barGap / 2
                              : centerX - barW / 2;

                          const barDelay = prefersReducedMotion
                            ? 0
                            : Math.min(0.28, idx * (daily.length > 35 ? 0.004 : 0.014));

                          return (
                            <g key={`bar-${pt.date}`}>
                              {isHovered && (
                                <rect
                                  x={padLeft + idx * slotW + 1}
                                  y={padTop}
                                  width={Math.max(4, slotW - 2)}
                                  height={innerH}
                                  rx={6}
                                  fill="var(--accent-soft)"
                                  opacity={0.55}
                                />
                              )}
                              {showScans && (
                                <motion.rect
                                  x={scanX}
                                  y={baseY - scanH}
                                  width={barW}
                                  height={scanH}
                                  rx={Math.min(4, barW / 2)}
                                  fill="var(--accent)"
                                  style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}
                                  initial={
                                    prefersReducedMotion ? false : { scaleY: 0, opacity: 0.2 }
                                  }
                                  animate={{
                                    scaleY: 1,
                                    opacity: pt.scans > 0 ? (isHovered ? 1 : 0.9) : 0.16,
                                  }}
                                  transition={{
                                    scaleY: {
                                      duration: prefersReducedMotion ? 0 : 0.48,
                                      delay: barDelay,
                                      ease: EASE_SETTLE,
                                    },
                                    opacity: { duration: prefersReducedMotion ? 0 : 0.2 },
                                  }}
                                />
                              )}
                              {showViews && (
                                <motion.rect
                                  x={viewX}
                                  y={baseY - viewH}
                                  width={barW}
                                  height={viewH}
                                  rx={Math.min(4, barW / 2)}
                                  fill="#10B981"
                                  style={{ transformBox: 'fill-box', transformOrigin: 'bottom' }}
                                  initial={
                                    prefersReducedMotion ? false : { scaleY: 0, opacity: 0.2 }
                                  }
                                  animate={{
                                    scaleY: 1,
                                    opacity: pt.views > 0 ? (isHovered ? 1 : 0.85) : 0.16,
                                  }}
                                  transition={{
                                    scaleY: {
                                      duration: prefersReducedMotion ? 0 : 0.48,
                                      delay: barDelay + (prefersReducedMotion ? 0 : 0.03),
                                      ease: EASE_SETTLE,
                                    },
                                    opacity: { duration: prefersReducedMotion ? 0 : 0.2 },
                                  }}
                                />
                              )}
                            </g>
                          );
                        });
                      })()}
                  </motion.g>
                )}
              </AnimatePresence>

              {/* Active hover vertical crosshair & focused dots (kept outside AnimatePresence for instant pointer response) */}
              {chartType === 'area' && activeIdx !== null && scanPoints[activeIdx] && (
                <g className="pointer-events-none">
                  <line
                    x1={scanPoints[activeIdx].x}
                    y1={padTop}
                    x2={scanPoints[activeIdx].x}
                    y2={padTop + innerH}
                    stroke="var(--accent)"
                    strokeOpacity="0.4"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  {showViews && viewPoints[activeIdx] && (
                    <circle
                      cx={viewPoints[activeIdx].x}
                      cy={viewPoints[activeIdx].y}
                      r={4.5}
                      fill="#10B981"
                      stroke="var(--panel-bg)"
                      strokeWidth={2}
                    />
                  )}
                  {showScans && (
                    <circle
                      cx={scanPoints[activeIdx].x}
                      cy={scanPoints[activeIdx].y}
                      r={5}
                      fill="var(--accent)"
                      stroke="var(--panel-bg)"
                      strokeWidth={2}
                    />
                  )}
                </g>
              )}

              {/* X-Axis Labels */}
              {daily.map((pt, idx) => {
                const isLast = idx === daily.length - 1;
                const shouldShow = idx % xLabelStride === 0 || isLast;
                if (!shouldShow) return null;
                if (!isLast && daily.length - 1 - idx < Math.max(1, Math.floor(xLabelStride / 2))) {
                  return null;
                }
                const x =
                  chartType === 'bar'
                    ? padLeft + (idx + 0.5) * (innerW / daily.length)
                    : scanPoints[idx]?.x ?? padLeft;
                return (
                  <text
                    key={`xlabel-${pt.date}`}
                    x={x}
                    y={chartHeight - 8}
                    textAnchor={idx === 0 ? 'start' : isLast ? 'end' : 'middle'}
                    fill={activeIdx === idx ? 'var(--text-primary)' : 'var(--text-muted)'}
                    fontWeight={activeIdx === idx ? 700 : 400}
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {formatAxisDate(pt.date)}
                  </text>
                );
              })}

              {/* Invisible interactive hit columns for pointer & keyboard inspection */}
              {daily.map((pt, idx) => {
                const colW = innerW / Math.max(1, daily.length);
                const x =
                  chartType === 'bar'
                    ? padLeft + idx * colW
                    : daily.length > 1
                      ? Math.max(padLeft, (scanPoints[idx]?.x ?? padLeft) - colW / 2)
                      : padLeft;
                return (
                  <rect
                    key={`hit-${pt.date}`}
                    x={x}
                    y={padTop}
                    width={Math.max(4, colW)}
                    height={innerH}
                    fill="transparent"
                    className="cursor-crosshair outline-none"
                    tabIndex={0}
                    role="button"
                    aria-label={`${formatFullDateId(pt.date)}: ${pt.scans} pindai, ${pt.views} dilihat`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onFocus={() => setActiveIdx(idx)}
                    onClick={() => setActiveIdx(idx)}
                  />
                );
              })}
            </svg>
          </div>

          {/* Quiet Footer Info: Device Share or Zero-Scan Hint */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t ui-divider text-[11px] text-[var(--text-muted)]">
            {hasAnyPeriodActivity && summary && summary.devices.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                <span className="font-semibold text-[var(--text-secondary)]">Perangkat:</span>
                {summary.devices.map((dev, idx) => (
                  <span key={dev.name} className="inline-flex items-center gap-1.5">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>
                      {dev.name}{' '}
                      <strong className="font-mono text-[var(--text-primary)]">
                        {dev.percent}%
                      </strong>
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              <span>
                {rangeMode === 'custom'
                  ? 'Belum ada pemindaian tercatat pada rentang tanggal yang dipilih.'
                  : `Belum ada pemindaian tercatat dalam ${summary?.days ?? Number(rangeMode)} hari terakhir. Bagikan atau uji pindai QR Dinamis Anda untuk melihat tren harian di sini.`}
              </span>
            )}
            <span className="font-mono tabular-nums">
              Total sepanjang waktu: {(summary?.totalScans ?? 0).toLocaleString('id-ID')} pindai
            </span>
          </div>
        </div>
      )}
    </motion.div>
  );
}
