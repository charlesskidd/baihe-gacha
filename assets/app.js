(function () {
  "use strict";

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
  let bracketSize = 8;
  let tourney = null;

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
    if (currentMode === "simpanan") renderSimpananLists();
  }

  function syncWishButtons() {
    const badge = $("wish-badge");
    if (badge) {
      badge.textContent = String(wishlist.length);
      badge.hidden = wishlist.length === 0;
    }
    document.querySelectorAll("[data-wish]").forEach((btn) => {
      const id = btn.getAttribute("data-wish");
      const saved = isSaved(id);
      btn.classList.toggle("is-saved", saved);
      btn.textContent = saved ? "✓ Tersimpan" : "+ Mau Dibaca";
    });
  }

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
    const btnTourney = $("btn-start-tourney");
    if (btnTourney) btnTourney.disabled = !READY || POOL.length < 2;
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
        tagSuggest.innerHTML = '<div style="padding:8px 10px;font-size:12.5px;color:#5d6772">Tidak ada tag cocok.</div>';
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
    const readLabel = b[1] === 0 ? "Baca di 52shuku ↗" : "Baca di JJWXC ↗";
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
      '<p class="result-author">oleh ' + esc(b[4]) + "</p>" +
      (tags.length ? '<div class="tag-row">' + tags.map((t) => '<span class="tag-chip">' + esc(t) + "</span>").join("") + "</div>" : "") +
      "</div></div>" +
      (b[11] ? '<p class="result-teaser">' + esc(b[11]) + "</p>" : "") +
      '<div class="result-actions">' +
      '<button type="button" class="btn-outline" data-detail="' + esc(b[0]) + '">Lihat Sinopsis Lengkap</button>' +
      (opts.showReroll ? '<button type="button" class="btn-primary" id="btn-kocok-lagi">🎲 Kocok Lagi</button>' : "") +
      '<button type="button" class="btn-outline' + (saved ? " is-saved" : "") + '" data-wish="' + esc(b[0]) + '">' +
      (saved ? "✓ Tersimpan" : "+ Mau Dibaca") + "</button>" +
      '<a class="btn-outline" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">' + readLabel + "</a>" +
      "</div></article>"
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
      const again = $("btn-kocok-lagi");
      if (again) again.addEventListener("click", runGachaRoll);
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
      const spineColors = ["#8b3358", "#255c56", "#3c4d7a", "#8a5634", "#5d4478", "#355d6e", "#7a4146", "#4b6144", "#6e2c4b"];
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

  // ---- MODE 2: TURNAMEN BUKU ----
  function roundLabel(participants) {
    if (participants <= 2) return "Final";
    if (participants <= 4) return "Semifinal";
    if (participants <= 8) return "Perempat Final";
    return "Babak 16 Besar";
  }

  function startTournament() {
    if (!READY || POOL.length < 2) return;
    let size = bracketSize;
    if (POOL.length < size) {
      size = POOL.length >= 8 ? 8 : (POOL.length >= 4 ? 4 : 2);
    }
    const entrants = sampleUnique(POOL, size);
    tourney = {
      totalSize: size,
      currentRound: entrants,
      nextRound: [],
      matchIdx: 0,
      completedMatches: 0,
      totalMatches: size - 1,
      runnerUp: null,
    };
    $("tourney-setup").hidden = true;
    $("tourney-arena").hidden = false;
    renderTourneyMatch();
  }

  function renderTourneyMatch() {
    const arena = $("tourney-arena");
    if (!tourney) return;

    const a = tourney.currentRound[tourney.matchIdx * 2];
    const b = tourney.currentRound[tourney.matchIdx * 2 + 1];
    const matchesInRound = tourney.currentRound.length / 2;
    const pct = Math.round((tourney.completedMatches / tourney.totalMatches) * 100);

    const cardMarkup = (book, slot) => {
      const tags = tagNames(book).slice(0, 4);
      return (
        '<div class="duel-card">' +
        '<div><div class="duel-top">' +
        coverHTML(book) +
        '<div class="result-info">' +
        '<div class="result-badges">' +
        '<span class="src-badge ' + srcClass(book) + '">' + esc(srcName(book)) + "</span>" +
        (book[5] ? '<span class="meta-pill">' + fmt(book[5]) + " hal.</span>" : "") +
        "</div>" +
        '<h3 class="result-title" style="font-size:15px">' + esc(book[2]) + "</h3>" +
        '<p class="result-author" style="margin-bottom:4px">' + esc(book[4]) + "</p>" +
        "</div></div>" +
        (tags.length ? '<div class="tag-row" style="margin-top:8px">' + tags.map((t) => '<span class="tag-chip">' + esc(t) + "</span>").join("") + "</div>" : "") +
        (book[11] ? '<p class="result-teaser" style="font-size:12.5px">' + esc(book[11]) + "</p>" : "") +
        "</div>" +
        '<div class="duel-btns">' +
        '<button type="button" class="btn-outline btn-sm" data-detail="' + esc(book[0]) + '">Sinopsis</button>' +
        '<button type="button" class="btn-primary" data-pick-duel="' + slot + '">Pilih Ini</button>' +
        "</div></div>"
      );
    };

    arena.innerHTML =
      '<div class="t-progress-head">' +
      '<span class="t-round-pill">' + esc(roundLabel(tourney.currentRound.length)) +
      " · Laga " + (tourney.matchIdx + 1) + "/" + matchesInRound + "</span>" +
      '<button type="button" class="btn-ghost btn-sm" id="btn-abort-tourney">Ganti Bagan</button>' +
      "</div>" +
      '<div class="t-bar"><div class="t-bar-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="duel-grid">' +
      cardMarkup(a, 0) +
      '<div class="vs-divider" aria-hidden="true">VS</div>' +
      cardMarkup(b, 1) +
      "</div>";

    $("btn-abort-tourney").addEventListener("click", () => {
      tourney = null;
      $("tourney-arena").hidden = true;
      $("tourney-setup").hidden = false;
    });

    arena.querySelectorAll("[data-pick-duel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = Number(btn.getAttribute("data-pick-duel"));
        const winner = slot === 0 ? a : b;
        const loser = slot === 0 ? b : a;
        tourney.nextRound.push(winner);
        tourney.completedMatches++;
        tourney.matchIdx++;

        if (tourney.matchIdx >= matchesInRound) {
          if (tourney.nextRound.length === 1) {
            tourney.runnerUp = loser;
            renderTourneyChampion(winner, loser);
            return;
          }
          tourney.currentRound = tourney.nextRound;
          tourney.nextRound = [];
          tourney.matchIdx = 0;
        }
        renderTourneyMatch();
      });
    });
  }

  function renderTourneyChampion(champ, runnerUp) {
    addHistory(champ[0]);
    const arena = $("tourney-arena");
    arena.innerHTML =
      '<div class="champ-banner">' +
      '<div style="font-size:28px;line-height:1">🏆</div>' +
      "<h3>Juara Bacaan!</h3>" +
      (runnerUp ? "<p>Mengalahkan <strong>" + esc(runnerUp[2]) + "</strong> di babak final.</p>" : "") +
      "</div>" +
      renderFullBookCard(champ) +
      '<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">' +
      '<button type="button" class="btn-primary" id="btn-tourney-again" style="flex:1">🏆 Main Lagi</button>' +
      "</div>";

    $("btn-tourney-again").addEventListener("click", () => {
      tourney = null;
      $("tourney-arena").hidden = true;
      $("tourney-setup").hidden = false;
    });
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
          '<h3 class="m-back-title">' + esc(b[2]) + "</h3>" +
          '<p class="muted small">' + esc(b[4]) + "</p>" +
          '<p class="muted small" style="margin-top:2px">' + (b[5] ? fmt(b[5]) + " hal. · " : "") + esc(genreName(b)) + "</p>" +
          "</div></div>" +
          "</div>" +
          '<div class="m-back-actions">' +
          '<button type="button" class="btn-outline btn-sm" data-detail="' + esc(b[0]) + '">Sinopsis</button>' +
          '<button type="button" class="btn-outline btn-sm' + (saved ? " is-saved" : "") + '" data-wish="' + esc(b[0]) + '">' +
          (saved ? "✓ Tersimpan" : "+ Mau Dibaca") + "</button>" +
          '<a class="btn-primary btn-sm" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">' + readLbl + "</a>" +
          "</div></div>" +
          "</div></div>"
        );
      })
      .join("");
  }

  // ---- MODE 4: HARI INI & SIMPANAN ----
  function renderDailyPick() {
    if (!READY || !ALL.length) return;
    $("daily-date-label").textContent = formatJakartaDatePretty();
    const dayKey = getJakartaDateKey();
    const subset =
      dailySrc === "52" ? ALL.filter((b) => b[1] === 0)
        : dailySrc === "jj" ? ALL.filter((b) => b[1] === 1)
          : ALL;
    if (!subset.length) return;
    const rng = seededRng("baihe-gacha-daily:" + dayKey + ":" + dailySrc);
    const pick = subset[Math.floor(rng() * subset.length)];
    $("daily-card").innerHTML = renderFullBookCard(pick);
  }

  function renderCompactItem(b, opts = {}) {
    const readLbl = b[1] === 0 ? "52shuku ↗" : "JJWXC ↗";
    const saved = isSaved(b[0]);
    return (
      '<div class="saved-item">' +
      coverHTML(b) +
      '<div class="saved-body">' +
      '<p class="saved-title">' + esc(b[2]) + "</p>" +
      '<div class="saved-sub"><span class="src-badge ' + srcClass(b) + '" style="font-size:10px;padding:1px 6px">' +
      esc(srcName(b)) + "</span> · " + esc(b[4]) + (b[5] ? " · " + fmt(b[5]) + " hal." : "") + "</div>" +
      "</div>" +
      '<div class="saved-actions">' +
      '<button type="button" class="btn-outline btn-sm" data-detail="' + esc(b[0]) + '">Sinopsis</button>' +
      (opts.showSave ? '<button type="button" class="btn-outline btn-sm' + (saved ? " is-saved" : "") + '" data-wish="' + esc(b[0]) + '">' + (saved ? "✓ Tersimpan" : "+ Simpan") + "</button>" : "") +
      '<a class="btn-outline btn-sm" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">' + readLbl + "</a>" +
      (opts.showRemove ? '<button type="button" class="btn-ghost btn-sm" data-rmwish="' + esc(b[0]) + '" aria-label="Hapus dari daftar">Hapus</button>' : "") +
      "</div></div>"
    );
  }

  function renderSimpananLists() {
    if (!READY) return;

    // Wishlist
    const wishBooks = wishlist.map((id) => BY_ID.get(id)).filter(Boolean);
    $("wish-count").textContent = String(wishBooks.length);
    const filteredWish =
      wishFilter === "52" ? wishBooks.filter((b) => b[1] === 0)
        : wishFilter === "jj" ? wishBooks.filter((b) => b[1] === 1)
          : wishBooks;
    $("wish-list").innerHTML = filteredWish.length
      ? filteredWish.map((b) => renderCompactItem(b, { showRemove: true })).join("")
      : '<div class="empty-box">Belum ada novel di daftar Mau Dibaca. Ketuk <strong>+ Mau Dibaca</strong> saat main untuk menyimpan!</div>';

    // History
    const histBooks = historyList.map((id) => BY_ID.get(id)).filter(Boolean);
    $("hist-count").textContent = String(histBooks.length);
    $("btn-clear-hist").hidden = histBooks.length === 0;
    $("hist-list").innerHTML = histBooks.length
      ? histBooks.map((b) => renderCompactItem(b, { showSave: true })).join("")
      : '<div class="empty-box">Riwayat kocokan masih kosong.</div>';
  }

  // ---- Novel Detail Modal (Lazy Synopsis) ----
  async function loadSynopsis(b) {
    const sh = b[12];
    const key = String(sh).padStart(2, "0");
    if (!synCache.has(key)) {
      const url = "data/syn-" + key + ".json?v=" + encodeURIComponent(META.v || "1");
      synCache.set(
        key,
        fetch(url).then((r) => {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.json();
        })
      );
    }
    const shard = await synCache.get(key);
    return shard[b[0]] || "";
  }

  async function openDetail(id) {
    const b = BY_ID.get(id);
    if (!b) return;
    const dlg = $("detail-dialog");
    const tags = tagNames(b);
    const saved = isSaved(b[0]);
    const readLabel = b[1] === 0 ? "Baca di 52shuku ↗" : "Baca di JJWXC ↗";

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
      '<div class="result-actions">' +
      '<button type="button" class="btn-outline' + (saved ? " is-saved" : "") + '" data-wish="' + esc(b[0]) + '">' +
      (saved ? "✓ Tersimpan" : "+ Mau Dibaca") + "</button>" +
      '<a class="btn-primary" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">' + readLabel + "</a>" +
      "</div>";

    if (!dlg.open) dlg.showModal();

    try {
      const fullSyn = await loadSynopsis(b);
      const synEl = $("dlg-syn");
      if (synEl) synEl.textContent = fullSyn || b[11] || "Sinopsis tidak tersedia.";
    } catch {
      const synEl = $("dlg-syn");
      if (synEl) synEl.textContent = b[11] || "Gagal memuat sinopsis lengkap.";
    }
  }

  // ---- Mode Switcher ----
  function switchMode(mode) {
    currentMode = mode;
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      const active = tab.getAttribute("data-mode") === mode;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    ["gacha", "turnamen", "misteri", "simpanan"].forEach((m) => {
      const panel = $("panel-" + m);
      if (panel) panel.hidden = m !== mode;
    });
    if (mode === "misteri" && READY && mysteryCards.length === 0) {
      dealMysteryCards();
    }
    if (mode === "simpanan" && READY) {
      renderDailyPick();
      renderSimpananLists();
    }
  }

  // ---- Event Wiring ----
  function bindEvents() {
    document.addEventListener("error", (e) => {
      const t = e.target;
      if (t && t.tagName === "IMG" && t.classList.contains("cv-img")) {
        if (t.parentElement) t.parentElement.classList.remove("has-img");
        t.remove();
      }
    }, true);

    // Tabs
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchMode(tab.getAttribute("data-mode")));
    });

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

    // Mode 2: Tournament
    document.querySelectorAll("[data-bracket]").forEach((btn) => {
      btn.addEventListener("click", () => {
        bracketSize = Number(btn.getAttribute("data-bracket"));
        document.querySelectorAll("[data-bracket]").forEach((b) => b.classList.toggle("is-active", b === btn));
      });
    });
    $("btn-start-tourney").addEventListener("click", startTournament);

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

    // Mode 4: Daily & Saved
    $("daily-src-pills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-dsrc]");
      if (!btn) return;
      dailySrc = btn.getAttribute("data-dsrc");
      $("daily-src-pills").querySelectorAll(".mini-pill").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderDailyPick();
    });
    $("wish-filter-pills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-wsrc]");
      if (!btn) return;
      wishFilter = btn.getAttribute("data-wsrc");
      $("wish-filter-pills").querySelectorAll(".mini-pill").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderSimpananLists();
    });
    $("btn-clear-hist").addEventListener("click", () => {
      historyList = [];
      saveLSJson(LS_HIST, historyList);
      renderSimpananLists();
    });

    // Delegated detail / wishlist / remove clicks
    document.addEventListener("click", (e) => {
      const det = e.target.closest("[data-detail]");
      if (det) {
        openDetail(det.getAttribute("data-detail"));
        return;
      }
      const w = e.target.closest("[data-wish]");
      if (w) {
        toggleWishlist(w.getAttribute("data-wish"));
        return;
      }
      const rm = e.target.closest("[data-rmwish]");
      if (rm) {
        toggleWishlist(rm.getAttribute("data-rmwish"));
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
  async function init() {
    bindEvents();
    try {
      const metaRes = await fetch("data/meta.json");
      if (!metaRes.ok) throw new Error("meta.json HTTP " + metaRes.status);
      META = await metaRes.json();

      $("hero-total").textContent = fmt(META.n);
      $("cnt-all").textContent = fmt(META.n);
      $("cnt-52").textContent = fmt(META.n52);
      $("cnt-jj").textContent = fmt(META.njj);
      $("foot-updated").textContent = "Diperbarui " + META.updated;

      const chunks = META.chunks || [];
      let done = 0;
      const results = new Array(chunks.length);
      let cursor = 0;

      await Promise.all(
        Array.from({ length: Math.min(6, chunks.length) }, async () => {
          while (cursor < chunks.length) {
            const i = cursor++;
            const r = await fetch(chunks[i] + "?v=" + encodeURIComponent(META.v || "1"));
            if (!r.ok) throw new Error(chunks[i] + " HTTP " + r.status);
            results[i] = await r.json();
            done++;
            $("load-text").textContent = "Memuat katalog… (" + done + "/" + chunks.length + ")";
          }
        })
      );

      ALL = results.flat();
      BY_ID = new Map(ALL.map((b) => [b[0], b]));
      READY = true;

      $("load-banner").hidden = true;
      $("head-stat").textContent = fmt(ALL.length) + " novel";

      populateFilterControls();
      applyFilters();
      syncWishButtons();
      renderDailyPick();
      renderSimpananLists();
    } catch (err) {
      $("load-text").textContent = "Gagal memuat katalog: " + (err && err.message ? err.message : err);
    }
  }

  init();
})();
