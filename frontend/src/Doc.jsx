import{COMPANY as C,dmy,amountWords}from'./lib.js';import{QBANK,SIGNATORY}from'./defaults.js';
const inr0=n=>Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2});
export default function Doc({d}){return d.type==='quotation'?<Quote d={d}/>:<Invoice d={d}/>}

const QPage=({children})=><div className="sheet qs">
  <div className="qs-art"><img src="/lh-top.png" alt="" className="qs-topimg"/><div className="qs-top"><p className="l1">GSTIN: {C.gstin} &nbsp;&nbsp; IEC NO: {C.iec} ,</p><p className="l2">mail id : {C.email} &nbsp;&nbsp; Website: <a href={'https://'+C.web}>{C.web}</a> &nbsp;&nbsp; call us at: {C.phone}</p></div><img src="/lh-brand.png" alt="Vilsun Automation India LLP" className="qs-brand"/></div>
  <div className="qs-gold"/><div className="qs-body">{children}</div>
  <footer className="qs-foot"><span className="qs-pin"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" fill="#d71920"/></svg></span>
   <div className="qs-addr"><p><b>Office:</b> {C.office}</p><p><b>Factory:</b> {C.factory}</p></div><img src="/lh-foot.png" alt="" className="qs-footimg"/></footer></div>;

/* Quotation – same pages as the Datson PDF: cover letter, technical specification, bill of quantities, bank details, terms */
function Quote({d}){const items=d.items||[],m=d.meta||{},rup=n=>inr0(n)+'/-';let k=0;
 return<>
  <QPage><div className="qs-letter"><div className="qs-rt"><p>Date: {dmy(d.doc_date)}</p><p>REF.NO: {d.number}</p></div>
   <p>To: {d.company||d.party_name}<br/>Subject: {d.subject}</p><p style={{marginTop:'8mm'}}>Dear Sir,</p><p>{m.intro}</p><p>{m.body}</p><p style={{marginTop:'14mm'}}>{m.close}</p><p>Regards,</p><p><b>{C.name}</b></p></div></QPage>
  <QPage><div className="qs-h">TECHNICAL SPECIFICATION:</div><table className="spec"><tbody>{(m.spec||[]).map((r,i)=><tr key={i}><td>{r[0]}</td><td>{r[1]}</td></tr>)}</tbody></table>
   <div className="qs-h plain" style={{marginTop:'10mm'}}>MECHANICAL:</div><table className="mech"><tbody>{(m.mech||[]).map((r,i)=><tr key={i}><td>{r[0]}</td><td>{r[1]}</td></tr>)}</tbody></table></QPage>
  <QPage><div className="qs-h red">BILL OF QUANTITES:</div><table className="boq"><thead><tr><th style={{width:'11mm'}}>SR NO</th><th>DESCRIPTION</th><th style={{width:'15mm'}}>QTY</th><th style={{width:'17mm'}}>UOM</th><th style={{width:'24mm'}}>RATE</th><th style={{width:'30mm'}}>AMOUNT</th></tr></thead>
   <tbody>{items.map((i,n)=><tr key={n}><td>{n+1})</td><td>{i.description}</td><td className="n">{i.qty}</td><td>{i.uom}</td><td className="n">{rup(i.price)}</td><td className="n g">{rup(i.qty*i.price)}</td></tr>)}
   <tr className="tot"><td/><td/><td/><td/><td className="n">TOTAL</td><td className="n">{rup(d.subtotal)}</td></tr></tbody></table><div className="gstnote">{m.gstnote}</div></QPage>
  <QPage><div className="qs-h">BANK DETAILS:</div><table className="bank"><tbody>{QBANK.map(([a,b])=><tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table></QPage>
  <QPage><div className="qs-h">TERMS AND CONDITION:</div><div className="qs-terms">{(d.terms||'').split('\n').filter(Boolean).map((t,i)=>{if(/^[a-c]\)/i.test(t))return<p key={i} className="sub">{t}</p>;k++;const x=t.match(/^([^=]{1,40}?)\s*=\s*(.*)$/);return<p key={i}><b>{k})</b> {x?<><b>{x[1]}</b> {x[2]&&'= '+x[2]}</>:t}</p>})}<p style={{marginTop:'8mm'}}><b>GSTIN: {C.gstin}</b></p></div></QPage></>}

