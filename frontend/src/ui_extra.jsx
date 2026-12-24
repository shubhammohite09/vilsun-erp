import{useState,useEffect,useRef}from'react';import{useNavigate}from'react-router-dom';
import{api}from'./lib.js';

/* ---------- notices: say what was actually done; kept in the Activity panel to reopen later ---------- */
const log=[];
export const notify=(text,bad,to,quiet)=>{const n={id:Date.now()+Math.random(),text,bad,to,quiet,at:new Date()};log.unshift(n);log.length=Math.min(log.length,40);window.dispatchEvent(new CustomEvent('vilsun:note',{detail:n}))};
export function Toasts(){const[l,setL]=useState([]);
 useEffect(()=>{const add=e=>{if(e.detail.quiet)return;setL(x=>[...x.slice(-2),e.detail]);setTimeout(()=>setL(x=>x.filter(n=>n.id!==e.detail.id)),4000)};addEventListener('vilsun:note',add);return()=>removeEventListener('vilsun:note',add)},[]);
 return<div className="toasts no-print" aria-live="polite">{l.map(n=><div key={n.id} className={'note-t'+(n.bad?' bad':'')}><i>{n.bad?'!':'✓'}</i><span>{n.text}</span><button aria-label="Close" onClick={()=>setL(x=>x.filter(y=>y.id!==n.id))}>✕</button></div>)}</div>}
const when=s=>{const d=new Date(s),t=new Date(),same=d.toDateString()===t.toDateString();return(same?'Today':d.toLocaleDateString('en-IN',{day:'numeric',month:'short'}))+', '+d.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})};
export const ACTION={created:['Added','good'],updated:['Changed','warn'],deleted:['Deleted','bad'],approved:['Approved','good'],rejected:['Rejected','bad'],converted:['Converted','good'],payment:['Payment','good']};
export function Bell(){const nav=useNavigate(),u=JSON.parse(localStorage.getItem('u')||'{}'),admin=u.role==='admin';
 const[open,setO]=useState(false),[tab,setTab]=useState(admin?'co':'me'),[co,setCo]=useState(),[,tick]=useState(0),[seen,setSeen]=useState(0),ref=useRef();
 useEffect(()=>{const f=()=>tick(x=>x+1);addEventListener('vilsun:note',f);return()=>removeEventListener('vilsun:note',f)},[]);
 useEffect(()=>{if(open&&tab==='co')api('/audit?limit=40').then(setCo).catch(()=>setCo([]))},[open,tab,log.length]);
 useEffect(()=>{if(!open)return;const off=e=>{if(e.type==='keydown'?e.key==='Escape':ref.current&&!ref.current.contains(e.target))setO(false)};addEventListener('keydown',off);addEventListener('mousedown',off);return()=>{removeEventListener('keydown',off);removeEventListener('mousedown',off)}},[open]);
 const go=to=>{if(to){setO(false);nav(to)}};const unread=log.length-seen;
 const row=(k,txt,time,to,bad,who,tag)=><button key={k} className={'brow'+(to?' link':'')+(bad?' bad':'')} onClick={()=>go(to)} disabled={!to}>{tag&&<em className={'tag '+tag[1]}>{tag[0]}</em>}<span>{who&&<b>{who} </b>}{txt}</span><small>{time}</small></button>;
 return<div className="bell no-print" ref={ref}><button className="btn ghost sm" aria-expanded={open} onClick={()=>{setO(!open);setSeen(log.length)}}><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>{!open&&unread>0&&<b className="badge">{unread}</b>}</button>
  {open&&<div className="bellbox" role="dialog" aria-label="Activity"><div className="bhead"><b>Activity</b><div className="tabs">{admin&&<button className={tab==='co'?'on':''} onClick={()=>setTab('co')}>Everyone</button>}<button className={tab==='me'?'on':''} onClick={()=>setTab('me')}>This session</button></div>
    <button className="bclose" aria-label="Close activity" onClick={()=>setO(false)}>✕</button></div>
   <div className="blist">{tab==='co'?(co?co.length?co.map(a=>row(a.id,a.message,when(a.created_at),a.link,a.action==='deleted'||a.action==='rejected',a.user_name,ACTION[a.action])):<p className="muted pad">Nothing recorded yet.</p>:<p className="muted pad">Loading…</p>)
     :log.length?log.map(n=>row(n.id,n.text,when(n.at),n.to,n.bad)):<p className="muted pad">Nothing yet. What you save, approve or delete is listed here.</p>}</div>
   {admin&&<button className="bfoot" onClick={()=>{setO(false);nav('/activity')}}>Open full activity log →</button>}</div>}</div>}

