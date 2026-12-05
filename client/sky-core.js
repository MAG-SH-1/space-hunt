// t1399 Space Hunt sky — shared core (staging). Pure ES module, no THREE import.
// Galactic frame: band = great circle with normal N; core direction E1 on it.
function norm(v){const l=Math.hypot(v[0],v[1],v[2]);return [v[0]/l,v[1]/l,v[2]/l];}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
// Baked cubemaps store v = (radiance*BAKE_K)^(1/3) (linear texture); decode c = v^3 / BAKE_K.
export const BAKE_K = 0.66;
export const FRAME = (() => {
  const N = norm([0.42, 0.80, 0.43]);              // band tilted ~37° across the default forward view
  const want = norm([0.40, 0.14, -1.0]);            // core: ahead, a little right/up of the start view (-Z)
  const p = dot(want, N);
  const E1 = norm([want[0]-p*N[0], want[1]-p*N[1], want[2]-p*N[2]]);
  const E2 = cross(N, E1);
  return { N, E1, E2 };
})();

export const NOISE_GLSL = /* glsl */`
// 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT). Sampled on the unit direction:
// no UV, no poles, no seams; period 289 >> any frequency used, so no visible repetition.
vec3 sk_m289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 sk_m289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 sk_perm(vec4 x){return sk_m289(((x*34.0)+10.0)*x);}
vec4 sk_tis(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=sk_m289(i);
  vec4 p=sk_perm(sk_perm(sk_perm(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=sk_tis(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
// fbm with per-octave rotation (kills lattice alignment / repetition)
const mat3 SK_R=mat3(0.00,0.80,0.60,-0.80,0.36,-0.48,-0.60,-0.48,0.64);
float fbm(vec3 p,int oct){float a=0.5,s=0.0,n=0.0;for(int i=0;i<12;i++){if(i>=oct)break;s+=a*snoise(p);n+=a;p=SK_R*p*2.03+vec3(1.7,9.2,3.1);a*=0.5;}return s/n;}
float hash13(vec3 p3){p3=fract(p3*0.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
vec3 hash33(vec3 p3){p3=fract(p3*vec3(0.1031,0.1030,0.0973));p3+=dot(p3,p3.yxz+33.33);return fract((p3.xxy+p3.yxx)*p3.zyx);}
`;

// sky(d, oct): linear RGB radiance. uN/uE1/uE2 galactic frame. Returns also band weight via out param.
export const SKY_GLSL = /* glsl */`
uniform vec3 uN, uE1, uE2;
float sk_bandW(vec3 d, out float l, out float b, out float coreAng, out float w1, int oct){
  float x=dot(d,uE1), y=dot(d,uE2), z=dot(d,uN);
  l=atan(y,x); b=asin(clamp(z,-1.0,1.0)); coreAng=acos(clamp(x,-1.0,1.0));
  w1=fbm(d*1.25+vec3(4.0,1.0,7.0),min(oct,5));
  float bw=b+0.075*w1+0.035*sin(l*2.0+1.3);
  float width=mix(0.10,0.24,exp(-l*l/0.9));
  b=bw; return width;
}
vec3 skyColor(vec3 d,int oct){
  float l,b,ca,w1; float width=sk_bandW(d,l,b,ca,w1,oct);
  float band=exp(-pow(b/width,2.0));
  float bandWide=exp(-pow(b/(width*2.8),2.0));
  float bandHalo=exp(-pow(b/(width*6.0),2.0));
  vec3 q=d*5.5+vec3(w1*0.8);
  float clouds=fbm(q,oct)*0.5+0.5;
  float fine=fbm(d*24.0+vec3(2.0,5.0,1.0),max(oct-3,1))*0.5+0.5;
  float bulge=exp(-ca*ca/(2.0*0.20*0.20));
  float bulgeWide=exp(-ca*ca/(2.0*0.55*0.55));
  // blue glow: below/right of core (offset across the band)
  vec3 bd=normalize(uE1*cos(0.16)-uE2*sin(0.16)*0.6-uN*sin(0.20));
  float ba=acos(clamp(dot(d,bd),-1.0,1.0));
  float blueG=exp(-ba*ba/(2.0*0.30*0.30));
  float blueWide=exp(-ba*ba/(2.0*0.85*0.85));
  // dust lanes: ridged multifractal concentrated on the band centre line
  float rdg=1.0-abs(fbm(d*3.6+vec3(3.1,0.4,2.2)+vec3(w1),oct));
  float dn=fbm(d*8.5+vec3(w1*1.7),oct)*0.5+0.5;
  float lane=exp(-pow((b+0.03*sin(l*3.0))/(width*0.62),2.0));
  float dust=smoothstep(0.42,0.92,dn*0.55+rdg*rdg*0.62)*lane;
  float dustSoft=smoothstep(0.30,0.80,dn)*bandWide*0.35;
  // colours (linear)
  vec3 base=vec3(0.0020,0.0028,0.0072);                       // deep navy
  base+=vec3(0.0042,0.0030,0.0095)*bandHalo;                  // purple veil around band
  vec3 col=base;
  float bulgeN=exp(-ca*ca/(2.0*0.13*0.13));
  float cl=pow(clouds,2.4);
  vec3 starCloud=mix(vec3(0.045,0.075,0.235),vec3(0.26,0.17,0.24),bulgeWide*0.75);
  col+=starCloud*band*(0.06+1.25*cl)*(0.30+0.70*bulgeWide)*(0.50+0.85*fine);
  col+=vec3(0.012,0.022,0.070)*bandWide*(0.35+0.65*clouds);
  col+=vec3(1.00,0.52,0.28)*bulgeN*(0.10+0.75*band)*(0.45+0.9*cl);     // warm pink-orange core
  col+=vec3(0.42,0.24,0.38)*bulge*0.10*(0.5+cl);                        // pinkish surround
  col+=vec3(0.05,0.13,0.48)*blueG*0.60+vec3(0.012,0.026,0.085)*blueWide; // blue glow beside core
  col*=1.0-0.95*dust; col*=1.0-dustSoft;
  return col;
}
`;

// Analytic (noise-free) band density for placing point stars on the CPU.
export function bandDensity(d){
  const {N,E1,E2}=FRAME; const x=dot(d,E1), y=dot(d,E2), z=dot(d,N);
  const l=Math.atan2(y,x), b=Math.asin(Math.max(-1,Math.min(1,z)));
  const width=0.10+(0.24-0.10)*Math.exp(-l*l/0.9);
  const ca=Math.acos(Math.max(-1,Math.min(1,x)));
  return Math.exp(-Math.pow(b/(width*1.6),2))*(0.5+0.5*Math.exp(-ca*ca/(2*0.6*0.6)));
}
export function mulberry(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
