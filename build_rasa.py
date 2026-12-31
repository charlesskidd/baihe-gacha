#!/usr/bin/env python3
"""Buat data/rasa.json untuk halaman Peta Rasa.

Setiap novel dinilai pada dua sumbu dari genre + tag yang sudah ada:
  x : Manis (-)  <->  Angst (+)
  y : Ringan (-) <->  Berat (+)

Skor = jumlah bobot semua label yang cocok. Label dicocokkan tanpa
membedakan huruf besar/kecil. Novel tanpa satu pun label bernilai
dianggap tidak dapat dinilai dan tidak dimasukkan.

Format keluaran (ringkas, tanpa sinopsis):
  {"v": ..., "total": N, "scored": N, "unscored": N,
   "items": [[id, x, y], ...]}   # x, y bilangan bulat -100..100
  Urutan items = popularitas menurun (dipakai untuk urutan "Populer").
"""
from __future__ import annotations
import json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
BOOK_DIR = Path("/workspace/baihe/footer-repos/baihe-book/data")
JJ_DIR = Path("/workspace/baihe/jjwxc-gl/data")

# ---------------------------------------------------------------------------
# TABEL BOBOT  (pola regex, bobot x, bobot y)
#   x negatif = Manis,  x positif = Angst
#   y negatif = Ringan, y positif = Berat
# Pola dicari di dalam label (genre atau tag).
# ---------------------------------------------------------------------------
W = [
    # --- Manis (x negatif), sebagian juga Ringan ---------------------------
    (r"manis",                                   -3, -1),
    (r"komedi|kocak|humor|sindir",               -2, -2),
    (r"healing|menyembuhkan|menghangatkan|\bhangat\b", -2, -1),
    (r"lucu|imut|menggemaskan",                  -2, -1),
    (r"\bhe\b|akhir bahagia",                     -2,  0),
    (r"memuaskan|bikin puas",                     -1, -1),
    (r"pasangan serasi",                         -1,  0),
    (r"kedekatan yang menumbuhkan|cinta tumbuh|slow burn", -1, 0),
    (r"pernikahan kontrak|nikah dulu|kontrak cinta", -1, -1),
    (r"menggoda|tsundere",                       -1, -1),
    (r"bahagia|ceria",                           -1, -1),
    (r"romansa|percintaan|\bcinta\b|jatuh cinta",  -1,  0),  # sinyal lemah
    # --- Ringan (y negatif) -----------------------------------------------
    (r"\bringan\b",                               -1, -3),
    (r"santai|tanpa ambisi|pemalas|hidup santai", -1, -3),
    (r"sehari-hari|slice of life|kehidupan kota|anekdot", -1, -2),
    (r"kuliner",                                 -1, -2),
    (r"bertani|bercocok tanam|pedesaan|membangun hidup", -1, -2),
    (r"ide nyeleneh|imajinasi liar|chuuni|gagasan tak terduga", -1, -2),
    (r"sekolah|kampus|masa remaja|masa muda|romansa muda",  0, -1),
    (r"cepat lewat|quick wear|transmigrasi cepat", 0, -1),
    (r"episodik|cerita lepas|cerita pendek|light novel", 0, -1),
    (r"salah paham|kebetulan",                     0, -1),
    (r"dunia hiburan|entertainment|idola|aktris|varietas|siaran langsung", 0, -1),
    # --- Angst (x positif) ------------------------------------------------
    (r"menyedihkan|derita|menyakitkan",            3,  1),
    (r"tragedi|tragis|akhir sedih|melankolis",     4,  1),
    (r"\bbe\b",                                    4,  1),
    (r"balas dendam|dendam|pembalasan",            3,  1),
    (r"cinta (dan|&) benci|hubungan cinta & benci", 2,  0),
    (r"bertepuk sebelah|tak berbalas",             2,  0),
    (r"menyesal|penyesalan|kehilangan|perpisahan|putus cinta|perceraian", 2, 0),
    (r"pengganti|pengkhianatan|trauma",            2,  0),
    (r"yandere|posesif|memaksa memiliki",          1,  0),
    (r"melodrama|drama berlebihan",                1,  0),
    (r"balikan setelah putus|mantan kekasih",      1,  0),
    # --- Berat (y positif) ------------------------------------------------
    (r"drama serius|cerita serius|drama & cerita serius|· drama\b|\bdrama\b", 0, 3),
    (r"politik|intrik|perebutan tahta|kekuasaan",  0,  3),
    (r"misteri|detektif|teka-teki|kasus",          0,  3),
    (r"kriminal|pembunuhan|polisi|penyidik|pengadilan", 0, 3),
    (r"horor|hantu|cthulhu|kutukan|mimpi buruk|angker", 1, 3),
    (r"thriller|menegangkan|psikologis",           1,  3),
    (r"kiamat|apokali|zombie|pascakehancuran|bertahan hidup|polusi nuklir", 1, 3),
    (r"perang|peperangan|medan perang|militer",    0,  3),
    (r"sejarah|klasik|karya sastra|era republik|minguo", 0, 2),
    (r"pendewasaan|realistis|berbagai lapisan|segala lapisan", 0, 2),
    (r"alur rumit|hubungan rumit|perasaan rumit",  1,  2),
    (r"infinite flow|aliran tak terbatas|arena hidup mati", 0, 3),
    (r"pengorbanan|dibenci banyak orang",          2,  1),
    (r"istana|kerajaan|bangsawan",                 0,  1),
    (r"supranatural|siluman|iblis",                0,  1),
]
RULES = [(re.compile(p, re.I), x, y) for p, x, y in W]


