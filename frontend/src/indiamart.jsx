import{useEffect,useState}from'react';
import{api,dmy}from'./lib.js';
import{Card,Err}from'./ui.jsx';

export function IndiaMart(){
 const[status,setStatus]=useState(null),[leads,setLeads]=useState([]),[filter,setFilter]=useState('all'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[editing,setEditing]=useState(null);
 const load=async()=>{setError('');try{const[s,l]=await Promise.all([api('/indiamart-status'),api('/indiamart-leads'+(filter==='all'?'':'?status='+filter))]);setStatus(s);setLeads(l||[])}catch(e){setError(e.message)}};
 useEffect(()=>{load()},[filter]);
 useEffect(()=>{const p=new URLSearchParams(location.search);if(p.get('connected')==='1')setNotice('Gmail connected successfully. You can now sync IndiaMART enquiries.');if(p.get('connected')==='0')setError(p.get('error')||'Google authorization failed.')},[]);
 const connect=async()=>{setBusy(true);setError('');try{const r=await api('/indiamart-connect',{method:'POST'});location.href=r.url}catch(e){setError(e.message);setBusy(false)}};
 const sync=async()=>{setBusy(true);setError('');setNotice('');try{const r=await api('/indiamart-sync',{method:'POST'});setNotice(r.msg);await load()}catch(e){setError(e.message)}finally{setBusy(false)}};
 const save=async()=>{if(!editing)return;setBusy(true);try{await api('/indiamart-lead-update?id='+editing.id,{method:'PUT',body:editing});setEditing(null);await load()}catch(e){setError(e.message)}finally{setBusy(false)}};
 return <><div className="ph"><div><h1>IndiaMART Leads</h1><p className="muted">Import buyer enquiries from your connected Gmail inbox and manage follow-ups.</p></div><div className="row"><button className="btn ghost" disabled={busy} onClick={load}>Refresh</button><button className="btn" disabled={busy||!status?.connected} onClick={sync}>{busy?'Working…':'Sync Gmail leads'}</button></div></div>
  <Err e={error}/>{notice&&<p className="tag good">{notice}</p>}
  <Card t="Gmail connection" right={<span className={'tag '+(status?.connected?'good':'warn')}>{status?.connected?'Connected':'Not connected'}</span>}>
   {status?.connected?<div className="im-connect"><div><b>{status.email}</b><p className="muted tiny">Gmail read-only access · refresh token encrypted in the ERP database</p></div><button className="btn ghost" disabled={busy} onClick={connect}>Reconnect Gmail</button></div>
   :<><p className="muted">Connect the IndiaMART enquiry mailbox. The integration only reads emails; it cannot send, delete, or modify messages.</p>{status?.configured?<button className="btn" disabled={busy} onClick={connect}>Connect Gmail account</button>:<><p className="err">Google OAuth setup is required before connecting.</p><p className="muted tiny">Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI and INDIAMART_TOKEN_ENCRYPTION_KEY in the Vercel environment settings. Never paste secrets into chat.</p></>}</>}
  </Card>
  <div className="im-stats"><Card><small className="muted">Imported leads</small><h2>{leads.length}</h2></Card><Card><small className="muted">New leads</small><h2>{leads.filter(x=>x.status==='new').length}</h2></Card><Card><small className="muted">Follow-up pending</small><h2>{leads.filter(x=>x.follow_up_date&&x.follow_up_date<=new Date().toISOString().slice(0,10)&&!['converted','closed'].includes(x.status)).length}</h2></Card></div>
  <Card t="Buyer enquiries" right={<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>{['new','contacted','quoted','converted','closed'].map(x=><option key={x} value={x}>{x[0].toUpperCase()+x.slice(1)}</option>)}</select>}>
   <div className="tw"><table><thead><tr><th>Date</th><th>Buyer / Company</th><th>Product & Qty</th><th>Contact</th><th>Location</th><th>Status</th><th/></tr></thead><tbody>
   {leads.map(x=><tr key={x.id}><td>{dmy(x.enquiry_date)}</td><td><b>{x.buyer_name||'—'}</b><div className="muted tiny">{x.company||''}</div></td><td>{x.product||x.subject||'—'}<div className="muted tiny">{x.quantity||''}</div></td><td>{x.phone||'—'}<div className="muted tiny">{x.email||''}</div></td><td>{x.location||'—'}</td><td><span className={'tag '+(x.status==='converted'?'good':x.status==='closed'?'bad':'warn')}>{x.status}</span></td><td><button className="ab edit" onClick={()=>setEditing({...x})}>Edit</button></td></tr>)}
   {!leads.length&&<tr><td colSpan="7" className="muted">No leads yet. Connect Gmail and sync to import IndiaMART enquiries.</td></tr>}
   </tbody></table></div>
  </Card>
  {editing&&<div className="im-modal"><div className="im-modal-card"><div className="ph"><h2>Update lead</h2><button className="x" onClick={()=>setEditing(null)}>×</button></div><p><b>{editing.buyer_name||'Buyer'}</b> · {editing.product||editing.subject}</p><div className="fg"><label>Status<select value={editing.status} onChange={e=>setEditing({...editing,status:e.target.value})}>{['new','contacted','quoted','converted','closed'].map(x=><option key={x}>{x}</option>)}</select></label><label>Follow-up date<input type="date" value={editing.follow_up_date?String(editing.follow_up_date).slice(0,10):''} onChange={e=>setEditing({...editing,follow_up_date:e.target.value||null})}/></label><label className="full">Notes<textarea rows="4" value={editing.notes||''} onChange={e=>setEditing({...editing,notes:e.target.value})}/></label></div><div className="row"><button className="btn ghost" onClick={()=>setEditing(null)}>Cancel</button><button className="btn" disabled={busy} onClick={save}>Save changes</button></div></div></div>}
 </>;
}
