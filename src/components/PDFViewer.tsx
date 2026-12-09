import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, PasswordResponses } from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FilePlus,
  Lock,
  Maximize2,
  Moon,
  PanelLeft,
  Printer,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PDFPageView } from './PDFPageView';
import { PDFThumbnail } from './PDFThumbnail';
import { PWAInstallButton } from './PWAInstallButton';
import { formatFileSize, updateRecentPdfProgress } from '../utils/pdfStorage';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface SearchMatch {
  pageNumber: number;
  indexOnPage: number;
}

interface PDFViewerProps {
  docId: string;
  fileName: string;
  fileData: ArrayBuffer;
  initialPage?: number;
  isDark: boolean;
  onToggleTheme: () => void;
  onClose: () => void;
  onOpenNewFile: () => void;
  onLoadedMeta: (totalPages: number) => void;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const PDFViewer: React.FC<PDFViewerProps> = ({
  docId,
  fileName,
  fileData,
  initialPage = 1,
  isDark,
  onToggleTheme,
  onClose,
  onOpenNewFile,
  onLoadedMeta,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [pageInput, setPageInput] = useState(String(initialPage));
  const [scale, setScale] = useState(1.1);
  const [fitWidthMode, setFitWidthMode] = useState(true);
  const [rotation, setRotation] = useState(0);
  const [nightPaper, setNightPaper] = useState(false);
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [showMobileSheet, setShowMobileSheet] = useState(false);
  const [showPageJumpModal, setShowPageJumpModal] = useState(false);

  // Loading / Error / Password states
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [passwordError, setPasswordError] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const passwordResolverRef = useRef<((pw: string) => void) | null>(null);

  // Search states
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const basePageWidthRef = useRef<number>(595);
  const initialJumpDoneRef = useRef(false);

  const registerPageRef = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) {
      pageRefs.current.set(pageNumber, el);
    } else {
      pageRefs.current.delete(pageNumber);
    }
  }, []);

  // Load PDF document
  useEffect(() => {
    let cancelled = false;
    let activeDoc: PDFDocumentProxy | null = null;
    initialJumpDoneRef.current = false;

    setLoading(true);
    setErrorMsg(null);
    setNeedsPassword(false);
    setPasswordError(false);
    setPdfDoc(null);
    setSearchQuery('');
    setSearchMatches([]);
    setRotation(0);

    const bytesCopy = new Uint8Array(fileData.slice(0));
    const loadingTask = getDocument({ data: bytesCopy });

    loadingTask.onPassword = (updatePassword: (pw: string) => void, reason: number) => {
      if (cancelled) return;
      setLoading(false);
      setNeedsPassword(true);
      setPasswordError(reason === PasswordResponses.INCORRECT_PASSWORD);
      passwordResolverRef.current = (pw: string) => {
        setNeedsPassword(false);
        setLoading(true);
        updatePassword(pw);
      };
    };

    loadingTask.promise
      .then(async (doc) => {
        if (cancelled) {
          void doc.cleanup();
          return;
        }
        activeDoc = doc;
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        basePageWidthRef.current = vp.width;

        setPdfDoc(doc);
        setNumPages(doc.numPages);
        const clampedStart = Math.min(Math.max(1, initialPage), doc.numPages);
        setCurrentPage(clampedStart);
        setPageInput(String(clampedStart));
        setLoading(false);
        onLoadedMeta(doc.numPages);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        if (err && typeof err === 'object' && 'name' in err && (err as { name: string }).name === 'PasswordException') {
          setErrorMsg('Impossibile aprire il documento senza la password corretta.');
        } else {
          setErrorMsg('Il file selezionato non sembra un PDF valido o risulta danneggiato.');
        }
      });

    return () => {
      cancelled = true;
      if (activeDoc) {
        void activeDoc.cleanup();
      }
      void loadingTask.destroy();
    };
  }, [fileData, initialPage, onLoadedMeta]);

  // Fit-to-width calculation
  const recalcFitWidth = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container || !pdfDoc) return;
    const isRotatedSideways = rotation % 180 !== 0;
    const refWidth = isRotatedSideways ? basePageWidthRef.current * 1.414 : basePageWidthRef.current;
    const horizontalPadding = window.innerWidth < 768 ? 24 : 64;
    const availableWidth = Math.max(260, container.clientWidth - horizontalPadding);
    const maxDesktopWidth = Math.min(availableWidth, 920);
    const nextScale = Math.max(0.45, Math.min(2.4, maxDesktopWidth / refWidth));
    setScale(Number(nextScale.toFixed(2)));
  }, [pdfDoc, rotation]);

  useEffect(() => {
    if (!fitWidthMode || !pdfDoc) return;
    recalcFitWidth();
    const onResize = () => recalcFitWidth();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [fitWidthMode, pdfDoc, recalcFitWidth, showThumbnails]);

  // Jump to initialPage after rendering
  useEffect(() => {
    if (!pdfDoc || initialJumpDoneRef.current) return;
    initialJumpDoneRef.current = true;
    if (initialPage > 1 && initialPage <= pdfDoc.numPages) {
      requestAnimationFrame(() => {
        const target = pageRefs.current.get(initialPage);
        target?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    }
  }, [pdfDoc, initialPage]);

  // Scroll tracking to update current page
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || numPages === 0) return;

    let rafId = 0;
    const handleScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const containerRect = container.getBoundingClientRect();
        const midY = containerRect.top + containerRect.height * 0.35;
        let closestPage = 1;
        let closestDist = Infinity;

        pageRefs.current.forEach((el, pageNum) => {
          const rect = el.getBoundingClientRect();
          const dist = Math.abs(rect.top - midY);
          if (rect.top <= midY && rect.bottom >= midY) {
            closestPage = pageNum;
            closestDist = -1;
          } else if (closestDist >= 0 && dist < closestDist) {
            closestDist = dist;
            closestPage = pageNum;
          }
        });

        setCurrentPage((prev) => {
          if (prev !== closestPage) {
            setPageInput(String(closestPage));
          }
          return closestPage;
        });
      });
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [numPages]);

  // Persist last read page to IndexedDB
  useEffect(() => {
    if (!pdfDoc || numPages === 0) return;
    const timer = window.setTimeout(() => {
      void updateRecentPdfProgress(docId, currentPage, numPages);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [docId, currentPage, numPages, pdfDoc]);

  const jumpToPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.max(1, Math.min(numPages || 1, pageNum));
      setCurrentPage(clamped);
      setPageInput(String(clamped));
      const el = pageRefs.current.get(clamped);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [numPages]
  );

  // Document text search
  useEffect(() => {
    if (!pdfDoc) return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchMatches([]);
      setActiveMatchIdx(0);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      const matches: SearchMatch[] = [];
      const regex = new RegExp(escapeRegExp(trimmed), 'gi');

      for (let p = 1; p <= pdfDoc.numPages; p++) {
        if (cancelled) return;
        try {
          const page = await pdfDoc.getPage(p);
          const content = await page.getTextContent();
          let idxOnPage = 0;
          for (const item of content.items) {
            if ('str' in item && item.str) {
              regex.lastIndex = 0;
              while (regex.exec(item.str) !== null) {
                matches.push({ pageNumber: p, indexOnPage: idxOnPage++ });
              }
            }
          }
        } catch {
          // Ignore page extraction failures
        }
      }

      if (!cancelled) {
        setSearchMatches(matches);
        setActiveMatchIdx(0);
        setSearching(false);
        if (matches.length > 0) {
          jumpToPage(matches[0].pageNumber);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pdfDoc, searchQuery, jumpToPage]);

  const goToMatch = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const next = (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
      setActiveMatchIdx(next);
      jumpToPage(searchMatches[next].pageNumber);
    },
    [searchMatches, activeMatchIdx, jumpToPage]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }
      if (e.key === 'Escape') {
        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery('');
        } else if (showMobileSheet) {
          setShowMobileSheet(false);
        }
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        jumpToPage(currentPage + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        jumpToPage(currentPage - 1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setFitWidthMode(false);
        setScale((s) => Math.min(3, Number((s + 0.15).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setFitWidthMode(false);
        setScale((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPage, jumpToPage, searchOpen, showMobileSheet]);

  const handleDownload = () => {
    const blob = new Blob([fileData], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrint = () => {
    const blob = new Blob([fileData], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
      window.setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(url);
      }, 60000);
    };
  };

  const activeMatch = searchMatches[activeMatchIdx] ?? null;

  const pageNumbers = useMemo(
    () => Array.from({ length: numPages }, (_, i) => i + 1),
    [numPages]
  );

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordResolverRef.current) {
      passwordResolverRef.current(passwordInput);
      setPasswordInput('');
    }
  };

  return (
    <div className="h-dvh flex flex-col bg-stone-200 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden">
      {/* Top Reader Toolbar */}
      <header className="h-12 md:h-14 shrink-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-stone-200 dark:border-zinc-800 px-2 md:px-4 flex items-center justify-between gap-3">
        {/* Left: Back & Filename */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Torna alla schermata iniziale"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold truncate text-zinc-900 dark:text-zinc-100 max-w-[180px] sm:max-w-[260px] md:max-w-xs">
              {fileName}
            </h1>
            <p className="hidden md:block text-[11px] text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
              {formatFileSize(fileData.byteLength)}
              {numPages > 0 ? ` · ${numPages} ${numPages === 1 ? 'pagina' : 'pagine'}` : ''}
            </p>
          </div>
        </div>

        {/* Center Desktop Controls: Page & Zoom */}
        {pdfDoc && (
          <div className="hidden md:flex items-center gap-1.5">
            <div className="flex items-center bg-stone-100 dark:bg-zinc-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => jumpToPage(currentPage - 1)}
                disabled={currentPage <= 1}
                aria-label="Pagina precedente"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-zinc-700 disabled:opacity-35 transition cursor-pointer disabled:cursor-default"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = parseInt(pageInput, 10);
                  if (!Number.isNaN(parsed)) jumpToPage(parsed);
                }}
                className="flex items-center px-1.5 text-xs font-mono tabular-nums"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Numero pagina"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value.replace(/[^\d]/g, ''))}
                  onBlur={() => {
                    const parsed = parseInt(pageInput, 10);
                    if (!Number.isNaN(parsed)) jumpToPage(parsed);
                    else setPageInput(String(currentPage));
                  }}
                  className="w-9 text-center bg-transparent focus:outline-none focus:ring-1 focus:ring-red-600 rounded py-0.5 text-zinc-900 dark:text-zinc-100"
                />
                <span className="text-zinc-500 dark:text-zinc-400 pr-1">/ {numPages}</span>
              </form>
              <button
                type="button"
                onClick={() => jumpToPage(currentPage + 1)}
                disabled={currentPage >= numPages}
                aria-label="Pagina successiva"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-zinc-700 disabled:opacity-35 transition cursor-pointer disabled:cursor-default"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="h-5 w-px bg-stone-200 dark:bg-zinc-700 mx-1" />

            <div className="flex items-center bg-stone-100 dark:bg-zinc-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => {
                  setFitWidthMode(false);
                  setScale((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))));
                }}
                aria-label="Riduci zoom"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-zinc-700 transition cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-200 min-w-[48px] text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => {
                  setFitWidthMode(false);
                  setScale((s) => Math.min(3, Number((s + 0.15).toFixed(2))));
                }}
                aria-label="Aumenta zoom"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-zinc-700 dark:text-zinc-200 hover:bg-white dark:hover:bg-zinc-700 transition cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setFitWidthMode(true);
                  recalcFitWidth();
                }}
                title="Adatta alla larghezza"
                aria-label="Adatta alla larghezza"
                className={`min-h-[36px] px-2.5 flex items-center gap-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  fitWidthMode
                    ? 'bg-white dark:bg-zinc-700 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/60 dark:hover:bg-zinc-700/60'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Adatta</span>
              </button>
            </div>
          </div>
        )}

        {/* Right Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {pdfDoc && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  if (!searchOpen) {
                    requestAnimationFrame(() => searchInputRef.current?.focus());
                  } else {
                    setSearchQuery('');
                  }
                }}
                aria-label="Cerca nel documento"
                title="Cerca nel testo (Ctrl+F)"
                className={`min-h-[44px] min-w-[44px] md:min-h-[38px] md:min-w-[38px] flex items-center justify-center rounded-lg transition cursor-pointer ${
                  searchOpen
                    ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                    : 'text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowThumbnails((v) => !v)}
                aria-label="Mostra miniature pagine"
                title="Pagine"
                className={`hidden md:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg transition cursor-pointer ${
                  showThumbnails
                    ? 'bg-stone-200 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                <PanelLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                aria-label="Ruota pagina di 90 gradi"
                title="Ruota"
                className="hidden md:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setNightPaper((n) => !n)}
                aria-label="Modalità carta scura"
                title="Lettura notturna pagina"
                className={`hidden md:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg transition cursor-pointer ${
                  nightPaper
                    ? 'bg-zinc-800 text-amber-300 dark:bg-zinc-700'
                    : 'text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                }`}
              >
                {nightPaper ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleDownload}
                aria-label="Scarica copia PDF"
                title="Scarica"
                className="hidden md:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handlePrint}
                aria-label="Stampa documento"
                title="Stampa"
                className="hidden lg:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                <Printer className="w-4 h-4" />
              </button>
            </>
          )}

          <div className="hidden lg:block">
            <PWAInstallButton />
          </div>

          <button
            type="button"
            onClick={onOpenNewFile}
            aria-label="Apri un altro PDF"
            className="min-h-[44px] md:min-h-[38px] px-3 flex items-center gap-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-medium hover:opacity-90 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <FilePlus className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Apri altro</span>
          </button>
        </div>
      </header>

      {/* Search Bar Drawer */}
      {searchOpen && pdfDoc && (
        <div className="shrink-0 z-20 bg-white dark:bg-zinc-900 border-b border-stone-200 dark:border-zinc-800 px-3 py-2 flex items-center justify-center gap-2">
          <div className="flex items-center gap-2 w-full max-w-lg bg-stone-100 dark:bg-zinc-800 rounded-lg px-3 py-1.5">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  goToMatch(e.shiftKey ? -1 : 1);
                }
              }}
              placeholder="Cerca una parola o un codice nel PDF..."
              className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
            />
            {searchQuery.trim() && (
              <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                {searching
                  ? '...'
                  : searchMatches.length > 0
                    ? `${activeMatchIdx + 1}/${searchMatches.length}`
                    : '0'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => goToMatch(-1)}
            disabled={searchMatches.length === 0}
            aria-label="Risultato precedente"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-stone-200 dark:border-zinc-700 disabled:opacity-35 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => goToMatch(1)}
            disabled={searchMatches.length === 0}
            aria-label="Risultato successivo"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-stone-200 dark:border-zinc-700 disabled:opacity-35 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            aria-label="Chiudi ricerca"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Thumbnails Sidebar */}
        {showThumbnails && pdfDoc && (
          <aside className="w-48 shrink-0 bg-stone-100 dark:bg-zinc-900 border-r border-stone-200 dark:border-zinc-800 overflow-y-auto p-3 space-y-2 z-10">
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                Pagine ({numPages})
              </span>
              <button
                type="button"
                onClick={() => setShowThumbnails(false)}
                aria-label="Chiudi pannello pagine"
                className="md:hidden min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {pageNumbers.map((pageNum) => (
              <PDFThumbnail
                key={pageNum}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                isActive={currentPage === pageNum}
                rotation={rotation}
                onSelect={(p) => {
                  jumpToPage(p);
                  if (window.innerWidth < 768) {
                    setShowThumbnails(false);
                  }
                }}
              />
            ))}
          </aside>
        )}

        {/* PDF Pages Scroll Area */}
        <main
          ref={scrollContainerRef}
          className="flex-1 overflow-auto py-4 md:py-8 px-3 md:px-8 pb-20 md:pb-12"
        >
          {loading && (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-zinc-500 dark:text-zinc-400">
              <div className="w-8 h-8 border-2 border-stone-300 dark:border-zinc-700 border-t-red-600 rounded-full animate-spin" />
              <p className="text-sm font-medium">Apertura del PDF in corso...</p>
            </div>
          )}

          {needsPassword && (
            <div className="h-full flex items-center justify-center p-4">
              <form
                onSubmit={handlePasswordSubmit}
                className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-6 shadow-sm space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Documento protetto
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Inserisci la password per leggere questo PDF.
                    </p>
                  </div>
                </div>

                {passwordError && (
                  <p className="text-xs text-red-600 dark:text-red-400 font-medium">
                    Password non corretta. Riprova.
                  </p>
                )}

                <input
                  type="password"
                  autoFocus
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Password documento"
                  className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-600"
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex-1 min-h-[44px] rounded-xl border border-stone-200 dark:border-zinc-700 text-sm font-medium hover:bg-stone-50 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    className="flex-1 min-h-[44px] rounded-xl bg-red-600 text-white text-sm font-medium hover:bg-red-700 cursor-pointer"
                  >
                    Sblocca PDF
                  </button>
                </div>
              </form>
            </div>
          )}

          {errorMsg && (
            <div className="h-full flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-6 text-center space-y-4">
                <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Impossibile leggere il file
                </p>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">{errorMsg}</p>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 rounded-xl border border-stone-200 dark:border-zinc-700 text-sm font-medium cursor-pointer"
                  >
                    Torna indietro
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNewFile}
                    className="min-h-[44px] px-4 rounded-xl bg-red-600 text-white text-sm font-medium cursor-pointer"
                  >
                    Scegli un altro PDF
                  </button>
                </div>
              </div>
            </div>
          )}

          {pdfDoc && (
            <div className="flex flex-col items-center gap-4 md:gap-6">
              {pageNumbers.map((pageNum) => (
                <PDFPageView
                  key={pageNum}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  scale={scale}
                  rotation={rotation}
                  nightPaper={nightPaper}
                  searchQuery={searchQuery}
                  activeMatchIndexOnPage={
                    activeMatch && activeMatch.pageNumber === pageNum
                      ? activeMatch.indexOnPage
                      : null
                  }
                  onRegisterRef={registerPageRef}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Thumb Bar (<= 56px) */}
      {pdfDoc && (
        <nav
          aria-label="Controlli rapidi lettura"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-stone-200 dark:border-zinc-800 px-2 flex items-center justify-between"
        >
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => jumpToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label="Pagina precedente"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 disabled:opacity-35"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setShowPageJumpModal(true)}
              className="min-h-[44px] px-2.5 text-xs font-mono tabular-nums font-medium text-zinc-800 dark:text-zinc-200"
            >
              {currentPage} / {numPages}
            </button>
            <button
              type="button"
              onClick={() => jumpToPage(currentPage + 1)}
              disabled={currentPage >= numPages}
              aria-label="Pagina successiva"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200 disabled:opacity-35"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center">
            <button
              type="button"
              onClick={() => {
                setFitWidthMode(false);
                setScale((s) => Math.max(0.45, Number((s - 0.15).toFixed(2))));
              }}
              aria-label="Riduci zoom"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200"
            >
              <ZoomOut className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setFitWidthMode(false);
                setScale((s) => Math.min(2.8, Number((s + 0.15).toFixed(2))));
              }}
              aria-label="Aumenta zoom"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200"
            >
              <ZoomIn className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setShowMobileSheet(true)}
              aria-label="Altri strumenti"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-700 dark:text-zinc-200"
            >
              <SlidersHorizontal className="w-5 h-5" />
            </button>
          </div>
        </nav>
      )}

      {/* Mobile Jump-to-Page Modal */}
      {showPageJumpModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 md:hidden"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInt(pageInput, 10);
              if (!Number.isNaN(parsed)) jumpToPage(parsed);
              setShowPageJumpModal(false);
            }}
            className="w-full max-w-xs rounded-2xl bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-5 space-y-4 shadow-xl"
          >
            <h2 className="text-base font-semibold">Vai alla pagina</h2>
            <input
              type="number"
              min={1}
              max={numPages}
              autoFocus
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-800 px-3 text-base font-mono tabular-nums"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowPageJumpModal(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-stone-200 dark:border-zinc-700 text-sm font-medium"
              >
                Annulla
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[44px] rounded-xl bg-red-600 text-white text-sm font-medium"
              >
                Vai
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Bottom Sheet Tools */}
      {showMobileSheet && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end md:hidden"
          onClick={() => setShowMobileSheet(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white dark:bg-zinc-900 border-t border-stone-200 dark:border-zinc-800 p-5 pb-8 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-stone-300 dark:bg-zinc-700 rounded-full mx-auto mb-3" />
            <div className="flex items-center justify-between pb-2">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Strumenti documento
              </span>
              <button
                type="button"
                onClick={() => setShowMobileSheet(false)}
                aria-label="Chiudi menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setFitWidthMode(true);
                  recalcFitWidth();
                  setShowMobileSheet(false);
                }}
                className="min-h-[48px] px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 flex items-center gap-2.5 text-sm font-medium"
              >
                <Maximize2 className="w-4 h-4 shrink-0" />
                <span>Adatta schermo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRotation((r) => (r + 90) % 360);
                  setShowMobileSheet(false);
                }}
                className="min-h-[48px] px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 flex items-center gap-2.5 text-sm font-medium"
              >
                <RotateCw className="w-4 h-4 shrink-0" />
                <span>Ruota 90°</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowThumbnails(true);
                  setShowMobileSheet(false);
                }}
                className="min-h-[48px] px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 flex items-center gap-2.5 text-sm font-medium"
              >
                <PanelLeft className="w-4 h-4 shrink-0" />
                <span>Tutte le pagine</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNightPaper((n) => !n);
                  setShowMobileSheet(false);
                }}
                className="min-h-[48px] px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 flex items-center gap-2.5 text-sm font-medium"
              >
                {nightPaper ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
                <span>{nightPaper ? 'Carta chiara' : 'Carta notturna'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleDownload();
                  setShowMobileSheet(false);
                }}
                className="min-h-[48px] px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 flex items-center gap-2.5 text-sm font-medium"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Salva copia</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleTheme();
                  setShowMobileSheet(false);
                }}
                className="min-h-[48px] px-3 rounded-xl bg-stone-100 dark:bg-zinc-800 flex items-center gap-2.5 text-sm font-medium"
              >
                {isDark ? <Sun className="w-4 h-4 shrink-0" /> : <Moon className="w-4 h-4 shrink-0" />}
                <span>{isDark ? 'Tema chiaro' : 'Tema scuro'}</span>
              </button>
            </div>

            <div className="pt-2 flex justify-center">
              <PWAInstallButton variant="primary" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
