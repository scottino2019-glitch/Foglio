import React, { useEffect, useRef, useState } from 'react';
import { setLayerDimensions, TextLayer } from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';

interface PDFPageViewProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  rotation: number;
  nightPaper: boolean;
  searchQuery: string;
  activeMatchIndexOnPage: number | null;
  onRegisterRef: (pageNumber: number, el: HTMLDivElement | null) => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applySearchHighlights(
  container: HTMLDivElement,
  query: string,
  activeMatchIndexOnPage: number | null
) {
  const spans = Array.from(container.querySelectorAll('span'));
  let runningMatchIdx = 0;

  // Reset previous highlights if any
  for (const span of spans) {
    if (span.dataset.origText !== undefined) {
      span.textContent = span.dataset.origText;
    }
  }

  const trimmed = query.trim();
  if (!trimmed) return;

  const regex = new RegExp(escapeRegExp(trimmed), 'gi');

  for (const span of spans) {
    const text = span.textContent ?? '';
    if (!text) continue;
    regex.lastIndex = 0;
    if (!regex.test(text)) continue;

    if (span.dataset.origText === undefined) {
      span.dataset.origText = text;
    }

    regex.lastIndex = 0;
    const fragment = document.createDocumentFragment();
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const mark = document.createElement('mark');
      const isCurrent =
        activeMatchIndexOnPage !== null && runningMatchIdx === activeMatchIndexOnPage;
      mark.className = isCurrent
        ? 'foglio-search-match foglio-search-match-active'
        : 'foglio-search-match';
      mark.textContent = match[0];
      fragment.appendChild(mark);
      runningMatchIdx++;
      lastIndex = regex.lastIndex;
      if (match[0].length === 0) break;
    }

    if (lastIndex < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
    span.textContent = '';
    span.appendChild(fragment);

    if (activeMatchIndexOnPage !== null) {
      const activeMark = span.querySelector('mark.foglio-search-match-active');
      if (activeMark) {
        activeMark.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }
  }
}

export const PDFPageView: React.FC<PDFPageViewProps> = ({
  pdfDoc,
  pageNumber,
  scale,
  rotation,
  nightPaper,
  searchQuery,
  activeMatchIndexOnPage,
  onRegisterRef,
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null);
  const [isNearViewport, setIsNearViewport] = useState(pageNumber <= 2);
  const [textRenderedSeq, setTextRenderedSeq] = useState(0);

  // Register page DOM ref for scroll tracking & jumping
  useEffect(() => {
    onRegisterRef(pageNumber, wrapperRef.current);
    return () => onRegisterRef(pageNumber, null);
  }, [pageNumber, onRegisterRef]);

  // Observe proximity to viewport so large PDFs render lazily without lag
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsNearViewport(true);
          }
        }
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Measure page dimensions immediately (even before visible)
  useEffect(() => {
    let cancelled = false;
    pdfDoc
      .getPage(pageNumber)
      .then((page) => {
        if (cancelled) return;
        const vp = page.getViewport({ scale, rotation });
        setPageSize({ width: vp.width, height: vp.height });
      })
      .catch(() => {
        // Ignore cancelled page loads
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNumber, scale, rotation]);

  // Render canvas + text layer when near viewport
  useEffect(() => {
    if (!isNearViewport) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayer: TextLayer | null = null;

    const renderPage = async () => {
      try {
        const page: PDFPageProxy = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale, rotation });
        setPageSize({ width: viewport.width, height: viewport.height });

        const canvas = canvasRef.current;
        const textDiv = textLayerRef.current;
        if (!canvas || !textDiv) return;

        const outputScale = Math.min(window.devicePixelRatio || 1, 2.5);
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const transform =
          outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

        renderTask = page.render({
          canvasContext: ctx,
          canvas,
          transform,
          viewport,
        });

        await renderTask.promise;
        if (cancelled) return;

        // Render selectable text layer
        textDiv.innerHTML = '';
        setLayerDimensions(textDiv, viewport);
        textDiv.style.setProperty('--total-scale-factor', String(viewport.scale));

        const textContent = await page.getTextContent();
        if (cancelled) return;

        textLayer = new TextLayer({
          textContentSource: textContent,
          container: textDiv,
          viewport,
        });
        await textLayer.render();
        if (!cancelled) {
          setTextRenderedSeq((s) => s + 1);
        }
      } catch (err) {
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          (err as { name: string }).name === 'RenderingCancelledException'
        ) {
          return;
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
      if (textLayer) {
        textLayer.cancel();
      }
    };
  }, [pdfDoc, pageNumber, scale, rotation, isNearViewport]);

  // Apply search highlight whenever query, active match, or rendered text changes
  useEffect(() => {
    const textDiv = textLayerRef.current;
    if (!textDiv || textRenderedSeq === 0) return;
    applySearchHighlights(textDiv, searchQuery, activeMatchIndexOnPage);
  }, [searchQuery, activeMatchIndexOnPage, textRenderedSeq]);

  const width = pageSize ? Math.floor(pageSize.width) : Math.floor(595 * scale);
  const height = pageSize ? Math.floor(pageSize.height) : Math.floor(842 * scale);

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      style={{ width: `${width}px`, height: `${height}px` }}
      className="relative mx-auto bg-white shadow-md ring-1 ring-stone-900/5 dark:ring-white/10 select-text shrink-0 overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        className={`block ${nightPaper ? 'pdf-night-paper' : ''}`}
        aria-label={`Pagina ${pageNumber}`}
      />
      <div ref={textLayerRef} className="textLayer" />
    </div>
  );
};
