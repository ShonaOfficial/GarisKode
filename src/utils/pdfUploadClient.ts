import type { UploadedPdfFile } from '../types/barcode';
import { parseApiJson } from './apiClient';

export const MAX_PDF_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function formatPdfFileSize(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validatePdfFileSelection(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const isPdfMime = file.type === 'application/pdf' || file.type === '';
  if (!lowerName.endsWith('.pdf') && file.type !== 'application/pdf') {
    return 'Hanya berkas PDF (.pdf) yang didukung.';
  }
  if (!isPdfMime && file.type !== 'application/octet-stream') {
    return 'Format berkas harus berupa dokumen PDF (.pdf).';
  }
  if (file.size <= 0) {
    return 'Berkas PDF kosong.';
  }
  if (file.size > MAX_PDF_UPLOAD_BYTES) {
    return 'Ukuran maksimal berkas PDF adalah 5 MB.';
  }
  return null;
}

export async function uploadPdfFile(file: File): Promise<UploadedPdfFile> {
  const validationError = validatePdfFileSelection(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const res = await fetch('/api/pdf-files', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/pdf',
      'X-File-Name': encodeURIComponent(file.name || 'dokumen.pdf'),
    },
    body: file,
  });

  const data = await parseApiJson<{ file?: UploadedPdfFile; error?: string }>(res);
  if (!res.ok || !data.file) {
    throw new Error(data.error || 'Gagal mengunggah berkas PDF ke server.');
  }
  return data.file;
}

export function toAbsolutePdfUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/pdf-files/')) {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://gariskode.my.id';
    return `${origin}${trimmed}`;
  }
  return trimmed;
}

export function isSafeHttpOrPdfUrl(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^\/api\/pdf-files\/pdf_[a-zA-Z0-9_-]{8,48}(\?download=1)?$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
