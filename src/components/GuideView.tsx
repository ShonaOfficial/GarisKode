import { ArrowRight } from 'lucide-react';
import { SYMBOLOGIES } from '../data/barcodePresets';
import type { BarcodeFormat } from '../types/barcode';

interface GuideViewProps {
  activeFormat: BarcodeFormat;
  onSelectSymbology: (format: BarcodeFormat, sampleValue: string) => void;
}

export function GuideView({ activeFormat, onSelectSymbology }: GuideViewProps) {
  return (
    <div className="max-w-[1360px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 md:pb-10 space-y-6 sm:space-y-8">
      <div className="animate-fade-in">
        <h1 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-[var(--text-primary)] text-balance">
          Panduan Simbologi & Cetak Warna
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl">
          Referensi standar format barcode 1D dan QR Code 2D yang didukung GarisKode beserta praktik terbaik agar pemindaian optik tetap akurat.
        </p>
      </div>

      {/* Mobile Symbology Card List (Zero horizontal table scrolling on phones!) */}
      <div className="md:hidden space-y-3 animate-fade-in-delay-1">
        {SYMBOLOGIES.map((sym) => {
          const isCurrent = sym.id === activeFormat;
          return (
            <article key={sym.id} className="ui-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    {sym.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)] leading-relaxed">
                    {sym.shortDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSymbology(sym.id, sym.sampleValue)}
                  className={`btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn shrink-0 ${
                    isCurrent ? 'ui-btn-secondary' : 'ui-btn-primary'
                  }`}
                >
                  <span>{isCurrent ? 'Aktif' : 'Pakai'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="pt-2.5 border-t ui-divider space-y-1 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[var(--text-muted)] shrink-0">Contoh:</span>
                  <span className="font-mono text-[var(--text-primary)] truncate tabular-nums">
                    {sym.sampleValue}
                  </span>
                </div>
                <div className="text-[var(--text-secondary)] leading-relaxed">
                  {sym.allowedChars} · {sym.industry}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Desktop Symbology Reference Table */}
      <div className="hidden md:block ui-panel rounded-2xl overflow-hidden animate-fade-in-delay-1">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b ui-divider ui-panel-subtle text-xs font-semibold text-[var(--text-secondary)]">
                <th className="py-3.5 px-5 whitespace-nowrap">Simbologi</th>
                <th className="py-3.5 px-5">Karakter & Panjang</th>
                <th className="py-3.5 px-5">Penggunaan Umum</th>
                <th className="py-3.5 px-5 whitespace-nowrap">Contoh Valid</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--divider)] text-sm">
              {SYMBOLOGIES.map((sym) => {
                const isCurrent = sym.id === activeFormat;
                return (
                  <tr
                    key={sym.id}
                    className="hover:bg-[var(--accent-soft)] transition-colors duration-150"
                  >
                    <td className="py-3.5 px-5 align-top whitespace-nowrap">
                      <div className="font-display font-semibold text-[var(--text-primary)]">
                        {sym.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5 max-w-[240px] whitespace-normal">
                        {sym.shortDesc}
                      </div>
                    </td>
                    <td className="py-3.5 px-5 align-top text-xs text-[var(--text-secondary)] leading-relaxed">
                      <div>{sym.allowedChars}</div>
                      <div className="text-[var(--text-muted)] mt-0.5">{sym.lengthRule}</div>
                    </td>
                    <td className="py-3.5 px-5 align-top text-xs text-[var(--text-secondary)]">
                      {sym.industry}
                    </td>
                    <td className="py-3.5 px-5 align-top font-mono text-xs text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                      {sym.sampleValue}
                    </td>
                    <td className="py-3.5 px-5 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectSymbology(sym.id, sym.sampleValue)}
                        className={`btn btn-xs h-8 min-h-0 px-3 text-xs rounded-lg ui-btn ${
                          isCurrent ? 'ui-btn-secondary' : 'ui-btn-primary'
                        }`}
                      >
                        <span>{isCurrent ? 'Sedang Aktif' : 'Gunakan'}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Practical Print & Color Rules */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 animate-fade-in-delay-2">
        <div className="ui-panel rounded-2xl p-4 sm:p-5">
          <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
            01. Kontras Warna Pemindaian
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Pemindai laser merah melihat warna merah, jingga, dan kuning sebagai putih. Untuk keandalan tertinggi, pilih modul berwarna hitam, biru tua, atau hijau tua di atas latar terang dengan rasio minimal 7:1.
          </p>
        </div>

        <div className="ui-panel rounded-2xl p-4 sm:p-5">
          <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
            02. Pertahankan Quiet Zone
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Ruang kosong di sekitar barcode atau QR Code (margin minimal 12–18 px) membantu pemindai mengenali batas simbol. Hindari memotong margin terlalu rapat saat menempel pada kemasan.
          </p>
        </div>

        <div className="ui-panel rounded-2xl p-4 sm:p-5">
          <h2 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
            03. Pilih SVG atau PNG 4×
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Gunakan ekspor vektor SVG untuk desain kemasan di Illustrator, CorelDRAW, atau Figma agar garis tetap tajam di segala ukuran. Untuk dokumen atau web cepat, gunakan PNG skala 2× atau 4×.
          </p>
        </div>
      </div>
    </div>
  );
}
