import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  KeyRound,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { BUILTIN_QR_LOGOS, readAndOptimizeLogoFile } from '../data/qrLogos';
import type { AuthUser, FeatureKey, PublicSiteConfig } from '../types/barcode';
import type { FeatureAccessDecision } from '../utils/featureAccess';
import { useApiKeys, type UserApiKeyItem } from '../hooks/useApiKeys';

interface ApiDocsViewProps {
  user: AuthUser | null;
  isAuthLoading?: boolean;
  canonicalOrigin?: string;
  siteConfig?: PublicSiteConfig;
  hasFeature?: (key: FeatureKey) => boolean;
  getFeatureDecision?: (key: FeatureKey) => FeatureAccessDecision;
  onRequirePremium?: (key: FeatureKey) => void;
  onOpenAccountModal: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type PlaygroundKind = 'qr' | 'barcode';
type ApiLogoMode = 'none' | 'preset' | 'url' | 'upload';
type ApiLogoShape = 'rounded' | 'circle' | 'square';
type TutorialTab = 'sheets' | 'excel' | 'html' | 'javascript' | 'curl';
type SheetSeparator = ';' | ',';

const BARCODE_1D_TYPES: { id: string; label: string; sample: string; note: string }[] = [
  { id: 'CODE128', label: 'CODE128', sample: 'GK-2026-001', note: 'Huruf, angka & simbol (serbaguna)' },
  { id: 'EAN13', label: 'EAN13', sample: '8991234567891', note: '12–13 digit (produk retail)' },
  { id: 'EAN8', label: 'EAN8', sample: '89912348', note: '7–8 digit (kemasan kecil)' },
  { id: 'UPC', label: 'UPC', sample: '012345678905', note: '11–12 digit (retail global)' },
  { id: 'CODE39', label: 'CODE39', sample: 'INV-8842', note: 'Huruf kapital A-Z & angka' },
  { id: 'ITF14', label: 'ITF14', sample: '10012345678902', note: '13–14 digit (karton logistik)' },
  { id: 'MSI', label: 'MSI', sample: '12345678', note: 'Angka saja (gudang/rak)' },
  { id: 'codabar', label: 'Codabar', sample: 'A123456B', note: 'Perpustakaan, lab & paket' },
];

function cleanColorParam(hex: string): string {
  return hex.replace(/^#/, '').toUpperCase();
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return 'Belum pernah dipakai';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function ApiDocsView({
  user,
  isAuthLoading = false,
  canonicalOrigin,
  siteConfig,
  hasFeature,
  getFeatureDecision,
  onRequirePremium,
  onOpenAccountModal,
  onNotify,
}: ApiDocsViewProps) {
  const canApiDocsPlayground = hasFeature ? hasFeature('api_docs_playground') : true;
  const apiDocsDecision: FeatureAccessDecision = getFeatureDecision
    ? getFeatureDecision('api_docs_playground')
    : canApiDocsPlayground
      ? 'allowed'
      : 'premium_required';
  const canPersonalApiKey = hasFeature ? hasFeature('api_personal_key') : true;
  const { keys, limits, loading: loadingKeys, refreshKeys, createKey, revokeKey, revealKey } =
    useApiKeys(user);

  const isPremiumAccount = Boolean(user && (user.isPremiumActive || user.role === 'admin'));
  const apiEnabled = siteConfig ? siteConfig.apiEnabled : limits.apiEnabled;
  const apiPublicEnabled = siteConfig ? siteConfig.apiPublicEnabled : limits.apiPublicEnabled;
  const apiAllowKeyCreation = siteConfig
    ? siteConfig.apiAllowKeyCreation
    : limits.apiAllowKeyCreation;
  const publicPerMin = siteConfig ? siteConfig.apiPublicLimitPerMin : limits.publicPerMin;
  const userPerMin = siteConfig ? siteConfig.apiUserLimitPerMin : limits.userPerMin;
  const premiumPerMin = siteConfig ? siteConfig.apiPremiumLimitPerMin : limits.premiumPerMin;
  const maxKeysUser = siteConfig ? siteConfig.apiMaxKeysPerUser : 5;
  const maxKeysPremium = siteConfig ? siteConfig.apiMaxKeysPerPremium : 15;
  const currentMaxActiveKeys = user
    ? isPremiumAccount
      ? maxKeysPremium
      : maxKeysUser
    : maxKeysUser;
  const currentTierPerMin = isPremiumAccount ? premiumPerMin : userPerMin;

  const apiOrigin = useMemo(() => {
    const cleanCanonical = (canonicalOrigin || '').trim().replace(/\/+$/, '');
    if (cleanCanonical && /^https?:\/\//i.test(cleanCanonical)) {
      return cleanCanonical;
    }
    if (typeof window !== 'undefined' && window.location.origin) {
      return window.location.origin.replace(/\/+$/, '');
    }
    return 'https://gariskode.my.id';
  }, [canonicalOrigin]);

  const runtimeOrigin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin.replace(/\/+$/, '')
      : apiOrigin;

  // Interactive Playground state
  const [kind, setKind] = useState<PlaygroundKind>('qr');
  const [dataInput, setDataInput] = useState('https://gariskode.my.id');
  const [outputFormat, setOutputFormat] = useState<'png' | 'svg'>('png');
  const [qrSize, setQrSize] = useState(300);
  const [qrMargin, setQrMargin] = useState(4);
  const [qrEcc, setQrEcc] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [barcodeType, setBarcodeType] = useState('CODE128');
  const [barWidth, setBarWidth] = useState(2);
  const [barHeight, setBarHeight] = useState(96);
  const [barMargin, setBarMargin] = useState(12);
  const [displayText, setDisplayText] = useState(true);
  const [fgColor, setFgColor] = useState('#000000');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [transparentBg, setTransparentBg] = useState(false);
  const [logoMode, setLogoMode] = useState<ApiLogoMode>('none');
  const [logoPreset, setLogoPreset] = useState('whatsapp');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoFileName, setLogoFileName] = useState<string | null>(null);
  const [logoSizePct, setLogoSizePct] = useState(22);
  const [logoShape, setLogoShape] = useState<ApiLogoShape>('rounded');
  const [logoBgColor, setLogoBgColor] = useState('#FFFFFF');

  // API Key creation, reveal & testing state
  const [newKeyName, setNewKeyName] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [freshSecretKey, setFreshSecretKey] = useState<string | null>(null);
  const [freshSecretVisible, setFreshSecretVisible] = useState(true);
  const [useFreshKeyInPlayground, setUseFreshKeyInPlayground] = useState(false);
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, string>>({});
  const [visibleKeyIds, setVisibleKeyIds] = useState<Record<string, boolean>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [legacyNoticeKeyId, setLegacyNoticeKeyId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    setFreshSecretKey(null);
    setFreshSecretVisible(true);
    setUseFreshKeyInPlayground(false);
    setRevealedSecrets({});
    setVisibleKeyIds({});
    setRevealingId(null);
    setLegacyNoticeKeyId(null);
    setConfirmRevokeId(null);
  }, [user?.id]);

  // Live preview fetched directly from backend API
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewMeta, setPreviewMeta] = useState<{
    tier: string | null;
    remaining: string | null;
    limit: string | null;
  } | null>(null);

  // Tutorial tab, locale separator & copy feedback
  const [tutorialTab, setTutorialTab] = useState<TutorialTab>('sheets');
  const [sheetSep, setSheetSep] = useState<SheetSeparator>(';');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSwitchKind = (next: PlaygroundKind) => {
    setKind(next);
    if (next === 'barcode') {
      const selected = BARCODE_1D_TYPES.find((b) => b.id === barcodeType) ?? BARCODE_1D_TYPES[0];
      setDataInput(selected.sample);
    } else {
      setDataInput('https://gariskode.my.id');
    }
  };

  const handleSelectBarcodeType = (nextType: string) => {
    setBarcodeType(nextType);
    const meta = BARCODE_1D_TYPES.find((b) => b.id === nextType);
    if (meta) {
      setDataInput(meta.sample);
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      onNotify('Ukuran file logo maksimal 4 MB sebelum dioptimalkan.', 'error');
      return;
    }
    try {
      const optimized = await readAndOptimizeLogoFile(file);
      setLogoDataUrl(optimized);
      setLogoFileName(file.name);
      setLogoMode('upload');
      setQrEcc('H');
      onNotify('Logo berhasil dimuat untuk uji POST /api/qr.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat gambar logo.', 'error');
    }
  };

  const isPostLogoActive = kind === 'qr' && logoMode === 'upload' && Boolean(logoDataUrl);
  const hasActiveLogo =
    kind === 'qr' &&
    ((logoMode === 'preset' && Boolean(logoPreset)) ||
      (logoMode === 'url' && Boolean(logoUrl.trim())) ||
      isPostLogoActive);

