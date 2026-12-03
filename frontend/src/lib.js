const B=import.meta.env.VITE_API||'/api';
export const api=async(p,o={})=>{const t=localStorage.getItem('t');
 const r=await fetch(B+p,{...o,headers:{'Content-Type':'application/json',...(t&&{Authorization:'Bearer '+t})},body:o.body&&JSON.stringify(o.body)});
 const d=await r.json().catch(()=>({}));if(!r.ok){if(r.status===401&&t){localStorage.clear();location.href='/login'}throw new Error(d.error||'Something went wrong')}return d};
export const inr=n=>'₹'+Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
export const today=()=>new Date().toISOString().slice(0,10);
export const addDays=(d,n)=>new Date(new Date(d).getTime()+n*864e5).toISOString().slice(0,10);
export const dmy=d=>d?String(d).slice(0,10).split('-').reverse().join('-'):'';
const O=['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'],T=['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
export function words(n){n=Math.round(n);if(!n)return'Zero';if(n<20)return O[n];if(n<100)return T[n/10|0]+(n%10?' '+O[n%10]:'');
 for(const[v,l]of[[1e7,'Crore'],[1e5,'Lakh'],[1e3,'Thousand'],[100,'Hundred']])if(n>=v)return words(Math.floor(n/v))+' '+l+(n%v?' '+words(n%v):'')}
export const calc=(items,discount,shipping,rate,intra)=>{const sub=items.reduce((a,i)=>a+(+i.qty||0)*(+i.price||0),0),tax=sub-(+discount||0)+(+shipping||0),g=tax*rate/100,r=x=>Math.round(x*100)/100;
 return{subtotal:r(sub),cgst:intra?r(g/2):0,sgst:intra?r(g/2):0,igst:intra?0:r(g),total:r(tax+g)}};
export const COMPANY={name:'VILSUN AUTOMATION INDIA LLP',gstin:'27ABBFV0316Q1ZW',iec:'ABBFV0316Q',pan:'ABBFV0316Q',email:'info@vilsunautomationindia.com',web:'www.vilsunautomation.com',phone:'9049815837',
 office:'Office No. 404, Gera’s Imperium Gateway, B-531, Nashik-Pune Highway, Kasarwadi, Pimpri-Chinchwad, Pune, Maharashtra-411039',
 factory:'Dattaguru Industries, Jadhavwadi, Chikhali Road, Chikhali, Pune, Maharashtra, 411062.',
 bank:{'Account Name':'—','Bank':'—','A/C No.':'—','IFSC':'—','Branch':'—','UPI ID':'—'}}; // fill bank details here
export const TERMS={quotation:'Prices valid for 30 days.\nDelivery as per mutually agreed schedule.\nGST extra as shown above.',invoice:'Payment due as per invoice terms.\nGoods/services supplied as agreed.\nLate payment terms or additional notes.'};
