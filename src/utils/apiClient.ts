export async function parseApiJson<T>(res: Response): Promise<T> {
  const rawText = await res.text();
  if (!rawText || !rawText.trim()) {
    throw new Error(
      `Server mengembalikan respons kosong (HTTP ${res.status}). Pastikan backend API / Cloudflare Worker sudah aktif.`
    );
  }

  const trimmed = rawText.trim();
  if (trimmed.startsWith('<')) {
    throw new Error(
      `Endpoint API mengembalikan halaman HTML (HTTP ${res.status}), bukan JSON. Pastikan routing Worker untuk /api/* sudah ter-deploy.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(`Respons server bukan JSON yang valid (HTTP ${res.status}).`);
  }
}
