import{useState,useEffect,useCallback,useRef}from'react';
import{BrowserRouter,Routes,Route,NavLink,Navigate,useNavigate,useParams,Link}from'react-router-dom';
import{api,inr,today,dmy}from'./lib.js';import Doc from'./Doc.jsx';import{Card,Err,ROLE,useLoad}from'./ui.jsx';import{Toasts,Bell,AskHost,ask,notify}from'./ui_extra.jsx';import{DocForm,Enquiry,Users,ChangePassword}from'./pages.jsx';import{Staff}from'./staff.jsx';import{Purchase,PurchaseForm,PurchaseView,Approvals}from'./purchase.jsx';import{SmartDocuments}from'./smart-documents.jsx';
import{Migration}from'./migration.jsx';import{Chat}from'./chat.jsx';import{GstReport}from'./gstreport.jsx';import{Dashboard,Details}from'./dash.jsx';import{Attendance,Wages}from'./att.jsx';import{Parties}from'./parties.jsx';import{Receivable,Payable,PurchaseReport,Departments,ActivityLog,jsonFile}from'./reports.jsx';

const EVERY=['admin','accounts','hr','supervisor','production'];
const ACC=['admin','accounts'];
const MENU=[[null,[['/chat','Chat',EVERY],['/dashboard','Dashboard',ACC],['/approvals','Approvals',['admin']]]],
 ['Sales',[['/quotations','Quotations',ACC],['/invoices','Invoices',ACC],['/parties','Customers & suppliers',ACC],['/enquiries','Enquiries',ACC]]],
 ['Purchase',[['/purchase','Purchase',['admin','production','accounts']],['/smart-documents','Smart Documents AI',['admin','accounts','production']]]],
 ['Accounts',[['/receivable','Receivable',ACC],['/payable','Payable',ACC],['/purchase-report','Purchase report',ACC],['/gst','GST report',ACC]]],
 ['HR & Payroll',[['/attendance','Attendance',['admin','hr','supervisor','production']],['/wages','Wages & payments',EVERY],['/staff','Staff & workers',['admin','hr']],['/departments','Departments',['admin','accounts','hr']]]],
 ['Admin',[['/users','Logins & roles',['admin']],['/migration','Data migration',['admin']],['/activity','Activity log',['admin']]]]];