/* ---------- in-app replacement for the browser's confirm() / prompt() boxes, and success pop-ups ---------- */
let openAsk;
export const ask=o=>new Promise(done=>openAsk({...o,done}));
export const done=(title,text,ok='OK')=>ask({title,text,ok,success:true});
export function AskHost(){const[q,setQ]=useState(null),[v,setV]=useState(''),[err,setErr]=useState('');openAsk=o=>{setV(o.value??'');setErr('');setQ(o)};
 if(!q)return null;const close=r=>{setQ(null);q.done(r)};
 const ok=e=>{e.preventDefault();if(!q.input)return close(true);const bad=q.check?.(String(v).trim());if(bad)return setErr(bad);close(String(v).trim())};
 return<div className="modalbg" onMouseDown={e=>e.target===e.currentTarget&&close(q.success?true:null)}><form className={'modal small'+(q.success?' success':'')} onSubmit={ok} role="alertdialog">{q.success&&<div className="bigtick">✓</div>}<h3>{q.title}</h3>{q.text&&<p className="muted">{q.text}</p>}
  {q.input&&<label>{q.input}{q.textarea?<textarea autoFocus rows="6" placeholder={q.placeholder} value={v} onChange={e=>setV(e.target.value)}/>:<input autoFocus type={q.type||'text'} value={v} onChange={e=>setV(e.target.value)}/>}</label>}{err&&<p className="err">{err}</p>}
  <div className="row end">{!q.success&&<button type="button" className="btn ghost" onClick={()=>close(null)}>Cancel</button>}<button className={'btn'+(q.danger?' red':q.success?' green':'')} autoFocus={!q.input}>{q.ok||'OK'}</button></div></form></div>}

/* WhatsApp style ticks: one grey = sent, two grey = delivered, two blue = read */
export function Ticks({state}){const c=state==='read'?'#34b7f1':'#8a8f98';
 return<svg className="ticks" viewBox="0 0 18 12" width="17" height="11" role="img" aria-label={state==='read'?'Read':state==='delivered'?'Delivered':'Sent'}><g fill="none" stroke={c} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
  <path d="M1.5 6.5l3.3 3.3L11 2"/>{state!=='sent'&&<path d="M7 9.2l.6.6L14.3 2"/>}</g></svg>}

/* ---------- photos and files ---------- */
export const Avatar=({name,src,size=36})=>src?<img className="av" src={src} alt={name} style={{width:size,height:size}}/>:<span className="av" style={{width:size,height:size,fontSize:size*.38}}>{String(name||'?').split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()}</span>;
const readURL=f=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});
export async function shrinkImage(file,max,quality=.8){const url=await readURL(file),img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(new Error('This is not a readable image'));img.src=url});
 const k=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',quality)}
/* returns {name,data} ready to send; large photos are reduced first */
export async function toUpload(file){const MAX=3*1024*1024;
 if(/^image\/(png|jpe?g|webp)$/.test(file.type)&&file.size>900*1024)return{name:file.name.replace(/\.\w+$/,'')+'.jpg',data:await shrinkImage(file,1800,.82)};
 if(file.size>MAX)throw new Error('File is too large. Maximum size is 3 MB');
 let data=await readURL(file);if(data.startsWith('data:;'))data='data:application/octet-stream;'+data.slice(6);return{name:file.name,data}}
const blobOf=f=>{const b=atob(f.data),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return new Blob([a],{type:f.mime})};
export const saveBlob=(blob,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
export async function downloadFile(id){try{const f=await api('/files/'+id);saveBlob(blobOf(f),f.name)}catch(e){notify(e.message,true)}}
const cache={};
export function FileView({id,name,mime}){const[src,setSrc]=useState(),img=/^image\/(png|jpe?g|webp|gif)$/.test(mime||'');const alive=useRef(true);
 useEffect(()=>{alive.current=true;if(img){(cache[id]||=api('/files/'+id)).then(f=>alive.current&&setSrc(`data:${f.mime};base64,${f.data}`)).catch(()=>{delete cache[id]})}return()=>{alive.current=false}},[id]);
 return<div className="fileview">{img&&src&&<img src={src} alt={name} onClick={()=>downloadFile(id)}/>}<button type="button" className="filechip" onClick={()=>downloadFile(id)}>📎 {name||'Attached file'} <u>Download</u></button></div>}
