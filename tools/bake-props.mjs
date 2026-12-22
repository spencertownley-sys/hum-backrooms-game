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
  egg:['cbd2a5dc',1.15,1900,MUSTARD], wishbone:['e2c90233',0.78,1700,WALNUT], mirror:['8c9c61d5',1.90,700,CREAM],
  // made for Level 0: these keep their own colours
  crt:['01a5bb7a',0.42,1700,null], partition:['d0c96133',1.35,500,null], filecab:['205cf3fd',1.32,1100,null],
  wallphone:['374dddb6',0.36,1900,null], vending:['cc3691d8',1.90,1500,null], breaker:['4123fe5d',0.95,2400,null],
  mug:['afa18404',0.10,500,null], fridge:['f81222e8',1.72,900,null], shoes:['18998473',0.13,1300,null],
  fuse:['d523f015',0.06,500,null], bottle:['5c444f7c',0.24,600,null], cell:['8f4a12c0',0.14,400,null],
  mop:['c60ee0cf',1.35,1900,null], mannequin:['ff2214af',1.28,3000,null],
  rack:['344d59a9',2.10,'shell',null,1024], counter:['a9664646',1.12,3600,null], door:['cb32d6b7',2.12,7600,null],
  mattress:['00ccde8e',0.34,7000,null], hand:['5d35e77a',0.20,7000,null,1024]
};
const [,,SRC,OUT]=process.argv;

