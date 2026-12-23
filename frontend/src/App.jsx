import{useState,useEffect,useCallback}from'react';
import{BrowserRouter,Routes,Route,NavLink,Navigate,useNavigate,useParams,Link}from'react-router-dom';
import{api,inr,today,dmy}from'./lib.js';import Doc from'./Doc.jsx';import{Card,Err,ROLE,useLoad,BrandedLoader}from'./ui.jsx';import{Toasts,Bell,AskHost,ask,notify}from'./ui_extra.jsx';import{DocForm,Enquiry,Users}from'./pages.jsx';import{Staff}from'./staff.jsx';import{Purchase,PurchaseForm,PurchaseView,Approvals}from'./purchase.jsx';import{Chat}from'./chat.jsx';import{GstReport}from'./gstreport.jsx';import{Dashboard,Details}from'./dash.jsx';import{Attendance,Wages}from'./att.jsx';import{Parties}from'./parties.jsx';import{Receivable,Payable,PurchaseReport,Departments,ActivityLog}from'./reports.jsx';

const EVERY=['admin','accounts','hr','supervisor','production'];
const ACC=['admin','accounts'];
const MENU=[[null,[['/dashboard','Dashboard',ACC],['/chat','Chat',EVERY],['/approvals','Approvals',['admin']]]],
 ['Sales',[['/quotations','Quotations',ACC],['/invoices','Invoices',ACC],['/parties','Customers & suppliers',ACC],['/enquiries','Enquiries',ACC]]],
 ['Purchase',[['/purchase','Purchase',['admin','production','accounts']]]],
 ['Accounts',[['/receivable','Receivable',ACC],['/payable','Payable',ACC],['/purchase-report','Purchase report',ACC],['/gst','GST report',ACC]]],
 ['HR & Payroll',[['/attendance','Attendance',['admin','hr','supervisor','production']],['/wages','Wages & payments',EVERY],['/staff','Staff & workers',['admin','hr']],['/departments','Departments',['admin','accounts','hr']]]],
 ['Admin',[['/users','Logins & roles',['admin']],['/activity','Activity log',['admin']]]]];
const home=r=>r==='production'?'/purchase':r==='supervisor'||r==='hr'?'/attendance':'/dashboard';

export default function App(){const[u,setU]=useState(()=>JSON.parse(localStorage.getItem('u')||'null'));
 return<BrowserRouter><Toasts/><AskHost/><Routes><Route path="/enquiry" element={<Enquiry/>}/><Route path="/login" element={u?<Navigate to="/"/>:<Login on={setU}/>}/>
  <Route path="/*" element={u?<Shell u={u} out={()=>{localStorage.clear();setU(null)}}/>:<Navigate to="/login"/>}/></Routes></BrowserRouter>}

function Login({on}){const[f,setF]=useState({username:'',password:''}),[e,setE]=useState(),[busy,setBusy]=useState(false);
 const go=async ev=>{ev.preventDefault();if(!f.username.trim()||!f.password)return setE('Enter your username and password');try{setBusy(true);const r=await api('/login',{method:'POST',body:f});localStorage.setItem('t',r.token);localStorage.setItem('u',JSON.stringify(r.user));on(r.user)}catch(x){setE(x.message);setBusy(false)}};
 return<div className="login"><form onSubmit={go} className="loginbox"><img src="/logo.jpeg" alt="Vilsun Automation India"/><h2>Sign in to Vilsun ERP</h2>
  <label>Username<input value={f.username} onChange={x=>setF({...f,username:x.target.value})} autoFocus/></label>
  <label>Password<input type="password" value={f.password} onChange={x=>setF({...f,password:x.target.value})}/></label><Err e={e}/>
  <button className="btn" disabled={busy}>{busy?'Signing in...':'Sign in'}</button>{busy&&<div className="login-wait"><span className="mini-spin"/> Verifying your account...</div>}<Link to="/enquiry" className="muted">Customer? Send an enquiry</Link></form></div>}

