(() => {
  "use strict";
  const BG = window.BG;
  const { $, esc, fmt, norm } = BG;
  const PER = 20;
  const MODES = ["cari", "cuplikan", "kurasi", "racik", "bandingkan", "antitag", "sinopsis", "permata", "genre"];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function sourceOK(b, src) { return src === "all" || (src === "52" ? b[1] === 0 : b[1] === 1); }
  function setPressed(root, attr, value) {
    root.querySelectorAll("[" + attr + "]").forEach(el => {
      const on = el.getAttribute(attr) === value;
      el.classList.toggle("is-active", on);
      el.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  function thickOK(b, key) {
    const p = b[5] || 0;
    if (!key) return true;
    if (key === "lt100") return p > 0 && p < 100;
    if (key === "100") return p >= 100 && p < 200;
    if (key === "200") return p >= 200 && p < 300;
    if (key === "300") return p >= 300;
    return true;
  }

  function findBooks(raw) {
    const q = String(raw || "").trim();
    if (!q) return [];
    if (window.JX && JX.findLinkedBooks) {
      const linked = JX.findLinkedBooks(q);
      if (linked.length) return linked;
    }
    const direct = BG.parseUrlOrIdToBook(q);
    if (direct) return [direct];
    const nq = norm(q);
    if (nq.length < 2) return [];
    const hits = [];
    const ALL = BG.getAll();
    for (let i = 0; i < ALL.length && hits.length < 8; i++) {
      const b = ALL[i];
      if (norm(b[2]).includes(nq) || norm(b[3]).includes(nq) || norm(b[4]).includes(nq)) hits.push(b);
    }
    return hits;
  }
  function suggestHTML(books) {
    if (!books.length) return '<div class="suggest-empty">Tidak ditemukan novel yang cocok.</div>';
    return books.map(b =>
      '<button type="button" class="suggest-item" data-pick="' + esc(b[0]) + '">' +
      '<span class="src-badge ' + BG.srcClass(b) + '">' + esc(BG.srcName(b)) + "</span>" +
      '<span class="suggest-main"><strong>' + esc(b[2]) + "</strong><small>" + esc(b[4]) + (b[5] ? " · " + fmt(b[5]) + " hal." : "") + "</small></span>" +
      "</button>"
    ).join("");
  }
  function bindSuggest(inputId, sugId, onPick) {
    const inp = $(inputId), sug = $(sugId);
    let timer = null;
    inp.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const raw = inp.value.trim();
        if (raw.length < 2) { sug.hidden = true; sug.innerHTML = ""; return; }
        sug.hidden = false;
        sug.innerHTML = suggestHTML(findBooks(raw));
      }, 120);
    });
    sug.addEventListener("click", e => {
      const btn = e.target.closest("[data-pick]");
      if (!btn) return;
      const b = BG.getById().get(btn.getAttribute("data-pick"));
      if (!b) return;
      sug.hidden = true;
      onPick(b);
    });
  }

  const lists = {
    racik: { list: [], page: 1, view: "daftar", shown: 0, src: "all", tags: [] },
    anti: { list: [], page: 1, view: "daftar", shown: 0, src: "all", genre: "", thick: "", tags: new Set(), genres: new Set() },
    syn: { list: [], page: 1, src: "all", q: "" },
    permata: { list: [], page: 1, view: "daftar", shown: 0, src: "all", genre: "", done: false },
    genre: { list: [], page: 1, view: "daftar", shown: 0, src: "all", sort: "random", idx: -1 }
  };

  function paintResults(prefix, state) {
    const isFeed = state.view === "feed";
    $(prefix + "-list").hidden = isFeed;
    $(prefix + "-pager").hidden = isFeed;
    $(prefix + "-feed-wrap").hidden = !isFeed;
    if (isFeed) {
      state.shown = 0;
      JX.clearFeed(prefix + "-feed");
      JX.appendFeed(state, prefix + "-feed", prefix + "-more", prefix + "-feed-status");
    } else {
      paintList(prefix, state);
    }
  }
  function paintList(prefix, state, cardFn) {
    const pages = Math.max(1, Math.ceil(state.list.length / PER));
    if (state.page > pages) state.page = pages;
    const part = state.list.slice((state.page - 1) * PER, state.page * PER);
    const render = cardFn || JX.listCard;
    $(prefix + "-list").innerHTML = part.length ? part.map(render).join("") : '<div class="empty-box">Tidak ada novel yang cocok.</div>';
    const pager = $(prefix + "-pager");
    pager.hidden = pages <= 1 || state.view === "feed";
    pager.querySelector(".pager-info").textContent = "Halaman " + fmt(state.page) + " dari " + fmt(pages);
    pager.querySelector('[data-page="-1"]').disabled = state.page <= 1;
    pager.querySelector('[data-page="1"]').disabled = state.page >= pages;
  }
  function bindPager(id, state, redraw) {
    $(id).addEventListener("click", e => {
      const b = e.target.closest("[data-page]");
      if (!b) return;
      const next = state.page + Number(b.getAttribute("data-page"));
      const pages = Math.max(1, Math.ceil(state.list.length / PER));
      if (next < 1 || next > pages) return;
      state.page = next;
      redraw();
    });
  }

  function racikPool() { return BG.getAll().filter(b => sourceOK(b, lists.racik.src)); }
  function racikMatches() {
    const tags = lists.racik.tags;
    if (!tags.length) return [];
    return racikPool().filter(b => tags.every(t => (b[8] || []).includes(t)));
  }
  function renderRacikTags() {
    const selected = lists.racik.tags;
    $("racik-selected").innerHTML = selected.length
      ? selected.map(i => '<button type="button" class="pill is-active j-pill" data-racik-tag="' + i + '">' + esc(BG.getMeta().tags[i][0]) + " ×</button>").join("")
      : '<span class="small muted">Belum ada tag dipilih.</span>';
    const q = norm($("racik-q").value.trim());
    const pool = racikPool();
    const base = selected.length ? pool.filter(b => selected.every(t => (b[8] || []).includes(t))) : pool;
    const counts = new Map();
    base.forEach(b => (b[8] || []).forEach(t => {
      if (selected.includes(t)) return;
      counts.set(t, (counts.get(t) || 0) + 1);
    }));
    const meta = BG.getMeta();
    const rows = [];
    counts.forEach((n, i) => {
      if (!n) return;
      const name = meta.tags[i] ? meta.tags[i][0] : "";
      if (!name) return;
      if (q && !norm(name).includes(q)) return;
      rows.push([i, name, n]);
    });
    rows.sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1], "id"));
    $("racik-tags").innerHTML = rows.slice(0, 36).map(([i, name, n]) =>
      '<button type="button" class="pill j-pill" data-racik-tag="' + i + '">' + esc(name) + ' <span class="j-tag-count">' + fmt(n) + "</span></button>"
    ).join("") || '<span class="small muted">Tidak ada tag yang cocok.</span>';
  }
  function renderRacik() {
    lists.racik.list = shuffle(racikMatches());
    lists.racik.page = 1;
    $("racik-status").textContent = lists.racik.tags.length
      ? fmt(lists.racik.list.length) + " novel cocok dengan semua tag yang dipilih"
      : "Pilih minimal satu tag, atau tekan Acak Racikan.";
    paintResults("racik", lists.racik);
    renderRacikTags();
  }
  function randomRacikan() {
    const pool = racikPool();
    const meta = BG.getMeta();
    for (let tries = 0; tries < 120; tries++) {
      const b = pool[Math.floor(Math.random() * pool.length)];
      const tags = (b[8] || []).filter(t => meta.tags[t]);
      if (tags.length < 2) continue;
      lists.racik.tags = shuffle(tags).slice(0, 2);
      if (racikMatches().length) { renderRacik(); return; }
    }
  }

  const cmp = { a: null, b: null, src: "all" };
  function tagSet(b) { return new Set(b[8] || []); }
  async function fillSyn(el, b) {
    try {
      const full = await BG.loadSynopsis(b);
      if (el.isConnected) el.textContent = full || b[11] || "Sinopsis tidak tersedia.";
    } catch {
      if (el.isConnected) el.textContent = b[11] || "Sinopsis gagal dimuat.";
    }
  }
  function cmpCard(b, other, slot) {
    if (!b) return '<div class="cmp-card empty-box">Novel ' + slot + " belum dipilih.</div>";
    const theirs = other ? tagSet(other) : new Set();
    const chips = (b[8] || []).map(ti => {
      const name = BG.getMeta().tags[ti] ? BG.getMeta().tags[ti][0] : "";
      const shared = theirs.has(ti);
      return '<span class="tag-chip ' + (other ? (shared ? "is-shared" : "is-unique") : "") + '">' + esc(name) + "</span>";
    }).join("");
    const saved = BG.isSaved(b[0]);
    return '<article class="cmp-card" data-book="' + esc(b[0]) + '">' +
      '<p class="kicker">Novel ' + slot + "</p>" +
      '<div class="cmp-head">' + BG.coverHTML(b) +
      '<div><div class="result-badges"><span class="src-badge ' + BG.srcClass(b) + '">' + esc(BG.srcName(b)) + "</span>" +
      (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + " hal.</span>" : "") +
      '<span class="meta-pill">' + esc(BG.statusName(b)) + "</span></div>" +
      '<h3 class="result-title"><button type="button" class="j-title" data-detail="' + esc(b[0]) + '">' + esc(b[2]) + "</button></h3>" +
      '<p class="j-author"><a class="author-inline-link" href="penulis.html?q=' + encodeURIComponent(b[4]) + '">' + esc(b[4]) + "</a></p>" +
      '<p class="j-genre">' + esc(BG.genreName(b)) + "</p></div></div>" +
      '<div class="tag-row">' + chips + "</div>" +
      '<div class="cmp-syn" data-cmp-syn="' + esc(b[0]) + '">Memuat sinopsis…</div>' +
      '<div class="result-actions">' +
      '<button type="button" class="btn-outline' + (saved ? " is-saved" : "") + '" data-jsave="' + esc(b[0]) + '">' + (saved ? "✓ Tersimpan" : "♥ Simpan") + "</button>" +
      '<a class="btn-primary" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">Baca ↗</a>' +
      "</div></article>";
  }
  function renderCompare() {
    let summary = "";
    if (cmp.a && cmp.b) {
      const A = tagSet(cmp.a), B = tagSet(cmp.b);
      const shared = [...A].filter(t => B.has(t)).map(t => BG.getMeta().tags[t][0]);
      summary = '<p class="cmp-summary">' + (shared.length ? "Tag bersama: " + shared.map(esc).join(", ") : "Tidak ada tag yang sama.") +
        " · Selisih halaman: " + fmt(Math.abs((cmp.a[5] || 0) - (cmp.b[5] || 0))) + "</p>";
    }
    $("cmp-grid").innerHTML = summary + cmpCard(cmp.a, cmp.b, "A") + cmpCard(cmp.b, cmp.a, "B");
    $("cmp-grid").querySelectorAll("[data-cmp-syn]").forEach(el => {
      const b = BG.getById().get(el.getAttribute("data-cmp-syn"));
      if (b) fillSyn(el, b);
    });
  }
  function randomCompare() {
    const pool = BG.getAll().filter(b => sourceOK(b, cmp.src));
    if (pool.length < 2) return;
    const picks = shuffle(pool).slice(0, 2);
    cmp.a = picks[0]; cmp.b = picks[1];
    $("cmp-a").value = cmp.a[2];
    $("cmp-b").value = cmp.b[2];
    renderCompare();
  }

  function renderAntiSelected() {
    const meta = BG.getMeta();
    const chips = [];
    lists.anti.tags.forEach(i => chips.push('<button type="button" class="pill avoid-chip" data-anti-tag="' + i + '">Hindari: ' + esc(meta.tags[i][0]) + " ×</button>"));
    lists.anti.genres.forEach(i => chips.push('<button type="button" class="pill avoid-chip" data-anti-genre="' + i + '">Hindari genre: ' + esc(meta.genres[i][0]) + " ×</button>"));
    $("anti-selected").innerHTML = chips.join("") || '<span class="small muted">Belum ada yang dihindari.</span>';
  }
  function renderAntiOptions() {
    const meta = BG.getMeta();
    const q = norm($("anti-q").value.trim());
    const bits = [];
    meta.tags.forEach((t, i) => {
      if (lists.anti.tags.has(i)) return;
      if (q && !norm(t[0]).includes(q)) return;
      bits.push({ kind: "tag", i, name: t[0], n: t[1] });
    });
    meta.genres.forEach((g, i) => {
      if (lists.anti.genres.has(i)) return;
      if (q && !norm(g[0]).includes(q)) return;
      bits.push({ kind: "genre", i, name: g[0], n: g[1] });
    });
    bits.sort((a, b) => b.n - a.n);
    $("anti-options").innerHTML = bits.slice(0, 32).map(x =>
      '<button type="button" class="pill avoid-chip" data-anti-' + x.kind + '="' + x.i + '">' +
      (x.kind === "genre" ? "Genre: " : "") + esc(x.name) + ' <span class="j-tag-count">' + fmt(x.n) + "</span></button>"
    ).join("") || '<span class="small muted">Tidak ditemukan.</span>';
  }
  function applyAnti(reshuffle) {
    const st = lists.anti;
    st.list = BG.getAll().filter(b => {
      if (!sourceOK(b, st.src)) return false;
      if (st.genre !== "" && String(b[7]) !== st.genre) return false;
      if (!thickOK(b, st.thick)) return false;
      if (st.genres.has(b[7])) return false;
      const bt = b[8] || [];
      for (const t of st.tags) if (bt.includes(t)) return false;
      return true;
    });
    if (reshuffle || !st.ordered) st.list = shuffle(st.list);
    st.ordered = true;
    st.page = 1;
    $("anti-status").textContent = fmt(st.list.length) + " novel tanpa tag atau genre yang dihindari";
    paintResults("anti", st);
    renderAntiSelected();
    renderAntiOptions();
  }

  const SYN = {};
  let synPromise = null;
  let synReady = false;
  const SYN_STOP = new Set("yang dan di ke dari untuk dengan pada adalah itu ini atau juga tidak akan sudah karena dalam sebagai oleh ada saya kamu dia mereka kita kami aku para saat setelah sebelum lebih sangat bisa dapat hanya masih telah belum seperti agar supaya kalau jika maka tetapi tapi namun bahwa tentang antara sampai hingga ketika waktu hari orang seorang sebuah jadi lagi pun lah kah si sang serta maupun ataupun bagi terhadap mengenai secara cerita novel sinopsis bab tamat penulis judul kemudian lalu akhirnya bahkan meskipun walaupun sehingga apakah mengapa kenapa bagaimana siapa malam satu dua tiga semua setiap banyak paling bukan dirinya sendiri bersama lain lainnya".split(" "));
  const NAME_STOP = new Set("Setelah Sebelum Ketika Karena Namun Tetapi Tapi Dan Yang Dia Aku Saya Mereka Kita Ini Itu Jika Kalau Untuk Dengan Dari Pada Dalam Sebagai Modern Sinopsis Cerita Novel Bab Tamat Penulis Judul Kemudian Lalu Akhirnya Bahkan Meskipun Walaupun Sehingga Agar Supaya Apakah Mengapa Kenapa Bagaimana Siapa Saat Hari Malam Satu Dua Tiga Semua Setiap Banyak Sangat Lebih Paling Tidak Bukan Belum Sudah Akan Bisa Dapat Harus Masih Juga Hanya Orang Wanita Pria Gadis Anak Keluarga Rumah Dunia Hidup Cinta Pertama Kedua Ketiga Lain Lainnya Sendiri Bersama Antara".split(" "));

  function hanOnly(s) { return (String(s || "").match(/[\u3400-\u9fff]/g) || []).join(""); }
  function cjkRatio(text) {
    const c = (String(text).match(/[\u3400-\u9fff]/g) || []).length;
    const l = (String(text).match(/[A-Za-z]/g) || []).length;
    return c > 8 && c >= l;
  }
  function idTokens(text) {
    return (norm(text).match(/[a-z]+/g) || []).filter(w => w.length > 3 && !SYN_STOP.has(w));
  }
  function extractNames(text) {
    const out = [], seen = new Set();
    const re = /\b[A-Z][A-Za-z'\u2019-]{1,20}(?:\s+[A-Z][A-Za-z'\u2019-]{1,20}){0,2}\b/g;
    let m;
    while ((m = re.exec(String(text || "")))) {
      let parts = m[0].split(/\s+/);
      while (parts.length && NAME_STOP.has(parts[0])) parts.shift();
      while (parts.length && NAME_STOP.has(parts[parts.length - 1])) parts.pop();
      if (!parts.length || parts.some(p => NAME_STOP.has(p))) continue;
      const name = parts.join(" ");
      if (name.length < 3) continue;
      const key = norm(name);
      if (!seen.has(key)) { seen.add(key); out.push(name); }
    }
    return out.slice(0, 12);
  }
  function bigrams(s) {
    const out = [];
    for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  }
  function authorLoose(a, b) {
    if (!a || !b) return false;
    const ha = hanOnly(a), hb = hanOnly(b);
    if (ha && hb && (ha === hb || hb.includes(ha) || ha.includes(hb))) return true;
    const la = norm(a).replace(/\([^)]*\)/g, " ").replace(/[^a-z]+/g, "");
    const lb = norm(b).replace(/\([^)]*\)/g, " ").replace(/[^a-z]+/g, "");
    return !!(la && lb && la.length >= 3 && (la === lb || lb.includes(la) || la.includes(lb)));
  }
  function tagText(b) {
    const meta = BG.getMeta();
    return (b[8] || []).map(i => meta.tags[i] ? meta.tags[i][0] : "").join(" ") + " " + (BG.genreName ? BG.genreName(b) : "");
  }
  function progressLabel(loaded, n, scanning) {
    const total = fmt(BG.getAll().length || 21514);
    if (scanning) return "Memindai " + total + " sinopsis… " + loaded + "/" + n;
    return "Sinopsis siap dicari (" + loaded + "/" + n + ").";
  }
  function loadAllSynopses() {
    if (synPromise) return synPromise;
    const meta = BG.getMeta();
    const n = meta.synShards || 64;
    const ver = meta.v ? "?v=" + encodeURIComponent(meta.v) : "";
    synPromise = (async () => {
      for (let i = 0; i < n; i += 8) {
        const batch = [];
        for (let j = i; j < Math.min(n, i + 8); j++) batch.push(j);
        const parts = await Promise.all(batch.map(j =>
          fetch("data/syn-" + String(j).padStart(2, "0") + ".json" + ver).then(r => {
            if (!r.ok) throw new Error("Gagal memuat sinopsis");
            return r.json();
          })
        ));
        parts.forEach(obj => Object.assign(SYN, obj));
        const loaded = Math.min(n, i + batch.length);
        $("syn-progress").textContent = progressLabel(loaded, n, loaded < n);
      }
      synReady = true;
      $("syn-progress").textContent = progressLabel(n, n, false);
    })().catch(err => {
      synPromise = null;
      synReady = false;
      $("syn-progress").textContent = "Sinopsis gagal dimuat. Coba lagi.";
      throw err;
    });
    return synPromise;
  }
  function markTerms(slice, terms) {
    const raw = String(slice || "");
    const needles = [...new Set((terms || []).filter(t => t && String(t).length >= 2))].sort((a, b) => b.length - a.length).slice(0, 16);
    if (!needles.length) return esc(raw);
    const lower = raw.toLowerCase();
    const hits = [];
    needles.forEach(term => {
      const needle = String(term).toLowerCase();
      let from = 0;
      while (from < lower.length) {
        const at = lower.indexOf(needle, from);
        if (at < 0) break;
        hits.push([at, at + needle.length]);
        from = at + needle.length;
      }
    });
    hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let out = "", cursor = 0;
    hits.forEach(([a, b]) => {
      if (a < cursor) return;
      out += esc(raw.slice(cursor, a)) + "<mark>" + esc(raw.slice(a, b)) + "</mark>";
      cursor = b;
    });
    out += esc(raw.slice(cursor));
    return out;
  }
  function excerptAround(text, terms) {
    const raw = String(text || "").replace(/\s+/g, " ").trim();
    if (!raw) return "";
    const lower = raw.toLowerCase();
    let idx = -1, len = 0;
    (terms || []).forEach(term => {
      if (!term || idx >= 0) return;
      const at = lower.indexOf(String(term).toLowerCase());
      if (at >= 0) { idx = at; len = String(term).length; }
    });
    let start = 0, end = Math.min(raw.length, 240);
    if (idx >= 0) {
      start = Math.max(0, idx - 70);
      end = Math.min(raw.length, idx + len + 130);
    }
    let slice = raw.slice(start, end);
    if (start > 0) slice = "…" + slice;
    if (end < raw.length) slice += "…";
    return markTerms(slice, terms);
  }
  function synCard(item) {
    const terms = item.terms || (lists.syn.q ? [lists.syn.q] : []);
    let meta = "";
    if (item.pct != null) {
      meta = '<div class="syn-meta"><span class="syn-score">' + item.pct + '% cocok</span></div>' +
        '<p class="syn-clues">Kata/petunjuk yang cocok: ' + (item.clues && item.clues.length ? esc(item.clues.join(", ")) : "—") + "</p>";
    }
    return '<div class="syn-hit">' + JX.listCard(item.b) + meta +
      '<p class="syn-excerpt">' + excerptAround(item.text, terms) + "</p></div>";
  }
  function isShortQuery(q) {
    const t = String(q || "").trim();
    if (!t || t.includes("\n")) return false;
    const words = t.split(/\s+/).filter(Boolean);
    const han = hanOnly(t).length;
    if (han >= 2 && t.length <= 24 && words.length <= 3) return true;
    return words.length <= 3 && t.length <= 48 && !/[.!?]/.test(t);
  }
  function looksLikeLink(text) {
    const t = String(text || "").trim();
    if (/^\d{4,}$/.test(t)) return true;
    return /(jjwxc\.net|52shuku\.(net|com))/i.test(t) && t.length < 400;
  }
  async function resolveQueryText(raw) {
    if (!looksLikeLink(raw)) return { text: raw, note: "" };
    let book = null;
    if (window.JX && JX.findLinkedBooks) {
      const linked = JX.findLinkedBooks(raw);
      if (linked && linked.length) book = linked[0];
    }
    if (!book && BG.parseUrlOrIdToBook) book = BG.parseUrlOrIdToBook(raw);
    if (!book) return { text: raw, note: "" };
    let syn = "";
    try { syn = await BG.loadSynopsis(book); } catch (e) { syn = book[11] || ""; }
    return { text: [book[2], book[3], book[4], syn || book[11] || ""].filter(Boolean).join("\n"), note: book[2] };
  }

  function shortSearch(q, authorOpt) {
    const nq = norm(q);
    const hq = hanOnly(q);
    const hits = [];
    BG.getAll().forEach(b => {
      if (!sourceOK(b, lists.syn.src)) return;
      const text = SYN[b[0]] || b[11] || "";
      const synN = norm(text);
      const metaN = norm([b[2], b[3], b[4], tagText(b)].join(" "));
      let ok = false;
      if (hq.length >= 2 && nq.replace(/[^a-z0-9]+/g, "").length < 2) {
        const hay = hanOnly(b[2]) + hanOnly(b[3]) + hanOnly(b[4]) + hanOnly(text);
        ok = hay.includes(hq);
      } else {
        ok = synN.includes(nq);
      }
      if (!ok) return;
      if (authorOpt) {
        const clueHay = synN + " " + metaN;
        if (!authorLoose(authorOpt, b[4]) && !clueHay.includes(norm(authorOpt))) return;
      }
      hits.push({ b, text, terms: [q].concat(authorOpt ? [authorOpt] : []) });
    });
    return hits;
  }

  function longSearch(query, authorOpt) {
    const books = BG.getAll().filter(b => sourceOK(b, lists.syn.src));
    const tokens = [...new Set(idTokens(query))].slice(0, 40);
    const names = extractNames(query);
    const qh = hanOnly(query);
    const qb = [...new Set(bigrams(qh))].slice(0, 80);
    const tris = [];
    for (let i = 0; i < qh.length - 2 && tris.length < 60; i++) tris.push(qh.slice(i, i + 3));
    const latinWords = norm(query).match(/[a-z]{3,}/g) || [];
    const phraseBigrams = [];
    for (let i = 0; i < latinWords.length - 1; i++) {
      if (SYN_STOP.has(latinWords[i]) || SYN_STOP.has(latinWords[i + 1])) continue;
      phraseBigrams.push(latinWords[i] + " " + latinWords[i + 1]);
    }
    const uniqBigrams = [...new Set(phraseBigrams)].slice(0, 30);
    const df = new Map();
    const prepared = books.map(b => {
      const text = SYN[b[0]] || b[11] || "";
      const hay = norm([text, b[2], b[3], b[4], tagText(b)].join(" "));
      const hanHay = hanOnly(b[2]) + hanOnly(b[3]) + hanOnly(b[4]);
      tokens.forEach(tok => { if (hay.includes(tok)) df.set(tok, (df.get(tok) || 0) + 1); });
      return { b, text, hay, hanHay };
    });
    const n = Math.max(1, prepared.length);
    const scored = [];
    prepared.forEach(row => {
      let score = 0, weight = 0;
      const clues = [];
      tokens.forEach(tok => {
        const freq = df.get(tok) || 0;
        const idf = Math.log((n + 1) / (freq + 1)) + 1;
        const w = freq > 900 ? idf * 0.25 : idf;
        weight += w;
        if (row.hay.includes(tok)) {
          score += w;
          if (clues.length < 10) clues.push(tok);
        }
      });
      names.forEach(name => {
        weight += 6;
        if (row.hay.includes(norm(name))) {
          score += 8;
          if (!clues.includes(name)) clues.push(name);
        }
      });
      uniqBigrams.forEach(bg => {
        weight += 1.4;
        if (row.hay.includes(bg)) {
          score += 2.2;
          if (clues.length < 12 && !clues.includes(bg)) clues.push(bg);
        }
      });
      if (qb.length) {
        let hit = 0, tri = 0;
        qb.forEach(bg => { if (row.hanHay.includes(bg)) hit++; });
        tris.forEach(tg => { if (row.hanHay.includes(tg)) tri++; });
        weight += Math.min(qb.length, 40) * 0.28 + Math.min(tris.length, 30) * 0.5;
        if (hit || tri) {
          score += Math.min(hit, 40) * 0.35 + Math.min(tri, 30) * 0.8;
          const shown = qb.filter(bg => row.hanHay.includes(bg)).slice(0, 4);
          shown.forEach(bg => { if (!clues.includes(bg)) clues.push(bg); });
        }
        const title = hanOnly(row.b[3]) || hanOnly(row.b[2]);
        if (title.length >= 2 && qh.includes(title)) {
          score += 12;
          weight += 12;
          if (!clues.includes(title)) clues.push(title);
        }
      }
      if (authorOpt) {
        weight += 7;
        if (authorLoose(authorOpt, row.b[4])) {
          score += 7;
          clues.unshift("penulis " + row.b[4]);
        } else if (row.hay.includes(norm(authorOpt)) || (hanOnly(authorOpt) && row.hanHay.includes(hanOnly(authorOpt)))) {
          score += 5;
          clues.unshift("tokoh " + authorOpt);
        }
      }
      if (score <= 0) return;
      const pct = Math.max(1, Math.min(99, Math.round(100 * score / Math.max(weight, score, 1))));
      scored.push({ b: row.b, text: row.text, score, pct, clues: clues.slice(0, 8), terms: clues.concat(tokens.slice(0, 6), names) });
    });
    scored.sort((a, b) => b.score - a.score || b.pct - a.pct);
    const best = scored.length ? scored[0].score : 0;
    return scored.filter(x => x.score >= Math.max(0.8, best * 0.12)).slice(0, 40);
  }

  async function runSynSearch() {
    const raw = $("syn-q").value.trim();
    const authorOpt = ($("syn-author") && $("syn-author").value.trim()) || "";
    lists.syn.q = raw;
    lists.syn.author = authorOpt;
    if (raw.length < 2 && authorOpt.length < 2) {
      lists.syn.list = [];
      $("syn-status").textContent = "Tempel sinopsis, atau ketik minimal 2 huruf.";
      paintList("syn", lists.syn, synCard);
      return;
    }
    $("syn-status").textContent = synReady ? "Mencari…" : "Memindai sinopsis…";
    try { await loadAllSynopses(); } catch { return; }
    const resolved = await resolveQueryText(raw || authorOpt);
    const query = resolved.text || raw;
    const short = isShortQuery(raw) && !resolved.note && !cjkRatio(raw);
    let hits;
    if (short && raw.length >= 2) {
      hits = shortSearch(raw, authorOpt);
      lists.syn.mode = "short";
      $("syn-status").textContent = fmt(hits.length) + " sinopsis memuat “" + raw + "”";
    } else {
      hits = longSearch(query, authorOpt);
      lists.syn.mode = "long";
      const label = resolved.note ? " dari “" + resolved.note + "”" : "";
      $("syn-status").textContent = fmt(hits.length) + " kecocokan teratas" + label + " · diurutkan menurut skor";
    }
    lists.syn.list = hits;
    lists.syn.page = 1;
    paintList("syn", lists.syn, synCard);
  }

  let authorWorks = new Map();
  let rareTags = new Set();
  async function loadPermataIndex() {
    if (authorWorks.size) return;
    const meta = BG.getMeta();
    const ver = meta.v ? "?v=" + encodeURIComponent(meta.v) : "";
    const authors = await fetch("data/authors.json" + ver).then(r => r.json());
    authors.forEach(row => {
      const total = (row[2] || 0) + (row[3] || 0);
      (row[8] || []).forEach(id => authorWorks.set(id, total));
    });
    meta.tags.forEach((t, i) => { if (t[1] > 0 && t[1] <= 18) rareTags.add(i); });
  }
  function isGem(b) {
    const n = authorWorks.get(b[0]);
    if (n >= 1 && n <= 3) return true;
    return (b[8] || []).some(t => rareTags.has(t));
  }
  function applyPermata(reshuffle) {
    const st = lists.permata;
    st.list = BG.getAll().filter(b => {
      if (!isGem(b)) return false;
      if (!sourceOK(b, st.src)) return false;
      if (st.genre !== "" && String(b[7]) !== st.genre) return false;
      if (st.done && b[6] !== 0) return false;
      return true;
    });
    if (reshuffle || !st.seeded) st.list = shuffle(st.list);
    st.seeded = true;
    st.page = 1;
    $("permata-status").textContent = fmt(st.list.length) + " permata tersembunyi";
    paintResults("permata", st);
  }

  function genreStats() {
    const meta = BG.getMeta();
    const stats = meta.genres.map((g, i) => ({ i, name: g[0], n: 0, n52: 0, njj: 0, samples: [] }));
    BG.getAll().forEach(b => {
      const s = stats[b[7]];
      if (!s) return;
      s.n++;
      if (b[1] === 0) s.n52++; else s.njj++;
      if (s.samples.length < 3) s.samples.push(b[2]);
    });
    return stats.filter(s => s.n > 0).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "id"));
  }
  function renderGenreGrid() {
    $("genre-grid").hidden = false;
    $("genre-detail").hidden = true;
    $("genre-grid").innerHTML = genreStats().map(s =>
      '<button type="button" class="genre-tile" data-genre="' + s.i + '">' +
      "<strong>" + esc(s.name) + "</strong>" +
      '<span class="genre-count">' + fmt(s.n) + " novel</span>" +
      '<span class="genre-split">52shuku: ' + fmt(s.n52) + " · JJWXC: " + fmt(s.njj) + "</span>" +
      '<span class="genre-samples">' + s.samples.map(t => "<span>" + esc(t) + "</span>").join("") + "</span>" +
      "</button>"
    ).join("");
  }
  function sortGenreList(list) {
    const sort = lists.genre.sort;
    const out = list.slice();
    if (sort === "thick") out.sort((a, b) => (b[5] || 0) - (a[5] || 0));
    else if (sort === "thin") out.sort((a, b) => (a[5] || Infinity) - (b[5] || Infinity));
    else if (sort === "title") out.sort((a, b) => a[2].localeCompare(b[2], "id"));
    else return shuffle(out);
    return out;
  }
  function openGenre(idx) {
    lists.genre.idx = idx;
    lists.genre.src = "all";
    lists.genre.sort = "random";
    lists.genre.view = "daftar";
    lists.genre.page = 1;
    $("genre-grid").hidden = true;
    $("genre-detail").hidden = false;
    $("genre-title").textContent = BG.getMeta().genres[idx][0];
    $("genre-sort").value = "random";
    setPressed($("genre-src"), "data-genre-src", "all");
    setPressed($("genre-view"), "data-xview", "daftar");
    refreshGenre();
  }
  function refreshGenre() {
    const st = lists.genre;
    const base = BG.getAll().filter(b => b[7] === st.idx && sourceOK(b, st.src));
    st.list = sortGenreList(base);
    st.page = 1;
    $("genre-status").textContent = fmt(st.list.length) + " novel dalam genre ini";
    paintResults("genre", st);
  }

  function genreOptions() {
    const meta = BG.getMeta();
    return '<option value="">Semua Genre</option>' + meta.genres.map((g, i) => ({ g, i }))
      .sort((a, b) => a.g[0].localeCompare(b.g[0], "id"))
      .map(({ g, i }) => '<option value="' + i + '">' + esc(g[0]) + "</option>").join("");
  }

  async function onMode(mode) {
    if (mode === "racik") renderRacik();
    if (mode === "bandingkan" && !cmp.a && !cmp.b) renderCompare();
    if (mode === "antitag") applyAnti(false);
    if (mode === "sinopsis") {
      loadAllSynopses().catch(() => {});
      if (!lists.syn.q) $("syn-status").textContent = "Tempel sinopsis lengkap, atau ketik kata kunci.";
    }
    if (mode === "permata") {
      await loadPermataIndex();
      applyPermata(false);
    }
    if (mode === "genre" && lists.genre.idx < 0) renderGenreGrid();
  }

  function bind() {
    $("racik-tags").addEventListener("click", e => {
      const btn = e.target.closest("[data-racik-tag]");
      if (!btn) return;
      const i = Number(btn.getAttribute("data-racik-tag"));
      if (!lists.racik.tags.includes(i)) lists.racik.tags.push(i);
      renderRacik();
    });
    $("racik-selected").addEventListener("click", e => {
      const btn = e.target.closest("[data-racik-tag]");
      if (!btn) return;
      lists.racik.tags = lists.racik.tags.filter(i => i !== Number(btn.getAttribute("data-racik-tag")));
      renderRacik();
    });
    $("racik-q").addEventListener("input", renderRacikTags);
    $("racik-random").addEventListener("click", randomRacikan);
    $("racik-reset").addEventListener("click", () => { lists.racik.tags = []; $("racik-q").value = ""; renderRacik(); });
    $("racik-src").addEventListener("click", e => {
      const b = e.target.closest("[data-racik-src]");
      if (!b) return;
      lists.racik.src = b.getAttribute("data-racik-src");
      setPressed($("racik-src"), "data-racik-src", lists.racik.src);
      renderRacik();
    });
    $("racik-view").addEventListener("click", e => {
      const b = e.target.closest("[data-xview]");
      if (!b) return;
      lists.racik.view = b.getAttribute("data-xview");
      setPressed($("racik-view"), "data-xview", lists.racik.view);
      paintResults("racik", lists.racik);
    });
    $("racik-more").addEventListener("click", () => JX.appendFeed(lists.racik, "racik-feed", "racik-more", "racik-feed-status"));
    bindPager("racik-pager", lists.racik, () => paintResults("racik", lists.racik));

    $("cmp-src").addEventListener("click", e => {
      const b = e.target.closest("[data-cmp-src]");
      if (!b) return;
      cmp.src = b.getAttribute("data-cmp-src");
      setPressed($("cmp-src"), "data-cmp-src", cmp.src);
    });
    $("cmp-random").addEventListener("click", randomCompare);
    bindSuggest("cmp-a", "cmp-a-sug", b => { cmp.a = b; $("cmp-a").value = b[2]; renderCompare(); });
    bindSuggest("cmp-b", "cmp-b-sug", b => { cmp.b = b; $("cmp-b").value = b[2]; renderCompare(); });

    $("anti-options").addEventListener("click", e => {
      const tag = e.target.closest("[data-anti-tag]");
      const genre = e.target.closest("[data-anti-genre]");
      if (tag) lists.anti.tags.add(Number(tag.getAttribute("data-anti-tag")));
      if (genre) lists.anti.genres.add(Number(genre.getAttribute("data-anti-genre")));
      if (tag || genre) applyAnti(false);
    });
    $("anti-selected").addEventListener("click", e => {
      const tag = e.target.closest("[data-anti-tag]");
      const genre = e.target.closest("[data-anti-genre]");
      if (tag) lists.anti.tags.delete(Number(tag.getAttribute("data-anti-tag")));
      if (genre) lists.anti.genres.delete(Number(genre.getAttribute("data-anti-genre")));
      if (tag || genre) applyAnti(false);
    });
    $("anti-q").addEventListener("input", renderAntiOptions);
    $("anti-reset").addEventListener("click", () => {
      lists.anti.tags.clear(); lists.anti.genres.clear();
      lists.anti.src = "all"; lists.anti.genre = ""; lists.anti.thick = "";
      $("anti-genre").value = ""; $("anti-thick").value = ""; $("anti-q").value = "";
      setPressed($("anti-src"), "data-anti-src", "all");
      applyAnti(false);
    });
    $("anti-src").addEventListener("click", e => {
      const b = e.target.closest("[data-anti-src]");
      if (!b) return;
      lists.anti.src = b.getAttribute("data-anti-src");
      setPressed($("anti-src"), "data-anti-src", lists.anti.src);
      applyAnti(false);
    });
    $("anti-genre").addEventListener("change", e => { lists.anti.genre = e.target.value; applyAnti(false); });
    $("anti-thick").addEventListener("change", e => { lists.anti.thick = e.target.value; applyAnti(false); });
    $("anti-shuffle").addEventListener("click", () => applyAnti(true));
    $("anti-view").addEventListener("click", e => {
      const b = e.target.closest("[data-xview]");
      if (!b) return;
      lists.anti.view = b.getAttribute("data-xview");
      setPressed($("anti-view"), "data-xview", lists.anti.view);
      paintResults("anti", lists.anti);
    });
    $("anti-more").addEventListener("click", () => JX.appendFeed(lists.anti, "anti-feed", "anti-more", "anti-feed-status"));
    bindPager("anti-pager", lists.anti, () => paintResults("anti", lists.anti));

    $("syn-go").addEventListener("click", () => runSynSearch());
    $("syn-q").addEventListener("keydown", e => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runSynSearch(); }
    });
    $("syn-clear").addEventListener("click", () => {
      $("syn-q").value = "";
      $("syn-author").value = "";
      lists.syn.q = "";
      lists.syn.list = [];
      lists.syn.page = 1;
      $("syn-status").textContent = "Tempel sinopsis lengkap, atau ketik kata kunci.";
      paintList("syn", lists.syn, synCard);
      $("syn-q").focus();
    });
    $("syn-chips").addEventListener("click", e => {
      const b = e.target.closest("[data-synchip]");
      if (!b) return;
      $("syn-q").value = b.getAttribute("data-synchip");
      runSynSearch();
    });
    $("syn-src").addEventListener("click", e => {
      const b = e.target.closest("[data-syn-src]");
      if (!b) return;
      lists.syn.src = b.getAttribute("data-syn-src");
      setPressed($("syn-src"), "data-syn-src", lists.syn.src);
      if ($("syn-q").value.trim() || $("syn-author").value.trim()) runSynSearch();
    });
    bindPager("syn-pager", lists.syn, () => paintList("syn", lists.syn, synCard));

    $("permata-src").addEventListener("click", e => {
      const b = e.target.closest("[data-permata-src]");
      if (!b) return;
      lists.permata.src = b.getAttribute("data-permata-src");
      setPressed($("permata-src"), "data-permata-src", lists.permata.src);
      applyPermata(true);
    });
    $("permata-genre").addEventListener("change", e => { lists.permata.genre = e.target.value; applyPermata(true); });
    $("permata-done").addEventListener("change", e => { lists.permata.done = e.target.checked; applyPermata(true); });
    $("permata-shuffle").addEventListener("click", () => applyPermata(true));
    $("permata-view").addEventListener("click", e => {
      const b = e.target.closest("[data-xview]");
      if (!b) return;
      lists.permata.view = b.getAttribute("data-xview");
      setPressed($("permata-view"), "data-xview", lists.permata.view);
      paintResults("permata", lists.permata);
    });
    $("permata-more").addEventListener("click", () => JX.appendFeed(lists.permata, "permata-feed", "permata-more", "permata-feed-status"));
    bindPager("permata-pager", lists.permata, () => paintResults("permata", lists.permata));

    $("genre-grid").addEventListener("click", e => {
      const b = e.target.closest("[data-genre]");
      if (b) openGenre(Number(b.getAttribute("data-genre")));
    });
    $("genre-back").addEventListener("click", () => { lists.genre.idx = -1; renderGenreGrid(); });
    $("genre-src").addEventListener("click", e => {
      const b = e.target.closest("[data-genre-src]");
      if (!b) return;
      lists.genre.src = b.getAttribute("data-genre-src");
      setPressed($("genre-src"), "data-genre-src", lists.genre.src);
      refreshGenre();
    });
    $("genre-sort").addEventListener("change", e => { lists.genre.sort = e.target.value; refreshGenre(); });
    $("genre-view").addEventListener("click", e => {
      const b = e.target.closest("[data-xview]");
      if (!b) return;
      lists.genre.view = b.getAttribute("data-xview");
      setPressed($("genre-view"), "data-xview", lists.genre.view);
      paintResults("genre", lists.genre);
    });
    $("genre-more").addEventListener("click", () => JX.appendFeed(lists.genre, "genre-feed", "genre-more", "genre-feed-status"));
    bindPager("genre-pager", lists.genre, () => paintResults("genre", lists.genre));

    document.addEventListener("click", e => {
      if (!e.target.closest(".search-box-wrap")) {
        ["cmp-a-sug", "cmp-b-sug"].forEach(id => { if ($(id)) $(id).hidden = true; });
      }
    });
    document.addEventListener("jx-mode", e => onMode(e.detail));
  }

  function start() {
    if (!window.JX || !BG.getAll().length) { setTimeout(start, 40); return; }
    $("anti-genre").innerHTML = genreOptions();
    $("permata-genre").innerHTML = genreOptions();
    bind();
    const mode = new URLSearchParams(location.search).get("mode");
    if (MODES.includes(mode)) onMode(mode);
  }
  start();
})();
