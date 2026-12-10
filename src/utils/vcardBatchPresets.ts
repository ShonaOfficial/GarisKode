import { DEFAULT_BARCODE_CONFIG } from '../data/barcodePresets';
import type { BarcodeConfig } from '../types/barcode';

export interface VCardContact {
  id: string;
  fullName: string;
  title: string;
  organization: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  employeeId: string;
}

export type VCardBatchCodeKind = 'qr-vcard' | 'barcode-id';

export interface VCardBatchPreset {
  id: string;
  name: string;
  subtitle: string;
  codeKind: VCardBatchCodeKind;
  formatLabel: string;
  accentHex: string;
  secondaryHex?: string;
  stylePatch: Partial<BarcodeConfig>;
  contacts: Omit<VCardContact, 'id'>[];
}

function escapeVCardText(raw: string): string {
  return raw
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function splitNameParts(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1],
  };
}

/**
 * Generates an RFC 6350 / vCard 3.0 compliant payload readable natively
 * by iOS Camera, Android Camera, Google Contacts, and Outlook.
 */
export function buildVCardPayload(contact: VCardContact): string {
  const fullName = contact.fullName.trim();
  const { first, last } = splitNameParts(fullName);
  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${escapeVCardText(last)};${escapeVCardText(first)};;;`,
    `FN:${escapeVCardText(fullName || 'Kontak')}`,
  ];

  if (contact.organization.trim()) {
    lines.push(`ORG:${escapeVCardText(contact.organization)}`);
  }
  if (contact.title.trim()) {
    lines.push(`TITLE:${escapeVCardText(contact.title)}`);
  }
  if (contact.phone.trim()) {
    const cleanPhone = contact.phone.trim().replace(/[^+\d]/g, '');
    if (cleanPhone) {
      lines.push(`TEL;TYPE=CELL,VOICE:${cleanPhone}`);
    }
  }
  if (contact.email.trim()) {
    lines.push(`EMAIL;TYPE=INTERNET,WORK:${contact.email.trim()}`);
  }
  if (contact.website.trim()) {
    const rawUrl = contact.website.trim();
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    lines.push(`URL:${normalizedUrl}`);
  }
  if (contact.address.trim()) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVCardText(contact.address)};;;;`);
  }
  if (contact.employeeId.trim()) {
    lines.push(`NOTE:ID ${escapeVCardText(contact.employeeId)}`);
  }

  lines.push('END:VCARD');
  return lines.join('\n');
}

export function buildBarcodeIdPayload(contact: VCardContact, index: number): string {
  const cleanId = contact.employeeId
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-_.]/g, '');
  if (cleanId) return cleanId;
  const initials = contact.fullName
    .trim()
    .split(/\s+/)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3);
  return `ID-${initials || 'KAR'}-${String(index + 1).padStart(3, '0')}`;
}

export function createVCardContactId(): string {
  return `vc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function instantiatePresetContacts(preset: VCardBatchPreset): VCardContact[] {
  return preset.contacts.map((c, idx) => ({
    ...c,
    id: `preset_${preset.id}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
  }));
}

