import { useRef, useState } from 'react';
import { ExternalLink, FileText, Loader2, Lock, Trash2, UploadCloud } from 'lucide-react';
import type { FeatureKey, UploadedPdfFile } from '../types/barcode';
import {
  formatPdfFileSize,
  isSafeHttpOrPdfUrl,
  toAbsolutePdfUrl,
  uploadPdfFile,
} from '../utils/pdfUploadClient';
import { buildVCardPayload } from '../utils/vcardBatchPresets';
import { ThemedSelect } from './ThemedSelect';

type QrPresetType = 'text' | 'pdf' | 'vcard' | 'wifi' | 'whatsapp' | 'email';

interface QrTemplateBuilderProps {
  value: string;
  onChangeValue: (val: string) => void;
  valid: boolean;
  onRandomSample: () => void;
  hasFeature?: (key: FeatureKey) => boolean;
  onRequirePremium?: (key: FeatureKey) => void;
  onNotify?: (message: string, tone?: 'success' | 'error') => void;
}

function escapeWifiField(str: string): string {
  return str.replace(/([\\;,:"])/g, '\\$1');
}

export function QrTemplateBuilder({
  value,
  onChangeValue,
  valid,
  onRandomSample,
  hasFeature,
  onRequirePremium,
  onNotify,
}: QrTemplateBuilderProps) {
  const canPdfUpload = hasFeature ? hasFeature('qr_pdf_upload') : true;
  const [presetType, setPresetType] = useState<QrPresetType>('text');

  // PDF helper state (Static QR)
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedPdf, setUploadedPdf] = useState<UploadedPdfFile | null>(null);
  const [pdfUrlDraft, setPdfUrlDraft] = useState('');
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isPdfDragOver, setIsPdfDragOver] = useState(false);

  // vCard helper state
  const [vcName, setVcName] = useState('Raka Pratama');
  const [vcTitle, setVcTitle] = useState('Direktur Produk');
  const [vcOrg, setVcOrg] = useState('PT Nusantara Digital');
  const [vcPhone, setVcPhone] = useState('+6281288102201');
  const [vcEmail, setVcEmail] = useState('raka@nusantaradigital.id');
  const [vcWebsite, setVcWebsite] = useState('https://nusantaradigital.id');

  // Wi-Fi helper state
  const [wifiSsid, setWifiSsid] = useState('Studio_WiFi');
  const [wifiPass, setWifiPass] = useState('gariskode2026');
  const [wifiAuth, setWifiAuth] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');

  // WhatsApp helper state
  const [waPhone, setWaPhone] = useState('6281234567890');
  const [waMessage, setWaMessage] = useState('Halo, saya tertarik dengan produk ini.');

  // Email helper state
  const [mailTo, setMailTo] = useState('halo@gariskode.my.id');
  const [mailSubject, setMailSubject] = useState('Permintaan Informasi Produk');

  const handleStaticPdfSelected = async (file: File | null | undefined) => {
    if (!file) return;
    if (!canPdfUpload) {
      onRequirePremium?.('qr_pdf_upload');
      return;
    }
    setPdfError(null);
    setIsUploadingPdf(true);
    try {
      const uploaded = await uploadPdfFile(file);
      const absoluteUrl = toAbsolutePdfUrl(uploaded.url);
      setUploadedPdf(uploaded);
      setPdfUrlDraft(absoluteUrl);
      onChangeValue(absoluteUrl);
      onNotify?.(`PDF "${uploaded.filename}" berhasil ditambahkan ke QR Statis.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah berkas PDF.';
      setPdfError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setIsUploadingPdf(false);
      if (pdfInputRef.current) {
        pdfInputRef.current.value = '';
      }
    }
  };

  const applyVCard = (next: {
    fullName: string;
    title: string;
    organization: string;
    phone: string;
    email: string;
    website: string;
  }) => {
    onChangeValue(
      buildVCardPayload({
        id: 'studio-vcard',
        ...next,
        address: '',
        employeeId: '',
      })
    );
  };

  const applyWifi = (ssid: string, pass: string, auth: 'WPA' | 'WEP' | 'nopass') => {
    const payload =
      auth === 'nopass'
        ? `WIFI:T:nopass;S:${escapeWifiField(ssid)};;`
        : `WIFI:T:${auth};S:${escapeWifiField(ssid)};P:${escapeWifiField(pass)};;`;
    onChangeValue(payload);
  };

  const applyWhatsapp = (phone: string, msg: string) => {
    const cleanNum = phone.replace(/[^0-9]/g, '');
    const query = msg.trim() ? `?text=${encodeURIComponent(msg.trim())}` : '';
    onChangeValue(`https://wa.me/${cleanNum}${query}`);
  };

  const applyEmail = (email: string, subject: string) => {
    const query = subject.trim() ? `?subject=${encodeURIComponent(subject.trim())}` : '';
    onChangeValue(`mailto:${email.trim()}${query}`);
  };

  const handleSwitchType = (next: QrPresetType) => {
    if (next === 'pdf' && !canPdfUpload) {
      onRequirePremium?.('qr_pdf_upload');
      return;
    }
    setPresetType(next);
    if (next === 'pdf') {
      if (uploadedPdf) {
        onChangeValue(toAbsolutePdfUrl(uploadedPdf.url));
      } else if (pdfUrlDraft.trim()) {
        onChangeValue(pdfUrlDraft.trim());
      }
    } else if (next === 'vcard') {
      applyVCard({
        fullName: vcName,
        title: vcTitle,
        organization: vcOrg,
        phone: vcPhone,
        email: vcEmail,
        website: vcWebsite,
      });
    } else if (next === 'wifi') {
      applyWifi(wifiSsid, wifiPass, wifiAuth);
    } else if (next === 'whatsapp') {
      applyWhatsapp(waPhone, waMessage);
    } else if (next === 'email') {
      applyEmail(mailTo, mailSubject);
    }
  };

  const activePdfPreviewHref =
    uploadedPdf?.url
      ? uploadedPdf.url
      : isSafeHttpOrPdfUrl(pdfUrlDraft)
        ? pdfUrlDraft.trim()
        : null;

  return (
    <div className="space-y-3.5 animate-fade-in">
      <div
        role="group"
        aria-label="Template konten QR Code"
        className="ui-well grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-xl"
      >
        {(
          [
            { id: 'text', label: 'URL/Teks' },
            { id: 'pdf', label: 'PDF' },
            { id: 'vcard', label: 'vCard' },
            { id: 'wifi', label: 'Wi-Fi' },
            { id: 'whatsapp', label: 'WA' },
            { id: 'email', label: 'Email' },
          ] as { id: QrPresetType; label: string }[]
        ).map((item) => {
          const isLocked = item.id === 'pdf' && !canPdfUpload;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSwitchType(item.id)}
              className={`min-h-[38px] py-1.5 px-1 text-[11px] sm:text-xs font-semibold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap truncate inline-flex items-center justify-center gap-1 ${
                presetType === item.id && !isLocked
                  ? 'ui-seg-active'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isLocked && (
                <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
              )}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {presetType === 'text' && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="qr-text-input"
              className="text-xs font-semibold text-[var(--text-secondary)]"
            >
              Tautan URL atau Teks
            </label>
            <button
              type="button"
              onClick={onRandomSample}
              className="text-xs font-semibold text-[var(--accent)] hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
            >
              Acak Contoh
            </button>
          </div>
          <textarea
            id="qr-text-input"
            rows={3}
            value={value}
            onChange={(e) => onChangeValue(e.target.value)}
            placeholder="https://gariskode.my.id/produk/GK-2026"
            spellCheck={false}
            className={`w-full px-3.5 py-2.5 font-mono text-base sm:text-sm rounded-xl ui-input ${
              !valid ? '!border-red-500' : ''
            }`}
          />
          <div className="mt-1 flex items-center justify-between text-xs text-[var(--text-muted)] px-0.5">
            <span>URL, teks bebas, UTF-8</span>
            <span className="font-mono tabular-nums">{value.length} kar</span>
          </div>
        </div>
      )}

      {presetType === 'pdf' && (
        <div className="space-y-3 animate-fade-in">
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => void handleStaticPdfSelected(e.target.files?.[0])}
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
              if (dropped) void handleStaticPdfSelected(dropped);
            }}
            className={`rounded-xl border-2 border-dashed px-4 py-4 text-center transition-all cursor-pointer ${
              isPdfDragOver
                ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                : 'border-[var(--divider)] bg-[var(--input-bg)] hover:border-[var(--accent)]'
            }`}
          >
            {isUploadingPdf ? (
              <div className="flex flex-col items-center gap-2 py-1">
                <Loader2 className="w-6 h-6 text-[var(--accent)] animate-spin" aria-hidden="true" />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Mengunggah berkas PDF...
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center">
                  <UploadCloud className="w-4 h-4" aria-hidden="true" />
                </span>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {uploadedPdf ? 'Ganti File PDF' : 'Tambah / Unggah File PDF'}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Seret berkas .pdf ke sini atau klik untuk memilih (maks. 5 MB)
                </p>
              </div>
            )}
          </div>

          {uploadedPdf && (
            <div className="ui-well rounded-xl p-3 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-red-500/12 text-red-500 inline-flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {uploadedPdf.filename}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono">
                    PDF · {formatPdfFileSize(uploadedPdf.sizeBytes)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {activePdfPreviewHref && (
                  <a
                    href={activePdfPreviewHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Lihat berkas PDF"
                    className="min-w-[32px] min-h-[32px] rounded-lg inline-flex items-center justify-center text-[var(--accent-readable)] hover:bg-[var(--accent-soft)] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setUploadedPdf(null);
                    setPdfUrlDraft('');
                  }}
                  title="Lepas PDF"
                  className="min-w-[32px] min-h-[32px] rounded-lg inline-flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {pdfError && (
            <p className="text-xs text-red-500 font-medium px-0.5">{pdfError}</p>
          )}

          <div>
            <label
              htmlFor="qr-static-pdf-url"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              URL Berkas PDF (Otomatis dari Unggahan atau Tempel Tautan)
            </label>
            <input
              id="qr-static-pdf-url"
              type="url"
              value={pdfUrlDraft}
              onChange={(e) => {
                const nextUrl = e.target.value;
                setPdfUrlDraft(nextUrl);
                if (uploadedPdf && nextUrl !== toAbsolutePdfUrl(uploadedPdf.url)) {
                  setUploadedPdf(null);
                }
                if (nextUrl.trim()) {
                  onChangeValue(nextUrl.trim());
                }
              }}
              placeholder="https://domain-anda.id/katalog.pdf"
              spellCheck={false}
              className="w-full min-h-[42px] px-3 py-2 font-mono text-base sm:text-xs rounded-xl ui-input"
            />
          </div>

          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed px-0.5">
            QR Statis mengarah langsung ke dokumen PDF ini. Ingin mengganti PDF tanpa cetak ulang QR dan melacak jumlah Scan &amp; View privat? Gunakan mode <strong className="text-[var(--text-secondary)]">QR Dinamis</strong>.
          </p>
        </div>
      )}

      {presetType === 'vcard' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="qr-vc-name"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Nama Lengkap
              </label>
              <input
                id="qr-vc-name"
                type="text"
                value={vcName}
                onChange={(e) => {
                  const fullName = e.target.value;
                  setVcName(fullName);
                  applyVCard({
                    fullName,
                    title: vcTitle,
                    organization: vcOrg,
                    phone: vcPhone,
                    email: vcEmail,
                    website: vcWebsite,
                  });
                }}
                placeholder="Raka Pratama"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
              />
            </div>
            <div>
              <label
                htmlFor="qr-vc-title"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Jabatan
              </label>
              <input
                id="qr-vc-title"
                type="text"
                value={vcTitle}
                onChange={(e) => {
                  const title = e.target.value;
                  setVcTitle(title);
                  applyVCard({
                    fullName: vcName,
                    title,
                    organization: vcOrg,
                    phone: vcPhone,
                    email: vcEmail,
                    website: vcWebsite,
                  });
                }}
                placeholder="Direktur Produk"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="qr-vc-org"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Perusahaan / Instansi
              </label>
              <input
                id="qr-vc-org"
                type="text"
                value={vcOrg}
                onChange={(e) => {
                  const organization = e.target.value;
                  setVcOrg(organization);
                  applyVCard({
                    fullName: vcName,
                    title: vcTitle,
                    organization,
                    phone: vcPhone,
                    email: vcEmail,
                    website: vcWebsite,
                  });
                }}
                placeholder="PT Nusantara Digital"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
              />
            </div>
            <div>
              <label
                htmlFor="qr-vc-phone"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Telepon / WhatsApp
              </label>
              <input
                id="qr-vc-phone"
                type="tel"
                value={vcPhone}
                onChange={(e) => {
                  const phone = e.target.value;
                  setVcPhone(phone);
                  applyVCard({
                    fullName: vcName,
                    title: vcTitle,
                    organization: vcOrg,
                    phone,
                    email: vcEmail,
                    website: vcWebsite,
                  });
                }}
                placeholder="+6281288102201"
                className="w-full min-h-[42px] px-3 py-2 font-mono text-base sm:text-sm rounded-xl ui-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="qr-vc-email"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Email
              </label>
              <input
                id="qr-vc-email"
                type="email"
                value={vcEmail}
                onChange={(e) => {
                  const email = e.target.value;
                  setVcEmail(email);
                  applyVCard({
                    fullName: vcName,
                    title: vcTitle,
                    organization: vcOrg,
                    phone: vcPhone,
                    email,
                    website: vcWebsite,
                  });
                }}
                placeholder="nama@perusahaan.id"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
              />
            </div>
            <div>
              <label
                htmlFor="qr-vc-web"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Website (Opsional)
              </label>
              <input
                id="qr-vc-web"
                type="url"
                value={vcWebsite}
                onChange={(e) => {
                  const website = e.target.value;
                  setVcWebsite(website);
                  applyVCard({
                    fullName: vcName,
                    title: vcTitle,
                    organization: vcOrg,
                    phone: vcPhone,
                    email: vcEmail,
                    website,
                  });
                }}
                placeholder="https://perusahaan.id"
                className="w-full min-h-[42px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
              />
            </div>
          </div>
        </div>
      )}

      {presetType === 'wifi' && (
        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="qr-wifi-ssid"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              Nama Jaringan (SSID)
            </label>
            <input
              id="qr-wifi-ssid"
              type="text"
              value={wifiSsid}
              onChange={(e) => {
                setWifiSsid(e.target.value);
                applyWifi(e.target.value, wifiPass, wifiAuth);
              }}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="qr-wifi-auth"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Keamanan
              </label>
              <ThemedSelect
                id="qr-wifi-auth"
                ariaLabel="Keamanan Wi-Fi"
                menuTitle="Enkripsi Wi-Fi"
                value={wifiAuth}
                onChange={(val) => {
                  const nextAuth = val as 'WPA' | 'WEP' | 'nopass';
                  setWifiAuth(nextAuth);
                  applyWifi(wifiSsid, wifiPass, nextAuth);
                }}
                options={[
                  { value: 'WPA', label: 'WPA / WPA2', hint: 'Standar modern (disarankan)' },
                  { value: 'WEP', label: 'WEP', hint: 'Router lama' },
                  { value: 'nopass', label: 'Tanpa Sandi', hint: 'Jaringan terbuka' },
                ]}
                triggerClassName="min-h-[44px] px-2.5 py-2 rounded-xl"
                valueClassName="text-base sm:text-sm font-medium"
                menuMinWidth={210}
              />
            </div>
            <div>
              <label
                htmlFor="qr-wifi-pass"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
              >
                Kata Sandi
              </label>
              <input
                id="qr-wifi-pass"
                type="text"
                disabled={wifiAuth === 'nopass'}
                value={wifiPass}
                onChange={(e) => {
                  setWifiPass(e.target.value);
                  applyWifi(wifiSsid, e.target.value, wifiAuth);
                }}
                className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input disabled:opacity-45"
              />
            </div>
          </div>
        </div>
      )}

      {presetType === 'whatsapp' && (
        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="qr-wa-phone"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              Nomor WhatsApp (kode negara)
            </label>
            <input
              id="qr-wa-phone"
              type="tel"
              value={waPhone}
              onChange={(e) => {
                setWaPhone(e.target.value);
                applyWhatsapp(e.target.value, waMessage);
              }}
              placeholder="6281234567890"
              className="w-full min-h-[44px] px-3 py-2 font-mono text-base sm:text-sm rounded-xl ui-input"
            />
          </div>
          <div>
            <label
              htmlFor="qr-wa-msg"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              Pesan Otomatis (Opsional)
            </label>
            <input
              id="qr-wa-msg"
              type="text"
              value={waMessage}
              onChange={(e) => {
                setWaMessage(e.target.value);
                applyWhatsapp(waPhone, e.target.value);
              }}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
            />
          </div>
        </div>
      )}

      {presetType === 'email' && (
        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="qr-mail-to"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              Alamat Email Tujuan
            </label>
            <input
              id="qr-mail-to"
              type="email"
              value={mailTo}
              onChange={(e) => {
                setMailTo(e.target.value);
                applyEmail(e.target.value, mailSubject);
              }}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
            />
          </div>
          <div>
            <label
              htmlFor="qr-mail-subject"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              Subjek Email (Opsional)
            </label>
            <input
              id="qr-mail-subject"
              type="text"
              value={mailSubject}
              onChange={(e) => {
                setMailSubject(e.target.value);
                applyEmail(mailTo, e.target.value);
              }}
              className="w-full min-h-[44px] px-3 py-2 text-base sm:text-sm rounded-xl ui-input"
            />
          </div>
        </div>
      )}
    </div>
  );
}
