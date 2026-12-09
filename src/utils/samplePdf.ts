function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildPageStream(lines: Array<{ text: string; x: number; y: number; size: number; bold?: boolean }>): string {
  const ops: string[] = [];
  for (const line of lines) {
    const font = line.bold ? '/F2' : '/F1';
    ops.push('BT');
    ops.push(`${font} ${line.size} Tf`);
    ops.push(`1 0 0 1 ${line.x} ${line.y} Tm`);
    ops.push(`(${escapePdfText(line.text)}) Tj`);
    ops.push('ET');
  }
  return ops.join('\n');
}

export function createSampleItalianPdf(): { name: string; data: ArrayBuffer } {
  const page1Stream = buildPageStream([
    { text: 'FOGLIO — DOCUMENTO DI ESEMPIO', x: 56, y: 760, size: 10, bold: true },
    { text: 'Ricevuta & Guida Rapida alla Lettura', x: 56, y: 726, size: 22, bold: true },
    { text: 'Documento generato localmente per provare zoom, ricerca testo e navigazione.', x: 56, y: 698, size: 11 },
    { text: '1. Apertura automatica da Email e Messaggi', x: 56, y: 646, size: 14, bold: true },
    { text: 'Quando installi Foglio come applicazione sul tuo telefono o computer,', x: 56, y: 622, size: 11 },
    { text: 'il sistema operativo registra Foglio tra i lettori ufficiali per i file PDF.', x: 56, y: 604, size: 11 },
    { text: 'Su Android: tocca un allegato su Gmail, WhatsApp o Telegram, scegli', x: 56, y: 574, size: 11 },
    { text: 'Condividi oppure Apri con e seleziona Foglio.', x: 56, y: 556, size: 11 },
    { text: 'Su Windows / macOS: fai clic destro su qualsiasi file PDF scaricato,', x: 56, y: 526, size: 11 },
    { text: 'seleziona Apri con -> Foglio e imposta come app predefinita.', x: 56, y: 508, size: 11 },
    { text: '2. Riepilogo Documento di Prova', x: 56, y: 454, size: 14, bold: true },
    { text: 'Numero riferimento: FT-2026-0482', x: 56, y: 428, size: 11 },
    { text: 'Data emissione: 09 Dicembre 2026', x: 56, y: 410, size: 11 },
    { text: 'Totale imponibile: EUR 120,00', x: 56, y: 392, size: 11 },
    { text: 'IVA (22%): EUR 26,40', x: 56, y: 374, size: 11 },
    { text: 'Totale documento: EUR 146,40', x: 56, y: 350, size: 12, bold: true },
    { text: 'Pagina 1 di 2 — Scorri in basso o usa le frecce per cambiare pagina.', x: 56, y: 72, size: 10 },
  ]);

  const page2Stream = buildPageStream([
    { text: 'FOGLIO — PAGINA 2', x: 56, y: 760, size: 10, bold: true },
    { text: 'Privacy, Ricerca e Modalita Offline', x: 56, y: 726, size: 20, bold: true },
    { text: 'Tutti i documenti vengono elaborati esclusivamente sul tuo dispositivo.', x: 56, y: 690, size: 11 },
    { text: 'Nessun file viene caricato su server esterni o cloud di terze parti.', x: 56, y: 672, size: 11 },
    { text: 'Funzioni disponibili nella barra di lettura:', x: 56, y: 626, size: 13, bold: true },
    { text: '- Ricerca istantanea nel testo (prova a cercare "fattura" o "Android")', x: 56, y: 600, size: 11 },
    { text: '- Selezione e copia diretta del testo per codici IBAN o riferimenti', x: 56, y: 580, size: 11 },
    { text: '- Rotazione delle pagine scansionate di 90 gradi', x: 56, y: 560, size: 11 },
    { text: '- Modalita lettura notturna per affaticare meno la vista', x: 56, y: 540, size: 11 },
    { text: '- Cronologia locale dei documenti recenti con memoria ultima pagina', x: 56, y: 520, size: 11 },
    { text: 'Codice di verifica test: IBAN IT60X0542811101000000123456', x: 56, y: 468, size: 11, bold: true },
    { text: 'Pagina 2 di 2', x: 56, y: 72, size: 10 },
  ]);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 8 0 R >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `7 0 obj\n<< /Length ${page1Stream.length} >>\nstream\n${page1Stream}\nendstream\nendobj\n`,
    `8 0 obj\n<< /Length ${page2Stream.length} >>\nstream\n${page2Stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const encoder = new TextEncoder();
  return {
    name: 'Documento_Esempio_Foglio.pdf',
    data: encoder.encode(pdf).buffer,
  };
}
