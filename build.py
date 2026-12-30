#!/usr/bin/env python3
"""Build script for charlesskidd/baihe-gacha.

Combines all 52shuku novels (from baihe-book) and JJWXC novels (from baihe-jjwxc)
into compact sharded static JSON + neutral favicons + robots.txt.
Re-run this script anytime either catalog updates.
"""

from __future__ import annotations

import glob
import hashlib
import json
import os
import re
from collections import Counter
from datetime import datetime, timezone, timedelta
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
ASSETS_DIR = ROOT / "assets"

BOOK_DIR = Path("/workspace/baihe/footer-repos/baihe-book/data")
JJ_DIR = Path("/workspace/baihe/jjwxc-gl/data")

CAT_SHARDS = 10
SYN_SHARDS = 64

WIB = timezone(timedelta(hours=7))
MONTHS_ID = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]


def clean_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip())

UNKNOWN_AUTHORS = {"", "tidak tercatat", "penulis tidak tercatat", "anonim", "unknown", "-", "—"}


def normalize_author(raw: str) -> tuple[str, str]:
    """Normalize author across 52shuku ('Jué Gē (绝歌)') and JJWXC ('绝歌').
    Returns (merge_key, zh_name). Empty merge_key means unknown author.
    """
    s = clean_whitespace(raw or "")
    if not s or s.lower() in UNKNOWN_AUTHORS:
        return ("", "")
    # Extract CJK inside parentheses, e.g. "Xiǎo Yín Hóu (小银喉)"
    m = re.search(r"[（(]([^()（）]*[\u3400-\u9fff][^()（）]*)[)）]", s)
    if m:
        zh = re.sub(r"\s+", "", m.group(1)).strip()
        return ("zh:" + zh.lower(), zh)
    if re.search(r"[\u3400-\u9fff]", s):
        zh = re.sub(r"\s+", "", s)
        return ("zh:" + zh.lower(), zh)
    return ("lat:" + s.lower(), "")



def clean_synopsis(text: str) -> str:
    s = (text or "").strip()
    s = re.sub(r"^(?:Sinopsis|Ringkasan|Deskripsi)\s*[:：-]\s*", "", s, flags=re.I)
    return s.strip()


def make_teaser(text: str, max_len: int = 155) -> str:
    s = clean_whitespace(clean_synopsis(text))
    if not s:
        return ""
    if len(s) <= max_len:
        return s
    cut = s[:max_len].rsplit(" ", 1)[0].rstrip(" ,;:-—")
    if len(cut) < 60:
        cut = s[:max_len].rstrip()
    return cut + "…"


def stable_shard(key: str, n: int) -> int:
    h = hashlib.md5(key.encode("utf-8")).digest()
    return int.from_bytes(h[:4], "big") % n


def generate_favicons() -> None:
    """Generate neutral minimalist open-book + subtle sparkle favicon (NO 'GL' text)."""
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    svg = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1d9bf0"/>
      <stop offset="100%" stop-color="#1d9bf0"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#bg)"/>
  <path d="M14 23c0-2.2 1.8-4 4-4h9.5c2.5 0 4.5 2 4.5 4.5V46c-1.8-1.6-4.1-2.5-6.6-2.5H18c-2.2 0-4-1.8-4-4V23z" fill="#ffffff" fill-opacity="0.96"/>
  <path d="M50 23c0-2.2-1.8-4-4-4h-9.5c-2.5 0-4.5 2-4.5 4.5V46c1.8-1.6 4.1-2.5 6.6-2.5H46c2.2 0 4-1.8 4-4V23z" fill="#ffffff" fill-opacity="0.84"/>
  <path d="M32 23.5V46" stroke="#1d9bf0" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M32 9.5l1.6 4.1 4.1 1.6-4.1 1.6L32 20.9l-1.6-4.1-4.1-1.6 4.1-1.6z" fill="#ffffff"/>
