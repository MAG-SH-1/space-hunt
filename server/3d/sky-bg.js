// t1399 Space Hunt sky — runtime (staging). createSky(THREE, opts) → { group, update(camera), dispose() }
// mode 'cube'  : baked cubemap (variants A/B) — opts.urls = [px,nx,py,ny,pz,nz]
// mode 'shader': live procedural sky (variant C) — no textures
// Stars are ALWAYS crisp GL points (pixel-sharp at any resolution), never baked into the texture.
import { FRAME, NOISE_GLSL, SKY_GLSL, BAKE_K, bandDensity, mulberry } from './sky-core.js?v=t1399-sky-v1';

export function createSky(THREE, opts = {}) {
  const o = Object.assign({ mode: 'cube', urls: null, exposure: 1.0, octaves: 6, pixelRatio: 1,
    stars: 70000, brightStars: 1800, parallax: 2200, parallaxBox: 9000, seed: 1399 }, opts);
  const group = new THREE.Group(); group.name = 'sky-t1399';
  const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
  const DITHER = /* glsl */`
    float sk_h(vec2 p){vec3 p3=fract(vec3(p.xyx)*0.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
    vec3 sk_dither(vec3 c){float n=sk_h(gl_FragCoord.xy)+sk_h(gl_FragCoord.yx+71.3)-1.0;return c+n/255.0;}`;
  // ---------- background dome ----------
  const domeU = { uExposure: { value: o.exposure }, uN: { value: v3(FRAME.N) }, uE1: { value: v3(FRAME.E1) }, uE2: { value: v3(FRAME.E2) } };
  let cube = null;
  if (o.mode === 'cube') {
    cube = new THREE.CubeTextureLoader().load(o.urls, o.onLoad);
    cube.colorSpace = THREE.NoColorSpace;   // gamma-3 encoded, decoded in shader cube.generateMipmaps = true;
    cube.minFilter = THREE.LinearMipmapLinearFilter; cube.magFilter = THREE.LinearFilter;
    domeU.uCube = { value: cube };
  }
  const domeFrag = o.mode === 'cube'
    ? `uniform samplerCube uCube; uniform float uExposure; varying vec3 vDir; ${DITHER}
       void main(){ vec3 v=textureCube(uCube,normalize(vDir)).rgb; vec3 c=v*v*v*(uExposure/${BAKE_K.toFixed(4)}); gl_FragColor=vec4(c,1.0);
       #include <colorspace_fragment>
       gl_FragColor.rgb=sk_dither(gl_FragColor.rgb); }`
    : `${NOISE_GLSL}${SKY_GLSL} uniform float uExposure; varying vec3 vDir; ${DITHER}
       void main(){ vec3 c=skyColor(normalize(vDir),${o.octaves|0})*uExposure; gl_FragColor=vec4(c,1.0);
       #include <colorspace_fragment>
       gl_FragColor.rgb=sk_dither(gl_FragColor.rgb); }`;
  // Full-screen ray quad: per-pixel view direction from the projection + camera rotation.
  // (A camera-centred box shows triangle-diagonal steps where vertices fall behind the camera.)
  const dome = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: domeU, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){
      vec2 t=vec2(1.0/projectionMatrix[0][0],1.0/projectionMatrix[1][1]);
      vDir=transpose(mat3(viewMatrix))*vec3(position.x*t.x,position.y*t.y,-1.0);
      gl_Position=vec4(position.xy,1.0,1.0); }`,
    fragmentShader: domeFrag,
  }));
  dome.frustumCulled = false; dome.renderOrder = -1000; group.add(dome);

  // ---------- crisp point stars at infinity ----------
  const rnd = mulberry(o.seed);
  const randDir = () => { const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u); return [s * Math.cos(t), u, s * Math.sin(t)]; };
  const temp = () => { const t = rnd(); // rough stellar colour mix
    return t < 0.10 ? [0.70, 0.80, 1.00] : t < 0.42 ? [0.86, 0.91, 1.00] : t < 0.78 ? [1.00, 0.98, 0.95] : t < 0.93 ? [1.00, 0.88, 0.72] : [1.00, 0.74, 0.55]; };
  function makeStars(n, bright) {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sz = new Float32Array(n);
    let i = 0;
    while (i < n) {
      const d = randDir(), bd = bandDensity(d);
      // field stars everywhere + strong concentration along the band (faint ones even more so)
      const acc = bright ? 0.40 + 0.60 * bd : 0.10 + 0.90 * bd;
      if (rnd() > acc) continue;
      // flux power law: many faint, few bright
      const u = rnd(); let f = bright ? Math.min(1.0, 0.16 * Math.pow(u, -0.62)) : 0.012 + 0.16 * Math.pow(u, 3.0);
      const c = temp();
      pos.set(d, i * 3); col.set([c[0] * f, c[1] * f, c[2] * f], i * 3);
      sz[i] = bright ? 0.62 + 0.30 * Math.min(1, f) : 0.50;   // gaussian sigma in CSS px
      i++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSig', new THREE.BufferAttribute(sz, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uPR: { value: o.pixelRatio }, uGain: { value: 1.0 } },
      vertexShader: `attribute vec3 aCol; attribute float aSig; uniform float uPR; varying vec3 vCol; varying float vSig;
        void main(){ vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=p.xyww;
          vSig=aSig*sqrt(uPR); float halo=dot(aCol,vec3(0.33))>0.5?6.0:0.0;
          gl_PointSize=ceil(vSig*6.0+halo)+1.0; vCol=aCol; }`,
      fragmentShader: `uniform float uGain; varying vec3 vCol; varying float vSig;
        void main(){ vec2 q=(gl_PointCoord-0.5)*(ceil(vSig*6.0+(dot(vCol,vec3(0.33))>0.5?6.0:0.0))+1.0); float r2=dot(q,q);
          float core=exp(-0.5*r2/(vSig*vSig)); float halo=dot(vCol,vec3(0.33))>0.5?0.05*exp(-sqrt(r2)/1.6):0.0;
          vec3 c=vCol*(core+halo)*uGain; if(max(c.r,max(c.g,c.b))<0.002) discard; gl_FragColor=vec4(c,1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false,
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = -999; return pts;
  }
  const faint = makeStars(o.stars, false), bright = makeStars(o.brightStars, true);
  group.add(faint, bright);

  // ---------- near parallax motes (world-fixed, wrapped box around the camera) ----------
  let near = null;
  if (o.parallax > 0) {
    const n = o.parallax, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos.set([rnd(), rnd(), rnd()], i * 3); const c = 0.25 + rnd() * 0.45, t = rnd() < 0.4; col.set(t ? [c * 0.75, c * 0.86, c] : [c, c * 0.97, c * 0.93], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    near = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uCam: { value: new THREE.Vector3() }, uBox: { value: o.parallaxBox }, uPR: { value: o.pixelRatio } },
      vertexShader: `attribute vec3 aCol; uniform vec3 uCam; uniform float uBox; uniform float uPR; varying vec3 vCol;
        void main(){ vec3 w=uCam+(fract(position-uCam/uBox)-0.5)*uBox; vec3 r=w-uCam; float d=length(r);
          float fade=smoothstep(0.5,0.32,d/uBox)*smoothstep(60.0,400.0,d);
          vCol=aCol*fade; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); gl_PointSize=3.0*sqrt(uPR); }`,
      fragmentShader: `varying vec3 vCol; void main(){ vec2 q=(gl_PointCoord-0.5)*3.0; float k=exp(-0.5*dot(q,q)/0.36);
          vec3 c=vCol*k; if(max(c.r,max(c.g,c.b))<0.002) discard; gl_FragColor=vec4(c,1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    near.frustumCulled = false; group.add(near);
  }
  return {
    group, dome, faint, bright, near, cube,
    update(camera) { if (near) near.material.uniforms.uCam.value.copy(camera.position); },
    setExposure(e) { domeU.uExposure.value = e; },
    setPixelRatio(pr) { for (const p of [faint, bright, near]) if (p) p.material.uniforms.uPR.value = pr; },
    dispose() { group.traverse(x => { x.geometry && x.geometry.dispose(); x.material && x.material.dispose(); }); cube && cube.dispose(); },
  };
}
