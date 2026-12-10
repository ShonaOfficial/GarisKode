import { useState } from 'react';
import { buildVCardPayload } from '../utils/vcardBatchPresets';
import { ThemedSelect } from './ThemedSelect';

type QrPresetType = 'text' | 'vcard' | 'wifi' | 'whatsapp' | 'email';

interface QrTemplateBuilderProps {
  value: string;
  onChangeValue: (val: string) => void;
  valid: boolean;
  onRandomSample: () => void;
}

function escapeWifiField(str: string): string {
  return str.replace(/([\\;,:"])/g, '\\$1');
}

export function QrTemplateBuilder({
  value,
  onChangeValue,
  valid,
  onRandomSample,
}: QrTemplateBuilderProps) {
  const [presetType, setPresetType] = useState<QrPresetType>('text');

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
    setPresetType(next);
    if (next === 'vcard') {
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

  return (
    <div className="space-y-3.5 animate-fade-in">
      <div
        role="group"
        aria-label="Template konten QR Code"
        className="ui-well grid grid-cols-5 gap-1 p-1 rounded-xl"
      >
        {(
          [
            { id: 'text', label: 'URL/Teks' },
            { id: 'vcard', label: 'vCard' },
            { id: 'wifi', label: 'Wi-Fi' },
            { id: 'whatsapp', label: 'WA' },
            { id: 'email', label: 'Email' },
          ] as { id: QrPresetType; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSwitchType(item.id)}
            className={`min-h-[38px] py-1.5 px-1 text-[11px] sm:text-xs font-semibold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap truncate ${
              presetType === item.id
                ? 'ui-seg-active'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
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
