import { useLayoutEffect, useRef } from 'react';
import type { BarcodeConfig } from '../types/barcode';
import { renderBarcodeToSvgElement, type RenderResult } from '../utils/barcodeEngine';

interface BarcodeSvgProps {
  config: BarcodeConfig;
  className?: string;
  onRenderResult?: (result: RenderResult) => void;
}

export function BarcodeSvg({ config, className = '', onRenderResult }: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useLayoutEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const result = renderBarcodeToSvgElement(el, config);
    onRenderResult?.(result);
  }, [config, onRenderResult]);

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={`Barcode ${config.format} untuk ${config.value || 'kosong'}`}
      className={className}
    />
  );
}
