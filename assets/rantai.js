(() => {
  "use strict";
  const { $, esc, fmt, norm } = BG;
  const cjk = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
  const cjkAll = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]+/g;
  function readable(raw, fallback = "") {
    const s = String(raw || "").trim();
    if (!cjk.test(s)) return s;
    let t = s.replace(/[（(][^()（）]*[\u2e80-\u9fff\uf900-\ufaff][^()（）]*[)）]/g, "");
    const parts = t.split(" · ");
    const latin = parts.filter(p => p.trim() && !cjk.test(p));
    t = latin.length ? latin.join(" · ") : t.replace(cjkAll, " ");
    if (cjk.test(t)) t = t.replace(cjkAll, " ");
    t = t.replace(/\s+/g, " ").replace(/^[\s·,:;\-]+|[\s·,:;\-]+$/g, "").trim();
    return t || fallback;
  }
  let translit = {};
  const title = b => translit[b[2]] || readable(b[2], "Novel tanpa judul terjemahan");
  const author = b => translit[b[4]] || readable(b[4], "Penulis tidak tercantum");

  let all = [], byId = new Map(), features = [];
  const labels = [], weights = [], isGenre = [];
  const index = new Map();
  let feat = [], sums = [], authors = [], workKeys = [];
  let chain = [], candidates = [], ready = false;
  let searchIndex = null, searchResults = [], searchShown = 0, timer = null;
  let diverse = true;

  function buildFeatures() {
    // Kumpulkan tag (digabung jika hanya beda huruf besar/kecil) dan bagian genre.
    const meta = BG.getMeta();
    const ids = new Map();
    function fid(label, genre) {
      const k = (genre ? "g:" : "t:") + norm(label.trim());
      if (!ids.has(k)) {
        ids.set(k, labels.length);
        labels.push(label.trim()); weights.push(0); isGenre.push(genre);
      }
      return ids.get(k);
    }
    const tagMap = meta.tags.map(t => t && t[0] ? fid(t[0], false) : -1);
    const genreMap = meta.genres.map(g => {
      const out = [];
      for (const p of String(g[0] || "").split(/\s*[·/&]\s*|\//)) {
        if (p.trim()) out.push(fid(p, true));
      }
      return out;
    });
    const df = [];
    feat = all.map((b, i) => {
      const s = new Set();
      for (const t of b[8] || []) if (tagMap[t] >= 0) s.add(tagMap[t]);
      for (const g of genreMap[b[7]] || []) s.add(g);
      const arr = [...s];
      features.push(arr);
      for (const f of arr) {
        df[f] = (df[f] || 0) + 1;
        if (!index.has(f)) index.set(f, []);
        index.get(f).push(i);
      }
      return arr;
    });
    for (let f = 0; f < labels.length; f++) {
      const idf = 0.35 + Math.log((all.length + 1) / ((df[f] || 0) + 1)) / 3;
      weights[f] = idf * (isGenre[f] ? 0.65 : 1);
    }
    sums = feat.map(a => a.reduce((s, f) => s + weights[f], 0));
    authors = all.map(b => {
      const raw = String(b[4] || "").trim();
      const cn = raw.match(/\(([^()]*[\u3400-\u9fff][^()]*)\)/);
      return norm(cn ? cn[1] : raw.split(" · ")[0]);
    });
    workKeys = all.map((b, i) => {
      const orig = String(b[3] || "").split(" · ")[0].trim();
      return norm(orig || b[2] || b[0]) + "|" + authors[i];
    });
  }
  const idxById = new Map();

  function similarity(a, b) {
    if (a < 0 || b < 0) return 0;
    const set = new Set(feat[a]);
    let inter = 0;
    for (const f of feat[b]) if (set.has(f)) inter += weights[f];
    const union = sums[a] + sums[b] - inter;
    return union > 0 ? inter / union : 0;
  }

  function shared(a, b) {
    const sb = new Set(feat[b]);
    const fs = feat[a].filter(f => sb.has(f));
    // Prioritaskan tag, lalu genre yang belum sama namanya.
    fs.sort((x, y) => (Number(isGenre[x]) - Number(isGenre[y])) || weights[y] - weights[x]);
    const seen = new Set(), out = [];
    for (const f of fs) {
      const l = readable(labels[f]);
      const k = norm(l);
      if (!l || seen.has(k)) continue;
      seen.add(k);
      out.push({ label: l, genre: isGenre[f] });
    }
    return out;
  }

  function chips(a, b, max = 6) {
    const list = shared(a, b);
    if (!list.length) return '<span class="rn-chip">Tidak ada tag yang sama</span>';
    return list.slice(0, max).map(x => '<span class="rn-chip' + (x.genre ? ' is-genre' : '') + '">' + (x.genre ? "Genre: " : "") + esc(x.label) + '</span>').join("") +
      (list.length > max ? '<span class="rn-more-chip">+' + (list.length - max) + '</span>' : "");
  }

  function findCandidates() {
    candidates = [];
    if (!chain.length) return;
    const cur = idxById.get(chain[chain.length - 1]);
    const inter = new Float64Array(all.length);
    for (const f of feat[cur]) {
      const w = weights[f];
      const list = index.get(f) || [];
      for (let j = 0; j < list.length; j++) inter[list[j]] += w;
    }
    const used = new Set(), works = new Set(), usedAuthors = new Set();
    for (const id of chain) {
      const i = idxById.get(id);
      used.add(i); works.add(workKeys[i]);
      if (authors[i] && authors[i] !== "tidak tercatat" && authors[i] !== "tidak tercantum") usedAuthors.add(authors[i]);
    }
    const scored = [];
    for (let i = 0; i < all.length; i++) {
      if (!inter[i] || used.has(i) || works.has(workKeys[i])) continue;
      if (diverse && usedAuthors.has(authors[i])) continue;
      const union = sums[cur] + sums[i] - inter[i];
      scored.push([i, union > 0 ? inter[i] / union : 0]);
    }
    // Ambil kandidat terbaik; tie-break stabil berdasarkan indeks katalog.
    scored.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const shownWorks = new Set(), shownAuthors = new Set();
    for (const [i, score] of scored) {
      if (shownWorks.has(workKeys[i])) continue;
      if (diverse && authors[i] && shownAuthors.has(authors[i])) continue;
      candidates.push({ i, score });
      shownWorks.add(workKeys[i]);
      shownAuthors.add(authors[i]);
      if (candidates.length >= 4) break;
    }
  }

  function shareURL() {
    const u = new URL("rantai.html", location.href);
    u.search = "";
    u.hash = "";
    return u.href + (chain.length ? "?r=" + chain.map(id => encodeURIComponent(id).replace(/%3A/gi, ":")).join(",") : "");
  }

  function syncURL() {
    try {
      const u = new URL(location.href);
      const next = shareURL().split("?")[1];
      history.replaceState(null, "", u.pathname + (next ? "?" + next : ""));
    } catch (e) { /* abaikan jika riwayat tidak tersedia */ }
  }

  function render(changed = true) {
    if (changed) findCandidates();
    const has = chain.length > 0;
    $("rn-empty").hidden = has;
    $("rn-active").hidden = !has;
    $("rn-count").textContent = fmt(chain.length) + " novel";
    if (!has) {
      $("rn-trail").innerHTML = "";
      $("rn-candidates").innerHTML = "";
      return;
    }
    $("rn-trail").innerHTML = chain.map((id, n) => {
      const i = idxById.get(id), b = all[i];
      let link = "";
      if (n > 0) {
        const p = idxById.get(chain[n - 1]);
        link = '<div class="rn-link"><span class="rn-why">Kenapa nyambung · ' + Math.round(similarity(p, i) * 100) + '%</span>' + chips(p, i) + '</div>';
      }
      const tags = [...new Set(BG.tagNames(b).map(t => readable(t)).filter(Boolean))].slice(0, 3);
      return '<li class="rn-step' + (n === chain.length - 1 ? ' is-current' : '') + '">' + link +
        '<div class="rn-node"><span class="rn-num" aria-hidden="true">' + (n + 1) + '</span>' +
        '<button type="button" class="rn-card" data-detail="' + esc(id) + '" aria-label="Lihat detail ' + esc(title(b)) + '">' +
        '<span class="rn-meta">' + (n === 0 ? "Awal rantai" : n === chain.length - 1 ? "Novel terakhir" : "Novel ke-" + (n + 1)) + ' · ' + esc(BG.srcName(b)) + '</span>' +
        '<strong class="rn-title">' + esc(title(b)) + '</strong>' +
        '<span class="rn-author">oleh ' + esc(author(b)) + '</span>' +
        (tags.length ? '<span class="rn-tags">' + tags.map(t => '<span>' + esc(t) + '</span>').join("") + '</span>' : '') +
        '</button></div></li>';
    }).join("");
    const cur = idxById.get(chain[chain.length - 1]);
    $("rn-next-desc").textContent = "Pilih novel untuk menyambung dari “" + title(all[cur]) + "”.";
    $("rn-candidates").innerHTML = candidates.length ? candidates.map(({ i, score }) => {
      const b = all[i];
      return '<div class="rn-cand">' +
        '<button type="button" class="rn-pick" data-add="' + esc(b[0]) + '">' +
        '<span class="rn-meta">Kemiripan ' + Math.round(score * 100) + '% · ' + esc(BG.srcName(b)) + '</span>' +
        '<strong class="rn-title">' + esc(title(b)) + '</strong>' +
        '<span class="rn-author">oleh ' + esc(author(b)) + '</span>' +
        '<span class="rn-shared">' + chips(cur, i, 4) + '</span>' +
        '<span class="rn-add">＋ Sambungkan</span></button>' +
        '<button type="button" class="rn-detail" data-detail="' + esc(b[0]) + '" aria-label="Lihat detail ' + esc(title(b)) + '">Detail</button>' +
        '</div>';
    }).join("") : '<p class="rn-note">Tidak ada novel serupa lainnya. Kamu bisa mengizinkan penulis yang sama, mundur, atau memulai ulang.</p>';
    $("rn-auto").disabled = !candidates.length;
    $("rn-undo").disabled = !chain.length;
  }

  function message(t) { $("rn-message").textContent = t || ""; }

  function changed() {
    $("rn-copy-fallback").hidden = true;
    message("");
    syncURL();
    render(true);
  }

  function start(id) {
    if (!byId.has(id)) return;
    chain = [id];
    $("rn-search").value = "";
    $("rn-search-results").hidden = true;
    changed();
    scrollToChain();
  }
  function scrollToChain() {
    const steps = document.querySelectorAll("#rn-trail .rn-step");
    const last = steps[steps.length - 1];
    if (!last) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const y = last.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo({ top: Math.max(0, y), behavior: reduce ? "auto" : "smooth" });
  }
  function append(id) {
    if (!chain.length || !byId.has(id) || chain.includes(id)) return;
    chain.push(id);
    changed();
    scrollToChain();
  }

  function linked(raw) {
    const q = raw.trim();
    if (byId.has(q)) return [byId.get(q)];
    const direct = BG.parseUrlOrIdToBook(q);
    if (direct) return [direct];
    const slugs = [];
    const m = q.match(/^(?:https?:\/\/)?(?:www\.|m\.)?52shuku\.(?:net|com)(\/[^\s?#]*)?/i);
    if (m && m[1]) {
      const path = m[1].replace(/\/+$/, "");
      slugs.push(path);
      return all.filter(b => {
        if (b[1] !== 0 || !b[9]) return false;
        try {
          const p = new URL(b[9]).pathname.replace(/\/+$/, "");
          return p === path || p.split("/").pop() === path.split("/").pop();
        } catch { return false; }
      });
    }
    if (/^[\w.-]+(?:\.html?)?$/i.test(q)) {
      const bare = q.toLowerCase().replace(/\.html?$/, "");
      return all.filter(b => {
        if (b[1] !== 0) return false;
        if (b[0].slice(3).toLowerCase() === bare) return true;
        return String(b[9] || "").toLowerCase().split("/").pop().replace(/\.html?$/, "") === bare && /\.html?$/i.test(q);
      });
    }
    return [];
  }

  function doSearch() {
    clearTimeout(timer);
    if (!ready) return;
    const raw = $("rn-search").value.trim();
    const box = $("rn-search-results");
    if (!raw) { box.hidden = true; box.innerHTML = ""; return; }
    const hits = linked(raw);
    const seen = new Set(hits.map(b => b[0]));
    const isLink = /(?:https?:\/\/|52shuku\.|jjwxc\.|book2\/|novelid=)/i.test(raw) || byId.has(raw);
    let found = hits.slice();
    if (!isLink) {
      if (!searchIndex) searchIndex = all.map(b => norm(b[2] + " " + b[3] + " " + b[4] + " " + (translit[b[2]] || "") + " " + (translit[b[4]] || "")));
      const terms = norm(raw).split(/\s+/).filter(Boolean);
      const nq = norm(raw);
      const matches = [];
      for (let i = 0; i < all.length; i++) {
        if (seen.has(all[i][0])) continue;
        if (terms.every(t => searchIndex[i].includes(t))) {
          const t = norm(all[i][2]);
          const rank = t === nq ? 0 : t.startsWith(nq) ? 1 : t.includes(nq) ? 2 : 3;
          matches.push([i, rank]);
        }
      }
      matches.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      found = found.concat(matches.map(m => all[m[0]]));
    }
    searchResults = found;
    searchShown = 0;
    box.hidden = false;
    box.innerHTML = '<div class="rn-search-head"><span>' + (found.length ? fmt(found.length) + " novel ditemukan · pilih untuk memulai rantai" : "Tidak ada novel yang cocok.") + '</span><button type="button" id="rn-search-close">Tutup</button></div><div id="rn-search-list"></div><button type="button" class="btn-outline rn-search-more" id="rn-search-more" hidden>Tampilkan lebih banyak</button>';
    moreSearch();
  }
  function moreSearch() {
    const next = searchResults.slice(searchShown, searchShown + 8);
    $("rn-search-list").insertAdjacentHTML("beforeend", next.map(b =>
      '<div class="rn-result"><button type="button" class="rn-start" data-start="' + esc(b[0]) + '"><strong>' + esc(title(b)) + '</strong><span>' + esc(author(b)) + ' · ' + esc(readable(BG.genreName(b))) + '</span></button>' +
      '<button type="button" class="rn-detail" data-detail="' + esc(b[0]) + '" aria-label="Lihat detail ' + esc(title(b)) + '">Detail</button></div>'
    ).join(""));
    searchShown += next.length;
    $("rn-search-more").hidden = searchShown >= searchResults.length;
  }

  function restore() {
    const params = new URLSearchParams(location.search);
    const raw = params.get("r");
    if (raw !== null) {
      const seen = new Set();
      let missing = 0;
      chain = [];
      for (const id of raw.split(",").map(s => s.trim()).filter(Boolean)) {
        if (!byId.has(id)) { missing++; continue; }
        if (!seen.has(id)) { seen.add(id); chain.push(id); }
      }
      render(true);
      if (missing) message(fmt(missing) + " novel dalam tautan ini tidak ditemukan di katalog.");
      else if (!chain.length) message("Tautan rantai ini tidak berisi novel yang valid.");
      return;
    }
    const st = params.get("start");
    if (st && byId.has(st)) { chain = [st]; syncURL(); }
    render(true);
  }

  async function copyChain() {
    if (!chain.length) return;
    const url = shareURL();
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; }
    catch {
      const ta = document.createElement("textarea");
      ta.value = url; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove();
    }
    $("rn-copy-fallback").hidden = ok;
    if (ok) message("Tautan rantai disalin.");
    else {
      message("Salin tautan di bawah ini secara manual.");
      $("rn-copy-url").value = url;
      $("rn-copy-url").focus(); $("rn-copy-url").select();
    }
  }

  BG.initShell();

  const root = $("main");
  root.addEventListener("click", e => {
    const add = e.target.closest("[data-add]");
    if (add) { append(add.dataset.add); return; }
    const st = e.target.closest("[data-start]");
    if (st) { start(st.dataset.start); return; }
    if (e.target.closest("#rn-search-more")) { moreSearch(); return; }
    if (e.target.closest("#rn-search-close")) { $("rn-search-results").hidden = true; }
  });

  $("rn-search").addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(doSearch, 180);
  });
  $("rn-form").addEventListener("submit", e => {
    e.preventDefault();
    if (!ready) return;
    const raw = $("rn-search").value.trim();
    const exact = raw ? linked(raw) : [];
    if (exact.length === 1 && (/[:/]|52shuku|jjwxc/.test(raw) || /^\d+$/.test(raw))) start(exact[0][0]);
    else doSearch();
  });
  $("rn-search").addEventListener("keydown", e => {
    if (e.key === "Escape") $("rn-search-results").hidden = true;
  });
  $("rn-random").addEventListener("click", () => {
    if (!ready || !all.length) return;
    let b;
    for (let tries = 0; tries < 30; tries++) {
      b = all[Math.floor(Math.random() * all.length)];
      if ((b[8] || []).length >= 3 && b[0] !== chain[0]) break;
    }
    start(b[0]);
  });
  $("rn-undo").addEventListener("click", () => {
    if (!chain.length) return;
    chain.pop(); changed();
  });
  $("rn-reset").addEventListener("click", () => {
    chain = [];
    $("rn-search").value = "";
    $("rn-search-results").hidden = true;
    changed();
    window.scrollTo({ top: 0, behavior: "auto" });
    $("rn-search").focus({ preventScroll: true });
  });
  $("rn-auto").addEventListener("click", () => {
    if (candidates.length) append(all[candidates[0].i][0]);
  });
  $("rn-copy").addEventListener("click", copyChain);
  $("rn-diverse").addEventListener("change", e => {
    diverse = e.target.checked;
    if (ready) render(true);
  });
  $("rn-retry").addEventListener("click", () => location.reload());
  window.addEventListener("popstate", () => { if (ready) { if (location.search) restore(); else { chain = []; render(true); } } });

  (async () => {
    try {
      const [cat, names] = await Promise.all([
        BG.loadCatalog(),
        fetch("data/rantai-penulis.json?v=rn1").then(r => r.ok ? r.json() : {}).catch(() => ({}))
      ]);
      translit = names || {};
      all = cat.ALL; byId = cat.BY_ID;
      all.forEach((b, i) => idxById.set(b[0], i));
      buildFeatures();
      ready = true;
      $("rn-search").disabled = false;
      $("rn-random").disabled = false;
      $("rn-loading").hidden = true;
      $("rn-empty").hidden = false;
      restore();
    } catch (err) {
      console.error(err);
      $("rn-loading").hidden = true;
      $("rn-error").hidden = false;
    }
  })();
})();
