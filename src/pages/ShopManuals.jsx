import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, Maximize, Mic, Search, Square, Upload } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { ENGINES, MANUAL_SECTIONS, searchManuals, suggestManualMetadata, resolveManualCoverage } from '@/lib/shop-manual-search';
import { loadManuals, removeManual, saveManual } from '@/lib/shop-manual-store';
import { indexManual, startManualPdf, renderManualCanvas, canvasHasMarks, hasSearchableText, MANUAL_INDEX_VERSION } from '@/lib/shop-manual-pdf';

import { nextAutomaticManual, preserveManualOcr, needsManualOcr } from '@/lib/shop-manual-auto';

const button = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2 font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 disabled:opacity-40';
const quiet = button + ' border border-slate-600 bg-slate-800 hover:bg-slate-700';
const input = 'min-h-12 w-full rounded-xl border border-slate-500 bg-slate-900 px-3 py-2 text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-300';
const yearLabel = m => m.firstYear === m.lastYear ? m.firstYear : m.firstYear + '–' + m.lastYear;

function ManualPage({ manual, number }) {
  const pdf = useRef(null);
  const [render,setRender] = useState(null);
  const [url,setUrl] = useState(null);
  const [native,setNative] = useState(false);
  const page = manual.pages[number-1];
  const pageResult = render?.file===manual.file && render?.number===number ? render : null;
  useEffect(()=>{
    const link = URL.createObjectURL(manual.file.slice(0,manual.file.size,'application/pdf'));
    setUrl({file:manual.file,link});
    const promise = startManualPdf(manual.file);
    pdf.current = promise;
    promise.catch(()=>{});
    return ()=>{ URL.revokeObjectURL(link); promise.then(doc=>doc.destroy()).catch(()=>{}); };
  },[manual.file]);
  useEffect(()=>{
    let active=true,job,sourceUrl,renderedCanvas,sourcePage;
    (async ()=>{
      const doc=await pdf.current;
      if(!active||!doc)return;
      sourcePage=await doc.getPage(number);
      if(!active)return;
      const output=renderManualCanvas(sourcePage);
      job=output.task;
      renderedCanvas=output.canvas;
      await job.promise;
      if(!active)return;
      if(!canvasHasMarks(renderedCanvas)){
        setRender({file:manual.file,number,blank:true});
        return;
      }
      const blob=await new Promise(resolve=>renderedCanvas.toBlob(resolve,'image/png'));
      if(!active)return;
      if(!blob)throw Error('No preview image');
      sourceUrl=URL.createObjectURL(blob);
      setRender({file:manual.file,number,sourceUrl});
    })().catch(()=>{if(active)setRender({file:manual.file,number,blank:true});})
    .finally(()=>{if(renderedCanvas)renderedCanvas.width=renderedCanvas.height=1;sourcePage?.cleanup();});
    return ()=>{active=false;job?.cancel();if(sourceUrl)URL.revokeObjectURL(sourceUrl);};
  },[manual.file,number]);
  const nativeUrl=url?.file===manual.file ? url.link+'#page='+number : '';
  const bodyText=hasSearchableText(page?.text)?page.text.trim():page?.ocrText?.trim()||page?.text?.trim();
  return <div className="min-w-0 rounded-xl border border-slate-700 bg-slate-900 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3"><strong>Original manual · PDF page {number} of {manual.pages.length}</strong>{nativeUrl && <div className="flex flex-wrap gap-2"><button type="button" className={quiet} aria-pressed={native} onClick={()=>setNative(!native)}>{native?'Use page preview':'Use browser PDF viewer'}</button><a className={quiet} href={nativeUrl} target="_blank" rel="noreferrer"><ExternalLink size={18}/>Open PDF</a></div>}</div>
    {native && nativeUrl ? <iframe key={nativeUrl} title={'Original PDF page '+number} src={nativeUrl} className="h-[70vh] min-h-80 w-full rounded border border-slate-700 bg-white"/> : <>
      {!pageResult && <div role="status" className="p-6 text-slate-300">Opening page…</div>}
      {pageResult?.blank && <p role="status" className="p-4 text-amber-200">The app preview is blank for this page. Try <b>Use browser PDF viewer</b> or <b>Open PDF</b> above. Some pages in manuals are intentionally blank.</p>}
      {pageResult?.sourceUrl && <img src={pageResult.sourceUrl} alt={'Original PDF page '+number} className="mx-auto block h-auto max-w-full rounded bg-white"/>}
    </>}
    {bodyText && <details className="mt-3 rounded border border-slate-700 p-3"><summary className="cursor-pointer font-bold">{page?.ocrText&&!hasSearchableText(page?.text)?'Text recognized from this page image':'Text extracted from this page'}</summary><p className="mt-2 whitespace-pre-wrap break-words">{bodyText}</p></details>}
  </div>;
}