const money=n=>Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const nice=d=>{if(!d)return'';const[y,m,day]=String(d).slice(0,10).split('-');return`${day}-${['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][m-1]}-${y.slice(2)}`};
const Cell=({k,v})=><div><b>{k}</b><span>{v}</span></div>;
const Party=({h,p})=><><b>{h}</b><b>{p.name}</b><b className="pre">{p.address}</b>{p.gstin&&<b>GSTIN:{p.gstin}</b>}{p.gstin?.startsWith('27')&&<b>State Name : MAHARASHTRA, Code : 27</b>}</>;
/* Tax invoice – same boxed layout as Vilsun's printed invoice */
function Invoice({d}){const m=d.meta||{},items=d.items||[],buyer={name:d.company||d.party_name,address:d.address,gstin:d.gstin},ship=m.consignee?.name&&!m.same?m.consignee:buyer;
 const sums=[['Taxable',d.subtotal-d.discount+ +d.shipping],...(d.intra?[['SGST',d.sgst],['CGST',d.cgst]]:[['IGST',d.igst]]),['TOTAL',d.total]];
 return<div className="sheet ti"><div className="ti-box">
  <div className="ti-title">Tax Invoice</div>
  <div className="ti-row top"><div className="ti-co"><img src="/logo.jpeg" alt="Vilsun Automation India"/><div><h2>{C.name}</h2>{C.invoiceAddress.map(x=><p key={x}>{x}</p>)}<p>GSTIN : {C.gstin}</p></div></div>
   <div className="ti-grid"><Cell k="Invoice No." v={d.number}/><Cell k="Dated" v={nice(d.doc_date)}/><Cell v=""/><Cell k="Mode/Terms of Payment" v={m.mode}/><Cell k="Reference No. & Date." v={m.refno}/><Cell k="E-Way Bill No" v={m.eway}/></div></div>
  <div className="ti-row"><div className="ti-party"><Party h="Consignee (Ship to)" p={ship}/></div>
   <div className="ti-grid"><Cell k="Buyer's Order No." v={m.orderNo}/><Cell k="DATE." v={nice(m.orderDate)}/><Cell k="Dispatch Doc No." v={m.dispDoc}/><Cell k="Delivery Note Date" v={nice(m.delDate)}/><Cell k="Dispatched through" v={m.through}/><Cell k="Destination" v={m.dest}/></div></div>
  <div className="ti-row"><div className="ti-party buyer"><Party h="Buyer (Bill to )" p={buyer}/></div><div className="ti-terms"><span>Mode/Terms of Payment</span><p>{(d.terms||'').split('\n').filter(Boolean).map((t,i)=><span key={i}>{t}<br/></span>)}</p></div></div>
  <table className="ti-items"><thead><tr><th>Description of Goods</th><th style={{width:'21mm'}}>HSN/SAC</th><th style={{width:'17mm'}}>Quantity</th><th style={{width:'22mm'}}>Rate</th><th style={{width:'13mm'}}>per</th><th style={{width:'30mm'}}>Amount</th></tr></thead>
   <tbody>{items.map((i,n)=>{const q=i.qty!==null&&i.qty!==undefined&&i.qty!=='';return<tr key={n}><td>{n+1}.{i.description}</td><td>{i.hsn}</td><td>{q?money(i.qty):''}</td><td>{q?money(i.price):''}</td><td>{q?i.per||i.uom||'NOS':''}</td><td>{money((q?i.qty:1)*i.price)}</td></tr>})}
    {+d.discount>0&&<tr><td>Less: Discount{m.discount_pct?` (${+m.discount_pct}%)`:''}</td><td/><td/><td/><td/><td>-{money(d.discount)}</td></tr>}{+d.shipping>0&&<tr><td>Shipping / other charges</td><td/><td/><td/><td/><td>{money(d.shipping)}</td></tr>}
    <tr className="fill"><td/><td/><td/><td/><td/><td/></tr></tbody></table>
  <div className="ti-row"><div className="ti-bank"><b>Company's Bank Details</b>{C.bank.map(([k,v])=><b key={k}>{k}: {v}</b>)}</div>
   <table className="ti-sum"><tbody>{sums.map(([k,v])=><tr key={k}><td>{k}</td><td>{money(v)}</td></tr>)}</tbody></table></div>
  <div className="ti-row"><div className="ti-words"><span>Amount Chargeable (in words)</span><b>{amountWords(d.total)}</b></div><div className="ti-eoe">E. &amp; O.E</div></div>
  <div className="ti-row last"><div className="ti-decl"><u>Declaration</u><p>{m.decl}</p></div><div className="ti-sign"><b>for {C.name}</b><b>{SIGNATORY}</b><b>Authorised Signatory</b></div></div>
 </div></div>}
