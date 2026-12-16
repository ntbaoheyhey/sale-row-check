import test from 'node:test'
import assert from 'node:assert/strict'
import '../docs/rows.js'
import '../docs/scenarios.js'
const {clean,prepare,compare,requests,id,fields}=SaleRows
const {trial}=SaleDemo
const sample=trial('first').input[0]

test('separate sales by the same buyer stay separate',()=>{
 const r=trial('first')
 assert.equal(r.ok,true);assert.equal(r.dest.length,4)
 assert.equal(r.dest[0].Email,r.dest[1].Email)
 assert.notEqual(r.dest[0][id],r.dest[1][id])
 assert.equal(r.dest[2].Currency,'JPY');assert.equal(r.dest[2]['Price minor'],2000)
 assert.equal(r.dest[3]['Price minor'],0)
})
test('an identical retry makes no writes',()=>{
 const r=trial('repeat')
 assert.equal(r.prepared.duplicates,1);assert.deepEqual(r.writes,[]);assert.equal(r.dest.length,4);assert(r.ok)
})
test('refund changes status only',()=>{
 const r=trial('refund')
 assert.equal(r.writes.length,1);assert.equal(r.writes[0].records.length,1)
 assert.deepEqual(r.writes[0].performUpsert.fieldsToMergeOn,[id])
 assert.deepEqual(r.planned.updates[0].changed,['Status'])
 assert.equal(r.dest[1].Status,'Refunded')
 assert.equal(r.dest.length,4);assert(r.ok)
})
test('a success response cannot hide an incorrect stored amount',()=>{
 const r=trial('fault')
 assert(!r.ok);assert.deepEqual(r.check.updates[0].changed,['Price minor'])
 assert.equal(r.check.updates[0].fields[id],'S-004')
 assert.equal(r.dest[3]['Price minor'],35)
})
test('test purchases stay out, corrupt inputs prevent sign-off',()=>{
 const r=trial('reject')
 assert(!r.ok);assert.equal(r.prepared.test,1);assert.equal(r.prepared.rejected.length,1)
 assert.equal(r.dest.length,4)
})
test('conflicting repeats quarantine both copies',()=>{
 const r=prepare([sample,{...sample,price:10}])
 assert.deepEqual(r.rows,[]);assert.equal(r.rejected.length,2)
})
test('two matching destination keys block writes',()=>{
 const [x,y]=trial('first').prepared.rows
 const diff=compare([x,y],[x,{...x}])
 assert.deepEqual(diff.blocked,[x[id]]);assert.throws(()=>requests(diff),/Duplicate/)
})
test('a missing row and a changed row can be repaired',()=>{
 const rows=trial('first').prepared.rows
 const diff=compare(rows,[{...rows[0],Email:'other@example.com'},...rows.slice(2)])
 assert.equal(diff.inserts[0][id],'S-002');assert.equal(diff.updates[0].fields[id],'S-001')
 assert.deepEqual(diff.updates[0].changed,['Email']);assert.equal(requests(diff)[0].records.length,2)
})
test('a 21-row delta produces 10 + 10 + 1',()=>{
 const rows=prepare(Array.from({length:21},(_,i)=>({...sample,id:'ID'+i}))).rows
 assert.deepEqual(requests(compare(rows,[])).map(x=>x.records.length),[10,10,1])
})
test('unmapped purchase data stays out of table writes',()=>{
 const x=clean({...sample,license_key:'unused',card:{},custom_fields:{},secret:'unused'})
 assert.deepEqual(Object.keys(x),[...fields])
 assert(!JSON.stringify(x).includes('unused'))
})
test('unknown contact flag is preserved, timestamps normalize to UTC',()=>{
 const x=clean({...sample,can_contact:undefined,created_at:'2026-12-11T02:30:00+07:00'})
 assert.equal(x['Contact flag'],'Unknown');assert.equal(x['Sold UTC'],'2026-12-10T19:30:00.000Z')
 assert.equal(clean({...sample,can_contact:'false'})['Contact flag'],'No')
})
test('invalid fields cannot silently become valid rows',()=>{
 for(const patch of [{created_at:'2026-02-30T00:00:00Z'},{price:null},{price:-1},{price:2.1},{id:''},{currency:'$'},{can_contact:'maybe'},{email:'blank'}]){
  assert.equal(prepare([{...sample,...patch}]).rejected.length,1)
 }
})

test('a late conflict also holds earlier identical retries in every order',()=>{
 const a=sample,b={...sample,price:sample.price+1}
 for (const rows of [[a,a,b],[a,b,a],[b,a,a]]){
  const r=prepare(rows)
  assert.deepEqual(r.held,[sample.id])
  assert.deepEqual(r.rows,[])
  assert.equal(r.duplicates,0)
  assert.deepEqual(r.rejected,[1,2,3].map(row=>({row,reason:'Conflict'})))
 }
})
test('a malformed sibling holds the entire ID but preserves an independent sale',()=>{
 const invalid={...sample,price:-1},other={...sample,id:'different'}
 for(const inputs of [[sample,other,invalid],[invalid,other,sample]]){
  const r=prepare(inputs)
  assert.deepEqual(r.rows,[clean(other)])
  assert.deepEqual(r.held,[sample.id])
  assert.deepEqual(r.rejected.map(x=>x.row),[1,3])
  assert.equal(r.rejected.find(x=>x.reason==='Invalid raw price').row,inputs.indexOf(invalid)+1)
 }
})
test('a synthetic test row sharing a real ID does not cause a conflict',()=>{
 const r=prepare([sample,{...sample,test:true,price:-1},sample])
 assert.deepEqual(r.held,[])
 assert.deepEqual(r.rows,[clean(sample)])
 assert.equal(r.duplicates,1)
 assert.equal(r.test,1)
})
test('conflicting prices prevent a separate missing sale from being written',()=>{
 const r=trial('conflict')
 assert(r.paused && !r.ok)
 assert.deepEqual(r.writes,[])
 assert.equal(r.dest.length,3)
 assert.deepEqual(r.check.inserts.map(x=>x[id]),['S-004'])
 assert.deepEqual(r.prepared.rejected.map(x=>x.row),[2,5,6])
 assert.equal(r.dest[1]['Price minor'],850)
})
test('a duplicate destination key and a missing ID can hide behind the right count',()=>{
 const r=trial('double')
 assert(r.paused && !r.ok)
 assert.deepEqual(r.writes,[])
 assert.equal(r.input.length,r.dest.length)
 assert.deepEqual(r.check.blocked,['S-002'])
 assert.deepEqual(r.check.inserts.map(x=>x[id]),['S-004'])
 assert.deepEqual(r.check.unchanged,['S-001','S-003'])
})
test('all eight stored fields participate in the conflict check',()=>{
 for(const patch of [{price:0},{product_id:'other'},{email:'other@example.com'},
  {currency:'EUR'},{can_contact:false},{refunded:true},{created_at:'2026-11-03T11:59:59Z'}]){
  const r=prepare([sample,sample,{...sample,...patch}])
  assert.deepEqual(r.held,[sample.id])
  assert.equal(r.rejected.length,3)
 }
 assert.equal(prepare([sample,{...sample,id:'x'}]).rows.length,2)
})
