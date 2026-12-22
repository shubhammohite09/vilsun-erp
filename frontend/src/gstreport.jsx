import{useState}from'react';import{Link}from'react-router-dom';
import{api,inr,today,dmy}from'./lib.js';import{Card,Err,useLoad}from'./ui.jsx';import{saveBlob}from'./ui_extra.jsx';
const sum=(l,k)=>l.reduce((a,r)=>a+(+r[k]||0),0);
export function GstReport(){const[m,setM]=useState(today().slice(0,7)),[d,,e]=useLoad(()=>api('/gst-report?month='+m),[m]);
 const tax=l=>sum(l,'cgst')+sum(l,'sgst')+sum(l,'igst'),out=d?tax(d.sales):0,inn=d?tax(d.purchases):0;
 const csv=()=>{const q=v=>`"${String(v??'').replace(/"/g,'""').replace(/^([=+\-@])/,"'$1")}"`,line=(t,r)=>[t,r.number,dmy(r.date),r.party,r.gstin,r.taxable,r.cgst,r.sgst,r.igst,r.total].map(q).join(',');
  saveBlob(new Blob(['\ufeffType,Bill no,Date,Party,GSTIN,Taxable,CGST,SGST,IGST,Total\r\n'+[...d.sales.map(r=>line('Sale',r)),...d.purchases.map(r=>line('Purchase',r))].join('\r\n')],{type:'text/csv'}),`GST_${m}.csv`)};
 const table=(t,list,to)=><Card t={t}><div className="tw"><table><thead><tr><th>Number</th><th>Date</th><th>Party</th><th>GSTIN</th><th className="r">Taxable</th><th className="r">CGST</th><th className="r">SGST</th><th className="r">IGST</th><th className="r">Total</th></tr></thead><tbody>
  {list.map(r=><tr key={r.id}><td><Link to={to+r.id}>{r.number}</Link></td><td>{dmy(r.date)}</td><td>{r.party}</td><td>{r.gstin}</td>{['taxable','cgst','sgst','igst','total'].map(k=><td className="r" key={k}>{inr(r[k])}</td>)}</tr>)}{!list.length&&<tr><td colSpan="9" className="muted">Nothing in this month.</td></tr>}</tbody></table></div></Card>;
 return<><div className="ph"><h1>GST report</h1><div className="row"><input type="month" value={m} onChange={x=>x.target.value&&setM(x.target.value)}/><button className="btn ghost" disabled={!d} onClick={csv}>Download CSV</button></div></div><Err e={e}/>
  {d&&<><div className="kpis three"><div className="kpi"><span>GST on sales (output)</span><b>{inr(out)}</b></div><div className="kpi good"><span>GST on approved purchases (input)</span><b>{inr(inn)}</b></div><div className={'kpi '+(out>inn?'bad':'good')}><span>{out>=inn?'Net GST payable':'Input credit left over'}</span><b>{inr(Math.abs(out-inn))}</b></div></div>
   {table('Sales invoices',d.sales,'/doc/')}{table('Purchase bills',d.purchases,'/purchase/')}<p className="muted tiny">A working summary for your accountant. It is not a filed GST return.</p></>}</>}
