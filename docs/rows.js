// Pure transformation for the simulator and the locally tested adapter.
// No network calls, storage, customer files or credentials.
globalThis.SaleRows = (() => {
  'use strict'
  const id = 'Sale ID'
  const fields = [id, 'Email', 'Sold UTC', 'Product ID', 'Price minor', 'Currency', 'Status', 'Contact flag']
  function flag(v, name) {
    if (v === undefined || v === null) return undefined
    if ([false, 'false', 0, '0'].includes(v)) return false
    if ([true, 'true', 1, '1'].includes(v)) return true
    throw Error('Unrecognized ' + name + ' flag')
  }
  function key(value, kind) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_+=-]{1,150}$/.test(value)) throw Error('Invalid ' + kind + ' ID')
    return value
  }
  function clean(s) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw Error('Invalid sale')
    if (flag(s.test, 'test')) return null
    const sale = key(s.id,'sale')
    const product = key(s.product_id,'product')
    const email = s.email
    if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Invalid email')
    if (typeof s.created_at !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s.created_at)
        || !Number.isFinite(Date.parse(s.created_at))) throw Error('Invalid sale time')
    const calendar = s.created_at.slice(0,10)
    if (new Date(calendar + 'T00:00:00Z').toISOString().slice(0,10) !== calendar) throw Error('Invalid calendar date')
    if (!Number.isSafeInteger(s.price) || s.price < 0) throw Error('Invalid raw price')
    if (typeof s.currency !== 'string' || !/^[a-zA-Z]{3}$/.test(s.currency)) throw Error('Invalid currency')
    const contact = flag(s.can_contact,'contact')
    const reversed = flag(s.chargedback,'chargeback')
    const refund = flag(s.refunded,'refund')
    const partial = flag(s.partially_refunded,'partial refund')
    const dispute = flag(s.disputed,'dispute')
    const won = flag(s.dispute_won,'dispute outcome')
    const status = reversed ? 'Chargeback' : refund ? 'Refunded' : partial ? 'Partial refund'
      : dispute && !won ? 'Disputed' : won ? 'Dispute won' : 'Sale'
    return {[id]:sale, Email:email, 'Sold UTC':new Date(s.created_at).toISOString(),
      'Product ID':product, 'Price minor':s.price, Currency:s.currency.toUpperCase(),
      Status:status, 'Contact flag': contact === false ? 'No' : contact === true ? 'Yes' : 'Unknown'}
  }
  const same = (a,b) => fields.every(k => a[k] === b[k])
  function prepare(sales) {
    // Classify an entire ID before counting retries. A conflicting last row
    // must also quarantine exact repeats that arrived on earlier pages.
    const groups = new Map(), rejected = [], rows = [], held = []
    let test = 0, duplicates = 0
    for (const [i,sale] of sales.entries()) {
      let row, reason
      try {
        row = clean(sale)
        if (row === null) { test++; continue }
      } catch (error) {
        reason = error.message
      }
      let k
      try { k = key(sale?.id, 'sale') }
      catch { rejected.push({row:i+1, reason}); continue }
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push({data:row, position:i+1, reason})
    }
    for (const [k, group] of groups) {
      const first = group[0].data
      if (group.some(entry => !entry.data || !same(entry.data, first))) {
        held.push(k)
        for (const item of group) {
          rejected.push({row:item.position, reason:item.reason || 'Conflict'})
        }
        continue
      }
      rows.push(first)
      duplicates += group.length - 1
    }
    rejected.sort((a,b) => a.row-b.row)
    return {rows,rejected,duplicates,test,held}
  }
  function compare(rows, target) {
    const index=new Map(),dup=new Set(), inserts=[], updates=[], unchanged=[], blocked=[]
    for(const dst of target) {
      if(!dst || typeof dst[id] !== 'string') continue
      const k=dst[id]
      if(index.has(k))dup.add(k)
      index.set(k,dst)
    }
    for (const r of rows) {
      const k=r[id], old=index.get(k)
      if(dup.has(k)){blocked.push(k);continue}
      if(!old){inserts.push(r);continue}
      if(same(r,old)){unchanged.push(k);continue}
      updates.push({fields:r,changed:fields.filter(field=>r[field]!==old[field])})
    }
    return {inserts,updates,blocked,unchanged,ok:!inserts.length&&!updates.length&&!blocked.length}
  }
  function requests(diff) {
    if(diff.blocked.length) throw Error('Duplicate destination keys')
    const rows=[...diff.inserts,...diff.updates.map(change=>change.fields)]
    const calls=[]
    for(let i=0;i<rows.length;i+=10) {
      calls.push({performUpsert:{fieldsToMergeOn:[id]},records:rows.slice(i,i+10).map(fields=>({fields}))})
    }
    return calls
  }
  return Object.freeze({fields:Object.freeze(fields),id,clean,prepare,compare,requests})
})()