const NAV_ICON_PATHS={
'/chat':'M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z',
'/dashboard':'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
'/approvals':'M9 12l2 2 4-4 M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z',
'/quotations':'M6 3h9l4 4v14H6z M15 3v5h5 M9 12h7 M9 16h7',
'/invoices':'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2z M9 10h6 M9 14h6',
'/parties':'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
'/enquiries':'M3 5h18v14H3z M3 7l9 6 9-6',
'/purchase':'M12 3 21 8 12 13 3 8z M3 8v9l9 5 9-5V8 M12 13v9',
'/smart-documents':'M7 3h8l5 5v13H7z M15 3v5h5 M10 13h7 M10 17h7',
'/receivable':'M3 5h18v15H3z M3 9h18 M16 14h.01',
'/payable':'M3 10l9-7 9 7 M4 10h16 M6 10v9 M10 10v9 M14 10v9 M18 10v9 M3 21h18',
'/purchase-report':'M3 3v18h18 M7 14v3 M12 9v8 M17 5v12',
'/gst':'M5 3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2z M9 10h6 M9 14h6',
'/attendance':'M12 8v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
'/wages':'M6 3h12 M6 8h12 M6 3c8 0 8 10 0 10h1l8 8',
'/staff':'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M20 8v6 M17 11h6',
'/departments':'M3 21h18 M5 21V7l7-4 7 4v14 M9 10h.01 M15 10h.01 M9 14h.01 M15 14h.01',
'/users':'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z M9 12l2 2 4-4',
'/activity':'M22 12h-4l-3 9L9 3l-3 9H2',
 '/settings':'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 2.9-.2-.1a1.7 1.7 0 0 0-1.9.2l-.1.1h-3.4l-.1-.2a1.7 1.7 0 0 0-1.5-1l-.2 0-1.7-2.9.1-.2a1.7 1.7 0 0 0-.3-1.8l-.1-.2V10l.2-.1a1.7 1.7 0 0 0 .2-1.9l-.1-.2 1.7-2.9.2.1a1.7 1.7 0 0 0 1.9-.2l.1-.1h3.4l.1.2a1.7 1.7 0 0 0 1.5 1l.2 0 1.7 2.9-.1.2a1.7 1.7 0 0 0 .3 1.8l.1.2v3.4Z'
};
function NavIcon({path}){return <svg className="nav-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={NAV_ICON_PATHS[path]||NAV_ICON_PATHS['/quotations']}/></svg>}
const home=r=>r==='production'?'/purchase':r==='supervisor'||r==='hr'?'/attendance':'/dashboard';

export default function App(){const[u,setU]=useState(()=>JSON.parse(localStorage.getItem('u')||'null'));
 return<BrowserRouter><Toasts/><AskHost/><Routes><Route path="/enquiry" element={<Enquiry/>}/><Route path="/login" element={<Login on={setU}/>}/>
  <Route path="/*" element={u?<Shell u={u} out={()=>{localStorage.clear();setU(null)}}/>:<Navigate to="/login"/>}/></Routes></BrowserRouter>}

function Login({on}){const navigate=useNavigate();const[f,setF]=useState({username:'',password:''}),[e,setE]=useState(),[busy,setBusy]=useState(false);
 const go=async ev=>{ev.preventDefault();if(!f.username.trim()||!f.password)return setE('Enter your username and password');try{setBusy(true);const r=await api('/login',{method:'POST',body:f});if(!r?.token||!r?.user)throw new Error('Login response was incomplete. Please try again.');localStorage.setItem('t',r.token);localStorage.setItem('u',JSON.stringify(r.user));on(r.user);navigate(home(r.user.role),{replace:true})}catch(x){setE(x.message);setBusy(false)}};
 return<div className="login"><form onSubmit={go} className="loginbox"><img src="/logo.jpeg" alt="Vilsun Automation India"/><h2>Sign in to Vilsun ERP</h2>
  <label>Username<input value={f.username} onChange={x=>setF({...f,username:x.target.value})} autoFocus/></label>
  <label>Password<input type="password" value={f.password} onChange={x=>setF({...f,password:x.target.value})}/></label><Err e={e}/>
  <button className="btn" disabled={busy}>{busy?'Signing in...':'Sign in'}</button>{busy&&<div className="login-wait"><span className="mini-spin"/> Verifying your account...</div>}<Link to="/enquiry" className="muted">Customer? Send an enquiry</Link></form></div>}

function Shell({u,out}){const[open,setOpen]=useState(false),[query,setQuery]=useState(''),[searchOpen,setSearchOpen]=useState(false),[calendarOpen,setCalendarOpen]=useState(false),[pickedDate,setPickedDate]=useState(today()),[dark,setDark]=useState(()=>localStorage.getItem('vilsun-theme')==='dark'),[now,setNow]=useState(()=>new Date());const searchRef=useRef(null),dateRef=useRef(null),nav=useNavigate();
 const groups=MENU.map(([h,l])=>[h,l.filter(m=>m[2].includes(u.role))]).filter(g=>g[1].length);
 const searchable=groups.flatMap(([,items])=>items.map(([path,label])=>({path,label})));
 const matches=searchable.filter(x=>(x.label+' '+x.path).toLowerCase().includes(query.trim().toLowerCase())).slice(0,8);
 const[badge,setBadge]=useState({}),[recordMatches,setRecordMatches]=useState([]);useEffect(()=>{if(query.trim().length<2){setRecordMatches([]);return}let live=true;const term=query.trim().toLowerCase(),timer=setTimeout(async()=>{const jobs=[];if(['admin','accounts'].includes(u.role)){jobs.push(api('/documents?type=invoice').then(a=>(a||[]).filter(x=>[x.number,x.company,x.party_name].some(v=>String(v||'').toLowerCase().includes(term))).slice(0,5).map(x=>({label:x.number+' · '+(x.company||x.party_name||'Customer'),path:'/doc/'+x.id,kind:'Invoice'}))));jobs.push(api('/documents?type=quotation').then(a=>(a||[]).filter(x=>[x.number,x.company,x.party_name].some(v=>String(v||'').toLowerCase().includes(term))).slice(0,4).map(x=>({label:x.number+' · '+(x.company||x.party_name||'Customer'),path:'/doc/'+x.id,kind:'Quotation'}))));jobs.push(api('/parties').then(a=>(a||[]).filter(x=>[x.name,x.phone,x.gstin].some(v=>String(v||'').toLowerCase().includes(term))).slice(0,5).map(x=>({label:x.name,path:'/parties',kind:'Customer / Supplier'}))))}if(['admin','hr','supervisor','production'].includes(u.role))jobs.push(api('/staff').then(a=>(a||[]).filter(x=>[x.name,x.emp_no,x.phone].some(v=>String(v||'').toLowerCase().includes(term))).slice(0,5).map(x=>({label:x.name+' · '+(x.emp_no||'Employee'),path:'/staff',kind:'Employee'}))));Promise.all(jobs.map(x=>x.catch(()=>[]))).then(groups=>{if(live)setRecordMatches(groups.flat().slice(0,10))})},320);return()=>{live=false;clearTimeout(timer)}},[query,u.role]);useEffect(()=>{const f=()=>{if(!document.hidden)api('/badges').then(setBadge).catch(()=>{})};f();const t=setInterval(f,30000);addEventListener('vilsun:badges',f);return()=>{clearInterval(t);removeEventListener('vilsun:badges',f)}},[]);
 useEffect(()=>{const t=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(t)},[]);
 useEffect(()=>{document.documentElement.classList.toggle('vilsun-dark',dark);localStorage.setItem('vilsun-theme',dark?'dark':'light');return()=>document.documentElement.classList.remove('vilsun-dark')},[dark]);
 useEffect(()=>{const key=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSearchOpen(true);setTimeout(()=>searchRef.current?.focus(),0)}if(e.key==='Escape'){setSearchOpen(false);setCalendarOpen(false)}};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)},[]);
 const choose=x=>{setQuery('');setSearchOpen(false);nav(x.path)};
 const count={'/chat':badge.chat,'/approvals':badge.approvals};
 const dateText=now.toLocaleDateString('en-IN',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});
 const timeText=now.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
 return<><div className="shell"><aside className={'side no-print'+(open?' open':'')}><div className="brand"><img className="brand-mark-img" src="/vilsun-logo.svg" alt="Vilsun Automation India"/><div><b>Vilsun ERP</b><small>Automation India</small></div></div>
  <nav className="screenshot-nav" onClick={()=>setOpen(false)}>{groups.map(([h,l],i)=><div className="navgrp" key={i}>{h&&<h4>{h}</h4>}{l.map(([p,t])=><NavLink key={p} to={p}><NavIcon path={p}/><span>{t}</span>{count[p]>0&&<b className="badge">{count[p]}</b>}</NavLink>)}</div>)}</nav>
  <div className="side-footer"><div className="me"><div className="me-avatar">{(u.name||"V").split(" ").map(x=>x[0]).slice(0,2).join("")}</div><div className="me-copy"><b>{u.name}</b><small>{ROLE[u.role]}</small></div></div><button className="side-logout" onClick={out}><span>↪</span> Logout</button></div></aside>
  <main><div className="topbar no-print"><button className="burger" onClick={()=>setOpen(!open)}>☰</button><div className="search-wrap"><div className="top-search"><span className="search-glyph">⌕</span><input ref={searchRef} value={query} onFocus={()=>setSearchOpen(true)} onChange={e=>{setQuery(e.target.value);setSearchOpen(true)}} onKeyDown={e=>{if(e.key==='Enter'&&matches[0])choose(matches[0])}} placeholder="Search anything... (Ctrl + K)"/>{query&&<button className="search-clear" onClick={()=>{setQuery('');searchRef.current?.focus()}}>×</button>}</div>{searchOpen&&<><button className="search-dismiss" aria-label="Close search" onClick={()=>setSearchOpen(false)}/><div className="search-results">{matches.map(x=><button key={'nav'+x.path} onClick={()=>choose(x)}><span>⌕</span><b>{x.label}</b><small>Page</small></button>)}{recordMatches.map((x,i)=><button key={'rec'+x.kind+i} onClick={()=>choose(x)}><span>↳</span><b>{x.label}</b><small>{x.kind}</small></button>)}{!matches.length&&!recordMatches.length&&<p>{query.trim().length<2?'Type at least 2 characters to search ERP records.':'No matching ERP records found.'}</p>}</div></>}</div>
   <div className="top-tools"><Bell/><button className="top-tool-btn" title="Calendar" onClick={()=>setCalendarOpen(!calendarOpen)}><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg></button><button className="top-tool-btn" title={dark?'Switch to light mode':'Switch to dark mode'} onClick={()=>setDark(!dark)}>{dark?<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>:<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/></svg>}</button></div>
   <div className="top-date-wrap"><button className="top-date" onClick={()=>setCalendarOpen(!calendarOpen)}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg> &nbsp; {dateText} <small>{timeText}</small></button>{calendarOpen&&<div className="calendar-pop"><b>Calendar</b><input ref={dateRef} type="date" value={pickedDate} onChange={e=>setPickedDate(e.target.value)}/><button onClick={()=>{setPickedDate(today());setCalendarOpen(false)}}>Today</button></div>}</div>
  </div>
  <Routes><Route path="/" element={<Navigate to={home(u.role)}/>}/><Route path="/dashboard" element={<Dashboard u={u}/>}/>
   <Route path="/quotations" element={<DocList u={u} type="quotation"/>}/><Route path="/invoices" element={<DocList u={u} type="invoice"/>}/>
   <Route path="/new/:type" element={<DocForm/>}/><Route path="/doc/:id" element={<DocView u={u}/>}/>
   <Route path="/enquiries" element={<Enquiries/>}/><Route path="/parties" element={<Parties/>}/><Route path="/attendance" element={<Attendance/>}/><Route path="/details/:kind" element={<Details/>}/><Route path="/wages" element={<Wages u={u}/>}/>
   <Route path="/purchase" element={<Purchase u={u}/>}/><Route path="/smart-documents" element={<SmartDocuments/>}/><Route path="/purchase/new/:kind" element={<PurchaseForm/>}/><Route path="/purchase/:id" element={<PurchaseView u={u}/>}/><Route path="/purchase/:id/edit" element={<PurchaseForm/>}/><Route path="/approvals" element={<Approvals/>}/><Route path="/chat" element={<Chat u={u}/>}/><Route path="/gst" element={<GstReport/>}/><Route path="/staff" element={<Staff/>}/><Route path="/users" element={<Users/>}/><Route path="/migration" element={<Migration/>}/><Route path="/receivable" element={<Receivable/>}/><Route path="/payable" element={<Payable/>}/><Route path="/purchase-report" element={<PurchaseReport/>}/><Route path="/departments" element={<Departments/>}/><Route path="/activity" element={<ActivityLog/>}/><Route path="/settings" element={<ChangePassword/>}/></Routes></main></div></>}



