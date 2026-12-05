// Pure geometry, NOT browser/headless rendering. Reproduce the shipped hullBox() mesh traversal.
import { readFileSync,writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const src=readFileSync(new URL('./3d/nft-ships.js',import.meta.url),'utf8');
const threeUrl=new URL('./3d/vendor/three.module.js',import.meta.url).href;
const THREE=await import(threeUrl);
const NFT=await import('data:text/javascript;base64,'+Buffer.from(src.replace("from 'three'",`from '${threeUrl}'`)).toString('base64'));
const sha=p=>createHash('sha256').update(readFileSync(new URL(p,import.meta.url))).digest('hex');
const boxes={};for(let id=0;id<=20;id++){
 const root=new THREE.Group();root.add(NFT.buildNftShip(id||NFT.BASE_ID));root.updateWorldMatrix(true,true);
 const inv=root.matrixWorld.clone().invert(),box=new THREE.Box3();
 (function walk(o){for(const c of o.children){if(!c.visible)continue;if(c.isMesh&&!c.isSprite&&c.geometry){if(!c.geometry.boundingBox)c.geometry.computeBoundingBox();box.union(c.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv,c.matrixWorld)));}walk(c);}})(root);
 if(box.isEmpty())throw Error('Missing hull geometry '+id);boxes[id]={min:box.min.toArray(),max:box.max.toArray()};
}
const data={version:1,pad:1.5,sourceSha256:sha('./3d/nft-ships.js'),vendorSha256:sha('./3d/vendor/three.module.js'),catalogSha256:sha('./nft-ships/catalog.json'),boxes};
const json=JSON.stringify(data,null,2)+'\n';
if(process.argv.includes('--check')){if(readFileSync(new URL('./hunt-hull-boxes.json',import.meta.url),'utf8')!==json)throw Error('Hull boxes stale');console.log('PASS 21 server hull boxes exactly match shipped pure mesh geometry + HB_PAD=1.5');}
else{writeFileSync(new URL('./hunt-hull-boxes.json',import.meta.url),json);console.log('Generated 21 source-derived hull boxes');}
