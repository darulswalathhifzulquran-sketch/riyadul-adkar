
(function(){
"use strict";
let dataPromise;
function getData(){
  if(!dataPromise)dataPromise=Promise.all(["quran_lines.json","quran.txt.txt"].map(async name=>{
    const response=await fetch(new URL("assets/assets/data/"+name,document.baseURI));
    if(!response.ok)throw Error("Quran data unavailable");
    return name.endsWith(".json")?response.json():response.text();
  })).then(([lines,raw])=>{
    const verses=raw.trim().split(/\r?\n/).filter(x=>/^\d+\|\d+\|/.test(x)).map(row=>{
      const [s,a,...text]=row.split("|");return {s:Number(s),a:Number(a),text:text.join("|")};
    });
    if(lines.length!==604||verses.length!==6236)throw Error("Unexpected Quran data size");
    let cursor=0;
    const pages=lines.map(line=>{
      const numbers=line.join(" ").match(/[٠-٩]+/g)||[];
      return numbers.map(number=>{
        const expected=Number(number.replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-1632)));
        const verse=verses[cursor++];
        if(!verse||verse.a!==expected)throw Error("Verse mapping mismatch");
        return verse;
      });
    });
    if(cursor!==verses.length)throw Error("Incomplete Quran page mapping");
    return {pages,basmala:verses[0].text};
  }).catch(e=>{dataPromise=null;throw e});
  return dataPromise;
}
const style=document.createElement("style");
style.textContent=`
@font-face{font-family:RiyadSelectable;src:url("assets/assets/fonts/Amiri-Regular.ttf") format("truetype");font-display:swap}
#riyad-ayah-dialog{box-sizing:border-box;position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;padding:0;border:0;background:#f7f3e8;color:#163831;font:15px system-ui, sans-serif;overflow:hidden}
#riyad-ayah-dialog[open]{display:flex;flex-direction:column}
#riyad-ayah-dialog.dark{background:#101b19;color:#f8f4e8}
#riyad-ayah-dialog::backdrop{background:#003b38}
.riyad-ayah-toolbar{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;padding:10px;background:#003b38;color:#ffe0a0;flex:none}
.riyad-ayah-toolbar button{font:inherit;font-weight:600;min-height:42px;padding:7px 12px;border:1px solid #ac945e;border-radius:8px;background:#064a43;color:#fff0ca;cursor:pointer}
.riyad-ayah-toolbar button:disabled{opacity:.45;cursor:default}
.riyad-ayah-toolbar input{width:62px;min-height:36px;text-align:center;font:inherit;border:1px solid #ab985d;border-radius:6px}
.riyad-ayah-body{overflow:auto;flex:1;padding:18px clamp(10px,2vw,28px);display:flex;gap:18px;align-items:flex-start;justify-content:center;direction:rtl}
.riyad-ayah-page{width:min(100%,720px);box-sizing:border-box;border:1px solid #c9b880;border-radius:12px;background:#fffdf5;box-shadow:0 2px 12px #14392b12;padding:clamp(12px,3vw,32px);flex:0 1 720px}
.dark .riyad-ayah-page{background:#172521;border-color:#887344;color:#fff6df}
.riyad-ayah-page.first{border:5px double #bda161;outline:1px solid #bda161;outline-offset:3px;margin:5px}
.riyad-ayah-heading{font:700 clamp(28px,4vw,42px) RiyadSelectable,serif;text-align:center;padding:4px 0 9px;border-bottom:1px solid #bda161;margin-bottom:12px}
.riyad-ayah-text{font:400 clamp(29px,3.7vw,48px)/2.0 RiyadSelectable,serif;direction:rtl;text-align:justify;overflow-wrap:normal}
.riyad-ayah-page.first .riyad-ayah-text{text-align:center;line-height:2.15}
.riyad-ayah-segment{border-radius:4px;cursor:pointer;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.riyad-ayah-segment[aria-pressed=true]{background:#d5b76b55;outline:1px solid #b59954}
.riyad-ayah-segment:focus-visible{outline:2px solid #a78033}
.riyad-ayah-marker{color:#9a752c;white-space:nowrap;font-size:.7em}
.dark .riyad-ayah-marker{color:#f5d78e}
.riyad-ayah-note{text-align:center;font:13px system-ui,sans-serif;margin-top:12px;color:#917337}
.dark .riyad-ayah-note{color:#e6cb91}
.riyad-ayah-basmala{text-align:center;direction:rtl;display:block;font:400 clamp(27px,3vw,39px)/1.8 RiyadSelectable,serif}
.riyad-ayah-status{flex:none;padding:7px;text-align:center;font-size:13px}
@media(max-width:899px){.riyad-ayah-body{display:block;padding:12px 10px}.riyad-ayah-page{margin:0 auto!important}.riyad-ayah-text{font-size:clamp(26px,7vw,37px)}.riyad-ayah-toolbar{gap:5px;padding:6px}.riyad-ayah-toolbar button{padding:5px 8px;font-size:13px}}
`;document.head.appendChild(style);
const arabic=n=>String(n).replace(/\d/g,x=>String.fromCharCode(1632+Number(x)));
function make(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node}
window.riyadAyahOpen=async function(start,dark,columns,onClose){
  if(document.getElementById("riyad-ayah-dialog"))return;
  const dialog=make("dialog",dark?"dark":"");dialog.id="riyad-ayah-dialog";dialog.setAttribute("aria-label","Selectable Quran reading");
  let page=Math.max(1,Math.min(604,Number(start)||1)),single=columns!==2,data=null,selected=null;
  const toolbar=make("div","riyad-ayah-toolbar"),body=make("main","riyad-ayah-body"),status=make("div","riyad-ayah-status","Loading Quran text…");
  function button(label,handler){const b=make("button","",label);b.type="button";b.onclick=handler;toolbar.appendChild(b);return b}
  const close=button("‹ Mushaf",()=>dialog.close()),prev=button("Previous",()=>go(page-step())),jump=make("input");jump.type="number";jump.min=1;jump.max=604;jump.value=page;jump.setAttribute("aria-label","Quran page");toolbar.appendChild(jump);
  button("Go",()=>go(Number(jump.value)));const next=button("Next",()=>go(page+step()));const spread=button("1 / 2 pages",()=>{single=!single;render()});
  button("Light / Dark",()=>dialog.classList.toggle("dark"));
  dialog.append(toolbar,body,status);document.body.appendChild(dialog);
  const step=()=>window.innerWidth>=900&&!single?2:1;
  function go(n){if(!Number.isFinite(n))return;page=Math.max(1,Math.min(604,Math.round(n)));selected=null;render()}
  function render(){
    if(!data)return;const cols=step();spread.hidden=window.innerWidth<900;spread.textContent=cols===2?"1 page":"2 pages";const first=cols===2?Math.floor((page-1)/2)*2+1:page;
    jump.value=page;prev.disabled=first<=1;next.disabled=first+cols>604;body.replaceChildren();
    for(let n=first;n<Math.min(605,first+cols);n++){
      const panel=make("article","riyad-ayah-page"+(n<=2?" first":""));panel.lang="ar";panel.dir="rtl";
      if(n<=2)panel.append(make("div","riyad-ayah-heading",n===1?"سورة الفاتحة":"سورة البقرة"));
      const text=make("div","riyad-ayah-text");
      for(const verse of data.pages[n-1]){
        let source=verse.text;
        // Separate an already present basmala visually; never invent or duplicate text.
        if(verse.s!==1&&verse.a===1&&source.startsWith(data.basmala+" ")){
          text.append(make("span","riyad-ayah-basmala",data.basmala));source=source.slice(data.basmala.length+1);
        }
        const id=verse.s+":"+verse.a,seg=make("span","riyad-ayah-segment");seg.tabIndex=0;seg.setAttribute("role","button");seg.setAttribute("aria-label","Ayah "+id);seg.setAttribute("aria-pressed",String(selected===id));seg.append(document.createTextNode(source+" "),make("span","riyad-ayah-marker","﴿"+arabic(verse.a)+"﴾"));
        const choose=()=>{selected=selected===id?null:id;body.querySelectorAll(".riyad-ayah-segment").forEach(x=>x.setAttribute("aria-pressed",String(x===seg&&selected===id)));status.textContent=selected?"Selected ayah "+selected:"Tap an ayah to highlight it"};
        seg.onclick=choose;seg.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose()}};text.append(seg,document.createTextNode(" "));
      }
      panel.append(text,make("div","riyad-ayah-note",arabic(n)));body.appendChild(panel);
    }
    status.textContent=selected?"Selected ayah "+selected:"Tap an ayah to highlight it";body.scrollTop=0;
  }
  function resize(){if(data)render()}
  window.addEventListener("resize",resize);
  dialog.addEventListener("close",()=>{window.removeEventListener("resize",resize);dialog.remove();if(page!==start&&typeof onClose==="function")onClose(page)},{once:true});
  dialog.showModal();
  try{data=await getData();if(dialog.isConnected)render()}catch(e){status.textContent="Unable to verify the Quran text. Please return to the original Mushaf.";console.error(e)}
};
})();
