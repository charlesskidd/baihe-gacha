#!/usr/bin/env python3
"""Buat data Tag Sedang Naik dari tanggal terbit yang sama dengan Kalender Karya.

Naik/turun dihitung dari selisih persentase novel yang memiliki tag pada tiga
tahun penuh terakhir dibandingkan tiga tahun penuh sebelumnya (poin persentase).
Tahun berjalan tidak ikut dalam perbandingan. Tag diabaikan untuk pemeringkatan
jika jumlah novel gabungan kedua periode < 60 atau kurang dari 10 novel pada kedua periode.
Puncak = tahun dengan persentase tertinggi di antara tahun penuh yang memiliki
minimal 100 novel. Tag yang hanya berbeda kapitalisasi atau merupakan sinonim
langsung digabung, dan satu novel dihitung sekali per tag.
"""
import collections
import datetime
import glob
import html
import json
import re
import unicodedata
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
BASE = Path("/workspace/baihe")
TOP = 60
LOW_YEAR = 100
C, D = collections.Counter, collections.defaultdict

ALIASES = {
 "xianxia & kultivasi": "xianxia & kultivasi",
 "kultivasi / xianxia": "xianxia & kultivasi",
 "drama & cerita serius": "drama serius",
 "sekolah / kampus": "kehidupan sekolah",
 "menyamar jadi laki-laki": "menyamar jadi pria",
 "misteri / detektif": "misteri & detektif",
 "sama-sama tangguh": "dua tokoh sama-sama kuat",
 "keluarga kaya": "keluarga kaya raya",
 "bikin puas": "cerita memuaskan",
}

def load(p):
 return json.loads(Path(p).read_text(encoding="utf-8"))

def norm(s):
 return unicodedata.normalize("NFKC", str(s or "")).strip().casefold()

def key(s):
 k = re.sub(r"\s+", " ", norm(s))
 return ALIASES.get(k, k)

def nn(s):
 return re.sub(r"[\W_]+", "", norm(s))

def num(x):
 try: return float(str(x or 0).replace(",", ""))
 except ValueError: return 0

