export const needsManualOcr = (page, hasSearchableText) =>
  !page.ocrAttempted && !hasSearchableText(page.ocrText) && !hasSearchableText(page.text);

export function nextAutomaticManual(manuals, tried, indexVersion, hasSearchableText) {
  return manuals.find(m => !tried.has(m.id) && !m.autoOcrPaused &&
    (m.indexVersion !== indexVersion || m.pages.some(p => needsManualOcr(p,hasSearchableText))));
}

export function preserveManualOcr(fresh, previous) {
  const byNumber = new Map(previous.map(p=>[p.number,p]));
  return fresh.map(p=>{
    const old=byNumber.get(p.number);
    return old?.ocrText ? {...p,ocrText:old.ocrText,ocrConfidence:old.ocrConfidence,ocrAttempted:true} : p;
  });
}
