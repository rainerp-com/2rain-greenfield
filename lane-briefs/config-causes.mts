const R=process.cwd()+'/';
const { REAL_DESIGNS, realDesign, shippedDesigns } = await import(R+'test/helpers/config-designs.ts');
const { checkConfig } = await import(R+'packages/canonical-model/src/config-check.ts');
const seen=new Map<string,any>();
const take=(n:string,d:any)=>{const k=JSON.stringify(d); if(!seen.has(k)) seen.set(k,[n,d]);};
for(const [n,d] of shippedDesigns()) take(n,d);
for(const n of REAL_DESIGNS) take(n, await realDesign(n));
console.log('designs',seen.size);
const norm=(s:string)=>s.replace(/“[^”]*”/gu,'“…”').replace(/\d+/g,'#').slice(0,130);
for (const own of [true,false]) {
 const sets:Set<string>[]=[]; const ex=new Map<string,string>(); const count=new Map<string,number>(); let total=0, known=0, wrong=0, none=0;
 for(const [n,d] of seen.values()){
  let r; try{r=checkConfig(d)}catch(e){console.log('threw',n);continue}
  const eng=new Map((d.operations??[]).map((o:any)=>[o.operationId,o]));
  for(const [t,v] of r.types){
   if(t.includes('custom_')!==own) continue; total++;
   if(v==='holds'){known++;continue} if(v==='doesNotHold'){wrong++;continue}
   const fs=r.findings.filter((f:any)=>f.answer==='notKnown'&&(f.entityId===t||f.entityIds?.includes(t)));
   const s=new Set<string>();
   for(const f of fs){ const o:any=eng.get(f.subject); const kind=o?.capability?.kind??o?.execution?.kind??o?.kind??''; const k=`${f.block} | ${kind} | ${f.block==='engine act'?'':norm(f.story)}`; s.add(k); if(!ex.has(k)) ex.set(k,`${n}: ${f.subject}: ${f.story}`.slice(0,260)); }
   if(!s.size){none++; s.add('NO FINDING OF ITS OWN');}
   for(const k of s) count.set(k,(count.get(k)??0)+1); sets.push(s);
  }}
 console.log(`\n==== ${own?'built by a company':'our own'}: ${total} types, nothing found ${known}, wrong ${wrong}, not known ${sets.length} (no finding ${none})`);
 console.log('median causes per type', sets.map(s=>s.size).sort((a,b)=>a-b)[sets.length>>1]);
 for(const [k,c] of [...count].sort((a,b)=>b[1]-a[1]).slice(0,60)) console.log(c,k,'\n      ',ex.get(k));
 // greedy
 const done=new Set<string>(); let left=sets.map(s=>new Set(s)); console.log('-- cheapest way to more answers');
 for(let i=0;i<40&&left.length;i++){ const bySet=new Map<string,number>(); for(const s of left){const k=[...s].sort().join(' && '); bySet.set(k,(bySet.get(k)??0)+1);} 
  let best='',score=0; for(const [k] of bySet){const need=k.split(' && '); const gain=left.filter(s=>[...s].every(x=>need.includes(x))).length/need.length; if(gain>score){score=gain;best=k}}
  const need=best.split(' && '); need.forEach(x=>done.add(x)); const before=left.length; left=left.map(s=>new Set([...s].filter(x=>!done.has(x)))).filter(s=>s.size); console.log(`+${before-left.length} types with ${need.length} cause(s): ${need.map(x=>x.slice(0,110)).join('  &&  ')}`);
 }
}
