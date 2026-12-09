import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

interface PDFThumbnailProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  rotation: number;
  onSelect: (pageNumber: number) => void;
}

export const PDFThumbnail: React.FC<PDFThumbnailProps> = ({
  pdfDoc,
  pageNumber,
  isActive,
  rotation,
  onSelect,
}) => {
  const containerRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(pageNumber <= 6);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
        }
      },
      { rootMargin: '200px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    const renderThumb = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1, rotation });
        const thumbScale = 128 / baseVp.width;
        const viewport = page.getViewport({ scale: thumbScale, rotation });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        renderTask = page.render({
          canvasContext: ctx,
          canvas,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          viewport,
        });
        await renderTask.promise;
      } catch {
        // Ignore cancelled thumbnail renders
      }
    };

    void renderThumb();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, rotation, visible]);

  return (
    <button
      ref={containerRef}
      type="button"
      onClick={() => onSelect(pageNumber)}
      className={`w-full flex flex-col items-center gap-2 p-2.5 rounded-xl transition cursor-pointer ${
        isActive
          ? 'bg-red-50 dark:bg-red-950/40 ring-2 ring-red-600 dark:ring-red-500'
          : 'hover:bg-stone-200/70 dark:hover:bg-zinc-800/70'
      }`}
    >
      <div className="bg-white shadow-xs ring-1 ring-stone-200 dark:ring-zinc-700 overflow-hidden rounded-sm min-h-[120px] flex items-center justify-center">
        <canvas ref={canvasRef} className="block max-w-full" />
      </div>
      <span
        className={`text-xs font-mono tabular-nums ${
          isActive
            ? 'font-semibold text-red-700 dark:text-red-400'
            : 'text-zinc-500 dark:text-zinc-400'
        }`}
      >
        {pageNumber}
      </span>
    </button>
  );
};
