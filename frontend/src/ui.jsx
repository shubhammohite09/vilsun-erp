import{useState,useEffect,useCallback}from'react';
export const ROLE={admin:'Main admin',accounts:'Accounts',hr:'HR',supervisor:'Supervisor',production:'Production head'};
export const Card=({t,right,children})=><section className="card">{(t||right)&&<div className="ch"><h3>{t}</h3>{right}</div>}{children}</section>;
export const Err=({e})=>e?<p className="err">{e}</p>:null;
export const Field=({l,err,children})=><label className={err?'bad':''}>{l}{children}{err&&<small className="ferr">{err}</small>}</label>;
export function useLoad(fn,deps){const[d,setD]=useState(),[e,setE]=useState();const go=useCallback(()=>{fn().then(x=>{setD(x);setE()}).catch(x=>setE(x.message))},deps);useEffect(go,[go]);return[d,go,e]}
export const short=n=>{n=+n||0;const a=Math.abs(n),f=(v,t)=>'₹'+(+v.toFixed(2))+t;return a>=1e7?f(n/1e7,'Cr'):a>=1e5?f(n/1e5,'L'):a>=1e3?f(n/1e3,'K'):'₹'+Math.round(n)};
export const KG=n=>Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:3})+' kg';
const P={lock:'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',trash:'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',ban:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5.6 5.6l12.8 12.8',ok:'M5 12l5 5L20 7',edit:'M4 20h4L19 9l-4-4L4 16v4Z'};
export const AB=({k,i,children,...p})=><button className={'ab '+k} {...p}><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={P[i]}/></svg>{children}</button>;


export function BrandedLoader({message='Loading your Vilsun ERP data...'}) {
 return <div className="vilsun-loader" role="status" aria-live="polite">
  <div className="loader-panel"><img src="/logo.jpeg" alt="Vilsun Automation India"/>
   <div className="loader-ring"></div><b>{message}</b><small>Please wait while everything is prepared</small>
  </div>
 </div>;
}