export default function ShopManuals() {
  const { user } = useAuth();
  const owner = user?.id || user?.email || '';
  const [shelf, setShelf] = useState({ owner: '', manuals: [] });
  const manuals = shelf.owner === owner ? shelf.manuals : [];
  const [engine, setEngine] = useState('');
  const [year, setYear] = useState('');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [view, setView] = useState(null);
  const [file, setFile] = useState(null);
  const [draft, setDraft] = useState({ engine:'',firstYear:'',lastYear:'',throughCurrent:false });
  const currentYear = new Date().getFullYear();
  const [progress, setProgress] = useState('');
  const [notice, setNotice] = useState('');
  const [listening, setListening] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [removeId, setRemoveId] = useState('');
  const speech = useRef(null);
  const scanController = useRef(null);
  const triedAutomatic = useRef(new Set());
  const mounted = useRef(false);
  const currentOwner = useRef(owner);
  currentOwner.current=owner;
  useEffect(()=>{
    mounted.current=true; triedAutomatic.current.clear();
    return ()=>{ mounted.current=false; scanController.current?.abort(); };
  },[owner]);
  const pauseScan = () => {
    const scan=scanController.current;
    if(scan){scan.pauseRequested=true;scan.abort();}
  };
  const root = useRef(null);
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const active = manuals.find(m => m.id === view?.id);
  const result = useMemo(() => submitted && shelf.owner === owner ? searchManuals(manuals, submitted, { engine, year: year.length === 4 ? year : '' }) : null, [shelf, owner, submitted, engine, year]);
  useEffect(() => {
    let live = true;
    if (owner) loadManuals(owner).then(manuals => { if(live) setShelf({ owner, manuals }); }).catch(() => { if(live) setNotice('This browser could not open local manual storage. Try regular Chrome, not Incognito.'); });
    return () => { live = false; };
  }, [owner]);
  useEffect(() => () => { if (speech.current) { speech.current.onend = null; speech.current.onerror = null; speech.current.onresult = null; speech.current.abort(); speech.current = null; } }, []);
  function search(value) { setQuery(value); setSubmitted(value.trim()); setView(null); setNotice(''); }
  function useMic() {
    if (!Recognition) { setNotice('Voice search isn’t available in this browser. Use Chrome or type your question.'); return; }
    if (speech.current) { speech.current.stop(); return; }
    const recognition = new Recognition();
    speech.current = recognition;
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => { setNotice(''); setListening(true); };
    recognition.onresult = event => { const value = event.results?.[0]?.[0]?.transcript?.trim(); if(value) search(value); };
    recognition.onerror = event => setNotice(event.error === 'not-allowed' || event.error === 'audio-capture'
      ? 'No microphone access. Check Chrome and Windows microphone permissions, or type your question.'
      : 'Didn’t catch that. Try again or type your question.');
    recognition.onend = () => { speech.current = null; setListening(false); };
    try { recognition.start(); } catch { speech.current = null; setListening(false); setNotice('Could not start the microphone. Try typing instead.'); }
  }
  async function add(e) {
    e.preventDefault();
    if (!owner || !file || progress) return;
    const coverage = resolveManualCoverage(draft, currentYear);
    if (!draft.engine || !coverage) { setNotice('Confirm the engine and model years before adding this manual. The first year cannot be later than the last year.'); return; }
    if (file.size > 150 * 1024 * 1024) { setNotice('This PDF exceeds 150 MB. Split the manual into chapters and add them separately.'); return; }
    setNotice(''); setProgress('Opening PDF…');
    try {
      const index = await indexManual(file, (page, total) => setProgress('Indexing page '+page+' of '+total+'…'));
      const manual = { owner, id: crypto.randomUUID(), title: file.name.replace(/\.pdf$/i,''), engine: draft.engine, ...coverage, file, ...index };
      await saveManual(manual);
      setShelf(prev => ({owner, manuals:[...prev.manuals,manual]})); setShowImport(false); setFile(null);
      setView({ id: manual.id, page: 1, manualOnly:true });
      setNotice(index.pages.some(p=>needsManualOcr(p,hasSearchableText)) ? 'Manual saved. Text recognition will scan pages that need it automatically.' : 'Manual indexed and saved in this browser.');
    } catch(error) {
      setNotice(error?.name === 'QuotaExceededError' ? 'This browser is out of manual storage. Free some local space and retry.'
        : 'Could not add this PDF. Check that it opens without a password and is under 1,500 pages.');
    } finally { setProgress(''); }
  }
  async function runScan(manual,onlyPage=0,{ rebuild=false }={}) {
    if(progress||scanController.current||!manual)return;
    const stop = new AbortController();
    const belongs=()=>mounted.current && currentOwner.current===manual.owner;
    scanController.current = stop;
    triedAutomatic.current.add(manual.id);
    setNotice(''); setProgress(rebuild?'Reopening saved PDF…':'Starting local text recognition…');
    let latest=manual;
    const report=value=>{if(!stop.signal.aborted && belongs())setProgress(value);};
    async function persist(updated) {
      if(!belongs())return;
      await saveManual(updated);
      latest=updated;
      if(belongs()) setShelf(prev=>prev.owner!==manual.owner?prev:({...prev,manuals:prev.manuals.map(m=>m.id===manual.id?updated:m)}));
    }
    try {
      if(rebuild) {
        const index=await indexManual(manual.file,(p,total)=>report('Checking saved PDF · page '+p+' of '+total+'…'));
        if(!belongs())return;
        if(!stop.signal.aborted) await persist({...manual,...index,autoOcrPaused:false,pages:preserveManualOcr(index.pages,manual.pages)});
      }
      if(!stop.signal.aborted && (onlyPage || latest.pages.some(p=>needsManualOcr(p,hasSearchableText)))) {
        const {scanManual}=await import('@/lib/shop-manual-ocr');
        const source=latest;
        const pages=await scanManual(source,report,stop.signal,onlyPage,
          batch=>stop.signal.aborted?undefined:persist({...source,pages:batch,autoOcrPaused:false}));
        if(!belongs())return;
        latest={...source,pages};
      }
      await persist({...latest,autoOcrPaused:Boolean(stop.pauseRequested) || (Boolean(onlyPage) && Boolean(manual.autoOcrPaused))});
      if(!belongs())return;
      const n=latest.pages.filter(p=>hasSearchableText(p.text)||hasSearchableText(p.ocrText)).length;
      const pending=latest.pages.some(p=>needsManualOcr(p,hasSearchableText));
      setNotice((stop.signal.aborted?'Scan paused. ':pending?'Some pages could not be processed. ':'Index ready. ')+
       n+' of '+latest.pages.length+' pages have searchable text.'+
       (stop.signal.aborted||pending?' Use Scan pages missing text to continue.':' Verify any specifications against the original page.'));
    }catch{
      if(belongs())setNotice('Text recognition could not finish. Your saved PDF and existing index are safe. Choose Scan pages missing text to try again.');
    }finally{
      if(scanController.current===stop){scanController.current=null;if(mounted.current)setProgress('');}
    }
  }
  useEffect(()=>{
    if(!owner || shelf.owner!==owner || progress || showImport || removeId || scanController.current)return;
    const manual=nextAutomaticManual(shelf.manuals,triedAutomatic.current,MANUAL_INDEX_VERSION,hasSearchableText);
    if(!manual)return;
    void runScan(manual,0,{rebuild:manual.indexVersion!==MANUAL_INDEX_VERSION});
  },[shelf,owner,progress,showImport,removeId]);
  async function deleteManual() {
    try {
      await removeManual(owner, removeId);
      setShelf(prev => ({owner, manuals: prev.manuals.filter(m => m.id !== removeId)}));
      if (view?.id === removeId) setView(null);
      setRemoveId(''); setNotice('Manual removed from this browser. Your original file was not changed.');
    } catch { setNotice('Could not remove this manual.'); }
  }
  const hit = !view?.manualOnly && (view ? result?.hits.find(h => h.manual.id === view.id && h.page === view.matchPage) : result?.hits[0]);
  const visible = active ?? hit?.manual;
  const page = active ? view.page : hit?.page;
  const [jump, setJump] = useState('');
  const topicLinks = useMemo(() => !visible || visible.outline?.length ? [] : MANUAL_SECTIONS.flatMap(([title,q]) => {
    const top = searchManuals([visible], q).hits[0];
    return top ? [{ title, page: top.page }] : [];
  }), [visible]);
  useEffect(() => { setJump(String(page || '')); }, [visible?.id, page]);
  const jumpTo = n => {
    if(!visible || !Number.isInteger(n) || n < 1 || n > visible.pages.length) return;
    setView({ id:visible.id, page:n, manualOnly:!hit, matchPage:hit?.page });
  };
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (root.current?.requestFullscreen) root.current.requestFullscreen().catch(() => setNotice('Fullscreen isn’t available here. Use F11 in Chrome.'));
    else setNotice('Use F11 in Chrome to enter fullscreen.');
  };
  const shownManuals = manuals.filter(m => (!engine || m.engine === engine) && (!year || m.firstYear <= Number(year) && m.lastYear >= Number(year)));
  return <div ref={root} className="min-h-screen overflow-auto bg-slate-950 p-4 text-slate-100 md:p-7">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-black uppercase tracking-[.24em] text-sky-300">Elite · Build station</p><h1 className="mt-1 text-3xl font-black md:text-5xl">Shop Manuals</h1></div>
      <div className="flex flex-wrap gap-2"><button className={quiet} onClick={()=>setShowImport(v=>!v)} disabled={Boolean(progress)}><Upload size={19}/>Add PDF</button><button className={quiet} onClick={toggleFull}><Maximize size={19}/>Fullscreen</button></div>
    </header>
    <form className="mt-6 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();search(query);}}>
      <input value={query} onChange={e=>setQuery(e.target.value)} className={input+' min-w-[15rem] flex-1 text-lg'} aria-label="Ask or search the manuals" placeholder="Example: What are the torque specs for a 2024 Suzuki cylinder head?" maxLength={240}/>
      <button className={button+' bg-sky-300 text-slate-950 hover:bg-sky-200'} type="submit"><Search size={21}/>Search</button>
      <button className={quiet} type="button" onClick={useMic} aria-pressed={listening}>{listening?<Square size={20}/>:<Mic size={20}/>} {listening?'Listening…':'Ask by voice'}</button>
    </form>
    <div className="mt-3 flex flex-wrap items-end gap-3">
      <label className="w-56 text-sm">Engine<select className={input+' mt-1'} value={engine} onChange={e=>{setEngine(e.target.value);setView(null);}}><option value="">All engines</option>{Object.entries(ENGINES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label className="w-32 text-sm">Model year<input className={input+' mt-1'} value={year} onChange={e=>{setYear(e.target.value.replace(/\D/g,'').slice(0,4));setView(null);}} placeholder="All years" inputMode="numeric"/></label>
      <span className="pb-2 text-sm text-slate-300">Mic listens only when pressed. Your browser may use its speech service.</span>
    </div>
    {progress && !showImport && <div className="mt-3 flex items-center gap-3 text-sky-200" role="status">{progress}{scanController.current && <button type="button" className={quiet} onClick={pauseScan}>Pause scan</button>}</div>}
    {notice && <p role="status" className="mt-3 rounded-lg border border-sky-700 bg-sky-950 px-4 py-3">{notice}</p>}
    {showImport && <form onSubmit={add} className="mt-5 rounded-xl border border-slate-600 bg-slate-900 p-4">
      <h2 className="text-xl font-bold">Add a service manual</h2>
      <p className="my-2 text-slate-300">Choose a PDF and confirm its coverage from the cover or publisher. The portal checks the whole PDF and automatically reads pages without searchable text. Keep this tab open while it works. The PDF and index stay in this browser, under this portal login.</p>
      <fieldset disabled={Boolean(progress)} className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_1fr_auto] md:items-end">
        <label className="text-sm">PDF file<input className={input+' mt-1'} type="file" accept="application/pdf,.pdf" required onChange={e=>{const next=e.target.files?.[0];setFile(next);setDraft({ ...suggestManualMetadata(next?.name), throughCurrent:false });}}/></label>
        <label className="text-sm">Engine<select required className={input+' mt-1'} value={draft.engine} onChange={e=>setDraft({...draft,engine:e.target.value})}><option value="">Select engine</option>{Object.entries(ENGINES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label className="text-sm">First year<input className={input+' mt-1'} type="number" min="1990" max="2049" required value={draft.firstYear} onChange={e=>setDraft({...draft,firstYear:e.target.value})}/></label>
        <label className="text-sm">Last year<input className={input+' mt-1'} type="number" min="1990" max="2049" value={draft.throughCurrent ? currentYear : draft.lastYear} disabled={draft.throughCurrent} onChange={e=>setDraft({...draft,lastYear:e.target.value})}/></label>
        <button className={button+' bg-sky-300 text-slate-950'} type="submit">Index manual</button>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-bold md:col-span-full">
          <input type="checkbox" className="h-5 w-5 accent-sky-400" checked={draft.throughCurrent} onChange={e=>setDraft({...draft,throughCurrent:e.target.checked})}/>
          Through current year ({currentYear})
        </label>
        <p className="text-sm text-slate-300 md:col-span-full">Only select this if the manual covers {currentYear}. Future years are not added automatically. Leave Last year blank for a single-year manual.</p>
      </fieldset>
      {progress && <div role="status" className="mt-3 flex items-center gap-3 text-sky-200">{progress}{scanController.current && <button type="button" className={quiet} onClick={pauseScan}>Pause scan</button>}</div>}
    </form>}
    {result?.topicLabel && result.hits.length > 0 && !view?.manualOnly && <p className="mt-4 text-sky-200">Looking up <strong>{result.topicLabel}</strong>{result.engine && result.year ? ' · ' + result.year + ' ' + ENGINES[result.engine] : ''}</p>}
    {result?.error && !view?.manualOnly && <p className="mt-4 rounded-xl border border-amber-600 bg-amber-950 p-3 text-amber-100" role="status">{result.error}</p>}
    <div className="mt-6 grid min-w-0 gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <aside className="space-y-4">
        <section className="rounded-xl border border-slate-700 bg-slate-900 p-3">
          <h2 className="flex items-center gap-2 text-xl font-bold"><BookOpen size={20}/>Manual library</h2>
          {!shownManuals.length && <p className="mt-2 text-slate-300">{manuals.length?'No manuals match these filters.':'Add an OEM PDF to start searching.'}</p>}
          <ul className="mt-2 space-y-2">{Object.entries(ENGINES).filter(([key])=>shownManuals.some(m=>m.engine===key)).map(([key,label])=><li key={key}>
            <h3 className="mb-1 text-sm font-bold text-sky-200">{label}</h3>
            {shownManuals.filter(m=>m.engine===key).map(m=><div key={m.id} className="mb-1"><button className="block w-full break-words rounded-lg bg-slate-800 px-3 py-2 text-left hover:bg-slate-700" onClick={()=>setView({id:m.id,page:1,manualOnly:true})}>{m.title} <span className="block text-sm text-slate-300">{yearLabel(m)} · {m.pages.length} pages{m.indexVersion !== MANUAL_INDEX_VERSION ? ' · index update available' : ''}</span></button>{showImport && <button disabled={Boolean(progress)} className="mt-1 text-sm text-slate-300 underline" onClick={()=>setRemoveId(m.id)}>Remove from this browser</button>}</div>)}
          </li>)}</ul>
          {removeId && <div className="mt-2 rounded-lg border border-amber-700 p-3"><p>Remove this PDF and index from this browser?</p><div className="mt-2 flex gap-2"><button className={quiet} onClick={deleteManual}>Remove</button><button className={quiet} onClick={()=>setRemoveId('')}>Cancel</button></div></div>}
        </section>
        {visible && <section className="rounded-xl border border-slate-700 bg-slate-900 p-3">
          <h2 className="text-xl font-bold">{visible.outline?.length?'Manual contents':'Browse by topic'}</h2>
          <div className="mt-2 max-h-[28rem] overflow-y-auto">
            {visible.outline?.length ? visible.outline.map((entry,i)=><button key={i} className="flex min-h-10 w-full items-start justify-between gap-2 rounded px-2 py-2 text-left text-sm hover:bg-slate-700" style={{paddingLeft: 8+Math.min(entry.depth,4)*12}} onClick={()=>jumpTo(entry.page)}><span>{entry.title}</span><span className="text-slate-400">{entry.page}</span></button>)
              : <><p className="mb-2 text-sm text-slate-300">No PDF bookmarks. These links are suggested from matching page text.</p>{topicLinks.map(({title,page})=><button key={title} className="flex min-h-10 w-full items-center justify-between gap-2 rounded px-2 py-2 text-left hover:bg-slate-700" onClick={()=>jumpTo(page)}>{title}<span className="text-slate-400">{page}</span></button>)}{!topicLinks.length && <p className="text-sm text-slate-300">Use the page controls to browse this PDF.</p>}</>}
          </div>
        </section>}
        {result?.hits?.length > 0 && !view?.manualOnly && <section className="rounded-xl border border-slate-700 bg-slate-900 p-3"><h2 className="text-xl font-bold">Matching pages</h2><ol className="mt-2 flex flex-col gap-1">{result.hits.map(h=><li key={h.manual.id+':'+h.page}><button className="w-full rounded-lg bg-slate-800 px-3 py-2 text-left hover:bg-slate-700" onClick={()=>setView({id:h.manual.id,page:h.page,matchPage:h.page})}>PDF page {h.page}<span className="block text-sm text-slate-300">{ENGINES[h.manual.engine]} · {yearLabel(h.manual)}</span></button></li>)}</ol></section>}
      </aside>
      <section className="min-w-0 space-y-3" aria-label="Manual viewer">
        {visible && page ? <>
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h2 className="break-words text-2xl font-black">{ENGINES[visible.engine]} · {yearLabel(visible)}</h2><p className="break-words text-slate-300">{visible.title}</p></div>
            <div className="flex items-center gap-2"><button className={quiet} onClick={()=>jumpTo(page-1)} disabled={page<=1} aria-label="Previous page"><ChevronLeft size={20}/></button><form className="flex" onSubmit={e=>{e.preventDefault();jumpTo(Number(jump));}}><input className={input+' w-20 text-center'} aria-label="PDF page number" inputMode="numeric" value={jump} onChange={e=>setJump(e.target.value)}/></form><button className={quiet} onClick={()=>jumpTo(page+1)} disabled={page>=visible.pages.length} aria-label="Next page"><ChevronRight size={20}/></button></div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm"><button type="button" className={quiet} disabled={Boolean(progress)} onClick={()=>runScan(visible,0,{rebuild:true})}>Rebuild search index</button><button type="button" className={quiet} disabled={Boolean(progress)} onClick={()=>runScan(visible,page)}>Scan this page for text</button><button type="button" className={quiet} disabled={Boolean(progress)} onClick={()=>runScan(visible)}>Scan pages missing text</button></div>
          {hit && page === hit.page && <div className="rounded-xl border border-sky-700 bg-sky-950 p-4"><h3 className="text-lg font-bold text-sky-100">Matching passage · PDF page {hit.page}</h3><p className="mt-2 whitespace-pre-line break-words text-lg leading-relaxed">{hit.excerpt}</p>{hit.continuation && <button type="button" className="mt-3 font-bold text-sky-200 underline" onClick={()=>jumpTo(page-1)}>Open the previous page for the start of the procedure</button>}{hit.fromOcr && <p className="mt-3 font-bold text-amber-200">Text read from an image. Verify every number and unit in the original PDF.</p>}{result.torque && <p className="mt-3 text-sm text-sky-200">Check the original page for the exact fastener, stages, order and angle. The excerpt is a guide to the page, not a standalone instruction.</p>}</div>}
          <ManualPage manual={visible} number={page}/>
        </> : <div className="rounded-xl border border-slate-700 bg-slate-900 p-6 text-slate-300">Choose a manual to browse or type a question. The matching page and passage will appear here.</div>}
      </section>
    </div>
  </div>;
}
