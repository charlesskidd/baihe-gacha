#!/usr/bin/env python3
"""Buat data/musiman.json untuk halaman Rak Musiman.

Jalankan: python3 build_musiman.py (ikut dijalankan oleh build.py).

Aturan pemilihan:
- Setiap rak punya pola label (genre + tag bahasa Indonesia) dan pola teks
  (judul bahasa Indonesia + sinopsis lengkap). Satu kecocokan sudah cukup.
- Semua pola adalah regex tanpa membedakan huruf besar/kecil.
- "exclude" membuang novel yang labelnya tidak cocok dengan suasana rak.
- Urutan berdasarkan popularitas yang sama dengan Lini Masa Era dan Peta Rasa
  (52shuku: galeri.json kolom 6; JJWXC: data kolom 8), lalu ID.
- Judul yang sama dari penulis yang sama hanya diambil sekali per bulan.
- Novel tidak diulang di rak lain pada bulan yang sama agar tiap rak beragam.
- Maksimal 120 novel terpopuler per rak; rak dengan kurang dari 30 novel dilewati.

Format keluaran: {"v": ..., "months": {"1": [{id,title,desc,ids:[...]}, ...], ...},
"authors": {nama asli: nama latin}}.
"""
from __future__ import annotations
import json
import re
import sys
from pathlib import Path
from build_rasa import popularity

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
MIN_BOOKS = 30
MAX_BOOKS = 120
DARK = r"tragedi|\bbe\b|akhir sedih|penuh derita|drama menyedihkan|horor"

