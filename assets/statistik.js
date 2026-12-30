(() => {
  "use strict";
  const BG = window.BG;
  const $ = BG.$;

  let STATS = null;
  let curSrc = "all"; // "all" | "52" | "jj"

  function renderBars(items, total, opts = {}) {
    const maxVal = items.reduce((m, it) => Math.max(m, it[1]), 1);
    return items.map((it, idx) => {
      const pctOfMax = Math.max(3, Math.round((it[1] / maxVal) * 100));
      const pctOfTotal = total ? ((it[1] / total) * 100).toFixed(1) : "0.0";
      const labelHtml = opts.linkAuthor
        ? '<a class="bar-label-link" href="penulis.html?q=' + encodeURIComponent(it[0]) + '">' + BG.esc(it[0]) + "</a>"
        : '<span class="bar-label-text">' + BG.esc(it[0]) + "</span>";
      const subHtml = opts.authorSplit
        ? '<span class="bar-sub">' +
          (it[2] > 0 ? "52shuku: " + it[2] : "") +
          (it[2] > 0 && it[3] > 0 ? " · " : "") +
          (it[3] > 0 ? "JJWXC: " + it[3] : "") +
          "</span>"
        : "";
      return (
        '<div class="stat-bar-row">' +
        '<div class="stat-bar-top">' +
        '<span class="stat-bar-rank">' + (idx + 1) + "</span>" +
        '<div class="stat-bar-name">' + labelHtml + subHtml + "</div>" +
        '<span class="stat-bar-val"><strong>' + BG.fmt(it[1]) + "</strong>" +
        (opts.hidePct ? "" : ' <small>(' + pctOfTotal + "%)</small>") + "</span>" +
        "</div>" +
        '<div class="stat-track"><div class="stat-fill" style="width:' + pctOfMax + '%"></div></div>' +
        "</div>"
      );
    }).join("");
  }

  function render() {
    if (!STATS) return;
    const d = STATS[curSrc];
    if (!d) return;

    // KPIs
    $("kpi-total").textContent = BG.fmt(d.total);
    $("kpi-authors").textContent = BG.fmt(d.authors);
    $("kpi-authors-sub").textContent = curSrc === "all"
      ? BG.fmt(d.authorsBoth) + " penulis ada di 2 situs"
      : (curSrc === "52" ? "Penulis di katalog 52shuku" : "Penulis di katalog JJWXC");
    $("kpi-pages").textContent = BG.fmt(d.avgPages) + " hal.";
    $("kpi-pages-sub").textContent = "Median " + BG.fmt(d.medianPages) + " hal.";
    $("kpi-max").textContent = BG.fmt(d.maxPages) + " hal.";

    const longestEl = $("kpi-longest-link");
    if (d.longest) {
      longestEl.innerHTML =
        '<a href="' + BG.esc(d.longest[5]) + '" target="_blank" rel="noopener noreferrer">' +
        BG.esc(d.longest[1]) + " ↗</a>";
    }

    // Source comparison bar (only meaningful in "all", still shown cleanly in single-source)
    const propCard = $("stat-source-card");
    if (curSrc === "all") {
      propCard.hidden = false;
      const p52 = d.total ? ((d.n52 / d.total) * 100).toFixed(1) : "0";
      const pjj = d.total ? ((d.njj / d.total) * 100).toFixed(1) : "0";
      $("source-prop-bar").innerHTML =
        '<div class="prop-seg seg-52" style="width:' + p52 + '%"></div>' +
        '<div class="prop-seg seg-jj" style="width:' + pjj + '%"></div>';
      $("source-prop-legend").innerHTML =
        '<span class="prop-leg"><i class="dot-52"></i>52shuku: <strong>' + BG.fmt(d.n52) + "</strong> (" + p52 + "%)</span>" +
        '<span class="prop-leg"><i class="dot-jj"></i>JJWXC: <strong>' + BG.fmt(d.njj) + "</strong> (" + pjj + "%)</span>";
    } else {
      propCard.hidden = true;
    }

    // Status breakdown
    $("stat-statuses").innerHTML = d.statuses.map((st) => {
      const pct = d.total ? ((st[1] / d.total) * 100).toFixed(1) : "0.0";
      return (
        '<div class="status-chip-card">' +
        '<span class="status-chip-lbl">' + BG.esc(st[0]) + "</span>" +
        '<strong class="status-chip-val">' + BG.fmt(st[1]) + "</strong>" +
        '<span class="status-chip-pct">' + pct + "%</span>" +
        "</div>"
      );
    }).join("");

    // Page buckets
    $("stat-pages-bars").innerHTML = renderBars(d.pageBuckets, d.total);

    // Top 15 Genres
    $("stat-genres-bars").innerHTML = renderBars(d.topGenres, d.total);

    // Top 25 Tags
    $("stat-tags-bars").innerHTML = renderBars(d.topTags, d.total);

    // Top 10 Authors
    $("stat-authors-bars").innerHTML = renderBars(d.topAuthors, d.total, {
      linkAuthor: true,
      authorSplit: true,
      hidePct: true,
    });
  }

  async function init() {
    BG.initShell();
    const meta = await BG.loadMeta();
    const ver = meta.v ? "?v=" + encodeURIComponent(meta.v) : "";
    STATS = await fetch("data/stats.json" + ver).then((r) => r.json());

    const pills = $("stat-src-pills");
    pills.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ssrc]");
      if (!btn) return;
      curSrc = btn.getAttribute("data-ssrc");
      pills.querySelectorAll("[data-ssrc]").forEach((x) => x.classList.toggle("is-active", x === btn));
      render();
    });

    render();
    // Preload catalog quietly so Simpanan button activates
    BG.loadCatalog();
  }

  init();
})();
