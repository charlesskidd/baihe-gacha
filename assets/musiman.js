(() => {
  "use strict";
  const { $, esc, fmt } = BG;
  const MONTHS = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
  const PAGE = 12, PREVIEW = 10;
  const CJK = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
  const CJK_ALL = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]+/g;
  let current = jakartaMonth(), selected = current, active = "", pageNo = 1;
  let data = null, books = new Map(), lastCard = null;

  function jakartaMonth() {
    return Number(new Intl.DateTimeFormat("en-US", {timeZone:"Asia/Jakarta", month:"numeric"}).format(new Date()));
  }
  function readable(raw, fallback="") {
    const s = String(raw || "").trim();
    if (!CJK.test(s)) return s;
    if (data && data.authors && data.authors[s]) return data.authors[s];
    const t = s.replace(/[（(][^()（）]*[)）]/g, x => CJK.test(x) ? "" : x);
    const parts = t.split(" · ");
    const latin = parts.filter(p => p.trim() && !CJK.test(p));
    const result = parts.length > 1 && latin.length ? latin.join(" · ") :
      t.replace(/[。！？]/g, ".").replace(/[，、]/g, ", ").replace(/[：]/g, ": ")
       .replace(/[「」『』《》【】“”]/g, "").replace(CJK_ALL, " ");
    return result.replace(/[ \t]+/g," ").replace(/^[\s·,:;\-]+|[\s·,:;\-]+$/g,"").trim() || fallback;
  }
  function shelves() { return data ? (data.months[String(selected)] || []) : []; }
  function idsOf(s) { return s.ids.filter(id => books.has(id)); }

  function card(id, list=false) {
    const b = books.get(id);
    const title = readable(b[2], "Novel tanpa judul terjemahan");
    const author = readable(b[4], "Penulis tidak tercantum");
    const seen = new Set();
    const tags = BG.tagNames(b).filter(t => {
      const k=String(t).trim().toLocaleLowerCase("id");
      if (!t || CJK.test(t) || seen.has(k)) return false;
      seen.add(k); return true;
    }).slice(0,list ? 3 : 2);
    const display=b.slice(); display[2]=title; display[4]=author;
    const hook=list ? readable(b[11]) : "";
    return '<article class="'+(list?'era-card':'mu-card')+'" role="button" tabindex="0" data-detail="'+esc(id)+'" aria-label="Lihat detail '+esc(title)+'">'+
      '<div class="'+(list?'era-cover':'mu-cover')+'" aria-hidden="true">'+BG.coverHTML(display)+'</div>'+
      '<div class="'+(list?'era-card-info':'mu-info')+'">'+(list?'<div class="era-meta"><span>'+esc(BG.srcName(b))+'</span><span aria-hidden="true">·</span><span>'+esc(BG.statusName(b))+'</span></div>':'')+
      '<h3>'+esc(title)+'</h3><p class="era-author">'+esc(author)+'</p>'+
      (hook?'<p class="era-hook">'+esc(hook)+'</p>':'')+
      (tags.length?'<div class="era-tags">'+tags.map(t=>'<span>'+esc(t)+'</span>').join("")+'</div>':'')+
      '</div></article>';
  }

  function writeURL(push=false) {
    const u=new URL(location.href);
    if(selected===current) u.searchParams.delete("bulan"); else u.searchParams.set("bulan",String(selected));
    if(active) u.searchParams.set("rak",active); else u.searchParams.delete("rak");
    if(active && pageNo>1) u.searchParams.set("hal",String(pageNo)); else u.searchParams.delete("hal");
    history[push?"pushState":"replaceState"](null,"",u);
  }
  function readURL() {
    const p=new URLSearchParams(location.search);
    const m=Number(p.get("bulan"));
    selected=Number.isInteger(m)&&m>=1&&m<=12?m:current;
    active=p.get("rak")||"";
    pageNo=Math.max(1,parseInt(p.get("hal")||"1",10)||1);
  }

  function render() {
    const isCurrent=selected===current;
    $("mu-title").textContent=(isCurrent?"Rak Bulan Ini · ":"Rak Bulan ")+MONTHS[selected-1];
    $("mu-desc").textContent=isCurrent
      ? "Pilihan bacaan sesuai suasana bulan ini. Rak berganti otomatis setiap awal bulan, mengikuti waktu WIB."
      : "Kamu sedang melihat koleksi bulan "+MONTHS[selected-1]+". Saat ini masih bulan "+MONTHS[current-1]+" (WIB).";
    $("mu-current").hidden=isCurrent;
    $("mu-hero").dataset.season=selected===12||selected<=2?"awal":selected<=5?"hujan":selected<=8?"panas":"akhir";
    const row=$("mu-months");
    row.innerHTML=MONTHS.map((m,i)=>{
      const n=i+1;
      return '<button type="button" class="mu-month'+(n===selected?' is-active':'')+'" data-month="'+n+'" aria-pressed="'+(n===selected)+'"'+(n===current?' aria-current="date"':'')+'>'+m+(n===current?'<small>Bulan ini</small>':'')+'</button>';
    }).join("");
    const chip=row.querySelector(".is-active");
    if(chip) row.scrollLeft=chip.offsetLeft-row.offsetLeft-row.clientWidth/2+chip.clientWidth/2;
    if(!data)return;

    const list=shelves();
    const shelf=list.find(s=>s.id===active);
    if(!shelf)active="";
    $("mu-shelves").hidden=!!shelf;
    $("mu-all").hidden=!shelf;
    $("mu-status").textContent=list.length?"":"Belum ada rak untuk bulan ini.";
    if(shelf) {
      const ids=idsOf(shelf), total=Math.max(1,Math.ceil(ids.length/PAGE));
      pageNo=Math.min(pageNo,total);
      const start=(pageNo-1)*PAGE;
      $("mu-return").textContent=isCurrent?"‹ Kembali ke semua rak bulan ini":"‹ Kembali ke semua rak "+MONTHS[selected-1];
      $("mu-all-title").textContent=shelf.title;
      $("mu-all-desc").textContent=shelf.desc;
      $("mu-all-count").textContent=(ids.length?(start+1)+"–"+Math.min(start+PAGE,ids.length)+" dari ":"")+fmt(ids.length)+" novel · Terpopuler di atas";
      $("mu-list").innerHTML=ids.slice(start,start+PAGE).map(id=>card(id,true)).join("");
      const pages=new Set([1,total,pageNo-1,pageNo,pageNo+1].filter(n=>n>=1&&n<=total));
      let h='<button type="button" class="mu-button" data-page="'+(pageNo-1)+'" '+(pageNo===1?'disabled':'')+' aria-label="Halaman sebelumnya">‹</button>';
      let prev=0;
      [...pages].sort((x,y)=>x-y).forEach(n=>{
        if(prev&&n-prev>1)h+='<span class="mu-gap" aria-hidden="true">…</span>';
        h+='<button type="button" class="mu-button'+(n===pageNo?' is-active':'')+'" data-page="'+n+'" aria-label="Halaman '+n+'"'+(n===pageNo?' aria-current="page"':'')+'>'+n+'</button>';
        prev=n;
      });
      h+='<button type="button" class="mu-button" data-page="'+(pageNo+1)+'" '+(pageNo===total?'disabled':'')+' aria-label="Halaman berikutnya">›</button>';
      $("mu-pages").innerHTML=h;
      return;
    }
    $("mu-shelves").innerHTML=list.map(s=>{
      const ids=idsOf(s);
      return '<section class="mu-shelf" data-shelf="'+esc(s.id)+'" aria-labelledby="mu-h-'+esc(s.id)+'">'+
        '<div class="mu-shelf-head"><div><h2 id="mu-h-'+esc(s.id)+'">'+esc(s.title)+'</h2><p>'+esc(s.desc)+'</p></div>'+
        '<button type="button" class="mu-see" data-all="'+esc(s.id)+'" aria-label="Lihat semua novel di rak '+esc(s.title)+'">Lihat semua</button></div>'+
        '<div class="mu-meta"><span>'+fmt(ids.length)+' novel · Terpopuler di atas</span>'+
        '<span class="mu-arrows"><button type="button" data-scroll="-1" aria-label="Geser rak '+esc(s.title)+' ke kiri">‹</button><button type="button" data-scroll="1" aria-label="Geser rak '+esc(s.title)+' ke kanan">›</button></span></div>'+
        '<div class="mu-carousel" role="region" tabindex="0" aria-label="'+esc(s.title)+'">'+ids.slice(0,PREVIEW).map(id=>card(id)).join("")+
        '<button type="button" class="mu-end" data-all="'+esc(s.id)+'">Lihat semua<br>'+fmt(ids.length)+' novel →</button></div></section>';
    }).join("");
  }

  function toTop(el) {
    const target=el||$("main");
    target.scrollIntoView({block:"start",behavior:"auto"});
  }
  document.getElementById("main").addEventListener("click",e=>{
    const month=e.target.closest("[data-month]");
    if(month){
      current=jakartaMonth();selected=Number(month.dataset.month);active="";pageNo=1;
      writeURL();render();
      const again=$("mu-months").querySelector('[data-month="'+selected+'"]');
      if(again)again.focus({preventScroll:true});
      return;
    }
    const all=e.target.closest("[data-all]");
    if(all){active=all.dataset.all;pageNo=1;writeURL(true);render();toTop($("mu-all"));$("mu-all-title").focus({preventScroll:true});return;}
    const pg=e.target.closest("[data-page]");
    if(pg&&!pg.disabled){pageNo=Number(pg.dataset.page);writeURL();render();toTop($("mu-all"));return;}
    const arrow=e.target.closest("[data-scroll]");
    if(arrow){
      const c=arrow.closest(".mu-shelf").querySelector(".mu-carousel");
      const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      c.scrollBy({left:Number(arrow.dataset.scroll)*c.clientWidth*.8,behavior:reduce?"auto":"smooth"});
      return;
    }
    const c=e.target.closest("[data-detail]");if(c)lastCard=c;
  });
  $("main").addEventListener("keydown",e=>{
    if((e.key==="Enter"||e.key===" ")&&e.target.matches("[data-detail]")){e.preventDefault();e.target.click();}
  });
  $("mu-current").addEventListener("click",()=>{current=jakartaMonth();selected=current;active="";pageNo=1;writeURL();render();});
  $("mu-return").addEventListener("click",()=>{
    const previous=active;active="";pageNo=1;writeURL();render();
    const section=$("mu-shelves").querySelector('[data-shelf="'+previous+'"]');
    if(section){toTop(section);section.querySelector(".mu-see").focus({preventScroll:true});}
  });
  $("mu-retry").addEventListener("click",()=>location.reload());
  window.addEventListener("popstate",()=>{readURL();render();});

  // Modal bersama tetap dipakai; tampilan di halaman ini hanya memakai huruf latin.
  let opened=null;
  function cleanDialog(root) {
    if(root.id==="detail-dialog" && opened) {
      const orig=root.querySelector(".result-orig");
      if(orig){
        const latin=String(opened[3]||"").split(" · ").filter(x=>x.trim()&&!CJK.test(x)).join(" · ");
        if(latin){if(orig.textContent!==latin)orig.textContent=latin;}else orig.remove();
      }
      const author=root.querySelector(".dlg-head .author-inline-link");
      if(author&&CJK.test(author.textContent))author.textContent=readable(author.textContent,"Penulis tidak tercantum");
      const cover=root.querySelector(".dlg-head .book-cover");
      if(cover){
        const ct=cover.querySelector(".cv-title"),ca=cover.querySelector(".cv-author");
        if(ct&&CJK.test(ct.textContent))ct.textContent=readable(ct.textContent,"Novel tanpa judul terjemahan");
        if(ca&&CJK.test(ca.textContent))ca.textContent=readable(ca.textContent,"Penulis tidak tercantum");
      }
    }
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes=[];
    while(walker.nextNode())if(CJK.test(walker.currentNode.nodeValue))nodes.push(walker.currentNode);
    nodes.forEach(n=>{
      const p=n.parentElement;
      const prefix=/^\s*oleh\s+/.test(n.nodeValue);
      n.nodeValue=prefix?"oleh "+readable(n.nodeValue.replace(/^\s*oleh\s+/,""),"Penulis tidak tercantum"):readable(n.nodeValue);
    });
    root.querySelectorAll(".tag-chip").forEach(t=>{if(!t.textContent.trim())t.remove();});
  }
  document.addEventListener("click",e=>{
    const d=e.target.closest&&e.target.closest("[data-detail]");
    if(d)opened=books.get(d.getAttribute("data-detail"))||opened;
  },true);
  ["detail-dialog","saved-drawer"].forEach(id=>{
    const el=$(id);
    if(el)new MutationObserver(()=>cleanDialog(el)).observe(el,{childList:true,subtree:true,characterData:true});
  });
  $("detail-dialog").addEventListener("close",()=>{if(lastCard&&lastCard.isConnected)lastCard.focus({preventScroll:true});});

  function checkMonth() {
    const now=jakartaMonth();
    if(now===current)return;
    const following=!new URLSearchParams(location.search).has("bulan");
    current=now;
    if(following){selected=now;active="";pageNo=1;writeURL();}
    else if(selected===now)writeURL();
    render();
  }
  async function init(){
    try{
      const [d]=await Promise.all([
        fetch("data/musiman.json?v=mu1").then(r=>{if(!r.ok)throw new Error("Data tidak dapat dimuat");return r.json();}),
        BG.loadCatalog()
      ]);
      books=BG.getById();data=d;checkMonth();render();
    }catch(err){
      console.error(err);$("mu-status").textContent="";$("mu-error").hidden=false;
    }
  }
  BG.initShell();
  readURL();render();init();
  setInterval(checkMonth,60000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkMonth();});
  window.addEventListener("pageshow",checkMonth);
})();
