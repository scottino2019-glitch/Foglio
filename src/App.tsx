import { useCallback, useEffect, useRef, useState } from 'react';
import { PDFViewer } from './components/PDFViewer';
import { WelcomeScreen } from './components/WelcomeScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  buildDocId,
  consumeSharedPdfFromCache,
  deleteRecentPdf,
  listRecentPdfs,
  loadRecentPdf,
  saveRecentPdf,
  type RecentPdfSummary,
} from './utils/pdfStorage';
import { createSampleItalianPdf } from './utils/samplePdf';

interface ActiveDocument {
  id: string;
  name: string;
  data: ArrayBuffer;
  initialPage: number;
}

interface LaunchParams {
  files?: Array<{
    getFile: () => Promise<File>;
  }>;
}

interface LaunchQueueWindow extends Window {
  launchQueue?: {
    setConsumer: (consumer: (launchParams: LaunchParams) => void) => void;
  };
}

export default function App() {
  const [activeDoc, setActiveDoc] = useState<ActiveDocument | null>(null);
  const [recentDocs, setRecentDocs] = useState<RecentPdfSummary[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('foglio-theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    window.localStorage.setItem('foglio-theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  const refreshRecentDocs = useCallback(async () => {
    const docs = await listRecentPdfs();
    setRecentDocs(docs);
  }, []);

  const openArrayBuffer = useCallback(
    async (name: string, data: ArrayBuffer, initialPage = 1) => {
      setErrorBanner(null);
      const id = buildDocId(name, data.byteLength);
      const existing = await loadRecentPdf(id);
      const resumePage = existing && existing.lastPage > 1 ? existing.lastPage : initialPage;

      await saveRecentPdf({
        id,
        name,
        size: data.byteLength,
        lastOpenedAt: Date.now(),
        lastPage: resumePage,
        totalPages: existing?.totalPages ?? 0,
        data,
      });

      setActiveDoc({
        id,
        name,
        data,
        initialPage: resumePage,
      });
      void refreshRecentDocs();
    },
    [refreshRecentDocs]
  );

  const openFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      if (file.type && file.type !== 'application/pdf' && !lower.endsWith('.pdf')) {
        setErrorBanner(`Il file "${file.name}" non è un documento PDF.`);
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        await openArrayBuffer(file.name, buffer, 1);
      } catch {
        setErrorBanner('Impossibile leggere il file selezionato.');
      }
    },
    [openArrayBuffer]
  );

  // Initial load: recent docs + Web Share Target pickup + File Handling launchQueue
  useEffect(() => {
    void refreshRecentDocs();

    // 1. Check if launched via Android Web Share Target (/?shared=1)
    const params = new URLSearchParams(window.location.search);
    if (params.get('shared') === '1') {
      window.history.replaceState({}, '', '/');
      void consumeSharedPdfFromCache().then((shared) => {
        if (shared) {
          void openArrayBuffer(shared.name, shared.data, 1);
        } else {
          setErrorBanner('Non è stato possibile recuperare il PDF condiviso.');
        }
      });
    } else if (params.get('share_error') === '1') {
      window.history.replaceState({}, '', '/');
      setErrorBanner('Il file condiviso non era un PDF valido.');
    }

    // 2. Register File Handling API consumer (desktop/Android installed PWA file click)
    const win = window as LaunchQueueWindow;
    if (win.launchQueue?.setConsumer) {
      win.launchQueue.setConsumer((launchParams) => {
        const firstHandle = launchParams.files?.[0];
        if (!firstHandle) return;
        void firstHandle.getFile().then((file) => {
          void openFile(file);
        });
      });
    }
  }, [openArrayBuffer, openFile, refreshRecentDocs]);

  // Global drag-and-drop so dropping a PDF anywhere works even inside the viewer
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!activeDoc) return; // WelcomeScreen handles its own dropzone
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        void openFile(file);
      }
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [activeDoc, openFile]);

  const handleOpenRecent = async (id: string) => {
    const stored = await loadRecentPdf(id);
    if (!stored) {
      setErrorBanner('Documento non più presente nella memoria locale.');
      void refreshRecentDocs();
      return;
    }
    setActiveDoc({
      id: stored.id,
      name: stored.name,
      data: stored.data,
      initialPage: stored.lastPage || 1,
    });
  };

  const handleDeleteRecent = async (id: string) => {
    await deleteRecentPdf(id);
    void refreshRecentDocs();
  };

  const handleOpenSample = () => {
    const sample = createSampleItalianPdf();
    void openArrayBuffer(sample.name, sample.data, 1);
  };

  const handleLoadedMeta = useCallback(
    (totalPages: number) => {
      if (!activeDoc) return;
      void saveRecentPdf({
        id: activeDoc.id,
        name: activeDoc.name,
        size: activeDoc.data.byteLength,
        lastOpenedAt: Date.now(),
        lastPage: activeDoc.initialPage,
        totalPages,
        data: activeDoc.data,
      }).then(() => refreshRecentDocs());
    },
    [activeDoc, refreshRecentDocs]
  );

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) {
            void openFile(file);
          }
        }}
      />

      {activeDoc ? (
        <PDFViewer
          docId={activeDoc.id}
          fileName={activeDoc.name}
          fileData={activeDoc.data}
          initialPage={activeDoc.initialPage}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          onClose={() => {
            setActiveDoc(null);
            void refreshRecentDocs();
          }}
          onOpenNewFile={() => fileInputRef.current?.click()}
          onLoadedMeta={handleLoadedMeta}
        />
      ) : (
        <WelcomeScreen
          recentDocs={recentDocs}
          isDark={isDark}
          errorBanner={errorBanner}
          onDismissError={() => setErrorBanner(null)}
          onToggleTheme={() => setIsDark((d) => !d)}
          onPickFile={() => fileInputRef.current?.click()}
          onFileDropped={(file) => void openFile(file)}
          onOpenRecent={(id) => void handleOpenRecent(id)}
          onDeleteRecent={(id) => void handleDeleteRecent(id)}
          onOpenSample={handleOpenSample}
        />
      )}

      <OfflineIndicator />
    </>
  );
}
