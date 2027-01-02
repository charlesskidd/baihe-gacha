(() => {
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
    const readLabel = b[1] === 0 ? "Baca di 52shuku" : "Baca di JJWXC";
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
      '<p class="result-author">oleh <span class="author-inline-link">' + esc(b[4]) + "</span></p>" +
      reasonHTML +
      (tags.length
        ? '<div class="tag-row">' +
          tags.slice(0, maxTags).map((t) => '<span class="tag-chip">' + esc(t) + "</span>").join("") +
          (tags.length > maxTags ? '<span class="tag-chip">+' + (tags.length - maxTags) + "</span>" : "") +
          "</div>"
        : "") +
      expandableSynopsis(b) +
      '<div class="result-actions">' + twoButtons(b) + "</div>" +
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

  function updateSavedHeader() {}

  function syncWishButtons() {}

  function toggleWishlist(id) {
    const idx = wishlist.indexOf(id);
    if (idx === -1) wishlist.unshift(id);
    else wishlist.splice(idx, 1);
    saveLSJson(LS_WISH, wishlist);
    syncWishButtons();
    if ($("saved-drawer") && $("saved-drawer").open) renderSimpananLists();
  }

  let metaPromise = null;
  function loadMeta() {
    if (META) return Promise.resolve(META);
    if (!metaPromise) {
      metaPromise = (async () => {
        META = await fetchJSONRetry("data/meta.json");
        const footUpd = $("foot-updated");
        if (footUpd && META.updated) footUpd.textContent = "Diperbarui " + META.updated;
        return META;
      })().catch(err => {
        metaPromise = null;
        throw err;
      });
    }
    return metaPromise;
  }

  const catalogChunks = new Map();
  function loadCatalog() {
    if (catalogPromise) return catalogPromise;
    const promise = (async () => {
      await loadMeta();
      const ver = META.v ? "?v=" + encodeURIComponent(META.v) : "";
      const chunks = await Promise.all(
        META.chunks.map(async (c) => {
          const url = c + ver;
          if (!catalogChunks.has(url)) catalogChunks.set(url, await fetchJSONRetry(url));
          return catalogChunks.get(url);
        })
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
      catalogChunks.clear();
      syncWishButtons();
      return { META, ALL, BY_ID };
    })().catch(err => {
      if (catalogPromise === promise) catalogPromise = null;
      throw err;
    });
    catalogPromise = promise;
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
      const promise = fetchJSONRetry(fname).catch((err) => {
        if (SYN_CACHE.get(sh) === promise) SYN_CACHE.delete(sh);
        throw err;
      });
      SYN_CACHE.set(sh, promise);
    }
    return (await SYN_CACHE.get(sh) || {})[b[0]] || "";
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
    if (!READY) await loadCatalog();
    const b = BY_ID.get(id);
    if (!b) return;
    const dlg = $("detail-dialog");
    if (!dlg) return;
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

  function renderDaily() {}

  function renderSimpananLists() {}

  function setupBackupUI() {}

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
    coverHTML, renderBookCard, twoButtons, expandableSynopsis,
    loadMeta, loadCatalog, loadSynopsis, openDetail, fetchJSONRetry, showLoadError,
    parseUrlOrIdToBook, initShell, syncWishButtons,
    getMeta: () => META,
    getAll: () => ALL,
    getById: () => BY_ID,
  };
})();
