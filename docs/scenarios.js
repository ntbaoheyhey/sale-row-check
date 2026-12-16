globalThis.SaleDemo = (() => {
  'use strict'
  const {prepare,compare,requests,id}=globalThis.SaleRows
  const row=(i,person,product,price,currency,extra={})=>({
    id:'S-00'+i,email:person+'@example.com',product_id:product,price,currency,
    created_at:'2026-11-0'+i+'T13:45:00Z',can_contact:true,refunded:false,...extra
  })
  const a=row(1,'sam','guide',1900,'usd')
  const b=row(2,'sam','audio',850,'usd')
  const c=row(3,'min','bundle',2000,'jpy',{can_contact:false})
  const d=row(4,'noa','sheet',0,'eur')
  function trial(mode='first') {
    const input=[a,b,c,d]
    const initial=prepare(input).rows
    let dest=mode==='first'?[]:initial.map(r=>({...r}))
    let readbackFault=false
    if (mode==='repeat') input.push({...b})
    if (mode==='refund') input[1]={...b,refunded:true}
    if (mode==='fault'){dest=dest.slice(0,3); readbackFault=true}
    if (mode==='reject') input.push({...a,id:''},{...c,test:true})
    if (mode==='conflict') {
      input.push({...b}, {...b, price:885})
      dest.pop()
    }
    if (mode==='double') dest[3]={...dest[1]}
    if(!['first','repeat','refund','fault','reject','conflict','double'].includes(mode))throw Error('Unknown example')
    const prepared=prepare(input), planned=compare(prepared.rows,dest)
    const paused=prepared.rejected.length>0 || planned.blocked.length>0
    const writes=paused?[]:requests(planned)
    // Simulated PATCH + separate read of the resulting table, all in memory.
    for (const call of writes) for(const item of call.records){
      const i=dest.findIndex(x=>x[id]===item.fields[id])
      if (i===-1)dest.push({...item.fields})
      else Object.assign(dest[i],item.fields)
    }
    if(readbackFault)dest.find(r=>r[id]==='S-004')['Price minor']=35
    const check=compare(prepared.rows,dest)
    return {input,prepared,planned,dest,writes,check,paused,ok:check.ok && !paused}
  }
  return Object.freeze({trial})
})()