const status=d=>d.paid>=d.total-.005?['Paid','good']:d.paid>0?['Part paid','warn']:['Unpaid','bad'];
function DocList({type,u}){const nav=useNavigate();const[l,go,e]=useLoad(()=>api('/documents?type='+type),[type]);const[busy,setBusy]=useState(false),[imsg,setImsg]=useState('');const Q=type==='quotation',name=Q?'Quotations':'Invoices';
 const exportJson=()=>jsonFile('Vilsun_'+(Q?'Quotations':'Invoices')+'_'+today()+'.json',{format:'vilsun-erp-documents',version:1,type,exportedAt:new Date().toISOString(),documents:l||[]});
 const importJson=async file=>{if(!file)return;setImsg('');try{const parsed=JSON.parse(await file.text()),docs=Array.isArray(parsed)?parsed:parsed.documents;if(!Array.isArray(docs)||!docs.length)throw Error('This JSON does not contain a documents array.');if(!docs.every(x=>!x.type||x.type===type))throw Error('This file contains a different document type. Open the matching page.');if(!window.confirm('Import '+docs.length+' '+(Q?'quotation':'invoice')+' record(s)? Existing records will not be overwritten.'))return;setBusy(true);const r=await api('/documents/import',{method:'POST',body:{type,documents:docs},quiet:true});setImsg(r.msg+(r.failed?.length?' · '+r.failed.slice(0,5).map(x=>'Row '+x.row+': '+x.error).join(' | '):''));go()}catch(x){setImsg(x.message)}finally{setBusy(false)}};
 const conv=async id=>{if(!await ask({title:'Create an invoice from this quotation?',text:'18% GST is added. You can delete the invoice later if needed.',ok:'Create invoice'}))return;const r=await api(`/documents/${id}/convert`,{method:'POST'});nav('/doc/'+r.id)};
 const del=async d=>{if(await ask({title:`Delete ${d.number} permanently?`,text:'This also removes its payments. The deletion is recorded in the activity log.',ok:'Delete',danger:true})){await api('/documents/'+d.id,{method:'DELETE'});go()}};
 return<><div className="ph"><h1>{name}</h1><div className="row"><button className="btn ghost" onClick={exportJson} disabled={!l?.length}>Export JSON</button><label className="btn ghost" style={{cursor:'pointer'}}>Import JSON<input type="file" accept=".json,application/json" disabled={busy} style={{display:'none'}} onChange={x=>{importJson(x.target.files[0]);x.target.value=''}}/></label><Link className="btn" to={'/new/'+type}>New {Q?'quotation':'invoice'}</Link></div></div><Err e={e}/>{imsg&&<p className="note">{imsg}</p>}
  <Card><div className="tw"><table><thead><tr><th>Number</th><th>Customer</th><th>Date</th><th>Made by</th><th className="r">Total</th>{!Q&&<th className="r">Paid</th>}<th>Status</th><th/></tr></thead><tbody>
   {l?.map(d=>{const[s,c]=Q?[d.status==='converted'?'Invoiced':'Open',d.status==='converted'?'good':'warn']:status(d);return<tr key={d.id}><td><Link to={'/doc/'+d.id}><b>{d.number}</b></Link></td><td>{d.company||d.party_name}</td><td>{dmy(d.doc_date)}</td><td>{d.created_name||'—'}</td><td className="r">{inr(d.total)}</td>{!Q&&<td className="r">{inr(d.paid)}</td>}<td><span className={'tag '+c}>{s}</span></td>
    <td className="r acts"><Link className="ab edit" to={'/doc/'+d.id}>Open</Link>{Q&&d.status!=='converted'&&<button className="ab good" onClick={()=>conv(d.id)}>Make invoice</button>}{u.role==='admin'&&<button className="ab danger" onClick={()=>del(d)}>Delete</button>}</td></tr>})}
   {l&&!l.length&&<tr><td colSpan="8" className="muted">No {name.toLowerCase()} yet. Create your first one.</td></tr>}</tbody></table></div></Card></>}


