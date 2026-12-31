
#!/usr/bin/env python3
"""Buat indeks ringkas untuk halaman Lini Masa Era."""
from __future__ import annotations
import glob, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
BOOK_DIR = Path("/workspace/baihe/footer-repos/baihe-book/data")
JJ_DIR = Path("/workspace/baihe/jjwxc-gl/data")

ERAS = [
 ("xianxia", "Mitologi & Xianxia", "Dunia di luar waktu", "Kultivasi, mitologi, dan dunia fantasi."),
 ("kuno", "Kuno & Kerajaan", "Sebelum 1912", "Istana, dinasti, dan kerajaan rekaan."),
 ("republik", "Era Republik", "1912–1949", "Kisah di masa Republik Tiongkok dan Shanghai tempo dulu."),
 ("dekade", "Era Tahun 50–90an", "1950–1999", "Kehidupan dan percintaan pada paruh kedua abad ke-20."),
 ("modern", "Modern", "2000–sekarang", "Kampus, kota, dunia kerja, dan kehidupan masa kini."),
 ("masa-depan", "Masa Depan & Kiamat", "Abad mendatang", "Antarbintang, fiksi ilmiah, dan perjuangan bertahan hidup."),
 ("lintas", "Lintas Era", "Melintasi zaman", "Perjalanan menembus waktu dan berbagai dunia cerita."),
]

F = lambda s: re.compile(s, re.I)
FUTURE = F(r"\b(?:kiamat|apokali\w*|apocalyp\w*|masa depan(?! yang)|futur\w*|antar\s*bintang|sci[- ]fi|fiksi ilmiah|mecha|zombie\w*|antariksa|cyberpunk|pasca[- ]apokali\w*)\b|星际|末世|未来|科幻|丧尸")
REPUBLIC = F(r"\b(?:minguo|republik tiongkok|era republik|zaman republik|masa republik|shanghai tempo dulu)\b|民国")
DECADE = F(r"年代文|[五六七八九]十年代|重回[五六七八九]零|(?:重回)?[五六七八九]零年代|\b(?:era|tahun|dekade)\s*(?:19)?[5-9]0(?:\s*[-–]?\s*an|\s*[-–]\s*(?:19)?[5-9]0an)?\b|\btahun 19[5-9]\d\b|\b19[5-9]0[- ]?an\b|\b(?:novel era tertentu|kisah era lampau)\b")
XIAN = F(r"\b(?:xianxia|kultivasi|mitologi\w*|mitos|era purba|era primordial|tiga alam|alam dewa|pendewaan|dewi kuno|honghuang)\b|修仙|修真|仙侠|洪荒|玄幻|修神")
ANCIENT = F(r"\b(?:kuno|kerajaan|istana|dinasti|sejarah(?: fiktif)?\s*(?:$|·)|historical|historis|abad pertengahan|wuxia|persilatan|jianghu|kekaisaran|kaisar|permaisuri|selir|putri mahkota|zaman feodal)\b|古代|穿越|宫廷|宫斗|清朝|大唐|朝廷|王朝|古言|江湖|王爷|皇后|公主")
# 穿越 hanya berarti transmigrasi; jangan gunakan sebagai penanda tunggal zaman kuno.
ANCIENT = F(ANCIENT.pattern.replace("穿越|",""))
MODERN = F(r"\b(?:modern|urban|perkotaan|kota|kampus|sekolah|universitas|mahasiswa\w*|sma|ceo|kantor|dunia kerja|dunia hiburan|kontemporer|entertainment)\b|现代|校园|都市|职场|娱乐圈|总裁|大学生|高中")
FANTASY = F(r"\b(?:fantasi|sihir|dunia lain|dunia sihir|naga|siluman & iblis|dunia iblis & siluman|alien)\b|西方奇幻|魔法|异世界")
CROSS = F(r"\b(?:lintas waktu|lintas zaman|lintas era|melintasi ruang dan waktu|melintasi waktu|dari zaman kuno ke masa kini|dari masa kuno ke masa kini|dari kuno ke modern|transmigrasi cepat|quick wear|quick transmigration|sistem & jelajah dunia|transmigrasi melintasi waktu & dunia|kehidupan lalu dan sekarang|kehidupan lampau & kini)\b|快穿|穿梭时空|穿越时空|古今")
TRANSMIG = F(r"\b(?:transmigrasi|menyeberang|melintasi|terperangkap di)\b|穿越|穿书")
MODERN_BEFORE = F(r"\b(?:modern|masa kini|abad ke-21|wanita karier|zaman sekarang)\b|现代")

def detect(text, title=False):
    if not text: return None
    # Frasa ramalan tidak menunjukkan latar masa depan.
    text = re.sub(r"\b(?:melihat|meramal|memprediksi|mengetahui)\s+(?:tentang\s+)?masa depan\b","",text,flags=re.I)
    if FUTURE.search(text.replace("Fantasi & masa depan","").replace("fantasi & masa depan","")):
        return "masa-depan"
    if REPUBLIC.search(text): return "republik"
    if DECADE.search(text): return "dekade"
    if XIAN.search(text): return "xianxia"
    if ANCIENT.search(text): return "kuno"
    if MODERN.search(text): return "modern"
    if FANTASY.search(text): return "xianxia"
    return None

