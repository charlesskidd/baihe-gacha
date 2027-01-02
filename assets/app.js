(function () {
  "use strict";

async function fetchJSONRetry(url, options) {
  const delays = [1000, 3000];
  let status = 0;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    const controller = new AbortController();
    let timer;
    status = 0;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("timeout")); }, 20000);
      });
      const load = (async () => {
        const r = await fetch(url, Object.assign({}, options || {}, { signal: controller.signal }));
        status = r.status;
        if (!r.ok) throw new Error("HTTP " + r.status);
        return await r.json();
      })();
      return await Promise.race([load, timeout]);
    } catch (err) {
      if (status === 404 || attempt === delays.length) break;
    } finally {
      clearTimeout(timer);
    }
    await new Promise(resolve => setTimeout(resolve, delays[attempt]));
  }
  const error = new Error("Gagal memuat. Periksa koneksi.");
  error.status = status;
  throw error;
}
function showLoadError(el, retry) {
  if (!el) return;
  const wrap = document.createElement("span");
  wrap.className = "data-load-error";
  wrap.setAttribute("role", "alert");
  wrap.appendChild(document.createTextNode("Gagal memuat. Periksa koneksi. "));
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "data-load-retry";
  btn.textContent = "Coba lagi";
  btn.style.cssText = "display:inline-flex;align-items:center;justify-content:center;min-height:32px;padding:4px 10px;margin:2px 4px;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:600;line-height:1.4;cursor:pointer;vertical-align:middle;";
  btn.addEventListener("click", function (e) {
    e.preventDefault();
    e.stopPropagation();
    if (btn.disabled) return;
    btn.disabled = true;
    el.textContent = "Memuat…";
    retry();
  });
  btn.addEventListener("keydown", function (e) { e.stopPropagation(); });
  wrap.appendChild(btn);
  el.replaceChildren(wrap);
}


  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Number(n || 0).toLocaleString("id-ID");
  const norm = (s) => String(s == null ? "" : s).normalize("NFKC").toLowerCase().trim();
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));

  // Storage keys
  const LS_ANIM = "baihe_gacha_anim_v1";
  const LS_WISH = "baihe_gacha_wish_v1";
  const LS_HIST = "baihe_gacha_hist_v1";

  // State
  let META = null;
  let ALL = [];
  let BY_ID = new Map();
  let POOL = [];
  let READY = false;
  let animBusy = false;
  let lastPickedId = null;

  const synCache = new Map();

  const filterState = {
    src: "all",       // "all" | "52" | "jj"
    pages: "all",     // "all" | "lt100" | "ge50" | "ge100" | "ge200" | "ge300" | "ge500"
    genre: "",        // "" or genre index string
    tags: [],         // array of tag indices
    tagMode: "and",   // "and" | "or"
    exclude: "",      // comma-separated terms
  };

  let currentMode = "gacha";
  let currentAnim = loadLS(LS_ANIM, "classic");
  if (!["classic", "slot", "shelf", "gacha"].includes(currentAnim)) currentAnim = "classic";

  let wishlist = loadLSJson(LS_WISH, []);
  let historyList = loadLSJson(LS_HIST, []);
  let wishFilter = "all";
  let dailySrc = "all";

  // Tournament state

  // Mystery state
  let mysteryCards = [];

  // ---- LocalStorage helpers ----
  function loadLS(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
  }
  function saveLS(key, val) {
    try { localStorage.setItem(key, val); } catch {}
  }
  function loadLSJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch { return fallback; }
  }
  function saveLSJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  // ---- Helpers ----
  function hashStr(s) {
    let h = 2166136261;
    const str = String(s);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function seededRng(seedStr) {
    let s = hashStr(seedStr) || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function getJakartaDateKey() {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
    } catch {
      const d = new Date(Date.now() + 7 * 3600 * 1000);
      return d.toISOString().slice(0, 10);
    }
  }

  function formatJakartaDatePretty() {
    try {
      return new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date()) + " (WIB)";
    } catch {
      return getJakartaDateKey() + " (WIB)";
    }
  }

  function srcName(b) { return b[1] === 0 ? "52shuku" : "JJWXC"; }
  function srcClass(b) { return b[1] === 0 ? "src-52" : "src-jj"; }
  function genreName(b) { return META && META.genres[b[7]] ? META.genres[b[7]][0] : "Lainnya"; }
  function statusName(b) { return META && META.statuses[b[6]] ? META.statuses[b[6]] : "Tamat"; }
  function tagNames(b) {
    if (!META) return [];
    return (b[8] || []).map((i) => (META.tags[i] ? META.tags[i][0] : "")).filter(Boolean);
  }
  function isSaved(id) { return wishlist.includes(id); }

  function coverHTML(b, extraClass = "") {
    const pal = "pal-" + (hashStr(b[0]) % 8);
    const hasImg = !!b[10];
    const srcLbl = srcName(b);
    return (
      '<div class="book-cover ' + pal + (hasImg ? " has-img" : "") + (extraClass ? " " + extraClass : "") + '">' +
      (hasImg
        ? '<img class="cv-img" src="' + esc(b[10]) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
        : "") +
      '<div class="cv-fallback">' +
      '<span class="cv-top">' + esc(srcLbl) + "</span>" +
      '<span class="cv-title">' + esc(b[2]) + "</span>" +
      '<span class="cv-author">' + esc(b[4]) + "</span>" +
      "</div></div>"
    );
  }

  function redactTitle(teaser, title) {
    if (!teaser) return "Sinopsis misterius menantimu di balik kartu ini…";
    let out = teaser;
    const t = (title || "").trim();
    if (t.length >= 4) {
      const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(escaped, "gi"), "[Judul Dirahasiakan]");
    }
    return out;
  }

  function sampleUnique(pool, count, excludeId) {
    const arr = pool.slice();
    const out = [];
    let guard = 0;
    while (out.length < count && arr.length > 0 && guard < count * 5) {
      guard++;
      const idx = Math.floor(Math.random() * arr.length);
      const item = arr.splice(idx, 1)[0];
      if (excludeId && item[0] === excludeId && pool.length > count) continue;
      out.push(item);
    }
    return out;
  }

  // ---- Wishlist & History ----
  function toggleWishlist(id) {
    const idx = wishlist.indexOf(id);
    if (idx === -1) {
      wishlist.unshift(id);
    } else {
      wishlist.splice(idx, 1);
    }
    saveLSJson(LS_WISH, wishlist);
    syncWishButtons();
    renderSimpananLists();
  }

  function addHistory(id) {
    historyList = [id, ...historyList.filter((x) => x !== id)].slice(0, 20);
    saveLSJson(LS_HIST, historyList);
    if ($("saved-drawer") && $("saved-drawer").open) renderSimpananLists();
  }

  function syncWishButtons() {}

  // ---- Filter Engine ----
  function activeFilterCount() {
    let c = 0;
    if (filterState.pages !== "all") c++;
    if (filterState.genre !== "") c++;
    if (filterState.tags.length > 0) c++;
    if (filterState.exclude.trim() !== "") c++;
    return c;
  }

  function applyFilters() {
    const src = filterState.src;
    const pg = filterState.pages;
    const gIdx = filterState.genre === "" ? -1 : Number(filterState.genre);
    const reqTags = filterState.tags;
    const tagMode = filterState.tagMode;
    const exTerms = filterState.exclude
      .split(",")
      .map((x) => norm(x))
      .filter(Boolean);

    POOL = ALL.filter((b) => {
      if (src === "52" && b[1] !== 0) return false;
      if (src === "jj" && b[1] !== 1) return false;

      const p = b[5] || 0;
      if (pg === "lt100" && !(p > 0 && p < 100)) return false;
      if (pg === "ge50" && p < 50) return false;
      if (pg === "ge100" && p < 100) return false;
      if (pg === "ge200" && p < 200) return false;
      if (pg === "ge300" && p < 300) return false;
      if (pg === "ge500" && p < 500) return false;

      if (gIdx !== -1 && b[7] !== gIdx) return false;

      if (reqTags.length > 0) {
        const bt = b[8] || [];
        if (tagMode === "and") {
          for (let i = 0; i < reqTags.length; i++) {
            if (!bt.includes(reqTags[i])) return false;
          }
        } else {
          let any = false;
          for (let i = 0; i < reqTags.length; i++) {
            if (bt.includes(reqTags[i])) { any = true; break; }
          }
          if (!any) return false;
        }
      }

      if (exTerms.length > 0) {
        const hay = norm(b[2] + " " + b[4] + " " + genreName(b) + " " + tagNames(b).join(" ") + " " + b[11]);
        for (let i = 0; i < exTerms.length; i++) {
          if (hay.includes(exTerms[i])) return false;
        }
      }

      return true;
    });

    updateFilterUI();
    extraFiltersChanged();
  }

  function updateFilterUI() {
    const statusEl = $("pool-status");
    if (statusEl) {
      statusEl.innerHTML = "<strong>" + fmt(POOL.length) + "</strong> novel siap diacak";
    }
    const cnt = activeFilterCount();
    const dot = $("filter-active-badge");
    if (dot) {
      dot.textContent = String(cnt);
      dot.hidden = cnt === 0;
    }
    const resetBtn = $("btn-reset-filter");
    if (resetBtn) {
      resetBtn.hidden = cnt === 0 && filterState.src === "all";
    }
    const btnKocok = $("btn-kocok");
    if (btnKocok) btnKocok.disabled = !READY || POOL.length === 0;
    const btnMystery = $("btn-deal-mystery");
    if (btnMystery) btnMystery.disabled = !READY || POOL.length === 0;
  }

  function populateFilterControls() {
    // Genres dropdown
    const gSel = $("genre-select");
    const renderGenreOptions = (q) => {
      const nq = norm(q);
      const cur = filterState.genre;
      let html = '<option value="">Semua Genre (' + fmt(META.genres.length) + ")</option>";
      META.genres.forEach((g, idx) => {
        if (nq && !norm(g[0]).includes(nq)) return;
        html += '<option value="' + idx + '"' + (String(idx) === cur ? " selected" : "") + ">" +
          esc(g[0]) + " (" + fmt(g[1]) + ")</option>";
      });
      gSel.innerHTML = html;
    };
    renderGenreOptions("");

    $("genre-search").addEventListener("input", (e) => renderGenreOptions(e.target.value));
    gSel.addEventListener("change", (e) => {
      filterState.genre = e.target.value;
      applyFilters();
    });

    // Popular 12 tags
    const popWrap = $("popular-tags");
    const top12 = META.tags.slice(0, 12);
    popWrap.innerHTML = top12
      .map((t, idx) => '<button type="button" class="pill" data-poptag="' + idx + '">' + esc(t[0]) + "</button>")
      .join("");
    popWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-poptag]");
      if (!btn) return;
      toggleTag(Number(btn.getAttribute("data-poptag")));
    });

    // Tag search autocomplete
    const tagSearch = $("tag-search");
    const tagSuggest = $("tag-suggest");
    tagSearch.addEventListener("input", () => {
      const q = norm(tagSearch.value);
      if (!q) { tagSuggest.hidden = true; return; }
      const matches = [];
      for (let i = 0; i < META.tags.length && matches.length < 24; i++) {
        if (norm(META.tags[i][0]).includes(q)) matches.push([i, META.tags[i][0], META.tags[i][1]]);
      }
      if (!matches.length) {
        tagSuggest.innerHTML = '<div style="padding:8px 10px;font-size:12.5px;color:var(--muted)">Tidak ada tag cocok.</div>';
      } else {
        tagSuggest.innerHTML = matches
          .map((m) => '<button type="button" data-picktag="' + m[0] + '">' + esc(m[1]) + "<span>" + fmt(m[2]) + "</span></button>")
          .join("");
      }
      tagSuggest.hidden = false;
    });
    tagSuggest.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-picktag]");
      if (!btn) return;
      toggleTag(Number(btn.getAttribute("data-picktag")));
      tagSearch.value = "";
      tagSuggest.hidden = true;
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".tag-picker-row")) tagSuggest.hidden = true;
    });
  }

  function toggleTag(idx) {
    const pos = filterState.tags.indexOf(idx);
    if (pos === -1) filterState.tags.push(idx);
    else filterState.tags.splice(pos, 1);
    renderSelectedTags();
    applyFilters();
  }

  function renderSelectedTags() {
    document.querySelectorAll("[data-poptag]").forEach((btn) => {
      const idx = Number(btn.getAttribute("data-poptag"));
      btn.classList.toggle("is-active", filterState.tags.includes(idx));
    });
    const wrap = $("selected-tags");
    if (!filterState.tags.length) {
      wrap.hidden = true;
      wrap.innerHTML = "";
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML = filterState.tags
      .map((idx) => {
        const name = META.tags[idx] ? META.tags[idx][0] : "";
        return '<span class="sel-chip">' + esc(name) +
          '<button type="button" data-rmtag="' + idx + '" aria-label="Hapus tag ' + esc(name) + '">&times;</button></span>';
      })
      .join("");
  }

  // ---- Novel Card Renderer (for Gacha & Daily & Champion) ----
  function renderFullBookCard(b, opts = {}) {
    const tags = tagNames(b).slice(0, 6);
    const saved = isSaved(b[0]);
    const readLabel = b[1] === 0 ? "Baca di 52shuku" : "Baca di JJWXC";
    return (
      '<article class="result-card">' +
      '<div class="result-top">' +
      coverHTML(b) +
      '<div class="result-info">' +
      '<div class="result-badges">' +
      '<span class="src-badge ' + srcClass(b) + '">' + esc(srcName(b)) + "</span>" +
      (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + " hal.</span>" : "") +
      '<span class="meta-pill">' + esc(statusName(b)) + "</span>" +
      '<span class="meta-pill">' + esc(genreName(b)) + "</span>" +
      "</div>" +
      '<h3 class="result-title">' + esc(b[2]) + "</h3>" +
      (b[3] ? '<p class="result-orig">' + esc(b[3]) + "</p>" : "") +
      '<p class="result-author">oleh <span class="author-inline-link">' + esc(b[4]) + "</span></p>" +
      (tags.length ? '<div class="tag-row">' + tags.map((t) => '<span class="tag-chip">' + esc(t) + "</span>").join("") + "</div>" : "") +
      "</div></div>" +
      expandableSynopsis(b) +
      '<div class="result-actions">' + twoButtons(b) + "</div></article>"
    );
  }

  // ---- MODE 1: KOCOK & GACHA ANIMATIONS ----
  function runGachaRoll() {
    if (animBusy || !READY || POOL.length === 0) return;
    const picked = sampleUnique(POOL, 1, lastPickedId)[0];
    if (!picked) return;
    lastPickedId = picked[0];

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finish = () => {
      animBusy = false;
      addHistory(picked[0]);
      $("gacha-result").innerHTML = renderFullBookCard(picked, { showReroll: true });
    };

    if (reduce) {
      finish();
      return;
    }

    animBusy = true;
    const dlg = $("anim-dialog");
    const decoys = sampleUnique(POOL, Math.min(12, POOL.length), picked[0]);

    const closeAndFinish = () => {
      if (dlg.open) dlg.close();
      finish();
    };

    if (currentAnim === "classic") {
      dlg.innerHTML =
        '<div class="anim-stage">' +
        '<p class="anim-caption">🎲 Mengocok sampul…</p>' +
        '<div class="classic-box" id="classic-box"></div>' +
        "</div>";
      if (!dlg.open) dlg.showModal();
      const box = $("classic-box");
      const seq = [...decoys.slice(0, 9), picked];
      let step = 0;
      const delays = [65, 70, 75, 85, 95, 110, 130, 160, 200, 320];
      const tick = () => {
        const cur = seq[step] || picked;
        const isLast = step >= seq.length - 1;
        box.innerHTML = coverHTML(cur, isLast ? "is-pop" : "") + '<div class="classic-title">' + esc(cur[2]) + "</div>";
        if (isLast) {
          setTimeout(closeAndFinish, 360);
        } else {
          const d = delays[step] || 110;
          step++;
          setTimeout(tick, d);
        }
      };
      tick();
    } else if (currentAnim === "slot") {
      const reel = [...decoys.slice(0, 10), picked];
      dlg.innerHTML =
        '<div class="anim-stage">' +
        '<p class="anim-caption">🎰 Rol Slot Buku…</p>' +
        '<div class="slot-window"><div class="slot-track" id="slot-track">' +
        reel.map((b) => '<div class="slot-item">' + coverHTML(b) + "</div>").join("") +
        "</div></div></div>";
      if (!dlg.open) dlg.showModal();
      const track = $("slot-track");
      const itemStep = 202; // 190px + 12px gap
      const targetY = -((reel.length - 1) * itemStep);
      const anim = track.animate(
        [
          { transform: "translateY(0px)" },
          { transform: "translateY(" + targetY + "px)" },
        ],
        { duration: 1250, easing: "cubic-bezier(0.15, 0.85, 0.2, 1)", fill: "forwards" }
      );
      anim.onfinish = () => setTimeout(closeAndFinish, 320);
    } else if (currentAnim === "shelf") {
      const spineColors = ["#1a8cd8", "#315f86", "#3c4d7a", "#8a5634", "#5d4478", "#355d6e", "#465d91", "#475569", "#115b8e"];
      const winIdx = 4;
      const heights = [138, 152, 144, 158, 164, 148, 156, 140, 150];
      dlg.innerHTML =
        '<div class="anim-stage">' +
        '<p class="anim-caption">📚 Menarik dari rak…</p>' +
        '<div class="shelf-row" id="shelf-row">' +
        spineColors.map((col, i) =>
          '<div class="spine" data-sp="' + i + '" style="height:' + heights[i] + "px;background:" + col + '">' +
          (i === winIdx ? esc(picked[2].slice(0, 14)) : "···") +
          "</div>"
        ).join("") +
        "</div></div>";
      if (!dlg.open) dlg.showModal();
      const winSpine = dlg.querySelector('[data-sp="' + winIdx + '"]');
      setTimeout(() => {
        if (winSpine) winSpine.classList.add("is-pulled");
      }, 220);
      setTimeout(() => {
        dlg.querySelector(".anim-stage").innerHTML =
          '<p class="anim-caption">✨ Buku terpilih!</p>' +
          '<div class="classic-box">' + coverHTML(picked, "is-pop") +
          '<div class="classic-title">' + esc(picked[2]) + "</div></div>";
      }, 780);
      setTimeout(closeAndFinish, 1250);
    } else {
      // Gacha capsule
      dlg.innerHTML =
        '<div class="anim-stage">' +
        '<p class="anim-caption">🫧 Membuka kapsul gacha…</p>' +
        '<div class="gacha-stage" id="gacha-stage">' +
        '<div class="capsule" id="gacha-cap"><div class="cap-top"></div><div class="cap-ring"></div><div class="cap-bot"></div></div>' +
        "</div></div>";
      if (!dlg.open) dlg.showModal();
      setTimeout(() => {
        const cap = $("gacha-cap");
        if (cap) cap.classList.add("is-open");
      }, 620);
      setTimeout(() => {
        const st = $("gacha-stage");
        if (st) {
          st.innerHTML =
            '<div class="classic-box">' + coverHTML(picked, "is-pop") +
            '<div class="classic-title">' + esc(picked[2]) + "</div></div>";
        }
      }, 940);
      setTimeout(closeAndFinish, 1380);
    }
  }

  // ---- MODE 3: KENCAN BUTA (KARTU MISTERI) ----
  function dealMysteryCards() {
    if (!READY || POOL.length === 0) {
      $("mystery-grid").innerHTML = '<div class="empty-box">Tidak ada novel cocok dengan filter saat ini.</div>';
      return;
    }
    const count = Math.min(3, POOL.length);
    mysteryCards = sampleUnique(POOL, count).map((book) => ({ book, flipped: false }));
    renderMysteryGrid();
  }

  function renderMysteryGrid() {
    const grid = $("mystery-grid");
    grid.innerHTML = mysteryCards
      .map((item, idx) => {
        const b = item.book;
        const tags = tagNames(b).slice(0, 4);
        const teaser = redactTitle(b[11], b[2]);
        const saved = isSaved(b[0]);
        const readLbl = b[1] === 0 ? "52shuku ↗" : "JJWXC ↗";

        return (
          '<div class="m-card-wrap' + (item.flipped ? " is-flipped" : "") + '" data-midx="' + idx + '">' +
          '<div class="m-card-inner">' +
          // Sealed front
          '<button type="button" class="m-face m-front" data-flip="' + idx + '" aria-label="Buka kartu misteri ' + (idx + 1) + '">' +
          "<div>" +
          '<div class="m-front-head">' +
          '<span class="m-qmark">?</span>' +
          '<div class="m-front-meta">' +
          '<span class="m-pill-dark">' + esc(srcName(b)) + "</span>" +
          (b[5] ? '<span class="m-pill-dark">' + fmt(b[5]) + " hal.</span>" : "") +
          "</div></div>" +
          (tags.length ? '<div class="m-tags-dark">' + tags.map((t) => '<span class="m-tag-dark">' + esc(t) + "</span>").join("") + "</div>" : "") +
          '<p class="m-teaser-dark">“' + esc(teaser) + '”</p>' +
          "</div>" +
          '<div class="m-tap-cta">Ketuk untuk membuka judul &amp; sampul →</div>' +
          "</button>" +
          // Revealed back
          '<div class="m-face m-back">' +
          "<div>" +
          '<div class="m-back-top">' +
          coverHTML(b) +
          '<div class="result-info">' +
          '<span class="src-badge ' + srcClass(b) + '">' + esc(srcName(b)) + "</span>" +
          '<h3 class="m-back-title" data-detail="' + esc(b[0]) + '" tabindex="0">' + esc(b[2]) + "</h3>" +
          '<p class="muted small">' + esc(b[4]) + "</p>" +
          '<p class="muted small" style="margin-top:2px">' + (b[5] ? fmt(b[5]) + " hal. · " : "") + esc(genreName(b)) + "</p>" +
          "</div></div>" +
          "</div>" +
          '<div class="m-back-actions">' + twoButtons(b) + "</div></div>" +
          "</div></div>"
        );
      })
      .join("");
  }

  // ---- MODE 4: HARI INI & SIMPANAN ----
  function renderDailyPick() {}

  function renderCompactItem() {}

  function renderSimpananLists() {}

  // ---- Novel Detail Modal (Lazy Synopsis) ----
  function synHTML(t) {
    t = String(t || "").replace(/\r/g, "").trim();
    let parts = t.split(/\n+/).map((x) => x.trim()).filter(Boolean);
    if (parts.length <= 1 && t.length > 320) {
      const sents = t.match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g) || [t];
      parts = []; let cur = "";
      for (const s of sents) { cur += s; if (cur.length >= 260) { parts.push(cur.trim()); cur = ""; } }
      if (cur.trim()) { if (parts.length && cur.trim().length < 80) parts[parts.length - 1] += " " + cur.trim(); else parts.push(cur.trim()); }
    }
    return parts.map((p) => "<p>" + esc(p) + "</p>").join("");
  }
  async function loadSynopsis(b) {
    const key = String(b[12]).padStart(2, "0");
    if (!synCache.has(key)) {
      const url = "data/syn-" + key + ".json?v=" + encodeURIComponent(META.v || "1");
      const promise = fetchJSONRetry(url).catch((err) => {
        if (synCache.get(key) === promise) synCache.delete(key);
        throw err;
      });
      synCache.set(key, promise);
    }
    const shard = await synCache.get(key);
    return shard[b[0]] || "";
  }

  function dialogReaderLink(b) {
    var raw = String(b[9] || "");
    var id = /^jj:(\d+)$/.exec(String(b[0] || ""));
    if (id) return "https://m.jjwxc.net/book2/" + id[1];
    var jj = /jjwxc\.net\/(?:book2\/|onebook\.php\?novelid=)(\d+)/i.exec(raw);
    return jj ? "https://m.jjwxc.net/book2/" + jj[1] : raw;
  }

  function twoButtons(b) {
    var url = dialogReaderLink(b);
    return '<a class="btn-primary" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + (String(url).indexOf("52shuku.net") >= 0 ? "Baca di 52shuku" : "Baca di JJWXC") + '</a>' +
      '<button type="button" class="btn-outline" data-dlg-copy="' + esc(url) + '">Salin Tautan</button>';
  }

  function expandableSynopsis(b) {
    return '<div class="result-teaser tap-synopsis" data-tap-syn="' + esc(b[0]) + '" tabindex="0" aria-expanded="false">' +
      '<div class="tap-synopsis-text">' + esc(b[11] || "Ketuk untuk memuat sinopsis.") + '</div>' +
      '<span class="tap-synopsis-hint">Ketuk untuk baca lengkap</span></div>';
  }

  document.addEventListener("click", async function (e) {
    var el = e.target.closest && e.target.closest("[data-tap-syn]");
    if (!el) return;
    e.stopPropagation();
    if (el.getAttribute("aria-busy") === "true") return;
    var b = BY_ID.get(el.getAttribute("data-tap-syn"));
    if (!b) return;
    var text = el.querySelector(".tap-synopsis-text");
    var hint = el.querySelector(".tap-synopsis-hint");
    if (el.getAttribute("aria-expanded") === "true") {
      el.setAttribute("aria-expanded", "false");
      text.textContent = b[11] || "";
      hint.textContent = "Ketuk untuk baca lengkap";
      return;
    }
    el.setAttribute("aria-busy", "true");
    hint.textContent = "Memuat sinopsis…";
    try {
      var full = await loadSynopsis(b);
      text.innerHTML = synHTML(full || b[11] || "Sinopsis tidak tersedia.");
      el.setAttribute("aria-expanded", "true");
      hint.textContent = "Ketuk untuk meringkas";
    } catch (err) {
      el.removeAttribute("aria-busy");
      showLoadError(hint, () => el.click());
    } finally {
      el.removeAttribute("aria-busy");
    }
  }, true);

  document.addEventListener("keydown", function (e) {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-tap-syn]")) {
      e.preventDefault();
      e.target.click();
    }
  });

  var dialogToastTimer = null;
  function dialogToast(msg, source) {
    var host = (source && source.closest("dialog[open]")) || document.body;
    var t = $("dlg-copy-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "dlg-copy-toast";
      t.className = "dlg-copy-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
    }
    host.appendChild(t);
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(dialogToastTimer);
    dialogToastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  document.addEventListener("click", async function (e) {
    var btn = e.target.closest && e.target.closest("[data-dlg-copy]");
    if (!btn) return;
    e.stopPropagation();
    var url = btn.getAttribute("data-dlg-copy");
    var ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch (err) {
      var ta = document.createElement("textarea");
      ta.value = url;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
      (btn.closest("dialog[open]") || document.body).appendChild(ta);
      ta.select();
      try { ok = document.execCommand("copy"); } catch (ignored) {}
      ta.remove();
      btn.focus({ preventScroll: true });
    }
    dialogToast(ok ? "Tautan disalin" : "Gagal menyalin tautan", btn);
  }, true);

  async function openDetail(id) {
    const b = BY_ID.get(id);
    if (!b) return;
    const dlg = $("detail-dialog");
    const tags = tagNames(b);

    $("dlg-body").innerHTML =
      '<div class="dlg-head">' +
      coverHTML(b) +
      '<div class="result-info">' +
      '<div class="result-badges">' +
      '<span class="src-badge ' + srcClass(b) + '">' + esc(srcName(b)) + "</span>" +
      (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + " hal.</span>" : "") +
      '<span class="meta-pill">' + esc(statusName(b)) + "</span>" +
      '<span class="meta-pill">' + esc(genreName(b)) + "</span>" +
      "</div>" +
      '<h2 id="dlg-title" class="result-title">' + esc(b[2]) + "</h2>" +
      (b[3] ? '<p class="result-orig">' + esc(b[3]) + "</p>" : "") +
      '<p class="result-author">oleh ' + esc(b[4]) + "</p>" +
      "</div></div>" +
      (tags.length ? '<div class="tag-row">' + tags.map((t) => '<span class="tag-chip">' + esc(t) + "</span>").join("") + "</div>" : "") +
      '<div class="dlg-syn" id="dlg-syn">Memuat sinopsis lengkap…</div>' +
      '<div class="result-actions">' + twoButtons(b) + "</div>";

    if (!dlg.open) dlg.showModal();

    const synEl = $("dlg-syn");
    async function fillDetailSynopsis() {
      try {
        const fullSyn = await loadSynopsis(b);
        if (synEl && synEl.isConnected) synEl.innerHTML = synHTML(fullSyn || b[11] || "Sinopsis tidak tersedia.");
      } catch {
        if (synEl && synEl.isConnected) showLoadError(synEl, fillDetailSynopsis);
      }
    }
    await fillDetailSynopsis();
  }

  // ---- Additional game modes ----
  let filterVersion = 0;

  function newSample(count, exclude) {
    const excluded = new Set(exclude || []);
    const countWanted = Math.min(count, POOL.length);
    const indices = new Set();
    const picked = [];
    const available = POOL.length;
    const maxTries = 200;
    // Partial Fisher-Yates on a sparse map keeps sampling fast for large catalogs.
    const pool = excluded.size && available - Array.from(excluded).filter(id => POOL_IDS.has(id)).length >= countWanted
      ? null : POOL;
    if (!pool) {
      let tries = 0;
      while (picked.length < countWanted && tries++ < maxTries) {
        const i = Math.floor(Math.random() * available);
        if (!indices.has(i) && !excluded.has(POOL[i][0])) {
          indices.add(i);
          picked.push(POOL[i]);
        }
      }
      if (picked.length === countWanted) return picked;
    }
    const source = (pool || POOL.filter(b => !excluded.has(b[0])));
    const swaps = new Map();
    const out = [];
    let n = source.length;
    while (out.length < Math.min(count, n) && n > 0) {
      const j = Math.floor(Math.random() * n);
      const val = swaps.has(j) ? swaps.get(j) : source[j];
      out.push(val);
      n--;
      swaps.set(j, swaps.has(n) ? swaps.get(n) : source[n]);
      swaps.delete(j);
    }
    return out;
  }

  let POOL_IDS = new Set();
  const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const emptyHTML = '<div class="empty-box">Tidak ada novel yang cocok dengan filter saat ini. Ubah atau reset filter untuk bermain.</div>';

  function badgesHTML(b) {
    return '<div class="result-badges"><span class="src-badge ' + srcClass(b) + '">' + esc(srcName(b)) + '</span>' +
      (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + ' hal.</span>' : '') + '</div>';
  }
  function smallTags(b, n) {
    const tags = tagNames(b).slice(0, n || 3);
    return tags.length ? '<div class="tag-row">' + tags.map(t => '<span class="tag-chip">' + esc(t) + '</span>').join('') + '</div>' : '';
  }
  function previewHTML(b) {
    return '<article class="result-card preview-pop" data-book="' + esc(b[0]) + '">' +
      '<div class="result-top">' + coverHTML(b) + '<div class="result-info">' + badgesHTML(b) +
      '<h3 class="result-title">' + esc(b[2]) + '</h3><p class="result-author">oleh ' + esc(b[4]) + '</p>' +
      smallTags(b, 5) + '</div></div>' +
      expandableSynopsis(b) +
      '<div class="preview-actions">' + twoButtons(b) + '</div></article>';
  }

  // Gacha 5x
  let g5Timer = null;
  let g5Last = [];
  function drawGacha5() {
    clearTimeout(g5Timer);
    const box = $("g5-grid");
    const btn = $("btn-g5");
    if (!READY || !POOL.length) {
      box.innerHTML = emptyHTML;
      $("g5-note").textContent = "";
      btn.disabled = true;
      return;
    }
    const books = newSample(5, g5Last);
    g5Last = books.map(b => b[0]);
    books.slice().reverse().forEach(b => addHistory(b[0]));
    $("g5-note").textContent = books.length < 5 ? "Filter ini hanya memiliki " + books.length + " novel yang cocok." : "";
    box.innerHTML = books.map((b, i) =>
      '<div class="g5-card" data-book="' + esc(b[0]) + '" style="--delay:' + (i * 110) + 'ms">' +
      '<div class="g5-inner"><article class="g5-front">' +
      '<div class="g5-top">' + coverHTML(b) + '<div class="result-info">' + badgesHTML(b) +
      '<h3 class="g5-title" data-detail="' + esc(b[0]) + '" tabindex="0">' + esc(b[2]) + '</h3>' + smallTags(b, 3) + '</div></div>' +
      '<div class="g5-actions">' + twoButtons(b) + '</div></article>' +
      '<div class="g5-back" aria-hidden="true"><span>✦</span><small>' + (i + 1) + ' / ' + books.length + '</small></div>' +
      '</div></div>'
    ).join('');
    btn.textContent = "⚄ Tarik 5 Lagi";
    btn.disabled = true;
    const duration = prefersReduced() ? 0 : 1050;
    $("panel-gacha5").setAttribute("data-state", "revealing");
    g5Timer = setTimeout(() => {
      $("panel-gacha5").setAttribute("data-state", "done");
      btn.disabled = !READY || !POOL.length;
    }, duration);
  }

  // Roda Putar
  const wheelColors = [
    ["#125f96", "#ffffff"], ["#b6dffb", "#0f1419"],
    ["#38444d", "#ffffff"], ["#e8f5fd", "#0f1419"],
    ["#1a8cd8", "#ffffff"], ["#c4b5fd", "#0f1419"],
    ["#6541a5", "#ffffff"], ["#dbeafe", "#0f1419"]
  ];
  let wheelBooks = [];
  let wheelVersion = -1;
  let wheelAngle = 0;
  let wheelSpinning = false;
  let wheelRaf = 0;

  function shortWords(title) {
    const words = String(title || "").trim().split(/\s+/);
    const lines = [];
    let truncated = false;
    for (const w of words) {
      let word = w.length > 10 ? w.slice(0, 9) + "…" : w;
      const last = lines.length - 1;
      if (last >= 0 && (lines[last] + " " + word).length <= 10) lines[last] += " " + word;
      else if (lines.length < 3) lines.push(word);
      else { truncated = true; break; }
      if (word !== w) { truncated = true; break; }
    }
    if (truncated && lines.length) {
      const last = lines.length - 1;
      lines[last] = lines[last].replace(/…$/, "").slice(0, 9) + "…";
    }
    // Wider outer positions are better for longer text.
    return lines;
  }

  function resetWheel() {
    if (wheelSpinning) {
      cancelAnimationFrame(wheelRaf);
      wheelSpinning = false;
    }
    wheelVersion = filterVersion;
    wheelAngle = 0;
    const previous = wheelBooks.map(b => b[0]);
    wheelBooks = READY ? newSample(8, previous) : [];
    $("wheel-result").innerHTML = "";
    const box = $("wheel-box");
    if (!wheelBooks.length) {
      box.innerHTML = emptyHTML;
    $("wheel-legend").innerHTML = "";
      $("wheel-status").textContent = "";
      updateWheelButtons();
      return;
    }
    const n = wheelBooks.length;
    const step = 360 / n;
    const point = (deg, r) => {
      const a = (deg - 90) * Math.PI / 180;
      return [200 + r * Math.cos(a), 200 + r * Math.sin(a)];
    };
    let slices = "";
    wheelBooks.forEach((b, i) => {
      const col = wheelColors[i % wheelColors.length];
      const start = i * step;
      const mid = start + step / 2;
      if (n === 1) {
        slices += '<circle cx="200" cy="200" r="190" fill="' + col[0] + '"/>';
      } else {
        const p1 = point(start, 190);
        const p2 = point(start + step, 190);
        slices += '<path data-slice="' + i + '" d="M200 200 L' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2) +
          ' A190 190 0 ' + (step > 180 ? 1 : 0) + ' 1 ' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2) +
          ' Z" fill="' + col[0] + '" stroke="var(--card)" stroke-width="2"/>';
      }
      const lines = shortWords(b[2]);
      slices += '<g data-wheel-label transform="rotate(' + mid + ' 200 200)" fill="' + col[1] + '" text-anchor="middle"><title>' + esc(b[2]) + '</title>' +
        '<text x="200" y="145" font-size="16" font-weight="800">' + (i + 1) + '</text>' +
        lines.map((line, j) => '<text x="200" y="' + (58 + j * 22) + '" font-size="15" font-weight="700">' + esc(line) + '</text>').join('') + '</g>';
    });
    box.innerHTML = '<div class="wheel-wrap"><div class="wheel-pointer" aria-hidden="true"></div>' +
      '<svg id="wheel-svg" viewBox="0 0 400 400" role="img" aria-label="Roda putar novel">' +
      '<circle cx="200" cy="200" r="197" fill="#ffffff" stroke="#b6dffb" stroke-width="4"/>' + slices +
      '</svg><div class="wheel-hub" aria-hidden="true">✦</div></div>';
      document.querySelectorAll("#wheel-svg g[data-wheel-label]").forEach((g) => {
      const n = wheelBooks.length;
      g.querySelectorAll("text").forEach((t) => {
        const y = Number(t.getAttribute("y"));
        const radius = 200 - y + 4;
        const available = n === 1 ? 220 : Math.max(35, 2 * (radius - 8) * Math.tan(Math.PI / n) - 10);
        const width = t.getComputedTextLength();
        if (width > available) {
          const fs = parseFloat(t.getAttribute("font-size"));
          if (width * 0.78 <= available) t.setAttribute("font-size", String(fs * available / width));
          else {
            t.setAttribute("font-size", String(fs * .78));
            let value = t.textContent.replace(/…$/, "");
            while (value.length > 1 && t.getComputedTextLength() > available) {
              value = value.slice(0, -1);
              t.textContent = value + "…";
            }
          }
        }
      });
    });
    $("wheel-legend").innerHTML = wheelBooks.map((b, i) =>
      '<li data-wheel-item="' + i + '"><span class="wheel-num" style="background:' + wheelColors[i][0] + ';color:' + wheelColors[i][1] + '">' +
      (i + 1) + '</span><span>' + esc(b[2]) + '</span></li>').join('');
    $("wheel-status").textContent = n === 8 ? "8 novel siap diputar." : "Filter ini memiliki " + n + " novel yang cocok.";
    updateWheelButtons();
  }

  function updateWheelButtons() {
    $("btn-wheel").disabled = wheelSpinning || !READY || !wheelBooks.length;
    $("btn-wheel-reset").disabled = wheelSpinning || !READY || !POOL.length;
  }

  function spinWheel() {
    if (wheelSpinning || !READY || !POOL.length) return;
    if (wheelVersion !== filterVersion) {
      resetWheel();
      return;
    }
    const svg = $("wheel-svg");
    if (!svg || !wheelBooks.length) return;
    wheelSpinning = true;
    updateWheelButtons();
    $("wheel-result").innerHTML = "";
    document.querySelectorAll("#wheel-legend li").forEach(el => el.classList.remove("is-winner"));
    const winner = Math.floor(Math.random() * wheelBooks.length);
    const step = 360 / wheelBooks.length;
    // Land near the center of the chosen slice, well inside its boundaries.
    const center = winner * step + step * (0.35 + Math.random() * 0.3);
    const start = ((wheelAngle % 360) + 360) % 360;
    const target = ((-center % 360) + 360) % 360;
    const delta = ((target - start) % 360 + 360) % 360;
    const end = start + 360 * 5 + delta;
    const duration = prefersReduced() ? 0 : 2500;
    const t0 = performance.now();
    $("wheel-status").textContent = "Memutar roda…";

    function finish() {
      wheelAngle = end % 360;
      svg.style.transform = "rotate(" + wheelAngle + "deg)";
      wheelSpinning = false;
      const b = wheelBooks[winner];
      addHistory(b[0]);
      const item = $("wheel-legend").querySelector('[data-wheel-item="' + winner + '"]');
      if (item) item.classList.add("is-winner");
      $("wheel-status").textContent = "Roda berhenti di nomor " + (winner + 1) + "!";
      $("wheel-result").innerHTML = previewHTML(b) +
        '<div class="wheel-result-actions"><button type="button" class="btn-primary" data-wheel-again>🎡 Putar Lagi</button>' +
        '<button type="button" class="btn-outline" data-wheel-refresh>Acak Isi Roda</button></div>';
      $("wheel-result").setAttribute("data-winner", String(winner));
      $("btn-wheel").textContent = "🎡 Putar Lagi";
      updateWheelButtons();
      $("wheel-controls").hidden = true;
    }
    if (!duration) {
      finish();
      return;
    }
    function frame(now) {
      const p = Math.min(1, Math.max(0, (now - t0) / duration));
      const eased = 1 - Math.pow(1 - p, 4);
      wheelAngle = start + (end - start) * eased;
      svg.style.transform = "rotate(" + wheelAngle + "deg)";
      if (p < 1) wheelRaf = requestAnimationFrame(frame);
      else finish();
    }
    wheelRaf = requestAnimationFrame(frame);
  }

  function refreshWheel() {
    $("wheel-controls").hidden = false;
    $("btn-wheel").textContent = "🎡 Putar Roda";
    resetWheel();
  }

  // Geser Cepat
  let swipeBook = null;
  let swipeLast = null;
  let swipeSaved = 0;
  let swipeSkipped = 0;
  let swipeBusy = false;
  let swipeTimer = null;
  let swipeVersion = -1;

  function updateSwipeCounters() {
    $("swipe-counters").textContent = "Dilihat: " + (swipeSaved + swipeSkipped);
  }

  function nextSwipe() {
    clearTimeout(swipeTimer);
    swipeBusy = false;
    swipeVersion = filterVersion;
    updateSwipeCounters();
    const box = $("swipe-stack");
    const buttons = $("swipe-actions");
    if (!READY || !POOL.length) {
      swipeBook = null;
      box.innerHTML = emptyHTML;
      buttons.hidden = true;
      return;
    }
    swipeBook = newSample(1, swipeLast ? [swipeLast] : [])[0];
    swipeLast = swipeBook[0];
    const b = swipeBook;
    addHistory(b[0]);
    box.innerHTML = '<article class="swipe-card" id="swipe-card" data-book="' + esc(b[0]) + '">' +
      '<span class="swipe-stamp stamp-save" aria-hidden="true">→ Lanjut</span>' +
      '<span class="swipe-stamp stamp-skip" aria-hidden="true">✕ Lewati</span>' +
      coverHTML(b) + '<div class="swipe-copy">' + badgesHTML(b) +
      '<h3 class="result-title">' + esc(b[2]) + '</h3>' +
      '<p class="result-author">oleh ' + esc(b[4]) + '</p>' + smallTags(b, 4) +
      expandableSynopsis(b) +
      '<button type="button" class="btn-outline btn-sm" data-detail="' + esc(b[0]) + '">Sinopsis</button>' +
      '</div></article>';
    buttons.hidden = false;
    bindSwipeDrag($("swipe-card"));
  }

  function decideSwipe(save) {
    if (swipeBusy || !swipeBook) return;
    swipeBusy = true;
    if (save) {
      swipeSaved++;
      
    } else {
      swipeSkipped++;
    }
    updateSwipeCounters();
    const card = $("swipe-card");
    const dir = save ? 1 : -1;
    if (!card || prefersReduced()) {
      nextSwipe();
      return;
    }
    card.classList.add(save ? "show-save" : "show-skip");
    card.style.transition = "transform .22s ease-in, opacity .22s ease-in";
    card.style.transform = "translateX(" + (dir * 130) + "%) rotate(" + (dir * 18) + "deg)";
    card.style.opacity = "0";
    swipeTimer = setTimeout(nextSwipe, 220);
  }

  function bindSwipeDrag(card) {
    let active = false, startX = 0, startY = 0, dx = 0, dy = 0, pointer = null;
    let horizontal = false, suppressClick = false;
    card.addEventListener("pointerdown", e => {
      if (swipeBusy || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      if (e.target.closest("button, a")) return;
      active = true;
      horizontal = false;
      suppressClick = false;
      startX = e.clientX; startY = e.clientY;
      dx = 0; dy = 0;
      pointer = e.pointerId;
      card.style.transition = "none";
    });
    card.addEventListener("pointermove", e => {
      if (!active || e.pointerId !== pointer || swipeBusy) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;
      if (!horizontal) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          active = false;
          return;
        }
        if (Math.abs(dx) < 8) return;
        horizontal = true;
        try { card.setPointerCapture(pointer); } catch {}
      }
      e.preventDefault();
      card.style.transform = "translateX(" + dx + "px) rotate(" + (dx / 22) + "deg)";
      card.querySelector(".stamp-save").style.opacity = String(Math.max(0, Math.min(1, dx / 80)));
      card.querySelector(".stamp-skip").style.opacity = String(Math.max(0, Math.min(1, -dx / 80)));
    });
    function release(e, cancelled) {
      if (!active || e.pointerId !== pointer) return;
      active = false;
      suppressClick = horizontal;
      if (!cancelled && horizontal && Math.abs(dx) >= Math.min(90, card.offsetWidth * 0.23)) {
        decideSwipe(dx > 0);
      } else {
        card.style.transition = "transform .2s ease";
        card.style.transform = "";
        card.querySelector(".stamp-save").style.opacity = "";
        card.querySelector(".stamp-skip").style.opacity = "";
      }
    }
    card.addEventListener("pointerup", e => release(e, false));
    card.addEventListener("pointercancel", e => release(e, true));
    card.addEventListener("click", e => {
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
        suppressClick = false;
      }
    }, true);
    card.addEventListener("dragstart", e => e.preventDefault());
  }

  // Peti 3x3
  let chests = [];
  let chestTimers = [];
  let chestVersion = -1;

  function clearChestTimers() {
    chestTimers.forEach(clearTimeout);
    chestTimers = [];
  }

  function dealChests() {
    clearChestTimers();
    chestVersion = filterVersion;
    const books = READY ? newSample(9, chests.map(c => c.b[0])) : [];
    chests = books.map(b => ({ b, open: false }));
    $("peti-preview").innerHTML = "";
    const grid = $("peti-grid");
    if (!chests.length) {
      grid.innerHTML = '<div class="peti-empty">' + emptyHTML + '</div>';
      $("peti-status").textContent = "";
    } else {
      grid.innerHTML = chests.map((c, i) =>
        '<button type="button" class="peti-tile" data-chest="' + i + '" aria-label="Buka peti ' + (i + 1) + '">' +
        '<span class="peti-inner"><span class="peti-sealed">' +
        '<svg class="peti-icon" viewBox="0 0 64 56" aria-hidden="true">' +
        '<path d="M8 23h48v25a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4z" fill="#1d9bf0"/>' +
        '<path d="M8 22V18C8 10 14 6 22 6h20c8 0 14 4 14 12v4z" fill="#115b8e"/>' +
        '<path d="M7 21h50v7H7z" fill="#b6dffb"/>' +
        '<path d="M17 7h5v45h-5zm25 0h5v45h-5z" fill="#8ecdf5" opacity=".75"/>' +
        '<rect x="27" y="20" width="10" height="13" rx="2" fill="#fffbeb" stroke="#115b8e" stroke-width="1.5"/>' +
        '<circle cx="32" cy="26" r="1.6" fill="#115b8e"/></svg>' +
        '<span class="peti-label">Peti ' + (i + 1) + '</span></span>' +
        '<span class="peti-open" aria-hidden="true"><span class="peti-cover"></span>' +
        '<span class="peti-title">' + esc(c.b[2]) + '</span></span></span></button>'
      ).join('');
      updateChestStatus();
    }
    $("btn-peti-new").disabled = !READY || !POOL.length;
    $("btn-peti-all").disabled = !chests.length;
  }

  function updateChestStatus() {
    const n = chests.filter(c => c.open).length;
    $("peti-status").textContent = n + " dari " + chests.length + " peti terbuka";
  }

  function openChest(i, showPreview) {
    const c = chests[i];
    if (!c) return;
    const tile = $("peti-grid").querySelector('[data-chest="' + i + '"]');
    if (!c.open) {
      c.open = true;
      addHistory(c.b[0]);
      tile.querySelector(".peti-cover").innerHTML = coverHTML(c.b);
      tile.classList.add("is-open");
      tile.setAttribute("aria-label", "Peti " + (i + 1) + ": " + c.b[2]);
      tile.setAttribute("data-book", c.b[0]);
      updateChestStatus();
    }
    if (showPreview) selectChest(i);
    if (chests.every(x => x.open)) $("btn-peti-all").disabled = true;
  }

  function selectChest(i) {
    const c = chests[i];
    if (!c) return;
    document.querySelectorAll(".peti-tile").forEach(t => t.classList.toggle("is-selected", Number(t.getAttribute("data-chest")) === i));
    $("peti-preview").innerHTML = '<p class="peti-preview-label">✦ Isi Peti ' + (i + 1) + '</p>' + previewHTML(c.b);
  }

  function openAllChests() {
    clearChestTimers();
    const remaining = chests.map((c, i) => c.open ? -1 : i).filter(i => i >= 0);
    if (!remaining.length) return;
    $("btn-peti-all").disabled = true;
    remaining.forEach((i, order) => {
      chestTimers.push(setTimeout(() => {
        openChest(i, false);
        if (order === remaining.length - 1 && !$("peti-preview").innerHTML) selectChest(remaining[0]);
      }, prefersReduced() ? 0 : order * 90));
    });
  }

  // ---- Buka Amplop ----
  let envelopes = [];
  let envelopeVersion = -1;
  let envelopeTimer = null;

  function dealEnvelopes() {
    clearTimeout(envelopeTimer);
    envelopeVersion = filterVersion;
    const books = READY ? newSample(3, envelopes.map(e => e.b[0])) : [];
    envelopes = books.map(b => ({ b, open: false }));
    $("amplop-preview").innerHTML = "";
    $("btn-amplop-new").disabled = !READY || !POOL.length;
    if (!envelopes.length) {
      $("amplop-grid").innerHTML = '<div class="amplop-empty">' + emptyHTML + '</div>';
      $("amplop-status").textContent = "";
      return;
    }
    const roman = ["I", "II", "III"];
    $("amplop-grid").innerHTML = envelopes.map((e, i) =>
      '<button type="button" class="amplop" data-envelope="' + i + '" aria-label="Buka Amplop ' + roman[i] + '" aria-pressed="false">' +
      '<span class="env-back"></span>' +
      '<span class="env-letter" aria-hidden="true"><span class="env-letter-mini"></span></span>' +
      '<span class="env-front" aria-hidden="true"></span>' +
      '<span class="env-flap" aria-hidden="true"></span>' +
      '<span class="env-seal" aria-hidden="true">✦</span>' +
      '<span class="env-label">Amplop ' + roman[i] + '</span>' +
      '</button>').join('');
    $("amplop-status").textContent = "Pilih salah satu amplop untuk membuka suratnya.";
  }

  function openEnvelope(i) {
    const e = envelopes[i];
    if (!e) return;
    clearTimeout(envelopeTimer);
    const roman = ["I", "II", "III"];
    const first = !e.open;
    document.querySelectorAll(".amplop").forEach((el, n) => {
      el.classList.toggle("is-selected", n === i);
      el.setAttribute("aria-pressed", n === i ? "true" : "false");
    });
    const el = $("amplop-grid").querySelector('[data-envelope="' + i + '"]');
    if (first) {
      e.open = true;
      addHistory(e.b[0]);
      el.querySelector(".env-letter-mini").innerHTML = coverHTML(e.b);
      el.classList.add("is-open");
      el.setAttribute("aria-label", "Amplop " + roman[i] + ": " + e.b[2]);
    }
    const count = envelopes.filter(x => x.open).length;
    $("amplop-status").textContent = count < envelopes.length
      ? count + " dari " + envelopes.length + " amplop terbuka. Ketuk amplop lain untuk mengintip isinya."
      : "Semua amplop sudah terbuka.";
    const render = () => {
      $("amplop-preview").innerHTML = '<div class="amplop-result"><p class="peti-preview-label">✉ Isi Amplop ' + roman[i] + '</p>' +
        previewHTML(e.b) + '</div>';
    };
    if (first && !prefersReduced()) {
      $("amplop-preview").innerHTML = "";
      envelopeTimer = setTimeout(render, 650);
    } else render();
  }

  function enterExtraMode(mode) {
    if (!READY) return;
    if (mode === "roda" && (wheelVersion !== filterVersion || !wheelBooks.length)) refreshWheel();
    if (mode === "geser" && (swipeVersion !== filterVersion || !swipeBook)) nextSwipe();
    if (mode === "peti" && chestVersion !== filterVersion) dealChests();
    if (mode === "amplop" && envelopeVersion !== filterVersion) dealEnvelopes();
    if (mode === "mood" && moodVersion !== filterVersion) resetMood();
    setNewModeButtons();
  }

  function extraFiltersChanged() {
    if (!READY) return;
    filterVersion++;
    POOL_IDS = new Set(POOL.map(b => b[0]));
    clearTimeout(g5Timer);
    g5Last = [];
    $("g5-grid").innerHTML = POOL.length ? '<div class="empty-box g5-placeholder">Tarik lima novel acak dari filter aktif.</div>' : emptyHTML;
    $("g5-note").textContent = "";
    $("btn-g5").textContent = "⚄ Tarik 5 Novel";
    $("btn-g5").disabled = !POOL.length;
    $("panel-gacha5").removeAttribute("data-state");
    cancelAnimationFrame(wheelRaf);
    wheelSpinning = false;
    wheelVersion = -1;
    clearTimeout(swipeTimer);
    swipeBusy = false;
    swipeVersion = -1;
    clearChestTimers();
    chestVersion = -1;
    clearTimeout(envelopeTimer);
    envelopeVersion = -1;
    moodVersion = -1;
    resetSlotForFilters();
    enterExtraMode(currentMode);
    setNewModeButtons();
  }

  function bindExtraEvents() {
    $("btn-amplop-new").addEventListener("click", dealEnvelopes);
    $("amplop-grid").addEventListener("click", e => {
      const el = e.target.closest("[data-envelope]");
      if (el) openEnvelope(Number(el.getAttribute("data-envelope")));
    });
    $("btn-g5").addEventListener("click", drawGacha5);
    $("btn-wheel").addEventListener("click", spinWheel);
    $("btn-wheel-reset").addEventListener("click", refreshWheel);
    $("wheel-result").addEventListener("click", e => {
      if (e.target.closest("[data-wheel-again]")) spinWheel();
      if (e.target.closest("[data-wheel-refresh]")) refreshWheel();
    });
    $("btn-swipe-skip").addEventListener("click", () => decideSwipe(false));
    $("btn-swipe-reset").addEventListener("click", () => {
      swipeSaved = 0;
      swipeSkipped = 0;
      updateSwipeCounters();
    });
    $("peti-grid").addEventListener("click", e => {
      const tile = e.target.closest("[data-chest]");
      if (tile) openChest(Number(tile.getAttribute("data-chest")), true);
    });
    $("btn-peti-new").addEventListener("click", dealChests);
    $("btn-peti-all").addEventListener("click", openAllChests);
    const tabs = Array.from(document.querySelectorAll(".mode-tab"));
    tabs.forEach((tab, i) => {
      tab.addEventListener("keydown", e => {
        let next = -1;
        if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
        if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") next = (i + 4) % tabs.length;
        if (next >= 0) {
          e.preventDefault();
          tabs[next].focus();
          switchMode(tabs[next].getAttribute("data-mode"));
        }
      });
    });
  }

  function openSavedDrawer() {}

  function updateSavedHeader() {}

  // ---- Five new modes ----
  const MOOD_QS = [
    {"key": "setting", "q": "Di dunia seperti apa cerita yang ingin kamu baca?", "weight": 4, "multi": true, opts: [
      {"id": "modern", "label": "Modern", "tags": ["modern", "perkotaan", "dunia modern fiktif", "kantor, ceo & dunia kerja", "kehidupan kota sehari-hari", "kota metropolitan & kehidupan modern", "ceo / dunia kerja"], "genres": ["modern · romansa", "modern", "romansa modern", "kampus", "modern · drama", "ceo & dunia kerja", "modern · misteri", "modern · light novel", "modern · fantasi", "modern · legenda", "kota", "dunia kerja"]},
      {"id": "ancient", "label": "Kuno / Istana", "tags": ["kuno / kerajaan", "istana dan bangsawan", "politik istana", "kehidupan rakyat & pasar kuno", "intrik istana", "putri kerajaan & kerajaan rekaan", "fantasi kuno"], "genres": ["sejarah fiktif · romansa", "sejarah", "kuno · romansa", "istana & kerajaan", "sejarah fiktif · drama", "putri & bangsawan", "istana", "historical / istana", "kerajaan", "kuno · fanfiksi timur"]},
      {"id": "xianxia", "label": "Xianxia / Kultivasi", "tags": ["kultivasi / xianxia", "xianxia & kultivasi"], "genres": ["sejarah fiktif · xianxia", "kultivasi & xianxia", "xianxia", "kuno · xianxia", "kultivasi", "xianxia / kultivasi", "modern · xianxia"]},
      {"id": "fantasy", "label": "Fantasi", "tags": ["fantasi", "ruang fantasi", "fantasi sihir", "benua dunia lain", "fantasi timur", "fantasi kuno", "fantasi barat", "fantasi epik", "fantasi barat & sihir", "dunia lain & ruang fantasi"], "genres": ["fantasi", "sejarah fiktif · fantasi", "fantasi & masa depan · fantasi", "modern · fantasi", "dunia sihir", "siluman & iblis", "dunia iblis & siluman", "fantasi timur"]},
      {"id": "republic", "label": "Republik / Minguo", "tags": ["era republik tiongkok"], "genres": []},
      {"id": "scifi", "label": "Fiksi ilmiah / Masa depan", "tags": ["sci-fi / antarbintang", "masa depan fiktif", "fiksi ilmiah", "kiamat & sci-fi", "antar bintang", "masa depan alternatif", "dunia masa depan & antariksa"], "genres": ["sci-fi", "fantasi & masa depan · fiksi ilmiah", "antarbintang"]},
      {"id": "any", "label": "Bebas"},
    ]},
    {"key": "mood", "q": "Suasana apa yang ingin kamu rasakan?", "weight": 3.5, "multi": true, opts: [
      {"id": "sweet", "label": "Manis & ringan", "tags": ["ringan", "cerita manis", "romantis manis"], "genres": ["modern · light novel"]},
      {"id": "angst", "label": "Angst / menyayat", "tags": ["drama menyedihkan", "cinta penuh derita", "kisah penuh derita", "cantik, kuat, tragis", "cantik, tangguh, tragis"], "genres": []},
      {"id": "comedy", "label": "Komedi", "tags": ["kocak", "komedi & cerita santai", "komedi"], "genres": []},
      {"id": "mystery", "label": "Misteri / tegang", "tags": ["misteri & detektif", "misteri / detektif", "intrik istana"], "genres": ["misteri", "modern · misteri", "modern · horor", "sejarah fiktif · misteri"]},
      {"id": "any", "label": "Bebas"},
    ]},
    {"key": "couple", "q": "Dinamika pasangan seperti apa yang kamu sukai?", "weight": 3, "multi": true, opts: [
      {"id": "equal", "label": "Saling dominan", "tags": ["dua tokoh sama-sama kuat", "sama-sama tangguh", "saling dominan"], "genres": []},
      {"id": "rival", "label": "Musuh / rival jadi kekasih", "tags": ["musuh yang jadi kekasih", "musuh jadi cinta"], "genres": []},
      {"id": "mentor", "label": "Guru–murid", "tags": ["guru dan murid", "guru & murid"], "genres": []},
      {"id": "age", "label": "Perbedaan usia", "tags": ["pasangan lebih muda", "perbedaan usia"], "genres": []},
      {"id": "first", "label": "Cinta pertama / teman masa kecil", "tags": ["cinta pertama", "cinta pertama yang tak terlupakan", "teman masa kecil", "cinta pertama & kenangan tak terlupakan"], "genres": []},
      {"id": "any", "label": "Bebas"},
    ]},
    {"key": "trope", "q": "Trope apa yang ingin kamu temukan?", "weight": 3, "multi": true, opts: [
      {"id": "rebirth", "label": "Terlahir kembali", "tags": ["terlahir kembali"], "genres": ["reinkarnasi"]},
      {"id": "trans", "label": "Transmigrasi / masuk novel", "tags": ["transmigrasi", "masuk ke novel", "transmigrasi ke dalam novel", "transmigrasi cepat"], "genres": ["transmigrasi", "masuk ke novel", "transmigrasi cepat", "quick wear", "dunia lain & transmigrasi", "masuk novel"]},
      {"id": "system", "label": "Sistem", "tags": ["sistem"], "genres": ["sistem", "sistem & jelajah dunia"]},
      {"id": "reunite", "label": "Balikan / mengejar kembali", "tags": ["balikan setelah putus", "balikan", "menyesal dan mengejar cinta kembali", "menyesal lalu mengejar kembali"], "genres": []},
      {"id": "contract", "label": "Pernikahan kontrak", "tags": ["pernikahan kontrak", "kontrak cinta"], "genres": ["pernikahan kontrak"]},
      {"id": "showbiz", "label": "Dunia hiburan", "tags": ["dunia hiburan", "aktor, aktris & industri film"], "genres": ["dunia hiburan", "modern / entertainment", "aktris & film", "aktris", "entertainment / idola"]},
      {"id": "any", "label": "Bebas"},
    ]},
    {"key": "len", "q": "Berapa banyak halaman yang ingin kamu baca?", "multi": true, opts: [
      {"id": "short", "label": "Ringkas (<120 hal.)"},
      {"id": "mid", "label": "Sedang (120–300 hal.)"},
      {"id": "long", "label": "Tebal (>300 hal.)"},
      {"id": "any", "label": "Bebas"},
    ]},
    {"key": "status", "q": "Apakah novelnya harus sudah tamat?", "multi": false, opts: [
      {"id": "done", "label": "Harus tamat"},
      {"id": "any", "label": "Bebas"},
    ]},
    {"key": "src", "q": "Dari katalog mana novel yang ingin kamu baca?", "multi": false, opts: [
      {"id": "52", "label": "52shuku"},
      {"id": "jj", "label": "JJWXC"},
      {"id": "any", "label": "Bebas"},
    ]},
  ];

  let moodAns = {};
  let moodStep = 0;
  let moodShown = [];
  let moodVersion = -1;

  const moodKey = (s) => String(s || "").trim().toLowerCase();

  function moodHardMatch(b) {
    const len = moodAns.len || ["any"];
    const p = b[5] || 0;
    if (!len.includes("any")) {
      const ok = (len.includes("short") && p > 0 && p < 120) ||
        (len.includes("mid") && p >= 120 && p <= 300) ||
        (len.includes("long") && p > 300);
      if (!ok) return false;
    }
    if ((moodAns.status || []).includes("done") && moodKey(statusName(b)) !== "tamat") return false;
    const src = moodAns.src || ["any"];
    if (!src.includes("any") && !src.includes(b[1] === 0 ? "52" : "jj")) return false;
    return true;
  }

  function moodEvaluate(b, active) {
    const tags = new Map();
    tagNames(b).forEach((t) => { if (!tags.has(moodKey(t))) tags.set(moodKey(t), t); });
    const genre = genreName(b);
    const gk = moodKey(genre);
    let score = 0;
    let matched = 0;
    const reasons = [];
    active.forEach((a) => {
      let best = 0;
      const found = [];
      a.opts.forEach((o) => {
        let value = 0;
        (o.tags || []).forEach((t) => {
          if (tags.has(t)) { value = 1; found.push(tags.get(t)); }
        });
        if (!value && (o.genres || []).includes(gk)) {
          value = .65;
          found.push(genre);
        }
        best = Math.max(best, value);
      });
      if (best) {
        matched++;
        score += a.q.weight * best;
        const unique = [...new Map(found.map((t) => [moodKey(t), t])).values()];
        score += Math.min(unique.length - 1, 2) * .15;
        reasons.push(unique.slice(0, 2));
      }
    });
    const labels = [];
    [0, 1].forEach((j) => reasons.forEach((r) => { if (r[j]) labels.push(r[j]); }));
    return {
      b, score, matched,
      reasons: [...new Map(labels.map((t) => [moodKey(t), t])).values()].slice(0, 6),
      tie: Math.random()
    };
  }

  function renderMoodQuiz(focus) {
    const box = $("mood-quiz");
    if (!READY) return;
    if (!POOL.length) {
      box.innerHTML = emptyHTML;
      $("mood-result").innerHTML = "";
      return;
    }
    if (moodStep >= MOOD_QS.length) {
      box.innerHTML = "";
      return;
    }
    const q = MOOD_QS[moodStep];
    const selected = moodAns[q.key] || [];
    box.innerHTML =
      '<p class="mood-progress">Pertanyaan ' + (moodStep + 1) + " / " + MOOD_QS.length + "</p>" +
      '<div class="mood-track" aria-hidden="true"><span style="width:' + ((moodStep + 1) / MOOD_QS.length * 100) + '%"></span></div>' +
      '<div class="mood-step"><p class="mood-q" tabindex="-1">' + esc(q.q) + "</p>" +
      '<p class="muted mood-help">' + (q.multi ? "Pilih satu atau lebih, lalu lanjutkan." : "Pilih salah satu jawaban.") + "</p>" +
      '<div class="mood-opts" role="group" aria-label="' + esc(q.q) + '">' +
      q.opts.map((o) => {
        const active = selected.includes(o.id);
        return '<button type="button" class="pill mood-opt' + (o.id === "any" ? " mood-any" : "") + (active ? " is-active" : "") +
          '" data-mood="' + o.id + '" aria-pressed="' + active + '">' + esc(o.label) + "</button>";
      }).join("") +
      "</div></div>" +
      '<div class="mood-nav">' +
      '<button type="button" class="btn-outline" data-mood-nav="back"' + (moodStep === 0 ? " disabled" : "") + ">Kembali</button>" +
      (q.multi ? '<button type="button" class="btn-primary" data-mood-nav="next"' + (selected.length ? "" : " disabled") + ">" +
        (moodStep === MOOD_QS.length - 1 ? "Lihat Hasil" : "Lanjutkan") + "</button>" : "") +
      "</div>";
    if (focus) scrollMoodTop();
  }

  function scrollMoodTop() {
    const panel = $("panel-mood");
    const header = document.querySelector(".site-header");
    const top = panel.getBoundingClientRect().top;
    const offset = (header ? header.getBoundingClientRect().height : 0) + 12;
    if (top < offset || top > window.innerHeight * .6) {
      window.scrollTo({ top: window.scrollY + top - offset, behavior: prefersReduced() ? "auto" : "smooth" });
    }
  }

  function moodAdvance() {
    moodStep++;
    if (moodStep >= MOOD_QS.length) {
      showMoodPicks(false);
      scrollMoodTop();
    } else renderMoodQuiz(true);
  }

  function moodHandleClick(e) {
    const btn = e.target.closest("[data-mood], [data-mood-nav]");
    if (!btn || btn.disabled || moodStep >= MOOD_QS.length) return;
    const q = MOOD_QS[moodStep];
    const selected = (moodAns[q.key] || []).slice();
    const nav = btn.getAttribute("data-mood-nav");
    if (nav === "back") {
      if (moodStep > 0) { moodStep--; renderMoodQuiz(true); }
      return;
    }
    if (nav === "next") {
      if (selected.length) moodAdvance();
      return;
    }
    const id = btn.getAttribute("data-mood");
    if (!q.multi || id === "any") {
      moodAns[q.key] = [id];
      moodAdvance();
      return;
    }
    let next = selected.filter((x) => x !== "any");
    if (next.includes(id)) next = next.filter((x) => x !== id);
    else next.push(id);
    moodAns[q.key] = next;
    $("mood-quiz").querySelectorAll("[data-mood]").forEach((el) => {
      const active = next.includes(el.getAttribute("data-mood"));
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const nextBtn = $("mood-quiz").querySelector('[data-mood-nav="next"]');
    if (nextBtn) nextBtn.disabled = !next.length;
  }

  function showMoodPicks(reroll) {
    moodVersion = filterVersion;
    const active = MOOD_QS.filter((q) => q.weight && (moodAns[q.key] || []).length && !moodAns[q.key].includes("any"))
      .map((q) => ({ q, opts: q.opts.filter((o) => moodAns[q.key].includes(o.id)) }));
    const eligible = POOL.filter(moodHardMatch);
    const excluded = new Set(reroll ? moodShown : []);
    let picks = [];
    let notes = [];
    if (eligible.length) {
      const ranked = eligible.map((b) => moodEvaluate(b, active));
      ranked.sort((a, b) => b.score - a.score || a.tie - b.tie);
      const candidates = reroll && ranked.length > excluded.size
        ? ranked.filter((x) => !excluded.has(x.b[0])) : ranked;
      const full = ranked.filter((x) => x.matched === active.length);
      picks = candidates.slice(0, 3);
      if (reroll && picks.length < 3 && ranked.length >= 3) {
        ranked.forEach((x) => { if (picks.length < 3 && !picks.includes(x)) picks.push(x); });
      }
      if (eligible.length < 3) {
        notes.push("Hanya ada " + eligible.length + " novel yang sesuai dengan filter panjang, status, dan sumber. Ubah jawaban atau filter untuk menemukan lebih banyak novel.");
      }
      if (active.length && full.length < 3) {
        notes.push((full.length ? "Hanya " + full.length + " novel yang cocok" : "Belum ada novel yang cocok") + " dengan semua preferensi ceritamu. Pencocokan latar, suasana, pasangan, dan trope dilonggarkan, tetapi pilihan panjang, status, dan sumber tetap berlaku.");
      } else if (reroll && active.length && picks.some((x) => x.matched < active.length)) {
        notes.push("Rekomendasi tambahan ini sebagian melonggarkan preferensi cerita. Pilihan panjang, status, dan sumber tetap berlaku.");
      }
    }
    moodShown = picks.map((x) => x.b[0]);
    picks.slice().reverse().forEach((x) => addHistory(x.b[0]));
    const hard = [];
    MOOD_QS.filter((q) => !q.weight).forEach((q) => {
      (moodAns[q.key] || []).forEach((id) => {
        if (id !== "any") {
          const o = q.opts.find((x) => x.id === id);
          if (o && q.key !== "len") hard.push(q.key === "status" ? "Tamat" : o.label);
        }
      });
    });
    const cards = picks.map((x) => {
      let reasons = x.reasons.slice();
      if (!reasons.length || (active.length && !x.matched)) {
        reasons = [];
      }
      if (!reasons.length) {
        reasons = hard.slice();
        if (!(moodAns.len || ["any"]).includes("any")) reasons.push(fmt(x.b[5]) + " halaman");
        if (!reasons.length) reasons.push(active.length ? "tersedia dalam filter aktif; belum cocok dengan preferensi cerita" : "pilihan acak dari filter aktif");
      }
      const label = active.length && !x.reasons.length && !hard.length && (moodAns.len || ["any"]).includes("any")
        ? "Alternatif: " : "Cocok karena: ";
      return previewHTML(x.b).replace('<div class="result-top">',
        '<p class="mood-reason"><strong>' + label + '</strong>' + esc(reasons.join(", ")) + '</p><div class="result-top">');
    }).join("");
    $("mood-quiz").innerHTML = "";
    const empty = '<div class="empty-box">Tidak ada novel yang sesuai dengan pilihan panjang, status, dan sumber ini dalam filter aktif. Ubah jawaban atau sesuaikan filter koleksi.</div>';
    $("mood-result").innerHTML =
      notes.map((n) => '<p class="muted mood-note">' + esc(n) + "</p>").join("") +
      (picks.length ? '<div class="mood-cards">' + cards + "</div>" : empty) +
      '<div class="mood-actions">' +
      (eligible.length > 3 ? '<button type="button" class="btn-primary" id="btn-mood-again">Tampilkan 3 Lainnya</button>' : "") +
      '<button type="button" class="btn-outline" id="btn-mood-back">Ubah Jawaban</button>' +
      '<button type="button" class="btn-outline" id="btn-mood-reset">Ulangi Kuis</button></div>';
  }

  function resetMood() {
    moodStep = 0;
    moodAns = {};
    moodShown = [];
    $("mood-result").innerHTML = "";
    renderMoodQuiz();
  }

  // Mesin Slot
  const SLOT_SYMBOLS = ["📖", "🌸", "💕", "⭐", "🏮", "🌙"];
  let slotBusy = false;
  let slotLast = [];
  let slotTimers = [];
  let slotAnimations = [];

  function spinSlot() {
    if (slotBusy || !READY) return;
    const note = $("slot-note");
    const result = $("slot-result");
    const machine = $("slot-machine");
    const jackpot = $("slot-jackpot");
    const btn = $("btn-slot");
    if (!POOL.length) {
      result.innerHTML = emptyHTML;
      note.textContent = "";
      jackpot.hidden = true;
      machine.classList.remove("is-jackpot");
      return;
    }
    const pick = () => SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];
    const finals = [pick(), pick(), pick()];
    if (Math.random() < 0.06) finals[1] = finals[2] = finals[0];
    const reels = Array.from(machine.querySelectorAll(".slot-reel"));
    const reduced = prefersReduced();
    slotBusy = true;
    btn.disabled = true;
    result.innerHTML = "";
    jackpot.hidden = true;
    machine.classList.remove("is-jackpot");
    note.textContent = reduced ? "" : "Gulungan sedang berputar…";

    function settle(reel, symbol) {
      const strip = reel.querySelector(".slot-strip");
      strip.getAnimations().forEach((a) => a.cancel());
      strip.innerHTML = "<span>" + symbol + "</span>";
      reel.classList.remove("is-spinning");
    }

    function reveal() {
      slotTimers.forEach((t) => clearTimeout(t));
      slotTimers = [];
      reels.forEach((reel, i) => settle(reel, finals[i]));
      slotAnimations = [];
      machine.classList.remove("is-spinning");
      note.textContent = "";
      const book = newSample(1, slotLast)[0];
      if (book) {
        slotLast = [book[0]];
        addHistory(book[0]);
        result.innerHTML = previewHTML(book);
        btn.textContent = "🎰 Tarik Lagi";
        const won = finals[0] === finals[1] && finals[1] === finals[2];
        jackpot.hidden = !won;
        machine.classList.toggle("is-jackpot", won);
      } else {
        result.innerHTML = emptyHTML;
      }
      slotBusy = false;
      btn.disabled = !POOL.length;
    }

    if (reduced) {
      reveal();
      return;
    }

    machine.classList.remove("is-pulled");
    void machine.offsetWidth;
    machine.classList.add("is-spinning", "is-pulled");
    const durations = [1100, 1550, 2000];
    reels.forEach((reel, i) => {
      const strip = reel.querySelector(".slot-strip");
      const current = strip.textContent.trim() || SLOT_SYMBOLS[i];
      const sequence = [current];
      const count = 10 + i * 4;
      while (sequence.length <= count) {
        let next = pick();
        if (next === sequence[sequence.length - 1]) {
          next = SLOT_SYMBOLS[(SLOT_SYMBOLS.indexOf(next) + 1) % SLOT_SYMBOLS.length];
        }
        sequence.push(next);
      }
      sequence[sequence.length - 1] = finals[i];
      strip.innerHTML = sequence.map((sym) => "<span>" + sym + "</span>").join("");
      reel.classList.add("is-spinning");
      if (strip.animate) {
        const end = -100 * (sequence.length - 1) / sequence.length;
        slotAnimations.push(strip.animate([
          { transform: "translateY(0)" },
          { transform: "translateY(" + end + "%)" }
        ], { duration: durations[i], easing: "cubic-bezier(.25,.12,.20,1)", fill: "forwards" }));
      }
      slotTimers.push(setTimeout(() => settle(reel, finals[i]), durations[i]));
    });
    slotTimers.push(setTimeout(reveal, durations[durations.length - 1] + 150));

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      if (!slotBusy) {
        motion.removeEventListener("change", onChange);
        return;
      }
      if (motion.matches) {
        motion.removeEventListener("change", onChange);
        reveal();
      }
    };
    if (motion.addEventListener) {
      motion.addEventListener("change", onChange);
      slotTimers.push(setTimeout(() => motion.removeEventListener("change", onChange), durations[2] + 300));
    }
  }

  function resetSlotForFilters() {
    const machine = $("slot-machine");
    if (!machine) return;
    slotTimers.forEach((t) => clearTimeout(t));
    slotTimers = [];
    slotAnimations.forEach((a) => a.cancel());
    slotAnimations = [];
    machine.querySelectorAll(".slot-strip").forEach((strip, i) => {
      if (slotBusy) strip.innerHTML = "<span>" + SLOT_SYMBOLS[i] + "</span>";
      strip.parentElement.classList.remove("is-spinning");
    });
    slotBusy = false;
    slotLast = [];
    machine.classList.remove("is-spinning", "is-pulled", "is-jackpot");
    $("slot-jackpot").hidden = true;
    $("slot-note").textContent = "";
    $("slot-result").innerHTML = "";
    $("btn-slot").textContent = "🎰 Tarik Tuas";
  }

  // Kue Nasib
  let cookieBook = null;
  let cookieBusy = false;
  let cookieTimer = null;

  function oneLine(text) {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    if (!s) return "Ada kisah yang menunggu untuk dibuka.";
    const m = s.match(/^.*?[.!?…](?:\s|$)/);
    let line = (m ? m[0] : s).trim();
    if (line.length > 140) line = line.slice(0, 137).replace(/\s+\S*$/, "") + "…";
    return line;
  }

  function crackCookie() {
    if (cookieBusy || !READY) return;
    clearTimeout(cookieTimer);
    if (!POOL.length) {
      $("kue-result").innerHTML = emptyHTML;
      $("fortune-slip").hidden = true;
      return;
    }
    cookieBusy = true;
    $("btn-kue").disabled = true;
    $("cookie-btn").classList.remove("is-cracked");
    $("fortune-slip").hidden = true;
    $("kue-result").innerHTML = "";
    const book = newSample(1, cookieBook ? [cookieBook[0]] : [])[0];
    cookieBook = book;
    const reveal = () => {
      $("cookie-btn").classList.add("is-cracked");
      const slip = $("fortune-slip");
      slip.hidden = false;
      slip.textContent = "“" + oneLine(book[11]) + "”";
      addHistory(book[0]);
      $("kue-result").innerHTML = previewHTML(book);
      $("btn-kue").textContent = "🥠 Buka Kue Baru";
      $("btn-kue").disabled = false;
      cookieBusy = false;
    };
    if (prefersReduced()) reveal();
    else cookieTimer = setTimeout(reveal, 180);
  }

  // Mesin Capit
  let clawBusy = false;
  let clawBook = null;
  let clawTimers = [];
  const clawSpots = [12, 24, 36, 48, 60, 72, 84];

  function fillClawFloor() {
    $("claw-floor").innerHTML = clawSpots.map((_, i) => '<span class="capsule-mini" data-cap="' + i + '"></span>').join("");
  }

  function resetClawPose() {
    const arm = $("claw-arm");
    arm.classList.remove("is-down", "has-prize");
    arm.style.left = "18%";
  }

  function dropClaw() {
    if (clawBusy || !READY) return;
    clawTimers.forEach(clearTimeout);
    clawTimers = [];
    if (!POOL.length) {
      $("capit-result").innerHTML = emptyHTML;
      return;
    }
    clawBusy = true;
    $("btn-capit").disabled = true;
    $("capit-result").innerHTML = "";
    const book = newSample(1, clawBook ? [clawBook[0]] : [])[0];
    clawBook = book;
    const idx = Math.floor(Math.random() * clawSpots.length);
    const arm = $("claw-arm");
    resetClawPose();
    fillClawFloor();
    const later = (fn, ms) => clawTimers.push(setTimeout(fn, prefersReduced() ? 0 : ms));
    later(() => { arm.style.left = clawSpots[idx] + "%"; }, 40);
    later(() => { arm.classList.add("is-down"); }, 620);
    later(() => {
      arm.classList.add("has-prize");
      const cap = $("claw-floor").querySelector('[data-cap="' + idx + '"]');
      if (cap) cap.classList.add("is-taken");
    }, 980);
    later(() => { arm.classList.remove("is-down"); }, 1120);
    later(() => {
      addHistory(book[0]);
      $("capit-result").innerHTML = previewHTML(book);
      $("btn-capit").textContent = "🕹️ Capit Lagi";
      $("btn-capit").disabled = false;
      clawBusy = false;
    }, 1450);
  }

  // Bola Ramal
  let orbBusy = false;
  let orbBook = null;
  let orbTimer = null;
  const fortunes = [
    "Bola melihat kisah yang bikin lupa waktu malam ini…",
    "Ada pertemuan yang pelan-pelan berubah jadi cinta.",
    "Halaman berikutnya menyimpan kejutan yang lembut.",
    "Bola berbisik: tokoh ini akan tinggal lebih lama di pikiranmu.",
    "Sebuah rahasia kecil menunggu di balik sampul ini.",
    "Malam ini cocok untuk cerita yang hangat dan dekat.",
    "Bola melihat dua hati yang saling mencari di dunia yang ramai.",
    "Kisah ini datang tepat saat kamu butuh teman membaca.",
  ];

  function askOrb() {
    if (orbBusy || !READY) return;
    clearTimeout(orbTimer);
    if (!POOL.length) {
      $("bola-result").innerHTML = emptyHTML;
      $("bola-fortune").textContent = "";
      return;
    }
    orbBusy = true;
    $("btn-bola").disabled = true;
    $("bola-result").innerHTML = "";
    $("bola-fortune").textContent = "Kabut di dalam bola mulai berputar…";
    const orb = $("orb");
    orb.classList.remove("is-swirling");
    void orb.offsetWidth;
    orb.classList.add("is-swirling");
    const book = newSample(1, orbBook ? [orbBook[0]] : [])[0];
    orbBook = book;
    const wait = prefersReduced() ? 0 : 1100;
    orbTimer = setTimeout(() => {
      orb.classList.remove("is-swirling");
      $("bola-fortune").textContent = fortunes[Math.floor(Math.random() * fortunes.length)];
      addHistory(book[0]);
      $("bola-result").innerHTML = previewHTML(book);
      $("btn-bola").textContent = "🔮 Ramal Lagi";
      $("btn-bola").disabled = false;
      orbBusy = false;
    }, wait);
  }

  function setNewModeButtons() {
    if (READY && !POOL.length) {
      ["slot-result", "kue-result", "capit-result", "bola-result"].forEach((id) => {
        if ($(id)) $(id).innerHTML = emptyHTML;
      });
      if ($("fortune-slip")) $("fortune-slip").hidden = true;
      if ($("slot-jackpot")) $("slot-jackpot").hidden = true;
      if ($("slot-machine")) $("slot-machine").classList.remove("is-jackpot");
      if ($("bola-fortune")) $("bola-fortune").textContent = "";
    }
    const ok = READY && POOL.length > 0;
    ["btn-slot", "btn-kue", "btn-capit", "btn-bola"].forEach((id) => {
      if ($(id)) $(id).disabled = !ok || (id === "btn-slot" && slotBusy) || (id === "btn-kue" && cookieBusy) || (id === "btn-capit" && clawBusy) || (id === "btn-bola" && orbBusy);
    });
    if ($("cookie-btn")) $("cookie-btn").disabled = !ok;
    if ($("orb-btn")) $("orb-btn").disabled = !ok;
  }

  function bindNewModes() {
    $("mood-quiz").addEventListener("click", moodHandleClick);
    $("mood-result").addEventListener("click", (e) => {
      if (e.target.closest("#btn-mood-again")) showMoodPicks(true);
      if (e.target.closest("#btn-mood-reset")) resetMood();
      if (e.target.closest("#btn-mood-back")) {
        moodStep = MOOD_QS.length - 1;
        $("mood-result").innerHTML = "";
        renderMoodQuiz(true);
      }
    });
    $("btn-slot").addEventListener("click", spinSlot);
    $("btn-kue").addEventListener("click", crackCookie);
    $("cookie-btn").addEventListener("click", crackCookie);
    $("btn-capit").addEventListener("click", dropClaw);
    $("btn-bola").addEventListener("click", askOrb);
    $("orb-btn").addEventListener("click", askOrb);
    fillClawFloor();
  }

  // ---- Mode Switcher ----
  function switchMode(mode) {
    currentMode = mode;
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      const active = tab.getAttribute("data-mode") === mode;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    ["gacha", "gacha5", "roda", "mood", "misteri", "geser", "peti", "amplop", "slot", "kue", "capit", "bola"].forEach((m) => {
      const panel = $("panel-" + m);
      if (panel) panel.hidden = m !== mode;
    });
    enterExtraMode(mode);
    if (mode === "misteri" && READY && mysteryCards.length === 0) {
      dealMysteryCards();
    }
  }

  // ---- Event Wiring ----
  function bindThemeToggle() {
    const order = ["light", "dim", "dark"];
    const labels = { light: "Terang", dim: "Redup", dark: "Gelap" };
    const bg = { light: "#ffffff", dim: "#15202b", dark: "#000000" };
    const button = $("theme-toggle");
    function apply(theme, persist) {
      if (!order.includes(theme)) theme = "light";
      document.documentElement.setAttribute("data-theme", theme);
      if (persist) saveLS("baihe_gacha_theme", theme);
      document.querySelector('meta[name="theme-color"]').setAttribute("content", bg[theme]);
      const next = order[(order.indexOf(theme) + 1) % order.length];
      $("theme-label").textContent = labels[theme];
      const desc = "Tema: " + labels[theme] + ". Ganti ke " + labels[next];
      button.setAttribute("aria-label", desc);
      button.setAttribute("title", desc);
    }
    apply(document.documentElement.getAttribute("data-theme"), false);
    button.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      apply(order[(order.indexOf(current) + 1) % order.length], true);
    });
    window.addEventListener("storage", e => {
      if (e.key === "baihe_gacha_theme") apply(e.newValue, false);
    });
  }

  function bindEvents() {
    bindThemeToggle();
    document.addEventListener("error", (e) => {
      const t = e.target;
      if (t && t.tagName === "IMG" && t.classList.contains("cv-img")) {
        if (t.parentElement) t.parentElement.classList.remove("has-img");
        t.remove();
      }
    }, true);

    bindExtraEvents();
    bindNewModes();

    // Tabs
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchMode(tab.getAttribute("data-mode")));
    });
    try {
      const requestedMode = new URLSearchParams(location.search).get("mode");
      const qm = requestedMode === "dadu" ? "slot" : requestedMode;
      const qt = qm && document.querySelector('.mode-tab[data-mode="' + qm.replace(/[^\w]/g, "") + '"]');
      if (qt) { switchMode(qm); setTimeout(() => qt.scrollIntoView({ block: "center", inline: "center" }), 60); }
    } catch (e) {}

    // Source pills
    document.querySelectorAll(".src-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        filterState.src = btn.getAttribute("data-src");
        document.querySelectorAll(".src-pill").forEach((b) => b.classList.toggle("is-active", b === btn));
        applyFilters();
      });
    });

    // Filter drawer toggle
    $("btn-toggle-filter").addEventListener("click", () => {
      const dr = $("filter-drawer");
      const open = dr.hidden;
      dr.hidden = !open;
      $("btn-toggle-filter").setAttribute("aria-expanded", open ? "true" : "false");
    });

    // Reset filter
    $("btn-reset-filter").addEventListener("click", () => {
      filterState.src = "all";
      filterState.pages = "all";
      filterState.genre = "";
      filterState.tags = [];
      filterState.tagMode = "and";
      filterState.exclude = "";
      document.querySelectorAll(".src-pill").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-src") === "all"));
      document.querySelectorAll("#page-pills .pill").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-pages") === "all"));
      document.querySelectorAll("[data-tagmode]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-tagmode") === "and"));
      $("genre-search").value = "";
      $("genre-select").value = "";
      $("exclude-input").value = "";
      $("tag-search").value = "";
      renderSelectedTags();
      applyFilters();
    });

    // Page thickness pills
    $("page-pills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pages]");
      if (!btn) return;
      filterState.pages = btn.getAttribute("data-pages");
      $("page-pills").querySelectorAll(".pill").forEach((b) => b.classList.toggle("is-active", b === btn));
      applyFilters();
    });

    // Tag DAN / ATAU
    document.querySelectorAll("[data-tagmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        filterState.tagMode = btn.getAttribute("data-tagmode");
        document.querySelectorAll("[data-tagmode]").forEach((b) => b.classList.toggle("is-active", b === btn));
        applyFilters();
      });
    });

    // Selected tag removal
    $("selected-tags").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rmtag]");
      if (!btn) return;
      toggleTag(Number(btn.getAttribute("data-rmtag")));
    });

    // Exclude input (debounced)
    let exTimer = null;
    $("exclude-input").addEventListener("input", (e) => {
      clearTimeout(exTimer);
      exTimer = setTimeout(() => {
        filterState.exclude = e.target.value;
        applyFilters();
      }, 180);
    });

    // Mode 1: Animation buttons
    document.querySelectorAll(".anim-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-anim") === currentAnim);
      btn.addEventListener("click", () => {
        currentAnim = btn.getAttribute("data-anim");
        saveLS(LS_ANIM, currentAnim);
        document.querySelectorAll(".anim-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      });
    });
    $("btn-kocok").addEventListener("click", runGachaRoll);

    // Mode 3: Mystery
    $("btn-deal-mystery").addEventListener("click", dealMysteryCards);
    $("mystery-grid").addEventListener("click", (e) => {
      const front = e.target.closest("[data-flip]");
      if (!front) return;
      const idx = Number(front.getAttribute("data-flip"));
      if (!mysteryCards[idx] || mysteryCards[idx].flipped) return;
      mysteryCards[idx].flipped = true;
      const wrap = $("mystery-grid").querySelector('[data-midx="' + idx + '"]');
      if (wrap) wrap.classList.add("is-flipped");
      addHistory(mysteryCards[idx].book[0]);
    });

    // Delegated detail / wishlist / remove clicks
    document.addEventListener("click", (e) => {
      const det = e.target.closest("[data-detail]");
      if (det) {
        openDetail(det.getAttribute("data-detail"));
        return;
      }
    });

    document.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("h3[data-detail]")) {
        e.preventDefault();
        openDetail(e.target.getAttribute("data-detail"));
      }
    });

    // Detail dialog close
    const detDlg = $("detail-dialog");
    $("dlg-close").addEventListener("click", () => detDlg.close());
    detDlg.addEventListener("click", (e) => {
      if (e.target === detDlg) detDlg.close();
    });
  }

  // ---- Boot & Data Loader ----
  const catalogChunks = new Map();
  async function init() {
    bindEvents();
    await loadData();
  }
  async function loadData() {
    try {
      if (!META) META = await fetchJSONRetry("data/meta.json");

      $("hero-total").textContent = fmt(META.n);
      $("cnt-all").textContent = fmt(META.n);
      $("cnt-52").textContent = fmt(META.n52);
      $("cnt-jj").textContent = fmt(META.njj);
      $("foot-updated").textContent = "Diperbarui " + META.updated;

      const chunks = META.chunks || [];
      let done = 0;
      const results = new Array(chunks.length);
      let cursor = 0;
      let failed = false;

      await Promise.all(
        Array.from({ length: Math.min(6, chunks.length) }, async () => {
          while (!failed && cursor < chunks.length) {
            const i = cursor++;
            const url = chunks[i] + "?v=" + encodeURIComponent(META.v || "1");
            try {
              if (!catalogChunks.has(url)) catalogChunks.set(url, await fetchJSONRetry(url));
              results[i] = catalogChunks.get(url);
            } catch (err) {
              failed = true;
              throw err;
            }
            done++;
            if (!failed) $("load-text").textContent = "Memuat katalog… (" + done + "/" + chunks.length + ")";
          }
        })
      );

      ALL = results.flat();
      BY_ID = new Map(ALL.map((b) => [b[0], b]));
      READY = true;
      catalogChunks.clear();

      $("load-banner").hidden = true;
      const spinner = $("load-banner").querySelector(".spinner");
      if (spinner) { spinner.hidden = false; spinner.style.display = ""; }

      populateFilterControls();
      applyFilters();
      syncWishButtons();
      renderDailyPick();
      renderSimpananLists();
    } catch (err) {
      const spinner = $("load-banner").querySelector(".spinner");
      $("load-banner").hidden = false;
      if (spinner) { spinner.hidden = true; spinner.style.display = "none"; }
      $("load-text").textContent = "Gagal memuat. Periksa koneksi.";
      if (READY) {
        showLoadError($("load-text"), () => location.reload());
      } else {
        showLoadError($("load-text"), () => {
          if (spinner) { spinner.hidden = false; spinner.style.display = ""; }
          loadData();
        });
      }
    }
  }

  init();
})();