export function buildVCardCardConfig(
  contact: VCardContact,
  index: number,
  options: {
    codeKind: VCardBatchCodeKind;
    preset: VCardBatchPreset;
    useStudioStyle: boolean;
    studioConfig: BarcodeConfig;
  }
): BarcodeConfig {
  const { codeKind, preset, useStudioStyle, studioConfig } = options;

  const baseStyle: BarcodeConfig = useStudioStyle
    ? { ...studioConfig }
    : {
        ...DEFAULT_BARCODE_CONFIG,
        ...preset.stylePatch,
      };

  const isQr = codeKind === 'qr-vcard';
  const payload = isQr ? buildVCardPayload(contact) : buildBarcodeIdPayload(contact, index);

  const metaParts = [contact.title.trim(), contact.organization.trim()].filter(Boolean);
  const metaLine = metaParts.join(' · ') || contact.phone.trim() || contact.email.trim();
  const rightTag =
    contact.employeeId.trim() || (isQr ? 'VCARD' : `ID-${String(index + 1).padStart(3, '0')}`);

  return {
    ...baseStyle,
    format: isQr ? 'QRCODE' : baseStyle.format === 'QRCODE' ? 'CODE128' : baseStyle.format,
    qrMode: 'static',
    qrVersion: 'auto',
    qrMaskPattern: 'auto',
    qrErrorCorrection: isQr ? baseStyle.qrErrorCorrection || 'M' : baseStyle.qrErrorCorrection,
    value: payload,
    displayValue: isQr ? false : true,
    text: isQr ? '' : payload,
    productName: contact.fullName.trim() || `Kontak #${index + 1}`,
    productPrice: rightTag.slice(0, 18),
    productMeta: metaLine.slice(0, 44),
    frameText:
      baseStyle.frameText && baseStyle.frameText !== 'SCAN ME'
        ? baseStyle.frameText
        : isQr
          ? 'SIMPAN KONTAK'
          : 'ID KARYAWAN',
  };
}

