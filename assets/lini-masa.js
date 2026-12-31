(() => {
  "use strict";
  const { $, esc, fmt } = BG;
  const PAGE = 30;
  let data = null, books = new Map();
  let era = null, sort = "populer", tag = "";
  let ordered = [], filtered = [], shown = 0;
  let ready = false;

  const cjk = /[\u3400-\u9fff\uf900-\ufaff]/;
  function readable(raw, fallback = "") {
    const s = String(raw || "").trim();
    if (!cjk.test(s)) return s;
    let t = s.replace(/[（(][^()（）]*[\u3400-\u9fff\uf900-\ufaff][^()（）]*[)）]/g, "");
    const parts = t.split(" · ");
    const latin = parts.filter(p => p.trim() && !cjk.test(p));
    if (latin.length) t = latin.join(" · ");
    else t = t.replace(/[\u3400-\u9fff\uf900-\ufaff]+/g, "").replace(/[，。！？：；、【】《》「」『』]/g, " ");
    t = t.replace(/\s+/g, " ").replace(/^[\s·,:;\-]+|[\s·,:;\-]+$/g, "").trim();
    return t || fallback;
  }

  function shuffle(a) {
    const out = a.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  const tagKey = t => String(t).trim().toLocaleLowerCase("id");
  function tagsOf(b) {
    const seen = new Set();
    return BG.tagNames(b).filter(t => {
      const k = tagKey(t);
      if (!t || cjk.test(t) || seen.has(k)) return false;
      seen.add(k); return true;
    });
  }

  function card(b, index) {
    const title = readable(b[2], "Novel tanpa judul terjemahan");
    const author = readable(b[4], "Penulis tidak tercantum");
    const tags = tagsOf(b).slice(0, 3);
    const hook = readable(b[11]);
    const display = b.slice();
    display[2] = title;
    display[4] = author;
    return '<article class="era-card" role="button" tabindex="0" data-detail="' + esc(b[0]) + '" aria-label="Lihat detail ' + esc(title) + '">' +
      '<div class="era-cover" aria-hidden="true">' + BG.coverHTML(display) + '</div>' +
      '<div class="era-card-info"><div class="era-meta"><span>' + esc(BG.srcName(b)) + '</span>' +
      '<span aria-hidden="true">·</span><span>' + esc(BG.statusName(b)) + '</span>' +
      (sort === "populer" ? '<span class="era-rank">#' + fmt(index + 1) + '</span>' : '') + '</div>' +
      '<h3>' + esc(title) + '</h3><p class="era-author">' + esc(author) + '</p>' +
      (hook ? '<p class="era-hook">' + esc(hook) + '</p>' : '') +
      (tags.length ? '<div class="era-tags">' + tags.map(t => '<span>' + esc(t) + '</span>').join("") + '</div>' : '') +
      '</div></article>';
  }

  function more() {
    if (!ready || shown >= filtered.length) return;
    const start = shown;
    const next = filtered.slice(start, start + PAGE);
    $("era-list").insertAdjacentHTML("beforeend", next.map((b, i) => card(b, start + i)).join(""));
    shown += next.length;
    updateMore();
  }

  function updateMore() {
    $("era-status").textContent = filtered.length
      ? "Menampilkan " + fmt(shown) + " dari " + fmt(filtered.length) + " novel"
      : "Tidak ada novel dengan tag ini.";
    $("era-more").hidden = shown >= filtered.length;
  }

  function apply(resetShuffle = false) {
    if (!ready || !era) return;
    if (resetShuffle || !ordered.length) ordered = sort === "acak" ? shuffle(era.books) : era.books.slice();
    filtered = tag ? ordered.filter(b => tagsOf(b).some(t => tagKey(t) === tag)) : ordered;
    shown = 0;
    $("era-list").replaceChildren();
    more();
    updateMore();
    document.querySelectorAll("[data-era-sort]").forEach(btn => {
      const active = btn.dataset.eraSort === sort;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    $("era-reshuffle").hidden = sort !== "acak";
  }

  function selectEra(id, opts = {}) {
    if (!ready) return;
    const next = data.eras.find(e => e.id === id) || data.eras[0];
    era = next;
    tag = "";
    ordered = [];
    $("era-title").textContent = era.name;
    $("era-years").textContent = era.years + " · " + fmt(era.books.length) + " novel";
    $("era-desc").textContent = era.description;

    const counts = new Map();
    for (const b of era.books) for (const t of tagsOf(b)) {
      const k = tagKey(t);
      const c = counts.get(k);
      if (c) c.count++; else counts.set(k, { label: t, count: 1 });
    }
    const entries = [...counts.entries()].sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label, "id"));
    $("era-tag").innerHTML = '<option value="">Semua tag</option>' +
      entries.map(([k, c]) => '<option value="' + esc(k) + '">' + esc(c.label) + " (" + fmt(c.count) + ")</option>").join("");

    document.querySelectorAll("[data-era]").forEach(btn => {
      const active = btn.dataset.era === era.id;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
      if (active) {
        const track = $("era-timeline");
        const left = btn.offsetLeft - (track.clientWidth - btn.offsetWidth) / 2;
        track.scrollTo({ left: Math.max(0, left), behavior: opts.user && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
      }
    });
    if (opts.user) {
      const u = new URL(location.href);
      u.searchParams.set("era", era.id);
      history.replaceState(null, "", u);
    }
    apply(true);
  }

  async function getJSON(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("Data tidak dapat dimuat");
    return r.json();
  }

  async function init() {
    $("era-error").hidden = true;
    $("era-status").textContent = "Memuat lini masa dan katalog novel…";
    try {
      const [d] = await Promise.all([getJSON("data/era.json?v=era1"), BG.loadCatalog()]);
      data = d;
      books = BG.getById();
      data.eras.forEach(e => { e.books = e.ids.map(id => books.get(id)).filter(Boolean); });
      const icons = {
        xianxia: '<path d="M20 15.5A8 8 0 0 1 8.5 4 8 8 0 1 0 20 15.5Z"/><path d="M17 3v4m-2-2h4"/>',
        kuno: '<path d="m3 18 2-11 5 6 2-8 2 8 5-6 2 11H3Z"/><path d="M4 21h16"/>',
        republik: '<path d="M4 20V9m16 11V9M2 9l10-6 10 6H2Zm6 11v-7m8 7v-7M2 20h20"/>',
        dekade: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="m7 6 10-3"/><circle cx="8" cy="13" r="3"/><path d="M14 11h4m-4 4h4"/>',
        modern: '<path d="M3 21h18M5 21V8h7v13m0-16h7v16M8 11h1m-1 4h1m7-6h1m-1 4h1m-1 4h1"/>',
        "masa-depan": '<path d="M12 15c-2-2-2-3 0-5m0 5-4-1 2-5c3-5 7-6 10-6 0 3-1 7-6 10l-2 2Z"/><path d="M9 7H5l-2 5 4 1m7 1v4l-5 3-1-4M6 17l-3 4"/>',
        lintas: '<path d="M20 8a8 8 0 0 0-14-3L4 7m0-4v4h4m-4 9a8 8 0 0 0 14 3l2-2m0 4v-4h-4"/><path d="M12 8v4l3 2"/>'
      };
      $("era-timeline").innerHTML = data.eras.map((e, i) =>
        '<button type="button" class="era-node" data-era="' + esc(e.id) + '" aria-pressed="false" aria-controls="era-results">' +
        '<span class="era-dot"><svg viewBox="0 0 24 24" aria-hidden="true">' + (icons[e.id] || icons.lintas) + '</svg></span>' +
        '<span class="era-node-years">' + esc(e.years) + '</span>' +
        '<strong>' + esc(e.name) + '</strong>' +
        '<span class="era-node-count">' + fmt(e.books.length) + ' novel</span></button>'
      ).join("");
      $("era-unknown").textContent = fmt(data.unclassified) + " dari " + fmt(data.total) + " novel belum dapat dikelompokkan ke suatu era sehingga tidak ditampilkan. Satu novel dapat muncul di era utamanya sekaligus di Lintas Era.";
      ready = true;
      $("era-tag").disabled = false;
      document.querySelectorAll("[data-era-sort]").forEach(b => b.disabled = false);
      const initial = new URLSearchParams(location.search).get("era");
      selectEra(initial || data.eras[0].id);
    } catch (err) {
      console.error(err);
      $("era-status").textContent = "";
      $("era-error").hidden = false;
    }
  }

  BG.initShell();
  $("era-timeline").addEventListener("click", e => {
    const b = e.target.closest("[data-era]");
    if (b) selectEra(b.dataset.era, { user: true });
  });
  document.querySelectorAll("[data-era-sort]").forEach(b => b.addEventListener("click", () => {
    if (!ready) return;
    sort = b.dataset.eraSort;
    apply(true);
  }));
  $("era-reshuffle").addEventListener("click", () => apply(true));
  $("era-tag").addEventListener("change", e => { tag = e.target.value; apply(false); });
  $("era-more").addEventListener("click", more);
  $("era-retry").addEventListener("click", () => location.reload());
  $("era-list").addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".era-card")) {
      e.preventDefault();
      e.target.click();
    }
  });
  const detail = $("detail-dialog");
  detail.addEventListener("close", () => {
    const last = document.activeElement;
    if (!last || last === document.body) return;
  });

  let lastCard = null;
  $("era-list").addEventListener("click", e => {
    const c = e.target.closest(".era-card");
    if (c) lastCard = c;
  });
  detail.addEventListener("close", () => {
    if (lastCard && lastCard.isConnected) lastCard.focus({ preventScroll: true });
  });

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) more();
    }, { rootMargin: "500px 0px" });
    io.observe($("era-sentinel"));
  }
  init();
})();
