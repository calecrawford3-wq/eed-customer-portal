// Browser copy of the transaction classification helpers used by the financial review screen.
// The authoritative checks live in base44/shared/assistanceFinancialMath.ts (server only);
// this module only suggests and displays categories and never makes a funding decision.

export const CATEGORIES = new Set(['income', 'employment_income', 'business_income', 'other_income', 'transfer', 'debt_payment', 'housing', 'utilities', 'insurance', 'groceries', 'fuel', 'dining', 'shopping', 'entertainment', 'refund', 'fees', 'other', 'unreviewed']);

export function inferredCategory(description, amount) {
  const d = String(description || '').toLowerCase();
  if (/\b(refund|reversal|returned purchase)\b/.test(d)) return 'refund';
  if (/\b(transfer|zelle|venmo|cash ?app|paypal|loan proceeds|loan advance|disbursement)\b/.test(d)) return 'transfer';
  if (amount > 0) {
    if (/\b(payroll|salary|wages|paycheck)\b/.test(d)) return 'employment_income';
    if (/\b(stripe payout|square payout|merchant settlement|merchant payout)\b/.test(d)) return 'business_income';
    if (/\b(pension|social security|ssa treas|retirement benefit|interest paid)\b/.test(d)) return 'other_income';
    return 'unreviewed';
  }
  if (amount >= 0) return 'unreviewed';
  if (/\b(loan payment|auto loan|auto payment|mortgage|credit card payment|credit card pmt|card payment|student loan|installment|affirm|klarna|afterpay)\b/.test(d)) return 'debt_payment';
  if (/\b(rent payment|apartment rent|rent)\b/.test(d)) return 'housing';
  if (/\b(electric|utility|utilities|water bill|internet|comcast|spectrum|at&t)\b/.test(d)) return 'utilities';
  if (/\b(insurance|geico|progressive|state farm)\b/.test(d)) return 'insurance';
  if (/\b(grocery|groceries|aldi|kroger|safeway|whole foods)\b/.test(d)) return 'groceries';
  if (/\b(fuel|gas station|quiktrip|chevron|exxon|shell oil)\b/.test(d)) return 'fuel';
  if (/\b(restaurant|coffee|pizza|mcdonald|doordash|starbucks|taco bell)\b/.test(d)) return 'dining';
  if (/\b(netflix|cinema|movie theater|spotify|hulu)\b/.test(d)) return 'entertainment';
  if (/\b(amazon|walmart|target|ebay|retail)\b/.test(d)) return 'shopping';
  if (/\b(overdraft|service fee|maintenance fee|atm fee)\b/.test(d)) return 'fees';
  return 'unreviewed';
}

// Learn only from explicit reviews within the same application and direction.
export function merchantKey(row) {
  if (!row || !Number.isFinite(row.amount_cents) || !row.amount_cents) return '';
  let d = String(row.description || '').toLowerCase().replace(/\[redacted\]/g, ' ').replace(/\b(?:pos|debit card|card purchase|purchase|recurring payment)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\b\d{4,}\b/g, ' ').trim().replace(/\s+/g, ' ');
  if (/^apple com bill(?: |$)/.test(d)) d = 'apple com bill';
  if (d.length < 5 || /^(transfer|payment|deposit|withdrawal|check|ach|debit|credit|online payment|unknown)(?: \d+)?$/.test(d)) return '';
  return (row.amount_cents > 0 ? 'in:' : 'out:') + d;
}

export function adaptiveCategories(transactions, corrections = []) {
  const byId = new Map(transactions.map(t => [t.id, t]));
  const rules = new Map();
  for (const c of corrections) {
    const key = merchantKey(byId.get(c.transaction_id));
    if (!key || !CATEGORIES.has(c.category)) continue;
    const set = rules.get(key) || new Set();
    set.add(c.category);
    rules.set(key, set);
  }
  const reviewed = new Map(corrections.map(c => [c.transaction_id, c.category]));
  return transactions.map(t => {
    const rule = rules.get(merchantKey(t));
    const learned = rule?.size === 1 && !rule.has('unreviewed') ? [...rule][0] : null;
    const base = inferredCategory(t.description, t.amount_cents);
    return { ...t, suggested_category: learned || base, category: reviewed.get(t.id) ?? learned ?? base, learned_category: !reviewed.has(t.id) && !!learned, classification_conflict: !!rule && rule.size > 1 };
  });
}
// Live preview; use the same posted USD rows as the saved financial summary.
export function liveCategoryTotals(transactions, corrections, now = new Date()) {
  const classified = adaptiveCategories(transactions, corrections);
  const unique = new Map(classified.filter(t => typeof t.id === "string" && t.id).map(t => [t.id,t]));
  const totals = new Map();
  const today = now.toISOString().slice(0,10);
  let income = 0, debt = 0;
  for(const t of unique.values()){
    if(t.statement_included===false || t.status!=="posted" || String(t.currency||"").toLowerCase()!=="usd" || !Number.isSafeInteger(t.amount_cents))continue;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(t.date||"") || t.date>today)continue;
    const date=new Date(t.date+"T00:00:00Z");
    if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==t.date)continue;
    const row=totals.get(t.category)||{category:t.category,inflows_cents:0,outflows_cents:0,count:0};
    row.inflows_cents+=Math.max(0,t.amount_cents);
    row.outflows_cents+=Math.max(0,-t.amount_cents);
    row.count++;
    totals.set(t.category,row);
    if(["income","employment_income","business_income","other_income"].includes(t.category))income+=Math.max(0,t.amount_cents);
    if(t.category==="debt_payment")debt+=Math.max(0,-t.amount_cents);
  }
  return {category_totals:[...totals.values()].sort((a,b)=>a.category.localeCompare(b.category)),income_candidates_cents:income,debt_payments_cents:debt};
}
export function monthlyInflowsPeriodCount(monthly, statements, source){
  if(source==="statements")return new Set((statements||[]).filter(s=>s.included_in_totals===true&&s.id).map(s=>s.id)).size;
  return monthly.length;
}
export function averageMonthlyInflows(monthly, statements=[], source="stripe"){
  const periods=monthlyInflowsPeriodCount(monthly,statements,source);
  if(!monthly.length||!periods)return null;
  return Math.round(monthly.reduce((n,m)=>n+Number(m.inflows_cents||0),0)/periods);
}

// Spending estimates, not an underwriting determination. Transfers and unknown
// expenses are separate so they are not presented as discretionary spending.
export const NECESSITY_CATEGORIES = new Set(["housing","utilities","insurance","debt_payment","groceries","fuel"]);
export function monthlySpendingAverages(categoryTotals, periods){
  const totals={necessities:0,other:0,unclassified:0,transfers:0};
  for(const row of categoryTotals||[]){
    const key=NECESSITY_CATEGORIES.has(row.category)?"necessities":row.category==="transfer"?"transfers":row.category==="unreviewed"?"unclassified":"other";
    totals[key]+=Number(row.outflows_cents||0);
  }
  return Object.fromEntries(Object.entries(totals).map(([key,cents])=>[key,periods>0?Math.round(cents/periods):null]));
}
