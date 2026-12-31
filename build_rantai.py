#!/usr/bin/env python3
"""Buat data/rantai-penulis.json: transliterasi Latin nama penulis untuk halaman Rantai Novel."""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
sys.path.insert(0, "/workspace/baihe/pylib")
HAN = re.compile(r"[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]")


def build():
    meta = json.loads((DATA / "meta.json").read_text(encoding="utf-8"))
    known = {}
    for a in json.loads((DATA / "authors.json").read_text(encoding="utf-8")):
        if isinstance(a, list) and len(a) > 1:
            latin = re.sub(r"\s*[（(].*?[)）]", "", str(a[0])).strip()
            if latin and not HAN.search(latin):
                known[str(a[1])] = latin
    try:
        from pypinyin import lazy_pinyin, Style
    except ImportError:
        lazy_pinyin = None
    out = {}
    for c in meta["chunks"]:
        for b in json.loads((ROOT / c).read_text(encoding="utf-8")):
            for val in (b[2], b[4]):
                val = str(val or "")
                if not HAN.search(val) or val in out:
                    continue
                if val == b[4] and val in known:
                    out[val] = known[val]
                elif not re.search(r"[A-Za-z]", val) and lazy_pinyin:
                    parts = re.findall(r"[\u2e80-\u9fff\uf900-\ufaff]|[^\u2e80-\u9fff\uf900-\ufaff\s]+", val)
                    for i, ch in enumerate(parts):
                        if HAN.match(ch):
                            parts[i] = lazy_pinyin(ch, style=Style.TONE)[0].capitalize()
                    t = " ".join(parts)
                    out[val] = HAN.sub("", t).strip()
    target = DATA / "rantai-penulis.json"
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Rantai Novel:", len(out), "transliterasi,", target.stat().st_size, "bytes")


if __name__ == "__main__":
    build()
