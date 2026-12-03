import{COMPANY as C,inr,dmy,words}from'./lib.js';import{QBANK,SIGNATORY}from'./defaults.js';
const inr0=n=>Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2});
const terms=d=>(d.terms||'').split('\n').filter(Boolean).map(t=>t.replace(/^\d+\.\s*/,''));
const Totals=({d})=><div className="tbox">{[['Subtotal',d.subtotal],['Discount',d.discount],[`CGST ${d.gst_rate/2}%`,d.cgst],[`SGST ${d.gst_rate/2}%`,d.sgst],[`IGST ${+d.gst_rate}%`,d.igst],['Shipping/Other',d.shipping]].map(([k,v])=><div key={k}><b>{k}:</b><span>{inr(v)}</span></div>)}
 <div className="grand"><b>Grand Total:</b><span>{inr(d.total)}</span></div><small>[{d.intra?'CGST/SGST applied: intra-state supply':'IGST applied: inter-state supply'}]</small></div>;
const Head=()=><thead><tr><th>S.No</th><th>Description</th><th>HSN/SAC</th><th>Qty</th><th>Unit Price (₹)</th><th>Amount (₹)</th></tr></thead>;
const Row=({i,n})=><tr><td className="c">{n+1}</td>{i?<><td>{i.description}</td><td className="c">{i.hsn}</td><td className="c">{i.qty}{i.per&&' '+i.per}</td><td className="r">{inr(i.price)}</td><td className="r">{inr(i.qty*i.price)}</td></>:<><td/><td/><td/><td/><td/></>}</tr>;

export default function Doc({d}){return d.type==='quotation'?<Quote d={d}/>:<Invoice d={d}/>}

const QPage=({children})=><div className="sheet qs">
  <div className="qs-art"><img src="/lh-top.png" alt="" className="qs-topimg"/><div className="qs-top"><span>GSTIN: {C.gstin} &nbsp;&nbsp; IEC NO: {C.iec} &nbsp;&nbsp; mail id: {C.email} &nbsp;&nbsp; Website: <a href={'https://'+C.web}>{C.web}</a> &nbsp;&nbsp; call us at: {C.phone}</span></div><img src="/lh-brand.png" alt="Vilsun Automation India LLP" className="qs-brand"/></div>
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

function Invoice({d}){const m=d.meta||{},cs=m.consignee,showShip=cs&&cs.name&&!m.same&&cs.name!==(d.company||d.party_name),items=d.items||[],rows=[...items,...Array(Math.max(0,8-items.length)).fill(null)];
 return<div className="sheet inv"><div className="lh"><img src="/logo.jpeg" alt="Vilsun" className="logo"/>
   <div className="invhead"><div><b className="b1">VILSUN</b><b className="b2">AUTOMATION INDIA</b><small>Industrial Automation Solutions</small></div>
    <div className="meta"><h1>INVOICE</h1><p><b>Invoice No.:</b>{d.number}</p><p><b>Date:</b>{dmy(d.doc_date)}</p><p><b>Due Date:</b>{dmy(d.due_date)}</p><p><b>GST No.:</b>{C.gstin}</p></div></div></div>
  <div className="pad"><div className="parties">
   <div><h4>Bill To</h4><dl><dt>Customer Name:</dt><dd>{d.party_name}</dd><dt>Company:</dt><dd>{d.company}</dd><dt>Address:</dt><dd>{d.address}</dd><dt>Phone:</dt><dd>{d.phone}</dd><dt>Email:</dt><dd>{d.email}</dd><dt>GSTIN:</dt><dd>{d.gstin||'—'}</dd></dl></div>
   {showShip&&<div><h4>Ship To (Consignee)</h4><dl><dt>Name:</dt><dd>{cs.name}</dd><dt>Address:</dt><dd>{cs.address}</dd><dt>GSTIN:</dt><dd>{cs.gstin||'—'}</dd></dl></div>}
   <div><h4>From / Company Details</h4><dl><dt>Address:</dt><dd>{C.office}</dd><dt>Phone:</dt><dd>{C.phone}</dd><dt>Email:</dt><dd>{C.email}</dd><dt>Website:</dt><dd>{C.web}</dd><dt>GSTIN:</dt><dd>{C.gstin}</dd><dt>PAN:</dt><dd>{C.pan}</dd></dl></div></div>
   <div className="invd">{[['Mode/Terms of Payment',m.mode],['Reference No. & Date',m.refno],['E-Way Bill No.',m.eway],['Buyer’s Order No.',m.orderNo],['Order Date',dmy(m.orderDate)],['Dispatch Doc No.',m.dispDoc],['Delivery Note Date',dmy(m.delDate)],['Dispatched through',m.through],['Destination',m.dest]].map(([k,v])=><div key={k}><b>{k}</b><span>{v||'—'}</span></div>)}</div>
   <table className="items"><Head/><tbody>{rows.map((i,n)=><Row key={n} i={i} n={n}/>)}</tbody></table>
   <div className="totals"><p className="words"><b>Amount In Words:</b> Rupees {words(d.total)} Only</p><Totals d={d}/></div>
   {m.decl&&<p className="decl"><b>Declaration:</b> {m.decl}</p>}<div className="foot3"><div><h4>Bank Details</h4>{Object.entries(C.bank).map(([k,v])=><p key={k}><b>{k}:</b> {v}</p>)}</div>
    <div><h4>Terms &amp; Conditions</h4><ol>{terms(d).map((t,i)=><li key={i}>{t}</li>)}</ol></div>
    <div className="sign"><h4>Authorised Signatory</h4><div className="line"/><p><b>{SIGNATORY}</b></p><div className="stamp">Company Stamp</div></div></div></div>
  <div className="ifoot"><p className="thanks">Thank you for your business!</p><div><span>{C.web}</span><span>{C.phone}</span><span>{C.email}</span></div></div></div>}