def classify(b, meta, syn=""):
    genre = meta["genres"][b[7]][0] if isinstance(b[7],int) and b[7] < len(meta["genres"]) else ""
    tags = [meta["tags"][i][0] for i in (b[8] or []) if isinstance(i,int) and i < len(meta["tags"])]
    tagtext = " | ".join(tags)
    title = str(b[2] or "") + " | " + str(b[3] or "")
    combined = " | ".join([genre,tagtext,title])

    # Tag dan genre yang spesifik diutamakan daripada kategori umum.
    primary = None
    if REPUBLIC.search(combined): primary="republik"
    elif DECADE.search(" | ".join([genre,tagtext])) or DECADE.search(title): primary="dekade"
    if not primary:
        metadata=" | ".join([genre,tagtext])
        cleaned=re.sub(r"fantasi & masa depan|melihat masa depan|meramal masa depan|membaca pikiran & melihat masa depan","",metadata,flags=re.I)
        if FUTURE.search(cleaned): primary="masa-depan"
    if not primary and XIAN.search(" | ".join([genre,tagtext])):
        primary="xianxia"
    if not primary:
        # Genre utama menentukan latar; tag melengkapi genre yang umum.
        primary=detect(genre)
    if not primary:
        primary=detect(tagtext)
    if not primary:
        primary=detect(title,True)
    if not primary and re.search(r"sejarah|fantasi & masa depan",genre,re.I):
        primary="kuno" if "sejarah" in genre.lower() else "xianxia"

    intro=(str(b[11] or "")+" "+str(syn or ""))[:1600]
    if not primary:
        # Cadangan hanya untuk judul dan metadata yang tidak menyebut era.
        primary=detect(re.sub(r"\b(?:masa depan|dewa)\b","",intro).strip()) if intro else None
        if not primary and FUTURE.search(intro) and re.search(r"kiamat|akhir dunia|antar\s*bintang|futuristik",intro,re.I):
            primary="masa-depan"

    if primary in ("modern","kuno","xianxia",None):
        # Sebutan dekade yang jelas pada sinopsis dapat menyempurnakan kategori umum.
        if re.search(r"(?:kembali|terlahir kembali|terbangun|berlatar|hidup|pindah|transmigrasi|tiba).{0,45}(?:(?:tahun|dekade|era)\s*(?:19)?[5-9]0(?:\s*-?\s*an)?)",intro,re.I):
            primary="dekade"
        elif re.search(r"民国",str(syn or "")[:800]) and primary in ("kuno",None):
            primary="republik"

    quick=bool(re.search(r"transmigrasi cepat|quick wear|quick transmigration|sistem & jelajah dunia|快穿",combined,re.I))
    explicit=bool(CROSS.search(combined))
    moving=bool(TRANSMIG.search(combined))
    across=False
    if primary and primary not in ("modern",):
        if MODERN_BEFORE.search(combined): across=True
        elif moving and MODERN_BEFORE.search(intro): across=True
    elif primary=="modern" and explicit:
        across=True
    cross=quick or explicit or across
    if cross and quick: return [] if False else ["lintas"]
    return ([primary] if primary else [])+(["lintas"] if cross else [])

def popularity():
    scores={}
    p=BOOK_DIR/"galeri.json"
    if p.exists():
        for r in json.loads(p.read_text(encoding="utf-8")).get("books",[]):
            try: scores["52:"+str(r[0])]=float(r[6] or 0)
            except (ValueError,TypeError,IndexError): pass
    p=JJ_DIR/"manifest.json"
    if p.exists():
        m=json.loads(p.read_text(encoding="utf-8"))
        for rel in m.get("chunks",[]):
            for r in json.loads((JJ_DIR.parent/rel).read_text(encoding="utf-8")):
                try: scores["jj:"+str(r[0])]=float(r[8] or 0)
                except (ValueError,TypeError,IndexError): pass
    return scores

def build():
    meta=json.loads((DATA/"meta.json").read_text(encoding="utf-8"))
    books=[]
    for c in meta["chunks"]:
        books.extend(json.loads((ROOT/c).read_text(encoding="utf-8")))
    syn={}
    for p in sorted(DATA.glob("syn-*.json")):
        syn.update(json.loads(p.read_text(encoding="utf-8")))
    scores=popularity()
    eras={e[0]:[] for e in ERAS}
    unknown=0
    for b in books:
        found=classify(b,meta,syn.get(b[0],""))
        if not found: unknown+=1
        for e in found: eras[e].append(b[0])
    for ids in eras.values():
        ids.sort(key=lambda i:(-scores.get(i,0),i))
    out={
      "v":meta.get("v",""),
      "total":len(books),
      "unclassified":unknown,
      "eras":[
        {"id":e[0],"name":e[1],"years":e[2],"description":e[3],"ids":eras[e[0]]}
        for e in ERAS
      ]
    }
    (DATA/"era.json").write_text(json.dumps(out,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print("Lini Masa Era:",", ".join(f"{e[1]}={len(eras[e[0]])}" for e in ERAS),f"| tanpa era={unknown} | popularitas={sum(b[0] in scores for b in books)}")
    return out

if __name__=="__main__":
    build()