  const playgroundQuery = useMemo(() => {
    const params = new URLSearchParams();
    params.set('data', dataInput.trim() || (kind === 'qr' ? 'https://gariskode.my.id' : 'GK-2026-001'));
    if (kind === 'barcode') {
      params.set('type', barcodeType);
      params.set('width', String(barWidth));
      params.set('height', String(barHeight));
      params.set('margin', String(barMargin));
      if (!displayText) params.set('text', '0');
    } else {
      params.set('size', String(qrSize));
      params.set('margin', String(qrMargin));
      if (hasActiveLogo && qrEcc !== 'H') {
        params.set('ecc', qrEcc);
      } else if (!hasActiveLogo && qrEcc !== 'M') {
        params.set('ecc', qrEcc);
      }
      if (logoMode === 'preset' && logoPreset) {
        params.set('logoPreset', logoPreset);
        if (logoSizePct !== 22) params.set('logoSize', String(logoSizePct));
        if (logoShape !== 'rounded') params.set('logoShape', logoShape);
        if (cleanColorParam(logoBgColor) !== cleanColorParam(transparentBg ? '#FFFFFF' : bgColor)) {
          params.set('logoBg', cleanColorParam(logoBgColor));
        }
      } else if (logoMode === 'url' && logoUrl.trim()) {
        params.set('logo', logoUrl.trim());
        if (logoSizePct !== 22) params.set('logoSize', String(logoSizePct));
        if (logoShape !== 'rounded') params.set('logoShape', logoShape);
        if (cleanColorParam(logoBgColor) !== cleanColorParam(transparentBg ? '#FFFFFF' : bgColor)) {
          params.set('logoBg', cleanColorParam(logoBgColor));
        }
      }
    }
    params.set('format', outputFormat);
    if (cleanColorParam(fgColor) !== '000000') {
      params.set('fg', cleanColorParam(fgColor));
    }
    if (transparentBg) {
      params.set('transparent', '1');
    } else if (cleanColorParam(bgColor) !== 'FFFFFF') {
      params.set('bg', cleanColorParam(bgColor));
    }
    return params.toString();
  }, [
    barHeight,
    barMargin,
    barWidth,
    barcodeType,
    bgColor,
    dataInput,
    displayText,
    fgColor,
    hasActiveLogo,
    kind,
    logoBgColor,
    logoMode,
    logoPreset,
    logoShape,
    logoSizePct,
    logoUrl,
    outputFormat,
    qrEcc,
    qrMargin,
    qrSize,
    transparentBg,
  ]);

  const endpointPath = kind === 'qr' ? '/api/qr' : '/api/barcode';
  const publicShareUrl = `${apiOrigin}${endpointPath}?${playgroundQuery}${
    useFreshKeyInPlayground && freshSecretKey
      ? `&key=${encodeURIComponent(freshSecretKey)}`
      : ''
  }`;
  const runtimeFetchUrl = `${runtimeOrigin}${endpointPath}?${playgroundQuery}`;
  const runtimePostUrl = `${runtimeOrigin}/api/qr`;

  // Fetch live image directly from the running backend API
  useEffect(() => {
    const controller = new AbortController();
    let activeObjectUrl: string | null = null;
    const timer = window.setTimeout(async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const headers: Record<string, string> = {};
        if (useFreshKeyInPlayground && freshSecretKey) {
          headers['X-API-Key'] = freshSecretKey;
        }
        let resp: Response;
        if (isPostLogoActive && logoDataUrl) {
          headers['Content-Type'] = 'application/json';
          resp = await fetch(runtimePostUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              data: dataInput.trim() || 'https://gariskode.my.id',
              format: outputFormat,
              size: qrSize,
              margin: qrMargin,
              ecc: qrEcc,
              fg: cleanColorParam(fgColor),
              bg: cleanColorParam(bgColor),
              transparent: transparentBg,
              logoDataUrl,
              logoSize: logoSizePct,
              logoShape,
              logoBg: cleanColorParam(logoBgColor),
            }),
            signal: controller.signal,
          });
        } else {
          resp = await fetch(runtimeFetchUrl, {
            headers,
            signal: controller.signal,
          });
        }
        const tier = resp.headers.get('x-gariskode-tier');
        const remaining = resp.headers.get('x-ratelimit-remaining');
        const limit = resp.headers.get('x-ratelimit-limit');
        setPreviewMeta({ tier, remaining, limit });

        if (!resp.ok) {
          const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
          setPreviewError(errBody.error || `Gagal memuat gambar (HTTP ${resp.status}).`);
          setPreviewObjectUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          return;
        }

