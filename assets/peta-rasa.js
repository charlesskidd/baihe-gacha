(() => {
  "use strict";
  const { $, esc, fmt } = BG;
  const PAGE = 20;
  const NEAR = 240; // jumlah kandidat terdekat di sekitar penanda
  let items = [], books = new Map(), rank = new Map();
  let meta = null;
  let px = -50, py = -50; // posisi penanda, -100..100
  let sort = "populer", shown = 0, list = [], ready = false;
  let scored = 0, unscored = 0, total = 0;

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

  function flavor(x, y) {
    const h = x < -12 ? "Manis" : x > 12 ? "Angst" : "Seimbang";
    const v = y < -12 ? "Ringan" : y > 12 ? "Berat" : "Sedang";
    if (h === "Manis" && v === "Ringan") return "Manis & Santai";
    if (h === "Manis" && v === "Berat") return "Manis tapi Dalam";
    if (h === "Angst" && v === "Ringan") return "Angst Ringan";
    if (h === "Angst" && v === "Berat") return "Angst Berat";
    return h + " · " + v;
  }

  // ---------- peta ----------
  const cv = $("rasa-map");
  const ctx = cv.getContext("2d");
  let heat = null, W = 0;
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function buildHeat() {
    const N = 40;
    const g = new Float32Array(N * N);
    for (const [, x, y] of items) {
      const cx = Math.min(N - 1, Math.max(0, Math.floor((x + 100) / 200 * N)));
      const cy = Math.min(N - 1, Math.max(0, Math.floor((100 - y) / 200 * N)));
      g[cy * N + cx]++;
    }
    // blur sederhana
    const b = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let s = 0, w = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy < 0 || xx < 0 || yy >= N || xx >= N) continue;
        const k = Math.exp(-(dx * dx + dy * dy) / 2.2);
        s += g[yy * N + xx] * k; w += k;
      }
      b[y * N + x] = s / w;
    }
    let mx = 0;
    for (const v of b) mx = Math.max(mx, v);
    heat = { N, b, mx: Math.log1p(mx) || 1 };
  }

  function draw() {
    if (!W) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, W);
    const dark = document.documentElement.getAttribute("data-theme") !== "light";
    const accent = css("--accent") || "#1d9bf0";
    if (heat) {
      const { N, b, mx } = heat;
      const off = document.createElement("canvas");
      off.width = N; off.height = N;
      const o = off.getContext("2d");
      const img = o.createImageData(N, N);
      const tmp = document.createElement("canvas").getContext("2d");
      tmp.fillStyle = accent;
      tmp.fillRect(0, 0, 1, 1);
      const [r, g, bl] = tmp.getImageData(0, 0, 1, 1).data;
      for (let i = 0; i < N * N; i++) {
        const t = Math.log1p(b[i]) / mx;
        img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = bl;
        img.data[i * 4 + 3] = Math.round(Math.pow(t, 1.3) * (dark ? 230 : 205));
      }
      o.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, 0, 0, W, W);
    }
    // garis sumbu
    ctx.strokeStyle = dark ? "rgba(255,255,255,.35)" : "rgba(15,20,25,.28)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, W); ctx.moveTo(0, W / 2); ctx.lineTo(W, W / 2); ctx.stroke();
    ctx.setLineDash([]);
    // penanda
    const cx = (px + 100) / 200 * W, cy = (100 - py) / 200 * W;
    ctx.strokeStyle = dark ? "#ffffff" : "#0f1419";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, W); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fillStyle = accent; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#ffffff"; ctx.stroke();
  }

  function resize() {
    const rect = cv.getBoundingClientRect();
    W = Math.round(rect.width);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(W * dpr);
    draw();
  }

  function setPoint(x, y, opts = {}) {
    px = Math.max(-100, Math.min(100, Math.round(x)));
    py = Math.max(-100, Math.min(100, Math.round(y)));
    draw();
    if (opts.list !== false) compute(opts.reshuffle !== false);
    document.querySelectorAll("[data-qx]").forEach(b => {
      const on = Math.sign(+b.dataset.qx) === Math.sign(px) && Math.sign(+b.dataset.qy) === Math.sign(py) && Math.abs(px) >= 25 && Math.abs(py) >= 25;
      b.classList.toggle("is-active", on);
    });
  }

  function fromEvent(e) {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * 200 - 100;
    const y = 100 - (e.clientY - r.top) / r.height * 200;
    return [x, y];
  }
  let dragging = false;
  cv.addEventListener("pointerdown", e => {
    if (!ready) return;
    dragging = true;
    cv.setPointerCapture(e.pointerId);
    setPoint(...fromEvent(e));
  });
  cv.addEventListener("pointermove", e => {
    if (!dragging) return;
    setPoint(...fromEvent(e), { reshuffle: false });
  });
  const endDrag = () => { dragging = false; };
  cv.addEventListener("pointerup", endDrag);
  cv.addEventListener("pointercancel", endDrag);
  cv.addEventListener("keydown", e => {
    if (!ready) return;
    const step = e.shiftKey ? 10 : 4;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!mv) return;
    e.preventDefault();
    setPoint(px + mv[0], py + mv[1]);
  });

  // ---------- daftar ----------
  function compute(reshuffle) {
    const d = items.map(it => [it, (it[1] - px) ** 2 + (it[2] - py) ** 2]);
    d.sort((a, b) => a[1] - b[1]);
    const near = d.slice(0, NEAR).map(p => p[0]);
    if (sort === "acak") list = reshuffle || !list.length ? shuffle(near) : near;
    else list = near.slice().sort((a, b) => rank.get(a[0]) - rank.get(b[0])); // urut popularitas
    if (sort === "acak") { /* sudah diacak */ }
    shown = 0;
    $("rasa-pick").textContent = "Penanda: " + flavor(px, py) + " · " + fmt(near.length) + " novel terdekat dari " + fmt(scored) + " novel yang dinilai";
    $("rasa-list").innerHTML = "";
    more();
  }

  function card(it) {
    const b = books.get(it[0]);
    if (!b) return "";
    const title = readable(b[2], "Novel tanpa judul terjemahan");
    const author = readable(b[4], "Penulis tidak tercantum");
    const tags = tagsOf(b).slice(0, 3);
    const display = b.slice(); display[2] = title; display[4] = author;
    const rk = rank.get(it[0]);
    return '<article class="rasa-card" role="button" tabindex="0" data-detail="' + esc(b[0]) + '" aria-label="Lihat detail ' + esc(title) + '">' +
      '<div class="rasa-cover" aria-hidden="true">' + BG.coverHTML(display) + '</div>' +
      '<div class="rasa-info"><div class="rasa-meta"><span>' + esc(BG.srcName(b)) + '</span><span aria-hidden="true">·</span>' +
      '<span class="rasa-flavor">' + esc(flavor(it[1], it[2])) + '</span>' +
      (b[5] ? '<span aria-hidden="true">·</span><span>' + fmt(b[5]) + ' hal.</span>' : '') +
      (rk ? '<span class="rasa-pop">Popularitas #' + fmt(rk) + '</span>' : '') + '</div>' +
      '<h3>' + esc(title) + '</h3><p class="rasa-author">oleh ' + esc(author) + '</p>' +
      (tags.length ? '<div class="rasa-tags">' + tags.map(t => '<span>' + esc(t) + '</span>').join("") + '</div>' : '') +
      '</div></article>';
  }

  function more() {
    if (!ready) return;
    const next = list.slice(shown, shown + PAGE);
    $("rasa-list").insertAdjacentHTML("beforeend", next.map(card).join(""));
    shown += next.length;
    $("rasa-more").hidden = shown >= list.length;
    $("rasa-status").textContent = "Menampilkan " + fmt(shown) + " dari " + fmt(list.length) + " novel terdekat · urutan " + (sort === "acak" ? "acak" : "populer");
  }

  async function init() {
    try {
      const [rasa] = await Promise.all([
        fetch("data/rasa.json").then(r => { if (!r.ok) throw new Error("rasa"); return r.json(); }),
        BG.loadCatalog(),
      ]);
      meta = BG.getMeta();
      for (const b of BG.getAll()) books.set(b[0], b);
      items = rasa.items.filter(it => books.has(it[0]));
      items.forEach((it, i) => rank.set(it[0], i + 1));
      scored = items.length; unscored = rasa.unscored; total = rasa.total;
      $("rasa-note").textContent = fmt(scored) + " dari " + fmt(total) + " novel dapat dinilai dari genre dan tag-nya. " +
        fmt(unscored) + " novel tidak punya label rasa yang cukup sehingga tidak ditampilkan di peta. Peringkat popularitas dihitung di antara novel yang dinilai.";
      buildHeat();
      ready = true;
      resize();
      setPoint(px, py);
    } catch (err) {
      console.error(err);
      $("rasa-pick").textContent = "";
      $("rasa-error").hidden = false;
    }
  }

  BG.initShell();
  document.querySelectorAll("[data-qx]").forEach(b => b.addEventListener("click", () => {
    if (ready) setPoint(+b.dataset.qx, +b.dataset.qy);
  }));
  document.querySelectorAll("[data-rasa-sort]").forEach(b => b.addEventListener("click", () => {
    if (!ready) return;
    sort = b.dataset.rasaSort;
    document.querySelectorAll("[data-rasa-sort]").forEach(x => {
      const on = x === b; x.classList.toggle("is-active", on); x.setAttribute("aria-pressed", String(on));
    });
    compute(true);
  }));
  $("rasa-more").addEventListener("click", more);
  $("rasa-retry").addEventListener("click", () => location.reload());
  $("rasa-list").addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".rasa-card")) { e.preventDefault(); e.target.click(); }
  });
  let lastCard = null;
  $("rasa-list").addEventListener("click", e => { const c = e.target.closest(".rasa-card"); if (c) lastCard = c; });
  $("detail-dialog").addEventListener("close", () => { if (lastCard && lastCard.isConnected) lastCard.focus({ preventScroll: true }); });
  window.addEventListener("resize", resize);
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  init();
})();
