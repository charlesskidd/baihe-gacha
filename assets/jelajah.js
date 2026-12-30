(() => {
  "use strict";
  const BG = window.BG;
  const { $, esc, fmt, norm } = BG;
  const PER_PAGE = 20, BATCH = 10;
  let META, ALL = [], SEARCH = [];
  let mode = "cari";

  const TROPES = [
    { cat: "romansa", id: "musuh", name: "Musuh Jadi Cinta", desc: "Dari perseteruan dan ketegangan menuju kedekatan.", re: /musuh jadi|musuh yang jadi|musuh menjadi|cinta (dan|&) benci|musuh bebuyutan|^rival$|^saingan$/i },
    { cat: "romansa", id: "menyelamatkan", name: "Saling Menyelamatkan", desc: "Kisah penebusan, pemulihan, dan saling menyembuhkan.", re: /saling menyelamatkan|menyembuhkan|penyembuhan|penebusan/i },
    { cat: "romansa", id: "teman", name: "Teman Masa Kecil", desc: "Pertemanan yang tumbuh sejak kecil lalu berubah menjadi cinta.", re: new RegExp("teman masa kecil|sahabat masa kecil|cinta masa kecil|teman seumur", "i") },
    { cat: "romansa", id: "usia", name: "Beda Usia / Kakak-Adik", desc: "Hubungan kakak-adik, senior-junior, dan pasangan dengan perbedaan usia.", re: new RegExp("beda usia|perbedaan usia|selisih usia|kakak perempuan|pasangan lebih muda|guru.*murid", "i") },
    { cat: "romansa", id: "rahasia", name: "Cinta Rahasia & Terpendam", desc: "Perasaan yang disimpan diam-diam dan cinta yang belum terucapkan.", re: new RegExp("cinta diam|terpendam|rahasia cinta|cinta rahasia|bertepuk sebelah|jatuh cinta sepihak|naksir|menaksir|cinta rahasia|suka diam", "i") },
    { cat: "romansa", id: "clbk", name: "CLBK (Cinta Lama Bersemi Kembali)", desc: "Pertemuan kembali setelah berpisah dan kesempatan kedua bagi cinta lama.", re: new RegExp("balikan|mantan|menyesal.*kembali|cinta lama|bertemu kembali|reunian|menyesal lalu mengejar kembali", "i") },
    { cat: "romansa", id: "kontrak", name: "Nikah Kontrak / Palsu", desc: "Pernikahan dan hubungan pura-pura yang berkembang menjadi perasaan sungguhan.", re: new RegExp("pernikahan kontrak|nikah kontrak|kontrak cinta|nikah dulu|pernikahan dulu|pasangan pura|pura-pura pacar|pernikahan politik|pacar palsu|pernikahan bisnis", "i") },
    { cat: "romansa", id: "kantor", name: "Kantor & Rekan Kerja", desc: "Romansa dan dinamika di tengah pekerjaan serta dunia perkantoran.", re: new RegExp("kantor|dunia kerja|rekan kerja|tempat kerja|\\bceo\\b|atasan|bawahan|pekerjaan", "i") },
    { cat: "romansa", id: "kampus", name: "Kampus & Sekolah", desc: "Kenangan masa muda, persahabatan, dan cinta di sekolah maupun kampus.", re: new RegExp("kampus|sekolah|universitas|mahasisw", "i") },
    { cat: "romansa", id: "tangguh", name: "Sama-Sama Tangguh (Kuat vs Kuat)", desc: "Dua tokoh sama-sama kuat yang berdiri sejajar dan saling mengimbangi.", re: new RegExp("sama-sama tangguh|sama-sama kuat|saling dominan|sama kuat|dua tokoh kuat", "i") },
    { cat: "dunia", id: "hiburan", name: "Dunia Hiburan", desc: "Kehidupan di balik layar, panggung, dan sorotan kamera.", re: /dunia hiburan|entertainment|aktris|selebritas|idola|industri film/i },
    { cat: "dunia", id: "sejarah", name: "Sejarah & Istana", desc: "Intrik kerajaan, kehidupan istana, dan kisah masa lampau.", re: /istana|sejarah|^kuno|kerajaan|bangsawan/i },
    { cat: "dunia", id: "republik", name: "Era Republik (Minguo)", desc: "Kisah cinta dan pergolakan pada masa awal republik.", re: new RegExp("republik|minguo|tahun 1920|tahun 1930", "i") },
    { cat: "dunia", id: "desa", name: "Kehidupan Desa & Bertani", desc: "Bercocok tanam, menetap di desa, dan membangun kehidupan sederhana.", re: new RegExp("bertani|bercocok tanam|pedesaan|\\bdesa\\b|pertanian", "i") },
    { cat: "dunia", id: "abo", name: "ABO / Omegaverse", desc: "Hubungan dalam dunia dengan tatanan Alpha, Beta, dan Omega.", re: new RegExp("^(?!.*bukan abo).*(?:\\babo\\b|omegaverse|\\bomega\\b|\\balpha\\b)", "i") },
    { cat: "dunia", id: "olahraga", name: "Olahraga & Kompetisi", desc: "Semangat bertanding, kerja sama tim, dan perjuangan mencapai kemenangan.", re: new RegExp("olahraga|\\bsport|atlet|kompetisi|esports|e-sports|bola basket|sepak bola|renang|bulu tangkis|voli|pertandingan", "i") },
    { cat: "dunia", id: "kuliner", name: "Kuliner & Memasak", desc: "Hidangan lezat, kegiatan memasak, dan kehangatan seputar makanan.", re: new RegExp("kuliner|memasak|makanan|kokku|\\bkoki\\b|restoran|juru masak|kue", "i") },
    { cat: "dunia", id: "hukum", name: "Hukum / Polisi / Militer", desc: "Kisah penegak hukum, pengacara, penyelidik, dan prajurit.", re: new RegExp("hukum|polisi|militer|pengacara|tentara|jenderal|penyidik|perang|intelijen|spionase", "i") },
    { cat: "dunia", id: "keluarga", name: "Keluarga & Pengasuhan", desc: "Membangun ikatan keluarga dan merawat anak bersama orang tersayang.", re: new RegExp("memiliki anak|punya anak|mengasuh|pengasuhan|membesarkan|memelihara anak|keluarga hangat|kehidupan keluarga|anak angkat|ibu tunggal|merawat anak|keluarga & anak", "i") },
    { cat: "fantasi", id: "transmigrasi", name: "Transmigrasi & Dunia Baru", desc: "Perjalanan ke dunia, zaman, atau cerita yang berbeda.", re: /transmigrasi|masuk (ke )?novel|lintas waktu|melintasi ruang|dunia lain|quick wear|jelajah dunia/i },
    { cat: "fantasi", id: "terlahir", name: "Kelahiran Kembali", desc: "Kesempatan kedua untuk mengubah takdir dan masa lalu.", re: /terlahir kembali|reinkarnasi|kelahiran kembali|kehidupan lalu|kehidupan lampau/i },
    { cat: "fantasi", id: "xianxia", name: "Xianxia & Kultivasi", desc: "Petualangan kultivasi, ilmu abadi, dan dunia fantasi timur.", re: /xianxia|kultivasi|kultivator/i },
    { cat: "fantasi", id: "kiamat", name: "Kiamat & Bertahan Hidup", desc: "Perjuangan bertahan ketika dunia berubah drastis.", re: /kiamat|apokal|zombie|bertahan hidup/i },
    { cat: "fantasi", id: "misteri", name: "Misteri & Investigasi", desc: "Teka-teki, rahasia tersembunyi, dan penyelidikan menegangkan.", re: /misteri|detektif|investigasi|kriminal/i },
    { cat: "fantasi", id: "sistem", name: "Sistem & Misi (Lintas Dunia)", desc: "Menjalankan misi dan menjelajahi berbagai dunia dengan bantuan sistem.", re: new RegExp("\\bsistem\\b|\\bmisi\\b|quick wear|transmigrasi cepat|cepat lewat|jelajah dunia", "i") },
    { cat: "fantasi", id: "infinite", name: "Aliran Tak Terbatas (Bertahan Hidup)", desc: "Melewati dunia berbahaya, permainan, dan ujian tanpa batas.", re: new RegExp("aliran tak terbatas|dunia tanpa batas|infinite|dunia tak terbatas|ruang tak terbatas|permainan bertahan hidup|permainan kabur|dunia game|permainan horor|permainan kebangkitan|· permainan$", "i") },
    { cat: "fantasi", id: "wuxia", name: "Wuxia & Dunia Persilatan", desc: "Perguruan silat, pendekar, dan pergulatan di dunia persilatan.", re: new RegExp("wuxia|persilatan|jianghu|pendekar|silat", "i") },
    { cat: "fantasi", id: "scifi", name: "Fiksi Ilmiah & Antariksa", desc: "Masa depan, teknologi canggih, dan petualangan di luar angkasa.", re: new RegExp("sci-fi|fiksi ilmiah|antarbintang|antar bintang|antariksa|luar angkasa|masa depan fiktif|masa depan alternatif|dunia masa depan|mecha|kecerdasan buatan|robot|interstellar", "i") },
    { cat: "fantasi", id: "gaib", name: "Siluman / Vampir / Gaib", desc: "Pertemuan dengan siluman, iblis, vampir, dan keberadaan supranatural.", re: new RegExp("siluman|vampir|iblis|supranatural|horor|hantu|gaib|makhluk halus|monster|monster", "i") },
    { cat: "suasana", id: "manis", name: "Santai & Manis", desc: "Cerita ringan, hangat, dan penuh momen menyenangkan.", re: /^ringan$|manis|santai|komedi|kocak|kehidupan sehari/i },
    { cat: "suasana", id: "tebal", name: "Super Tebal (≥ 300 Hal.)", desc: "Cerita panjang untuk menemani banyak waktu membaca.", test: b => b[5] >= 300 },
    { cat: "suasana", id: "ringkas", name: "Bacaan Ringkas (< 100 Hal.)", desc: "Cerita pendek yang mudah dinikmati di sela kesibukan.", test: b => b[5] > 0 && b[5] < 100 },
    { cat: "suasana", id: "komedi", name: "Komedi & Humor", desc: "Cerita kocak dan penuh humor yang mengundang tawa.", re: new RegExp("komedi|kocak|humor|^lucu$|situasi lucu", "i") },
    { cat: "suasana", id: "angst", name: "Menguras Air Mata (Angst)", desc: "Kisah emosional penuh kehilangan, kesedihan, dan penyesalan.", re: new RegExp("menyedihkan|cinta penuh derita|kisah penuh derita|tragedi|tragis|angst|menyayat|sedih|menyakitkan", "i") },
    { cat: "suasana", id: "maraton", name: "Karya Tamat Siap Dibaca Panjang", desc: "Novel tamat dengan setidaknya 200 halaman untuk dibaca tanpa menunggu.", test: b => b[6] === 0 && b[5] >= 200 },
    { cat: "suasana", id: "ekstra", name: "Ekstra Tebal (≥ 500 Hal.)", desc: "Kisah sangat panjang untuk menemani membaca yang panjang.", test: b => b[5] >= 500 },
  ];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Each book gets a random rank so filtering preserves a stable shuffle.
  const RANKS = new Map();
  function rerank() { ALL.forEach(b => RANKS.set(b[0], Math.random())); }
  function ordered(list) { return list.sort((a, b) => RANKS.get(a[0]) - RANKS.get(b[0])); }

  const search = { src: "all", genre: "", tags: new Set(), tagMode: "and", page: 1, results: [] };
  const feed = { list: [], shown: 0 };
  const kurasi = { id: "", src: "all", view: "daftar", page: 1, list: [], shown: 0 };

  function sourceOK(b, src) { return src === "all" || (src === "52" ? b[1] === 0 : b[1] === 1); }
  function setActive(group, attr, value) {
    document.querySelectorAll("[" + attr + "]").forEach(el => {
      if (group && !el.closest("#" + group)) return;
      const active = el.getAttribute(attr) === value;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function saveButton(b) {
    const saved = BG.isSaved(b[0]);
    return '<button type="button" class="btn-outline j-save' + (saved ? " is-saved" : "") + '" data-jsave="' + esc(b[0]) + '" aria-pressed="' + saved + '">' +
      (saved ? "✓ Tersimpan" : "♥ Simpan") + "</button>";
  }
  function authorLink(b) {
    return '<a class="author-inline-link" href="penulis.html?q=' + encodeURIComponent(b[4]) + '">' + esc(b[4]) + "</a>";
  }
  function badges(b) {
    return '<div class="result-badges"><span class="src-badge ' + BG.srcClass(b) + '">' + BG.srcName(b) + "</span>" +
      (b[5] ? '<span class="meta-pill">' + fmt(b[5]) + " hal.</span>" : "") +
      '<span class="meta-pill">' + esc(BG.statusName(b)) + "</span></div>";
  }
  function tagsHTML(b, max = 5) {
    const ts = BG.tagNames(b);
    if (!ts.length) return "";
    return '<div class="tag-row j-tags">' + ts.slice(0, max).map(t => '<span class="tag-chip">' + esc(t) + "</span>").join("") +
      (ts.length > max ? '<span class="tag-chip">+' + (ts.length - max) + "</span>" : "") + "</div>";
  }
  function listCard(b) {
    return '<article class="j-card" data-jcard="' + esc(b[0]) + '">' +
      '<div class="j-cover" data-detail="' + esc(b[0]) + '" role="button" tabindex="0" aria-label="Lihat detail novel">' + BG.coverHTML(b) + "</div>" +
      '<div class="j-card-info">' + badges(b) +
      '<h3><button type="button" class="j-title" data-detail="' + esc(b[0]) + '">' + esc(b[2]) + "</button></h3>" +
      '<p class="j-author">' + authorLink(b) + "</p>" +
      '<p class="j-genre">' + esc(BG.genreName(b)) + "</p>" +
      tagsHTML(b, 4) +
      '<div class="j-card-actions">' + saveButton(b) +
      '<button type="button" class="btn-ghost" data-detail="' + esc(b[0]) + '">Lihat Detail</button></div>' +
      "</div></article>";
  }
  function feedCard(b) {
    return '<article class="j-post" data-feed-id="' + esc(b[0]) + '">' +
      '<div class="j-post-head">' +
      '<div class="j-cover" data-detail="' + esc(b[0]) + '" role="button" tabindex="0" aria-label="Lihat detail novel">' + BG.coverHTML(b) + "</div>" +
      '<div class="j-card-info"><h3><button type="button" class="j-title" data-detail="' + esc(b[0]) + '">' + esc(b[2]) + "</button></h3>" +
      '<p class="j-author">' + authorLink(b) + "</p>" + badges(b) +
      '<p class="j-genre">' + esc(BG.genreName(b)) + "</p></div></div>" +
      tagsHTML(b, 6) +
      '<div class="j-synopsis" data-syn="' + esc(b[0]) + '" data-state="pending"><p class="muted">Memuat sinopsis…</p></div>' +
      '<div class="j-post-actions">' + saveButton(b) +
      '<a class="btn-outline" href="kembaran.html?id=' + encodeURIComponent(b[0]) + '">Cari Kembaran</a>' +
      '<a class="btn-primary" href="' + esc(b[9]) + '" target="_blank" rel="noopener noreferrer">Baca ↗</a></div>' +
      "</article>";
  }

  const empty = '<div class="empty-box">Tidak ada novel yang cocok. Coba ubah pencarian atau filter.</div>';

  function renderPager(id, total, page) {
    const el = $(id);
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    el.hidden = pages <= 1;
    el.querySelector(".pager-info").textContent = "Halaman " + fmt(page) + " dari " + fmt(pages);
    el.querySelector('[data-page="-1"]').disabled = page <= 1;
    el.querySelector('[data-page="1"]').disabled = page >= pages;
  }
  function renderPaged(listId, pagerId, list, page) {
    const part = list.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    $(listId).innerHTML = part.length ? part.map(listCard).join("") : empty;
    renderPager(pagerId, list.length, page);
  }

  // Lazy, deduplicated synopsis loading.
  let queue = new Set();
  let queueTimer = null;
  const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        enqueue(entry.target);
      }
    });
  }, { rootMargin: "350px 0px" }) : null;

  function clearFeed(id) {
    $(id).querySelectorAll("[data-syn]").forEach(el => observer && observer.unobserve(el));
    $(id).innerHTML = "";
  }
  function enqueue(el) {
    queue.add(el);
    if (!queueTimer) queueTimer = setTimeout(flushQueue, 30);
  }
  function shorten(text) {
    if (text.length <= 500) return text;
    let cut = text.slice(0, 480);
    const last = cut.search(/\s+\S*$/);
    if (last > 300) cut = cut.slice(0, last);
    return cut.trimEnd() + "…";
  }
  function paragraphs(text) {
    return text.split(/\n+/).filter(s => s.trim()).map(s => "<p>" + esc(s.trim()) + "</p>").join("");
  }
  function flushQueue() {
    queueTimer = null;
    const items = Array.from(queue).filter(el => el.isConnected);
    queue = new Set();
    const groups = new Map();
    items.forEach(el => {
      const b = BG.getById().get(el.dataset.syn);
      if (!b) return;
      el.dataset.state = "loading";
      if (!groups.has(b[12])) groups.set(b[12], []);
      groups.get(b[12]).push({ el, b });
    });
    groups.forEach(async group => {
      const results = group.map(async ({ el, b }) => {
        try {
          const full = await BG.loadSynopsis(b);
          if (!el.isConnected) return;
          renderSynopsis(el, b, full || b[11] || "Sinopsis tidak tersedia.", false);
          el.dataset.state = "loaded";
        } catch {
          if (!el.isConnected) return;
          el.dataset.state = "error";
          el.innerHTML = '<p class="muted">Sinopsis lengkap gagal dimuat.</p><button type="button" class="j-expand" data-retry>Coba Lagi</button>';
        }
      });
      await Promise.all(results);
    });
  }
  const expandedText = new WeakMap();
  function renderSynopsis(el, b, text, expanded) {
    expandedText.set(el, text);
    const long = text.length > 500;
    el.innerHTML = paragraphs(long && !expanded ? shorten(text) : text) +
      (long ? '<button type="button" class="j-expand" data-expand aria-expanded="' + expanded + '">' +
        (expanded ? "Tampilkan lebih sedikit" : "Tampilkan selengkapnya") + "</button>" : "");
  }

  function appendFeed(state, listId, moreId, countId) {
    const part = state.list.slice(state.shown, state.shown + BATCH);
    if (!state.list.length) {
      $(listId).innerHTML = empty;
    } else {
      const holder = document.createElement("template");
      holder.innerHTML = part.map(feedCard).join("");
      const nodes = Array.from(holder.content.querySelectorAll("[data-syn]"));
      $(listId).appendChild(holder.content);
      nodes.forEach(el => observer ? observer.observe(el) : enqueue(el));
    }
    state.shown += part.length;
    $(moreId).hidden = state.shown >= state.list.length;
    $(countId).textContent = "Menampilkan " + fmt(state.shown) + " dari " + fmt(state.list.length) + " novel";
  }

  const URL_INDEX = new Map();
  const SLUG_INDEX = new Map();
  function addIndex(map, key, b) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(b);
  }
  function decodePath(path) {
    try { path = decodeURIComponent(path); } catch {}
    return path.toLowerCase().replace(/\/+$/, "");
  }
  function buildLinkIndex() {
    ALL.forEach(b => {
      if (b[1] !== 0 || !b[9]) return;
      try {
        const path = decodePath(new URL(b[9]).pathname);
        addIndex(URL_INDEX, path, b);
        const slug = path.split("/").pop().replace(/\.html?$/, "");
        if (slug) addIndex(SLUG_INDEX, slug, b);
      } catch {}
    });
  }

  function findLinkedBooks(raw) {
    const q = String(raw || "").trim();
    if (!q) return [];
    const BY_ID = BG.getById();
    if (BY_ID.has(q)) return [BY_ID.get(q)];

    const extracted = q.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:52shuku\.(?:net|com)|jjwxc\.net)(?:\/[^\s<>"']*)?/i);
    const link = extracted ? extracted[0] : q;
    let jj = link.match(/(?:book2\/|novelid=)(\d+)/i) || (/^\d+$/.test(q) ? [q, q] : null);
    if (jj) {
      const hit = BY_ID.get("jj:" + jj[1]);
      if (hit) return [hit];
    }

    if (extracted && /52shuku/i.test(link)) {
      try {
        const url = new URL(/^https?:\/\//i.test(link) ? link : "https://" + link);
        const path = decodePath(url.pathname);
        if (URL_INDEX.has(path)) return URL_INDEX.get(path).slice();
        const last = path.split("/").pop();
        if (last && path.split("/").filter(Boolean).length > 1) {
          const slug = last.replace(/\.html?$/, "");
          if (SLUG_INDEX.has(slug)) {
            const matches = SLUG_INDEX.get(slug);
            if (matches.length === 1) return matches.slice();
          }
        }
      } catch {}
    }
    const shared = BG.parseUrlOrIdToBook(q);
    if (shared) return [shared];

    // Bare 52shuku slug, optionally with .html or its catalog path.
    if (/^(?:\/?gl\/)?(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.html?)?\/?$/i.test(q)) {
      const path = decodePath("/" + q.replace(/^\/+/, ""));
      if (URL_INDEX.has(path)) return URL_INDEX.get(path).slice();
      const bare = q.replace(/\.html?$/i, "").toLowerCase();
      if (!bare.includes("/") && SLUG_INDEX.has(bare)) return SLUG_INDEX.get(bare).slice();
    }
    return [];
  }

  // Unified search
  function numeric(id) {
    const v = $(id).value;
    return v === "" ? null : Number(v);
  }
  function applySearch(resetPage = true) {
    if (resetPage) search.page = 1;
    const raw = $("j-search").value.trim();
    const linked = raw ? findLinkedBooks(raw) : [];
    const linkedIds = new Set(linked.map(b => b[0]));
    const isLink = /(?:https?:\/\/|52shuku\.|jjwxc\.|book2\/|novelid=)/i.test(raw) || (BG.getById().has(raw));
    const terms = norm(raw).split(/\s+/).filter(Boolean);
    const status = $("j-status").value;
    const min = numeric("j-min"), max = numeric("j-max");
    const tags = Array.from(search.tags);
    const invalid = min !== null && max !== null && min > max;
    $("j-range-error").hidden = !invalid;

    search.results = [];
    if (!invalid) {
      for (let i = 0; i < ALL.length; i++) {
        const b = ALL[i];
        if (!sourceOK(b, search.src)) continue;
        if (search.genre !== "" && String(b[7]) !== search.genre) continue;
        if (status !== "" && String(b[6]) !== status) continue;
        if (min !== null && (!b[5] || b[5] < min)) continue;
        if (max !== null && (!b[5] || b[5] > max)) continue;
        if (linkedIds.has(b[0])) {
          // Exact link or ID match is kept above regular text results.
        } else if (isLink) continue;
        else if (terms.length && !terms.every(t => SEARCH[i].includes(t))) continue;
        if (tags.length) {
          const bt = b[8] || [];
          const ok = search.tagMode === "and" ? tags.every(t => bt.includes(t)) : tags.some(t => bt.includes(t));
          if (!ok) continue;
        }
        search.results.push(b);
      }
    }
    const sort = $("j-sort").value;
    if (sort === "thick") search.results.sort((a, b) => (b[5] || 0) - (a[5] || 0));
    else if (sort === "thin") search.results.sort((a, b) => (a[5] || Infinity) - (b[5] || Infinity));
    else if (sort === "title") search.results.sort((a, b) => a[2].localeCompare(b[2], "id"));
    else ordered(search.results);

    const active = (status !== "" ? 1 : 0) + (min !== null || max !== null ? 1 : 0) + (tags.length ? 1 : 0) + (sort !== "random" ? 1 : 0);
    $("j-filter-count").hidden = !active;
    $("j-filter-count").textContent = String(active);
    $("j-search-status").textContent = fmt(search.results.length) + " novel ditemukan";
    const notice = $("j-link-notice");
    notice.hidden = true;
    notice.innerHTML = "";
    $("j-link-hidden").hidden = true;
    $("j-link-hidden").innerHTML = "";
    if (linkedIds.size) {
      const matched = linked.filter(b => search.results.includes(b));
      search.results = matched.concat(search.results.filter(b => !linkedIds.has(b[0])));
      const hidden = linked.filter(b => !matched.includes(b));
      if (hidden.length) {
        notice.hidden = false;
        notice.innerHTML = '<span>Novel dari tautan atau ID ini ditemukan, tetapi tidak sesuai dengan filter aktif.</span> <button type="button" class="j-expand" id="j-show-linked">Tampilkan tanpa filter</button>';
        $("j-link-hidden").hidden = false;
        $("j-link-hidden").innerHTML = hidden.map(listCard).join("");
      } else {
        notice.hidden = false;
        notice.textContent = "Novel ditemukan melalui tautan atau ID.";
      }
    } else if (isLink) {
      notice.hidden = false;
      notice.textContent = "Novel dengan tautan ini tidak ditemukan dalam katalog.";
    }
    renderPaged("j-search-results", "j-search-pager", search.results, search.page);
  }

  function renderTagPicker() {
    const q = norm($("j-tag-search").value.trim());
    const selected = Array.from(search.tags);
    $("j-selected-tags").innerHTML = selected.length
      ? selected.map(i => '<button type="button" class="pill is-active j-pill" data-jtag="' + i + '" aria-label="Hapus tag ' + esc(META.tags[i][0]) + '">' + esc(META.tags[i][0]) + " ×</button>").join("")
      : '<span class="small muted">Belum ada tag dipilih.</span>';
    const matches = [];
    for (let i = 0; i < META.tags.length; i++) {
      if (search.tags.has(i)) continue;
      if (!q || norm(META.tags[i][0]).includes(q)) matches.push(i);
      if (matches.length >= 30) break;
    }
    $("j-tag-options").innerHTML = matches.length
      ? matches.map(i => '<button type="button" class="pill j-pill" data-jtag="' + i + '">' + esc(META.tags[i][0]) + ' <span class="j-tag-count">' + fmt(META.tags[i][1]) + "</span></button>").join("")
      : '<span class="small muted">Tag tidak ditemukan.</span>';
  }

  function resetSearch() {
    search.src = "all"; search.genre = ""; search.tags.clear(); search.tagMode = "and";
    ["j-search", "j-genre-filter", "j-status", "j-thickness", "j-min", "j-max", "j-tag-search"].forEach(id => $(id).value = "");
    $("j-sort").value = "random";
    setActive("j-search-src", "data-jsearch-src", "all");
    setActive("j-tag-mode", "data-jtagmode", "and");
    renderTagPicker();
    applySearch();
  }

  function buildFeed() {
    const src = feed.src || "all";
    const genre = $("j-feed-genre").value;
    const thick = $("j-feed-thickness").value;
    const ranges = { lt100: [1, 99], "100": [100, 199], "200": [200, 299], "300": [300, Infinity] };
    const range = ranges[thick];
    feed.list = shuffle(ALL.filter(b => sourceOK(b, src) &&
      (genre === "" || String(b[7]) === genre) &&
      (!range || (b[5] >= range[0] && b[5] <= range[1]))));
    feed.shown = 0;
    clearFeed("j-feed-list");
    appendFeed(feed, "j-feed-list", "j-feed-more", "j-feed-status");
  }

  // Curated shelves
  function prepareTropes() {
    TROPES.forEach(t => {
      if (t.test) t.books = ALL.filter(t.test);
      else {
        const tagSet = new Set(), genreSet = new Set();
        META.tags.forEach((x, i) => { if (t.re.test(x[0])) tagSet.add(i); });
        META.genres.forEach((x, i) => { if (t.re.test(x[0])) genreSet.add(i); });
        t.books = ALL.filter(b => genreSet.has(b[7]) || (b[8] || []).some(i => tagSet.has(i)));
      }
      t.books = shuffle(t.books);
    });
    $("j-shelves").innerHTML = TROPES.filter(t => t.books.length).map(t => {
      const n52 = t.books.filter(b => b[1] === 0).length;
      const preview = t.books.slice(0, 3);
      return '<button type="button" class="j-shelf" data-shelf="' + t.id + '" data-shelf-cat="' + t.cat + '">' +
        '<span class="j-shelf-top"><strong>' + esc(t.name) + '</strong><span class="j-shelf-arrow" aria-hidden="true">→</span></span>' +
        '<span class="j-shelf-desc">' + esc(t.desc) + "</span>" +
        '<span class="j-shelf-preview">' + preview.map(b => "<span>" + esc(b[2]) + "</span>").join("") + "</span>" +
        '<span class="j-shelf-count">' + fmt(t.books.length) + " novel</span>" +
        '<span class="j-shelf-split">52shuku: ' + fmt(n52) + " · JJWXC: " + fmt(t.books.length - n52) + "</span>" +
        "</button>";
    }).join("");
  }

  function openShelf(id, writeURL = true) {
    const t = TROPES.find(x => x.id === id);
    if (!t) return;
    kurasi.id = id; kurasi.src = "all"; kurasi.view = "daftar"; kurasi.page = 1; kurasi.shown = 0; clearFeed("j-shelf-feed");
    $("j-shelves").hidden = true;
    $("j-kurasi-filter").hidden = true;
    $("j-shelf-detail").hidden = false;
    $("j-shelf-title").textContent = t.name;
    $("j-shelf-desc").textContent = t.desc;
    if (writeURL) updateURL(true);
    renderShelf();
    scrollTop();
  }
  function closeShelf(writeURL = true) {
    kurasi.id = "";
    clearFeed("j-shelf-feed");
    $("j-shelf-detail").hidden = true;
    $("j-shelves").hidden = false;
    $("j-kurasi-filter").hidden = false;
    if (writeURL) updateURL(true);
  }
  function filterShelf() {
    const t = TROPES.find(x => x.id === kurasi.id);
    kurasi.list = t ? t.books.filter(b => sourceOK(b, kurasi.src)) : [];
    kurasi.page = 1;
    kurasi.shown = 0;
    clearFeed("j-shelf-feed");
  }
  function renderShelf() {
    const t = TROPES.find(x => x.id === kurasi.id);
    if (!t) return;
    kurasi.list = t.books.filter(b => sourceOK(b, kurasi.src));
    setActive("j-shelf-src", "data-jshelf-src", kurasi.src);
    setActive("j-shelf-view", "data-jview", kurasi.view);
    const isFeed = kurasi.view === "feed";
    $("j-shelf-list").hidden = isFeed;
    $("j-shelf-pager").hidden = isFeed;
    $("j-shelf-feed-wrap").hidden = !isFeed;
    $("j-shelf-status").textContent = fmt(kurasi.list.length) + " novel dalam kurasi ini";
    if (isFeed) {
      if (kurasi.shown === 0) {
        clearFeed("j-shelf-feed");
        appendFeed(kurasi, "j-shelf-feed", "j-shelf-more", "j-shelf-feed-status");
      }
    } else {
      renderPaged("j-shelf-list", "j-shelf-pager", kurasi.list, kurasi.page);
    }
  }

  function scrollTop() {
    const nav = document.querySelector(".site-header");
    const offset = nav ? nav.getBoundingClientRect().height : 0;
    const y = $("j-subnav").getBoundingClientRect().top + window.scrollY - offset - 10;
    window.scrollTo({ top: Math.max(0, y), behavior: "auto" });
  }

  function updateURL(push) {
    const url = new URL(location.href);
    url.searchParams.set("mode", mode);
    if (mode === "kurasi" && kurasi.id) url.searchParams.set("rak", kurasi.id);
    else url.searchParams.delete("rak");
    if (push) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }

  function setMode(next, writeURL = true) {
    if (!["cari", "cuplikan", "kurasi", "racik", "bandingkan", "antitag", "sinopsis", "permata", "genre"].includes(next)) next = "cari";
    mode = next;
    ["cari", "cuplikan", "kurasi", "racik", "bandingkan", "antitag", "sinopsis", "permata", "genre"].forEach(m => {
      if ($("j-" + m)) $("j-" + m).hidden = m !== mode;
    });
    document.dispatchEvent(new CustomEvent("jx-mode", { detail: mode }));
    document.querySelectorAll("[data-jmode]").forEach(btn => {
      const active = btn.dataset.jmode === mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    if (mode === "cuplikan" && !feed.initialized) {
      feed.initialized = true;
      buildFeed();
    }
    if (writeURL) updateURL(true);
  }

  function readURL() {
    const p = new URLSearchParams(location.search);
    setMode(p.get("mode") || "cari", false);
    const shelf = p.get("rak");
    if (mode === "kurasi" && shelf && TROPES.some(t => t.id === shelf)) {
      if (kurasi.id !== shelf) openShelf(shelf, false);
    } else if (kurasi.id && mode === "kurasi") closeShelf(false);
  }

  function bind() {
    $("j-subnav").addEventListener("click", e => {
      const btn = e.target.closest("[data-jmode]");
      if (btn && btn.dataset.jmode !== mode) setMode(btn.dataset.jmode);
    });
    window.addEventListener("popstate", readURL);

    let timer;
    $("j-search").addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => applySearch(), 150);
    });
    $("j-search").addEventListener("keydown", e => {
      if (e.key === "Enter") { clearTimeout(timer); applySearch(); e.target.blur(); }
    });
    $("j-link-notice").addEventListener("click", e => {
      if (!e.target.closest("#j-show-linked")) return;
      const value = $("j-search").value;
      resetSearch();
      $("j-search").value = value;
      applySearch();
    });
    $("j-search-src").addEventListener("click", e => {
      const b = e.target.closest("[data-jsearch-src]");
      if (!b) return;
      search.src = b.dataset.jsearchSrc;
      setActive("j-search-src", "data-jsearch-src", search.src);
      applySearch();
    });
    ["j-genre-filter", "j-status", "j-sort"].forEach(id => $(id).addEventListener("change", () => {
      search.genre = $("j-genre-filter").value;
      applySearch();
    }));
    $("j-thickness").addEventListener("change", e => {
      const ranges = { "": ["", ""], lt100: ["1", "99"], "100": ["100", "199"], "200": ["200", "299"], "300": ["300", ""], "500": ["500", ""] };
      const r = ranges[e.target.value] || ["", ""];
      $("j-min").value = r[0]; $("j-max").value = r[1];
      applySearch();
    });
    ["j-min", "j-max"].forEach(id => $(id).addEventListener("input", () => {
      $("j-thickness").value = "";
      clearTimeout(timer);
      timer = setTimeout(() => applySearch(), 180);
    }));
    $("j-tag-search").addEventListener("input", renderTagPicker);
    $("j-advanced").addEventListener("click", e => {
      const tag = e.target.closest("[data-jtag]");
      if (tag) {
        const i = Number(tag.dataset.jtag);
        if (search.tags.has(i)) search.tags.delete(i); else search.tags.add(i);
        renderTagPicker(); applySearch();
        return;
      }
      const tm = e.target.closest("[data-jtagmode]");
      if (tm) {
        search.tagMode = tm.dataset.jtagmode;
        setActive("j-tag-mode", "data-jtagmode", search.tagMode);
        applySearch();
      }
    });
    document.querySelectorAll("[data-jreset]").forEach(b => b.addEventListener("click", resetSearch));

    $("j-feed-src").addEventListener("click", e => {
      const b = e.target.closest("[data-jfeed-src]");
      if (!b) return;
      feed.src = b.dataset.jfeedSrc;
      setActive("j-feed-src", "data-jfeed-src", feed.src);
      buildFeed();
    });
    ["j-feed-genre", "j-feed-thickness"].forEach(id => $(id).addEventListener("change", buildFeed));
    $("j-feed-shuffle").addEventListener("click", buildFeed);
    $("j-feed-more").addEventListener("click", () => appendFeed(feed, "j-feed-list", "j-feed-more", "j-feed-status"));

    function filterShelves(cat) {
      let count = 0;
      document.querySelectorAll("#j-shelves [data-shelf]").forEach(el => {
        const show = cat === "all" || el.dataset.shelfCat === cat;
        el.hidden = !show;
        if (show) count++;
      });
      setActive("j-kurasi-cats", "data-jcat", cat);
      $("j-kurasi-count").textContent = fmt(count) + " koleksi tematik";
    }
    filterShelves("all");
    $("j-kurasi-cats").addEventListener("click", e => {
      const btn = e.target.closest("[data-jcat]");
      if (btn) filterShelves(btn.dataset.jcat);
    });
    $("j-shelves").addEventListener("click", e => {
      const b = e.target.closest("[data-shelf]");
      if (b) openShelf(b.dataset.shelf);
    });
    $("j-shelf-back").addEventListener("click", () => { closeShelf(); scrollTop(); });
    $("j-shelf-src").addEventListener("click", e => {
      const b = e.target.closest("[data-jshelf-src]");
      if (!b) return;
      kurasi.src = b.dataset.jshelfSrc;
      filterShelf(); renderShelf();
    });
    $("j-shelf-view").addEventListener("click", e => {
      const b = e.target.closest("[data-jview]");
      if (!b) return;
      kurasi.view = b.dataset.jview;
      renderShelf();
    });
    $("j-shelf-more").addEventListener("click", () => appendFeed(kurasi, "j-shelf-feed", "j-shelf-more", "j-shelf-feed-status"));
    $("j-shelf-shuffle").addEventListener("click", () => {
      const t = TROPES.find(x => x.id === kurasi.id);
      if (!t) return;
      t.books = shuffle(t.books);
      filterShelf(); renderShelf();
    });

    [["j-search-pager", search, () => renderPaged("j-search-results", "j-search-pager", search.results, search.page), () => search.results.length],
     ["j-shelf-pager", kurasi, () => renderPaged("j-shelf-list", "j-shelf-pager", kurasi.list, kurasi.page), () => kurasi.list.length]
    ].forEach(([id, state, render, total]) => {
      $(id).addEventListener("click", e => {
        const b = e.target.closest("[data-page]");
        if (!b) return;
        const next = state.page + Number(b.dataset.page);
        if (next < 1 || next > Math.ceil(total() / PER_PAGE)) return;
        state.page = next;
        render(); scrollTop();
      });
    });

    $("main").addEventListener("click", e => {
      const ex = e.target.closest("[data-expand]");
      if (ex) {
        const el = ex.closest("[data-syn]");
        renderSynopsis(el, BG.getById().get(el.dataset.syn), expandedText.get(el), ex.getAttribute("aria-expanded") !== "true");
        return;
      }
      const retry = e.target.closest("[data-retry]");
      if (retry) {
        const el = retry.closest("[data-syn]");
        el.dataset.state = "pending";
        el.innerHTML = '<p class="muted">Memuat sinopsis…</p>';
        enqueue(el);
        return;
      }
      if (e.target.closest("a, button, input, select, textarea, label")) return;
      const card = e.target.closest("[data-jcard]");
      if (card) BG.openDetail(card.dataset.jcard);
    });
    $("main").addEventListener("keydown", e => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".j-cover[data-detail]")) {
        e.preventDefault();
        BG.openDetail(e.target.dataset.detail);
      }
    });
  }

  async function init() {
    BG.initShell();
    try {
      const data = await BG.loadCatalog();
      META = data.META; ALL = data.ALL;
      rerank();
      SEARCH = ALL.map(b => norm(b[2] + " " + b[3] + " " + b[4]));
    buildLinkIndex();
      $("hero-total").textContent = fmt(META.n);
      const genres = META.genres.map((g, i) => ({ g, i })).sort((a, b) => a.g[0].localeCompare(b.g[0], "id"));
      const opts = '<option value="">Semua Genre</option>' + genres.map(({g, i}) =>
        '<option value="' + i + '">' + esc(g[0]) + " (" + fmt(g[1]) + ")</option>").join("");
      $("j-genre-filter").innerHTML = opts;
      $("j-feed-genre").innerHTML = opts;
      $("j-status").innerHTML = '<option value="">Semua Status</option>' + META.statuses.map((s, i) =>
        '<option value="' + i + '">' + esc(s) + "</option>").join("");
      bind();
      renderTagPicker();
      applySearch();
      prepareTropes();
      $("j-loading").hidden = true;
      document.querySelectorAll("#main .j-controls input, #main select, #main .j-controls button").forEach(el => el.disabled = false);
      $("j-subnav").querySelectorAll("button").forEach(el => el.disabled = false);
      readURL();
      const initialQuery = (new URLSearchParams(location.search).get("q") || "").trim();
      if (initialQuery && mode === "cari") {
        $("j-search").value = initialQuery;
        applySearch();
        scrollTop();
      }
    } catch (err) {
      console.error(err);
      $("j-loading").hidden = false;
      $("j-loading").textContent = "Katalog gagal dimuat. Muat ulang halaman untuk mencoba lagi.";
    }
  }
  window.JX = { listCard, feedCard, appendFeed, clearFeed, findLinkedBooks, shuffle };
  init();
})();
