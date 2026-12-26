'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Product } from './types';
import { applyAvailableStock, parseStockRows, stockBatches, STOCK_REFRESH_MS, type StockRow } from './availability';

type Snapshot = { key: string; rows: StockRow[] | null };
export function useAvailableProducts(initial: Product[]) {
  const key = [...new Set(initial.map(p=>p.id))].sort().join(',');
  const [snapshot,setSnapshot] = useState<Snapshot|null>(null);
  useEffect(()=>{
    if (!key) return;
    const ids=key.split(',');
    let disposed=false, busy=false;
    let controller:AbortController|null=null;
    async function refresh(){
      if(disposed||busy||document.visibilityState!=='visible')return;
      busy=true;controller=new AbortController();
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
      try {
        const batches=await Promise.all(stockBatches(ids).map(async productIds=>{
          const response=await fetch('/api/catalogue/availability',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({productIds}),cache:'no-store',signal});
          if(!response.ok)throw new Error('Availability unavailable');
          const data=await response.json();
          return parseStockRows(data.rows,productIds);
        }));
        if(!disposed)setSnapshot({key,rows:batches.flat()});
      }catch{if(!disposed)setSnapshot({key,rows:null});}
      finally{busy=false;}
    }
    const wake=()=>{void refresh();};
    const timer=window.setInterval(wake,STOCK_REFRESH_MS);
    window.addEventListener('focus',wake);window.addEventListener('online',wake);window.addEventListener('pageshow',wake);
    document.addEventListener('visibilitychange',wake);
    wake();
    return()=>{disposed=true;controller?.abort();window.clearInterval(timer);window.removeEventListener('focus',wake);window.removeEventListener('online',wake);window.removeEventListener('pageshow',wake);document.removeEventListener('visibilitychange',wake);};
  },[key]);
  const current=snapshot?.key===key?snapshot:null;
  const known=current?.rows!==null; // Initial values are reservation-aware server results.
  const products=useMemo(()=>current?.rows?applyAvailableStock(initial,current.rows):initial,[initial,current]);
  return {products,known};
}
