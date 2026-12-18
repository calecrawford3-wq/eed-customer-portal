import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
GlobalWorkerOptions.workerSrc = worker;
export const manualAssets = '/assets/shop-manual-v2/';
export const MANUAL_INDEX_VERSION = 2;
export async function startManualPdf(file) {
  return getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: manualAssets + 'pdf/cmaps/', cMapPacked: true,
    standardFontDataUrl: manualAssets + 'pdf/standard_fonts/',
    wasmUrl: manualAssets + 'pdf/wasm/', iccUrl: manualAssets + 'pdf/iccs/',
    isEvalSupported: false, stopAtErrors: false, useSystemFonts: true,
    isOffscreenCanvasSupported: false, isImageDecoderSupported: false,
  }).promise;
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
      let page, text = '', textReadFailed = false;
      try { page = await doc.getPage(number); text = lineText(await page.getTextContent()); }
      catch { textReadFailed = true; }
      finally { page?.cleanup(); }
      pages.push({ number, text, textReadFailed });
      if (number === 1 || number % 20 === 0 || number === doc.numPages) progress(number, doc.numPages);
    }
    return { pages, outline: await getManualOutline(doc), indexVersion:MANUAL_INDEX_VERSION };
  } finally { await doc.destroy(); }
}

export function hasSearchableText(text) {
  // Ignore page numbers and running headers on otherwise image-only pages.
  return (String(text || '').match(/\p{L}{3,}/gu) || []).length >= 7;
}

export function renderManualCanvas(page, targetWidth = 1750, targetHeight = 2300) {
  const unit = page.getViewport({scale:1});
  const viewport = page.getViewport({scale:Math.min(4,targetWidth/unit.width,targetHeight/unit.height)});
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
  const canvasContext = canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  if(!canvasContext) throw Error('Canvas unavailable');
  const task = page.render({ canvas, canvasContext, viewport, background:'#ffffff' });
  return {canvas,task};
}

export function canvasHasMarks(canvas) {
  const tiny = document.createElement('canvas');
  tiny.width=120; tiny.height=155;
  const ctx=tiny.getContext('2d',{alpha:false,willReadFrequently:true});
  ctx.drawImage(canvas,0,0,tiny.width,tiny.height);
  const {data}=ctx.getImageData(0,0,tiny.width,tiny.height);
  for(let i=0;i<data.length;i+=4) if (Math.min(data[i],data[i+1],data[i+2])<235) return true;
  return false;
}
