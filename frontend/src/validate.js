export const isPhone=v=>/^[6-9]\d{9}$/.test(v||'');
export const isEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v||'');
export const isGstin=v=>/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v||'');
export const digits=v=>String(v).replace(/\D/g,'').slice(0,10);
export const gstin=v=>String(v).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,15);