function DocView({u}){const{id}=useParams(),nav=useNavigate();const[d,go,e]=useLoad(()=>api('/documents/'+id),[id]);const[p,setP]=useState({amount:'',mode:'Bank transfer',paid_on:today(),reference:''}),[pe,setPe]=useState();
 if(e)return<Err e={e}/>;if(!d)return<p>Loading…</p>;const paid=d.payments.reduce((a,x)=>a+x.amount,0),bal=d.total-paid,inv=d.type==='invoice';
 const pay=async()=>{if(!(+p.amount>0))return setPe('Enter an amount more than 0');if(+p.amount>bal+.005)return setPe('Amount is more than the balance due');try{await api(`/documents/${id}/payments`,{method:'POST',body:p});setP({...p,amount:'',reference:''});setPe();go()}catch(x){setPe(x.message)}};
 return<><div className="ph no-print"><div><h1>{d.number}</h1>{d.created_name&&<small className="muted">Made by {d.created_name}</small>}</div><div className="row"><button className="btn" onClick={()=>window.print()}>Print / save as PDF</button>
   {u.role==='admin'&&<button className="btn red" onClick={async()=>{if(await ask({title:'Delete this document permanently?',ok:'Delete',danger:true})){await api('/documents/'+id,{method:'DELETE'});nav(inv?'/invoices':'/quotations')}}}>Delete</button>}</div></div>
  {inv&&<div className="no-print"><Card t={`Payments · balance ${inr(bal)}`}>{d.payments.map(x=><div className="li" key={x.id}><div><b>{inr(x.amount)}</b><small>{x.mode} · {dmy(x.paid_on)} {x.reference}</small></div>{u.role==='admin'&&<button className="x" onClick={async()=>{await api('/payments/'+x.id,{method:'DELETE'});go()}}>Remove</button>}</div>)}
   {bal>.005&&<div className="fg pay"><label>Amount<input type="number" value={p.amount} placeholder={bal} onChange={x=>setP({...p,amount:x.target.value})}/></label><label>Mode<select value={p.mode} onChange={x=>setP({...p,mode:x.target.value})}>{['Bank transfer','UPI','Cheque','Cash'].map(m=><option key={m}>{m}</option>)}</select></label>
    <label>Date<input type="date" value={p.paid_on} onChange={x=>setP({...p,paid_on:x.target.value})}/></label><label>Reference<input value={p.reference} onChange={x=>setP({...p,reference:x.target.value})}/></label><button className="btn" onClick={pay}>Record payment</button></div>}<Err e={pe}/></Card></div>}
  <div className="paper"><Doc d={d}/></div></>}




function Enquiries(){const[l,go,e]=useLoad(()=>api('/enquiries'),[]);
 return<><div className="ph"><h1>Customer enquiries</h1><button className="btn ghost" onClick={()=>navigator.clipboard.writeText(location.origin+'/enquiry').then(()=>notify('Enquiry form link copied.'))}>Copy public form link</button></div><Err e={e}/>
  {l?.map(x=><Card key={x.id}><div className="ch"><h3>{x.name} {x.company&&<small>· {x.company}</small>}</h3><select value={x.status} onChange={async v=>{await api('/enquiries/'+x.id,{method:'PUT',body:{status:v.target.value}});go()}}><option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option></select></div>
   <p>{x.message}</p><small className="muted">{x.phone} {x.email&&'· '+x.email} · {dmy(x.created_at)}</small></Card>)}{l&&!l.length&&<p className="muted">No enquiries yet. Share the public form link with customers.</p>}</>}

