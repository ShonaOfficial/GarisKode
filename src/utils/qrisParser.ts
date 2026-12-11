export interface EmvTlvEntry {
  tag: string;
  length: number;
  value: string;
}

export interface QrisMerchantAccountInfo {
  tag: string;
  guid: string;
  merchantPan: string;
  merchantId: string;
  criteria: string;
}

export interface QrisParsedData {
  rawPayload: string;
  payloadFormat: string;
  initiationMethod: '11' | '12' | string;
  isDynamic: boolean;
  nmid: string;
  merchantId: string;
  merchantName: string;
  merchantCity: string;
  postalCode: string;
  countryCode: string;
  currencyCode: string;
  mcc: string;
  amount: string;
  merchantCriteria: string;
  terminalLabel: string;
  acquirerDomain: string;
  acquirerLabel: string;
  crcHex: string;
  crcValid: boolean;
  accounts: QrisMerchantAccountInfo[];
  rawTags: EmvTlvEntry[];
}

export function computeEmvCrc16(payloadWithoutCrcValue: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrcValue.length; i++) {
    crc ^= (payloadWithoutCrcValue.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if (crc & 0x8000) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function parseEmvTlvList(payload: string): EmvTlvEntry[] | null {
  const entries: EmvTlvEntry[] = [];
  let cursor = 0;

  while (cursor < payload.length) {
    if (cursor + 4 > payload.length) {
      return null;
    }
    const tag = payload.slice(cursor, cursor + 2);
    const lenStr = payload.slice(cursor + 2, cursor + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      return null;
    }
    const length = Number(lenStr);
    const valueStart = cursor + 4;
    const valueEnd = valueStart + length;
    if (valueEnd > payload.length) {
      return null;
    }
    const value = payload.slice(valueStart, valueEnd);
    entries.push({ tag, length, value });
    cursor = valueEnd;
  }

  return entries.length > 0 ? entries : null;
}

const KNOWN_ACQUIRERS: Array<[RegExp, string]> = [
  [/GOPAY|MIDTRANS|GOJEK/i, 'GoPay / Midtrans'],
  [/OVO/i, 'OVO'],
  [/DANA/i, 'DANA'],
  [/SHOPEE|AIRPAY/i, 'ShopeePay'],
  [/LINKAJA/i, 'LinkAja'],
  [/NOBU/i, 'Nobu Bank'],
  [/BCA/i, 'BCA'],
  [/MANDIRI/i, 'Bank Mandiri'],
  [/BRI/i, 'BRI'],
  [/BNI/i, 'BNI'],
  [/BSI|SYARIAH/i, 'BSI'],
  [/CIMB|NIAGA/i, 'CIMB Niaga'],
  [/PERMATA/i, 'Bank Permata'],
  [/DANAMON/i, 'Bank Danamon'],
  [/BTN/i, 'BTN'],
  [/MEGA/i, 'Bank Mega'],
  [/SINARMAS/i, 'Bank Sinarmas'],
  [/SEABANK/i, 'SeaBank'],
  [/JAGO/i, 'Bank Jago'],
  [/OCBC/i, 'OCBC'],
  [/MAYBANK/i, 'Maybank'],
  [/PANIN/i, 'Panin Bank'],
  [/BTPN|JENIUS/i, 'BTPN / Jenius'],
  [/PAYTREN/i, 'PayTren'],
  [/DOKU/i, 'DOKU'],
  [/XENDIT/i, 'Xendit'],
  [/QRIS/i, 'ASPI QRIS'],
];

export function resolveAcquirerLabel(domain: string): string {
  const clean = domain.trim();
  if (!clean) return 'Penyelenggara QRIS';
  for (const [pattern, label] of KNOWN_ACQUIRERS) {
    if (pattern.test(clean)) return label;
  }
  const parts = clean
    .replace(/^ID\.(CO|OR|NET)\./i, '')
    .replace(/^COM\./i, '')
    .replace(/\.WWW$/i, '')
    .split('.')
    .filter(Boolean);
  if (parts.length > 0) {
    const core = parts[parts.length - 1];
    return core.charAt(0).toUpperCase() + core.slice(1).toLowerCase();
  }
  return clean;
}

export function isLikelyQrisString(raw: string): boolean {
  const clean = raw.trim();
  return clean.startsWith('000201') && clean.length >= 40;
}

export function parseQrisPayload(raw: string): QrisParsedData | null {
  const clean = raw.trim();
  if (!isLikelyQrisString(clean)) {
    return null;
  }

  const rootEntries = parseEmvTlvList(clean);
  if (!rootEntries) {
    return null;
  }

  const tagMap = new Map<string, string>();
  for (const entry of rootEntries) {
    tagMap.set(entry.tag, entry.value);
  }

  const payloadFormat = tagMap.get('00') ?? '';
  if (payloadFormat !== '01') {
    return null;
  }

  const countryCode = (tagMap.get('58') ?? '').toUpperCase();
  const hasQrisGuid = clean.toUpperCase().includes('QRIS') || clean.toUpperCase().includes('ID.CO.');
  if (countryCode !== 'ID' && !hasQrisGuid) {
    return null;
  }

  // Parse Tag 26-45 (acquirer account info) and Tag 51 (National QRIS / NMID)
  const accounts: QrisMerchantAccountInfo[] = [];
  let nationalNmid = '';
  let nationalCriteria = '';
  let primaryAcquirerDomain = '';
  let fallbackMerchantId = '';

  for (const entry of rootEntries) {
    const tagNum = Number(entry.tag);
    if ((tagNum >= 26 && tagNum <= 45) || tagNum === 51) {
      const subEntries = parseEmvTlvList(entry.value);
      if (!subEntries) continue;
      const subMap = new Map<string, string>();
      for (const sub of subEntries) {
        subMap.set(sub.tag, sub.value);
      }
      const guid = subMap.get('00') ?? '';
      const merchantPan = subMap.get('01') ?? '';
      const merchantId = subMap.get('02') ?? '';
      const criteria = (subMap.get('03') ?? '').toUpperCase();

      accounts.push({
        tag: entry.tag,
        guid,
        merchantPan,
        merchantId,
        criteria,
      });

      if (tagNum === 51) {
        if (merchantId) nationalNmid = merchantId;
        if (criteria) nationalCriteria = criteria;
      } else {
        if (!primaryAcquirerDomain && guid) {
          primaryAcquirerDomain = guid;
        }
        if (!fallbackMerchantId) {
          fallbackMerchantId = merchantId || merchantPan;
        }
        if (!nationalCriteria && criteria) {
          nationalCriteria = criteria;
        }
      }
    }
  }

  // Tag 62: Additional data template (07 = Terminal Label like A01)
  let terminalLabel = '';
  const tag62 = tagMap.get('62');
  if (tag62) {
    const sub62 = parseEmvTlvList(tag62);
    if (sub62) {
      const labelEntry = sub62.find((e) => e.tag === '07') || sub62.find((e) => e.tag === '05');
      if (labelEntry) {
        terminalLabel = labelEntry.value.trim();
      }
    }
  }

  // Verify CRC-16 tag 63
  let crcHex = '';
  let crcValid = false;
  const lastEntry = rootEntries[rootEntries.length - 1];
  if (lastEntry && lastEntry.tag === '63' && lastEntry.length === 4 && clean.length >= 8) {
    crcHex = lastEntry.value.toUpperCase();
    const expected = computeEmvCrc16(clean.slice(0, -4));
    crcValid = crcHex === expected;
  }

  const merchantName = (tagMap.get('59') ?? '').trim();
  const merchantCity = (tagMap.get('60') ?? '').trim();
  if (!merchantName) {
    return null;
  }

  const nmid = nationalNmid || fallbackMerchantId || '-';
  const merchantId = fallbackMerchantId || nationalNmid || '-';
  const initiationMethod = tagMap.get('01') ?? '11';

  return {
    rawPayload: clean,
    payloadFormat,
    initiationMethod,
    isDynamic: initiationMethod === '12',
    nmid,
    merchantId,
    merchantName,
    merchantCity,
    postalCode: (tagMap.get('61') ?? '').trim(),
    countryCode: countryCode || 'ID',
    currencyCode: tagMap.get('53') ?? '360',
    mcc: tagMap.get('52') ?? '',
    amount: (tagMap.get('54') ?? '').trim(),
    merchantCriteria: nationalCriteria || 'UMI',
    terminalLabel: terminalLabel || 'A01',
    acquirerDomain: primaryAcquirerDomain,
    acquirerLabel: resolveAcquirerLabel(primaryAcquirerDomain),
    crcHex,
    crcValid,
    accounts,
    rawTags: rootEntries,
  };
}
