export const ENGINES = {
  r6: 'Yamaha YZF-R6',
  gsxr600: 'Suzuki GSX-R600',
};
const stop = new Set('what whats is are the for a an on of to me show find look up spec specs specification specifications please how much should i do you tell settings setting its my does where can'.split(' '));
// Identify what the question is asking for, then match service-manual terminology.
const torqueQuestion = /\b(?:torque|tighten\w*|angular tightening|bolt sequence|foot pounds|newton meters)\b/;
const torqueUnits = /(?:\d[.,]?\d*\s*(?:n\s*[·.⋅*×-]?\s*m\b|ft\s*[-·.]?\s*lbs?\b|lbs?f?\s*[-·.]?\s*ft\b|kgf\s*[·.⋅*-]?\s*m\b)|\b(?:n\s*[·.⋅*×-]\s*m|ft\s*[-·.]\s*lbs?)\b)/;
const tighteningSteps = /\b(?:tighten(?:ed|ing)?|torque)\b|\b(?:first|second|final|initial|additional)\s*(?:stage|step|turn|tighten\w*)\b|\b(?:in (?:the )?(?:specified|numerical|numbered) (?:order|sequence)|turn (?:them |the bolts? )?(?:another )?\d+|tightening angle)\b|\d\s*°/;
const layoutTopics = [
  { key:'head-cover', label:'Cylinder head cover fasteners', asks:/\b(?:valve|rocker|cam|cylinder head)\s+cover\b/, source:/\b(?:(?:valve|rocker|cam(?:shaft)?|cyl(?:inder)?\.?\s+head)\s+cover)(?:\s+(?:bolt|nut|fastener|screw)\w*)?/g, torqueOnly:true },
  { key:'cam-cap', label:'Camshaft cap fasteners', asks:/\b(?:cam(?:shaft)? (?:cap|holder|journal|bearing)|cam bridge)/, source:/\b(?:camshaft|cam)\s+(?:(?:bearing|journal)\s+)?(?:cap|holder|bridge)\w*/g, torqueOnly:true },
  { key:'plug', label:'Spark plug torque', asks:/\bspark\s+plugs?\b/, source:/\bspark\s+plugs?\b/g, torqueOnly:true },
  { key:'rod', label:'Connecting rod fasteners', asks:/\b(?:connecting rod|conrod|rod (?:bolt|nut|cap))\b/, source:/\b(?:connecting\s+rod|conrod)\s+(?:bolt|nut|cap)\w*/g, torqueOnly:true },
  { key:'lash', label:'Valve clearance', asks:/\b(?:valve (?:lash|clearance|gap)|(?:intake|exhaust) valve (?:lash|clearance|gap)|adjust (?:the )?valves?)\b/, source:/\b(?:valve\s+(?:clearance|lash)|(?:intake|exhaust)(?:\s+valve)?\s+clearance|tappet\s+clearance)\b/g, evidence:/\b(?:cold|intake|exhaust|shim|feeler gauge)\b|\d\s*(?:mm|in)\b/ },
  { key:'oil-fill', label:'Engine oil capacity', asks:/\boil\b.*\b(?:capacity|quantity|amount|fill|quarts?|liters?|litres?)\b|\bhow much (?:engine )?oil\b/, source:/\b(?:engine\s+oil\s+(?:quantity|capacity)|oil\s+(?:quantity|capacity|change)|(?:with|without)\s+(?:oil\s+)?filter\s+(?:replacement|change))\b/g, evidence:/\d\s*(?:liters?|litres?|l|qt|quarts?|ml)\b|\b(?:overhaul|with filter|without filter|filter replacement)\b/ },
  { key:'cam-timing', label:'Camshaft timing', asks:/\b(?:cam(?:shaft)? timing|timing marks?|timing chain alignment)\b/, source:/\b(?:camshaft\s+(?:timing|installation)|(?:valve|engine)\s+timing|timing\s+marks?|timing\s+sprockets?)\b/g, evidence:/\b(?:turn|align|mark|sprocket|tdc|top dead cent(?:er|re)|link|pin)\b/ },
];
const head = { key:'head',label:'Cylinder head fasteners', source:/\b(?:(?:cyl(?:inder)?\.?\s+head|cylinder-head|head-to-(?:cylinder|block|crankcase)|head\s+(?:bolts?|nuts?|fasteners?|studs?))(?:\s+(?:bolts?|nuts?|fasteners?))?)\b/g, torqueOnly:true };
const fastenerName = /\b(?:(?:cyl(?:inder)?\.?\s+head|cylinder-head)\s*(?:[-:–]\s*)?(?:mounting\s+)?(?:bolt|nut|fastener)\w*|head-to-(?:cylinder|block|crankcase)|head\s+(?:bolt|nut|fastener)\w*)\b/;
const wrongHead = /^(?:(?:cyl(?:inder)?\.?\s+head|cylinder-head)\s*(?:[-:–]\s*)?)?(?:(?:valve|rocker|cam(?:shaft)?)\s+)?cover\b|^(?:cyl(?:inder)?\.?\s+head|cylinder-head)\s+(?:gasket|removal|inspection|warpage|cleaning|resurfacing)\b/;
const boltIds = /\b(?:m\s*(?:6|8|9|10|11|12)|(?:6|8|9|10|11|12)\s*mm)\b/;

