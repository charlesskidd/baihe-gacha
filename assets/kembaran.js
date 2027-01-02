(() => {
  "use strict";
  const BG = window.BG;
  const $ = BG.$;

  const STOPWORDS = new Set([
    "yang","dan","di","ke","dari","untuk","dengan","ini","itu","adalah","tidak","dalam","pada",
    "akan","juga","mereka","dia","nya","oleh","sebagai","atau","bisa","harus","sudah","karena",
    "tetapi","namun","tetap","sangat","hanya","lebih","setelah","sebelum","ketika","saat","antara",
    "tentang","cerita","novel","protagonis","pemeran","utama","wanita","perempuan","seorang","satu",
    "dua","tiga","dapat","menjadi","membuat","telah","masih","ingin","selalu","semua","bahwa","jika",
    "kalau","bukan","ada","apa","siapa","bagaimana","kenapa","mengapa","kami","kita","aku","saya",
    "kamu","anda","pun","lah","kah","lalu","kemudian","hingga","sampai","tanpa","agar","supaya",
    "seperti","bagi","secara","serta","bahkan","meski","walaupun","sementara","sedang","pernah",
    "terus","kembali","mulai","akhirnya","hidup","kehidupan","dunia","orang","hati","cinta"
  ]);

  let META = null;
  let ALL = [];
  let BY_ID = new Map();
  let TAG_IDF = [];
  let WORD_IDF = new Map();
  let BOOK_TOKENS = []; // array of Set<string> parallel to ALL

  let inputMode = "catalog"; // "catalog" | "custom"
  let selectedBook = null;
  let customQuery = { text: "", tags: [] };
  let srcFilter = "all"; // "all" | "cross" | "52" | "jj"

  function tokenize(str) {
    const clean = BG.norm(str).replace(/[^a-z0-9]+/g, " ").trim();
    if (!clean) return [];
    const parts = clean.split(" ");
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const w = parts[i];
      if (w.length >= 4 && !STOPWORDS.has(w)) out.push(w);
    }
    return out;
  }

  function buildIndex() {
    const N = ALL.length || 1;
    // Tag IDF
    TAG_IDF = META.tags.map((t) => Math.log((N + 1) / ((t[1] || 1) + 1)) + 0.5);

    // Word DF across title + teaser
    const df = new Map();
    BOOK_TOKENS = new Array(ALL.length);
    for (let i = 0; i < ALL.length; i++) {
      const b = ALL[i];
      const toks = tokenize(b[2] + " " + b[11]);
      const set = new Set(toks);
      BOOK_TOKENS[i] = set;
      set.forEach((w) => df.set(w, (df.get(w) || 0) + 1));
    }
    WORD_IDF = new Map();
    df.forEach((c, w) => {
      if (c >= 2 && c < N * 0.35) {
        WORD_IDF.set(w, Math.log((N + 1) / (c + 1)));
      }
    });
  }

  function genreParts(gIdx) {
    const name = META.genres[gIdx] ? META.genres[gIdx][0] : "";
    return BG.norm(name).split(/[·/,&-]+/).map((s) => s.trim()).filter((s) => s.length >= 3);
  }

  function computeTwinsFromBook(srcBook) {
    const srcTags = new Set(srcBook[8] || []);
    const srcGenre = srcBook[7];
    const srcGParts = new Set(genreParts(srcGenre));
    const srcIdx = ALL.indexOf(srcBook);
    const srcWords = srcIdx >= 0 ? BOOK_TOKENS[srcIdx] : new Set(tokenize(srcBook[2] + " " + srcBook[11]));
    const srcPages = srcBook[5] || 0;

    let maxTagW = 0;
    srcTags.forEach((ti) => { maxTagW += TAG_IDF[ti] || 1; });
    if (maxTagW === 0) maxTagW = 1;

    let maxWordW = 0;
    srcWords.forEach((w) => { maxWordW += WORD_IDF.get(w) || 0; });
    if (maxWordW === 0) maxWordW = 1;

    const wantSrc = srcFilter === "52" ? 0 : srcFilter === "jj" ? 1 : srcFilter === "cross" ? (srcBook[1] === 0 ? 1 : 0) : -1;

    const scored = [];
    for (let i = 0; i < ALL.length; i++) {
      const b = ALL[i];
      if (b[0] === srcBook[0]) continue;
      if (wantSrc !== -1 && b[1] !== wantSrc) continue;

      // Tag overlap
      let tagW = 0;
      const sharedTags = [];
      const bt = b[8] || [];
      for (let j = 0; j < bt.length; j++) {
        const ti = bt[j];
        if (srcTags.has(ti)) {
          tagW += TAG_IDF[ti] || 1;
          sharedTags.push(ti);
        }
      }
      const tagScore = Math.min(1, tagW / Math.max(maxTagW * 0.72, 2.2));

      // Genre match
      let gScore = 0;
      if (b[7] === srcGenre) {
        gScore = 1;
      } else if (srcGParts.size) {
        const bp = genreParts(b[7]);
        for (let j = 0; j < bp.length; j++) {
          if (srcGParts.has(bp[j])) { gScore = 0.55; break; }
        }
      }

      // Word overlap
      let wordW = 0;
      const sharedWords = [];
      const bw = BOOK_TOKENS[i];
      if (srcWords.size && bw.size) {
        srcWords.forEach((w) => {
          if (bw.has(w)) {
            const idf = WORD_IDF.get(w) || 0;
            if (idf > 0) {
              wordW += idf;
              if (sharedWords.length < 4) sharedWords.push(w);
            }
          }
        });
      }
      const wordScore = Math.min(1, wordW / Math.max(maxWordW * 0.45, 6));

      if (tagScore === 0 && wordScore === 0 && gScore < 1) continue;

      // Page proximity bonus
      let pBonus = 0;
      if (srcPages > 0 && b[5] > 0) {
        const ratio = Math.min(srcPages, b[5]) / Math.max(srcPages, b[5]);
        pBonus = ratio;
      }

      const total = tagScore * 0.52 + wordScore * 0.28 + gScore * 0.15 + pBonus * 0.05;
      if (total > 0.08) {
        scored.push({ b, score: total, sharedTags, sharedWords, sameGenre: b[7] === srcGenre });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 12);
  }

  function computeTwinsFromCustom(text, tagIndices) {
    const qWords = new Set(tokenize(text));
    const qTags = new Set(tagIndices || []);
    // Also match any META tag names mentioned in text
    const nText = BG.norm(text);
    if (nText.length >= 3) {
      for (let ti = 0; ti < Math.min(META.tags.length, 250); ti++) {
        const tn = BG.norm(META.tags[ti][0]);
        if (tn.length >= 4 && nText.includes(tn)) qTags.add(ti);
      }
    }
    if (!qWords.size && !qTags.size) return [];

    let maxTagW = 0;
    qTags.forEach((ti) => { maxTagW += TAG_IDF[ti] || 1; });
    if (maxTagW === 0) maxTagW = 1;

    let maxWordW = 0;
    qWords.forEach((w) => { maxWordW += WORD_IDF.get(w) || 2.5; });
    if (maxWordW === 0) maxWordW = 1;

    const wantSrc = srcFilter === "52" ? 0 : srcFilter === "jj" ? 1 : -1;
    const scored = [];
    for (let i = 0; i < ALL.length; i++) {
      const b = ALL[i];
      if (wantSrc !== -1 && b[1] !== wantSrc) continue;

      let tagW = 0;
      const sharedTags = [];
      const bt = b[8] || [];
      for (let j = 0; j < bt.length; j++) {
        if (qTags.has(bt[j])) {
          tagW += TAG_IDF[bt[j]] || 1;
          sharedTags.push(bt[j]);
        }
      }
      const tagScore = qTags.size ? Math.min(1, tagW / Math.max(maxTagW * 0.7, 2)) : 0;

      let wordW = 0;
      const sharedWords = [];
      const bw = BOOK_TOKENS[i];
      qWords.forEach((w) => {
        if (bw.has(w)) {
          wordW += WORD_IDF.get(w) || 2.5;
          if (sharedWords.length < 4) sharedWords.push(w);
        }
      });
      const wordScore = qWords.size ? Math.min(1, wordW / Math.max(maxWordW * 0.45, 5)) : 0;

      const total = qTags.size && qWords.size
        ? tagScore * 0.55 + wordScore * 0.45
        : (tagScore + wordScore);
      if (total > 0.08) {
        scored.push({ b, score: total, sharedTags, sharedWords, sameGenre: false });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 12);
  }

  function renderSelectedSource() {
    const box = $("kembaran-source");
    if (!box) return;
    if (inputMode !== "catalog" || !selectedBook) {
      box.innerHTML = "";
      box.hidden = true;
      return;
    }
    const b = selectedBook;
    box.hidden = false;
    box.innerHTML =
      '<div class="selected-source-head">' +
      '<span class="kicker">NOVEL ACUAN</span>' +
      '<button type="button" class="btn-ghost btn-xs" id="btn-clear-source">Ganti Novel</button>' +
      "</div>" +
      BG.renderBookCard(b, { compact: true, maxTags: 5 });

    const clr = $("btn-clear-source");
    if (clr) {
      clr.addEventListener("click", () => {
        selectedBook = null;
        $("kembaran-search").value = "";
        $("kembaran-search").focus();
        renderSelectedSource();
        renderResults();
      });
    }
  }

  function renderResults() {
    const listEl = $("kembaran-results");
    const headEl = $("kembaran-results-head");
    const crossBtn = $("pill-src-cross");
    if (crossBtn) crossBtn.hidden = !(inputMode === "catalog" && selectedBook);

    let matches = [];
    if (inputMode === "catalog") {
      if (!selectedBook) {
        headEl.textContent = "Pilih 1 novel di atas (atau ketuk Pilih Acak) untuk melihat 12 kembarannya.";
        listEl.innerHTML = "";
        return;
      }
      matches = computeTwinsFromBook(selectedBook);
    } else {
      if (!customQuery.text.trim() && !customQuery.tags.length) {
        headEl.textContent = "Tempel potongan sinopsis atau pilih beberapa tag di atas, lalu tekan Cari Kembaran.";
        listEl.innerHTML = "";
        return;
      }
      matches = computeTwinsFromCustom(customQuery.text, customQuery.tags);
    }

    if (!matches.length) {
      headEl.textContent = "Belum ada novel yang cukup mirip dengan filter ini.";
      listEl.innerHTML = '<div class="empty-box">Coba ubah filter sumber ke "Semua" atau tambah kata kunci sinopsis.</div>';
      return;
    }

    const topScore = matches[0].score || 1;
    headEl.innerHTML =
      "Menampilkan <strong>" + matches.length + " novel paling mirip</strong>" +
      (inputMode === "catalog" && selectedBook
        ? " dari <em>" + BG.esc(selectedBook[2]) + "</em>"
        : "") +
      ".";

    listEl.innerHTML = matches.map((m) => {
      const pct = Math.max(42, Math.min(99, Math.round(55 + (m.score / Math.max(topScore, 0.7)) * 42)));
      const badge = '<span class="match-badge">' + pct + "% mirip</span>";
      const reasons = [];
      m.sharedTags.slice(0, 4).forEach((ti) => {
        if (META.tags[ti]) reasons.push(META.tags[ti][0]);
      });
      if (m.sameGenre && reasons.length < 4) reasons.push("Genre sama");
      m.sharedWords.slice(0, 2).forEach((w) => {
        if (reasons.length < 5) reasons.push("kata: " + w);
      });
      const reasonHTML = reasons.length
        ? '<p class="match-reason">Mirip karena: ' + reasons.map((r) => "<span>" + BG.esc(r) + "</span>").join(" ") + "</p>"
        : "";
      return BG.renderBookCard(m.b, { extraBadge: badge, reasonHTML, maxTags: 5 });
    }).join("");
  }

  function selectBook(b) {
    selectedBook = b;
    inputMode = "catalog";
    $("kembaran-suggest").innerHTML = "";
    $("kembaran-suggest").hidden = true;
    $("kembaran-search").value = b[2];
    renderSelectedSource();
    renderResults();
  }

  function bindSearch() {
    const inp = $("kembaran-search");
    const sug = $("kembaran-suggest");
    let timer = null;

    inp.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const raw = inp.value.trim();
        if (!raw) { sug.innerHTML = ""; sug.hidden = true; return; }

        // Direct URL / ID match first
        const direct = BG.parseUrlOrIdToBook(raw);
        if (direct) {
          sug.hidden = false;
          sug.innerHTML = renderSuggestItem(direct);
          return;
        }

        if (raw.length < 2) { sug.innerHTML = ""; sug.hidden = true; return; }
        const nq = BG.norm(raw);
        const hits = [];
        for (let i = 0; i < ALL.length && hits.length < 10; i++) {
          const b = ALL[i];
          if (
            BG.norm(b[2]).includes(nq) ||
            BG.norm(b[3]).includes(nq) ||
            BG.norm(b[4]).includes(nq)
          ) {
            hits.push(b);
          }
        }
        if (!hits.length) {
          sug.hidden = false;
          sug.innerHTML = '<div class="suggest-empty">Tidak ditemukan novel yang cocok.</div>';
          return;
        }
        sug.hidden = false;
        sug.innerHTML = hits.map(renderSuggestItem).join("");
      }, 110);
    });

    sug.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pick]");
      if (!btn) return;
      const b = BY_ID.get(btn.getAttribute("data-pick"));
      if (b) selectBook(b);
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-box-wrap")) {
        sug.hidden = true;
      }
    });

    const rndBtn = $("btn-kembaran-random");
    if (rndBtn) {
      rndBtn.addEventListener("click", () => {
        if (!ALL.length) return;
        const b = ALL[Math.floor(Math.random() * ALL.length)];
        selectBook(b);
      });
    }
  }

  function renderSuggestItem(b) {
    return (
      '<button type="button" class="suggest-item" data-pick="' + BG.esc(b[0]) + '">' +
      '<span class="src-badge ' + BG.srcClass(b) + '">' + BG.esc(BG.srcName(b)) + "</span>" +
      '<span class="suggest-main"><strong>' + BG.esc(b[2]) + "</strong><small>" + BG.esc(b[4]) + (b[5] ? " · " + BG.fmt(b[5]) + " hal." : "") + "</small></span>" +
      "</button>"
    );
  }

  function bindModeAndFilters() {
    const modePills = $("kembaran-mode-pills");
    modePills.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-kmode]");
      if (!btn) return;
      inputMode = btn.getAttribute("data-kmode");
      modePills.querySelectorAll("[data-kmode]").forEach((x) => x.classList.toggle("is-active", x === btn));
      $("kmode-catalog").hidden = inputMode !== "catalog";
      $("kmode-custom").hidden = inputMode !== "custom";
      if (inputMode === "custom" && srcFilter === "cross") {
        srcFilter = "all";
        syncSrcPills();
      }
      renderSelectedSource();
      renderResults();
    });

    const srcPills = $("kembaran-src-pills");
    function syncSrcPills() {
      srcPills.querySelectorAll("[data-ksrc]").forEach((x) => {
        x.classList.toggle("is-active", x.getAttribute("data-ksrc") === srcFilter);
      });
    }
    srcPills.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ksrc]");
      if (!btn) return;
      srcFilter = btn.getAttribute("data-ksrc");
      syncSrcPills();
      renderResults();
    });

    // Quick tags for custom mode
    const qTags = $("custom-quick-tags");
    qTags.innerHTML = META.tags.slice(0, 14).map((t, idx) =>
      '<button type="button" class="pill" data-ctag="' + idx + '">' + BG.esc(t[0]) + "</button>"
    ).join("");
    qTags.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ctag]");
      if (!btn) return;
      const ti = Number(btn.getAttribute("data-ctag"));
      const i = customQuery.tags.indexOf(ti);
      if (i === -1) customQuery.tags.push(ti);
      else customQuery.tags.splice(i, 1);
      btn.classList.toggle("is-active", i === -1);
    });

    $("btn-custom-find").addEventListener("click", () => {
      customQuery.text = $("custom-synopsis").value || "";
      renderResults();
    });
  }

  let kembaranShellReady = false;
  async function init() {
    if (!kembaranShellReady) { BG.initShell(); kembaranShellReady = true; }
    const status = $("kembaran-results-head");
    if (status) status.textContent = "Memuat katalog 21.500+ novel…";
    let data;
    try {
      data = await BG.loadCatalog();
    } catch (err) {
      BG.showLoadError(status, init);
      return;
    }
    META = data.META;
    ALL = data.ALL;
    BY_ID = data.BY_ID;

    const totalEl = $("hero-total");
    if (totalEl) totalEl.textContent = BG.fmt(META.n);

    buildIndex();
    bindSearch();
    bindModeAndFilters();

    $("kembaran-search").disabled = false;
    $("btn-kembaran-random").disabled = false;

    const params = new URLSearchParams(window.location.search);
    const idParam = params.get("id");
    const customParam = params.get("custom");
    if (idParam && BY_ID.has(idParam)) {
      selectBook(BY_ID.get(idParam));
    } else if (customParam && customParam.trim()) {
      inputMode = "custom";
      customQuery = { text: customParam.trim().slice(0, 2000), tags: [] };
      $("custom-synopsis").value = customQuery.text;
      document.querySelectorAll("#kembaran-mode-pills [data-kmode]").forEach((x) => {
        x.classList.toggle("is-active", x.getAttribute("data-kmode") === "custom");
      });
      $("kmode-catalog").hidden = true;
      $("kmode-custom").hidden = false;
      renderSelectedSource();
      renderResults();
    } else {
      renderResults();
    }
  }

  init();
})();
