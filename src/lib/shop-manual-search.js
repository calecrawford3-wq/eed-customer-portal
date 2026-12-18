export const ENGINES = {
  r6: 'Yamaha YZF-R6',
  gsxr600: 'Suzuki GSX-R600',
};
const stop = new Set('what whats is are the for a an on of to me show find look up spec specs specification specifications please how much should i do you tell tighten tightening settings setting'.split(' '));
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
  const headTorque = /\b(head|cylinder)\b/.test(q) && /\b(torque|tighten\w*)\b/.test(q)
    && !/\b(cover|cam|exhaust|intake|valve|spark|plug|stud|aftermarket)\b/.test(q);
  const terms = [...new Set((q.match(/[a-z0-9]+/g) ?? []).filter(t => t.length > 1 && !stop.has(t)))];
  return { engine: yamaha !== suzuki ? (yamaha ? 'r6' : 'gsxr600') : '', year: years[0] || 0, ambiguous: yamaha && suzuki || years.length > 1, unsupported, terms, headTorque };
}
function pageMatch(page, terms, headTorque) {
  const src = normalize(page.text).replace(/\s+/g, ' ');
  if (!src || !terms.length) return null;
  let best = null;
  const anchors = headTorque ? /\bcylinder\s+head\b/g : new RegExp('\\b(?:'+[...terms].sort((a,b)=>b.length-a.length).join('|')+')[a-z]*\\b','g');
  for (const match of src.matchAll(anchors)) {
    const start = Math.max(0, match.index - 110);
    const end = Math.min(src.length, match.index + (headTorque ? 450 : 300));
    const sample = src.slice(start, end);
    let score = 0;
    for (const term of terms) if (new RegExp('\\b'+term+'[a-z]*\\b').test(sample)) score += 3;
    if (headTorque) {
      const after = src.slice(match.index, match.index + 250);
      if (/^cylinder head\s+(?:bolt|nut|fastener)/.test(after)) score += 14;
      if (/^cylinder head\s+cover/.test(after)) score -= 15;
      if (/\b(?:n\s*[·.⋅-]?\s*m|ft\s*[-·.]?\s*lb|lbf\s*[·.⋅-]?\s*ft|kgf\s*[·.⋅-]?\s*m)\b/.test(after)) score += 7;
      if (/\b(?:stage|sequence|tighten\w*|step)\b/.test(after)) score += 4;
    } else if (score < 3 * Math.min(terms.length, 2)) continue;
    if (score <= 0 || best?.score >= score) continue;
    // The display is an excerpt, never a numeric interpretation. Keep original text and units.
    let eStart = Math.max(0, match.index - 55);
    let eEnd = Math.min(src.length, match.index + (headTorque ? 420 : 300));
    if(eStart > 0) { const next = src.indexOf(' ', eStart); if(next >= 0 && next < match.index) eStart = next + 1; }
    if(eEnd < src.length) { const last = src.lastIndexOf(' ', eEnd); if(last > match.index) eEnd = last; }
    best = { score, excerpt: excerptAt(page.text, eStart, eEnd) };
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
  if (!compatible.length) return { error: 'No PDF matches that engine and year. Add the correct OEM service manual.', hits: [] };
  const hits = [];
  for (const manual of compatible) for (const page of manual.pages) {
    const result = pageMatch(page, parsed.terms, parsed.headTorque);
    if (result) hits.push({ manual, page: page.number, ...result });
  }
  hits.sort((a,b) => b.score - a.score || a.page - b.page);
  return { hits: hits.slice(0, 12), headTorque: parsed.headTorque, error: hits.length ? '' : 'No matching text. Try fewer words or open the PDF directly. Image-only scans are not searchable.' };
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
