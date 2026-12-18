import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
GlobalWorkerOptions.workerSrc = worker;
export async function startManualPdf(file) {
  return getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, stopAtErrors: true, useSystemFonts: true }).promise;
}
function lineText({ items }) {
  let text = '', prevY;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const y = item.transform?.[5];
    if (prevY != null && y != null && Math.abs(y - prevY) > Math.max(2, (item.height || 8) * 0.45) && !text.endsWith('\n')) text += '\n';
    text += item.str + (item.hasEOL ? '\n' : ' ');
    prevY = y;
  }
  return text;
}
async function getManualOutline(doc) {
  const outline = [];
  async function walk(items, depth = 0) {
    for (const item of items || []) {
      if (outline.length >= 600 || depth > 12) break;
      if (item.dest) {
        try {
          const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
          const index = Number.isInteger(dest?.[0]) ? dest[0] : dest?.[0] ? await doc.getPageIndex(dest[0]) : -1;
          if (index >= 0 && index < doc.numPages && item.title?.trim()) outline.push({ title: item.title.trim().slice(0, 160), page: index + 1, depth });
        } catch { /* Unsupported bookmark destination. */ }
      }
      await walk(item.items, depth + 1);
    }
  }
  await walk(await doc.getOutline().catch(() => null));
  return outline;
}
export async function indexManual(file, progress) {
  const doc = await startManualPdf(file);
  try {
    if (doc.numPages > 1500) throw new Error('Use a PDF with 1,500 pages or fewer.');
    const pages = [];
    for (let number = 1; number <= doc.numPages; number++) {
      const page = await doc.getPage(number);
      let text = '';
      try { text = lineText(await page.getTextContent()); } catch { /* Page remains browseable. */ }
      pages.push({ number, text });
      page.cleanup();
      if (number === 1 || number % 20 === 0 || number === doc.numPages) progress(number, doc.numPages);
    }
    return { pages, outline: await getManualOutline(doc) };
  } finally { await doc.destroy(); }
}
