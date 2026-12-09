import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  FileText,
  FolderOpen,
  Moon,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  formatFileSize,
  formatRelativeDate,
  type RecentPdfSummary,
} from '../utils/pdfStorage';

interface WelcomeScreenProps {
  recentDocs: RecentPdfSummary[];
  isDark: boolean;
  errorBanner: string | null;
  onDismissError: () => void;
  onToggleTheme: () => void;
  onPickFile: () => void;
  onFileDropped: (file: File) => void;
  onOpenRecent: (id: string) => void;
  onDeleteRecent: (id: string) => void;
  onOpenSample: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  recentDocs,
  isDark,
  errorBanner,
  onDismissError,
  onToggleTheme,
  onPickFile,
  onFileDropped,
  onOpenRecent,
  onDeleteRecent,
  onOpenSample,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const { isInstalled } = usePWAInstall();

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileDropped(file);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-stone-100 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-stone-100/90 dark:bg-zinc-950/90 backdrop-blur-md border-b border-stone-200 dark:border-zinc-800 px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
        <a
          href="/"
          className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0"
        >
          Foglio
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-600 dark:text-zinc-400">
          {recentDocs.length > 0 && (
            <a
              href="#recenti"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Documenti recenti
            </a>
          )}
          <a
            href="#apertura-automatica"
            className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Apertura automatica
          </a>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Passa al tema chiaro' : 'Passa al tema scuro'}
            className="min-h-[44px] min-w-[44px] md:min-h-[40px] md:min-w-[40px] flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-stone-200/70 dark:hover:bg-zinc-800 transition cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <div className="hidden sm:block">
            <PWAInstallButton />
          </div>
          <button
            type="button"
            onClick={onPickFile}
            className="min-h-[44px] md:min-h-[40px] px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            Apri PDF
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-8 py-8 sm:py-12 space-y-12">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-3 text-sm text-red-800 dark:text-red-200"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={onDismissError}
              className="text-xs font-semibold underline shrink-0 cursor-pointer"
            >
              Chiudi
            </button>
          </div>
        )}

        {/* Primary Focal Anchor: Dropzone & Instant Open */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center space-y-4">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100 leading-[1.15] text-balance">
              Apri al volo i PDF ricevuti via email e messaggi.
            </h1>
            <p className="text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-md">
              Un lettore essenziale e veloce che resta sul tuo dispositivo. Installalo per aprire gli allegati PDF direttamente da Gmail, WhatsApp o dal tuo computer.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onPickFile}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Scegli un file PDF</span>
              </button>
              <PWAInstallButton variant="subtle" />
            </div>
            <div>
              <button
                type="button"
                onClick={onOpenSample}
                className="text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4 transition cursor-pointer"
              >
                Prova con un PDF di esempio
              </button>
            </div>
          </div>

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={onPickFile}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onPickFile();
              }
            }}
            className={`lg:col-span-7 min-h-[240px] sm:min-h-[280px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center text-center p-8 transition cursor-pointer ${
              isDragOver
                ? 'border-red-600 bg-red-50/70 dark:bg-red-950/20'
                : 'border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-stone-400 dark:hover:border-zinc-600'
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-stone-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center mb-4">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {isDragOver ? 'Rilascia il file per leggerlo' : 'Trascina qui un documento PDF'}
            </p>
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400 max-w-xs">
              Oppure tocca questo riquadro per selezionare un allegato salvato sul telefono o sul PC.
            </p>
          </div>
        </section>

        {/* Recent Documents */}
        {recentDocs.length > 0 && (
          <section id="recenti" className="space-y-4">
            <div className="flex items-baseline justify-between border-b border-stone-200 dark:border-zinc-800 pb-3">
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Documenti recenti
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                {recentDocs.length} salvati in locale
              </span>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-stone-200 dark:border-zinc-800 divide-y divide-stone-100 dark:divide-zinc-800 overflow-hidden">
              {recentDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 px-4 sm:px-5 min-h-[64px] hover:bg-stone-50 dark:hover:bg-zinc-800/50 transition"
                >
                  <button
                    type="button"
                    onClick={() => onOpenRecent(doc.id)}
                    className="flex-1 min-w-0 py-3 flex items-center gap-3.5 text-left cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-stone-100 dark:bg-zinc-800 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {doc.name}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 font-mono tabular-nums">
                        <span>{formatFileSize(doc.size)}</span>
                        {doc.totalPages > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              Pag. {doc.lastPage} di {doc.totalPages}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeDate(doc.lastOpenedAt)}</span>
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0 hidden sm:block" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteRecent(doc.id)}
                    aria-label={`Rimuovi ${doc.name} dai recenti`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-stone-100 dark:hover:bg-zinc-800 transition cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* How Automatic Opening Works */}
        <section
          id="apertura-automatica"
          className="pt-4 border-t border-stone-200 dark:border-zinc-800 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                Come farlo aprire automaticamente quando clicchi un PDF
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                Per associare Foglio ai file PDF di email e messaggi basta installarlo una volta sola.
              </p>
            </div>
            {isInstalled && (
              <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>App installata sul dispositivo</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-stone-200 dark:border-zinc-800 p-6 space-y-2">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                01. Installa Foglio sul dispositivo
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Premi <strong>Installa app</strong> qui sopra (o usa <em>Condividi → Aggiungi a schermata Home</em> su iPhone). Il browser registra Foglio come lettore PDF nativo.
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-stone-200 dark:border-zinc-800 p-6 space-y-2">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                02. Da Email, WhatsApp o Telegram
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Su Android tocca l'allegato e scegli <strong>Apri con</strong> oppure <strong>Condividi → Foglio</strong>. Su PC fai clic destro sul PDF scaricato → <strong>Apri con → Foglio</strong>.
              </p>
            </div>

            <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-stone-200 dark:border-zinc-800 p-6 space-y-2">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                03. Privato e sempre offline
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Ogni file viene aperto localmente nella memoria del dispositivo. Nessun documento viene inviato a server esterni e funziona anche senza internet.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
