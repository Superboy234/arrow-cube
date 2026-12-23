import { generate } from '../src/core/gen.ts';
import { journeyRef, specFor, freeRef, KINDS } from '../src/core/levels.ts';
import { MASKS } from '../src/core/masks.ts';
const row=(n:string,s:any)=>{const t=performance.now();const l=generate(s);const sh:any=l.spec.shape;console.log(n.padEnd(16),(sh.kind=='flat'?`${sh.w}x${sh.h} ${sh.mask??''}`:`${sh.a}x${sh.b}x${sh.c}`).padEnd(16),'arrows',String(l.arrows.length).padStart(3),'fill',l.stats.fill.toFixed(2),'open',l.stats.open,'avg',l.stats.avgOpen.toFixed(2),'rounds',l.stats.rounds,(performance.now()-t|0)+'ms')};
for(const n of [1,2,3,4,5,6,7,8,9,10,11,12,15,20,25,30,34,40,45,60,70,100,109]) row('J'+n+' '+journeyRef(n).kind,specFor(journeyRef(n)));
for(const k of KINDS)for(let d=0;d<4;d++)row(k+d,specFor(freeRef(k,d,15,777)));
for(const [k,f] of Object.entries(MASKS)){console.log(k);for(let y=0;y<13;y++){let s='';for(let x=0;x<12;x++)s+=f((x+.5)/12*2-1,1-(y+.5)/13*2)?'##':' .';console.log(s)}}
