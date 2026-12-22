// Turns the raw Higgsfield GLBs into small, aged game props in assets/props/.
// One-off tool, not part of running the game. Needs, in any folder on NODE_PATH's reach:
//   npm i @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp
// Usage: node bake-props.mjs <folder of raw .glb files> <output folder>
// Raw files are matched by the first 8 characters of their Higgsfield generation id.
// Output: base at y=0, centred on x/z, front facing +z, metres, one JPEG texture, no metal/normal maps.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {weld,simplify,dedup,prune,quantize,unweld,clearNodeTransform} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const OLIVE=[0.46,0.44,0.28], BROWN=[0.42,0.29,0.18], MUSTARD=[0.62,0.47,0.2], RUST=[0.5,0.25,0.15], TEAL=[0.27,0.38,0.35],
      GREY=[0.45,0.44,0.4], CREAM=[0.78,0.73,0.58], WALNUT=[0.33,0.21,0.12], LINEN=[0.74,0.7,0.6], BLACK=[0.16,0.15,0.13];
// name: [id, height in metres, triangles, colour for the pale parts, texture size]
const PROPS={
  sofa:['ca61db96',0.80,2400,OLIVE], sofa2:['0ed036a8',0.82,4000,MUSTARD], chester:['64e1f109',0.78,2600,BROWN],
  windsor:['9c9fbbd1',0.92,1700,WALNUT], armchair:['edfe9011',0.85,3000,RUST], coffee:['8b1f62c3',0.36,2600,WALNUT],
  arclamp:['624d8c2f',1.80,2000,BLACK], lamp:['19b0b890',0.60,1400,CREAM], fig:['ac48a530',1.50,2400,null],
  ladder:['128af07d',2.00,1000,WALNUT], nightstand:['c3a6e147',0.60,2600,BROWN], table:['5534fa91',0.74,1100,WALNUT],
  desk:['70edf902',0.76,1100,BROWN], stool:['7e928701',0.75,1000,GREY], wingback:['30abaf2a',1.10,2400,TEAL],
  rocker:['71974fa3',1.08,2200,WALNUT], swivel:['32fc1ca5',0.95,1900,GREY], farmtable:['d857ea38',0.76,1700,WALNUT],
  dining:['4dd334d3',0.86,1600,OLIVE], bed:['3b6058c6',1.20,2200,LINEN], bedside:['6d951e9d',0.55,1000,BROWN],
  drawers:['285a32c7',1.20,1300,OLIVE], bookcase:['eeb399bd',1.90,1300,WALNUT], cabinet:['e12ae0e0',1.80,1300,GREY],
  tvbench:['c4d9a125',0.55,1200,BROWN], screen:['be382a2e',1.70,2000,WALNUT], face:['35619e02',0.80,900,null],
  plant:['5fed9cdd',1.30,2200,null], clock:['393f935a',2.10,2400,WALNUT], record:['0330aed6',0.95,2200,BROWN],
  egg:['cbd2a5dc',1.15,1900,MUSTARD], wishbone:['e2c90233',0.78,1700,WALNUT], mirror:['8c9c61d5',1.90,700,CREAM]
};
const TEX=512, [,,SRC,OUT]=process.argv;

// Pale, unsaturated pixels take the prop's colour, wood accents just darken, and everything gets blotchy wear.
async function age(buf,tint){
  const {data,info}=await sharp(buf).resize(TEX,TEX).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const n=16, noise=Buffer.alloc(n*n); let s=7; for(let i=0;i<n*n;i++){ s=(s*1103515245+12345)&0x7fffffff; noise[i]=(s>>16)&255; }
  const blot=await sharp(noise,{raw:{width:n,height:n,channels:1}}).resize(TEX,TEX,{kernel:'cubic'}).extractChannel(0).raw().toBuffer();
  for(let p=0,k=0;p<data.length;p+=info.channels,k++){
    const r=data[p]/255,g=data[p+1]/255,b=data[p+2]/255, mx=Math.max(r,g,b), sat=mx?(mx-Math.min(r,g,b))/mx:0;
    const w=tint?Math.max(0,Math.min(1,(0.28-sat)/0.14)):0;
    s=(s*1103515245+12345)&0x7fffffff;
    const wear=0.72+0.33*blot[k]/255+(((s>>16)&255)/255-0.5)*0.06, wood=[0.62,0.52,0.42], keep=tint?wood:[0.8,0.78,0.66];
    [r,g,b].forEach((v,c)=>{ data[p+c]=Math.max(0,Math.min(255,255*v*wear*(w*(tint?tint[c]:1)+(1-w)*keep[c]))); });
  }
  return sharp(data,{raw:info}).jpeg({quality:82}).toBuffer();
}