function splitCsvFields(line: string): string[] {
  const delimiter = line.includes(';') && !line.includes(',') ? ';' : ',';
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseVCardCsvText(csvText: string): VCardContact[] {
  const rows = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);

  if (rows.length === 0) return [];

  const firstCols = splitCsvFields(rows[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCols.some((col) =>
    [
      'nama',
      'name',
      'full_name',
      'fullname',
      'jabatan',
      'title',
      'perusahaan',
      'company',
      'org',
      'telepon',
      'phone',
      'email',
    ].includes(col)
  );

  // Map header indices dynamically if header row is detected
  const colIndex = {
    fullName: 0,
    title: 1,
    organization: 2,
    phone: 3,
    email: 4,
    website: 5,
    address: 6,
    employeeId: 7,
  };

  if (hasHeader) {
    const findIdx = (keys: string[]) => firstCols.findIndex((c) => keys.includes(c));
    const idxName = findIdx(['nama', 'nama_lengkap', 'name', 'full_name', 'fullname']);
    const idxTitle = findIdx(['jabatan', 'peran', 'role', 'title', 'posisi']);
    const idxOrg = findIdx(['perusahaan', 'instansi', 'company', 'org', 'organization']);
    const idxPhone = findIdx(['telepon', 'telp', 'hp', 'wa', 'whatsapp', 'phone', 'tel', 'mobile']);
    const idxEmail = findIdx(['email', 'surel', 'mail']);
    const idxWeb = findIdx(['website', 'web', 'url', 'link', 'linkedin', 'portofolio']);
    const idxAddr = findIdx(['alamat', 'kota', 'address', 'lokasi', 'city']);
    const idxId = findIdx(['id_kartu', 'id', 'nip', 'nik', 'kode', 'employee_id', 'badge']);

    if (idxName >= 0) colIndex.fullName = idxName;
    if (idxTitle >= 0) colIndex.title = idxTitle;
    if (idxOrg >= 0) colIndex.organization = idxOrg;
    if (idxPhone >= 0) colIndex.phone = idxPhone;
    if (idxEmail >= 0) colIndex.email = idxEmail;
    if (idxWeb >= 0) colIndex.website = idxWeb;
    if (idxAddr >= 0) colIndex.address = idxAddr;
    if (idxId >= 0) colIndex.employeeId = idxId;
  }

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const contacts: VCardContact[] = [];

  for (let i = 0; i < Math.min(80, dataRows.length); i++) {
    const cols = splitCsvFields(dataRows[i]);
    const fullName = cols[colIndex.fullName] ?? '';
    const phone = cols[colIndex.phone] ?? '';
    const email = cols[colIndex.email] ?? '';
    if (!fullName && !phone && !email) continue;

    contacts.push({
      id: createVCardContactId(),
      fullName: fullName || `Kontak #${i + 1}`,
      title: cols[colIndex.title] ?? '',
      organization: cols[colIndex.organization] ?? '',
      phone,
      email,
      website: cols[colIndex.website] ?? '',
      address: cols[colIndex.address] ?? '',
      employeeId: cols[colIndex.employeeId] ?? '',
    });
  }

  return contacts;
}

function quoteCsvCell(val: string): string {
  const escaped = val.replace(/"/g, '""');
  return /[",\n;]/.test(escaped) ? `"${escaped}"` : escaped;
}

export function buildVCardSampleCsv(contacts: VCardContact[]): string {
  const header = 'nama,jabatan,perusahaan,telepon,email,website,alamat,id_kartu';
  const rows = contacts.map((c) =>
    [
      c.fullName,
      c.title,
      c.organization,
      c.phone,
      c.email,
      c.website,
      c.address,
      c.employeeId,
    ]
      .map(quoteCsvCell)
      .join(',')
  );
  return [header, ...rows].join('\n');
}

export const VCARD_BATCH_PRESETS: VCardBatchPreset[] = [
  {
    id: 'corporate-team',
    name: 'Kartu Nama Korporat',
    subtitle: 'QR vCard 3.0 siap simpan kontak untuk tim kantor & eksekutif',
    codeKind: 'qr-vcard',
    formatLabel: 'QR vCard · Kartu Label',
    accentHex: '#1E3A8A',
    stylePatch: {
      format: 'QRCODE',
      lineColor: '#1E3A8A',
      background: '#FFFFFF',
      transparentBg: false,
      useGradient: false,
      qrErrorCorrection: 'M',
      qrModuleStyle: 'rounded',
      qrEyeStyle: 'rounded',
      qrEyeColor: '#1E3A8A',
      syncQrEyeColor: true,
      qrSize: 220,
      margin: 12,
      frameMode: 'product-label',
      frameColor: '#1E3A8A',
      syncFrameColor: true,
      frameText: 'SIMPAN KONTAK',
    },
    contacts: [
      {
        fullName: 'Raka Pratama',
        title: 'Direktur Produk',
        organization: 'PT Nusantara Digital',
        phone: '+6281288102201',
        email: 'raka@nusantaradigital.id',
        website: 'https://nusantaradigital.id',
        address: 'Jakarta Selatan',
        employeeId: 'ND-001',
      },
      {
        fullName: 'Nadia Kusuma',
        title: 'Kepala Pemasaran',
        organization: 'PT Nusantara Digital',
        phone: '+6281288102202',
        email: 'nadia@nusantaradigital.id',
        website: 'https://nusantaradigital.id',
        address: 'Jakarta Selatan',
        employeeId: 'ND-002',
      },
      {
        fullName: 'Dimas Mahendra',
        title: 'Arsitek Sistem',
        organization: 'PT Nusantara Digital',
        phone: '+6281288102203',
        email: 'dimas@nusantaradigital.id',
        website: 'https://nusantaradigital.id',
        address: 'Bandung',
        employeeId: 'ND-003',
      },
      {
        fullName: 'Siti Rahmawati',
        title: 'Manajer Operasional',
        organization: 'PT Nusantara Digital',
        phone: '+6281288102204',
        email: 'siti@nusantaradigital.id',
        website: 'https://nusantaradigital.id',
        address: 'Surabaya',
        employeeId: 'ND-004',
      },
    ],
  },
  {
    id: 'employee-id-barcode',
    name: 'ID Pegawai & Lanyard',
    subtitle: 'Barcode 1D Code 128 dengan nama & jabatan untuk absensi dan kartu akses',
    codeKind: 'barcode-id',
    formatLabel: 'Code 128 · Kartu ID',
    accentHex: '#111827',
    stylePatch: {
      format: 'CODE128',
      lineColor: '#111827',
      background: '#FFFFFF',
      transparentBg: false,
      useGradient: false,
      width: 2,
      height: 78,
      margin: 12,
      displayValue: true,
      fontSize: 14,
      fontBold: true,
      frameMode: 'product-label',
      frameColor: '#111827',
      syncFrameColor: true,
      frameText: 'ID KARYAWAN',
    },
    contacts: [
      {
        fullName: 'Budi Santoso',
        title: 'Supervisor Gudang',
        organization: 'Logistik Prima',
        phone: '+6281311004501',
        email: 'budi@logistikprima.id',
        website: 'https://logistikprima.id',
        address: 'Bekasi',
        employeeId: 'EMP-2026-001',
      },
      {
        fullName: 'Dewi Lestari',
        title: 'Analis Kualitas',
        organization: 'Logistik Prima',
        phone: '+6281311004502',
        email: 'dewi@logistikprima.id',
        website: 'https://logistikprima.id',
        address: 'Bekasi',
        employeeId: 'EMP-2026-002',
      },
      {
        fullName: 'Hendra Wijaya',
        title: 'Koordinator Armada',
        organization: 'Logistik Prima',
        phone: '+6281311004503',
        email: 'hendra@logistikprima.id',
        website: 'https://logistikprima.id',
        address: 'Tangerang',
        employeeId: 'EMP-2026-003',
      },
      {
        fullName: 'Ayu Permatasari',
        title: 'Staf HRD',
        organization: 'Logistik Prima',
        phone: '+6281311004504',
        email: 'ayu@logistikprima.id',
        website: 'https://logistikprima.id',
        address: 'Jakarta Timur',
        employeeId: 'EMP-2026-004',
      },
    ],
  },
  {
    id: 'event-speaker-vip',
    name: 'Pembicara & VIP Event',
    subtitle: 'QR vCard gradasi modern untuk badge konferensi, pameran & networking',
    codeKind: 'qr-vcard',
    formatLabel: 'QR vCard · Gradasi VIP',
    accentHex: '#4F46E5',
    secondaryHex: '#9333EA',
    stylePatch: {
      format: 'QRCODE',
      lineColor: '#4F46E5',
      gradientColor2: '#9333EA',
      useGradient: true,
      gradientType: 'linear-diag',
      background: '#FFFFFF',
      transparentBg: false,
      qrErrorCorrection: 'M',
      qrModuleStyle: 'dots',
      qrEyeStyle: 'circle',
      qrEyeColor: '#4F46E5',
      syncQrEyeColor: true,
      qrSize: 220,
      margin: 12,
      frameMode: 'product-label',
      frameColor: '#4F46E5',
      syncFrameColor: true,
      frameText: 'VIP NETWORKING',
    },
    contacts: [
      {
        fullName: 'Dr. Ardiansyah',
        title: 'Keynote Speaker',
        organization: 'Summit Inovasi 2026',
        phone: '+628119001121',
        email: 'ardi@summitinovasi.id',
        website: 'https://summitinovasi.id/ardi',
        address: 'Bali Nusa Dua',
        employeeId: 'VIP-01',
      },
      {
        fullName: 'Clara Gunawan',
        title: 'Panelis AI & Desain',
        organization: 'Karya Studio',
        phone: '+628119001122',
        email: 'clara@karyastudio.id',
        website: 'https://karyastudio.id',
        address: 'Jakarta Pusat',
        employeeId: 'VIP-02',
      },
      {
        fullName: 'Reza Alamsyah',
        title: 'Moderator Utama',
        organization: 'Forum Teknologi ID',
        phone: '+628119001123',
        email: 'reza@forumtek.id',
        website: 'https://forumtek.id',
        address: 'Yogyakarta',
        employeeId: 'VIP-03',
      },
      {
        fullName: 'Putri Wulandari',
        title: 'Ketua Panitia',
        organization: 'Summit Inovasi 2026',
        phone: '+628119001124',
        email: 'putri@summitinovasi.id',
        website: 'https://summitinovasi.id',
        address: 'Denpasar',
        employeeId: 'PAN-01',
      },
    ],
  },
  {
    id: 'sales-property-team',
    name: 'Tim Sales & Agen',
    subtitle: 'Kartu nama digital kontras tinggi untuk agen properti, dealer & sales lapangan',
    codeKind: 'qr-vcard',
    formatLabel: 'QR vCard · Hijau Zamrud',
    accentHex: '#047857',
    stylePatch: {
      format: 'QRCODE',
      lineColor: '#047857',
      background: '#FFFFFF',
      transparentBg: false,
      useGradient: false,
      qrErrorCorrection: 'M',
      qrModuleStyle: 'square',
      qrEyeStyle: 'leaf',
      qrEyeColor: '#065F46',
      syncQrEyeColor: false,
      qrSize: 220,
      margin: 12,
      frameMode: 'product-label',
      frameColor: '#047857',
      syncFrameColor: true,
      frameText: 'HUBUNGI AGEN',
    },
    contacts: [
      {
        fullName: 'Fajar Nugroho',
        title: 'Senior Property Advisor',
        organization: 'Griya Mandiri Realty',
        phone: '+6281577203101',
        email: 'fajar@griyamandiri.co.id',
        website: 'https://griyamandiri.co.id/fajar',
        address: 'BSD City, Tangerang',
        employeeId: 'AGN-101',
      },
      {
        fullName: 'Lina Marlina',
        title: 'Konsultan KPR & Hunian',
        organization: 'Griya Mandiri Realty',
        phone: '+6281577203102',
        email: 'lina@griyamandiri.co.id',
        website: 'https://griyamandiri.co.id/lina',
        address: 'PIK, Jakarta Utara',
        employeeId: 'AGN-102',
      },
      {
        fullName: 'Taufik Hidayat',
        title: 'Sales Executive',
        organization: 'Griya Mandiri Realty',
        phone: '+6281577203103',
        email: 'taufik@griyamandiri.co.id',
        website: 'https://griyamandiri.co.id/taufik',
        address: 'Depok',
        employeeId: 'AGN-103',
      },
      {
        fullName: 'Maya Anggraini',
        title: 'Account Manager',
        organization: 'Griya Mandiri Realty',
        phone: '+6281577203104',
        email: 'maya@griyamandiri.co.id',
        website: 'https://griyamandiri.co.id/maya',
        address: 'Bogor',
        employeeId: 'AGN-104',
      },
    ],
  },
  {
    id: 'creative-freelance',
    name: 'Kreator & Studio Kreatif',
    subtitle: 'QR kartu nama minimalis hitam-slate siap tempel di kemasan atau katalog',
    codeKind: 'qr-vcard',
    formatLabel: 'QR vCard · Minimalis',
    accentHex: '#0F172A',
    stylePatch: {
      format: 'QRCODE',
      lineColor: '#0F172A',
      background: '#FFFFFF',
      transparentBg: false,
      useGradient: false,
      qrErrorCorrection: 'M',
      qrModuleStyle: 'rounded',
      qrEyeStyle: 'frame-dot',
      qrEyeColor: '#0F172A',
      syncQrEyeColor: true,
      qrSize: 220,
      margin: 12,
      frameMode: 'scan-bottom',
      frameColor: '#0F172A',
      syncFrameColor: true,
      frameText: 'KARTU NAMA DIGITAL',
    },
    contacts: [
      {
        fullName: 'Kezia Pranata',
        title: 'Brand Designer',
        organization: 'Ruang Visual Studio',
        phone: '+6281799441101',
        email: 'kezia@ruangvisual.co',
        website: 'https://ruangvisual.co/kezia',
        address: 'Bandung',
        employeeId: 'RV-01',
      },
      {
        fullName: 'Bagas Darmawan',
        title: 'Fotografer Komersial',
        organization: 'Ruang Visual Studio',
        phone: '+6281799441102',
        email: 'bagas@ruangvisual.co',
        website: 'https://ruangvisual.co/bagas',
        address: 'Jakarta Selatan',
        employeeId: 'RV-02',
      },
      {
        fullName: 'Intan Maharani',
        title: 'Art Director',
        organization: 'Ruang Visual Studio',
        phone: '+6281799441103',
        email: 'intan@ruangvisual.co',
        website: 'https://ruangvisual.co/intan',
        address: 'Yogyakarta',
        employeeId: 'RV-03',
      },
    ],
  },
];
