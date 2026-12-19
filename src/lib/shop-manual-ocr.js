import { createWorker } from 'tesseract.js';
import { manualAssets, startManualPdf, renderManualCanvas, hasSearchableText, canvasHasMarks } from './shop-manual-pdf';

import { needsManualOcr } from './shop-manual-auto';

export async function scanManual(manual, onProgress, signal, onlyPage=0, checkpoint) {
  const picks = manual.pages.filter(p=>onlyPage ? p.number === onlyPage : needsManualOcr(p,hasSearchableText));
  if(!picks.length) return manual.pages;
  const pages = manual.pages.slice();
  const segments = new Map(manual.pages.map((p,i)=>[p.number,i]));
  let worker,doc;
  let failed=0, recognized=0;
  try {
    const path = new URL(manualAssets+'ocr/',location.origin).href;
    onProgress('Starting local text recognition…');
    worker=await createWorker('eng',1,{workerPath:path+'worker.min.js',langPath:path,corePath:path+'tesseract-core-lstm.wasm.js',workerBlobURL:false,errorHandler:()=>{}});
    if(signal.aborted) return pages;
    doc=await startManualPdf(manual.file);
    for(let i=0;i<picks.length&&!signal.aborted;i++) {
      const prior = picks[i];
      onProgress('Reading page '+prior.number+' · '+(i+1)+' of '+picks.length+' to scan…');
      let page, image;
      try {
        page = await doc.getPage(prior.number);
        const render=renderManualCanvas(page,2000,2600);
        image=render.canvas;
        await render.task.promise;
        if(signal.aborted) break;
        let text='',confidence=0;
        if(canvasHasMarks(image)) {
          const answer=await worker.recognize(image);
          text=String(answer.data?.text||'').trim();
          confidence=Number(answer.data?.confidence)||0;
        }
        const usable=hasSearchableText(text) && confidence>=50;
        const p={...prior,ocrAttempted:true};
        // Keep real embedded text as the primary text; OCR adds a fallback.
        if(usable){p.ocrText=text;p.ocrConfidence=confidence;recognized++;}
        pages[segments.get(prior.number)]=p;
      } catch { failed++; }
      finally { if(image) image.width=image.height=1; page?.cleanup(); }
      if(checkpoint && (i+1)%12===0 && !signal.aborted) await checkpoint(pages.slice());
    }
    if(failed===picks.length && !recognized) throw Error('Could not read these scanned pages');
    return pages;
  } finally {
    await Promise.allSettled([worker?.terminate(),doc?.destroy()]);
  }
}
