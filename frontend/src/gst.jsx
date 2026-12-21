import{useState,useRef,useEffect}from'react';
import{api}from'./lib.js';import{gstin,isGstin}from'./validate.js';

const WAIT=650; // ms after the last key before the lookup starts
const MSG={
 NOT_FOUND:'This GSTIN was not found on IRIS. Check the number, or type the details yourself.',
 AUTH_FAILED:'IRIS sign-in failed. Ask your administrator to check the IRIS settings.',
 UNAVAILABLE:'IRIS is not available right now. Try again in a moment, or type the details yourself.',
 BAD_REPLY:'IRIS sent a reply that could not be read. Try again in a moment.',
 CONFIG_MISSING:'GST auto-fetch is not set up yet. Ask your administrator to add the IRIS settings.'};
const LABEL=[['legal_name','Legal name'],['trade_name','Trade name'],['status','Registration status'],['taxpayer_type','Taxpayer type'],['constitution','Constitution'],['registration_date','Registered on'],['cancellation_date','Cancelled on'],['principal_place','Principal place of business'],['state','State'],['nature_of_business','Nature of business']];

/* Type or paste a GSTIN. When all 15 characters are valid, the server asks IRIS and the details fill by themselves.
   Everything stays editable. The lookup runs only after the user types, never when a saved record is opened. */
export function GstinInput({value,onChange,onFill,...p}){
 const[st,setSt]=useState({k:'idle'}),timer=useRef(),last=useRef(''),seq=useRef(0),typed=useRef(false),fill=useRef(onFill);fill.current=onFill;
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const run=async g=>{if(last.current===g)return;last.current=g;const n=++seq.current;setSt({k:'busy'});
  try{const r=await api('/gst/'+g);if(n!==seq.current)return;fill.current(r);
   const d=r.details,l=r.lookup||{};
   if(l.ok&&d){setSt({k:'ok',r,msg:`Details fetched from IRIS: ${d.name}${d.status?' ('+d.status+')':''}`});return}
   last.current=''; // allow another try on blur
   if(d)setSt({k:'warn',r,msg:`Filled from your saved parties. ${MSG[l.code]&&l.code!=='NOT_FOUND'?MSG[l.code]:l.message||''}`});
   else setSt({k:'warn',msg:MSG[l.code]||l.message||'No details found.',r})}
  catch(e){if(n!==seq.current)return;last.current='';setSt({k:'err',msg:e.message})}};
 const change=raw=>{const g=gstin(raw);onChange(g);typed.current=true;clearTimeout(timer.current);seq.current++;last.current=g.length===15?last.current:'';
  if(g.length<15)return setSt({k:'idle'});
  if(!isGstin(g))return setSt({k:'err',msg:'This is not a valid GSTIN. Check all 15 characters.'});
  setSt({k:'busy'});timer.current=setTimeout(()=>run(g),WAIT)};
 const blur=()=>{if(typed.current&&isGstin(value||'')){clearTimeout(timer.current);run(value)}};
 const r=st.r,d=r?.details,rows=d?LABEL.map(([k,l])=>[l,k==='state'?r.state:d[k]]).filter(x=>x[1]):[];
 return<><input {...p} value={value} placeholder="15-character GSTIN" maxLength={15} autoComplete="off" onChange={e=>change(e.target.value)} onBlur={blur}/>
  {st.k==='busy'&&<small className="hint gst-load" role="status"><i className="gst-spin"/>Fetching GST details…</small>}
  {st.k==='ok'&&<small className="hint gst-ok" role="status">✓ {st.msg}</small>}
  {st.k==='warn'&&<small className="hint gst-warn" role="status">{st.msg}</small>}
  {st.k==='err'&&<small className="hint gst-err" role="alert">{st.msg}</small>}
  {(st.k==='ok'||st.k==='warn')&&rows.length>0&&<details className="gstmore"><summary>View all GST details</summary><dl className="gstinfo">{rows.map(([l,v])=><div key={l}><dt>{l}</dt><dd>{v}</dd></div>)}</dl></details>}</>}
