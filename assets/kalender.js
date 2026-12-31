(() => {
  "use strict";
  const { $, esc, fmt } = BG;
  const MONTHS = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
  const WEEKDAYS = ["Sen","Sel","Rab","Kam","Jum","Sab","Min"];
  const PAGE = 20;
  const ALL_DAYS = [];
  for (let d = new Date(Date.UTC(2024,0,1)); d.getUTCFullYear() === 2024; d.setUTCDate(d.getUTCDate()+1)) {
    ALL_DAYS.push(d.toISOString().slice(5,10));
  }
  const cjk = /[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
  let data = null, books = new Map(), entries = [], shown = 0;
  let today = jakarta(), selected = today.slice(5), month = Number(selected.slice(0,2));
  let followToday = true;

  function jakarta() {
    const p = {};
    new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"})
      .formatToParts(new Date()).forEach(x => {p[x.type]=x.value;});
    return p.year + "-" + p.month + "-" + p.day;
  }
  const pad = n => String(n).padStart(2,"0");
  const key = (m,d) => pad(m)+"-"+pad(d);
  function label(k) {
    const [m,d]=k.split("-").map(Number);
    return d+" "+MONTHS[m-1];
  }
  function readable(raw, fallback="") {
    let s=String(raw||"").trim();
    if(!cjk.test(s)) return s;
    let t=s.replace(/[（(][^()（）]*[)）]/g, x => cjk.test(x)?"":x);
    const parts=t.split(" · ");
    const latin=parts.filter(p=>p.trim()&&!cjk.test(p));
    t=latin.length?latin.join(" · "):t.replace(/[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]+/g," ");
    return t.replace(/\s+/g," ").replace(/^[\s·,:;\-]+|[\s·,:;\-]+$/g,"").trim()||fallback;
  }
  function dayEntries(k) {
    if(!data) return [];
    const y=Number(today.slice(0,4));
    return (data.days[k]||[]).filter(([id,year])=>year<y&&books.has(id));
  }
  function card([id,year]) {
    const b=books.get(id);
    const title=readable(b[2],"Novel tanpa judul terjemahan");
    const author=readable(data.authors&&data.authors[b[4]]||b[4],"Penulis tidak tercantum");
    const seen=new Set();
    const tags=BG.tagNames(b).filter(t=>{
      const k=String(t).trim().toLocaleLowerCase("id");
      if(!t||cjk.test(t)||seen.has(k))return false;
      seen.add(k);return true;
    }).slice(0,3);
    const hook=readable(b[11]);
    const display=b.slice();display[2]=title;display[4]=author;
    return '<article class="era-card" role="button" tabindex="0" data-detail="'+esc(id)+'" aria-label="Lihat detail '+esc(title)+'">'+
      '<div class="era-cover" aria-hidden="true">'+BG.coverHTML(display)+'</div>'+
      '<div class="era-card-info"><div class="era-meta"><span>'+esc(BG.srcName(b))+'</span><span aria-hidden="true">·</span><span>'+esc(readable(BG.statusName(b)))+'</span></div>'+
      '<h4>'+esc(title)+'</h4><p class="era-author">'+esc(author)+'</p>'+
      '<p class="kal-published">Terbit '+esc(label(selected))+' '+year+'</p>'+
      (hook?'<p class="era-hook">'+esc(hook)+'</p>':'')+
      (tags.length?'<div class="era-tags">'+tags.map(t=>'<span>'+esc(t)+'</span>').join("")+'</div>':'')+
      '</div></article>';
  }
  function renderPicker() {
    const year=Number(today.slice(0,4));
    const actual=new Date(Date.UTC(year,month,0)).getUTCDate();
    const count=month===2?29:actual;
    const offset=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7;
    $("kal-month").value=String(month);
    let h=WEEKDAYS.map(w=>'<span class="kal-weekday" aria-hidden="true">'+w+'</span>').join("");
    for(let i=0;i<offset;i++)h+='<span aria-hidden="true"></span>';
    for(let d=1;d<=count;d++){
      const k=key(month,d), n=dayEntries(k).length;
      const active=k===selected, isToday=k===today.slice(5);
      h+='<button type="button" class="kal-day'+(active?' is-selected':'')+(isToday?' is-today':'')+'" data-day="'+k+'" aria-pressed="'+active+'"'+
        (isToday?' aria-current="date"':'')+' aria-label="'+esc(label(k)+(d>actual?' (tahun kabisat)':'')+', '+n+' novel')+'"'+(data?'':' disabled')+'>'+
        '<strong>'+d+'</strong><small>'+(data?fmt(n):'')+'</small></button>';
    }
    $("kal-grid").innerHTML=h;
    $("kal-leap").hidden=!(month===2&&actual===28);
    $("kal-picker-summary").textContent=MONTHS[month-1];
  }
  function more() {
    if(!data||shown>=entries.length)return;
    const end=Math.min(entries.length,shown+PAGE);
    const year=Number(today.slice(0,4));
    for(;shown<end;shown++){
      const e=entries[shown];
      let group=$("kal-year-"+e[1]);
      if(!group){
        const section=document.createElement("section");
        section.className="kal-group";
        const age=year-e[1];
        section.setAttribute("aria-labelledby","kal-heading-"+e[1]);
        section.innerHTML='<h3 id="kal-heading-'+e[1]+'">'+age+' tahun lalu <span>('+e[1]+')</span></h3><div class="kal-cards" id="kal-year-'+e[1]+'"></div>';
        $("kal-list").appendChild(section);
        group=$("kal-year-"+e[1]);
      }
      group.insertAdjacentHTML("beforeend",card(e));
    }
    updateStatus();
  }
  function updateStatus(){
    $("kal-status").textContent=entries.length
      ? "Menampilkan "+fmt(shown)+" dari "+fmt(entries.length)+" novel"
      : "Belum ada novel dengan tanggal terbit pada hari ini dari tahun-tahun sebelumnya.";
    $("kal-more").hidden=shown>=entries.length;
  }
  function render(){
    const isToday=selected===today.slice(5);
    $("kal-title").textContent=(isToday?"Hari ini, ":"")+label(selected);
    $("kal-today").hidden=isToday;
    renderPicker();
    if(!data)return;
    entries=dayEntries(selected).sort((a,b)=>b[1]-a[1]);
    shown=0;
    $("kal-list").replaceChildren();
    more();
    updateStatus();
    if(selected==="02-29") $("kal-note").textContent="29 Februari hanya muncul pada tahun kabisat. Anda tetap dapat melihat novel yang terbit pada tanggal ini.";
    else $("kal-note").textContent="";
    $("kal-note").hidden=selected!=="02-29";
  }
  function select(k, toToday=false){
    today=jakarta();
    selected=toToday?today.slice(5):k;
    followToday=toToday||selected===today.slice(5);
    month=Number(selected.slice(0,2));
    const u=new URL(location.href);
    if(followToday)u.searchParams.delete("tgl");else u.searchParams.set("tgl",selected);
    history.replaceState(null,"",u);
    render();
  }
  function move(delta){
    const i=ALL_DAYS.indexOf(selected);
    select(ALL_DAYS[(i+delta+ALL_DAYS.length)%ALL_DAYS.length]);
  }
  function changeMonth(delta){
    month=(month-1+delta+12)%12+1;
    renderPicker();
  }
  function checkDay(){
    const now=jakarta();
    if(now===today)return;
    today=now;
    if(followToday){selected=today.slice(5);month=Number(selected.slice(0,2));}
    render();
  }
  async function init(){
    try{
      const [d]=await Promise.all([
        fetch("data/kalender.json?v=kal1").then(r=>{if(!r.ok)throw new Error("Data tidak dapat dimuat");return r.json();}),
        BG.loadCatalog()
      ]);
      books=BG.getById();data=d;
      today=jakarta();
      if(followToday){selected=today.slice(5);month=Number(selected.slice(0,2));}
      $("kal-total").textContent="Kalender ini memuat "+fmt(data.total)+" novel yang tanggal terbit aslinya tersedia.";
      render();
    }catch(err){
      console.error(err);
      $("kal-status").textContent="";
      $("kal-error").hidden=false;
    }
  }

  $("kal-month").innerHTML=MONTHS.map((m,i)=>'<option value="'+(i+1)+'">'+m+'</option>').join("");
  const initial=new URLSearchParams(location.search).get("tgl");
  if(initial&&ALL_DAYS.includes(initial)){
    selected=initial;month=Number(initial.slice(0,2));followToday=initial===today.slice(5);
  }
  BG.initShell();
  $("kal-prev").addEventListener("click",()=>move(-1));
  $("kal-next").addEventListener("click",()=>move(1));
  $("kal-today").addEventListener("click",()=>select(today.slice(5),true));
  $("kal-month-prev").addEventListener("click",()=>changeMonth(-1));
  $("kal-month-next").addEventListener("click",()=>changeMonth(1));
  $("kal-month").addEventListener("change",e=>{month=Number(e.target.value);renderPicker();});
  $("kal-grid").addEventListener("click",e=>{
    const b=e.target.closest("[data-day]");
    if(!b)return;
    select(b.dataset.day);
    const again=$("kal-grid").querySelector('[data-day="'+selected+'"]');
    if(again)again.focus({preventScroll:true});
  });
  $("kal-more").addEventListener("click",more);
  $("kal-retry").addEventListener("click",()=>location.reload());
  let lastCard=null;
  $("kal-list").addEventListener("click",e=>{
    const c=e.target.closest(".era-card");if(c)lastCard=c;
  });
  $("kal-list").addEventListener("keydown",e=>{
    if((e.key==="Enter"||e.key===" ")&&e.target.matches(".era-card")){
      e.preventDefault();e.target.click();
    }
  });
  $("detail-dialog").addEventListener("close",()=>{
    if(lastCard&&lastCard.isConnected)lastCard.focus({preventScroll:true});
  });
  setInterval(checkDay,60000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkDay();});
  window.addEventListener("pageshow",checkDay);
  render();
  init();
})();