        const blob = await resp.blob();
        activeObjectUrl = URL.createObjectURL(blob);
        setPreviewObjectUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return activeObjectUrl;
        });
        if (useFreshKeyInPlayground && freshSecretKey) {
          void refreshKeys();
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setPreviewError('Tidak dapat terhubung ke endpoint API saat ini.');
      } finally {
        setPreviewLoading(false);
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [
    bgColor,
    dataInput,
    fgColor,
    freshSecretKey,
    isPostLogoActive,
    logoBgColor,
    logoDataUrl,
    logoShape,
    logoSizePct,
    outputFormat,
    qrEcc,
    qrMargin,
    qrSize,
    refreshKeys,
    runtimeFetchUrl,
    runtimePostUrl,
    transparentBg,
    useFreshKeyInPlayground,
  ]);

  const copyText = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify(`${label} berhasil disalin.`, 'success');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      onNotify('Gagal menyalin ke clipboard.', 'error');
    }
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPersonalApiKey) {
      onRequirePremium?.('api_personal_key');
      return;
    }
    setCreatingKey(true);
    const res = await createKey(newKeyName);
    setCreatingKey(false);
    if (!res.ok || !res.secretKey) {
      onNotify(res.error || 'Gagal membuat API Key.', 'error');
      return;
    }
    const createdSecret = res.secretKey;
    if (res.key?.id) {
      setRevealedSecrets((prev) => ({ ...prev, [res.key!.id]: createdSecret }));
    }
    setFreshSecretKey(createdSecret);
    setFreshSecretVisible(true);
    setNewKeyName('');
    onNotify('API Key berhasil dibuat! Anda dapat melihat atau menyalinnya kapan saja.', 'success');
  };

  const handleToggleRevealKey = async (item: UserApiKeyItem) => {
    if (visibleKeyIds[item.id]) {
      setVisibleKeyIds((prev) => ({ ...prev, [item.id]: false }));
      return;
    }
    if (revealedSecrets[item.id]) {
      setVisibleKeyIds((prev) => ({ ...prev, [item.id]: true }));
      return;
    }
    if (item.canReveal === false) {
      setLegacyNoticeKeyId((prev) => (prev === item.id ? null : item.id));
      onNotify(
        'API Key lama ini dibuat sebelum fitur lihat ulang aktif. Buat API Key baru agar dapat dilihat kapan saja.',
        'error'
      );
      return;
    }
    setLegacyNoticeKeyId(null);
    setRevealingId(item.id);
    const res = await revealKey(item.id);
    setRevealingId(null);
    if (!res.ok || !res.secretKey) {
      if (res.error?.includes('lama')) {
        setLegacyNoticeKeyId(item.id);
      }
      onNotify(res.error || 'Gagal membuka API Key.', 'error');
      return;
    }
    setRevealedSecrets((prev) => ({ ...prev, [item.id]: res.secretKey! }));
    setVisibleKeyIds((prev) => ({ ...prev, [item.id]: true }));
  };

  const handleRevokeKey = async (id: string) => {
    setRevokingId(id);
    const res = await revokeKey(id);
    setRevokingId(null);
    setConfirmRevokeId(null);
    if (!res.ok) {
      onNotify(res.error || 'Gagal mencabut API Key.', 'error');
      return;
    }
    setRevealedSecrets((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setVisibleKeyIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onNotify('API Key berhasil dicabut.', 'success');
  };

  const sampleKeyPlaceholder = freshSecretKey || 'gk_live_MASUKKAN_API_KEY_ANDA';
  const safeQrSample = encodeURIComponent('https://gariskode.my.id');

  const snippets = useMemo(() => {
    const sep = sheetSep;
    const keyQueryPart = !apiPublicEnabled || freshSecretKey ? `&key=${sampleKeyPlaceholder}` : '';

    // Universal 1-argument =IMAGE(...) formulas work in BOTH Indonesian (;) and English (,) locales!
    const sheetsQrSimple = `=IMAGE("${apiOrigin}/api/qr.png?size=300${keyQueryPart}&data=" & ENCODEURL(A2))`;
    const sheetsQrSafe = `=IF(A2=""${sep} ""${sep} IMAGE("${apiOrigin}/api/qr.png?size=300${keyQueryPart}&data=" & ENCODEURL(A2)))`;
    const sheetsQrLogo = `=IMAGE("${apiOrigin}/api/qr.png?size=360&logoShape=rounded&logoSize=22${keyQueryPart}&logo=" & ENCODEURL("https://domain-anda.com/logo.png") & "&data=" & ENCODEURL(A2))`;
    const sheetsBarcodeCode128 = `=IMAGE("${apiOrigin}/api/barcode.png?type=CODE128&height=90${keyQueryPart}&data=" & ENCODEURL(A2))`;
    const sheetsBarcodeEan13 = `=IF(A2=""${sep} ""${sep} IMAGE("${apiOrigin}/api/barcode.png?type=EAN13&height=90${keyQueryPart}&data=" & ENCODEURL(A2)))`;

    const excelQrPublic = `=IMAGE("${apiOrigin}/api/qr.png?size=300&data=" & ENCODEURL(A2))`;
    const excelQrLogo = `=IMAGE("${apiOrigin}/api/qr.png?size=360&logoShape=circle&logoSize=22&logo=" & ENCODEURL("https://domain-anda.com/logo.png") & "&data=" & ENCODEURL(A2))`;
    const excelQrKeyed = `=IMAGE("${apiOrigin}/api/qr.png?size=300&key=${sampleKeyPlaceholder}&data=" & ENCODEURL(A2))`;
    const excelBarcode = `=IMAGE("${apiOrigin}/api/barcode.png?type=CODE128&height=90&data=" & ENCODEURL(A2))`;

    const htmlCode = `<!-- 1. QR Code Publik dengan Logo Preset (PNG atau SVG) -->
<img
  src="${apiOrigin}/api/qr?data=${safeQrSample}&size=280&logoPreset=store&logoShape=rounded&format=svg"
  alt="QR Code GarisKode"
  width="280"
  height="280"
  loading="lazy"
/>

<!-- 2. QR Code dengan Custom Logo URL (PNG/JPG, WebP untuk SVG) -->
<img
  src="${apiOrigin}/api/qr.png?data=${safeQrSample}&size=360&logo=${encodeURIComponent('https://domain-anda.com/logo.png')}&logoSize=22&logoShape=circle"
  alt="QR Code Custom Logo"
  width="360"
  height="360"
  loading="lazy"
/>

<!-- 3. Barcode 1D (CODE128 / EAN13) -->
<img
  src="${apiOrigin}/api/barcode?type=CODE128&data=INV-2026-001&height=96&width=2&format=svg"
  alt="Barcode Produk"
  loading="lazy"
/>`;

    const htmlUploadFormCode = `<!-- Simpan sebagai qr-upload.html dan buka langsung di browser -->
<form id="qr-form">
  <input id="qr-data" type="text" value="https://gariskode.my.id" required placeholder="URL / Teks QR" />
  <input id="qr-logo" type="file" accept="image/png,image/jpeg,image/webp" required />
  <select id="qr-shape">
    <option value="rounded">Rounded</option>
    <option value="circle">Circle</option>
    <option value="square">Square</option>
  </select>
  <button type="submit">Buat QR + Logo</button>
</form>

<img id="qr-hasil" alt="Hasil QR Code" width="320" height="320" />

<script>
document.getElementById('qr-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const file = document.getElementById('qr-logo').files[0];
  const form = new FormData();
  form.append('data', document.getElementById('qr-data').value);
  form.append('format', 'png');
  form.append('size', '400');
  form.append('logoShape', document.getElementById('qr-shape').value);
  form.append('logoSize', '22');
  form.append('logoBg', 'FFFFFF');
  if (file) form.append('logo', file); // File PNG/JPG/WebP maks 300 KB

  const resp = await fetch('${apiOrigin}/api/qr', {
    method: 'POST',
    // Opsional: tambahkan header X-API-Key jika memakai API Key
    body: form,
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    alert(err.error || 'Gagal membuat QR Code');
    return;
  }
  const blob = await resp.blob();
  document.getElementById('qr-hasil').src = URL.createObjectURL(blob);
});
</script>`;

    const jsCode = `// Cara 1: URL GET Publik (Support logoPreset & logo URL)
function buatUrlQr(teks, opsi = {}) {
  const params = new URLSearchParams({
    data: teks,
    format: opsi.format || 'png',
    size: String(opsi.size || 300),
    fg: opsi.fg || '000000',
    bg: opsi.bg || 'FFFFFF',
    ecc: opsi.ecc || (opsi.logo || opsi.logoPreset ? 'H' : 'M'),
  });
  if (opsi.logoPreset) params.set('logoPreset', opsi.logoPreset);
  if (opsi.logo) params.set('logo', opsi.logo);
  if (opsi.logoSize) params.set('logoSize', String(opsi.logoSize));
  if (opsi.logoShape) params.set('logoShape', opsi.logoShape);
  return \`${apiOrigin}/api/qr?\${params.toString()}\`;
}

document.getElementById('qr-img').src = buatUrlQr('https://toko-anda.com/order/1042', {
  logo: 'https://toko-anda.com/logo.png',
  logoShape: 'rounded',
});`;

    const jsUploadFormDataCode = `// Cara 2: Upload File Logo langsung via FormData (multipart/form-data)
async function buatQrUploadLogo(teks, fileLogo, opsi = {}) {
  const form = new FormData();
  form.append('data', teks);
  form.append('format', opsi.format || 'png');
  form.append('size', String(opsi.size || 400));
  form.append('logoShape', opsi.logoShape || 'rounded'); // rounded | circle | square
  form.append('logoSize', String(opsi.logoSize || 22));  // 12 - 28 (%)
  form.append('logoBg', opsi.logoBg || 'FFFFFF');
  form.append('logo', fileLogo); // File PNG, JPG, atau WebP (maks 300 KB)

  const resp = await fetch('${apiOrigin}/api/qr', {
    method: 'POST',
    headers: {
      'X-API-Key': '${sampleKeyPlaceholder}', // Opsional jika mode publik aktif
    },
    body: form, // Jangan set Content-Type manual saat pakai FormData
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error || \`HTTP \${resp.status}\`);
  }
  return URL.createObjectURL(await resp.blob());
}

// Contoh dihubungkan ke <input type="file" id="logo-input" />
document.getElementById('logo-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  document.getElementById('qr-img').src = await buatQrUploadLogo('https://toko-anda.com', file);
});`;

    const jsBase64Code = `// Cara 3: Resize otomatis di browser + POST JSON (logoDataUrl)
async function fileKeDataUrlRingkas(file, maxSide = 256) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

async function buatQrDenganLogoBase64(teks, fileLogo) {
  const logoDataUrl = await fileKeDataUrlRingkas(fileLogo);
  const resp = await fetch('${apiOrigin}/api/qr', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': '${sampleKeyPlaceholder}',
    },
    body: JSON.stringify({
      data: teks,
      format: 'png',
      size: 400,
      logoDataUrl, // data:image/png;base64,... (maks 300 KB)
      logoSize: 22,
      logoShape: 'rounded',
      logoBg: 'FFFFFF',
    }),
  });
  if (!resp.ok) throw new Error((await resp.json().catch(() => ({}))).error || \`HTTP \${resp.status}\`);
  return URL.createObjectURL(await resp.blob());
}`;

    const curlCode = `# 1. Upload file logo lokal langsung (multipart/form-data, PNG/JPG maks 300 KB)
curl -X POST "${apiOrigin}/api/qr" \\
  -H "X-API-Key: ${sampleKeyPlaceholder}" \\
  -F "data=https://gariskode.my.id" \\
  -F "format=png" \\
  -F "size=400" \\
  -F "logoShape=rounded" \\
  -F "logoSize=22" \\
  -F "logoBg=FFFFFF" \\
  -F "logo=@logo.png" \\
  -o qrcode-custom-logo.png

# 2. Unduh QR Code PNG dengan Logo Preset bawaan
curl -L "${apiOrigin}/api/qr?data=https://gariskode.my.id&size=400&logoPreset=whatsapp&format=png" -o qrcode-wa.png

# 3. Unduh QR Code PNG dengan Custom Logo URL (PNG/JPG)
curl -L "${apiOrigin}/api/qr.png?data=https://gariskode.my.id&size=400&logo=https://domain-anda.com/logo.png&logoShape=circle" -o qrcode-logo.png

# 4. Kirim Logo Base64 lewat POST JSON
curl -X POST "${apiOrigin}/api/qr" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${sampleKeyPlaceholder}" \\
  -d '{"data":"https://gariskode.my.id","size":400,"format":"png","logoDataUrl":"data:image/png;base64,iVBORw0K..."}' \\
  -o qrcode-post.png

# 5. Unduh Barcode 1D SVG dengan API Key pribadi
curl -L -H "X-API-Key: ${sampleKeyPlaceholder}" \\
  "${apiOrigin}/api/barcode?type=CODE128&data=GK-2026-001&height=100&format=svg" \\
  -o barcode.svg`;

    return {
      excelQrPublic,
      excelQrLogo,
      excelQrKeyed,
      excelBarcode,
      sheetsQrSimple,
      sheetsQrSafe,
      sheetsQrLogo,
      sheetsBarcodeCode128,
      sheetsBarcodeEan13,
      htmlCode,
      htmlUploadFormCode,
      jsCode,
      jsUploadFormDataCode,
      jsBase64Code,
      curlCode,
    };
  }, [apiOrigin, apiPublicEnabled, freshSecretKey, safeQrSample, sampleKeyPlaceholder, sheetSep]);

  const totalUserRequests = keys.reduce((sum, item) => sum + item.requestCount, 0);

  if (isAuthLoading) {
    return (
      <section className="max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6 animate-pulse">
        <div className="ui-panel rounded-2xl p-6 space-y-3">
          <div className="h-4 w-48 rounded bg-[var(--well-bg)]" />
          <div className="h-7 w-80 max-w-full rounded bg-[var(--well-bg)]" />
          <div className="h-4 w-full max-w-xl rounded bg-[var(--well-bg)]" />
        </div>
        <div className="ui-panel rounded-2xl h-72 bg-[var(--well-bg)]/50" />
      </section>
    );
  }

  if (!canApiDocsPlayground) {
    return (
      <section className="max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="ui-panel rounded-2xl p-6 sm:p-8 max-w-xl mx-auto text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
            {apiDocsDecision === 'login_required'
              ? 'Dokumentasi & Playground API memerlukan login akun'
              : 'Dokumentasi & Playground API khusus paket Premium'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            {apiDocsDecision === 'login_required'
              ? 'Masuk atau daftar akun gratis untuk mengakses dokumentasi endpoint REST API, formula Excel/Google Sheets, dan API Key.'
              : 'Aktifkan paket Premium untuk mengakses dokumentasi lengkap REST API, playground uji endpoint, dan kunci API.'}
          </p>
          {onRequirePremium && (
            <button
              type="button"
              onClick={() => onRequirePremium('api_docs_playground')}
              className="btn btn-sm h-10 min-h-0 px-5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
            >
              {apiDocsDecision === 'login_required' ? (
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
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      {/* Header + Base URL */}
      <div className="ui-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent-readable)]">
              <Code2 className="w-4 h-4" aria-hidden="true" />
              <span>GarisKode Developer &amp; Public API</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
              API Generator QR Code &amp; Barcode 1D
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              Buat gambar QR Code dan Barcode 1D (PNG atau SVG) langsung lewat URL untuk
              Microsoft Excel, Google Sheets, HTML, JavaScript, maupun backend aplikasi Anda.
              Tersedia mode publik gratis dan mode API Key pengguna dengan kuota lebih tinggi.
            </p>
          </div>

          <div className="ui-well rounded-xl p-3 sm:p-3.5 shrink-0 lg:min-w-[300px]">
            <div className="text-[11px] font-semibold text-[var(--text-muted)] mb-1">
              Base URL Endpoint
            </div>
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono text-xs sm:text-[13px] font-semibold text-[var(--text-primary)] truncate">
                {apiOrigin}/api
              </code>
              <button
                type="button"
                onClick={() => void copyText('base-url', `${apiOrigin}/api`, 'Base URL')}
                className="btn btn-xs h-7 min-h-0 px-2.5 rounded-lg ui-btn ui-btn-secondary shrink-0"
              >
                {copiedId === 'base-url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Salin</span>
              </button>
            </div>
          </div>
        </div>

        {/* Admin API Status Alerts */}
        {!apiEnabled && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-red-500"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-bold">Layanan API Sedang Dinonaktifkan oleh Administrator</div>
              <p className="mt-0.5 opacity-90">
                Endpoint <code className="font-mono">/api/qr</code>,{' '}
                <code className="font-mono">/api/barcode</code>, dan pembuatan API Key baru
                sementara ditutup. Hubungi admin atau aktifkan kembali di Panel Admin &gt; Pengaturan API.
              </p>
            </div>
          </div>
        )}

        {apiEnabled && !apiPublicEnabled && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-600 dark:text-amber-400"
          >
            <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-bold">Mode API Publik Dinonaktifkan — Wajib Menggunakan API Key</div>
              <p className="mt-0.5 opacity-90">
                Administrator mewajibkan API Key pribadi untuk mengakses endpoint API. Masuk akun dan
                buat API Key di bawah, lalu sertakan lewat parameter{' '}
                <code className="font-mono">&amp;key=...</code> atau header{' '}
                <code className="font-mono">X-API-Key</code>.
              </p>
            </div>
          </div>
        )}

        {/* Tier Comparison Strip */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="ui-well rounded-xl p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <Globe className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                Publik (Tanpa Kunci)
              </span>
              <span className="font-mono text-[11px] font-semibold text-[var(--accent-readable)]">
                {apiEnabled && apiPublicEnabled ? `${publicPerMin} req/mnt` : 'Nonaktif'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {apiEnabled && apiPublicEnabled
                ? 'Langsung pakai di Google Sheets, Excel, atau HTML tanpa daftar. QR maks 1000px · Barcode maks 240px.'
                : 'Saat ini mode publik dinonaktifkan oleh admin. Gunakan API Key akun Anda.'}
            </p>
          </div>

          <div className="ui-well rounded-xl p-3.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <KeyRound className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                API Key Pengguna (Gratis)
              </span>
              <span className="font-mono text-[11px] font-semibold text-[var(--accent-readable)]">
                {apiEnabled ? `${userPerMin} req/mnt` : 'Nonaktif'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Buat hingga {maxKeysUser} kunci pribadi + statistik hit. QR maks 1500px · Barcode maks 320px.
            </p>
          </div>

          <div className="ui-well rounded-xl p-3.5 space-y-1 border border-[var(--accent)]/25">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                <Zap className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                API Key Premium
              </span>
              <span className="font-mono text-[11px] font-semibold text-[var(--accent-readable)]">
                {apiEnabled ? `${premiumPerMin} req/mnt` : 'Nonaktif'}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Hingga {maxKeysPremium} kunci aktif &amp; resolusi tinggi sampai QR 2048px · Barcode 400px.
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Live API Playground */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 ui-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Uji Coba API Langsung (Playground)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Atur parameter di bawah untuk melihat hasil nyata langsung dari server API.
              </p>
            </div>
            <div className="inline-flex p-1 rounded-xl ui-well gap-1">
              <button
                type="button"
                onClick={() => handleSwitchKind('qr')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  kind === 'qr'
                    ? 'ui-mode-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                <span>QR Code</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchKind('barcode')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  kind === 'barcode'
                    ? 'ui-mode-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Barcode className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Barcode 1D</span>
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="api-playground-data"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
              >
                Data / Isi Kode (<code className="font-mono">data</code>)
              </label>
              <input
                id="api-playground-data"
                type="text"
                value={dataInput}
                onChange={(e) => setDataInput(e.target.value)}
                placeholder={kind === 'qr' ? 'https://gariskode.my.id' : 'GK-2026-001'}
                className="w-full h-10 px-3 rounded-xl text-sm ui-input font-mono"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Format (<code className="font-mono">format</code>)
                </label>
                <select
                  value={outputFormat}
                  onChange={(e) => setOutputFormat(e.target.value as 'png' | 'svg')}
                  className="w-full h-9 px-2.5 rounded-xl text-xs ui-input font-semibold"
                >
                  <option value="png">PNG (Excel &amp; Web)</option>
                  <option value="svg">SVG (Vektor Web)</option>
                </select>
              </div>

              {kind === 'qr' ? (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      Ukuran (<code className="font-mono">size</code>)
                    </label>
                    <input
                      type="number"
                      min={64}
                      max={1000}
                      step={20}
                      value={qrSize}
                      onChange={(e) =>
                        setQrSize(Math.max(64, Math.min(1000, Number(e.target.value) || 300)))
                      }
                      className="w-full h-9 px-2.5 rounded-xl text-xs ui-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      Margin (<code className="font-mono">margin</code>)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={12}
                      value={qrMargin}
                      onChange={(e) =>
                        setQrMargin(Math.max(0, Math.min(12, Number(e.target.value) || 0)))
                      }
                      className="w-full h-9 px-2.5 rounded-xl text-xs ui-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      Koreksi (<code className="font-mono">ecc</code>)
                    </label>
                    <select
                      value={qrEcc}
                      onChange={(e) => setQrEcc(e.target.value as 'L' | 'M' | 'Q' | 'H')}
                      className="w-full h-9 px-2.5 rounded-xl text-xs ui-input font-semibold"
                    >
                      <option value="L">L (7%)</option>
                      <option value="M">M (15%)</option>
                      <option value="Q">Q (25%)</option>
                      <option value="H">H (30%)</option>
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      Tipe (<code className="font-mono">type</code>)
                    </label>
                    <select
                      value={barcodeType}
                      onChange={(e) => handleSelectBarcodeType(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-xl text-xs ui-input font-semibold"
                    >
                      {BARCODE_1D_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      Tinggi (<code className="font-mono">height</code>)
                    </label>
                    <input
                      type="number"
                      min={32}
                      max={240}
                      value={barHeight}
                      onChange={(e) =>
                        setBarHeight(Math.max(32, Math.min(240, Number(e.target.value) || 96)))
                      }
                      className="w-full h-9 px-2.5 rounded-xl text-xs ui-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                      Lebar Bar (<code className="font-mono">width</code>)
                    </label>
                    <select
                      value={barWidth}
                      onChange={(e) => setBarWidth(Number(e.target.value) || 2)}
                      className="w-full h-9 px-2.5 rounded-xl text-xs ui-input font-mono"
                    >
                      {[1, 2, 3, 4, 5].map((w) => (
                        <option key={w} value={w}>
                          {w}px
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Warna Kode (<code className="font-mono">fg</code>)
                </label>
                <div className="flex items-center gap-2 h-9 px-2 rounded-xl ui-input">
                  <input
                    type="color"
                    value={fgColor}
                    onChange={(e) => setFgColor(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-[var(--text-primary)]">
                    {cleanColorParam(fgColor)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                  Warna Latar (<code className="font-mono">bg</code>)
                </label>
                <div className="flex items-center gap-2 h-9 px-2 rounded-xl ui-input">
                  <input
                    type="color"
                    value={bgColor}
                    disabled={transparentBg}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0 disabled:opacity-40"
                  />
                  <span className="font-mono text-xs text-[var(--text-primary)]">
                    {transparentBg ? 'TRANSPARAN' : cleanColorParam(bgColor)}
                  </span>
                </div>
              </div>

              <label className="flex items-center gap-2 h-9 px-3 rounded-xl ui-well cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={transparentBg}
                  onChange={(e) => setTransparentBg(e.target.checked)}
                  className="checkbox checkbox-xs checkbox-primary"
                />
                <span className="text-xs font-medium text-[var(--text-primary)]">Transparan</span>
              </label>

              {kind === 'barcode' ? (
                <label className="flex items-center gap-2 h-9 px-3 rounded-xl ui-well cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={displayText}
                    onChange={(e) => setDisplayText(e.target.checked)}
                    className="checkbox checkbox-xs checkbox-primary"
                  />
                  <span className="text-xs font-medium text-[var(--text-primary)]">Teks Bawah</span>
                </label>
              ) : (
                <div />
              )}
            </div>

            {kind === 'qr' && (
              <div className="ui-well rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    Custom Logo Tengah (<code className="font-mono text-[var(--accent-readable)]">logo</code> / <code className="font-mono text-[var(--accent-readable)]">logoPreset</code>)
                  </span>
                  <div className="inline-flex flex-wrap gap-1 p-0.5 rounded-lg bg-[var(--input-bg)] border ui-divider">
                    {(
                      [
                        { id: 'none', label: 'Tanpa Logo' },
                        { id: 'preset', label: 'Preset Ikon' },
                        { id: 'url', label: 'URL Logo' },
                        { id: 'upload', label: 'Upload (POST)' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setLogoMode(opt.id);
                          if (opt.id !== 'none') setQrEcc('H');
                        }}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-all ${
                          logoMode === opt.id
                            ? 'ui-mode-active'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {logoMode === 'preset' && (
                  <div className="flex flex-wrap gap-1.5">
                    {BUILTIN_QR_LOGOS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLogoPreset(item.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all border ${
                          logoPreset === item.id
                            ? 'ui-mode-active border-transparent'
                            : 'bg-[var(--input-bg)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                {logoMode === 'url' && (
                  <div className="space-y-1">
                    <input
                      type="url"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      placeholder="https://domain-anda.com/logo.png (PNG/JPG, maks 512 KB)"
                      className="w-full h-9 px-3 rounded-xl text-xs ui-input font-mono"
                    />
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Mendukung URL publik PNG/JPG untuk output PNG &amp; SVG (WebP didukung khusus pada <code className="font-mono">format=svg</code>).
                    </p>
                  </div>
                )}

                {logoMode === 'upload' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn btn-xs h-8 min-h-0 px-3 rounded-lg ui-btn ui-btn-secondary cursor-pointer">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{logoDataUrl ? 'Ganti Logo' : 'Pilih File Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="sr-only"
                        onChange={(e) => void handleLogoFileChange(e)}
                      />
                    </label>
                    {logoDataUrl ? (
                      <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[var(--input-bg)] border ui-divider text-[11px] text-[var(--text-primary)]">
                        <img
                          src={logoDataUrl}
                          alt="Logo terpilih"
                          className="w-5 h-5 rounded object-contain bg-white"
                        />
                        <span className="max-w-[160px] truncate">{logoFileName || 'logo.png'}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setLogoDataUrl(null);
                            setLogoFileName(null);
                          }}
                          aria-label="Hapus logo"
                          className="text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Otomatis dikirim sebagai <code className="font-mono">logoDataUrl</code> via <code className="font-mono">POST /api/qr</code>.
                      </span>
                    )}
                  </div>
                )}

                {logoMode !== 'none' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        Bentuk (<code className="font-mono">logoShape</code>)
                      </label>
                      <select
                        value={logoShape}
                        onChange={(e) => setLogoShape(e.target.value as ApiLogoShape)}
                        className="w-full h-8 px-2 rounded-lg text-xs ui-input font-semibold"
                      >
                        <option value="rounded">Rounded</option>
                        <option value="circle">Lingkaran (Circle)</option>
                        <option value="square">Kotak (Square)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        Ukuran (<code className="font-mono">logoSize</code>: {logoSizePct}%)
                      </label>
                      <input
                        type="range"
                        min={12}
                        max={28}
                        value={logoSizePct}
                        onChange={(e) => setLogoSizePct(Number(e.target.value))}
                        className="range range-xs range-primary w-full mt-1"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-muted)] mb-1">
                        Latar Logo (<code className="font-mono">logoBg</code>)
                      </label>
                      <div className="flex items-center gap-2 h-8 px-2 rounded-lg ui-input">
                        <input
                          type="color"
                          value={logoBgColor}
                          onChange={(e) => setLogoBgColor(e.target.value)}
                          className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                        />
                        <span className="font-mono text-[11px] text-[var(--text-primary)]">
                          {cleanColorParam(logoBgColor)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {kind === 'barcode' && (
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span>Margin (px):</span>
                <input
                  type="range"
                  min={0}
                  max={36}
                  value={barMargin}
                  onChange={(e) => setBarMargin(Number(e.target.value))}
                  className="range range-xs range-primary max-w-[140px]"
                />
                <span className="font-mono font-semibold text-[var(--text-primary)]">{barMargin}</span>
                <span className="ml-auto hidden sm:inline">
                  {BARCODE_1D_TYPES.find((t) => t.id === barcodeType)?.note}
                </span>
              </div>
            )}

            {freshSecretKey && (
              <label className="flex items-center gap-2.5 p-2.5 rounded-xl ui-well cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={useFreshKeyInPlayground}
                  onChange={(e) => setUseFreshKeyInPlayground(e.target.checked)}
                  className="checkbox checkbox-xs checkbox-primary"
                />
                <span className="text-xs text-[var(--text-primary)]">
                  Uji dengan API Key yang baru dibuat (melacak kuota &amp; hit Anda)
                </span>
              </label>
            )}

            {/* Generated Endpoint URL box */}
            <div className="ui-well rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                  {isPostLogoActive
                    ? 'Endpoint API Upload Logo (POST JSON)'
                    : 'URL API Siap Pakai (GET)'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        'playground-url',
                        isPostLogoActive ? `${apiOrigin}/api/qr` : publicShareUrl,
                        isPostLogoActive ? 'Endpoint POST' : 'URL API'
                      )
                    }
                    className="btn btn-xs h-7 min-h-0 px-2.5 rounded-lg ui-btn ui-btn-primary"
                  >
                    {copiedId === 'playground-url' ? (
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{isPostLogoActive ? 'Salin Endpoint' : 'Salin URL'}</span>
                  </button>
                  {!isPostLogoActive && (
                    <a
                      href={runtimeFetchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-xs h-7 min-h-0 px-2.5 rounded-lg ui-btn ui-btn-secondary"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Buka</span>
                    </a>
                  )}
                </div>
              </div>
              <div className="font-mono text-[11px] sm:text-xs text-[var(--text-primary)] break-all leading-relaxed select-all">
                {isPostLogoActive
                  ? `POST ${apiOrigin}/api/qr  { data, format: "${outputFormat}", size: ${qrSize}, ecc: "${qrEcc}", logoDataUrl: "data:image/png;base64,...", logoSize: ${logoSizePct}, logoShape: "${logoShape}", logoBg: "${cleanColorParam(logoBgColor)}" }`
                  : publicShareUrl}
              </div>
            </div>
          </div>
        </div>

        {/* Live Rendered Output Preview */}
        <div className="lg:col-span-5 ui-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Pratinjau Respons API
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Diambil langsung dari <code className="font-mono">{endpointPath}</code>
              </p>
            </div>
            <span className="font-mono text-[11px] font-semibold px-2.5 py-1 rounded-lg ui-well text-[var(--accent-readable)] uppercase">
              {outputFormat}
            </span>
          </div>

          <div
            className="min-h-[240px] rounded-xl border border-dashed ui-divider flex items-center justify-center p-5 relative overflow-hidden"
            style={{
              backgroundImage: transparentBg
                ? 'linear-gradient(45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.16) 75%)'
                : undefined,
              backgroundSize: transparentBg ? '16px 16px' : undefined,
              backgroundPosition: transparentBg ? '0 0, 0 8px, 8px -8px, -8px 0px' : undefined,
            }}
          >
            {previewLoading && !previewObjectUrl ? (
              <div className="flex flex-col items-center gap-2 text-xs text-[var(--text-muted)]">
                <RefreshCw className="w-5 h-5 animate-spin text-[var(--accent)]" aria-hidden="true" />
                <span>Menghasilkan gambar...</span>
              </div>
            ) : previewError ? (
              <div className="flex flex-col items-center text-center gap-2 max-w-xs">
                <AlertCircle className="w-6 h-6 text-red-500" aria-hidden="true" />
                <p className="text-xs font-medium text-red-500 leading-relaxed">{previewError}</p>
              </div>
            ) : previewObjectUrl ? (
              <img
                src={previewObjectUrl}
                alt={`Pratinjau ${kind === 'qr' ? 'QR Code' : 'Barcode 1D'} dari API`}
                className="max-w-full max-h-[240px] object-contain rounded-lg shadow-sm"
              />
            ) : null}
          </div>

          {previewMeta && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="ui-well rounded-xl py-2 px-2">
                <div className="text-[10px] text-[var(--text-muted)]">Tier Aktif</div>
                <div className="font-mono text-xs font-bold text-[var(--text-primary)] uppercase">
                  {previewMeta.tier || 'public'}
                </div>
              </div>
              <div className="ui-well rounded-xl py-2 px-2">
                <div className="text-[10px] text-[var(--text-muted)]">Sisa / Menit</div>
                <div className="font-mono text-xs font-bold text-[var(--accent-readable)]">
                  {previewMeta.remaining ?? '-'}
                </div>
              </div>
              <div className="ui-well rounded-xl py-2 px-2">
                <div className="text-[10px] text-[var(--text-muted)]">Batas / Menit</div>
                <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                  {previewMeta.limit ?? '-'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* User API Key Management */}
      <div className="ui-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <span>API Key Pengguna</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Buat kunci pribadi (<code className="font-mono">gk_live_...</code>) untuk mendapatkan
              batas kuota lebih tinggi dan memantau jumlah pemakaian API Anda.
            </p>
          </div>
          {!isAuthLoading && user && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-semibold px-3 py-1.5 rounded-xl ui-well text-[var(--text-primary)]">
                Total Hit:{' '}
                <strong className="font-mono text-[var(--accent-readable)]">
                  {totalUserRequests.toLocaleString('id-ID')}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void refreshKeys()}
                disabled={loadingKeys}
                className="btn btn-xs h-8 min-h-0 px-2.5 rounded-xl ui-btn ui-btn-secondary"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingKeys ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Segarkan</span>
              </button>
            </div>
          )}
        </div>

        {isAuthLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Memuat status API Key"
            className="ui-well rounded-xl p-5 space-y-3 animate-pulse"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--panel-bg)] shrink-0" />
                <div className="space-y-2">
                  <div className="h-4 w-56 rounded bg-[var(--panel-bg)]" />
                  <div className="h-3 w-72 max-w-full rounded bg-[var(--panel-bg)]" />
                </div>
              </div>
              <div className="h-10 w-36 rounded-xl bg-[var(--panel-bg)] shrink-0" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="h-12 rounded-xl bg-[var(--panel-bg)]" />
              <div className="h-12 rounded-xl bg-[var(--panel-bg)]" />
            </div>
          </div>
        ) : !user ? (
          <div className="ui-well rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl ui-btn-primary text-white flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  Masuk Akun untuk Membuat API Key Pribadi
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed max-w-xl">
                  Tanpa akun, Anda tetap bisa langsung memakai API publik ({publicPerMin}{' '}
                  req/menit). Masuk akun gratis untuk membuat hingga {maxKeysUser} API Key pribadi ({userPerMin}{' '}
                  req/menit, atau {premiumPerMin} req/menit untuk Premium) dengan pelacakan
                  penggunaan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenAccountModal}
              className="btn btn-sm h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary shrink-0"
            >
              Masuk / Daftar Akun
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {!canPersonalApiKey ? (
              <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                  <span>Pembuatan API Key pribadi saat ini termasuk fitur paket Premium.</span>
                </span>
                <button
                  type="button"
                  onClick={() => onRequirePremium?.('api_personal_key')}
                  className="btn btn-xs h-7 min-h-0 px-3 rounded-lg ui-btn ui-btn-primary"
                >
                  Buka Paket Premium
                </button>
              </div>
            ) : (!apiEnabled || !apiAllowKeyCreation || currentMaxActiveKeys <= 0) && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-600 dark:text-amber-400">
                {!apiEnabled
                  ? 'Layanan API sedang dinonaktifkan sementara oleh admin.'
                  : !apiAllowKeyCreation
                    ? 'Pembuatan API Key baru sedang ditutup sementara oleh admin.'
                    : 'Batas pembuatan API Key untuk paket akun Anda saat ini adalah 0. Hubungi admin atau upgrade ke Premium.'}
              </div>
            )}

            {/* Create new key form */}
            <form onSubmit={handleCreateKey} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                maxLength={60}
                disabled={
                  canPersonalApiKey &&
                  (!apiEnabled || !apiAllowKeyCreation || currentMaxActiveKeys <= 0)
                }
                placeholder="Nama kunci, mis. Spreadsheet Gudang atau Website Toko"
                className="flex-1 h-10 px-3.5 rounded-xl text-sm ui-input"
              />
              <button
                type="submit"
                disabled={
                  canPersonalApiKey &&
                  (creatingKey ||
                    !apiEnabled ||
                    !apiAllowKeyCreation ||
                    currentMaxActiveKeys <= 0 ||
                    keys.length >= currentMaxActiveKeys)
                }
                className="btn btn-sm h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary shrink-0"
              >
                {canPersonalApiKey ? (
                  <Plus className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {!canPersonalApiKey
                    ? 'Buat API Key · Pro'
                    : creatingKey
                      ? 'Membuat...'
                      : `Buat API Key (${keys.length}/${currentMaxActiveKeys})`}
                </span>
              </button>
            </form>

            {/* Newly created secret banner */}
            {freshSecretKey && (
              <div className="rounded-xl p-4 border border-emerald-500/40 bg-emerald-500/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>API Key baru siap dipakai — klik ikon mata untuk tampilkan atau sembunyikan</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFreshSecretKey(null);
                      setUseFreshKeyInPlayground(false);
                    }}
                    className="text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <code className="flex-1 font-mono text-xs px-3 py-2 rounded-lg ui-well text-[var(--text-primary)] break-all select-all">
                    {freshSecretVisible
                      ? freshSecretKey
                      : `${freshSecretKey.slice(0, 14)}${'•'.repeat(24)}`}
                  </code>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setFreshSecretVisible((prev) => !prev)}
                      aria-label={freshSecretVisible ? 'Sembunyikan API Key baru' : 'Lihat API Key baru'}
                      title={freshSecretVisible ? 'Sembunyikan API Key' : 'Lihat API Key'}
                      className="btn btn-xs h-9 min-h-0 px-2.5 rounded-lg ui-btn ui-btn-secondary shrink-0"
                    >
                      {freshSecretVisible ? (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText('fresh-secret', freshSecretKey, 'API Key')}
                      className="btn btn-xs h-9 min-h-0 px-3 rounded-lg ui-btn ui-btn-primary shrink-0"
                    >
                      {copiedId === 'fresh-secret' ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Salin Kunci</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Active Keys List */}
            {keys.length === 0 ? (
              <div className="ui-well rounded-xl p-5 text-center text-xs text-[var(--text-muted)]">
                Belum ada API Key aktif. Buat kunci pertama Anda di atas untuk kuota hingga{' '}
                <strong className="text-[var(--text-primary)]">
                  {currentTierPerMin} req/menit
                </strong>
                .
              </div>
            ) : (
              <div className="space-y-2">
                {keys.map((item) => {
                  const revealedSecret = revealedSecrets[item.id] || null;
                  const isKeyVisible = Boolean(visibleKeyIds[item.id] && revealedSecret);
                  const isRevealing = revealingId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="ui-well rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                            {item.name}
                          </span>
                          <code className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-readable)] break-all select-all">
                            {isKeyVisible ? revealedSecret : item.keyPrefix}
                          </code>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-muted)]">
                          <span>
                            Total permintaan:{' '}
                            <strong className="font-mono text-[var(--text-primary)]">
                              {item.requestCount.toLocaleString('id-ID')}
                            </strong>
                          </span>
                          <span>Terakhir dipakai: {formatDateTimeShort(item.lastUsedAt)}</span>
                          <span>Dibuat: {formatDateTimeShort(item.createdAt)}</span>
                        </div>
                        {legacyNoticeKeyId === item.id && (
                          <p className="text-[11px] text-amber-600 dark:text-amber-400">
                            Kunci ini dibuat sebelum fitur lihat ulang aktif, sehingga server hanya menyimpan ringkasannya. Buat API Key baru di atas agar bisa dibuka kembali kapan saja.
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isRevealing}
                          onClick={() => void handleToggleRevealKey(item)}
                          aria-label={
                            isKeyVisible ? `Sembunyikan ${item.name}` : `Lihat ${item.name}`
                          }
                          title={
                            isKeyVisible
                              ? 'Sembunyikan API Key'
                              : item.canReveal === false && !revealedSecret
                                ? 'Kunci lama — tidak dapat ditampilkan ulang'
                                : 'Lihat API Key'
                          }
                          className="btn btn-xs h-8 min-h-0 px-3 rounded-lg ui-btn ui-btn-secondary"
                        >
                          {isRevealing ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : isKeyVisible ? (
                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {isRevealing ? 'Membuka...' : isKeyVisible ? 'Sembunyikan' : 'Lihat'}
                          </span>
                        </button>

                        {isKeyVisible && revealedSecret && (
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(`key-${item.id}`, revealedSecret, `API Key "${item.name}"`)
                            }
                            aria-label={`Salin ${item.name}`}
                            title="Salin API Key"
                            className="btn btn-xs h-8 min-h-0 px-3 rounded-lg ui-btn ui-btn-primary"
                          >
                            {copiedId === `key-${item.id}` ? (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{copiedId === `key-${item.id}` ? 'Tersalin' : 'Salin'}</span>
                          </button>
                        )}

                        {confirmRevokeId === item.id ? (
                          <>
                            <button
                              type="button"
                              disabled={revokingId === item.id}
                              onClick={() => void handleRevokeKey(item.id)}
                              className="btn btn-xs h-8 min-h-0 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white border-0"
                            >
                              {revokingId === item.id ? 'Mencabut...' : 'Ya, Cabut'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(null)}
                              className="btn btn-xs h-8 min-h-0 px-2.5 rounded-lg ui-btn ui-btn-secondary"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(item.id)}
                            className="btn btn-xs h-8 min-h-0 px-3 rounded-lg ui-btn ui-btn-secondary text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Cabut</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tutorials & Code Examples */}
      <div className="ui-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
              Tutorial &amp; Contoh Integrasi Siap Pakai
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Pilih platform tujuan Anda untuk menyalin rumus atau potongan kode yang langsung jalan.
            </p>
          </div>

          <div className="flex flex-wrap gap-1 p-1 rounded-xl ui-well">
            {(
              [
                { id: 'sheets', label: 'Google Sheets', Icon: FileSpreadsheet },
                { id: 'excel', label: 'Excel', Icon: FileSpreadsheet },
                { id: 'html', label: 'HTML', Icon: Globe },
                { id: 'javascript', label: 'JavaScript', Icon: Code2 },
                { id: 'curl', label: 'cURL', Icon: Terminal },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTutorialTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  tutorialTab === id
                    ? 'ui-mode-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {tutorialTab === 'excel' && (
          <div className="space-y-4">
            <div className="ui-well rounded-xl p-4 space-y-2 text-xs text-[var(--text-secondary)] leading-relaxed">
              <div className="font-bold text-[var(--text-primary)]">
                Langkah Menggunakan di Microsoft Excel (Microsoft 365 / Excel Web):
              </div>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Isi teks, URL, atau kode produk di sel <code className="font-mono font-semibold">A2</code>{' '}
                  (misalnya <code className="font-mono">https://gariskode.my.id</code> atau{' '}
                  <code className="font-mono">SKU-1001</code>).
                </li>
                <li>
                  Tempel rumus <code className="font-mono font-semibold">=IMAGE(...)</code> di sel{' '}
                  <code className="font-mono font-semibold">B2</code> — endpoint{' '}
                  <code className="font-mono">.png</code> mengirim gambar PNG Truecolor 24-bit standar yang didukung penuh Excel.
                </li>
                <li>
                  Tarik rumus ke bawah untuk membuat ratusan QR Code / Barcode otomatis dari daftar baris Anda.
                </li>
              </ol>
            </div>

            <CodeSnippetCard
              title="1. Rumus Excel — QR Code Publik (Tanpa API Key)"
              code={snippets.excelQrPublic}
              copied={copiedId === 'excel-qr-pub'}
              onCopy={() => void copyText('excel-qr-pub', snippets.excelQrPublic, 'Rumus Excel QR')}
            />
            <CodeSnippetCard
              title="2. Rumus Excel — QR Code dengan Custom Logo URL"
              code={snippets.excelQrLogo}
              copied={copiedId === 'excel-qr-logo'}
              onCopy={() =>
                void copyText('excel-qr-logo', snippets.excelQrLogo, 'Rumus Excel QR + Logo')
              }
            />
            <CodeSnippetCard
              title="3. Rumus Excel — QR Code dengan API Key Pengguna (Untuk Data Massal)"
              code={snippets.excelQrKeyed}
              copied={copiedId === 'excel-qr-key'}
              onCopy={() =>
                void copyText('excel-qr-key', snippets.excelQrKeyed, 'Rumus Excel QR + Key')
              }
            />
            <CodeSnippetCard
              title="4. Rumus Excel — Barcode 1D Serbaguna (CODE128)"
              code={snippets.excelBarcode}
              copied={copiedId === 'excel-1d'}
              onCopy={() => void copyText('excel-1d', snippets.excelBarcode, 'Rumus Excel Barcode')}
            />
          </div>
        )}

        {tutorialTab === 'sheets' && (
          <div className="space-y-4">
            <div className="ui-well rounded-xl p-4 space-y-2.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[var(--text-primary)]">
                  Langkah Menggunakan di Google Sheets (Bahasa Indonesia &amp; Inggris):
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[var(--input-bg)] border ui-divider">
                  <span className="text-[11px] text-[var(--text-muted)] px-2">Pemisah IF:</span>
                  <button
                    type="button"
                    onClick={() => setSheetSep(';')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      sheetSep === ';'
                        ? 'ui-mode-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Indonesia (;)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetSep(',')}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      sheetSep === ','
                        ? 'ui-mode-active'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Inggris (,)
                  </button>
                </div>
              </div>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  Masukkan data (URL, teks, atau nomor produk) pada kolom{' '}
                  <code className="font-mono font-semibold">A</code> mulai baris 2.
                </li>
                <li>
                  Tempel rumus <code className="font-mono font-semibold">=IMAGE(...)</code> di sel{' '}
                  <code className="font-mono font-semibold">B2</code>. Rumus #1 dan #3 memakai 1 argumen
                  tanpa koma/titik koma, sehingga langsung jalan di Google Sheets Bahasa Indonesia maupun Inggris tanpa galat{' '}
                  <code className="font-mono">#ERROR!</code>.
                </li>
                <li>
                  Untuk angka atau kode bebas panjangnya (misalnya 9 digit atau huruf), gunakan{' '}
                  <code className="font-mono font-semibold">type=CODE128</code>. Gunakan{' '}
                  <code className="font-mono">type=EAN13</code> hanya jika data tepat 12–13 digit valid.
                </li>
                <li>
                  Atur tinggi baris menjadi 90–120 piksel agar QR Code atau Barcode nyaman dipindai.
                </li>
              </ol>
            </div>

            <CodeSnippetCard
              title="1. Google Sheets — QR Code Simpel (Anti-Error Indonesia & Inggris)"
              code={snippets.sheetsQrSimple}
              copied={copiedId === 'sheets-qr-simple'}
              onCopy={() =>
                void copyText('sheets-qr-simple', snippets.sheetsQrSimple, 'Rumus Google Sheets QR')
              }
            />
            <CodeSnippetCard
              title={`2. Google Sheets — QR Code + Cek Sel Kosong (Pemisah "${sheetSep}")`}
              code={snippets.sheetsQrSafe}
              copied={copiedId === 'sheets-qr-safe'}
              onCopy={() =>
                void copyText('sheets-qr-safe', snippets.sheetsQrSafe, 'Rumus Google Sheets QR Aman')
              }
            />
            <CodeSnippetCard
              title="3. Google Sheets — QR Code dengan Custom Logo URL"
              code={snippets.sheetsQrLogo}
              copied={copiedId === 'sheets-qr-logo'}
              onCopy={() =>
                void copyText('sheets-qr-logo', snippets.sheetsQrLogo, 'Rumus Google Sheets QR + Logo')
              }
            />
            <CodeSnippetCard
              title="4. Google Sheets — Barcode 1D Serbaguna CODE128 (Semua Angka/Teks)"
              code={snippets.sheetsBarcodeCode128}
              copied={copiedId === 'sheets-1d-c128'}
              onCopy={() =>
                void copyText(
                  'sheets-1d-c128',
                  snippets.sheetsBarcodeCode128,
                  'Rumus Google Sheets Barcode CODE128'
                )
              }
            />
            <CodeSnippetCard
              title={`5. Google Sheets — Barcode 1D Retail EAN13 (Khusus 12–13 Digit · Pemisah "${sheetSep}")`}
              code={snippets.sheetsBarcodeEan13}
              copied={copiedId === 'sheets-1d-ean13'}
              onCopy={() =>
                void copyText(
                  'sheets-1d-ean13',
                  snippets.sheetsBarcodeEan13,
                  'Rumus Google Sheets Barcode EAN13'
                )
              }
            />
          </div>
        )}

        {tutorialTab === 'html' && (
          <div className="space-y-4">
            <div className="ui-well rounded-xl p-4 space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              <div className="font-bold text-[var(--text-primary)]">
                Menampilkan &amp; Upload Custom Logo di Website Lain (HTML Murni):
              </div>
              <p>
                API GarisKode mendukung <code className="font-mono">GET</code> lewat tag{' '}
                <code className="font-mono">&lt;img&gt;</code> (logo URL / preset) maupun{' '}
                <code className="font-mono">POST /api/qr</code> dengan{' '}
                <code className="font-mono">&lt;input type=&quot;file&quot;&gt;</code> (<code className="font-mono">FormData</code>) untuk upload file logo custom PNG/JPG/WebP langsung dari perangkat pengguna (maks 300 KB).
              </p>
            </div>

            <CodeSnippetCard
              title="1. Tag HTML <img> — Logo Preset, Custom Logo URL & Barcode 1D"
              code={snippets.htmlCode}
              copied={copiedId === 'html-code'}
              onCopy={() => void copyText('html-code', snippets.htmlCode, 'Kode HTML')}
            />
            <CodeSnippetCard
              title="2. Form HTML Lengkap — Upload File Logo Custom (POST multipart/form-data)"
              code={snippets.htmlUploadFormCode}
              copied={copiedId === 'html-upload'}
              onCopy={() =>
                void copyText('html-upload', snippets.htmlUploadFormCode, 'Kode HTML Upload Logo')
              }
            />
          </div>
        )}

        {tutorialTab === 'javascript' && (
          <div className="space-y-4">
            <div className="ui-well rounded-xl p-4 space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              <div className="font-bold text-[var(--text-primary)]">
                Integrasi &amp; Upload Custom Logo di JavaScript / TypeScript / React / Node.js:
              </div>
              <p>
                Gunakan <code className="font-mono">GET</code> untuk logo preset/URL, atau{' '}
                <code className="font-mono">POST /api/qr</code> menggunakan{' '}
                <code className="font-mono">FormData</code> (<code className="font-mono">multipart/form-data</code>) maupun JSON{' '}
                <code className="font-mono">logoDataUrl</code> (base64) untuk mengunggah logo custom langsung dari input file. Untuk website publik, simpan API Key di backend Anda.
              </p>
            </div>

            <CodeSnippetCard
              title="1. URL Dinamis (GET — Logo Preset & Logo URL)"
              code={snippets.jsCode}
              copied={copiedId === 'js-code'}
              onCopy={() => void copyText('js-code', snippets.jsCode, 'Kode JavaScript')}
            />
            <CodeSnippetCard
              title="2. Upload File Logo Custom (POST FormData / multipart/form-data)"
              code={snippets.jsUploadFormDataCode}
              copied={copiedId === 'js-upload-form'}
              onCopy={() =>
                void copyText(
                  'js-upload-form',
                  snippets.jsUploadFormDataCode,
                  'Kode JavaScript FormData'
                )
              }
            />
            <CodeSnippetCard
              title="3. Upload Logo dengan Resize Otomatis di Browser (POST JSON logoDataUrl)"
              code={snippets.jsBase64Code}
              copied={copiedId === 'js-upload-b64'}
              onCopy={() =>
                void copyText('js-upload-b64', snippets.jsBase64Code, 'Kode JavaScript Base64')
              }
            />
          </div>
        )}

        {tutorialTab === 'curl' && (
          <div className="space-y-4">
            <div className="ui-well rounded-xl p-4 text-xs text-[var(--text-secondary)] leading-relaxed">
              Kirim file logo lokal langsung memakai flag <code className="font-mono font-semibold">-F &quot;logo=@logo.png&quot;</code> (<code className="font-mono">multipart/form-data</code>, PNG/JPG maks 300 KB), atau gunakan JSON <code className="font-mono">logoDataUrl</code>.
            </div>
            <CodeSnippetCard
              title="Contoh cURL (Upload File Logo, Preset, URL, Base64 JSON & Barcode)"
              code={snippets.curlCode}
              copied={copiedId === 'curl-code'}
              onCopy={() => void copyText('curl-code', snippets.curlCode, 'Perintah cURL')}
            />
          </div>
        )}
      </div>

      {/* Full Parameter Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="ui-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Referensi Parameter <code className="font-mono text-[var(--accent-readable)]">GET /api/qr</code>
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b ui-divider text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Param</th>
                  <th className="py-2 pr-3 font-semibold">Default</th>
                  <th className="py-2 font-semibold">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">data*</td>
                  <td className="py-2 pr-3 font-mono">wajib</td>
                  <td className="py-2">Teks atau URL (maks 2048 karakter).</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">format</td>
                  <td className="py-2 pr-3 font-mono">png</td>
                  <td className="py-2"><code className="font-mono">png</code> (Excel/Sheets/Web) atau <code className="font-mono">svg</code>.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">size</td>
                  <td className="py-2 pr-3 font-mono">300</td>
                  <td className="py-2">Ukuran piksel (64–1000 publik, hingga 2048 Pro).</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">margin</td>
                  <td className="py-2 pr-3 font-mono">4</td>
                  <td className="py-2">Quiet zone modul (0–12).</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">ecc</td>
                  <td className="py-2 pr-3 font-mono">M</td>
                  <td className="py-2">Koreksi kesalahan: <code className="font-mono">L</code>, <code className="font-mono">M</code>, <code className="font-mono">Q</code>, <code className="font-mono">H</code>.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">fg / bg</td>
                  <td className="py-2 pr-3 font-mono">000000 / FFFFFF</td>
                  <td className="py-2">Warna hex 6 digit tanpa tanda <code className="font-mono">#</code>.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">transparent</td>
                  <td className="py-2 pr-3 font-mono">0</td>
                  <td className="py-2">Isi <code className="font-mono">1</code> untuk latar belakang transparan.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">logo</td>
                  <td className="py-2 pr-3 font-mono">opsional</td>
                  <td className="py-2">URL gambar logo publik (PNG/JPG, maks 512 KB). WebP didukung pada <code className="font-mono">format=svg</code>.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">logoPreset</td>
                  <td className="py-2 pr-3 font-mono">opsional</td>
                  <td className="py-2">Ikon bawaan: <code className="font-mono">whatsapp</code>, <code className="font-mono">instagram</code>, <code className="font-mono">wifi</code>, <code className="font-mono">location</code>, <code className="font-mono">store</code>, <code className="font-mono">link</code>, <code className="font-mono">pay</code>.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">logoSize</td>
                  <td className="py-2 pr-3 font-mono">22</td>
                  <td className="py-2">Persentase ukuran logo terhadap lebar QR (12–28). Otomatis set <code className="font-mono">ecc=H</code> jika tidak diisi.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">logoShape / logoBg</td>
                  <td className="py-2 pr-3 font-mono">rounded / bg</td>
                  <td className="py-2">Bentuk badge (<code className="font-mono">rounded</code>, <code className="font-mono">circle</code>, <code className="font-mono">square</code>) &amp; warna latar hex 6 digit.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">POST logoDataUrl</td>
                  <td className="py-2 pr-3 font-mono">JSON body</td>
                  <td className="py-2">Kirim <code className="font-mono">POST /api/qr</code> dengan base64 PNG/JPG/WebP (maks 300 KB) tanpa hosting URL.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">key</td>
                  <td className="py-2 pr-3 font-mono">opsional</td>
                  <td className="py-2">API Key via query atau header <code className="font-mono">X-API-Key</code>.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="ui-panel rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold text-[var(--text-primary)]">
              Referensi Parameter <code className="font-mono text-[var(--accent-readable)]">GET /api/barcode</code>
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b ui-divider text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-semibold">Param</th>
                  <th className="py-2 pr-3 font-semibold">Default</th>
                  <th className="py-2 font-semibold">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-secondary)]">
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">data*</td>
                  <td className="py-2 pr-3 font-mono">wajib</td>
                  <td className="py-2">Kode produk/teks sesuai aturan simbologi (maks 128 karakter).</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">type</td>
                  <td className="py-2 pr-3 font-mono">CODE128</td>
                  <td className="py-2">CODE128, EAN13, EAN8, UPC, CODE39, ITF14, MSI, pharmacode, codabar.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">format</td>
                  <td className="py-2 pr-3 font-mono">png</td>
                  <td className="py-2"><code className="font-mono">png</code> atau <code className="font-mono">svg</code>.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">width</td>
                  <td className="py-2 pr-3 font-mono">2</td>
                  <td className="py-2">Ketebalan tiap batang dalam piksel (1–5).</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">height</td>
                  <td className="py-2 pr-3 font-mono">96</td>
                  <td className="py-2">Tinggi batang piksel (32–240 publik, hingga 400 Pro).</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">margin</td>
                  <td className="py-2 pr-3 font-mono">12</td>
                  <td className="py-2">Padding tepi piksel (0–48).</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">text</td>
                  <td className="py-2 pr-3 font-mono">1</td>
                  <td className="py-2"><code className="font-mono">1</code> tampilkan teks bawah, <code className="font-mono">0</code> sembunyikan.</td>
                </tr>
                <tr>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-primary)]">fg / bg / transparent</td>
                  <td className="py-2 pr-3 font-mono">000000 / FFFFFF</td>
                  <td className="py-2">Kustomisasi warna batang, latar, atau transparan (<code className="font-mono">1</code>).</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

interface CodeSnippetCardProps {
  title: string;
  code: string;
  copied: boolean;
  onCopy: () => void;
}

function CodeSnippetCard({ title, code, copied, onCopy }: CodeSnippetCardProps) {
  return (
    <div className="ui-well rounded-xl overflow-hidden border border-[var(--border-subtle)]">
      <div className="px-3.5 py-2 border-b ui-divider flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">{title}</span>
        <button
          type="button"
          onClick={onCopy}
          className="btn btn-xs h-7 min-h-0 px-2.5 rounded-lg ui-btn ui-btn-secondary shrink-0"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{copied ? 'Disalin' : 'Salin'}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[11px] sm:text-xs font-mono text-[var(--text-primary)] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}