// Pale, unsaturated pixels take the prop's colour, wood accents just darken, and everything gets blotchy wear.
async function age(buf,tint,TEX){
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

// Rasterises triangles into a w x h grid. P gives [x,y,depth] in pixels for a vertex; put(pixel,barycentrics,triangle) is called for the front-most one.
function raster(idx,P,w,h,put){
  const z=new Float32Array(w*h).fill(-1e9);
  for(let t=0;t<idx.length;t+=3){
    const a=P(idx[t]),b=P(idx[t+1]),c=P(idx[t+2]), ar=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]); if(!ar) continue;
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
      const X=x+0.5,Y=y+0.5, u=((b[0]-X)*(c[1]-Y)-(b[1]-Y)*(c[0]-X))/ar, v=((c[0]-X)*(a[1]-Y)-(c[1]-Y)*(a[0]-X))/ar, q=1-u-v;
      if(u<-1e-4||v<-1e-4||q<-1e-4) continue;
      const d=u*a[2]+v*b[2]+q*c[2], k=y*w+x; if(d>z[k]){ z[k]=d; put(k,[u,v,q],t); }
    }
  }
}
// Fills every untouched pixel with its nearest painted one, so shrinking the texture cannot pull background into the seams.
function spread(px,on,w,h){
  let q=[]; for(let i=0;i<w*h;i++) if(on[i]) q.push(i);
  while(q.length){ const n=[]; for(const i of q){ const x=i%w; for(const j of [x?i-1:-1,x<w-1?i+1:-1,i-w,i+w]) if(j>=0&&j<w*h&&!on[j]){ on[j]=1; px[j*3]=px[i*3]; px[j*3+1]=px[i*3+1]; px[j*3+2]=px[i*3+2]; n.push(j); } } q=n; }
}
const rgb=async b=>{ const r=await sharp(b).removeAlpha().raw().toBuffer({resolveWithObject:true}); return {px:r.data,w:r.info.width,h:r.info.height}; };
const png=(px,w,h)=>sharp(px,{raw:{width:w,height:h,channels:3}}).png().toBuffer();
async function padAtlas(prim,buf){
  const {px,w,h}=await rgb(buf), uv=prim.getAttribute('TEXCOORD_0').getArray(), on=new Uint8Array(w*h);
  raster(prim.getIndices().getArray(),i=>[uv[i*2]*w,uv[i*2+1]*h,0],w,h,k=>{on[k]=1;}); spread(px,on,w,h); return png(px,w,h);
}
// A boxy prop used dozens of times: photograph the full model from the front and side and wrap that round a box whose front is set back a little.
async function shell(d,prim,buf){
  const {px,w,h}=await rgb(buf), uv=prim.getAttribute('TEXCOORD_0').getArray(), pA=prim.getAttribute('POSITION'), p=pA.getArray(), idx=prim.getIndices().getArray();
  const mn=pA.getMin([]), mx=pA.getMax([]), A=1024, out=Buffer.alloc(A*A*3), on=new Uint8Array(A*A);
  const view=(ox,vw,ax,dir,dep)=>raster(idx,i=>[ox+(dir>0?p[i*3+ax]-mn[ax]:mx[ax]-p[i*3+ax])/(mx[ax]-mn[ax])*vw,(mx[1]-p[i*3+1])/(mx[1]-mn[1])*A,p[i*3+dep]],A,A,(k,b,t)=>{
    if(k%A<ox||k%A>=ox+vw) return; let U=0,V=0; for(let j=0;j<3;j++){ U+=b[j]*uv[idx[t+j]*2]; V+=b[j]*uv[idx[t+j]*2+1]; }
    const s=(Math.min(h-1,Math.max(0,Math.floor(V*h)))*w+Math.min(w-1,Math.max(0,Math.floor(U*w))))*3; on[k]=1; out[k*3]=px[s]; out[k*3+1]=px[s+1]; out[k*3+2]=px[s+2]; });
  const F=440, G=A-F; view(0,F,0,1,2); view(F,G,2,-1,0); spread(out,on,A,A);
  const [x0,y0,z0]=mn,[x1,y1,z1]=mx, W=x1-x0, Hh=y1-y0, fx=x0+W*0.09, gx=x1-W*0.09, fy=y0+Hh*0.05, gy=y1-Hh*0.035, r=z1-(z1-z0)*0.07, P=[],N=[],T=[],I=[];
  const fu=x=>(x-x0)/W*F/A, su=z=>(F+(z1-z)/(z1-z0)*G)/A, tv=y=>(y1-y)/Hh;
  const quad=(c,n,uvf)=>{ const o=P.length/3; c.forEach(q=>{P.push(...q);N.push(...n);T.push(...uvf(q));}); I.push(o,o+1,o+2,o,o+2,o+3); };
  const front=q=>[fu(q[0]),tv(q[1])], side=q=>[su(q[2]),tv(q[1])], plain=q=>[su(q[2]),tv(y0+Hh*0.5)];
  const fr=(a,b,c,e,z)=>quad([[a,c,z],[b,c,z],[b,e,z],[a,e,z]],[0,0,1],front);
  fr(x0,fx,y0,y1,z1); fr(gx,x1,y0,y1,z1); fr(fx,gx,y0,fy,z1); fr(fx,gx,gy,y1,z1); fr(fx,gx,fy,gy,r);
  quad([[fx,fy,z1],[fx,fy,r],[fx,gy,r],[fx,gy,z1]],[1,0,0],front); quad([[gx,fy,r],[gx,fy,z1],[gx,gy,z1],[gx,gy,r]],[-1,0,0],front);
  quad([[fx,fy,z1],[gx,fy,z1],[gx,fy,r],[fx,fy,r]],[0,1,0],front); quad([[fx,gy,r],[gx,gy,r],[gx,gy,z1],[fx,gy,z1]],[0,-1,0],front);
  quad([[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],[1,0,0],side); quad([[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]],[-1,0,0],side);
  quad([[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[0,0,-1],q=>[su(z0+(q[0]-x0)/W*(z1-z0)),tv(q[1])]); quad([[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]],[0,1,0],plain);
  const B=d.getRoot().listBuffers()[0], mk=(t,a)=>d.createAccessor().setType(t).setArray(a).setBuffer(B);
  prim.setAttribute('POSITION',mk('VEC3',new Float32Array(P))).setAttribute('NORMAL',mk('VEC3',new Float32Array(N))).setAttribute('TEXCOORD_0',mk('VEC2',new Float32Array(T))).setIndices(mk('SCALAR',new Uint16Array(I)));
  return png(out,A,A);
}

await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS), raw=fs.readdirSync(SRC);
let total=0;
for(const [name,[id,height,tris,tint,tex=512]] of Object.entries(PROPS)){
  const f=raw.find(x=>x.includes('_'+id)||x.startsWith(id)); if(!f) throw new Error('missing raw model '+name+' '+id);
  const d=await io.read(path.join(SRC,f)), root=d.getRoot();
  const prims=()=>root.listMeshes().flatMap(m=>m.listPrimitives());
  const count=()=>prims().reduce((a,p)=>a+p.getIndices().getCount()/3,0);
  root.listNodes().filter(n=>n.getMesh()).forEach(n=>clearNodeTransform(n));
  if(prims().length!==1) throw new Error(name+': expected one primitive');
  await d.transform(weld());
  const before=count();
  for(const m of root.listMaterials()) if(!m.getBaseColorTexture()){ // Rodin files: colours sit in the emissive slot, on an atlas with a dark background
    const t=m.getEmissiveTexture(); m.setBaseColorTexture(t).setBaseColorFactor([1,1,1,1]).setEmissiveFactor([0,0,0]);
    t.setImage(await (tris==='shell'?shell:(d,...a)=>padAtlas(...a))(d,prims()[0],t.getImage())).setMimeType('image/png');
  }
  if(tris!=='shell') for(const error of [0.01,0.03,0.08]) if(count()>tris*1.1) await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:tris/count(),error}));
  const pos=prims()[0].getAttribute('POSITION'), a=pos.getArray(), mn=pos.getMin([]), mx=pos.getMax([]), k=height/(mx[1]-mn[1]);
  for(let i=0;i<a.length;i+=3){ a[i]=(a[i]-(mn[0]+mx[0])/2)*k; a[i+1]=(a[i+1]-mn[1])*k; a[i+2]=(a[i+2]-(mn[2]+mx[2])/2)*k; }
  pos.setArray(a);
  if(!prims()[0].getAttribute('NORMAL')) await addNormals(d,prims()[0]);
  for(const m of root.listMaterials()){
    m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicFactor(0).setRoughnessFactor(0.85);
    const t=m.getBaseColorTexture(); t.setImage(await age(t.getImage(),tint,tex)).setMimeType('image/jpeg');
  }
  await d.transform(dedup(),prune(),quantize({quantizePosition:14,quantizeNormal:8,quantizeTexcoord:12}));
  const o=path.join(OUT,name+'.glb'); await io.write(o,d);
  const kb=fs.statSync(o).size/1024; total+=kb;
  console.log(name.padEnd(11),before,'->',count(),Math.round(kb)+' KB',[(mx[0]-mn[0])*k,height,(mx[2]-mn[2])*k].map(v=>v.toFixed(2)).join(' x '));
}
console.log('total',Math.round(total),'KB');
