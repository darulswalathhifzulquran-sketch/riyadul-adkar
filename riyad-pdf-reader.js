/* Shared original-PDF reader: Flutter toolbar controls the same scrolling document. */
(() => {
  "use strict";
  const CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/";
  const states = new Map(), listeners = new Map();
  let engine;
  const documents = new Map(), positions = new Map();
  function openDocument(p,url) {
    if (!documents.has(url)) {
      const task=p.getDocument({url,isEvalSupported:false,cMapUrl:CDN+'cmaps/',cMapPacked:true,standardFontDataUrl:CDN+'standard_fonts/'});
      const promise=task.promise.catch(e=>{documents.delete(url);throw e;});
      documents.set(url,{task,promise});
      if(documents.size>3){for(const [u,d] of documents){if(u!==url&&![...states.values()].some(s=>!s.closed&&s.url===u)){documents.delete(u);d.task.destroy().catch(()=>{});break;}}}
    }
    return documents.get(url).promise;
  }
  function pdfEngine() {
    if (!engine) engine = import(CDN+"legacy/build/pdf.mjs").then(p => {
      p.GlobalWorkerOptions.workerSrc = CDN+"legacy/build/pdf.worker.mjs";
      return p;
    }).catch(e => { engine = null; throw e; });
    return engine;
  }
  function report(s) {
    if (!s || !s.frame.isConnected || !s.count) return;
    const cb = listeners.get(s.key);
    if(s.badge)s.badge.textContent=s.page+' / '+s.count;
    if (cb) {try{cb(s.count, s.page);}catch(e){console.warn('PDF toolbar callback',e);}}
  }
  function stop(s) {
    if (!s) return;
    s.closed = true;
    s.observer?.disconnect();
    s.resize?.disconnect();
    if(s.count)positions.set(s.key,s.page);
    s.frame?.removeEventListener('load',s.onLoad);
  }
  window.riyadPdfListen = (key, cb) => { listeners.set(key,cb); report(states.get(key)); };
  window.riyadPdfUnlisten = (key, cb) => {
    if (listeners.get(key) !== cb) return;
    listeners.delete(key);
    stop(states.get(key)); states.delete(key);
  };
  function position(s) {
    if (!s.scroller || !s.pages.length) return;
    const el=s.scroller, top=el.scrollTop+Math.min(24,el.clientHeight/10);
    let lo=0,hi=s.pages.length-1;
    while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(s.pages[mid].offsetTop<=top)lo=mid;else hi=mid-1;}
    const page=el.scrollHeight-el.clientHeight-el.scrollTop<2&&el.scrollHeight>el.clientHeight? s.count:lo+1;
    if(page!==s.page){s.page=page;positions.set(s.key,page);report(s);}
  }
  window.riyadPdfGo = (key,page) => {
    const s=states.get(key); if(!s||!s.pages.length)return;
    const n=Math.max(1,Math.min(s.count,Math.round(page)||1));
    s.scroller.scrollTop=s.pages[n-1].offsetTop;
    s.fraction=0;s.page=n;report(s);
    draw(s,n-1);
  };
  window.riyadPdfStep = (key,pixels) => {
    const s=states.get(key);
    if(!s)return false;
    if(s.closed||s.failed)return true;
    if(!s.scroller||!s.count)return false;
    const el=s.scroller, end=Math.max(0,el.scrollHeight-el.clientHeight);
    if(el.scrollTop>=end-1)return true;
    s.fraction+=Math.max(0,pixels);
    const whole=Math.floor(s.fraction);s.fraction-=whole;
    if(whole)el.scrollTop=Math.min(end,el.scrollTop+whole);
    return el.scrollTop>=end-1;
  };
  async function draw(s,i) {
    const holder=s.pages[i];
    if(!holder||s.closed||holder.dataset.busy||holder.dataset.done)return;
    holder.dataset.busy="1";
    try{
      const page=await s.pdf.getPage(i+1);
      if(s.closed)return;
      const natural=page.getViewport({scale:1});
      const cssWidth=Math.max(1,Math.min(holder.clientWidth,holder.clientHeight*natural.width/natural.height));
      const scale=Math.min(3,Math.max(.5,cssWidth*Math.min(2,devicePixelRatio||1)/natural.width),Math.sqrt(4500000/(natural.width*natural.height)));
      const view=page.getViewport({scale});
      const cv=s.doc.createElement("canvas");cv.width=Math.ceil(view.width);cv.height=Math.ceil(view.height);
      cv.setAttribute("aria-label","Original PDF page "+(i+1));
      await page.render({canvasContext:cv.getContext("2d",{alpha:false}),viewport:view}).promise;
      if(s.closed)return;
      holder.replaceChildren(cv);holder.dataset.done="1";
    }catch(e){if(!s.closed){holder.textContent="Page "+(i+1)+" could not be rendered. Tap to retry.";holder.onclick=()=>{holder.onclick=null;draw(s,i);};console.warn(e);}}
    finally{delete holder.dataset.busy;}
  }
  window.riyadPdfAttach = (frame,key) => {
    const old=states.get(key);if(old&&old.frame===frame&&!old.closed)return;
    stop(old);
    const url=new URL("assets/"+key,document.baseURI);
    if(url.origin!==location.origin||!url.pathname.startsWith(new URL("assets/assets/books/",document.baseURI).pathname)||!url.pathname.toLowerCase().endsWith(".pdf"))return;
    const s={key,frame,url:url.href,count:0,page:1,pages:[],fraction:0,closed:false};states.set(key,s);
    s.onLoad=async()=>{
      if(s.closed)return;
      const doc=frame.contentDocument;s.doc=doc;
      const status=doc.getElementById("status"),scroller=doc.getElementById("pages");
      if(!status||!scroller)return;
      s.scroller=scroller;
      try{
        const p=await pdfEngine();if(s.closed)return;
        s.pdf=await openDocument(p,url.href);if(s.closed)return;
        const first=await s.pdf.getPage(1),v=first.getViewport({scale:1});if(s.closed)return;
        s.count=s.pdf.numPages;
        for(let i=0;i<s.count;i++){
          const el=doc.createElement("section");el.className="page";el.style.aspectRatio=v.width+"/"+v.height;el.textContent="Loading page "+(i+1)+"…";el.dataset.index=i;s.pages.push(el);scroller.append(el);
        }
        status.remove();
        s.badge=doc.getElementById("page-number");s.badge.hidden=false;
        const saved=Math.min(s.count,positions.get(key)||1);
        s.page=saved;scroller.scrollTop=s.pages[saved-1].offsetTop;
        scroller.addEventListener("scroll",()=>{position(s);for(let i=Math.max(0,s.page-2);i<Math.min(s.count,s.page+2);i++)draw(s,i);},{passive:true});
        if("IntersectionObserver" in window){
          s.observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting)draw(s,Number(e.target.dataset.index));},{root:scroller,rootMargin:"100% 0px"});
          s.pages.forEach(el=>s.observer.observe(el));
        }
        // Correct placeholder geometry from each original page, not a guessed page count.
        (async()=>{for(let i=1;i<s.count&&!s.closed;i++){try{const p=await s.pdf.getPage(i+1),v=p.getViewport({scale:1});s.pages[i].style.aspectRatio=v.width+"/"+v.height;}catch(_){}}})();
        report(s);draw(s,s.page-1);if(s.page<s.count)draw(s,s.page);
      }catch(e){if(s.closed)return;s.failed=true;status.textContent="The PDF could not be opened. ";const retry=doc.createElement("button");retry.textContent="Retry";retry.onclick=()=>{stop(s);states.delete(key);window.riyadPdfAttach(frame,key);};const original=doc.createElement("a");original.href=url.href;original.target="_blank";original.rel="noopener";original.textContent="Open original PDF";status.append(retry,original);console.warn("PDF reader:",e);}
    };
    frame.addEventListener("load",s.onLoad,{once:true});
    frame.srcdoc='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}html,body{margin:0;height:100%;background:#f3f3f3;font:14px system-ui,sans-serif}#pages{position:absolute;inset:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:none;text-align:center}#pages::-webkit-scrollbar{display:none}.page{display:grid;place-items:center;position:relative;width:100%;height:100%;aspect-ratio:auto!important;max-width:1000px;margin:0 auto;background:white;color:#666;overflow:hidden}.page canvas{width:100%;height:100%;display:block;object-fit:contain}#page-number{position:fixed;right:8px;bottom:8px;padding:4px 9px;border-radius:12px;background:#003b38;color:#fff;z-index:2;font-size:12px;pointer-events:none}#status{padding:24px;text-align:center}button,a{margin:8px;display:inline-block} @media(min-width:900px){.page{max-width:850px}}</style></head><body><div id="pages"><div id="status" role="status">Opening original PDF…</div></div><output id="page-number" hidden></output></body></html>';
  };
})();