# (judul, deskripsi, pola label, pola judul/sinopsis, pola label yang dibuang)
# Gunakan r"(?!)" untuk kolom yang tidak dipakai.
NONE = r"(?!)"
MONTHS = {
 1: [
  ("Awal Baru", "Kesempatan kedua untuk menulis ulang hidup di tahun yang baru.",
   r"terlahir kembali|kesempatan kedua|bangkit|penebusan",
   r"\b(?:awal baru|awal yang baru|memulai (?:hidup(?:nya)?)? (?:baru|dari awal)|kehidupan baru|kesempatan kedua|peluang kedua|tahun baru)\b", ""),
  ("Reuni & Bertemu Lagi", "Teman lama dan cinta yang kembali dipertemukan.",
   r"teman masa kecil|balikan|mantan kekasih",
   r"\b(?:reuni|bertemu kembali|bertemu lagi|pertemuan kembali|bersatu kembali|dipertemukan kembali)\b", ""),
  ("Semangat Menyambut Tahun Baru", "Kisah inspiratif tentang orang-orang yang berani mengejar mimpi.",
   r"inspiratif|penuh semangat|bangkit dari bawah|olahraga & kompetisi",
   r"\b(?:mewujudkan mimpi|menggapai mimpi|mengejar mimpi|pantang menyerah|berjuang untuk masa depan)\b", ""),
 ],
 2: [
  ("Romansa Manis", "Cerita manis untuk menemani Hari Valentine.",
   r"manis|menggoda|akhir bahagia",
   r"\b(?:valentine|hari kasih sayang|hari valentine|cinta yang manis|romansa manis|pacaran yang manis)\b", DARK),
  ("Imlek & Keluarga", "Kehangatan keluarga, rumah besar, dan tradisi perayaan.",
   r"imlek|festival musim semi|keluarga yang hangat",
   r"\b(?:imlek|tahun baru imlek|tahun baru cina|tahun baru tiongkok|festival lentera|festival musim semi|angpao|ang pau|lentera merah|makan malam keluarga|berkumpul bersama keluarga|keluarga yang hangat)\b", ""),
  ("Cinta Pertama & Cinta Diam-Diam", "Degup pertama yang tak pernah terlupakan.",
   r"cinta pertama|cinta diam-diam",
   r"\b(?:cinta pertama|jatuh cinta pada pandangan pertama|cinta diam-diam|diam-diam (?:menyukai|mencintai|menyukainya)|mengagumi (?:nya )?diam-diam|naksir)\b", ""),
 ],
 3: [
  ("Hujan & Rindu", "Cerita rindu dan kehilangan untuk ditemani suara hujan.",
   r"melankolis|cinta bertepuk sebelah|menyesal|penyesalan|kehilangan|perpisahan",
   r"\b(?:hujan|hujan deras|hujan-hujan|musim hujan|payung|rindu|kerinduan|merindukan)\b", ""),
  ("Perempuan Penuh Daya", "Merayakan hari perempuan bersama tokoh utama yang tangguh.",
   r"tokoh utama perempuan yang kuat|wanita tangguh|matriarki|perempuan berkuasa",
   r"\b(?:wanita mandiri|perempuan mandiri|wanita yang mandiri|perempuan yang kuat|membela hak perempuan|kesetaraan gender)\b", ""),
  ("Surat & Kenangan Lama", "Surat, buku harian, dan ingatan yang tetap tersimpan.",
   r"kehidupan lalu dan sekarang|kehidupan lampau|jodoh lintas zaman|amnesia",
   r"\b(?:surat cinta|surat-surat|buku harian|kisah lama|kenangan lama)\b|\bsurat\b", ""),
 ],
 4: [
  ("Rindu di Akhir Musim Hujan", "Hujan, perpisahan, dan harapan untuk saling memahami.",
   r"hujan|perpisahan|perceraian",
   r"\b(?:pelangi|musim semi|gerimis|rintik hujan|hujan|rindu|kerinduan)\b", ""),
  ("Semangat Kartini", "Perempuan yang melawan takdir dan menentukan jalannya sendiri.",
   r"menyamar jadi laki-laki|menyamar jadi pria|putri kerajaan|matriarki",
   r"\b(?:perempuan yang mengejar|menjadi pejabat perempuan|jenderal perempuan|kaisar wanita|kaisar perempuan|kebebasan perempuan|melawan perjodohan|pernikahan paksa|perjodohan|hak perempuan)\b", ""),
  ("Tumbuh Perlahan", "Kisah cinta yang tumbuh sedikit demi sedikit seperti musim semi.",
   r"kedekatan yang menumbuhkan|cinta tumbuh|slow burn",
   r"\b(?:bunga mekar|mekar|musim semi|perlahan jatuh cinta|perlahan-lahan jatuh cinta|cinta tumbuh)\b", DARK),
 ],
 5: [
  ("Dunia Kerja & Karier", "Ambisi, romansa kantor, dan perjuangan mencari nafkah.",
   r"dunia kerja|\bceo\b|profesional elite|kantor",
   r"\b(?:rekan kerja|atasan(?:nya)?|sekretaris|karyawan|lembur|dunia kerja|tempat kerja)\b", ""),
  ("Guru & Murid", "Mengisi Hari Pendidikan Nasional dengan kisah belajar dan mengajar.",
   r"guru (?:dan|&) murid|siswa berprestasi|dunia akademik|akademi",
   r"\b(?:guru|gurunya|dosen|dosennya|profesor|pembimbingnya)\b", ""),
  ("Dokter & Penyembuh Hati", "Cerita tentang merawat dan menyelamatkan orang lain.",
   r"dokter|tabib|rumah sakit|menyembuhkan",
   r"\b(?:dokter|perawat|tabib|rumah sakit|tabib istana)\b", ""),
 ],
 6: [
  ("Liburan Sekolah & Masa Remaja", "Masa muda yang riang, nakal, dan penuh kenangan.",
   r"masa remaja|masa muda|romansa muda",
   r"\b(?:liburan sekolah|libur sekolah|liburan semester|masa remaja|teman sekelas)\b", ""),
  ("Petualangan Dunia Lain", "Kabur sejenak ke dunia fantasi dan petualangan.",
   r"petualangan|dunia lain|dunia persilatan|wuxia|fantasi sihir|sihir",
   r"\b(?:petualangan|mengembara|pengembaraan|menjelajahi dunia)\b", ""),
  ("Kuliner & Hidup Santai", "Makanan lezat dan keseharian tanpa terburu-buru.",
   r"kuliner|santai tanpa ambisi|si pemalas|hewan peliharaan|bertani|bercocok tanam",
   r"\b(?:memasak|restoran|toko roti|kafe|kuliner|warung|kucing peliharaan)\b", ""),
 ],
 7: [
  ("Kampus & Tahun Ajaran Baru", "Mahasiswa baru, ospek, dan asmara di bangku kuliah.",
   r"kampus|universitas|kuliah",
   r"\b(?:kampus|universitas|mahasiswa(?:wi)?|mahasiswinya|kuliah|tahun ajaran baru|mahasiswa baru|siswa baru|murid baru)\b", ""),
  ("Asmara di Sekolah", "Dari bangku sebelah sampai gerbang sekolah.",
   r"kehidupan sekolah|sekolah / kampus|juara kelas|kakak kelas",
   r"\b(?:sekolah menengah|sma|smp|akademi|kakak kelas|adik kelas|teman sebangku)\b", ""),
  ("Teman Sekamar & Tetangga", "Kedekatan yang dimulai dari tinggal berdekatan.",
   r"tinggal bersama|tetangga|teman sekamar|serumah",
   r"\b(?:teman sekamar|tetangga(?:nya)?|tinggal bersama|asrama|kos-kosan|rumah kos|satu atap)\b", ""),
 ],
 8: [
  ("Musim Panas & Liburan", "Pantai, perjalanan, dan hari-hari cerah di bawah matahari.",
   r"liburan|perjalanan wisata",
   r"\b(?:musim panas|liburan|berlibur|libur panjang|pantai|pulau|berwisata|wisata|perjalanan wisata|piknik)\b", DARK),
  ("Semangat Kemerdekaan", "Perjuangan membebaskan diri dan keberanian melawan penindasan.",
   r"jenderal|militer|medan perang|perang",
   r"\b(?:kemerdekaan|merdeka|membebaskan diri|membebaskan dirinya|bebas dari belenggu|memberontak|pemberontakan|revolusi)\b", ""),
  ("Panggung & Konser", "Idola, musik, dan gemerlap dunia hiburan.",
   r"dunia hiburan|idola|selebritas|acara varietas|industri film",
   r"\b(?:konser|panggung musik|penyanyi|grup idola|girl group|band musik)\b", ""),
 ],
 9: [
  ("Kisah di Bawah Cahaya Bulan", "Festival bulan, legenda, dan malam-malam yang indah.",
   r"bulan|rembulan|musim gugur",
   r"\b(?:festival pertengahan musim gugur|pertengahan musim gugur|bulan purnama|kue bulan|cahaya bulan|rembulan|di bawah bulan|musim gugur)\b", ""),
  ("Nostalgia Masa Lalu", "Kembali ke kota dan zaman yang pernah ditinggalkan.",
   r"novel era tertentu|kisah era lampau|era republik|lintas waktu",
   r"\b(?:nostalgia|masa lalu yang indah|kenangan masa kecil|zaman dahulu kala|tahun 19[5-9]0|kota lama)\b", ""),
  ("Keluarga & Saudara", "Cerita tentang ikatan, dukungan, dan konflik di dalam keluarga.",
   r"intrik keluarga|putri asli|putri palsu|memiliki anak|punya anak",
   r"\b(?:hubungan keluarga|kehidupan keluarga|saudara kembar|adik perempuan|kakak perempuan)\b", ""),
 ],
 10: [
  ("Misteri & Horor", "Teka-teki, ketakutan, dan rahasia untuk malam Halloween.",
   r"horor|misteri|detektif|menegangkan|thriller|kriminal",
   r"\b(?:halloween|misteri|pembunuhan|detektif|horor|menyeramkan|rumah tua|rumah angker)\b", ""),
  ("Hantu, Siluman & Supranatural", "Makhluk dari sisi lain dunia yang mulai menampakkan diri.",
   r"supranatural|siluman|iblis|vampir|cthulhu|metafisika",
   r"\b(?:hantu|hantu-hantu|siluman|vampir|kutukan|makhluk halus|supranatural|pengusir setan)\b", ""),
  ("Bertahan di Dunia Mencekam", "Kiamat dan permainan hidup-mati untuk pecinta adrenalin.",
   r"kiamat|aliran tak terbatas|dunia tanpa batas|pasca ?kehancuran",
   r"\b(?:kiamat|zombie|apokalips|permainan bertahan hidup|dunia mimpi buruk)\b", ""),
 ],
 11: [
  ("Keberanian Para Pahlawan", "Mengenang Hari Pahlawan lewat tokoh yang berkorban dan melindungi sesama.",
   r"pahlawan|sentinel & guide|kekuatan super",
   r"\b(?:pahlawan|pahlawannya|menyelamatkan dunia|mengorbankan diri|mengorbankan dirinya|melindungi rakyat|menyelamatkan banyak orang)\b", ""),
  ("Memeluk Luka Hati", "Cerita hangat untuk beristirahat dan pulih bersama.",
   r"menyembuhkan|healing|menghangatkan|penebusan",
   r"\b(?:menyembuhkan satu sama lain|saling menyembuhkan|saling mengobati|menghangatkan hati|saling menguatkan|kehangatan)\b", ""),
  ("Komedi Pengusir Jenuh", "Bacaan kocak saat musim hujan mulai datang.",
   r"komedi|kocak|ide nyeleneh|humor|lucu",
   r"\b(?:komedi|kocak|lucu|menggelikan|humoris)\b", DARK),
 ],
 12: [
  ("Festival Akhir Tahun", "Perayaan, pesta, dan pertemuan di penghujung tahun.",
   r"natal|tahun baru|akhir tahun",
   r"\b(?:natal|malam natal|tahun baru|malam tahun baru|akhir tahun|penghujung tahun|hari raya|perayaan|pesta dansa|kembang api|festival lentera|festival musim dingin|hadiah tahun baru)\b", ""),
  ("Salju & Musim Dingin", "Kehangatan kecil di tengah cuaca dingin.",
   r"musim dingin|salju",
   r"\b(?:musim dingin|bersalju|salju turun|turun salju|salju yang turun|hujan salju|badai salju|salju pertama|pemandangan salju|hamparan salju|tumpukan salju|tertutup salju|diselimuti salju|hari bersalju|malam salju|manusia salju)\b", ""),
  ("Pulang Kampung & Hangatnya Rumah", "Kembali ke desa, membangun rumah, dan menemukan tempat pulang.",
   r"bertani|bercocok tanam|pedesaan|desa",
   r"\b(?:pulang kampung|mudik|kampung halaman|kota kelahiran|desa asal(?:nya)?|rumah masa kecil|kembali ke desa|pulang ke desa|membangun rumah|kehidupan di desa|hidup di desa|kehidupan pedesaan)\b", ""),
 ],
}

