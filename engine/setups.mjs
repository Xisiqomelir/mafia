import {readFileSync,readdirSync} from 'node:fs';
import {randomInt} from 'node:crypto';
export function loadSetups(registry,dir=new URL('./registry/setups/',import.meta.url)){
 const pools=new Map(),ids=new Set();
 for(const file of readdirSync(dir).sort()){
  if(!/^\d{2}\.json$/.test(file))continue;
  const data=JSON.parse(readFileSync(new URL(file,dir),'utf8'));
  const n=data.playerCount;
  if(!Number.isInteger(n)||n<5||n>50||Number(file.slice(0,2))!==n||pools.has(n)||!Array.isArray(data.variants)||!data.variants.length)throw Error(`Invalid setup pool ${file}`);
  let sum=0;
  for(const v of data.variants){
   if(typeof v.id!=='string'||ids.has(v.id)||!Number.isSafeInteger(v.weight)||v.weight<1||!v.roles||typeof v.roles!=='object'||Array.isArray(v.roles))throw Error(`Invalid variant ${file}`);
   ids.add(v.id);sum+=v.weight;let total=0,t=0,m=0,k=0;
   for(const [id,count] of Object.entries(v.roles)){
    if(!Object.hasOwn(registry,id)||registry[id].participation!=='active'||!Number.isInteger(count)||count<1)throw Error(`Invalid role/count in ${v.id}`);
    total+=count; const a=registry[id].alignment;if(a==='town')t+=count;else if(a==='mafia')m+=count;else if(a==='independent')k+=count;else throw Error('Unknown alignment');
   }
   if(total!==n||!t||!m||k>1||m>=t+k||sum>2**32)throw Error(`Invalid composition ${v.id}`);
  }
  pools.set(n,data.variants);
 }
 if(!pools.size)throw Error('No setups');
 return pools;
}
export function chooseSetup(pools,n,rng=randomInt){const vs=pools.get(n);if(!vs)throw Error('Unsupported active count');let r=rng(vs.reduce((a,v)=>a+v.weight,0));for(const v of vs){if(r<v.weight)return {id:v.id,roles:Object.entries(v.roles).flatMap(([id,count])=>Array(count).fill(id))};r-=v.weight;}throw Error('Invalid RNG');}