function normalize(value) {
  return String(value ?? '').toLowerCase().normalize('NFKC').replace(/[’']/g, '').replace(/[‐‑‒–—]/g, '-');
}
export function parseManualQuestion(query) {
  let q = normalize(query).replace(/\by[\s-]+z[\s-]+f\b/g, 'yzf').replace(/\bg[\s-]*s[\s-]*x[\s-]*r[\s-]*six hundred\b/g, 'gsxr600');
  const yamaha = /\byamaha\b|\byzf[\s-]*r[\s-]*(6|six)\b|\br[\s-]*(6|six)\b/.test(q);
  const suzuki = /\bsuzuki\b|\bg[\s-]*s[\s-]*x[\s-]*r(?:[\s-]*(600|six hundred))?\b/.test(q);
  const unsupported = /\br[\s-]*(1|one|7|seven)\b|\br6s\b|\bgsx[\s-]*r[\s-]*(750|1000)\b|\bhayabusa\b/.test(q);
  const years = [...new Set((q.match(/\b(?:19[89]\d|20[0-4]\d)\b/g) ?? []).map(Number))];
  q = q.replace(/\byzf[\s-]*r[\s-]*(6|six)\b|\br[\s-]*(6|six)\b|\bg[\s-]*s[\s-]*x[\s-]*r(?:[\s-]*(600|six hundred))?\b|\byamaha\b|\bsuzuki\b|\b(?:19[89]\d|20[0-4]\d)\b/g, ' ');
  const torque = torqueQuestion.test(q);
  let topic = layoutTopics.find(t => t.asks.test(q) && (!t.torqueOnly || torque));
  if (!topic && /\b(?:cylinder[\s-]+head(?:s)?|head\s+(?:bolt|fastener|nut)\w*|head)\b/.test(q) && torque
      && !/\b(?:cover|cam|exhaust|intake|valve|spark|plug|stud|aftermarket)\b/.test(q)) topic = head;
  const headTorque = topic?.key === 'head';
  const terms = [...new Set((q.match(/[a-z0-9]+/g) ?? []).filter(t => t.length > 1 && !stop.has(t)))];
  return { engine: yamaha !== suzuki ? (yamaha ? 'r6' : 'gsxr600') : '', year: years[0] || 0, ambiguous: yamaha && suzuki || years.length > 1, unsupported, terms, headTorque, topic, torque };
}
function cleanPage(page) {
  return normalize(page?.text).replace(/\s+/g, ' ');
}
function selectPassage(page, src, position, endLimit, before = 60) {
  let start = Math.max(0, position - before);
  let end = Math.min(src.length, endLimit);
  if(start) { const next = src.indexOf(' ', start); if(next >= 0 && next < position) start = next + 1; }
  if(end < src.length) { const last = src.lastIndexOf(' ', end); if(last > position) end = last; }
  return excerptAt(page.text, start, end);
}

function topicMatch(page, previousPage, topic) {
  const src = cleanPage(page);
  const hits = [];
  for (const match of src.matchAll(topic.source)) {
    const at = match.index;
    const after = src.slice(at, at + 545);
    if (topic.key === 'head' && (wrongHead.test(after) || (at > 12 && /(?:untighten|loosen|remove)\s+(?:the\s+)?$/.test(src.slice(at - 32, at))))) continue;
    const immediate = after.slice(0, 220);
    if(topic.key === 'head' && !fastenerName.test(immediate) && /\b(?:cylinder head|valve|rocker)\s+cover\s+(?:bolt|nut)/.test(immediate)) continue;
    const before = src.slice(Math.max(0,at-130),at);
    const units = torqueUnits.test(immediate) || torqueUnits.test(before);
    const lateUnits = !units && torqueUnits.test(after.slice(220));
    const steps = tighteningSteps.test(immediate);
    let score = 0;
    if (topic.torqueOnly) {
      const explicitHeadBolt = topic.key==='head' && fastenerName.test(immediate.slice(0,90));
      const assembly = topic.key==='head' && /(?:install(?:ing|ation)?|assembl(?:e|ing|y)|refit(?:ting)?)\s+(?:of\s+|the\s+)?$/.test(before.slice(-44))
        || topic.key==='head' && /^(?:cylinder-head|cyl(?:inder)?\.?\s+head)\s+(?:installation|assembly|fitting)/.test(immediate);
      if (topic.key === 'head' && !explicitHeadBolt && !assembly && !(steps && (boltIds.test(immediate) || /\b(?:the )?bolts?\b/.test(immediate)))) continue;
      if (!(units || lateUnits || steps || (explicitHeadBolt && tighteningSteps.test(after)))) continue;
      score = (explicitHeadBolt?26:0) + (assembly?17:0) + (units?24:lateUnits?7:0) + (steps?13:0)
        + (boltIds.test(immediate)?5:0) + (/\b(?:angle|sequence|stage|step)\b|\d\s*°/.test(after)?4:0);
      if (/(?:loosen|remove)\s+(?:the\s+)?(?:cylinder\s+head\s+)?bolts?/.test(immediate) && !units) continue;
    } else {
      if (!topic.evidence.test(after)) continue;
      score = 28 + (topic.evidence.test(immediate)?12:0);
    }
    hits.push({score,excerpt:selectPassage(page,src,at,at+545,topic.torqueOnly?120:60),continuation:false});
  }
  if(topic.key === 'head' && previousPage?.number === page.number-1) {
    // A procedure can cross a PDF page break. Infer the continuation only
    // from an explicit head installation at the bottom AND clear tightening
    // or torque evidence at the top; never borrow across another section.
    const prior = cleanPage(previousPage).slice(-430);
    const lead = src.slice(0,420);
    const installation = /\b(?:cylinder head installation|install(?:ing)? (?:the )?cylinder head|(?:cyl(?:inder)?\.? head|cylinder-head) (?:mounting )?(?:bolts?|nuts?))\b/.test(prior);
    const changedSubject = /\b(?:cylinder head cover|valve cover|rocker cover|camshaft cap|clutch|spark plug|crankshaft)\b/.test(prior.slice(-180) + ' ' + lead.slice(0,170));
    if (installation && !changedSubject && tighteningSteps.test(lead) && (torqueUnits.test(lead) || boltIds.test(lead) && /\d\s*°/.test(lead))) {
      hits.push({score:48,excerpt:selectPassage(page,src,0,Math.min(lead.length+100,src.length)),continuation:true});
    }
  }
  return hits.sort((a,b)=>b.score-a.score)[0] ?? null;
}

function pageMatch(page, terms) {
  const src = cleanPage(page);
  if (!src || !terms.length) return null;
  let best = null;
  const anchors = new RegExp('\\b(?:'+[...terms].sort((a,b)=>b.length-a.length).join('|')+')[a-z]*\\b','g');
  for (const match of src.matchAll(anchors)) {
    const sample = src.slice(Math.max(0,match.index-110),match.index+300);
    let score = 0;
    for(const term of terms) if(new RegExp('\\b'+term+'[a-z]*\\b').test(sample)) score += 3;
    if (score < 3 * Math.min(terms.length,2) || best?.score >= score) continue;
    best = {score,excerpt:selectPassage(page,src,match.index,match.index+300)};
  }
  return best;
}
function excerptAt(original, start, end) {
  // Maintain PDF line breaks; offset map counts collapsed whitespace in the search text.
  let offset = 0, result = '';
  for (const chunk of String(original ?? '').normalize('NFKC').match(/\s+|\S+/g) ?? []) {
    const flat = /^\s/.test(chunk) ? ' ' : normalize(chunk);
    if (offset >= end) break;
    if (offset + flat.length > start) result += /^\s/.test(chunk) ? (chunk.includes('\n') ? '\n' : ' ') : chunk;
    offset += flat.length;
  }
  return (start ? '… ' : '') + result.trim() + (offset >= end ? ' …' : '');
}
export function searchManuals(manuals, query, filters = {}) {
  const parsed = parseManualQuestion(query);
  const selectedYear = Number(filters.year) || 0;
  if (parsed.unsupported) return { error: 'That model is not supported in this lookup. Choose Yamaha YZF-R6 or Suzuki GSX-R600.', hits: [] };
  if (parsed.ambiguous || parsed.engine && filters.engine && parsed.engine !== filters.engine || parsed.year && selectedYear && parsed.year !== selectedYear) {
    return { error: 'The question and filters contain different engines or years. Choose one engine and model year.', hits: [] };
  }
  const engine = parsed.engine || filters.engine || '';
  const year = parsed.year || selectedYear;
  const compatible = manuals.filter(m => (!engine || m.engine === engine) && (!year || (m.firstYear <= year && m.lastYear >= year)));
  if (!parsed.terms.length) return { error: 'Add what to look up, such as cylinder head torque or cold valve clearance.', hits: [] };
  if (parsed.headTorque && (!engine || !year)) return { error: 'Choose the engine and model year before looking up cylinder head torque.', hits: [] };
  if (parsed.torque && parsed.topic && (!engine || !year)) return { error: 'Choose the engine and model year before looking up torque.', hits: [] };
  if (!compatible.length) return { error: 'No PDF matches that engine and year. Add the correct OEM service manual.', hits: [] };
  const hits = [];
  for (const manual of compatible) for (let i=0;i<manual.pages.length;i++) {
    const page = manual.pages[i];
    const result = parsed.topic ? topicMatch(page,manual.pages[i-1],parsed.topic) : pageMatch(page,parsed.terms);
    if (result) { hits.push({ manual, page: page.number, ...result }); continue; }
    if (page.ocrText) {
      const scanned = {...page,text:page.ocrText};
      const guess = parsed.topic ? topicMatch(scanned,manual.pages[i-1],parsed.topic) : pageMatch(scanned,parsed.terms);
      if(guess) hits.push({manual,page:page.number,...guess,score:guess.score-4,fromOcr:true});
    }
  }
  hits.sort((a,b) => b.score - a.score || a.page - b.page);
  return { hits: hits.slice(0, 12), engine, year, headTorque: parsed.headTorque, torque: parsed.torque, topicLabel: parsed.topic?.label, error: hits.length ? '' :
    parsed.topic ? 'Could not match a procedure or specification in the manual text. Try browsing its contents. For scanned pages, open the manual and choose Scan for text.'
      : 'No matching text. Try fewer words or open the PDF directly. For scanned pages, open the manual and choose Scan for text.' };
}

export const MANUAL_SECTIONS = [
  ['Engine', 'engine removal installation'],
  ['Cylinder head', 'cylinder head'],
  ['Valve clearance', 'cold valve clearance'],
  ['Camshafts & timing', 'camshaft timing'],
  ['Pistons & crankshaft', 'piston crankshaft'],
  ['Clutch & transmission', 'clutch transmission'],
  ['Oil & lubrication', 'oil pump lubrication'],
  ['Cooling', 'cooling water pump'],
  ['Fuel & injection', 'fuel injection'],
  ['Electrical', 'electrical wiring'],
];
export function suggestManualMetadata(filename) {
  const q = normalize(filename).replace(/[_]/g, ' ');
  const { engine, unsupported } = parseManualQuestion(q);
  const years = [...new Set((q.match(/\b(?:19[89]\d|20[0-4]\d)\b/g) ?? []).map(Number))];
  const goodYears = years.length === 1 || years.length === 2 && years[0] <= years[1];
  return { engine: unsupported ? '' : engine, firstYear: goodYears ? String(years[0]) : '', lastYear: goodYears ? String(years.at(-1)) : '' };
}

// Store the actual year covered at import. Never apply an existing manual to
// a new model year merely because the calendar changed.
export function resolveManualCoverage(draft, currentYear = new Date().getFullYear()) {
  const firstYear = Number(draft.firstYear);
  const lastYear = draft.throughCurrent ? currentYear : Number(draft.lastYear || draft.firstYear);
  return Number.isInteger(firstYear) && Number.isInteger(lastYear)
    && firstYear >= 1990 && lastYear <= Math.max(2049, currentYear)
    && lastYear >= firstYear ? { firstYear, lastYear } : null;
}