// Some raw models have no normals. Smooth across faces that meet at under 45 degrees, keep harder edges crisp.
async function addNormals(d,prim){
  await d.transform(unweld());
  const p=prim.getAttribute('POSITION').getArray(), n=p.length/9, face=[], at=new Map(), out=new Float32Array(p.length);
  const key=i=>[0,1,2].map(c=>Math.round(p[i*3+c]*1e4)).join();
  for(let f=0;f<n;f++){
    const o=f*9, u=[0,1,2].map(c=>p[o+3+c]-p[o+c]), v=[0,1,2].map(c=>p[o+6+c]-p[o+c]);
    const c=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]], l=Math.hypot(...c)||1e-12; face.push({c,u:c.map(x=>x/l)});
    for(let i=0;i<3;i++){ const k=key(f*3+i); at.has(k)?at.get(k).push(f):at.set(k,[f]); }
  }
  for(let i=0;i<n*3;i++){
    const me=face[Math.floor(i/3)].u, s=[0,0,0];
    for(const f of at.get(key(i))) if(face[f].u[0]*me[0]+face[f].u[1]*me[1]+face[f].u[2]*me[2]>0.7) for(let c=0;c<3;c++) s[c]+=face[f].c[c];
    const l=Math.hypot(...s); for(let c=0;c<3;c++) out[i*3+c]=l>1e-12?s[c]/l:(c===1?1:0);
  }
  prim.setAttribute('NORMAL',d.createAccessor().setType('VEC3').setArray(out).setBuffer(d.getRoot().listBuffers()[0]));
  await d.transform(weld());
}

await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS), raw=fs.readdirSync(SRC);
let total=0;
for(const [name,[id,height,tris,tint]] of Object.entries(PROPS)){
  const f=raw.find(x=>x.includes('_'+id)||x.startsWith(id)); if(!f) throw new Error('missing raw model '+name+' '+id);
  const d=await io.read(path.join(SRC,f)), root=d.getRoot();
  const prims=()=>root.listMeshes().flatMap(m=>m.listPrimitives());
  const count=()=>prims().reduce((a,p)=>a+p.getIndices().getCount()/3,0);
  root.listNodes().filter(n=>n.getMesh()).forEach(n=>clearNodeTransform(n));
  if(prims().length!==1) throw new Error(name+': expected one primitive');
  await d.transform(weld());
  const before=count();
  for(const error of [0.01,0.03,0.08]) if(count()>tris*1.1) await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:tris/count(),error}));
  const pos=prims()[0].getAttribute('POSITION'), a=pos.getArray(), mn=pos.getMin([]), mx=pos.getMax([]), k=height/(mx[1]-mn[1]);
  for(let i=0;i<a.length;i+=3){ a[i]=(a[i]-(mn[0]+mx[0])/2)*k; a[i+1]=(a[i+1]-mn[1])*k; a[i+2]=(a[i+2]-(mn[2]+mx[2])/2)*k; }
  pos.setArray(a);
  if(!prims()[0].getAttribute('NORMAL')) await addNormals(d,prims()[0]);
  for(const m of root.listMaterials()){
    m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicFactor(0).setRoughnessFactor(0.85);
    const t=m.getBaseColorTexture(); t.setImage(await age(t.getImage(),tint)).setMimeType('image/jpeg');
  }
  await d.transform(dedup(),prune(),quantize({quantizePosition:14,quantizeNormal:8,quantizeTexcoord:12}));
  const o=path.join(OUT,name+'.glb'); await io.write(o,d);
  const kb=fs.statSync(o).size/1024; total+=kb;
  console.log(name.padEnd(11),before,'->',count(),Math.round(kb)+' KB',[(mx[0]-mn[0])*k,height,(mx[2]-mn[2])*k].map(v=>v.toFixed(2)).join(' x '));
}
console.log('total',Math.round(total),'KB');
