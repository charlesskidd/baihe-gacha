(() => {
  "use strict";
  const {$ , esc, fmt}=BG;
  const cjk=/[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]/;
  const COLORS=["var(--tr-1)","var(--tr-2)","var(--tr-3)","var(--tr-4)"];
  let data=null,books=new Map(),selected=[],active=-1,inspect=-1,shown=0,ids=[],showAll=false;
  const PAGE=20;

  function readable(raw,fallback=""){
    const s=String(raw||"").trim();
    if(!cjk.test(s))return s;
    let t=s.replace(/[（(][^()（）]*[)）]/g,x=>cjk.test(x)?"":x);
    const latin=t.split(" · ").filter(p=>p.trim()&&!cjk.test(p));
    t=latin.length?latin.join(" · "):t.replace(/[\u2e80-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]+/g," ");
    return t.replace(/\s+/g," ").replace(/^[\s·,:;\-]+|[\s·,:;\-]+$/g,"").trim()||fallback;
  }
  const first=()=>showAll?0:data.years.findIndex((_,i)=>!low(i));
  const dec=n=>Number(n).toLocaleString("id-ID",{minimumFractionDigits:1,maximumFractionDigits:1});
  const pct=n=>dec(n)+"%";
  const change=n=>(n>0?"+":n<0?"−":"")+dec(Math.abs(n))+" poin";
  const range=a=>a[0]+"–"+a[a.length-1];
  const share=(t,i)=>data.totals[i]?100*t.counts[i]/data.totals[i]:0;
  const low=i=>data.totals[i]<data.low;
  const partial=i=>data.years[i]>=data.current;
  const dim=i=>low(i)||partial(i);
  function smooth(el){
    el.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth",block:"start"});
  }

  function spark(t,cls){
    const w=76,h=30,p=3;
    const ss=data.years.findIndex((_,i)=>!low(i));
    const vals=data.years.slice(ss).map((_,i)=>share(t,i+ss));
    const max=Math.max(1,...vals);
    const pts=vals.map((v,i)=>[p+i*(w-2*p)/(vals.length-1),h-p-v/max*(h-2*p)]);
    let lines="";
    for(let i=1;i<pts.length;i++){
      const d=dim(i+ss)||dim(i+ss-1);
      lines+='<line x1="'+pts[i-1][0].toFixed(1)+'" y1="'+pts[i-1][1].toFixed(1)+'" x2="'+pts[i][0].toFixed(1)+'" y2="'+pts[i][1].toFixed(1)+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"'+(d?' opacity=".3"':'')+'/>';
    }
    return '<svg class="tr-spark '+cls+'" viewBox="0 0 '+w+' '+h+'" aria-hidden="true">'+lines+'</svg>';
  }
  function renderRanks(){
    const eligible=data.tags.map((t,i)=>({t,i})).filter(x=>x.t.eligible);
    const up=eligible.filter(x=>x.t.change>0).sort((a,b)=>b.t.change-a.t.change).slice(0,5);
    const down=eligible.filter(x=>x.t.change<0).sort((a,b)=>a.t.change-b.t.change).slice(0,5);
    for(const [id,arr,cls] of [["tr-up",up,"up"],["tr-down",down,"down"]]){
      $(id).innerHTML=arr.map(({t,i})=>
        '<li><button type="button" class="tr-rank" data-tag="'+i+'">'+
        '<span class="tr-rank-name"><strong>'+esc(t.name)+'</strong><small>'+pct(t.before)+' → '+pct(t.after)+'</small></span>'+
        spark(t,cls)+'<span class="tr-change '+cls+'">'+(t.change>0?"▲ ":"▼ ")+change(t.change)+'</span></button></li>'
      ).join("")||'<li class="tr-muted">Tidak ada tag yang memenuhi syarat.</li>';
    }
  }

  function niceMax(v){
    if(v<=0)return 10;
    const raw=v/4,pow=Math.pow(10,Math.floor(Math.log10(raw)));
    const f=raw/pow;
    const step=(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*pow;
    return Math.max(step*4,4);
  }
  let geometry=null;
  function renderChart(){
    $("tr-selected").innerHTML=selected.length?selected.map((i,j)=>
      '<span class="tr-chip"><button type="button" class="tr-chip-name" data-tag="'+i+'"><i style="background:'+COLORS[j]+'"></i>'+esc(data.tags[i].name)+'</button>'+
      '<button type="button" class="tr-chip-remove" data-remove="'+i+'" aria-label="Hapus '+esc(data.tags[i].name)+' dari grafik">×</button></span>'
    ).join(""):'<p class="tr-muted">Pilih tag untuk menampilkan grafik.</p>';
    $("tr-count").textContent=selected.length+" dari 4 tag dipilih";
    $("tr-add").innerHTML='<option value="">'+(selected.length>=4?"Maksimal 4 tag — hapus satu untuk mengganti":"+ Tambah tag ke grafik")+'</option>'+
      data.tags.map((t,i)=>({t,i})).filter(x=>!selected.includes(x.i))
      .sort((a,b)=>a.t.name.localeCompare(b.t.name,"id"))
      .map(({t,i})=>'<option value="'+i+'">'+esc(t.name)+' ('+fmt(t.n)+')</option>').join("");
    $("tr-add").disabled=selected.length>=4;

    const box=$("tr-chart");
    const w=Math.max(280,Math.round(box.clientWidth||350)),h=w>600?340:270;
    const left=39,right=12,top=15,bottom=34;
    const pw=w-left-right,ph=h-top-bottom;
    const start=first(),n=data.years.length-start,step=pw/(n-1);
    const x=j=>left+j*step;
    const max=niceMax(Math.max(0,...selected.flatMap(k=>data.years.slice(start).map((_,j)=>share(data.tags[k],j+start)))));
    const y=v=>top+ph-v/max*ph;
    geometry={left,step,n,w,start};
    let s='<svg viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" role="img" aria-label="Grafik persentase novel per tahun untuk '+esc(selected.map(i=>data.tags[i].name).join(", ")||"tag yang belum dipilih")+'">';
    for(let i=0;i<n;i++){
      if(dim(i+start)){
        const a=Math.max(left,x(i)-step/2),b=Math.min(w-right,x(i)+step/2);
        s+='<rect x="'+a.toFixed(1)+'" y="'+top+'" width="'+(b-a).toFixed(1)+'" height="'+ph+'" class="tr-band"/>';
      }
    }
    for(let j=0;j<=4;j++){
      const v=max*j/4,yy=y(v);
      s+='<line x1="'+left+'" x2="'+(w-right)+'" y1="'+yy+'" y2="'+yy+'" class="tr-grid"/>'+
        '<text x="'+(left-6)+'" y="'+(yy+4)+'" text-anchor="end" class="tr-axis">'+Number(v.toFixed(1)).toLocaleString("id-ID")+'%</text>';
    }
    const ticks=w>600?12:6;
    const every=Math.max(1,Math.ceil((n-1)/(ticks-1)));
    const labelIdx=[];
    for(let i=0;i<n;i+=every)labelIdx.push(i);
    if(labelIdx[labelIdx.length-1]!==n-1){
      if((n-1)-labelIdx[labelIdx.length-1]<every*.65)labelIdx.pop();
      labelIdx.push(n-1);
    }
    for(const i of labelIdx){
      const anchor=i===0?"start":i===n-1?"end":"middle";
      s+='<text x="'+x(i).toFixed(1)+'" y="'+(h-11)+'" text-anchor="'+anchor+'" class="tr-axis'+(dim(i+start)?' tr-dim':'')+'">'+data.years[i+start]+'</text>';
    }
    if(inspect>=start)s+='<line x1="'+x(inspect-start)+'" x2="'+x(inspect)+'" y1="'+top+'" y2="'+(top+ph)+'" class="tr-cursor"/>';
    selected.forEach((k,j)=>{
      const t=data.tags[k];
      for(let i=1;i<n;i++){
        const k0=i+start;
        const d=dim(k0)||dim(k0-1);
        s+='<line x1="'+x(i-1).toFixed(1)+'" y1="'+y(share(t,k0-1)).toFixed(1)+'" x2="'+x(i).toFixed(1)+'" y2="'+y(share(t,k0)).toFixed(1)+'" style="stroke:'+COLORS[j]+'" stroke-width="2.5" stroke-linecap="round"'+(d?' stroke-dasharray="4 3" opacity=".35"':'')+'/>';
      }
      for(let i=0;i<n;i++){
        const k0=i+start;
        s+='<circle cx="'+x(i).toFixed(1)+'" cy="'+y(share(t,k0)).toFixed(1)+'" r="'+(k0===inspect?4.5:2.3)+'" style="fill:'+COLORS[j]+'"'+(dim(k0)?' opacity=".3"':'')+'><title>'+esc(t.name)+' · '+data.years[i+start]+' · '+pct(share(t,i+start))+'</title></circle>';
      }
    });
    s+='</svg>';
    box.innerHTML=s;
    renderInspect();
    document.querySelectorAll(".tr-all-tag").forEach(b=>{
      b.setAttribute("aria-pressed",String(selected.includes(Number(b.dataset.tag))));
    });
  }
  function renderInspect(){
    if(inspect<0){
      $("tr-inspect").innerHTML='<span class="tr-muted">Ketuk grafik atau pilih tahun untuk melihat rinciannya.</span>';
      return;
    }
    const i=inspect;
    $("tr-year").value=String(i);
    $("tr-inspect").innerHTML='<p><strong>'+data.years[i]+'</strong> · '+fmt(data.totals[i])+' novel'+(low(i)?' · data sedikit':'')+(partial(i)?' · tahun berjalan':'')+'</p>'+
      (selected.length?'<ul>'+selected.map((k,j)=>{
        const t=data.tags[k];
        return '<li><i style="background:'+COLORS[j]+'"></i><span>'+esc(t.name)+'</span><strong>'+pct(share(t,i))+'</strong><small>'+fmt(t.counts[i])+' novel</small></li>';
      }).join("")+'</ul>':'');
  }
  function card(id){
    const b=books.get(id);
    const title=readable(b[2],"Novel tanpa judul terjemahan");
    const author=readable(data.authors[b[4]]||b[4],"Penulis tidak tercantum");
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
      '<h3 class="tr-book-title">'+esc(title)+'</h3><p class="era-author">'+esc(author)+'</p>'+
      (hook?'<p class="era-hook">'+esc(hook)+'</p>':'')+
      (tags.length?'<div class="era-tags">'+tags.map(t=>'<span>'+esc(t)+'</span>').join("")+'</div>':'')+
      '</div></article>';
  }
  function more(){
    if(active<0)return;
    const next=ids.slice(shown,shown+PAGE);
    $("tr-books").insertAdjacentHTML("beforeend",next.map(card).join(""));
    shown+=next.length;
    $("tr-book-status").textContent="Menampilkan "+fmt(shown)+" dari "+fmt(ids.length)+" novel, diurutkan dari yang terpopuler.";
    $("tr-more").hidden=shown>=ids.length;
  }
  function showTag(i,scroll=true){
    active=i;
    const t=data.tags[i],yi=data.years.indexOf(t.peak);
    let message="";
    if(!selected.includes(i)){
      if(selected.length<4)selected.push(i);
      else message="Grafik sudah memuat 4 tag. Hapus satu tag di grafik jika ingin menambahkan tag ini.";
    }
    $("tr-limit").textContent=message;
    $("tr-detail").hidden=false;
    $("tr-detail-title").textContent=t.name+" · "+t.peak;
    $("tr-detail-desc").textContent="Puncak tag ini terjadi pada "+t.peak+": "+fmt(t.counts[yi])+" dari "+fmt(data.totals[yi])+" novel ("+pct(share(t,yi))+"). Puncak dihitung dari tahun penuh dengan data yang cukup.";
    ids=t.books.filter(id=>books.has(id));shown=0;
    $("tr-books").replaceChildren();
    more();renderChart();
    const u=new URL(location.href);u.searchParams.set("tag",t.name);history.replaceState(null,"",u);
    if(scroll)smooth($("tr-detail"));
  }
  async function init(){
    try{
      const [d]=await Promise.all([
        fetch("data/tren.json?v=tren1").then(r=>{if(!r.ok)throw new Error("Data tidak dapat dimuat");return r.json();}),
        BG.loadCatalog()
      ]);
      data=d;books=BG.getById();
      $("tr-intro").textContent="Lihat perubahan tag pada "+fmt(data.total)+" novel GL yang tanggal terbitnya tersedia. Persentase dihitung dari jumlah novel pada tahun yang sama.";
      $("tr-period").textContent="Membandingkan "+range(data.recent)+" dengan "+range(data.before)+". Poin menunjukkan selisih persentase, misalnya dari 5% menjadi 8% berarti naik 3 poin. Tag dengan sedikit novel tidak diperingkat.";
      const lows=data.years.filter((_,i)=>low(i));
      const dims=[];
      if(lows.length)dims.push("Awalnya grafik dimulai pada "+data.years[data.years.findIndex((_,i)=>!low(i))]+". Tahun dengan kurang dari "+fmt(data.low)+" novel dapat ditampilkan dalam keadaan redup: "+lows.join(", ")+".");
      const ps=data.years.filter((_,i)=>partial(i)&&!low(i));
      if(ps.length)dims.push(ps.join(", ")+" adalah tahun berjalan sehingga juga ditampilkan redup dan tidak masuk perbandingan.");
      $("tr-note").textContent=dims.join(" ");
      $("tr-loading").hidden=true;$("tr-content").hidden=false;
      renderRanks();
      $("tr-all").innerHTML=data.tags.map((t,i)=>'<button type="button" class="tr-all-tag" data-tag="'+i+'" aria-pressed="false">'+esc(t.name)+' <small>'+fmt(t.n)+'</small></button>').join("");
      $("tr-all-count").textContent="Semua "+data.tags.length+" tag";
      $("tr-year").innerHTML=data.years.map((y,i)=>'<option value="'+i+'">'+y+(low(i)?" (data sedikit)":partial(i)?" (tahun berjalan)":"")+"</option>").reverse().join("");
      inspect=data.years.indexOf(data.recent[data.recent.length-1]);
      selected=data.tags.map((t,i)=>i).filter(i=>data.tags[i].eligible&&data.tags[i].change>0)
        .sort((a,b)=>data.tags[b].change-data.tags[a].change).slice(0,2);
      const q=new URLSearchParams(location.search).get("tag");
      const initial=data.tags.findIndex(t=>t.name===q);
      if(initial>=0)showTag(initial,false);else renderChart();
      if("ResizeObserver" in window){
        let last=$("tr-chart").clientWidth;
        new ResizeObserver(()=>{
          const now=$("tr-chart").clientWidth;
          if(now&&Math.abs(now-last)>1){last=now;renderChart();}
        }).observe($("tr-chart"));
      }
    }catch(e){
      console.error(e);$("tr-loading").hidden=true;$("tr-error").hidden=false;
    }
  }

  BG.initShell();
  $("tr-content").addEventListener("click",e=>{
    const remove=e.target.closest("[data-remove]");
    if(remove){
      selected=selected.filter(i=>i!==Number(remove.dataset.remove));
      $("tr-limit").textContent="";renderChart();return;
    }
    const tag=e.target.closest("[data-tag]");
    if(tag)showTag(Number(tag.dataset.tag));
  });
  $("tr-add").addEventListener("change",e=>{
    if(e.target.value==="")return;
    const i=Number(e.target.value);
    if(!selected.includes(i)&&selected.length<4)selected.push(i);
    $("tr-limit").textContent="";renderChart();
  });
  $("tr-year").addEventListener("change",e=>{
    inspect=Number(e.target.value);
    if(inspect<first()){showAll=true;$("tr-show-all").checked=true;}
    renderChart();
  });
  $("tr-show-all").addEventListener("change",e=>{
    showAll=e.target.checked;
    if(inspect<first())inspect=first();
    renderChart();
  });
  $("tr-chart").addEventListener("click",e=>{
    if(!geometry)return;
    const svg=$("tr-chart").querySelector("svg"),r=svg.getBoundingClientRect();
    const px=(e.clientX-r.left)/r.width*geometry.w;
    inspect=geometry.start+Math.max(0,Math.min(geometry.n-1,Math.round((px-geometry.left)/geometry.step)));
    renderChart();
  });
  $("tr-more").addEventListener("click",more);
  $("tr-retry").addEventListener("click",()=>location.reload());
  $("tr-back").addEventListener("click",()=>smooth($("tr-chart-section")));
  let lastCard=null;
  $("tr-books").addEventListener("click",e=>{const c=e.target.closest(".era-card");if(c)lastCard=c;});
  $("tr-books").addEventListener("keydown",e=>{
    if((e.key==="Enter"||e.key===" ")&&e.target.matches(".era-card")){e.preventDefault();e.target.click();}
  });
  $("detail-dialog").addEventListener("close",()=>{if(lastCard&&lastCard.isConnected)lastCard.focus({preventScroll:true});});
  init();
})();
