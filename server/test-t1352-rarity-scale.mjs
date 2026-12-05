// t1352u: CPU-only. Rarity size bands: uniform hull scale by HULL_DIAG; no rarity inversions in diagonal or cbrt(box volume);
// server hunt-hull-boxes.json equals client hullBox() traversal (visible meshes, no fxOnly/sprites) to 1e-6.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.document ??= { createElement: () => { const ctx = new Proxy({}, { get: (t,k)=> k==='createRadialGradient'||k==='createLinearGradient'||k==='createPattern' ? ()=>({addColorStop(){}}) : k==='getImageData'? ()=>({data:new Uint8ClampedArray(4)}) : k==='measureText'?()=>({width:1}) : (typeof k==='string'? (t[k]??(()=>{})) : undefined), set:(t,k,v)=>{t[k]=v;return true;} }); return { width:0, height:0, getContext: () => ctx, style:{} }; } };
const src=readFileSync(new URL('./3d/nft-ships.js',import.meta.url),'utf8'), threeUrl=new URL('./3d/vendor/three.module.js',import.meta.url).href;
const THREE=await import(threeUrl), NFT=await import('data:text/javascript;base64,'+Buffer.from(src.replace("from 'three'",`from '${threeUrl}'`)).toString('base64'));
const HB=JSON.parse(readFileSync(new URL('./hunt-hull-boxes.json',import.meta.url),'utf8'));
const ORD={starter:0,common:0,uncommon:1,rare:2,epic:3,legendary:4}, R=[];
for(let id=0;id<=20;id++){
 const g=NFT.buildNftShip(id||NFT.BASE_ID), root=new THREE.Group(); root.add(g); root.updateWorldMatrix(true,true);
 const inv=root.matrixWorld.clone().invert(), box=new THREE.Box3(), t=new THREE.Box3(), M=new THREE.Matrix4();
 (function walk(o){for(const c of o.children){if(!c.visible||c.userData.fxOnly)continue;if(c.isMesh&&!c.isSprite&&c.geometry){if(!c.geometry.boundingBox)c.geometry.computeBoundingBox();t.copy(c.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(inv,c.matrixWorld));box.union(t);}walk(c);}})(root);
 const s=box.getSize(new THREE.Vector3()), hb=HB.boxes[id];
 for(let i=0;i<3;i++){assert.ok(Math.abs(hb.min[i]-box.min.getComponent(i))<1e-6,`hull ${id} min`);assert.ok(Math.abs(hb.max[i]-box.max.getComponent(i))<1e-6,`hull ${id} max`);}
 assert.ok(Math.abs(s.length()-g.userData.hullDiag)<1e-6,`hull ${id} diag ${s.length()} != ${g.userData.hullDiag}`);
 R.push({id,o:ORD[g.userData.rarity],D:s.length(),V:Math.cbrt(s.x*s.y*s.z)});
}
assert.equal(HB.pad,1.5);
for(let o=0;o<4;o++){const a=R.filter(r=>r.o===o),b=R.filter(r=>r.o===o+1);
 for(const k of ['D','V']){const mx=Math.max(...a.map(r=>r[k])),mn=Math.min(...b.map(r=>r[k]));assert.ok(mn>=mx*1.075,`rarity ${o}->${o+1} ${k}: ${mn.toFixed(2)} < 1.075×${mx.toFixed(2)}`);}}
const leg=Math.max(...R.map(r=>r.D)); assert.ok(leg<=36,`largest hull diag ${leg} > 36 (camera CAM_BACK 20/CAM_UP 11..14)`);
console.log('PASS t1352 rarity bands: 21 hulls, no diag/cbrtV inversions (≥×1.075 between rarities), boxes == hullBox(), max diag',leg.toFixed(2));
