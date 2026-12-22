import{useState}from'react';import{short}from'./ui.jsx';
export const lastMonths=n=>[...Array(n)].map((_,i)=>{const d=new Date(new Date().getFullYear(),new Date().getMonth()-(n-1-i),1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')});
export const mon=m=>new Date(+m.slice(0,4),+m.slice(5)-1,1).toLocaleString('en-US',{month:'short'});
export function Donut({title,segs,big,fmt=short,right}){const tot=segs.reduce((a,x)=>a+x.v,0),R=70,C=2*Math.PI*R;let off=0;
 return<section className="card chart"><div className="ch"><h3>{title}</h3>{right}</div><div className="donut">
  <svg viewBox="0 0 200 200" className="dsvg" role="img" aria-label={title}><circle cx="100" cy="100" r={R} fill="none" stroke="#eef0f3" strokeWidth="26"/>
   {tot>0&&segs.map((x,i)=>{const len=Math.max(x.v/tot*C-2,0),el=<circle key={i} cx="100" cy="100" r={R} fill="none" stroke={x.c} strokeWidth="26" strokeDasharray={`${len} ${C-len}`} strokeDashoffset={-off} transform="rotate(-90 100 100)"><title>{x.l}: {fmt(x.v)}</title></circle>;off+=x.v/tot*C;return el})}
   <text x="100" y="112" textAnchor="middle" className="dc">{tot>0?big:'—'}</text></svg>
  <ul className="dleg">{segs.map(x=><li key={x.l}><i style={{background:x.c}}/><span>{x.l}</span><b>{tot?Math.round(x.v/tot*100):0}%</b><small>{fmt(x.v)}</small></li>)}</ul></div></section>}
export function BarChart({title,data,names,colors,fmt=short,right}){const[h,setH]=useState(-1);const max=Math.max(1,...data.flatMap(d=>d.v)),raw=max/4,mag=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].map(x=>x*mag).find(x=>x>=raw),top=step*4;
 const W=520,H=240,L=50,T=14,B=28,iw=W-L-8,ih=H-T-B,gw=iw/data.length,n=names.length,bw=Math.min(36,gw*.62/n);
 return<section className="card chart"><div className="ch"><h3>{title}</h3>{right}</div>
  <svg viewBox={`0 0 ${W} ${H}`} className="bsvg" onMouseLeave={()=>setH(-1)} role="img" aria-label={title}>
   {[0,1,2,3,4].map(i=>{const y=T+ih-i*ih/4;return<g key={i}><line x1={L} x2={W-8} y1={y} y2={y} stroke="#eceff3"/><text x={L-8} y={y+4} textAnchor="end" className="ax">{i?fmt(step*i):'0'}</text></g>})}
   {data.map((d,i)=>{const cx=L+gw*i+gw/2;return<g key={i} onMouseEnter={()=>setH(i)} onClick={()=>setH(i)}><rect x={L+gw*i} y={T} width={gw} height={ih} fill="transparent"/>
    {d.v.map((v,k)=>{const bh=v/top*ih;return<rect key={k} x={cx-bw*n/2+k*bw+(k?1.5:0)} y={T+ih-bh} width={bw-(n>1?1.5:0)} height={Math.max(bh,v>0?2:0)} rx="5" fill={colors[k]} opacity={h<0||h===i?1:.55}/>})}
    <text x={cx} y={H-8} textAnchor="middle" className="ax">{d.l}</text></g>})}
   {h>=0&&(()=>{const d=data[h],cx=L+gw*h+gw/2,y=T+ih-Math.max(...d.v)/top*ih,w=n>1?150:96,ht=n>1?14+n*17:42,bx=Math.min(Math.max(cx-w/2,L),W-w-8),by=Math.max(y-ht-8,2);
    return<g className="tip" pointerEvents="none"><rect x={bx} y={by} width={w} height={ht} rx="8"/>{n>1?names.map((nm,k)=><text key={k} x={bx+10} y={by+19+k*17} className="tt">{nm}: {fmt(d.v[k])}</text>):<><text x={bx+10} y={by+18} className="tt">{fmt(d.v[0])}</text><text x={bx+10} y={by+33} className="ts">{names[0]}</text></>}</g>})()}
  </svg>{n>1&&<div className="blegend">{names.map((nm,k)=><span key={nm}><i style={{background:colors[k]}}/>{nm}</span>)}</div>}</section>}
