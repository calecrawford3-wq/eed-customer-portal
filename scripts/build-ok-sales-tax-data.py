"""Build versioned street-range data for point-of-delivery sales tax.
Usage: python scripts/build-ok-sales-tax-data.py QUARTER OTC_CSV_ZIP COPO_TEXT OUTPUT
COPO_TEXT is extracted from the matching Oklahoma Tax Commission PDF, in text order.
Only governmental address ranges and tax jurisdiction codes are emitted.
"""
import base64
import gzip
import csv
from collections import Counter, defaultdict
from decimal import Decimal
import io
import json
from pathlib import Path
import re
import sys
import zipfile

quarter, archive, chart, output = sys.argv[1:]
assert re.fullmatch(r"20\d{2}-q[1-4]", quarter)
dest = Path(output) / quarter
dest.mkdir(parents=True, exist_ok=True)
milli = lambda s: int(Decimal(s) * 1000)
raw = Path(chart).read_text()
rates = defaultdict(set)
for line in raw.splitlines():
    for m in re.finditer(r"(?<![\d.])(\d{4})\s+[A-Z][^%]*?\s+(\d+(?:\.\d+)?)\s*%", line):
        rates[int(m[1])].add(milli(m[2]))
assert len(rates) >= 250 and rates[5688] == {1583}, (len(rates), rates.get(5688))
aliases = {
    'NORTH':'N','SOUTH':'S','EAST':'E','WEST':'W','NORTHEAST':'NE','NORTHWEST':'NW',
    'SOUTHEAST':'SE','SOUTHWEST':'SW','ROAD':'RD','STREET':'ST','AVENUE':'AVE',
    'DRIVE':'DR','LANE':'LN','COURT':'CT','CIRCLE':'CIR','TRAIL':'TRL','TERRACE':'TER',
    'PLACE':'PL','WAY':'WAY','BOULEVARD':'BLVD','PARKWAY':'PKWY','HIGHWAY':'HWY',
    'AV':'AVE','TURNPIKE':'TPKE','POINT':'PT','LOOP':'LOOP'
}
def street(s):
    return ' '.join(aliases.get(w, re.sub(r'^(\d+)(?:ST|ND|RD|TH)$', r'\1', w))
                    for w in re.sub(r'[^A-Z0-9 ]',' ',s.upper().replace('.','')).split())
def integer(s):
    return int(s) if s.isdigit() else -1
def exact_rate(code, raw_rate, misses):
    reading = milli(raw_rate or "0")
    if reading == 0: return 0
    hits = [n for n in rates.get(code, []) if abs(n-reading) <= 10]
    if len(hits) == 1: return hits[0]
    misses[code] += 1
    return reading
partitions = defaultdict(lambda:defaultdict(lambda:defaultdict(set)))
all_rows = 0
misses = Counter()
with zipfile.ZipFile(archive) as z:
    members = [n for n in z.namelist() if n.lower().endswith('.csv')]
    assert len(members) == 1
    with z.open(members[0]) as f:
        for r in csv.reader(io.TextIOWrapper(f,encoding="cp1252",errors="replace")):
            if len(r) < 27 or not re.fullmatch(r"7\d{4}",r[15]) or r[18] != "40": continue
            lo,hi = integer(r[3]),integer(r[4])
            if lo < 0 or hi < lo or r[5] not in ('B','E','O'): continue
            st = street(' '.join(r[6:10]))
            if not st or not re.fullmatch(r'[A-Z0-9 ]{1,110}',st): continue
            cc,mc = integer(r[22]),integer(r[24])
            if cc < 0 or mc < 0 or not r[21] or milli(r[21])!=4500: continue
            combined=milli(r[21])+exact_rate(cc,r[23],misses)+exact_rate(mc,r[25],misses)
            if combined<4500 or combined>18000: continue
            postal=r[15]
            partitions[postal[:4]][postal][st].add((lo,hi,r[5],combined,cc,mc,integer(r[16]),integer(r[17])))
            all_rows += 1
assert all_rows > 100000
for k,zipmap in sorted(partitions.items()):
    def merge(ranges):
        # Adjacent source ranges for the same jurisdiction/ZIP+4 interval can be coalesced.
        out = []
        for lo,hi,p,rate,cc,mc,zlo,zhi in sorted(ranges,key=lambda a:(a[2:],a[0],a[1])):
            if out and out[-1][2:]==[p,rate,cc,mc,zlo,zhi] and lo<=out[-1][1]+(1 if p=='B' else 2):
                out[-1][1]=max(out[-1][1],hi)
            else: out.append([lo,hi,p,rate,cc,mc,zlo,zhi])
        return out
    value={z:{s:merge(rs) for s,rs in sorted(streets.items())} for z,streets in sorted(zipmap.items())}
    payload = json.dumps({"v":1,"quarter":quarter,"data":value},separators=(",",":")).encode("utf8")
    (dest / (k+".txt")).write_bytes(base64.b64encode(gzip.compress(payload,mtime=0)))
print(quarter,"source ranges",all_rows,"shards",len(partitions),"COPO fallback codes",misses.most_common(16),"total fallback",sum(misses.values()),"largest",max(p.stat().st_size for p in dest.glob("*.txt")))
