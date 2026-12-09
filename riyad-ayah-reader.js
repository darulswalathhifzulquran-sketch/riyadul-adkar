/* Original Mushaf reader. The original JPEG is the only visible Quran source.
   Selection is an independent overlay; fail closed on uncertain marker geometry. */
(function(){
"use strict";
const W=1225,H=1750,ROOT=new URL("assets/assets/",document.baseURI);
let catalogPromise, lastNavigation=0;
function catalog(){
  if(!catalogPromise)catalogPromise=fetch(new URL("data/quran_lines.json",ROOT)).then(r=>{
    if(!r.ok)throw Error("Quran page index unavailable");return r.json()
  }).then(lines=>{
    if(!Array.isArray(lines)||lines.length!==604)throw Error("Invalid Quran page index");
    let surah=0,previous=0,total=0;
    const pages=lines.map(page=>{
      const nums=page.join(" ").match(/[٠-٩]+/g)||[];
      return nums.map(n=>{
        const ayah=Number(n.replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-1632)));
        if(ayah===1){surah++;previous=0}
        if(!surah||ayah!==previous+1)throw Error("Quran ayah order mismatch");
        previous=ayah;total++;return {surah,ayah,id:surah+":"+ayah};
      });
    });
    if(total!==6236||surah!==114||previous!==6)throw Error("Incomplete Quran page index");
    return pages;
  }).catch(e=>{catalogPromise=null;throw e});
  return catalogPromise;
}
const mint=(d,i)=>d[i+1]>d[i]+12&&d[i+1]>d[i+2]+9&&d[i+1]>140&&d[i]>90&&d[i+2]>90;
const ink=(d,i)=>Math.max(d[i],d[i+1],d[i+2])<150;
function sourceGeometry(n,d){
  if(n<=2)return {special:true,crop:[268,392,690,968],left:350,right:875,top:636,bottom:1117,center:675,pitch:68.2,rows:7};
  const choices=[{left:129,right:947,crop:[65,78,945,1582]},{left:277,right:1096,crop:[214,78,945,1582]}];
  const matches=choices.filter(g=>{
    let good=0,count=0;
    for(let y=230;y<1510;y+=20)for(const x of [g.left-25,g.right+25]){
      count++;if(mint(d,(y*W+x)*4))good++;
    }
    return good/count>.8;
  });
  if(matches.length!==1)return null;
  return Object.assign(matches[0],{special:false,top:220,bottom:1533,center:280,pitch:86.1,rows:15});
}
function findMarkers(d,g){
  // Work at half resolution. Only disconnected, marker-shaped green components
  // inside the printed text panel qualify; decorative bands and frames do not.
  const x0=g.left,y0=g.top,sw=Math.floor((g.right-x0)/2),sh=Math.floor((g.bottom-y0)/2);
  const mask=new Uint8Array(sw*sh),queue=new Int32Array(sw*sh),markers=[];
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)
    if(mint(d,((y0+y*2)*W+x0+x*2)*4))mask[y*sw+x]=1;
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue;
    let head=0,tail=1,minx=sw,maxx=0,miny=sh,maxy=0;
    queue[0]=i;mask[i]=0;
    while(head<tail){
      const p=queue[head++],x=p%sw,y=(p/sw)|0;
      minx=Math.min(minx,x);maxx=Math.max(maxx,x);miny=Math.min(miny,y);maxy=Math.max(maxy,y);
      if(x>0&&mask[p-1]){mask[p-1]=0;queue[tail++]=p-1}
      if(x+1<sw&&mask[p+1]){mask[p+1]=0;queue[tail++]=p+1}
      if(y>0&&mask[p-sw]){mask[p-sw]=0;queue[tail++]=p-sw}
      if(y+1<sh&&mask[p+sw]){mask[p+sw]=0;queue[tail++]=p+sw}
    }
    const width=(maxx-minx+1)*2,height=(maxy-miny+1)*2,area=tail*4;
    if(width<(g.special?22:26)||width>68||height<28||height>76||area<430||area>3000||area/(width*height)<.38)continue;
    const marker={x:x0+minx*2,right:x0+(maxx+1)*2,y:y0+miny*2,bottom:y0+(maxy+1)*2};
    const cy=(marker.y+marker.bottom)/2;
    marker.row=Math.round((cy-g.center)/g.pitch);
    if(marker.row<0||marker.row>=g.rows||Math.abs(cy-g.center-marker.row*g.pitch)>22)throw Error("Unexpected marker line");
    markers.push(marker);
  }
  return markers.sort((a,b)=>a.row-b.row||b.x-a.x);
}
function rowsFor(d,g,markers,entries,n){
  const rows=[];
  for(let row=0;row<g.rows;row++){
    const center=g.center+row*g.pitch;
    const top=Math.max(g.top,Math.round(center-g.pitch*.59)),bottom=Math.min(g.bottom,Math.round(center+g.pitch*.41));
    let left=g.right,right=g.left,green=0,samples=0;
    for(let x=g.left;x<g.right;x+=2){
      let black=0;
      for(let y=top;y<bottom;y+=2){
        const i=(y*W+x)*4;
        if(ink(d,i))black++;
        if(!g.special){samples++;if(mint(d,i))green++}
      }
      if(black>=2){left=Math.min(left,x);right=Math.max(right,x+2)}
    }
    const ms=markers.filter(m=>m.row===row);
    for(const m of ms){left=Math.min(left,m.x);right=Math.max(right,m.right)}
    rows.push({row,top,bottom,left:Math.max(g.left,left-4),right:Math.min(g.right,right+4),markers:ms,heading:!g.special&&green/samples>.24,skip:false});
  }
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    if(row.heading){
      if(row.markers.length)throw Error("Marker inside surah heading");
      row.skip=true;
      const next=rows[i+1],following=markers.find(m=>m.row>i);
      const verse=following&&entries[markers.indexOf(following)];
      // The only surah without the opening basmala is al-Tawbah.
      if(verse&&verse.ayah===1&&verse.surah!==9){
        if(!next||next.markers.length)throw Error("Unexpected opening line");
        next.skip=true;
      }
    }
  }
  if(n===2)rows[0].skip=true; // Original unnumbered basmala.
  return rows;
}
function makeMap(d,g,entries,n){
  if(!g||!entries||!entries.length)throw Error("No verified page marker index");
  const markers=findMarkers(d,g);
  if(markers.length!==entries.length)throw Error("Marker count differs from page index");
  const rows=rowsFor(d,g,markers,entries,n),regions=new Map();
  let index=0;
  function add(id,x1,x2,row){
    if(!id||x2-x1<5)return;
    const rect={x:x1,y:row.top,w:x2-x1,h:row.bottom-row.top};
    if(!regions.has(id))regions.set(id,[]);
    regions.get(id).push(rect);
  }
  for(const row of rows){
    if(row.skip)continue;
    if(row.right<=row.left)continue;
    let cursor=row.right;
    for(const m of row.markers){
      const entry=entries[index++];
      if(!entry||m.x>=cursor||m.x<row.left-2||m.right>row.right+2)throw Error("Invalid ayah boundary");
      add(entry.id,m.x-2,cursor,row);
      cursor=m.x-2;
    }
    // The portion left of a marker is the beginning of the following ayah.
    // Never assign an unindexed trailing portion to the preceding ayah.
    if(entries[index])add(entries[index].id,row.left,cursor,row);
  }
  if(index!==entries.length||regions.size!==entries.length)throw Error("Incomplete selection regions");
  return regions;
}
function css(el,props){Object.assign(el.style,props);return el}
function canvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
function notify(host,message){
  let el=host.querySelector("[data-mushaf-status]");
  if(!el){el=document.createElement("div");el.dataset.mushafStatus="1";el.setAttribute("role","status");host.appendChild(el);
    css(el,{position:"absolute",bottom:"12px",left:"50%",transform:"translateX(-50%)",background:"#003b38",color:"#fff4d5",padding:"7px 12px",borderRadius:"8px",font:"12px system-ui",maxWidth:"90%",textAlign:"center",pointerEvents:"none",zIndex:"5"});
  }
  el.textContent=message;clearTimeout(el._hide);el._hide=setTimeout(()=>el.remove(),2200);
}
window.riyadMountMushafPage=function(host,n,dark,navigate){
  if(!host||host.dataset.mushafMounted)return;
  host.dataset.mushafMounted="1";
  host.setAttribute("role","region");host.setAttribute("aria-label","Original Quran page "+n);host.tabIndex=0;
  css(host,{position:"relative",display:"block",width:"100%",height:"100%",overflow:"hidden",background:dark?"#000":"#fff",touchAction:"none",userSelect:"none",outline:"none"});
  const base=canvas(1,1),overlay=canvas(1,1);
  for(const c of [base,overlay])css(c,{position:"absolute",inset:"0",width:"100%",height:"100%",objectFit:"contain",display:"block",pointerEvents:"none"});
  if(dark)base.style.filter="invert(1) hue-rotate(180deg)";
  host.append(base,overlay);
  let crop=[0,0,W,H],regions=null,selected=null,ready=false,failed=false,down=null,lastTap=null;
  function drawHighlight(){
    const ctx=overlay.getContext("2d");ctx.clearRect(0,0,overlay.width,overlay.height);
    if(!selected||!regions)return;
    ctx.fillStyle=dark?"rgba(255,213,105,.25)":"rgba(224,175,49,.25)";
    for(const r of regions.get(selected)||[])ctx.fillRect(r.x-crop[0],r.y-crop[1],r.w,r.h);
  }
  function toSource(clientX,clientY){
    const b=host.getBoundingClientRect(),scale=Math.min(b.width/crop[2],b.height/crop[3]);
    if(!(scale>0))return null;
    const x=(clientX-b.left-(b.width-crop[2]*scale)/2)/scale;
    const y=(clientY-b.top-(b.height-crop[3]*scale)/2)/scale;
    if(x<0||y<0||x>crop[2]||y>crop[3])return null;
    return {x:x+crop[0],y:y+crop[1]};
  }
  function selectAt(x,y){
    if(!ready){notify(host,"Opening original Mushaf…");return}
    if(!regions){notify(host,failed?"Ayah position could not be verified on this page":"Checking ayah positions…");return}
    const p=toSource(x,y);if(!p)return;
    let hit=null;
    for(const [id,rects] of regions)if(rects.some(r=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h)){hit=id;break}
    selected=hit===selected?null:hit;drawHighlight();
  }
  function move(delta){
    const now=performance.now();
    if(now-lastNavigation<450)return;lastNavigation=now;
    if(typeof navigate==="function")navigate(delta);
  }
  host.addEventListener("dblclick",e=>{e.preventDefault();e.stopPropagation();selectAt(e.clientX,e.clientY)});
  host.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse")return;
    down={x:e.clientX,y:e.clientY,t:performance.now()};
    try{host.setPointerCapture(e.pointerId)}catch(_){}
  });
  host.addEventListener("pointercancel",()=>{down=null;lastTap=null});
  host.addEventListener("pointerup",e=>{
    if(e.pointerType==="mouse"||!down)return;
    e.preventDefault();e.stopPropagation();
    const dx=e.clientX-down.x,dy=e.clientY-down.y,now=performance.now();down=null;
    if(Math.max(Math.abs(dx),Math.abs(dy))>45){
      lastTap=null;move(Math.abs(dy)>=Math.abs(dx)?(dy<0?1:-1):(dx>0?1:-1));return;
    }
    if(Math.max(Math.abs(dx),Math.abs(dy))>15){lastTap=null;return}
    if(lastTap&&now-lastTap.t<360&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<28){
      lastTap=null;selectAt(e.clientX,e.clientY);
    }else lastTap={x:e.clientX,y:e.clientY,t:now};
  });
  host.addEventListener("wheel",e=>{if(Math.abs(e.deltaY)<8)return;e.preventDefault();e.stopPropagation();move(e.deltaY>0?1:-1)},{passive:false});
  host.addEventListener("keydown",e=>{if(["ArrowDown","ArrowLeft","ArrowUp","ArrowRight"].includes(e.key)){e.preventDefault();e.stopPropagation();move(e.key==="ArrowDown"||e.key==="ArrowLeft"?1:-1)}});
  const img=new Image();
  img.decoding="async";
  img.onload=async()=>{
    try{
      // Normalize only the coordinate system. The artwork is never re-typeset.
      const source=canvas(W,H),cx=source.getContext("2d",{willReadFrequently:true});
      cx.drawImage(img,0,0,W,H);
      const d=cx.getImageData(0,0,W,H).data,ratio=img.naturalWidth/img.naturalHeight;
      const g=Math.abs(ratio-W/H)<.015?sourceGeometry(n,d):null;
      crop=g?g.crop:[0,0,W,H];
      base.width=overlay.width=crop[2];base.height=overlay.height=crop[3];
      base.getContext("2d").drawImage(source,...crop,0,0,crop[2],crop[3]);
      ready=true;
      try{const pages=await catalog();regions=makeMap(d,g,pages[n-1],n)}
      catch(e){failed=true;console.warn("Mushaf selection disabled for page "+n,e)}
    }catch(e){
      // Even if pixel access fails, display the unmodified source image.
      failed=true;ready=true;const original=document.createElement("img");original.src=img.src;
      css(original,{position:"absolute",inset:"0",width:"100%",height:"100%",objectFit:"contain",filter:dark?"invert(1) hue-rotate(180deg)":"none",pointerEvents:"none"});
      base.replaceWith(original);console.warn("Original Mushaf crop unavailable",e);
    }
  };
  img.onerror=()=>notify(host,"Original page unavailable. Use the page arrows to retry.");
  img.src=new URL("quran_pages/page_"+String(n).padStart(4,"0")+".jpg",ROOT).href;
};
})();