function Shell({u,out}){const[open,setOpen]=useState(false),[starting,setStarting]=useState(true),[search,setSearch]=useState(''),[searchOpen,setSearchOpen]=useState(false);const navigate=useNavigate();const searchItems=MENU.flatMap(([group,items])=>items.filter(item=>item[2].includes(u.role)).map(([path,label])=>({path,label,group:group||'Workspace'})));const filteredSearch=searchItems.filter(x=>(x.label+' '+x.group+' '+x.path).toLowerCase().includes(search.toLowerCase()));useEffect(()=>{const key=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSearchOpen(v=>!v)}if(e.key==='Escape'){setSearchOpen(false);setSearch('')}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[]);useEffect(()=>{const t=setTimeout(()=>setStarting(false),650);return()=>clearTimeout(t)},[]);const groups=MENU.map(([h,l])=>[h,l.filter(m=>m[2].includes(u.role))]).filter(g=>g[1].length);
 const[badge,setBadge]=useState({});useEffect(()=>{const f=()=>{if(!document.hidden)api('/badges').then(setBadge).catch(()=>{})};f();const t=setInterval(f,30000);addEventListener('vilsun:badges',f);return()=>{clearInterval(t);removeEventListener('vilsun:badges',f)}},[]);
 const count={'/chat':badge.chat,'/approvals':badge.approvals};
 return<><div className="shell"><aside className={'side no-print'+(open?' open':'')}><div className="brand"><img src="/logo.jpeg" alt=""/><div><b>VILSUN</b><small>ERP</small></div></div>
  <nav onClick={()=>setOpen(false)}>{groups.map(([h,l],i)=><div className="navgrp" key={i}>{h&&<h4>{h}</h4>}{l.map(([p,t])=><NavLink key={p} to={p}><span className="nav-icon" aria-hidden="true">{({'/dashboard':'▦','/chat':'◌','/approvals':'✓','/quotations':'▤','/invoices':'▧','/parties':'♧','/enquiries':'✉','/purchase':'▣','/receivable':'↗','/payable':'↙','/purchase-report':'▥','/gst':'₹','/attendance':'◷','/wages':'＄','/staff':'♙','/departments':'▦','/users':'♙','/activity':'◴'})[p]||'•'}</span><span className="nav-label">{t}</span>{count[p]>0&&<b className="badge">{count[p]}</b>}</NavLink>)}</div>)}</nav>
  <div className="me"><b>{u.name}</b><small>{ROLE[u.role]}</small><button onClick={out}>Log out</button></div></aside>
  <main><div className="topbar no-print"><button className="burger" onClick={()=>setOpen(!open)}>☰ Menu</button><button className="global-search-trigger" onClick={()=>{setSearchOpen(true);setSearch('')}} aria-label="Search navigation"><span>⌕</span><span>Search pages and modules</span><kbd>Ctrl K</kbd></button><Bell/></div>{searchOpen&&<div className="search-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setSearchOpen(false)}}><section className="search-dialog" role="dialog" aria-modal="true" aria-label="Search ERP navigation"><div className="search-input-wrap"><span>⌕</span><input autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search pages and modules..." onKeyDown={e=>{if(e.key==='Enter'&&filteredSearch[0]){navigate(filteredSearch[0].path);setSearchOpen(false);setSearch('')}}}/><kbd>ESC</kbd></div><div className="search-results">{filteredSearch.map(item=><button key={item.path} onClick={()=>{navigate(item.path);setSearchOpen(false);setSearch('')}}><span className="search-result-icon">↗</span><span><b>{item.label}</b><small>{item.group}</small></span><kbd>Open</kbd></button>)}{!filteredSearch.length&&<p>No matching pages found.</p>}</div><footer>Navigate quickly across the modules available to your role</footer></section></div>}
  <Routes><Route path="/" element={<Navigate to={home(u.role)}/>}/><Route path="/dashboard" element={<Dashboard/>}/>
   <Route path="/quotations" element={<DocList u={u} type="quotation"/>}/><Route path="/invoices" element={<DocList u={u} type="invoice"/>}/>
   <Route path="/new/:type" element={<DocForm/>}/><Route path="/doc/:id" element={<DocView u={u}/>}/>
   <Route path="/enquiries" element={<Enquiries/>}/><Route path="/parties" element={<Parties/>}/><Route path="/attendance" element={<Attendance/>}/><Route path="/details/:kind" element={<Details/>}/><Route path="/wages" element={<Wages u={u}/>}/>
   <Route path="/purchase" element={<Purchase u={u}/>}/><Route path="/purchase/new/:kind" element={<PurchaseForm/>}/><Route path="/purchase/:id" element={<PurchaseView u={u}/>}/><Route path="/purchase/:id/edit" element={<PurchaseForm/>}/><Route path="/approvals" element={<Approvals/>}/><Route path="/chat" element={<Chat u={u}/>}/><Route path="/gst" element={<GstReport/>}/><Route path="/staff" element={<Staff/>}/><Route path="/users" element={<Users/>}/><Route path="/receivable" element={<Receivable/>}/><Route path="/payable" element={<Payable/>}/><Route path="/purchase-report" element={<PurchaseReport/>}/><Route path="/departments" element={<Departments/>}/><Route path="/activity" element={<ActivityLog/>}/></Routes></main></div>{starting&&<BrandedLoader message="Preparing your Vilsun ERP workspace..."/>}</>}


const status=d=>d.paid>=d.total-.005?['Paid','good']:d.paid>0?['Part paid','warn']:['Unpaid','bad'];
function DocList({type,u}){const nav=useNavigate();const[l,go,e]=useLoad(()=>api('/documents?type='+type),[type]);const Q=type==='quotation',name=Q?'Quotations':'Invoices';
 const conv=async id=>{if(!await ask({title:'Create an invoice from this quotation?',text:'18% GST is added. You can delete the invoice later if needed.',ok:'Create invoice'}))return;const r=await api(`/documents/${id}/convert`,{method:'POST'});nav('/doc/'+r.id)};
 const del=async d=>{if(await ask({title:`Delete ${d.number} permanently?`,text:'This also removes its payments. The deletion is recorded in the activity log.',ok:'Delete',danger:true})){await api('/documents/'+d.id,{method:'DELETE'});go()}};
 return<><div className="ph"><h1>{name}</h1><Link className="btn" to={'/new/'+type}>New {Q?'quotation':'invoice'}</Link></div><Err e={e}/>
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

