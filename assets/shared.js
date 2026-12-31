(() => {
  "use strict";

  const LS_THEME = "baihe_gacha_theme";
  const LS_WISH = "baihe_gacha_wish_v1";
  const LS_HIST = "baihe_gacha_hist_v1";

  const THEMES = ["light", "dim", "dark"];
  const THEME_LABELS = { light: "Terang", dim: "Redup", dark: "Gelap" };
  const THEME_COLORS = { light: "#ffffff", dim: "#15202b", dark: "#000000" };

  let META = null;
  let ALL = [];
  let BY_ID = new Map();
  let READY = false;
  let catalogPromise = null;
  const SYN_CACHE = new Map();

  let wishlist = loadLSJson(LS_WISH, []);
  let historyList = loadLSJson(LS_HIST, []);
  let wishFilterSrc = "all";
  let dailySrc = "all";

  const $ = (id) => document.getElementById(id);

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

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("id-ID");
  }

  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function hashStr(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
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

  function renderBookCard(b, opts = {}) {
    const tags = tagNames(b);
    const maxTags = opts.maxTags || 6;
    const saved = isSaved(b[0]);
    const readLabel = b[1] === 0 ? "Baca di 52shuku ↗" : "Baca di JJWXC ↗";
    const extraBadge = opts.extraBadge || "";
    const reasonHTML = opts.reasonHTML || "";
    const authorHref = "penulis.html?q=" + encodeURIComponent(b[4]);

    return (
      '<article class="result-card' + (opts.compact ? " is-compact" : "") + '">' +
      coverHTML(b, opts.coverClass || "") +
      '<div class="result-info">' +
      '<div class="result-badges">' +
      extraBadge +
      '<span class="src-badge ' + srcClass(b) + '">' + esc(srcName(b)) + "</span>" +
      (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + " hal.</span>" : "") +
      '<span class="meta-pill">' + esc(statusName(b)) + "</span>" +
      '<span class="meta-pill">' + esc(genreName(b)) + "</span>" +
      "</div>" +
      '<h3 class="result-title">' + esc(b[2]) + "</h3>" +
      (b[3] ? '<p class="result-orig">' + esc(b[3]) + "</p>" : "") +
      '<p class="result-author">oleh <a class="author-inline-link" href="' + authorHref + '">' + esc(b[4]) + "</a></p>" +
      reasonHTML +
      (tags.length
        ? '<div class="tag-row">' +
          tags.slice(0, maxTags).map((t) => '<span class="tag-chip">' + esc(t) + "</span>").join("") +
          (tags.length > maxTags ? '<span class="tag-chip">+' + (tags.length - maxTags) + "</span>" : "") +
          "</div>"
        : "") +
      (b[11] ? '<p class="result-teaser">' + esc(b[11]) + "</p>" : "") +
      '<div class="result-actions">' +
      '<button type="button" class="btn-outline" data-detail="' + esc(b[0]) + '">Lihat Detail</button>' +
      '<button type="button" class="btn-outline' + (saved ? " is-saved" : "") + '" data-wish="' + esc(b[0]) + '">' +
      (saved ? "✓ Tersimpan" : "+ Mau Dibaca") + "</button>" +
      '<a class="btn-primary" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">' + readLabel + "</a>" +
      "</div>" +
      "</div></article>"
    );
  }

  function applyTheme(t) {
    if (!THEMES.includes(t)) t = "light";
    document.documentElement.setAttribute("data-theme", t);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLORS[t]);
    const lbl = $("theme-label");
    if (lbl) lbl.textContent = THEME_LABELS[t];
    try { localStorage.setItem(LS_THEME, t); } catch {}
  }

  function initTheme() {
    let cur = "light";
    try {
      const saved = localStorage.getItem(LS_THEME);
      if (THEMES.includes(saved)) cur = saved;
    } catch {}
    applyTheme(cur);
    const btn = $("theme-toggle");
    if (btn) {
      btn.addEventListener("click", () => {
        const now = document.documentElement.getAttribute("data-theme") || "light";
        const next = THEMES[(THEMES.indexOf(now) + 1) % THEMES.length];
        applyTheme(next);
      });
    }
  }

  function updateSavedHeader() {
    const btn = $("saved-header-btn");
    if (!btn) return;
    btn.textContent = "♥ Simpanan (" + wishlist.length + ")";
    btn.disabled = !READY;
  }

  function syncWishButtons() {
    updateSavedHeader();
    document.querySelectorAll("[data-jsave]").forEach((btn) => {
      const saved = isSaved(btn.getAttribute("data-jsave"));
      btn.classList.toggle("is-saved", saved);
      btn.setAttribute("aria-pressed", saved ? "true" : "false");
      btn.textContent = saved ? "✓ Tersimpan" : "♥ Simpan";
    });
    document.querySelectorAll("[data-wish]").forEach((btn) => {
      const id = btn.getAttribute("data-wish");
      const saved = isSaved(id);
      btn.classList.toggle("is-saved", saved);
      btn.textContent = saved ? "✓ Tersimpan" : "+ Mau Dibaca";
    });
  }

  function toggleWishlist(id) {
    const idx = wishlist.indexOf(id);
    if (idx === -1) wishlist.unshift(id);
    else wishlist.splice(idx, 1);
    saveLSJson(LS_WISH, wishlist);
    syncWishButtons();
    if ($("saved-drawer") && $("saved-drawer").open) renderSimpananLists();
  }

  async function loadMeta() {
    if (META) return META;
    const res = await fetch("data/meta.json");
    META = await res.json();
    const footUpd = $("foot-updated");
    if (footUpd && META.updated) footUpd.textContent = "Diperbarui " + META.updated;
    return META;
  }

  function loadCatalog() {
    if (catalogPromise) return catalogPromise;
    catalogPromise = (async () => {
      await loadMeta();
      const ver = META.v ? "?v=" + encodeURIComponent(META.v) : "";
      const chunks = await Promise.all(
        META.chunks.map((c) => fetch(c + ver).then((r) => r.json()))
      );
      ALL = [];
      BY_ID = new Map();
      for (const ch of chunks) {
        for (const row of ch) {
          ALL.push(row);
          BY_ID.set(row[0], row);
        }
      }
      READY = true;
      syncWishButtons();
      return { META, ALL, BY_ID };
    })();
    return catalogPromise;
  }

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
    const sh = b[12];
    if (!SYN_CACHE.has(sh)) {
      const fname = "data/syn-" + String(sh).padStart(2, "0") + ".json" + (META && META.v ? "?v=" + encodeURIComponent(META.v) : "");
      const promise = fetch(fname).then((r) => {
        if (!r.ok) throw new Error("Sinopsis gagal dimuat");
        return r.json();
      }).catch((err) => {
        SYN_CACHE.delete(sh);
        throw err;
      });
      SYN_CACHE.set(sh, promise);
    }
    return (await SYN_CACHE.get(sh) || {})[b[0]] || "";
  }

  function dialogReaderLink(b) {
    var raw = String(b[9] || "");
    var id = /^jj:(\d+)$/.exec(String(b[0] || ""));
    if (id) return "https://m.jjwxc.net/book2/" + id[1] + "/1";
    var jj = /jjwxc\.net\/(?:book2\/|onebook\.php\?novelid=)(\d+)/i.exec(raw);
    return jj ? "https://m.jjwxc.net/book2/" + jj[1] + "/1" : raw;
  }

  function dialogAtlasQuery(raw) {
    var s = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim();
    if (!s || /^(tidak tercatat|penulis tidak tercatat|penulis tidak diketahui|anonim|anonymous|unknown|-|—)$/i.test(s)) return "";
    var m = s.match(/[（(]([^()（）]*[\u3400-\u9fff][^()（）]*)[)）]/);
    if (m) return m[1].replace(/\s+/g, "");
    var dup = s.match(/^(.*?)\s*[（(]([^()（）]+)[)）]\s*$/);
    if (dup && dup[1].toLowerCase() === dup[2].toLowerCase()) return dup[1].trim();
    return s;
  }

  function dialogExtraActions(b) {
    var url = dialogReaderLink(b);
    var q = dialogAtlasQuery(b[4]);
    return (url ? '<button type="button" class="btn-outline" data-dlg-copy="' + esc(url) + '">Salin Tautan</button>' : "") +
      (q ? '<a class="btn-outline" href="penulis.html?q=' + encodeURIComponent(q) + '&amp;exact=1">Atlas Penulis</a>' : "");
  }

  var dialogToastTimer = null;
  function dialogToast(msg) {
    var dlg = $("detail-dialog");
    if (!dlg) return;
    var t = $("dlg-copy-toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "dlg-copy-toast";
      t.className = "dlg-copy-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      dlg.appendChild(t);
    }
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(dialogToastTimer);
    dialogToastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }

  document.addEventListener("click", async function (e) {
    var btn = e.target.closest && e.target.closest("[data-dlg-copy]");
    if (!btn) return;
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
      ($("detail-dialog") || document.body).appendChild(ta);
      ta.select();
      try { ok = document.execCommand("copy"); } catch (ignored) {}
      ta.remove();
      btn.focus({ preventScroll: true });
    }
    dialogToast(ok ? "Tautan disalin" : "Gagal menyalin tautan");
  });

  async function openDetail(id) {
    if (!READY) await loadCatalog();
    const b = BY_ID.get(id);
    if (!b) return;
    const dlg = $("detail-dialog");
    if (!dlg) return;
    const tags = tagNames(b);
    const saved = isSaved(b[0]);
    const readLabel = b[1] === 0 ? "Baca di 52shuku ↗" : "Baca di JJWXC ↗";
    const authorHref = "penulis.html?q=" + encodeURIComponent(b[4]);
    const twinHref = "kembaran.html?id=" + encodeURIComponent(b[0]);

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
      '<p class="result-author">oleh <a class="author-inline-link" href="' + authorHref + '">' + esc(b[4]) + "</a></p>" +
      "</div></div>" +
      (tags.length ? '<div class="tag-row">' + tags.map((t) => '<span class="tag-chip">' + esc(t) + "</span>").join("") + "</div>" : "") +
      '<div class="dlg-syn" id="dlg-syn">Memuat sinopsis lengkap…</div>' +
      '<div class="result-actions">' +
      '<button type="button" class="btn-outline' + (saved ? " is-saved" : "") + '" data-wish="' + esc(b[0]) + '">' +
      (saved ? "✓ Tersimpan" : "+ Mau Dibaca") + "</button>" +
      '<a class="btn-outline" href="' + twinHref + '">Cari Kembaran</a>' +
      '<a class="btn-primary" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">' + readLabel + "</a>" +
      dialogExtraActions(b) +
      "</div>";

    if (!dlg.open) dlg.showModal();

    try {
      const fullSyn = await loadSynopsis(b);
      const synEl = $("dlg-syn");
      if (synEl) synEl.innerHTML = synHTML(fullSyn || b[11] || "Sinopsis tidak tersedia.");
    } catch {
      const synEl = $("dlg-syn");
      if (synEl) synEl.innerHTML = synHTML(b[11] || "Gagal memuat sinopsis lengkap.");
    }
  }

  function renderDaily() {
    const slot = $("daily-card");
    const lbl = $("daily-date-label");
    if (!slot || !READY) return;
    if (lbl) lbl.textContent = formatJakartaDatePretty();
    const list = dailySrc === "52" ? ALL.filter((b) => b[1] === 0)
      : dailySrc === "jj" ? ALL.filter((b) => b[1] === 1) : ALL;
    if (!list.length) {
      slot.innerHTML = '<div class="empty-box">Belum ada data.</div>';
      return;
    }
    const idx = hashStr(getJakartaDateKey() + ":" + dailySrc) % list.length;
    slot.innerHTML = renderBookCard(list[idx]);
  }

  function renderSimpananLists() {
    if (!READY) return;
    const wishEl = $("wish-list");
    const histEl = $("hist-list");
    const wishCount = $("wish-count");
    const histCount = $("hist-count");
    const clearBtn = $("btn-clear-hist");

    const wItems = wishlist
      .map((id) => BY_ID.get(id))
      .filter((b) => b && (wishFilterSrc === "all" || (wishFilterSrc === "52" ? b[1] === 0 : b[1] === 1)));
    if (wishCount) wishCount.textContent = String(wishlist.length);
    if (wishEl) {
      wishEl.innerHTML = wItems.length
        ? wItems.map((b) =>
            '<div class="saved-item">' +
            coverHTML(b, "cv-xs") +
            '<div class="saved-meta">' +
            '<div class="result-badges"><span class="src-badge ' + srcClass(b) + '">' + esc(srcName(b)) + "</span>" +
            (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + " hal.</span>" : "") + "</div>" +
            '<div class="saved-title">' + esc(b[2]) + "</div>" +
            '<div class="saved-sub">' + esc(b[4]) + "</div>" +
            '<div class="saved-acts">' +
            '<button type="button" class="btn-outline btn-xs" data-detail="' + esc(b[0]) + '">Detail</button>' +
            '<a class="btn-primary btn-xs" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">Baca ↗</a>' +
            '<button type="button" class="btn-ghost btn-xs" data-wish="' + esc(b[0]) + '">Hapus</button>' +
            "</div></div></div>"
          ).join("")
        : '<div class="empty-box">Belum ada novel di daftar Mau Dibaca.</div>';
    }

    const hItems = historyList.map((id) => BY_ID.get(id)).filter(Boolean);
    if (histCount) histCount.textContent = String(hItems.length);
    if (clearBtn) clearBtn.hidden = hItems.length === 0;
    if (histEl) {
      histEl.innerHTML = hItems.length
        ? hItems.map((b) =>
            '<div class="saved-item">' +
            coverHTML(b, "cv-xs") +
            '<div class="saved-meta">' +
            '<div class="result-badges"><span class="src-badge ' + srcClass(b) + '">' + esc(srcName(b)) + "</span>" +
            (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + " hal.</span>" : "") + "</div>" +
            '<div class="saved-title">' + esc(b[2]) + "</div>" +
            '<div class="saved-sub">' + esc(b[4]) + "</div>" +
            '<div class="saved-acts">' +
            '<button type="button" class="btn-outline btn-xs" data-detail="' + esc(b[0]) + '">Detail</button>' +
            '<a class="btn-primary btn-xs" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">Baca ↗</a>' +
            "</div></div></div>"
          ).join("")
        : '<div class="empty-box">Belum ada riwayat kocokan.</div>';
    }
  }

  function setupBackupUI() {
    const expBtn = $("btn-wish-export");
    const impBtn = $("btn-wish-import");
    const msgEl = $("wish-backup-msg");
    const flash = (txt) => {
      if (!msgEl) return;
      msgEl.textContent = txt;
      msgEl.hidden = false;
      clearTimeout(msgEl._t);
      msgEl._t = setTimeout(() => { msgEl.hidden = true; }, 3500);
    };
    if (expBtn) {
      expBtn.addEventListener("click", async () => {
        if (!wishlist.length) { flash("Daftar Mau Dibaca masih kosong."); return; }
        const code = wishlist.join(",");
        try {
          await navigator.clipboard.writeText(code);
          flash("Kode simpanan (" + wishlist.length + " novel) disalin!");
        } catch {
          window.prompt("Salin kode simpanan ini:", code);
        }
      });
    }
    if (impBtn) {
      impBtn.addEventListener("click", () => {
        const raw = window.prompt("Tempel kode simpanan yang pernah kamu salin:");
        if (!raw) return;
        const ids = raw.split(/[\s,;]+/).map((s) => s.trim()).filter((id) => BY_ID.has(id));
        if (!ids.length) { flash("Tidak ada ID novel yang dikenali."); return; }
        let added = 0;
        for (const id of ids) {
          if (!wishlist.includes(id)) { wishlist.unshift(id); added++; }
        }
        saveLSJson(LS_WISH, wishlist);
        syncWishButtons();
        renderSimpananLists();
        flash(added ? added + " novel berhasil ditambahkan!" : "Semua novel sudah ada di simpanan.");
      });
    }
  }

  function parseUrlOrIdToBook(query) {
    const q = String(query || "").trim();
    if (!q || !READY) return null;
    if (BY_ID.has(q)) return BY_ID.get(q);
    // JJWXC URL or numeric ID
    const mJJ = q.match(/(?:book2\/|novelid=)(\d{4,10})/i) || (/^\d{5,10}$/.test(q) ? [q, q] : null);
    if (mJJ) {
      const hit = BY_ID.get("jj:" + mJJ[1]);
      if (hit) return hit;
    }
    // 52shuku URL
    if (/52shuku/i.test(q)) {
      const clean = q.replace(/^https?:\/\/(www\.|m\.)?/i, "").replace(/\/+$/, "").toLowerCase();
      const hit = ALL.find((b) => b[1] === 0 && (b[9] || "").toLowerCase().includes(clean));
      if (hit) return hit;
    }
    return null;
  }

  function initShell() {
    initTheme();
    updateSavedHeader();

    const savedBtn = $("saved-header-btn");
    const savedDlg = $("saved-drawer");
    const savedClose = $("saved-close");
    if (savedBtn && savedDlg) {
      savedBtn.addEventListener("click", async () => {
        if (!READY) await loadCatalog();
        renderSimpananLists();
        renderDaily();
        if (!savedDlg.open) savedDlg.showModal();
      });
    }
    if (savedClose && savedDlg) {
      savedClose.addEventListener("click", () => savedDlg.close());
      savedDlg.addEventListener("click", (e) => { if (e.target === savedDlg) savedDlg.close(); });
    }

    const wishPills = $("wish-filter-pills");
    if (wishPills) {
      wishPills.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-wsrc]");
        if (!btn) return;
        wishFilterSrc = btn.getAttribute("data-wsrc");
        wishPills.querySelectorAll("[data-wsrc]").forEach((x) => x.classList.toggle("is-active", x === btn));
        renderSimpananLists();
      });
    }

    const dailyPills = $("daily-src-pills");
    if (dailyPills) {
      dailyPills.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-dsrc]");
        if (!btn) return;
        dailySrc = btn.getAttribute("data-dsrc");
        dailyPills.querySelectorAll("[data-dsrc]").forEach((x) => x.classList.toggle("is-active", x === btn));
        renderDaily();
      });
    }

    const clearHist = $("btn-clear-hist");
    if (clearHist) {
      clearHist.addEventListener("click", () => {
        historyList = [];
        saveLSJson(LS_HIST, historyList);
        renderSimpananLists();
      });
    }

    const detDlg = $("detail-dialog");
    const detClose = $("dlg-close");
    if (detClose && detDlg) {
      detClose.addEventListener("click", () => detDlg.close());
      detDlg.addEventListener("click", (e) => { if (e.target === detDlg) detDlg.close(); });
    }

    document.addEventListener("click", (e) => {
      const w = e.target.closest("[data-wish]");
      if (w) { toggleWishlist(w.getAttribute("data-wish")); return; }
      const js = e.target.closest("[data-jsave]");
      if (js) { toggleWishlist(js.getAttribute("data-jsave")); return; }
      const d = e.target.closest("[data-detail]");
      if (d) { openDetail(d.getAttribute("data-detail")); return; }
    });

    document.addEventListener("error", (e) => {
      const t = e.target;
      if (t && t.tagName === "IMG" && t.classList.contains("cv-img")) {
        if (t.parentElement) t.parentElement.classList.remove("has-img");
        t.remove();
      }
    }, true);
    setupBackupUI();
  }

  window.BG = {
    $, esc, fmt, norm, hashStr,
    srcName, srcClass, genreName, statusName, tagNames, isSaved,
    coverHTML, renderBookCard,
    loadMeta, loadCatalog, loadSynopsis, openDetail,
    parseUrlOrIdToBook, initShell, syncWishButtons,
    getMeta: () => META,
    getAll: () => ALL,
    getById: () => BY_ID,
  };
})();
