(() => {
  "use strict";
  const BG = window.BG;
  const $ = BG.$;

  const PER_PAGE = 30;
  let META = null;
  let AUTHORS = []; // [display, zh, n52, njj, minP, maxP, topTagIdxs, topGenreIdx, bookIds]
  let FILTERED = [];
  let page = 1;
  let filterMode = "all"; // "all" | "both" | "52" | "jj"
  let sortMode = "total"; // "total" | "both" | "az"
  let queryText = "";
  let expandedIdx = -1; // index in AUTHORS
  let expandedSrc = "all";
  let exactMode = false;

  function exactNorm(s) {
    return BG.norm(s).replace(/\s+/g, " ").trim();
  }
  function exactAuthorKey(raw) {
    const s = String(raw || "").replace(/\s+/g, " ").trim();
    const m = s.match(/[（(]([^()（）]*[\u3400-\u9fff][^()（）]*)[)）]/);
    if (m) return "zh:" + exactNorm(m[1].replace(/\s+/g, ""));
    if (/[\u3400-\u9fff]/.test(s)) return "zh:" + exactNorm(s.replace(/\s+/g, ""));
    const dup = s.match(/^(.*?)\s*[（(]([^()（）]+)[)）]\s*$/);
    if (dup && exactNorm(dup[1]) === exactNorm(dup[2])) return "lat:" + exactNorm(dup[1]);
    return "lat:" + exactNorm(s);
  }

  function applyFilterAndSort() {
    const q = BG.norm(queryText.trim());
    let matchedAuthorByBook = null;

    if (queryText.trim() && BG.getAll().length) {
      const bookHit = BG.parseUrlOrIdToBook(queryText.trim());
      if (bookHit) {
        matchedAuthorByBook = bookHit[0];
      }
    }

    let exactSet = null;
    if (exactMode && queryText.trim()) {
      const exactQuery = exactNorm(queryText.trim());
      const exactKey = exactAuthorKey(queryText.trim());
      exactSet = new Set();
      AUTHORS.forEach((a, i) => {
        if (exactNorm(a[0]) === exactQuery || (a[1] && exactNorm(a[1]) === exactQuery) ||
            exactAuthorKey(a[0]) === exactKey || (a[1] && exactAuthorKey(a[1]) === exactKey)) {
          exactSet.add(i);
        }
      });
    }

    FILTERED = [];
    for (let i = 0; i < AUTHORS.length; i++) {
      const a = AUTHORS[i];
      const n52 = a[2], njj = a[3];
      if (filterMode === "both" && !(n52 > 0 && njj > 0)) continue;
      if (filterMode === "52" && n52 === 0) continue;
      if (filterMode === "jj" && njj === 0) continue;

      if (exactSet) {
        if (!exactSet.has(i)) continue;
      } else if (matchedAuthorByBook) {
        if (!a[8].includes(matchedAuthorByBook)) continue;
      } else if (q) {
        const hay = BG.norm(a[0] + " " + a[1]);
        if (!hay.includes(q)) continue;
      }
      FILTERED.push(i);
    }

    FILTERED.sort((ia, ib) => {
      const a = AUTHORS[ia], b = AUTHORS[ib];
      const ta = a[2] + a[3], tb = b[2] + b[3];
      if (sortMode === "both") {
        const ba = (a[2] > 0 && a[3] > 0) ? 1 : 0;
        const bb = (b[2] > 0 && b[3] > 0) ? 1 : 0;
        if (bb !== ba) return bb - ba;
        if (tb !== ta) return tb - ta;
      } else if (sortMode === "az") {
        return a[0].localeCompare(b[0], "id");
      } else {
        if (tb !== ta) return tb - ta;
      }
      return a[0].localeCompare(b[0], "id");
    });

    page = 1;
    if (matchedAuthorByBook && FILTERED.length === 1) {
      expandedIdx = FILTERED[0];
      expandedSrc = "all";
    }
    renderList();
  }

  function renderAuthorWorks(authorIdx) {
    const a = AUTHORS[authorIdx];
    const BY_ID = BG.getById();
    if (!BY_ID.size) {
      if (authorCatalogFailed) return '<div class="author-works-loading" role="alert">Gagal memuat. Periksa koneksi. <button type="button" class="data-load-retry" data-author-load-retry>Coba lagi</button></div>';
      return '<div class="author-works-loading">Memuat daftar karya…</div>';
    }
    const books = a[8].map((id) => BY_ID.get(id)).filter(Boolean);
    const hasBoth = a[2] > 0 && a[3] > 0;
    const shown = expandedSrc === "52" ? books.filter((b) => b[1] === 0)
      : expandedSrc === "jj" ? books.filter((b) => b[1] === 1)
      : books;

    const subBar = hasBoth
      ? '<div class="author-works-bar">' +
        '<span class="small muted">Filter karya penulis ini:</span>' +
        '<div class="mode-mini" data-awsrc-group="' + authorIdx + '">' +
        '<button type="button" class="mini-pill' + (expandedSrc === "all" ? " is-active" : "") + '" data-awsrc="all">Semua (' + books.length + ")</button>" +
        '<button type="button" class="mini-pill' + (expandedSrc === "52" ? " is-active" : "") + '" data-awsrc="52">52shuku (' + a[2] + ")</button>" +
        '<button type="button" class="mini-pill' + (expandedSrc === "jj" ? " is-active" : "") + '" data-awsrc="jj">JJWXC (' + a[3] + ")</button>" +
        "</div></div>"
      : "";

    return (
      '<div class="author-works-panel">' +
      subBar +
      '<div class="author-works-list">' +
      shown.map((b) => BG.renderBookCard(b, { compact: true, maxTags: 4 })).join("") +
      "</div></div>"
    );
  }

  function renderList() {
    const total = FILTERED.length;
    const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
    if (page > totalPages) page = totalPages;
    const start = (page - 1) * PER_PAGE;
    const slice = FILTERED.slice(start, start + PER_PAGE);

    const status = $("penulis-status");
    if (status) {
      status.innerHTML = "Menampilkan <strong>" + BG.fmt(total) + "</strong> penulis" +
        (totalPages > 1 ? " · Halaman " + page + " / " + totalPages : "");
    }

    const listEl = $("penulis-list");
    if (!slice.length) {
      listEl.innerHTML = '<div class="empty-box">Tidak ada penulis yang cocok dengan pencarian ini.</div>';
      $("penulis-pager").hidden = true;
      return;
    }

    listEl.innerHTML = slice.map((aIdx, pos) => {
      const a = AUTHORS[aIdx];
      const rank = start + pos + 1;
      const tot = a[2] + a[3];
      const isOpen = expandedIdx === aIdx;
      const pageRange = a[4] && a[5]
        ? (a[4] === a[5] ? BG.fmt(a[4]) + " hal." : BG.fmt(a[4]) + "–" + BG.fmt(a[5]) + " hal.")
        : "";
      const tags = (a[6] || []).map((ti) => (META && META.tags[ti] ? META.tags[ti][0] : "")).filter(Boolean);
      const showZh = a[1] && !a[0].includes(a[1]);

      return (
        '<div class="author-row' + (isOpen ? " is-open" : "") + '">' +
        '<button type="button" class="author-row-btn" data-aidx="' + aIdx + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' +
        '<span class="author-rank">' + rank + "</span>" +
        '<div class="author-main">' +
        '<div class="author-head-line">' +
        '<strong class="author-name">' + BG.esc(a[0]) + (showZh ? ' <span class="author-zh">(' + BG.esc(a[1]) + ")</span>" : "") + "</strong>" +
        '<span class="author-total-chip">' + BG.fmt(tot) + " karya</span>" +
        "</div>" +
        '<div class="author-meta-line">' +
        (a[2] > 0 ? '<span class="src-badge src-52">52shuku: ' + a[2] + "</span>" : "") +
        (a[3] > 0 ? '<span class="src-badge src-jj">JJWXC: ' + a[3] + "</span>" : "") +
        (pageRange ? '<span class="meta-pill">' + pageRange + "</span>" : "") +
        "</div>" +
        (tags.length ? '<div class="author-tags">' + tags.map((t) => '<span class="tag-chip">' + BG.esc(t) + "</span>").join("") + "</div>" : "") +
        "</div>" +
        '<span class="author-chev" aria-hidden="true">' + (isOpen ? "−" : "+") + "</span>" +
        "</button>" +
        (isOpen ? renderAuthorWorks(aIdx) : "") +
        "</div>"
      );
    }).join("");

    const pager = $("penulis-pager");
    pager.hidden = totalPages <= 1;
    $("pager-info").textContent = "Halaman " + page + " dari " + totalPages;
    $("btn-prev-page").disabled = page <= 1;
    $("btn-next-page").disabled = page >= totalPages;
  }

  function bindEvents() {
    let t = null;
    $("penulis-search").addEventListener("input", (e) => {
      clearTimeout(t);
      t = setTimeout(() => {
        queryText = e.target.value;
        if (exactMode) {
          exactMode = false;
          const url = new URL(window.location.href);
          url.searchParams.delete("exact");
          if (queryText) url.searchParams.set("q", queryText);
          else url.searchParams.delete("q");
          history.replaceState(history.state, "", url);
        }
        expandedIdx = -1;
        applyFilterAndSort();
      }, 120);
    });

    const fPills = $("penulis-filter-pills");
    fPills.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-afilt]");
      if (!btn) return;
      filterMode = btn.getAttribute("data-afilt");
      fPills.querySelectorAll("[data-afilt]").forEach((x) => x.classList.toggle("is-active", x === btn));
      expandedIdx = -1;
      applyFilterAndSort();
    });

    $("penulis-sort").addEventListener("change", (e) => {
      sortMode = e.target.value;
      expandedIdx = -1;
      applyFilterAndSort();
    });

    $("penulis-list").addEventListener("click", async (e) => {
      const subBtn = e.target.closest("[data-awsrc]");
      if (subBtn) {
        expandedSrc = subBtn.getAttribute("data-awsrc");
        renderList();
        return;
      }
      const rowBtn = e.target.closest("[data-aidx]");
      if (rowBtn) {
        const idx = Number(rowBtn.getAttribute("data-aidx"));
        if (expandedIdx === idx) {
          expandedIdx = -1;
          renderList();
        } else {
          expandedIdx = idx;
          expandedSrc = "all";
          renderList();
          if (!BG.getAll().length) {
            try {
              await BG.loadCatalog();
              authorCatalogFailed = false;
            } catch {
              authorCatalogFailed = true;
            }
            if (expandedIdx === idx) renderList();
          }
        }
      }
    });

    $("btn-prev-page").addEventListener("click", () => {
      if (page > 1) { page--; expandedIdx = -1; renderList(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    });
    $("btn-next-page").addEventListener("click", () => {
      page++; expandedIdx = -1; renderList(); window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  let penulisShellReady = false;
  let authorCatalogFailed = false;
  function loadAuthorCatalog() {
    authorCatalogFailed = false;
    BG.loadCatalog().then(() => {
      if (expandedIdx !== -1) renderList();
    }).catch(() => {
      authorCatalogFailed = true;
      if (expandedIdx !== -1) renderList();
    });
  }
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest("[data-author-load-retry]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    loadAuthorCatalog();
    renderList();
  }, true);
  async function init() {
    if (!penulisShellReady) { BG.initShell(); penulisShellReady = true; }
    try {
      META = await BG.loadMeta();
      const ver = META.v ? "?v=" + encodeURIComponent(META.v) : "";
      AUTHORS = await BG.fetchJSONRetry("data/authors.json" + ver);
    } catch (err) {
      BG.showLoadError($("penulis-status"), init);
      return;
    }

    if ($("stat-authors-total")) $("stat-authors-total").textContent = BG.fmt(AUTHORS.length);
    if ($("stat-authors-both")) $("stat-authors-both").textContent = BG.fmt(META.authorsBoth || AUTHORS.filter((a) => a[2] > 0 && a[3] > 0).length);
    if ($("stat-novels-total")) $("stat-novels-total").textContent = BG.fmt(META.n);

    bindEvents();

    const params = new URLSearchParams(window.location.search);
    const qParam = params.get("q");
    exactMode = params.get("exact") === "1";
    if (qParam) {
      queryText = qParam;
      $("penulis-search").value = qParam;
    }
    applyFilterAndSort();

    // Auto-expand if exact single match from ?q=
    if (qParam && FILTERED.length === 1) {
      expandedIdx = FILTERED[0];
      renderList();
    }

    // Load catalog in background so expanding any author or pasting a URL is instant
    loadAuthorCatalog();
  }

  init();
})();
