import{useState,useRef,useEffect}from'react';
/* Tally-style suggestion list: shows previous entries while typing; Enter picks; "Create new" for missing ones */
export function Suggest({value,onChange,list,onPick,onCreate,title='SUGGESTIONS',...p}){
 const[open,setO]=useState(false),[i,setI]=useState(0),[r,setR]=useState(),ref=useRef();
 const q=String(value||'').trim().toLowerCase(),items=open?list(q).slice(0,8):[],canNew=!!onCreate&&!!q&&!items.some(x=>x.t.toLowerCase()===q),n=items.length+(canNew?1:0);
 useEffect(()=>{if(!open)return;const c=()=>setO(false);addEventListener('scroll',c,true);addEventListener('resize',c);return()=>{removeEventListener('scroll',c,true);removeEventListener('resize',c)}},[open]);
 const show=()=>{setR(ref.current.getBoundingClientRect());setO(true)};
 const pick=k=>{setO(false);if(k==='new')onCreate(String(value).trim());else if(items[k])onPick(items[k])};
 const key=e=>{if(!open){if(e.key==='ArrowDown')show();return}
  if(e.key==='ArrowDown'){e.preventDefault();setI((i+1)%Math.max(n,1))}else if(e.key==='ArrowUp'){e.preventDefault();setI((i-1+n)%Math.max(n,1))}
  else if(e.key==='Enter'&&n){e.preventDefault();pick(i===items.length&&canNew?'new':i)}else if(e.key==='Escape')setO(false);
  else if(e.altKey&&e.key.toLowerCase()==='c'&&onCreate){e.preventDefault();pick('new')}};
 return<><input ref={ref} autoComplete="off" {...p} value={value} onFocus={()=>{show();setI(0)}} onChange={e=>{onChange(e.target.value);setI(0);show()}} onBlur={()=>setTimeout(()=>setO(false),150)} onKeyDown={key}/>
 {open&&n>0&&r&&<div className="sg" style={{left:r.left,top:r.bottom+2,minWidth:Math.max(r.width,300)}}>
  <div className="sgh"><span>{title}</span><span>↑↓ select · Enter pick · Esc close</span></div>
  {items.map((x,k)=><div key={k} className={'sgi'+(k===i?' on':'')} onMouseDown={e=>{e.preventDefault();pick(k)}}><span>{x.t}</span><small>{x.s}</small></div>)}
  {canNew&&<div className={'sgi new'+(i===items.length?' on':'')} onMouseDown={e=>{e.preventDefault();pick('new')}}><span>＋ Create new “{String(value).trim()}”</span><small>Alt+C</small></div>}</div>}</>}