def hash_id(s: str) -> int:
    h = 2166136261
    for ch in s.encode("utf-8"):
        h = ((h ^ ch) * 16777619) & 0xFFFFFFFF
    return h


def popularity():
    scores = {}
    p = BOOK_DIR / "galeri.json"
    if p.exists():
        for r in json.loads(p.read_text(encoding="utf-8")).get("books", []):
            try:
                scores["52:" + str(r[0])] = float(r[6] or 0)
            except (ValueError, TypeError, IndexError):
                pass
    p = JJ_DIR / "manifest.json"
    if p.exists():
        m = json.loads(p.read_text(encoding="utf-8"))
        for rel in m.get("chunks", []):
            for r in json.loads((JJ_DIR.parent / rel).read_text(encoding="utf-8")):
                try:
                    scores["jj:" + str(r[0])] = float(r[8] or 0)
                except (ValueError, TypeError, IndexError):
                    pass
    return scores


def squash(v: float, scale: float) -> int:
    """Petakan skor mentah ke -100..100 secara halus (tanh)."""
    import math
    return int(round(100 * math.tanh(v / scale)))


def main():
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    genres = [g[0] for g in meta["genres"]]
    tags = [t[0] for t in meta["tags"]]
    books = []
    for c in meta["chunks"]:
        books.extend(json.loads((ROOT / c).read_text(encoding="utf-8")))

    raw = []
    for b in books:
        labels = [genres[b[7]]] if isinstance(b[7], int) and b[7] < len(genres) else []
        labels += [tags[t] for t in (b[8] or []) if isinstance(t, int) and t < len(tags)]
        x = y = 0.0
        hit = False
        for lab in labels:
            for rx, wx, wy in RULES:
                if rx.search(lab):
                    x += wx
                    y += wy
                    hit = True
        raw.append((b[0], x, y, hit))

    pop = popularity()
    items = []
    unscored = 0
    for bid, x, y, hit in raw:
        if not hit:
            unscored += 1
            continue
        # Sebaran kecil deterministik (±3) agar novel dengan label sama
        # tidak menumpuk di satu titik pada peta.
        jx = (hash_id(bid) % 7) - 3
        jy = (hash_id(bid + "#y") % 7) - 3
        items.append([bid, max(-100, min(100, squash(x, 5.0) + jx)), max(-100, min(100, squash(y, 5.0) + jy))])
    items.sort(key=lambda it: (-pop.get(it[0], 0), it[0]))
    out = {
        "v": meta.get("v", ""),
        "total": len(books),
        "scored": len(items),
        "unscored": unscored,
        "pop": len(pop),
        "items": items,
    }
    (DATA / "rasa.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"total={len(books)} scored={len(items)} unscored={unscored} pop={len(pop)}")


if __name__ == "__main__":
    main()
