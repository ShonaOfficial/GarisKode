const KEY_DERIVE_CONTEXT = 'gariskode-api-key-seal-v1:';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesGcmKey(secret: string, usage: KeyUsage[]): Promise<CryptoKey> {
  const material = textEncoder.encode(`${KEY_DERIVE_CONTEXT}${secret}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', material);
  return globalThis.crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export async function sealApiKeySecret(
  rawSecret: string,
  masterSecret: string,
  aadContext: string
): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey(masterSecret, ['encrypt']);
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as BufferSource,
      additionalData: textEncoder.encode(aadContext) as BufferSource,
    },
    key,
    textEncoder.encode(rawSecret) as BufferSource
  );
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`;
}

export async function unsealApiKeySecret(
  sealed: string,
  masterSecret: string,
  aadContext: string
): Promise<string | null> {
  if (!sealed || typeof sealed !== 'string') return null;
  const parts = sealed.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;

  try {
    const iv = base64UrlToBytes(parts[1]);
    const payload = base64UrlToBytes(parts[2]);
    if (iv.length !== 12 || payload.length < 17) return null;

    const key = await deriveAesGcmKey(masterSecret, ['decrypt']);
    const plaintext = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: textEncoder.encode(aadContext) as BufferSource,
      },
      key,
      payload as BufferSource
    );
    return textDecoder.decode(plaintext);
  } catch {
    return null;
  }
}