def popularity(books):
 scores = {}
 jj = BASE / "jjwxc-gl/data"
 if (jj / "manifest.json").exists():
  for c in load(jj / "manifest.json")["chunks"]:
   for r in load(jj.parent / c):
    scores["jj:" + str(r[0])] = num(r[9])
 raw = D(list)
 for fn in sorted(glob.glob(str(BASE / "raw/bookbase/*.html"))):
  t = Path(fn).read_bytes().decode("gb18030", "replace")
  for row in re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S):
   m = re.search(r"onebook\.php\?novelid=(\d+)", row)
   if not m: continue
   cells = [re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", "", c))).strip()
            for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
   if len(cells) >= 7:
    raw[m.group(1)] = cells
 pairs = D(set)
 for j, c in raw.items():
  t, a = nn(c[1]), nn(c[0])
  pairs[(t,a)].add(j)
  if t.endswith("gl") and len(t)>2: pairs[(t[:-2],a)].add(j)
 p52 = BASE / "data52/shuku52_gl_index.json"
 byurl = {a["url"]:a for a in load(p52)["items"]} if p52.exists() else {}
 for b in books:
  if not b[0].startswith("52:") or b[9] not in byurl: continue
  a = byurl[b[9]]
  t, author = nn(a.get("title")), nn(a.get("author"))
  candidates = set(pairs.get((t,author),set()))
  if t.endswith("gl") and len(t)>2: candidates.update(pairs.get((t[:-2],author),set()))
  exact = {j for j in candidates if nn(raw[j][1]) == t}
  if len(exact)==1: candidates=exact
  if len(candidates)==1:
   j=next(iter(candidates))
   scores[b[0]]=scores.get("jj:"+j) or num(raw[j][5])
 return scores

def build():
 target=ROOT/"data/tren.json"
 kal=load(ROOT/"data/kalender.json")
 meta=load(ROOT/"data/meta.json")
 books={b[0]:b for c in meta["chunks"] for b in load(ROOT/c)}
 dated=[]
 for entries in kal["days"].values():
  for bid,y in entries:
   if bid in books: dated.append((bid,int(y)))
 if not dated: raise ValueError("Tidak ada novel bertanggal")
 scores=popularity([books[i] for i,_ in dated])
 years=list(range(min(y for _,y in dated),max(y for _,y in dated)+1))
 yi={y:i for i,y in enumerate(years)}
 current=datetime.datetime.now(ZoneInfo("Asia/Jakarta")).year
 last_full=min(current-1,max(years))
 recent=list(range(last_full-2,last_full+1))
 before=list(range(last_full-5,last_full-2))

 totals=[0]*len(years)
 all_tags=D(list)
 variants=D(C)
 for bid,y in dated:
  totals[yi[y]]+=1
  seen=set()
  for t in books[bid][8] or []:
   if not isinstance(t,int) or not 0<=t<len(meta["tags"]):continue
   label=str(meta["tags"][t][0]).strip()
   if not label or re.search(r"[\u3400-\u9fff\uf900-\ufaff]",label):continue
   k=key(label)
   variants[k][label]+=1
   if k not in seen:
    all_tags[k].append((bid,y));seen.add(k)

 def period(counts,group):
  n=sum(counts[yi[y]] for y in group if y in yi)
  d=sum(totals[yi[y]] for y in group if y in yi)
  return n,d,(100*n/d if d else 0)

 ordered=sorted(all_tags,key=lambda k:(-len(all_tags[k]),k))
 chosen=ordered[:TOP]
 tags=[]; authors={}
 for k in chosen:
  items=all_tags[k]
  direct=[(n,v) for v,n in variants[k].items() if re.sub(r"\s+"," ",norm(v))==k]
  label=sorted(direct,key=lambda x:(-x[0],x[1]))[0][1] if direct else variants[k].most_common(1)[0][0]
  counts=[0]*len(years)
  for _,y in items:counts[yi[y]]+=1
  eligible=[i for i,y in enumerate(years) if totals[i]>=LOW_YEAR and y<=last_full and counts[i]>0]
  if not eligible: eligible=[i for i in range(len(years)) if counts[i]]
  peak=max(eligible,key=lambda i:(counts[i]/totals[i],counts[i],years[i]))
  popular=sorted([bid for bid,y in items if y==years[peak]],key=lambda bid:(-scores.get(bid,0),bid))
  for bid in popular:
   a=str(books[bid][4] or "")
   if a in kal.get("authors",{}):authors[a]=kal["authors"][a]
  bn,_,bs=period(counts,before)
  an,_,as_=period(counts,recent)
  tags.append({
   "name":label,"n":len(items),"counts":counts,
   "before":round(bs,2),"after":round(as_,2),"change":round(as_-bs,2),
   "eligible":bn+an>=60 and max(bn,an)>=10,
   "peak":years[peak],"books":popular
  })
 out={
  "total":len(dated),"low":LOW_YEAR,"current":current,
  "before":before,"recent":recent,
  "years":years,"totals":totals,"tags":tags,"authors":authors
 }
 target.write_text(json.dumps(out,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
 print("Tren tag:",len(dated),"novel,",len(tags),"tag,",target.stat().st_size,"bytes")
 e=sorted((t for t in tags if t["eligible"]),key=lambda t:t["change"],reverse=True)
 for title,arr in [("Naik",e[:8]),("Turun",list(reversed(e[-8:])))]:
  print(title)
  for t in arr:
   print(t["name"],t["before"],"->",t["after"],t["change"],"puncak",t["peak"],len(t["books"]))
 print("tanpa skor",sum(not scores.get(i) for i,_ in dated))
 return out

if __name__=="__main__":
 build()
