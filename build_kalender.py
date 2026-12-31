#!/usr/bin/env python3
"""Buat indeks tanggal terbit asli untuk Kalender Ulang Tahun Karya."""
import collections
import datetime
import glob
import html
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BASE = Path("/workspace/baihe")

def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))

def valid(s):
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})(?:$|[ T])", str(s or ""))
    if not m:
        return None
    try:
        d = datetime.date(*map(int, m.groups()))
        if d.year >= 2000 and d <= datetime.date.today():
            return d.isoformat()
    except ValueError:
        pass
    return None

def norm(s):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", str(s or "")).lower())

def number(s):
    try:
        return float(str(s or 0).replace(",", ""))
    except ValueError:
        return 0

def build():
    target = ROOT / "data/kalender.json"
    jj_dir = BASE / "jjwxc-gl/data"
    if not jj_dir.exists():
        if target.exists():
            return load(target)
        raise FileNotFoundError(jj_dir)

    meta = load(ROOT / "data/meta.json")
    books = [b for c in meta["chunks"] for b in load(ROOT / c)]
    raw = {}
    for fn in sorted(glob.glob(str(BASE / "raw/bookbase/*.html"))):
        t = Path(fn).read_bytes().decode("gb18030", "replace")
        for row in re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S):
            m = re.search(r"onebook\.php\?novelid=(\d+)", row)
            if not m:
                continue
            cells = [re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", "", c))).strip()
                     for c in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
            if len(cells) >= 7 and valid(cells[6]):
                raw[m.group(1)] = {"author": cells[0], "title": cells[1],
                                   "date": valid(cells[6]), "score": number(cells[5])}

    jj = {}
    for c in load(jj_dir / "manifest.json")["chunks"]:
        for r in load(jj_dir.parent / c):
            jj[str(r[0])] = r

    pairs = collections.defaultdict(set)
    authors = collections.defaultdict(lambda: collections.defaultdict(set))
    for k, r in raw.items():
        t, a = norm(r["title"]), norm(r["author"])
        pairs[(t, a)].add(k)
        tt = re.sub(r"gl$", "", t)
        if tt and tt != t:
            pairs[(tt, a)].add(k)

    index52 = BASE / "data52/shuku52_gl_index.json"
    byurl = {a["url"]: a for a in load(index52)["items"]} if index52.exists() else {}

    entries = []
    used = set()
    counts = collections.Counter()
    for b in sorted(books, key=lambda b: not b[0].startswith("jj:")):
        bid = b[0]
        date = None
        source = None
        if bid.startswith("jj:"):
            k = bid[3:]
            if k in jj:
                date = valid(jj[k][18])
                source = k
        elif b[9] in byurl:
            a = byurl[b[9]]
            t, author = norm(a.get("title")), norm(a.get("author"))
            candidates = set(pairs.get((t, author), set()))
            tt = re.sub(r"gl$", "", t)
            if tt:
                candidates.update(pairs.get((tt, author), set()))
            # Prioritaskan judul dan penulis yang sama persis.
            exact = {k for k in candidates if norm(raw[k]["title"]) == t}
            if len(exact) == 1:
                candidates = exact
            if len(candidates) == 1:
                source = next(iter(candidates))
                date = raw[source]["date"]
        if not date or source in used:
            continue
        used.add(source)
        r = jj.get(source)
        score = number(r[9]) if r else 0
        if not score and source in raw:
            score = raw[source]["score"]
        entries.append((bid, date, score))
        counts["jj" if bid.startswith("jj:") else "52"] += 1

    days = {}
    d = datetime.date(2024, 1, 1)
    while d.year == 2024:
        days[d.strftime("%m-%d")] = []
        d += datetime.timedelta(days=1)
    entries.sort(key=lambda e: (-e[2], e[0]))
    for bid, date, _ in entries:
        days[date[5:]].append([bid, int(date[:4])])
    # Nama penulis dalam pinyin agar kartu tidak menampilkan karakter Mandarin.
    import sys
    if str(BASE / "pylib") not in sys.path:
        sys.path.insert(0, str(BASE / "pylib"))
    han = re.compile(r"[㐀-鿿豈-﫿]")
    translit = {}
    selected = {e[0] for e in entries}
    known = {}
    for fn in sorted((jj_dir / "detail").glob("*.json")):
        for k, detail in load(fn).items():
            a = str(detail.get("a") or "")
            m = re.match(r"^(.*?)\s*[（(]([^()（）]+)[)）]\s*$", a)
            if m and m.group(1) and not han.search(m.group(1)):
                known[m.group(2)] = m.group(1)
    try:
        from pypinyin import lazy_pinyin, Style
    except ImportError:
        lazy_pinyin = None
    for b in books:
        a = str(b[4] or "")
        if b[0] not in selected or not han.search(a) or a in translit:
            continue
        clean = re.sub(r"[（(][^()（）]*[)）]", lambda m: "" if han.search(m.group(0)) else m.group(0), a)
        if not han.search(clean) or any(part.strip() and not han.search(part) for part in clean.split(" · ")):
            continue
        if a in known:
            translit[a] = known[a]
        elif lazy_pinyin:
            parts = []
            for chunk in re.split("("+han.pattern+"+)", a):
                if han.search(chunk):
                    parts.extend(x[:1].upper() + x[1:] for x in lazy_pinyin(chunk, style=Style.TONE))
                elif chunk.strip():
                    parts.append(chunk.strip())
            t = " ".join(parts)
            translit[a] = han.sub("", t).strip()
        else:
            translit[a] = ""

    out = {"total": len(entries), "days": days, "authors": translit}
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sizes = [len(v) for v in days.values()]
    print("Kalender:", dict(counts), "total", len(entries), "hari", len(days),
          "per hari", min(sizes), max(sizes), "bytes", target.stat().st_size,
          "31-12", len(days["12-31"]))
    return out

if __name__ == "__main__":
    build()