</svg>
'''
    (ASSETS_DIR / "favicon.svg").write_text(svg, encoding="utf-8")

    # Render crisp high-res PNG and downsample for 180x180 and 32x32
    S = 512
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded blue background
    r = 128
    draw.rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=(29, 155, 240, 255))
    # Subtle top-left sheen
    draw.rounded_rectangle([8, 8, S - 9, S // 2], radius=116, fill=(29, 155, 240, 255))

    # Open book left page
    draw.rounded_rectangle([112, 168, 254, 366], radius=28, fill=(255, 255, 255, 245))
    # Open book right page
    draw.rounded_rectangle([258, 168, 400, 366], radius=28, fill=(255, 255, 255, 218))
    # Spine shadow
    draw.rectangle([250, 178, 262, 366], fill=(29, 155, 240, 255))
    # Subtle page lines
    for y in (224, 266, 308):
        draw.rounded_rectangle([144, y, 226, y + 12], radius=6, fill=(182, 223, 251, 255))
        draw.rounded_rectangle([286, y, 368, y + 12], radius=6, fill=(182, 223, 251, 255))

    # Four-point white sparkle above center
    cx, cy, ro, ri = 256, 114, 46, 15
    sparkle = [
        (cx, cy - ro),
        (cx + ri, cy - ri),
        (cx + ro, cy),
        (cx + ri, cy + ri),
        (cx, cy + ro),
        (cx - ri, cy + ri),
        (cx - ro, cy),
        (cx - ri, cy - ri),
    ]
    draw.polygon(sparkle, fill=(255, 255, 255, 255))

    img.resize((180, 180), Image.Resampling.LANCZOS).save(ASSETS_DIR / "apple-touch-icon.png", optimize=True)
    img.resize((32, 32), Image.Resampling.LANCZOS).save(ASSETS_DIR / "favicon-32x32.png", optimize=True)


def write_robots() -> None:
    (ROOT / "robots.txt").write_text("User-agent: *\nDisallow: /\n", encoding="utf-8")


def load_52shuku() -> tuple[list[dict], dict[str, str]]:
    galeri = json.loads((BOOK_DIR / "galeri.json").read_text(encoding="utf-8"))
    syn_map: dict[str, str] = {}
    for p in sorted(glob.glob(str(BOOK_DIR / "galeri-syn" / "*.json"))):
        syn_map.update(json.loads(Path(p).read_text(encoding="utf-8")))

    records = []
    syn_out: dict[str, str] = {}
    for r in galeri.get("books", []):
        url = (r[9] or "").strip()
        if "jjwxc" in url.lower():
            continue
        raw_id = str(r[0])
        uid = f"52:{raw_id}"
        syn = clean_synopsis(syn_map.get(raw_id, ""))
        title_id = clean_whitespace(r[1] or "")
        title_orig = clean_whitespace(r[2] or "")
        author = clean_whitespace(r[3] or "Tidak tercatat")
        genre = clean_whitespace(r[4] or "Lainnya")
        pages = int(r[5] or 0)
        status = clean_whitespace(r[7] or "Tamat")
        tags = []
        seen_t = set()
        for t in (r[8] or []):
            t_clean = clean_whitespace(t)
            if t_clean and t_clean.lower() not in seen_t:
                seen_t.add(t_clean.lower())
                tags.append(t_clean)

        records.append({
            "id": uid,
            "src": 0,  # 52shuku
            "t": title_id or title_orig or "Tanpa Judul",
            "o": title_orig,
            "a": author,
            "p": pages,
            "s": status,
            "g": genre,
            "tg": tags,
            "u": url,
            "c": "",  # stylized CSS cover
            "ts": make_teaser(syn),
        })
        syn_out[uid] = syn

    return records, syn_out


def load_jjwxc() -> tuple[list[dict], dict[str, str]]:
    manifest = json.loads((JJ_DIR / "manifest.json").read_text(encoding="utf-8"))
    authors = json.loads((JJ_DIR / "authors.json").read_text(encoding="utf-8"))
    tags_list = json.loads((JJ_DIR / "tags.json").read_text(encoding="utf-8"))
    shelves = manifest.get("shelves", [])

    # Load all detail shards
    det_map: dict[str, dict] = {}
    for p in sorted(glob.glob(str(JJ_DIR / "detail" / "*.json"))):
        det_map.update(json.loads(Path(p).read_text(encoding="utf-8")))

    records = []
    syn_out: dict[str, str] = {}

    for chunk_rel in manifest.get("chunks", []):
        chunk_path = JJ_DIR.parent / chunk_rel
        for b in json.loads(chunk_path.read_text(encoding="utf-8")):
            raw_id = str(b[0])
            uid = f"jj:{raw_id}"
            zh_title = clean_whitespace(b[1] or "")
            id_title = clean_whitespace(b[2] or "")
            if not id_title or re.search(r"[\u3400-\u9fff]", id_title):
                id_title = zh_title or f"Novel JJWXC #{raw_id}"

            auth_idx = b[3]
            author = "Penulis tidak tercatat"
            if isinstance(auth_idx, int) and 0 <= auth_idx < len(authors):
                a_entry = authors[auth_idx]
                author = clean_whitespace(a_entry[1] if len(a_entry) > 1 and a_entry[1] else a_entry[0])

            pages = int(b[22]) if len(b) > 22 and b[22] is not None else (max(1, round((b[4] or 0) / 3000)) if b[4] else 0)
            status = clean_whitespace(b[6] or "Tamat")

            # Primary genre: use era + genre or first shelf name
            era = clean_whitespace(b[15] or "")
            subg = clean_whitespace(b[16] or "")
            genre = ""
            if era and subg and era.lower() != subg.lower():
                genre = f"{era} · {subg}"
            elif era or subg:
                genre = era or subg
            elif b[10]:
                s0 = b[10][0]
                if isinstance(s0, int) and 0 <= s0 < len(shelves):
                    genre = clean_whitespace(shelves[s0].get("name", ""))
            genre = genre or "Lainnya"

            # Tags from b[7]
            tags = []
            seen_t = set()
            for ti in (b[7] or []):
                if isinstance(ti, int) and 0 <= ti < len(tags_list):
                    t_label = clean_whitespace(tags_list[ti][1] or tags_list[ti][0])
                    if t_label and t_label.lower() not in seen_t:
                        seen_t.add(t_label.lower())
                        tags.append(t_label)
            # Also add up to 2 shelf names if tags are sparse
            if len(tags) < 3:
                for si in (b[10] or [])[:2]:
                    if isinstance(si, int) and 0 <= si < len(shelves):
                        sn = clean_whitespace(shelves[si].get("name", ""))
                        if sn and sn.lower() not in seen_t:
                            seen_t.add(sn.lower())
                            tags.append(sn)

            cover = (b[21] or "").strip() if len(b) > 21 else ""
            if not re.match(r"^https?://", cover, re.I):
                cover = ""

            det = det_map.get(raw_id, {})
            syn = clean_synopsis(det.get("i", "") or "")
            one_line = clean_whitespace(det.get("o", "") or "")
            if one_line and one_line not in syn:
                full_syn = f"{one_line}\n\n{syn}" if syn else one_line
            else:
                full_syn = syn
            pinyin = clean_whitespace(det.get("p", "") or "")
            title_orig = f"{zh_title} · {pinyin}" if (zh_title and pinyin) else zh_title

            records.append({
                "id": uid,
                "src": 1,  # JJWXC
                "t": id_title,
                "o": title_orig,
                "a": author,
                "p": pages,
                "s": status,
                "g": genre,
                "tg": tags,
                "u": f"https://m.jjwxc.net/book2/{raw_id}/1",
                "c": cover,
                "ts": make_teaser(syn or one_line),
            })
            syn_out[uid] = full_syn

    return records, syn_out


def build_data() -> dict:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    # Clean old shards
    for old in DATA_DIR.glob("*.json"):
        old.unlink()

    recs_52, syn_52 = load_52shuku()
    recs_jj, syn_jj = load_jjwxc()
    all_recs = recs_52 + recs_jj
    all_syn = {**syn_52, **syn_jj}

    # Build genre & tag vocabularies sorted by frequency descending
    genre_counts = Counter(r["g"] for r in all_recs)
    tag_counts = Counter(t for r in all_recs for t in r["tg"])

    genres = [g for g, _ in genre_counts.most_common()]
    genre_to_idx = {g: i for i, g in enumerate(genres)}

    tags = [t for t, _ in tag_counts.most_common()]
    tag_to_idx = {t: i for i, t in enumerate(tags)}

    status_map = {"Tamat": 0, "Berlanjut": 1, "Ditunda": 2}

    # Pack into compact catalog shards & synopsis shards
    cat_buckets: list[list] = [[] for _ in range(CAT_SHARDS)]
    syn_buckets: list[dict[str, str]] = [{} for _ in range(SYN_SHARDS)]

    # Interleave deterministically by stable hash so shards are balanced
    for idx, r in enumerate(all_recs):
        syn_sh = stable_shard(r["id"], SYN_SHARDS)
        syn_buckets[syn_sh][r["id"]] = all_syn.get(r["id"], "")

        row = [
            r["id"],
            r["src"],
            r["t"],
            r["o"],
            r["a"],
            r["p"],
            status_map.get(r["s"], 0),
            genre_to_idx[r["g"]],
            [tag_to_idx[t] for t in r["tg"]],
            r["u"],
            r["c"],
            r["ts"],
            syn_sh,
        ]
        cat_buckets[idx % CAT_SHARDS].append(row)

    cat_files = []
    total_cat_bytes = 0
    for i, bucket in enumerate(cat_buckets):
        fname = f"data/cat-{i:02d}.json"
        payload = json.dumps(bucket, ensure_ascii=False, separators=(",", ":"))
        (ROOT / fname).write_text(payload, encoding="utf-8")
        cat_files.append(fname)
        total_cat_bytes += len(payload.encode("utf-8"))

    total_syn_bytes = 0
    for i, bucket in enumerate(syn_buckets):
        fname = f"data/syn-{i:02d}.json"
        payload = json.dumps(bucket, ensure_ascii=False, separators=(",", ":"))
        (ROOT / fname).write_text(payload, encoding="utf-8")
        total_syn_bytes += len(payload.encode("utf-8"))


    # Build unified cross-site authors index (data/authors.json)
    author_groups: dict[str, dict] = {}
    for r in all_recs:
        key, zh = normalize_author(r["a"])
        if not key:
            continue
        g = author_groups.get(key)
        if g is None:
            g = {
                "zh": zh,
                "names52": Counter(),
                "namesjj": Counter(),
                "n52": 0,
                "njj": 0,
                "pages": [],
                "tags": Counter(),
                "genres": Counter(),
                "ids": [],
            }
            author_groups[key] = g
        if zh and not g["zh"]:
            g["zh"] = zh
        if r["src"] == 0:
            g["n52"] += 1
            g["names52"][r["a"]] += 1
        else:
            g["njj"] += 1
            g["namesjj"][r["a"]] += 1
        if r["p"] and r["p"] > 0:
            g["pages"].append(r["p"])
        for t in r["tg"]:
            g["tags"][tag_to_idx[t]] += 1
        g["genres"][genre_to_idx[r["g"]]] += 1
        g["ids"].append(r["id"])

    authors_rows = []
    authors_both = 0
    for key, g in author_groups.items():
        if g["names52"]:
            display = g["names52"].most_common(1)[0][0]
        else:
            display = g["namesjj"].most_common(1)[0][0]
        total = g["n52"] + g["njj"]
        if g["n52"] > 0 and g["njj"] > 0:
            authors_both += 1
        min_p = min(g["pages"]) if g["pages"] else 0
        max_p = max(g["pages"]) if g["pages"] else 0
        top_tags = [ti for ti, _ in g["tags"].most_common(4)]
        top_genre = g["genres"].most_common(1)[0][0] if g["genres"] else 0
        authors_rows.append([
            display,
            g["zh"],
            g["n52"],
            g["njj"],
            min_p,
            max_p,
            top_tags,
            top_genre,
            g["ids"],
        ])

    authors_rows.sort(key=lambda row: (-(row[2] + row[3]), -(1 if row[2] and row[3] else 0), row[0].lower()))
    authors_payload = json.dumps(authors_rows, ensure_ascii=False, separators=(",", ":"))
    (DATA_DIR / "authors.json").write_text(authors_payload, encoding="utf-8")
    authors_bytes = len(authors_payload.encode("utf-8"))

    now = datetime.now(WIB)
    updated_str = f"{now.day} {MONTHS_ID[now.month]} {now.year}, {now.strftime('%H:%M')} WIB"


    # Build precomputed statistics (data/stats.json) for all / 52shuku / JJWXC
    def compute_stats_bucket(recs: list[dict], bucket_key: str) -> dict:
        total = len(recs)
        pages_list = sorted(r["p"] for r in recs if r["p"] and r["p"] > 0)
        avg_p = round(sum(pages_list) / len(pages_list)) if pages_list else 0
        med_p = pages_list[len(pages_list) // 2] if pages_list else 0
        longest_r = max(recs, key=lambda r: r["p"] or 0) if recs else None
        longest = (
            [longest_r["id"], longest_r["t"], longest_r["a"], longest_r["p"], longest_r["src"], longest_r["u"]]
            if longest_r else None
        )

        st_counts = Counter(r["s"] for r in recs)
        statuses_out = [[s, st_counts.get(s, 0)] for s in ("Tamat", "Berlanjut", "Ditunda") if st_counts.get(s, 0) > 0]

        b_lt100 = b_100 = b_200 = b_300 = b_500 = 0
        for p in pages_list:
            if p < 100:
                b_lt100 += 1
            elif p < 200:
                b_100 += 1
            elif p < 300:
                b_200 += 1
            elif p < 500:
                b_300 += 1
            else:
                b_500 += 1
        page_buckets = [
            ["< 100 hal", b_lt100],
            ["100–199 hal", b_100],
            ["200–299 hal", b_200],
            ["300–499 hal", b_300],
            ["≥ 500 hal", b_500],
        ]

        g_counts = Counter(r["g"] for r in recs)
        t_counts = Counter(t for r in recs for t in r["tg"])

        if bucket_key == "all":
            u_authors = len(authors_rows)
            top_auth = [[row[0], row[2] + row[3], row[2], row[3]] for row in authors_rows[:10]]
        elif bucket_key == "52":
            a52 = [row for row in authors_rows if row[2] > 0]
            a52.sort(key=lambda row: (-row[2], row[0].lower()))
            u_authors = len(a52)
            top_auth = [[row[0], row[2], row[2], row[3]] for row in a52[:10]]
        else:
            ajj = [row for row in authors_rows if row[3] > 0]
            ajj.sort(key=lambda row: (-row[3], row[0].lower()))
            u_authors = len(ajj)
            top_auth = [[row[0], row[3], row[2], row[3]] for row in ajj[:10]]

        return {
            "total": total,
            "n52": sum(1 for r in recs if r["src"] == 0),
            "njj": sum(1 for r in recs if r["src"] == 1),
            "authors": u_authors,
            "authorsBoth": authors_both if bucket_key == "all" else 0,
            "avgPages": avg_p,
            "medianPages": med_p,
            "maxPages": longest_r["p"] if longest_r else 0,
            "longest": longest,
            "statuses": statuses_out,
            "pageBuckets": page_buckets,
            "topGenres": [[g, c] for g, c in g_counts.most_common(15)],
            "topTags": [[t, c] for t, c in t_counts.most_common(25)],
            "topAuthors": top_auth,
        }

    stats_obj = {
        "updated": updated_str,
        "all": compute_stats_bucket(all_recs, "all"),
        "52": compute_stats_bucket(recs_52, "52"),
        "jj": compute_stats_bucket(recs_jj, "jj"),
    }
    stats_payload = json.dumps(stats_obj, ensure_ascii=False, separators=(",", ":"))
    (DATA_DIR / "stats.json").write_text(stats_payload, encoding="utf-8")

    version_hash = hashlib.sha256(
        f"{len(recs_52)}:{len(recs_jj)}:{total_cat_bytes}:{total_syn_bytes}".encode()
    ).hexdigest()[:10]

    meta = {
        "n": len(all_recs),
        "n52": len(recs_52),
        "njj": len(recs_jj),
        "authors": len(authors_rows),
        "authorsBoth": authors_both,
        "genres": [[g, genre_counts[g]] for g in genres],
        "tags": [[t, tag_counts[t]] for t in tags],
        "statuses": ["Tamat", "Berlanjut", "Ditunda"],
        "chunks": cat_files,
        "synShards": SYN_SHARDS,
        "updated": updated_str,
        "v": version_hash,
    }
    meta_payload = json.dumps(meta, ensure_ascii=False, separators=(",", ":"))
    (DATA_DIR / "meta.json").write_text(meta_payload, encoding="utf-8")

    return {
        "n": len(all_recs),
        "n52": len(recs_52),
        "njj": len(recs_jj),
        "genres": len(genres),
        "tags": len(tags),
        "cat_bytes": total_cat_bytes,
        "syn_bytes": total_syn_bytes,
        "meta_bytes": len(meta_payload.encode("utf-8")),
        "authors": len(authors_rows),
        "authors_both": authors_both,
        "authors_bytes": authors_bytes,
        "updated": updated_str,
        "v": version_hash,
    }


def main() -> None:
    generate_favicons()
    write_robots()
    stats = build_data()
    print(
        f"Built baihe-gacha: {stats['n']:,} novels "
        f"(52shuku={stats['n52']:,}, JJWXC={stats['njj']:,}) | "
        f"genres={stats['genres']}, tags={stats['tags']} | "
        f"cat={stats['cat_bytes']/1e6:.2f} MB ({CAT_SHARDS} shards), "
        f"syn={stats['syn_bytes']/1e6:.2f} MB ({SYN_SHARDS} shards), "
        f"meta={stats['meta_bytes']/1e3:.1f} KB, authors={stats['authors']:,} (both={stats['authors_both']:,}, {stats['authors_bytes']/1e3:.0f} KB) | v={stats['v']}"
    )


if __name__ == "__main__":
    main()
