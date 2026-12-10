interface AnimatedScannerOverlayProps {
  /** 'camera' draws a framed viewfinder with darkened surround; 'surface' sweeps cleanly across a barcode/QR card */
  variant?: 'camera' | 'surface';
  /** Faster sweep for active processing states */
  fast?: boolean;
  /** Optional status caption rendered quietly inside bottom edge */
  caption?: string;
  /** Brief emerald lock-on confirmation pulse */
  lockFlashKey?: number;
}

export function AnimatedScannerOverlay({
  variant = 'surface',
  fast = false,
  caption,
  lockFlashKey = 0,
}: AnimatedScannerOverlayProps) {
  const isCamera = variant === 'camera';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden rounded-xl"
    >
      {isCamera && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 66% at 50% 50%, transparent 45%, rgba(2, 6, 23, 0.52) 100%)',
          }}
        />
      )}

      {/* Reticle Target Box */}
      <div
        className={`relative scanner-reticle ${
          isCamera ? 'w-[76%] max-w-[260px] h-[68%] max-h-[210px]' : 'w-[92%] h-[88%]'
        }`}
      >
        {/* Four Crisp Corner Brackets */}
        <span className="absolute top-0 left-0 w-5 h-5 border-t-[3px] border-l-[3px] rounded-tl-lg border-[var(--accent)] drop-shadow-[0_0_6px_var(--accent)]" />
        <span className="absolute top-0 right-0 w-5 h-5 border-t-[3px] border-r-[3px] rounded-tr-lg border-[var(--accent)] drop-shadow-[0_0_6px_var(--accent)]" />
        <span className="absolute bottom-0 left-0 w-5 h-5 border-b-[3px] border-l-[3px] rounded-bl-lg border-[var(--accent)] drop-shadow-[0_0_6px_var(--accent)]" />
        <span className="absolute bottom-0 right-0 w-5 h-5 border-b-[3px] border-r-[3px] rounded-br-lg border-[var(--accent)] drop-shadow-[0_0_6px_var(--accent)]" />

        {/* Sweeping Laser Beam */}
        <div className="scanner-laser-track rounded-lg">
          <div className={`scanner-laser-sweep ${fast ? 'scanner-laser-sweep-fast' : ''}`}>
            <div className="scanner-laser-line" />
            <div className="scanner-laser-glow" />
          </div>
        </div>

        {/* Emerald Lock-On Confirmation Flash */}
        {lockFlashKey > 0 && (
          <div
            key={lockFlashKey}
            className="scanner-lock-flash absolute inset-0 rounded-lg border-2 border-emerald-400 bg-emerald-400/15"
          />
        )}
      </div>

      {caption && (
        <div className="absolute bottom-2.5 inset-x-0 flex justify-center px-3">
          <span className="text-[11px] font-medium tracking-wide text-white/90 bg-slate-950/65 backdrop-blur-sm px-2.5 py-1 rounded-lg">
            {caption}
          </span>
        </div>
      )}
    </div>
  );
}
