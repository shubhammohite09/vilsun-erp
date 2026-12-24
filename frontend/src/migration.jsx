import{useMemo,useState}from'react';
import{api,today}from'./lib.js';
import{Card,Err}from'./ui.jsx';

const MODULES=[
 {id:'parties',label:'Customers & suppliers',fields:[['name','Party name',1],['type','Party type'],['contact','Contact person'],['phone','Mobile'],['email','Email'],['address','Address'],['gstin','GSTIN'],['credit_days','Credit days']]},
 {id:'staff',label:'Employees & workers',fields:[['name','Employee name',1],['emp_no','Employee number'],['phone','Mobile'],['type','Employee type'],['pay_type','Pay type'],['rate','Salary / wage rate',1],['position','Designation'],['department','Department'],['joining_date','Joining date'],['active','Active']]},
 {id:'quotations',label:'Quotations',fields:[['number','Quotation number',1],['doc_date','Quotation date',1],['due_date','Valid until'],['company','Customer / company',1],['party_name','Contact person'],['address','Address'],['phone','Mobile'],['email','Email'],['gstin','GSTIN'],['subject','Subject'],['items','Items (JSON)'],['item_name','Item description'],['qty','Quantity'],['uom','Unit'],['price','Rate'],['hsn','HSN'],['gst_rate','GST rate'],['discount_pct','Discount %'],['shipping','Shipping'],['intra','Intra-state'],['terms','Terms']]},
 {id:'invoices',label:'Invoices',fields:[['number','Invoice number',1],['doc_date','Invoice date',1],['due_date','Due date'],['company','Customer / company',1],['party_name','Contact person'],['address','Address'],['phone','Mobile'],['email','Email'],['gstin','GSTIN'],['subject','Subject'],['items','Items (JSON)'],['item_name','Item description'],['qty','Quantity'],['uom','Unit'],['price','Rate'],['hsn','HSN'],['gst_rate','GST rate'],['discount_pct','Discount %'],['shipping','Shipping'],['intra','Intra-state'],['terms','Terms']]},
 {id:'purchases',label:'Purchase bills',fields:[['supplier','Supplier name',1],['gstin','Supplier GSTIN'],['pan','PAN'],['phone','Mobile'],['email','Email'],['address','Address'],['bill_no','Supplier bill number',1],['bill_date','Bill date',1],['due_date','Due date'],['place_of_supply','Place of supply'],['items','Items (JSON)'],['item_name','Item description'],['category','Category'],['hsn','HSN'],['qty','Quantity'],['unit','Unit'],['rate','Rate'],['item_gst','Item GST %'],['note','Note']]}
];
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const ALIASES={
 name:['name','party','partyname','customer','customername','supplier','suppliername','vendor','vendorname','employee','employeename','worker','partyaccountname','ledgername'],
 type:['type','partytype','customertype','suppliertype','employeetype','stafftype'],
 contact:['contact','contactperson','person','contactname'],
 phone:['phone','mobile','mobileno','phonenumber','contactnumber','telephone'],
 email:['email','emailid','mail'],
 address:['address','billingaddress','supplieraddress','customeraddress'],
 gstin:['gstin','gstno','gstnumber','gstregistrationnumber','gstregistrationno'],
 credit_days:['creditdays','creditperiod','credit'],
 emp_no:['empno','employeeno','employeeid','staffid','workerid','code'],
 pay_type:['paytype','salarytype','wagefrequency','paymenttype'],
 rate:['rate','salary','wage','salaryrate','wagerate','unitprice'],
 position:['position','designation','jobtitle'],
 department:['department','dept'],
 joining_date:['joiningdate','dateofjoining','doj'],
 active:['active','isactive','status'],
 number:['number','invoiceno','invoicenumber','quotationno','quotationnumber','documentno','docno','voucherno','vouchernumber'],
 doc_date:['docdate','date','invoicedate','quotationdate','documentdate','voucherdate'],
 due_date:['duedate','validuntil','validupto','duedate'],
 company:['company','customer','customername','buyer','party','partyname','accountname','ledgername'],
 party_name:['contactperson','attention','contactname'],
 subject:['subject','title','descriptionofwork'],
 items:['items','itemdetails','lineitems','products','particularsjson'],
 item_name:['item','itemname','description','product','productname','particulars','stockitemname'],
 qty:['qty','quantity','nos','units'],
 uom:['uom','unit','unitofmeasure'],
 price:['price','rate','unitprice','sellingprice','basicrate'],
 hsn:['hsn','hsncode','hsnsac','sac'],
 gst_rate:['gstrate','gstpercent','taxrate','taxpercent'],
 discount_pct:['discount','discountpercent','discountpct'],
 shipping:['shipping','freight','transport','deliverycharges'],
 intra:['intra','intrastate','sameState'],
 supplier:['supplier','suppliername','vendor','vendorname','party','partyname','ledgername'],
 bill_no:['billno','billnumber','invoiceno','invoicenumber','supplierbillno','voucherno','documentno'],
 bill_date:['billdate','date','invoicedate','purchasedate','voucherdate'],
 place_of_supply:['placeofsupply','pos','state'],
 category:['category','itemcategory','materialtype'],
 unit:['unit','uom','unitofmeasure'],
 item_gst:['itemgst','gstrate','gstpercent','taxrate'],
 pan:['pan','panno','pannumber'],
 note:['note','remarks','narration']
};
function autoMap(headers,fields){const h=headers.map(x=>norm(x));const out={};for(const [key] of fields){const aliases=ALIASES[key]||[norm(key)];let i=h.findIndex(x=>aliases.includes(x));if(i<0)i=h.findIndex(x=>aliases.some(a=>a.length>3&&(x.includes(a)||a.includes(x))));if(i>=0)out[key]=String(headers[i])}return out}
function csvRows(text){const rows=[];let row=[],cell='',q=false;for(let i=0;i<text.length;i++){const c=text[i];if(q){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')q=false;else cell+=c}else if(c==='"')q=true;else if(c===','){row.push(cell);cell=''}else if(c==='\n'){row.push(cell.replace(/\r$/,''));if(row.some(x=>String(x).trim()))rows.push(row);row=[];cell=''}else cell+=c}if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}if(!rows.length)return[];const headers=rows.shift().map(x=>String(x).trim());return rows.filter(r=>r.some(x=>String(x).trim())).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])))}
async function readFile(file){const ext=file.name.split('.').pop().toLowerCase();if(ext==='json'){const j=JSON.parse(await file.text());if(Array.isArray(j))return{rows:j,module:null};for(const k of ['parties','staff','documents','purchases'])if(Array.isArray(j[k]))return{rows:j[k],module:k==='documents'?(j.type==='quotation'?'quotations':j.type==='invoice'?'invoices':j[k][0]?.type==='quotation'?'quotations':j[k][0]?.type==='invoice'?'invoices':null):k==='purchases'?'purchases':k};throw Error('JSON must contain a parties, staff, documents or purchases array.')}if(ext==='csv'||ext==='txt')return{rows:csvRows(await file.text()),module:null};if(ext==='xlsx'||ext==='xlsm'){const{default:ExcelJS}=await import('exceljs');const wb=new ExcelJS.Workbook();await wb.xlsx.load(await file.arrayBuffer());const ws=wb.worksheets[0];if(!ws)throw Error('The workbook has no worksheet.');const values=ws.getSheetValues().slice(1);if(!values.length)throw Error('The worksheet is empty.');const headers=(values.shift()||[]).slice(1).map((x,i)=>String(x??'').trim()||'Column '+(i+1));return{rows:values.filter(r=>r&&r.slice(1).some(x=>x!==null&&x!==undefined&&String(x).trim()!=='')).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r?.[i+1]??'']))),module:null}}throw Error('Use Excel (.xlsx), CSV or JSON. Export PDF documents to Excel/CSV first, or use the Purchase bill photo scanner for scanned bills.')}
function dateValue(v){if(v instanceof Date&&!isNaN(v))return v.toISOString().slice(0,10);if(typeof v==='number'&&v>20000&&v<80000){const d=new Date(Date.UTC(1899,11,30)+v*86400000);return d.toISOString().slice(0,10)}const s=String(v??'').trim();if(!s)return'';let m=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);if(m){let y=+m[3];if(y<100)y+=2000;return y+'-'+String(+m[2]).padStart(2,'0')+'-'+String(+m[1]).padStart(2,'0')}m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');return s}
function download(name,data){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)}
function toRecord(row,mapping,module){const r={};for(const [key,header]of Object.entries(mapping)){if(header&&row[header]!==undefined)r[key]=row[header]}for(const k of ['doc_date','due_date','bill_date','joining_date'])if(r[k])r[k]=dateValue(r[k]);if(typeof r.items==='string'&&r.items.trim()){try{r.items=JSON.parse(r.items)}catch{throw Error('Items column must contain valid JSON')}}if(!Array.isArray(r.items)){if(module==='quotations'||module==='invoices'){if(r.item_name)r.items=[{description:r.item_name,qty:r.qty||1,uom:r.uom||'NOS',price:r.price,hsn:r.hsn||'',gst:r.gst_rate||18}]}else if(module==='purchases'&&r.item_name)r.items=[{name:r.item_name,category:r.category||'Other',hsn:r.hsn||'',qty:r.qty,unit:r.unit||'NOS',rate:r.rate,gst:r.item_gst||0}]}return r}
function groupRows(entries,module){
 if(!['quotations','invoices','purchases'].includes(module))return entries.map((x,i)=>({record:x.record,error:x.error,sourceRows:[i+2]}));
 const doc=module!=='purchases',keyField=doc?'number':'bill_no',partyField=doc?'company':'supplier',groups=new Map();
 entries.forEach((entry,i)=>{
  const r={...entry.record};if(entry.error){groups.set('#error'+i,{record:r,error:entry.error,sourceRows:[i+2]});return}
  const key=String(r[keyField]||'').trim(),party=String(r[partyField]||'').trim(),id=key?(key.toLowerCase()+'|'+party.toLowerCase()):'#row'+i;
  let g=groups.get(id);if(!g){g={record:{...r,items:[]},error:'',sourceRows:[]};groups.set(id,g)}
  g.sourceRows.push(i+2);
  if(Array.isArray(r.items)&&r.items.length)g.record.items.push(...r.items);
  else if(r.item_name)g.record.items.push(doc?{description:r.item_name,qty:r.qty||1,uom:r.uom||'NOS',price:r.price,hsn:r.hsn||'',gst:r.gst_rate||18}:{name:r.item_name,category:r.category||'Other',hsn:r.hsn||'',qty:r.qty,unit:r.unit||'NOS',rate:r.rate,gst:r.item_gst||0});
  for(const [k,v]of Object.entries(r))if(!['items','item_name','qty','uom','unit','price','rate','hsn','gst_rate','item_gst','category'].includes(k)&&g.record[k]===undefined)g.record[k]=v;
 });
 return [...groups.values()].map(g=>{if(!g.record.items.length)delete g.record.items;return g});
}
function checkRow(r,module){const errs=[];const required=module==='parties'?['name']:module==='staff'?['name','rate']:module==='quotations'||module==='invoices'?['number','doc_date','company','items']:['supplier','bill_no','bill_date','items'];for(const k of required)if(r[k]===undefined||r[k]===null||String(r[k]).trim()===''||(k==='items'&&(!Array.isArray(r.items)||!r.items.length)))errs.push((MODULES.find(x=>x.id===module).fields.find(x=>x[0]===k)?.[1]||k)+' missing');for(const k of ['doc_date','bill_date','joining_date','due_date'])if(r[k]&&!/^\d{4}-\d{2}-\d{2}$/.test(String(r[k])))errs.push(k+' date invalid');return errs}
export function Migration(){const[module,setModule]=useState('parties'),[file,setFile]=useState(null),[rows,setRows]=useState([]),[headers,setHeaders]=useState([]),[mapping,setMapping]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null),[backup,setBackup]=useState(false);
 const config=MODULES.find(x=>x.id===module),mapped=useMemo(()=>rows.map((x)=>{try{return{record:toRecord(x,mapping,module),error:''}}catch(e){return{record:{},error:e.message}}}),[rows,mapping,module]),grouped=useMemo(()=>groupRows(mapped,module),[mapped,module]);
 const invalid=useMemo(()=>grouped.map((x,i)=>({row:x.sourceRows?.[0]||i+2,sourceRows:x.sourceRows,errors:x.error?[x.error]:checkRow(x.record,module)})).filter(x=>x.errors.length),[grouped,module]);
 const canImport=grouped.length>0&&grouped.length<=500&&!invalid.length&&backup&&!busy;
 const chooseFile=async f=>{if(!f)return;setError('');setResult(null);setBackup(false);setFile(f);try{const parsed=await readFile(f);if(!parsed.rows.length)throw Error('No data rows found in this file.');const h=Object.keys(parsed.rows[0]||{});if(!h.length)throw Error('The file has no column headings.');const next=parsed.module&&MODULES.some(x=>x.id===parsed.module)?parsed.module:module;setModule(next);setRows(parsed.rows);setHeaders(h);setMapping(autoMap(h,MODULES.find(x=>x.id===next).fields));}catch(e){setRows([]);setHeaders([]);setError(e.message)}};
 const setTarget=(k,v)=>setMapping(p=>({...p,[k]:v}));
 const downloadTemplate=()=>{const head=config.fields.map(x=>x[0]),line=head.map(x=>'\"'+x.replace(/\"/g,'\"\"')+'\"').join(',');const a=document.createElement('a'),u=URL.createObjectURL(new Blob(['\ufeff'+line+'\r\n'],{type:'text/csv;charset=utf-8'}));a.href=u;a.download='Vilsun_'+module+'_template.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1500)};
 const getBackup=async()=>{setBusy(true);setError('');try{const data=await api('/migration-backup?module='+module,{quiet:true});download('Vilsun_backup_'+module+'_'+today()+'.json',data);setBackup(true)}catch(e){setError('Backup could not be downloaded: '+e.message)}finally{setBusy(false)}};
 const runImport=async()=>{if(!canImport)return;setBusy(true);setError('');setResult(null);try{const data=grouped.map(x=>x.record);const r=await api('/migration-import',{method:'POST',quiet:true,body:{module,rows:data}});setResult(r);download('Vilsun_import_report_'+module+'_'+today()+'.json',{...r,file:file?.name,rows:rows.length,documentsOrGroups:grouped.length,completedAt:new Date().toISOString()})}catch(e){setError(e.message);download('Vilsun_import_error_'+module+'_'+today()+'.json',{ok:false,module,file:file?.name,sourceRows:rows.length,error:e.message,failedAt:new Date().toISOString(),note:'The import batch was rolled back; no rows were saved.'})}finally{setBusy(false)}};
 return <><div className="ph"><div><h1>Data migration centre</h1><p className="muted">Bring your existing business records into Vilsun ERP safely.</p></div></div>
 <Err e={error}/>
 <div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:12,marginBottom:14}}><Card><b>1. Choose data</b><p className="muted">Select a module and upload Excel, CSV or JSON.</p></Card><Card><b>2. Map & preview</b><p className="muted">Match your old column headings and fix missing fields.</p></Card><Card><b>3. Backup & import</b><p className="muted">Download a backup before the validated batch is saved.</p></Card></div>
 <Card t="Import source"><div className="fg"><label>Data type<select value={module} onChange={e=>{setModule(e.target.value);setBackup(false);setResult(null);if(rows.length)setMapping(autoMap(headers,MODULES.find(x=>x.id===e.target.value).fields))}}>{MODULES.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><div className="row" style={{alignItems:"end",flexWrap:"wrap"}}><label style={{flex:1}}>Upload file (.xlsx, .csv, .json)<input type="file" accept=".xlsx,.xlsm,.csv,.txt,.json,application/json,text/csv" onChange={e=>chooseFile(e.target.files?.[0])}/></label><button type="button" className="btn ghost" onClick={downloadTemplate}>Download CSV template</button></div></div>{file&&<p className="note">{file.name} · {rows.length} rows detected · {headers.length} columns</p>}<p className="muted">Tally: export ledgers or vouchers to Excel/CSV, then map the columns here. PDF and image invoices should be processed with the Purchase bill scanner and checked manually.</p></Card>
 {rows.length>0&&<><Card t="Map your columns"><p className="muted">Choose which source column supplies each Vilsun field. Required fields are marked *.</p><div className="grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:10}}>{config.fields.map(([key,label,req])=><label key={key}>{label}{req?' *':''}<select value={mapping[key]||''} onChange={e=>setTarget(key,e.target.value)}><option value="">— Not mapped —</option>{headers.map(h=><option key={h} value={h}>{h}</option>)}</select></label>)}</div></Card>
 <Card t="Preview & validation"><div className="row" style={{justifyContent:'space-between',flexWrap:'wrap'}}><span>{rows.length} source rows · {grouped.length} records after grouping · {invalid.length} records need attention</span><span className="muted">Showing first 8 records</span></div>{invalid.length>0&&<div className="note" style={{marginTop:10}}>Fix the required fields or column mapping before importing. {invalid.slice(0,8).map(x=>'Row '+x.row+': '+x.errors.join(', ')).join(' · ')}</div>}<div className="tw"><table><thead><tr><th>Source row</th><th>Primary record</th><th>Check</th></tr></thead><tbody>{grouped.slice(0,8).map((x,i)=><tr key={i}><td>{x.sourceRows?.length>1?x.sourceRows[0]+'–'+x.sourceRows[x.sourceRows.length-1]:x.sourceRows?.[0]||i+2}</td><td>{x.record.name||x.record.company||x.record.supplier||x.record.number||x.record.item_name||'—'}{x.record.items?.length>0&&<small> · {x.record.items.length} item(s)</small>}</td><td>{invalid.find(y=>y.row===(x.sourceRows?.[0]||i+2))?<span className="tag bad">{invalid.find(y=>y.row===(x.sourceRows?.[0]||i+2)).errors.join(', ')}</span>:<span className="tag good">Ready</span>}</td></tr>)}</tbody></table></div></Card>
 <Card t="Backup & import"><p>First download the current {config.label.toLowerCase()} records. This creates a separate JSON backup on your computer; it does not change ERP data.</p><div className="row" style={{flexWrap:'wrap'}}><button className="btn ghost" disabled={busy} onClick={getBackup}>{backup?'Backup downloaded ✓':'Download existing-data backup'}</button><button className="btn" disabled={!canImport} onClick={runImport}>{busy?'Processing…':'Import '+grouped.length+' records'}</button></div>{!backup&&<small>Import is enabled only after a backup is downloaded.</small>}{result&&<div className="note" style={{marginTop:12}}>{result.msg} Existing records were not overwritten. Imported purchase bills remain pending approval until verified.</div>}</Card></>}
 <Card t="Supported data & important limits"><ul><li>Customers and suppliers</li><li>Quotations and invoices (with item JSON or one item per row)</li><li>Purchase bills (imported as pending approval)</li><li>Employees and workers</li><li>Duplicate party names / GSTINs, employee IDs, document numbers and supplier bill numbers are rejected.</li><li>Payment history, attendance history, stock movements and opening balances are not imported in this first migration stage. Keep the original source files; these need a separate reconciliation step.</li></ul></Card></>
}
