// 函館夜景 3D 世界。座標：x 東、y 高、z = -北（米），原點 = 函館山展望台附近
import * as THREE from 'three';
const DROP = 6.83e-8;                                   // 地球曲率＋大氣折射：遠處要沉低少少
const glsl = {
  noise: `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}`,
  fog: `uniform vec3 uFogC;uniform float uFog;vec3 fogit(vec3 c,float d){return mix(c,uFogC,1.-exp(-d*uFog));}`
};
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
function keyed(keys, t) { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const [a, A] = keys[i], [b, B] = keys[i + 1], k = clamp((t - a) / (b - a)); return Array.isArray(A) ? A.map((v, j) => lerp(v, B[j], k)) : lerp(A, B, k); }

export function makeWorld({ geo, lights, dusk, night, small }) {
  const scene = new THREE.Scene(), front = new THREE.Scene();
  const U = {
    uFogC: { value: new THREE.Vector3() }, uFog: { value: 0 }, uTime: { value: 0 }, uT: { value: .1 },
    uDuskB: { value: 1 }, uNightB: { value: 0 }, uMix: { value: 1 }, tDusk: { value: dusk }, tNight: { value: night }, uAmb: { value: new THREE.Vector3() }
  };
  const P = (k, c) => {                                 // 相機投影：將 2 月嗰張相投返落地面
    const R = c.R, m = new THREE.Matrix3().set(R[0][0], R[0][2], -R[0][1], R[1][0], R[1][2], -R[1][1], R[2][0], R[2][2], -R[2][1]);
    U['m' + k] = { value: m }; U['c' + k] = { value: new THREE.Vector3(c.c[0], c.c[2], -c.c[1]) }; U['f' + k] = { value: new THREE.Vector4(c.f / c.W, c.f, c.H / 2 - c.y0, c.y1 - c.y0) };
  };
  P('D', geo.dusk); P('N', geo.night);
  // 海岸遮罩：陸地 = 白
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const g = cv.getContext('2d'), mx = x => (x + 2600) / 14200 * 1024, my = y => (12000 - y) / 13900 * 1024;
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff'; g.beginPath();
  geo.coast[0].forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](mx(p[0]), my(p[1]))); g.lineTo(0, 0); g.lineTo(1024, 0); geo.coast[1].forEach(p => g.lineTo(mx(p[0]), my(p[1]))); g.closePath(); g.fill();
  const mask = new THREE.CanvasTexture(cv), md = g.getImageData(0, 0, 1024, 1024).data; U.tMask = { value: mask };
  const isLand = (x, y) => { const i = mx(x) | 0, j = my(y) | 0; return i >= 0 && j >= 0 && i < 1024 && j < 1024 && md[(j * 1024 + i) * 4] > 128; };
  const bil = (G, x0, y0, s) => (x, y) => { const h = G.length, w = G[0].length, u = clamp((x - x0) / s, 0, w - 1.001), v = clamp((y - y0) / s, 0, h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j; return (G[j][i] * (1 - a) + G[j][i + 1] * a) * (1 - b) + (G[j + 1][i] * (1 - a) + G[j + 1][i + 1] * a) * b; };
  const hw = bil(geo.wide, -2600, -1800, 240), hm = bil(geo.mt, -2600, -1800, 70), inMt = (x, y) => x > -2600 && x < 1390 && y > -1800 && y < 1490;
  const height = (x, y) => inMt(x, y) ? Math.max(0, hm(x, y)) : hw(x, y);

  const surfV = `varying vec3 vW;varying vec3 vN;varying float vD;varying vec3 vTint;
  #ifdef BOX
  attribute vec3 aTint;
  #endif
  void main(){vec4 w=vec4(position,1.);vec3 n=normal;
  #ifdef BOX
  w=instanceMatrix*w;n=mat3(instanceMatrix)*n;vTint=aTint;
  #else
  vTint=vec3(1.);
  #endif
  vN=normalize(n);vW=w.xyz;vec2 d=w.xz-cameraPosition.xz;w.y-=dot(d,d)*${DROP};vD=distance(w.xyz,cameraPosition);gl_Position=projectionMatrix*viewMatrix*w;}`;
  const surfF = `precision highp float;varying vec3 vW,vN,vTint;varying float vD;uniform float uTime,uDuskB,uNightB,uMix;uniform sampler2D tDusk,tNight,tMask;uniform mat3 mD,mN;uniform vec3 cD,cN,uAmb;uniform vec4 fD,fN;${glsl.noise}${glsl.fog}
  vec4 pj(sampler2D t,mat3 m,vec3 c,vec4 f){vec3 d=vW-c;d.y-=dot(d.xz,d.xz)*${DROP};vec3 q=m*d;if(q.z<1.)return vec4(0.);vec2 uv=vec2(q.x/q.z*f.x+.5,(q.y/q.z*f.y+f.z)/f.w);float a=smoothstep(0.,.3,uv.x)*smoothstep(1.,.9,uv.x)*smoothstep(0.,.03,uv.y)*smoothstep(1.,.95,uv.y);return vec4(texture2D(t,vec2(uv.x,1.-uv.y)).rgb,a);}
  void main(){
    vec2 e=vec2(vW.x,-vW.z);vec2 mu=vec2((e.x+2600.)/14200.,(e.y+1900.)/13900.);
    float land=(mu.x<0.||mu.y<0.||mu.x>1.||mu.y>1.)?step(4000.,e.y):texture2D(tMask,mu).r;
    float mtn=smoothstep(50.,72.,vW.y)*step(e.x,1400.)*step(e.y,1500.)*step(-2700.,e.x)*step(-1900.,e.y);
    #ifdef BOX
    mtn=0.;
    #endif
    vec3 N=normalize(vN);float up=clamp(N.y,0.,1.);
    // 冇相嘅地方：程式估
    float n=fbm(e*.012),n2=vn(e*.09);
    vec2 g=mat2(.75,.66,-.66,.75)*e/17.;vec2 gi=floor(g),gf=fract(g);float hs=h21(gi),rf=step(.12,gf.x)*step(.14,gf.y)*step(.18,hs);
    vec3 roof=mix(vec3(.25,.30,.42),vec3(.50,.55,.68),fract(hs*7.3));roof=mix(roof,vec3(.33,.25,.33),step(.95,hs));
    float nr=1.-smoothstep(1400.,3600.,vD);vec3 town=mix(vec3(.31,.36,.48),mix(vec3(.22,.26,.36),roof,rf),nr*.5)*(.86+.3*n);
    #ifdef BOX
    town=vTint*mix(.62,1.05,up);float wx=abs(N.x)>abs(N.z)?e.y:e.x;vec2 wg=vec2(wx/2.7,vW.y/3.1);float wn=h21(floor(wg)+floor(vTint.xy*91.));vec2 wf=fract(wg);
    float win=step(.25,wf.x)*step(wf.x,.75)*step(.3,wf.y)*step(wf.y,.78)*step(up,.5);town*=1.-win*.35;vec3 wl=vec3(1.,.76,.42)*win*step(.72,wn)*(1.-smoothstep(500.,1500.,vD))*(1.-uMix);
    #endif
    vec3 sea=mix(vec3(.31,.40,.55),vec3(.37,.46,.62),fbm(e*vec2(.004,.009)+uTime*.01));
    vec3 far=mix(vec3(.31,.40,.59),vec3(.50,.59,.77),smoothstep(.6,.8,fbm(e*.0021))*smoothstep(120.,420.,vW.y)*.7);
    #ifdef BOX
    land=1.;
    #endif
    vec3 pr=mix(sea,mix(town,far,smoothstep(3500.,6000.,length(e))),land);
    vec3 dc=pr,nc=pr*vec3(.035,.04,.055)+land*vec3(.05,.035,.02)*n*(1.-smoothstep(3000.,9000.,length(e)));
    vec4 a=pj(tDusk,mD,cD,fD),b=pj(tNight,mN,cN,fN);float mm=uMix*(1.-mtn);
    dc=mix(dc,a.rgb,a.a*mm);nc=mix(nc,pow(b.rgb,vec3(1.15))*.82,b.a*mm);
    // 函館山：冬天枯樹林＋殘雪
    float tr=mix(vn(e*.22)*.5+vn(e*.6)*.5,vn(e*.05)*.5+.25,smoothstep(220.,900.,vD));float sn=smoothstep(.52,.66,fbm(e*.017+3.))*smoothstep(.25,.6,tr+.15);
    vec3 fo=mix(vec3(.10,.10,.12),vec3(.23,.21,.22),tr);fo=mix(fo,vec3(.62,.70,.83),sn*.85);
    dc=mix(dc,fo,mtn);nc=mix(nc,fo*vec3(.05,.052,.062),mtn);
    vec3 c=dc*uDuskB*uAmb+nc*uNightB;
    #ifdef BOX
    c+=wl*.8;
    #endif
    gl_FragColor=vec4(fogit(c,vD),1.);}`;
  const surf = (box) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: surfV, fragmentShader: surfF, defines: box ? { BOX: 1 } : {}, side: THREE.DoubleSide });
  const gridMesh = (G, x0, y0, s, fn) => {
    const h = G.length, w = G[0].length, geoB = new THREE.PlaneGeometry(1, 1, w - 1, h - 1), p = geoB.attributes.position;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p.setXYZ(j * w + i, x0 + i * s, fn(x0 + i * s, y0 + j * s, G[j][i]), -(y0 + j * s));
    geoB.computeVertexNormals(); return new THREE.Mesh(geoB, surf());
  };
  const town = gridMesh(geo.wide, -2600, -1800, 240, (x, y, h) => (x < 1150 && y < 1250 && x > -2600 && y > -1800) ? -25 : Math.max(0, h)); scene.add(town);
  const mt = gridMesh(geo.mt, -2600, -1800, 70, (x, y, h) => h < 0 ? -.5 : h); scene.add(mt);
  // 大海：以展望台做中心嘅同心圓，越遠越疏
  { const rs = [0]; for (let r = 60; r < 62000; r *= 1.16) rs.push(r); const n = 96, v = [], ix = []; rs.forEach(r => { for (let i = 0; i <= n; i++) { const a = i / n * 6.28319; v.push(Math.sin(a) * r, -1, -Math.cos(a) * r); } });
    for (let j = 0; j < rs.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const G2 = new THREE.BufferGeometry(); G2.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); G2.setIndex(ix); G2.computeVertexNormals(); scene.add(new THREE.Mesh(G2, surf())); }
  // 遠山：國土地理院高程計出嚟嘅天際線
  { const v = [], ix = [], R = 24000, n = geo.hor.length; geo.hor.forEach((e, i) => { const a = (i - 120) * Math.PI / 180, k = R * R * DROP; const tp = smooth(0, 9, i) * smooth(n - 1, n - 9, i); v.push(Math.sin(a) * R, lerp(-60, 335 + e * R + k, tp), -Math.cos(a) * R, Math.sin(a) * R * .55, -5, -Math.cos(a) * R * .55); if (i < n - 1) ix.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2); });
    const G2 = new THREE.BufferGeometry(); G2.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); G2.setIndex(ix); G2.computeVertexNormals(); scene.add(new THREE.Mesh(G2, surf())); }

  // ---------- 燈：17,791 盞，由 2 月 24 日啲相抽出嚟 ----------
  const N = lights.byteLength / 10, dv = new DataView(lights), PL = 0; let lp = new Float32Array(N * 3), lc = new Float32Array(N * 3), la = new Float32Array(N * 3);
  let seed = 7; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < N; i++) { const o = i * 10; lp[i * 3] = dv.getInt16(o, true) / 2; lp[i * 3 + 2] = -dv.getInt16(o + 2, true) / 2; lp[i * 3 + 1] = dv.getUint8(o + 4); lc[i * 3] = dv.getUint8(o + 5) / 255; lc[i * 3 + 1] = dv.getUint8(o + 6) / 255; lc[i * 3 + 2] = dv.getUint8(o + 7) / 255; la[i * 3] = dv.getUint8(o + 8) / 255; la[i * 3 + 1] = dv.getUint8(o + 9) / 255; la[i * 3 + 2] = rnd(); }
  { let n0 = 0; const add = []; let g2 = 0; while (add.length < 420 && g2++ < 60000) { const a = (102 + rnd() * 26) / 57.3, r = 640 + 2600 * rnd() ** 1.6, x = Math.sin(a) * r, y = Math.cos(a) * r; if (!isLand(x, y)) continue; const h = height(x, y); if (h > 52) continue; if (rnd() > .95 - (a * 57.3 - 102) * .02) continue; add.push([x, y, h + 4]); }
    const q = lp.length / 3, m = add.length, A2 = new Float32Array((q + m) * 3), B2 = new Float32Array((q + m) * 3), C2 = new Float32Array((q + m) * 3); A2.set(lp); B2.set(lc); C2.set(la); add.forEach(([x, y, h], i) => { const j = (q + i) * 3; A2.set([x, h, -y], j); const w = rnd(); B2.set(w < .45 ? [1, .66, .34] : w < .9 ? [1, .92, .8] : [.8, .92, 1], j); C2.set([.08 + .45 * rnd() ** 3, .12 + rnd() * .55, rnd()], j); }); lp = A2; lc = B2; la = C2; }
  const K = 14, path = Array.from({ length: K }, () => new THREE.Vector2()); const LU = { ...U, uPath: { value: path }, uK: { value: 1 }, uPx: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uGain: { value: 1 } };
  const LG = new THREE.InstancedBufferGeometry(); LG.setAttribute('position', new THREE.BufferAttribute(lp, 3)); LG.setAttribute('aC', new THREE.BufferAttribute(lc, 3)); LG.setAttribute('aA', new THREE.BufferAttribute(la, 3)); LG.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(K).map((_, i) => i), 1)); LG.instanceCount = 1;
  const LM = new THREE.ShaderMaterial({
    uniforms: LU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 aC,aA;attribute float aI;uniform vec2 uPath[${K}];uniform vec2 uRes;uniform float uK,uPx,uT,uTime,uFog,uGain;varying vec3 vC;varying float vH;
    void main(){vec3 w=position;vec2 d=w.xz-cameraPosition.xz;float d2=dot(d,d);w.y-=d2*${DROP};float D=distance(w,cameraPosition);
    gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);gl_Position.xy+=uPath[int(aI)]/uRes*2.*gl_Position.w;
    float on=smoothstep(aA.y,aA.y+.035,uT);float far=smoothstep(1500.,6000.,D);
    float tw=1.-far*.45*(.5+.5*sin(uTime*(5.+aA.z*9.)+aA.z*60.));
    float z=projectionMatrix[1][1];float s=(.75+2.1*aA.x)*mix(1.12,.66,far)*pow(z/2.2,.38);
    float dim=smoothstep(.04,.45,uT);
    vH=s;gl_PointSize=max(2.,s*uPx*(1.9+.5*dim));vC=pow(aC,vec3(1.35))*(.16+.95*aA.x)*on*tw*mix(.55,1.,dim)*exp(-D*uFog)*uGain/pow(uK,.55);}`,
    fragmentShader: `precision highp float;varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float c=exp(-r*r*9.),h=exp(-r*r*2.4)*(1.-r);gl_FragColor=vec4(vC*h*.42+mix(vC,vec3(max(vC.r,max(vC.g,vC.b))),.42)*c*1.05,1.);}`
  });
  const LP = new THREE.Points(LG, LM); LP.frustumCulled = false; LP.renderOrder = 5; scene.add(LP);

  // ---------- 樓：隨燈光密度擺，坐纜車時先見到立體感 ----------
  { const M = small ? 2600 : 5200, G2 = new THREE.BoxGeometry(1, 1, 1); G2.translate(0, .5, 0); const im = new THREE.InstancedMesh(G2, surf(true), M), t = new Float32Array(M * 3), o = new THREE.Object3D(); let k = 0, tries = 0;
    const pal = [[.40, .45, .54], [.52, .57, .66], [.34, .40, .47], [.36, .50, .52], [.50, .34, .38], [.62, .66, .74]];
    while (k < M && tries++ < M * 9) { const i = (rnd() * N * .72) | 0, x = lp[i * 3] + (rnd() - .5) * 70, y = -lp[i * 3 + 2] + (rnd() - .5) * 70, r = Math.hypot(x, y); if (r > 4200 || r < 600 || !isLand(x, y) || (x < 1300 && y < 1400 && height(x, y) > 58)) continue;
      const az = Math.atan2(x, y) * 57.3; if (az < 24 || az > 79) continue; const big = rnd() < .05; o.position.set(x, height(x, y) - 1, -y); o.rotation.y = .72 + (rnd() - .5) * .12; o.scale.set(big ? 20 + rnd() * 22 : 8 + rnd() * 9, big ? 14 + rnd() * 22 : 5 + rnd() * 6, big ? 14 + rnd() * 12 : 8 + rnd() * 8); o.updateMatrix(); im.setMatrixAt(k, o.matrix); const p = pal[(rnd() * pal.length) | 0]; t.set(p, k * 3); k++; }
    im.count = k; G2.setAttribute('aTint', new THREE.InstancedBufferAttribute(t, 3)); im.frustumCulled = false; scene.add(im); }

  // ---------- 天 ----------
  const SU = { uTop: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector3() }, uLow: { value: new THREE.Vector3() }, uWarm: { value: 0 }, uCl: { value: .3 }, uTime: U.uTime, uFogC: U.uFogC, uFogA: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(65000, 48, 32), new THREE.ShaderMaterial({ uniforms: SU, side: THREE.BackSide, depthWrite: false, vertexShader: `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
    fragmentShader: `precision highp float;varying vec3 vP;uniform vec3 uTop,uMid,uLow,uFogC;uniform float uWarm,uCl,uTime,uFogA;${glsl.noise}
    void main(){vec3 d=normalize(vP);float e=d.y;vec3 c=mix(uLow,uMid,smoothstep(.0,.16,e));c=mix(c,uTop,smoothstep(.14,.55,e));
    vec2 q=d.xz/(max(e,.0)+.16);float f=fbm(q*1.1+uTime*.006)*.65+fbm(q*3.3-uTime*.01)*.35;c*=1.+(f-.5)*uCl*smoothstep(.02,.2,e);
    float az=atan(d.x,-d.z);c=mix(c,vec3(.98,.72,.60),uWarm*exp(-pow((e-.012)/.028,2.))*smoothstep(.35,-.55,az)*smoothstep(-2.6,-1.4,az));
    gl_FragColor=vec4(mix(c,uFogC,uFogA)+(h21(gl_FragCoord.xy)-.5)/200.,1.);}` })); sky.renderOrder = -10; scene.add(sky);

  // ---------- 纜車 ----------
  const base = new THREE.Vector3(806, 62, -167), top = new THREE.Vector3(26, 331, -4), car = new THREE.Group(), cabM = new THREE.MeshBasicMaterial({ color: 0xcfd6de }), winM = new THREE.MeshBasicMaterial({ color: 0x2b3442 }), redM = new THREE.MeshBasicMaterial({ color: 0xd8402e });
  { const b = (w, h, d, m, y) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.y = y; car.add(q); return q; }; b(4.6, 1.3, 9, cabM, -7.9); b(4.5, 1.7, 8.8, winM, -6.4); b(4.6, .5, 9, cabM, -5.3); b(4.7, .3, 9.1, redM, -8.6); b(.5, 5.3, 1, cabM, -2.5); b(.8, .6, 3.6, cabM, 0); car.rotation.y = Math.atan2(top.x - base.x, top.z - base.z); scene.add(car);
    const L = new THREE.BufferGeometry().setFromPoints([base, top]); scene.add(new THREE.Line(L, new THREE.LineBasicMaterial({ color: 0x14161b }))); }
  const carPos = k => new THREE.Vector3().lerpVectors(base, top, k).add(new THREE.Vector3(0, -34 * Math.sin(Math.PI * k), 0));
  const glow = (c, s) => { const v = document.createElement('canvas'); v.width = v.height = 64; const x = v.getContext('2d'), r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, c); r.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64); const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(v), blending: THREE.AdditiveBlending, depthTest: false, transparent: true })); q.scale.set(s, s, 1); return q; };
  const cg = glow('#ffd9a0', 9); cg.position.y = -6.4; cg.renderOrder = 6; car.add(cg);

  // ---------- 「心」：遊戲加嘅，唔係相入面有 ----------
  const heart = new THREE.Group(), hc = new THREE.Vector3(1960, 14, -900); { const pts = []; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28319; pts.push([16 * Math.sin(a) ** 3, 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)]); }
    const f = new THREE.Vector2(hc.x, -hc.z).normalize(), r = new THREE.Vector2(f.y, -f.x); pts.forEach(([a, b]) => { const s = glow('#ff5f86', 15), y = b * 21; s.position.set(hc.x + r.x * a * 4.6 + f.x * y, 14, hc.z - r.y * a * 4.6 - f.y * y); s.renderOrder = 7; heart.add(s); }); heart.visible = false; scene.add(heart); }

  // ---------- 展望台近景：欄杆＋雪 ----------
  const FU = { uL: { value: new THREE.Vector3(1, 1, 1) } }, fg = new THREE.Group();
  { const snowM = new THREE.ShaderMaterial({ uniforms: FU, vertexShader: `varying vec3 vP,vN;void main(){vP=(modelMatrix*vec4(position,1.)).xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`, fragmentShader: `precision highp float;varying vec3 vP,vN;uniform vec3 uL;${glsl.noise}void main(){vec2 q=vP.xz;float n=fbm(q*2.2),m=fbm(q*7.),s=h21(floor(q*90.));vec3 c=uL*(.42+.75*n)*(.72+.5*m);c+=uL*step(.992,s)*.5;gl_FragColor=vec4(c,1.);}` });
    const G2 = new THREE.RingGeometry(2.7, 9, 90, 12); G2.rotateX(-Math.PI / 2); const p = G2.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); p.setY(i, -1.72 - (r - 2.7) * .52 + .13 * Math.sin(x * 2.1 + z) + .1 * Math.sin(z * 3.7 - x * 1.3) + .06 * Math.sin(x * 7 + z * 5)); } G2.computeVertexNormals(); fg.add(new THREE.Mesh(G2, snowM));
    const rm = new THREE.ShaderMaterial({ uniforms: FU, vertexShader: `varying vec3 vN;void main(){vec4 w=vec4(position,1.);vN=normal;\n#ifdef USE_INSTANCING\nw=instanceMatrix*w;\n#endif\ngl_Position=projectionMatrix*modelViewMatrix*w;}`, fragmentShader: `precision highp float;varying vec3 vN;uniform vec3 uL;void main(){gl_FragColor=vec4(uL*(.05+.16*max(vN.y,0.)),1.);}` });
    const R = 2.35, bar = new THREE.TorusGeometry(R, .034, 6, 120); bar.rotateX(Math.PI / 2); const a = new THREE.Mesh(bar, rm); a.position.y = -1.02; fg.add(a); const b2 = new THREE.Mesh(new THREE.TorusGeometry(R, .018, 5, 120).rotateX(Math.PI / 2), rm); b2.position.y = -1.6; fg.add(b2);
    const n = 104, im = new THREE.InstancedMesh(new THREE.CylinderGeometry(.011, .011, .6, 5), rm, n), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { const q = i / n * 6.28319; o.position.set(Math.sin(q) * R, -1.31, Math.cos(q) * R); o.updateMatrix(); im.setMatrixAt(i, o.matrix); } im.frustumCulled = false; fg.add(im); }
  front.add(fg);
  // 落雪
  const SN = small ? 1100 : 2200, sp = new Float32Array(SN * 3).map(() => rnd()), SG = new THREE.BufferGeometry(); SG.setAttribute('position', new THREE.BufferAttribute(sp, 3)); const FL = { uTime: U.uTime, uA: { value: 0 }, uPx: LU.uPx, uWind: { value: new THREE.Vector3(1, -1, 0) }, uL: FU.uL };
  const snow = new THREE.Points(SG, new THREE.ShaderMaterial({ uniforms: FL, transparent: true, depthTest: false, depthWrite: false, vertexShader: `uniform vec3 uWind;uniform float uPx,uA;varying float vA;void main(){vec3 b=vec3(26.,18.,26.);vec3 q=mod(position*b+uWind*(.7+.6*position.zxy)-cameraPosition*0.,b)-b*.5;vec4 v=viewMatrix*vec4(cameraPosition+q,1.);gl_Position=projectionMatrix*v;float z=-v.z;gl_PointSize=clamp(uPx*34./max(z,.6),1.,uPx*16.);vA=step(position.x*.999,.22+uA*.8)*uA*smoothstep(.4,1.4,z)*smoothstep(13.,7.,z);}`, fragmentShader: `precision highp float;varying float vA;uniform vec3 uL;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(mix(vec3(.75),uL,.5)+.2,vA*exp(-r*r*3.));}` })); snow.frustumCulled = false; front.add(snow);

  const cam = new THREE.PerspectiveCamera(50, 1, .1, 90000); const summit = new THREE.Vector3(geo.night.c[0], geo.night.c[2], -geo.night.c[1]);
  // 時間 → 顏色：由 17:21、17:41、18:05 三張相量返嚟
  const c3 = (r, g2, b) => [r / 255, g2 / 255, b / 255];
  const TOP = [[.0, c3(168, 196, 238)], [.12, c3(152, 186, 242)], [.40, c3(62, 80, 103)], [.60, c3(38, 40, 44)], [.75, c3(36, 34, 30)], [1, c3(32, 31, 28)]], MID = [[0, c3(150, 178, 222)], [.12, c3(138, 170, 226)], [.40, c3(50, 68, 92)], [.60, c3(33, 36, 42)], [.75, c3(30, 29, 27)], [1, c3(27, 27, 25)]], LOW = [[0, c3(128, 150, 192)], [.12, c3(112, 142, 196)], [.40, c3(28, 42, 62)], [.60, c3(12, 15, 24)], [.75, c3(8, 10, 17)], [1, c3(7, 9, 15)]];
  const api = {
    scene, front, cam, U, LU, summit, height, carPos, car, heart, hc, N, snow, fg, t: .1, whiteout: 0, snowA: .4, carK: 0, wind: new THREE.Vector3(),
    setTime(t) { api.t = t; U.uT.value = t; const T = keyed(TOP, t), M = keyed(MID, t), L = keyed(LOW, t); SU.uTop.value.fromArray(T); SU.uMid.value.fromArray(M); SU.uLow.value.fromArray(L);
      SU.uWarm.value = (1 - smooth(.14, .36, t)) * .85; SU.uCl.value = lerp(.42, .75, smooth(.2, .6, t));
      const d = keyed([[0, 1.08], [.12, 1], [.4, .33], [.6, .07], [.75, .02], [1, .012]], t); U.uDuskB.value = d; U.uAmb.value.set(...keyed([[0, [1, 1, 1]], [.12, [1, 1, 1]], [.4, [.86, .96, 1.06]], [1, [.7, .85, 1.1]]], t)); U.uNightB.value = keyed([[0, 0], [.14, .04], [.4, .5], [.62, 1], [1, 1.05]], t);
      const w = api.whiteout, dayW = Math.max(d, .24); U.uFogC.value.set(lerp(L[0], .74 * dayW, w), lerp(L[1], .80 * dayW, w), lerp(L[2], .92 * dayW, w)); U.uFog.value = lerp(1.1e-5, 1.5e-3, w * w); SU.uFogA.value = w * .93;
      FU.uL.value.set(...keyed([[0, [.72, .80, .95]], [.12, [.60, .70, .90]], [.4, [.30, .36, .46]], [.65, [.44, .38, .34]], [1, [.46, .39, .34]]], t)); cabM.color.setRGB(...keyed([[0, [.8, .84, .88]], [.4, [.45, .5, .56]], [1, [.38, .40, .43]]], t)); winM.color.setRGB(...keyed([[0, [.17, .2, .26]], [.3, [.5, .42, .28]], [1, [1, .84, .55]]], t)); cg.material.opacity = smooth(.15, .5, t); heart.children.forEach(h => { h.material.opacity = smooth(.34, .55, t) * (.72 + .28 * Math.sin(U.uTime.value * 1.8)); }); FL.uA.value = api.snowA; },
    setPhotoMix(v) { U.uMix.value = v; },
    setShake(px, time, n) { const k = px < .4 ? 1 : Math.min(K, n || (small ? 8 : K)); LG.instanceCount = k; LU.uK.value = k; for (let i = 0; i < K; i++) { const s = time + i / k * .062, a = px; path[i].set(a * (.62 * Math.sin(s * 71) + .38 * Math.sin(s * 143 + 1.3) + .2 * Math.sin(s * 23)), a * (.55 * Math.cos(s * 83 + .7) + .4 * Math.sin(s * 127) + .2 * Math.cos(s * 31))); if (k === 1) path[i].set(0, 0); } },
    update(dt, time) { U.uTime.value = time; api.wind.x += dt * (1.2 + api.whiteout * 13); api.wind.y -= dt * (1.1 + api.whiteout * 2.2); api.wind.z += dt * (.4 + api.whiteout * 4); FL.uWind.value.copy(api.wind); FL.uA.value = Math.min(1, api.snowA + api.whiteout); car.position.copy(carPos(api.carK)); fg.position.copy(summit); }
  };
  api.update(0, 0); api.setTime(.1); return api;
}
export { clamp, lerp, smooth, keyed, THREE };