def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))

def build():
    meta = load(DATA / "meta.json")
    books = [b for c in meta["chunks"] for b in load(ROOT / c)]
    syn = {}
    for p in sorted(DATA.glob("syn-*.json")):
        syn.update(load(p))
    pop = popularity()
    target = DATA / "musiman.json"
    # Jika data popularitas sumber tidak tersedia, pertahankan urutan sebelumnya.
    if not pop and target.exists():
        old = load(target)
        rank = []
        for shelves in old.get("months", {}).values():
            for s in shelves:
                rank.extend(s["ids"])
        for i, bid in enumerate(rank):
            pop.setdefault(bid, len(rank) - i)

    cjk = re.compile(r"[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]")
    books.sort(key=lambda b: (-pop.get(b[0], 0), b[0]))
    rows = []
    for b in books:
        labels = [meta["genres"][b[7]][0]] if isinstance(b[7], int) and 0 <= b[7] < len(meta["genres"]) else []
        labels += [meta["tags"][i][0] for i in (b[8] or []) if isinstance(i, int) and 0 <= i < len(meta["tags"])]
        title = str(b[2] or "")
        if cjk.search(title):
            latin = [x.strip() for x in title.split(" · ") if x.strip() and not cjk.search(x)]
            title = latin[0] if latin else ""
        if not title:
            continue
        text = title + "\n" + str(syn.get(b[0]) or b[11] or "")
        author = str(b[4] or "")
        duplicate = re.sub(r"\W+", "", (title + "|" + author).lower())
        rows.append((b, " | ".join(labels), text, duplicate))

    out = {}
    by_id = {b[0]: b for b in books}
    selected = set()
    for month, shelves in MONTHS.items():
        result = []
        used = set()
        for idx, (title, desc, lab, txt, exc) in enumerate(shelves, 1):
            rl, rt = re.compile(lab, re.I), re.compile(txt, re.I)
            rexc = re.compile(exc, re.I) if exc else None
            ids, keys = [], set()
            matches = 0
            for b, labels, text, duplicate in rows:
                if duplicate in used or duplicate in keys:
                    continue
                if rexc and rexc.search(labels):
                    continue
                if rl.search(labels) or rt.search(text) or (title == "Salju & Musim Dingin" and re.search(r"\b(?:salju|musim dingin)\b", str(b[2]), re.I)):
                    matches += 1
                    ids.append(b[0])
                    keys.add(duplicate)
                    if len(ids) >= MAX_BOOKS:
                        break
            if len(ids) < MIN_BOOKS:
                print(f"Dilewati {month:02d}: {title} ({len(ids)})")
                continue
            used.update(keys)
            selected.update(ids)
            result.append({"id": f"{month}-{idx}", "title": title, "desc": desc, "ids": ids})
            print(f"{month:02d} {title}: {len(ids)}")
        out[str(month)] = result

    # Nama penulis latin; gunakan transliterasi yang sudah dimiliki kalender bila ada.
    known = {}
    if (DATA / "kalender.json").exists():
        known.update(load(DATA / "kalender.json").get("authors", {}))
    sys.path.insert(0, "/workspace/baihe/pylib")
    try:
        from pypinyin import lazy_pinyin, Style
    except ImportError:
        lazy_pinyin = None
    authors = {}
    for bid in sorted(selected):
        a = str(by_id[bid][4] or "")
        if not cjk.search(a) or a in authors:
            continue
        if a in known:
            authors[a] = known[a]
            continue
        t = re.sub(r"[（(][^()（）]*[)）]", lambda m: "" if cjk.search(m.group(0)) else m.group(0), a)
        parts = [p.strip() for p in t.split(" · ") if p.strip() and not cjk.search(p)]
        if parts:
            authors[a] = " · ".join(parts)
        elif lazy_pinyin:
            chunks = re.split("(" + cjk.pattern + "+)", t)
            authors[a] = " ".join(
                " ".join(x[:1].upper() + x[1:] for x in lazy_pinyin(ch, style=Style.TONE)) if cjk.search(ch) else ch.strip()
                for ch in chunks if ch.strip()
            ).strip()
        else:
            authors[a] = cjk.sub("", t).strip()

    payload = {"v": meta.get("v", ""), "months": out, "authors": authors}
    target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Rak Musiman:", len(selected), "novel unik,", target.stat().st_size, "bytes")
    return payload

if __name__ == "__main__":
    build()
