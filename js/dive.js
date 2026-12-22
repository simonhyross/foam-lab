// Inside the beer: the SRM scale as a place. Darker beer really does swallow the light.
import * as THREE from "three";
import { srmColor, lightThrough } from "./beer.js";
import { toBack } from "./film.js";
import { frame } from "./frame.js";
import * as tex from "./textures.js";

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const R = (a, b) => a + Math.random() * (b - a);
const CEIL = 5.2, FLOOR = -7;

function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const { g, m, c } of parts) {
    const q = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m), p = q.attributes.position, n = q.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
function hopCone() {
  const leaf = new THREE.PlaneGeometry(1, 1, 6, 8), p = leaf.attributes.position;
  for (let i = 0; i < p.count; i++) {                       // a cupped, pointed scale hanging from y=0
    const u = p.getX(i) * 2, v = .5 - p.getY(i), w = Math.sin(Math.PI * Math.min(1, .16 + v * .84) ** .85) ** .8;
    p.setXYZ(i, u * w * .27, -v * .62, .1 * Math.sin(v * 2.6) - .13 * (u * w) ** 2);
  }
  leaf.computeVertexNormals();
  const parts = [], o = new THREE.Object3D(), N = 62;
  o.rotation.order = "YXZ";
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1), r = .4 * Math.sin(Math.PI * (.2 + .76 * f)) ** .8;
    o.position.set(0, 1 - f * 1.62, 0); o.rotation.set(-.42 + f * .3, i * 2.39996, 0); o.scale.setScalar(.72 + .5 * Math.sin(Math.PI * (.15 + f * .7)));
    o.updateMatrix(); o.position.add(new THREE.Vector3(Math.sin(i * 2.39996) * r, 0, Math.cos(i * 2.39996) * r)); o.updateMatrix();
    parts.push({ g: leaf, m: o.matrix.clone(), c: new THREE.Color().setHSL(.235 + R(-.015, .015), .55, .36 + f * .1 + R(-.03, .03)) });
  }
  parts.push({ g: new THREE.SphereGeometry(1, 14, 12), m: new THREE.Matrix4().makeScale(.4, .84, .4).setPosition(0, .1, 0), c: new THREE.Color("#5f7a24") });
  parts.push({ g: new THREE.CylinderGeometry(.03, .045, .6, 8), m: new THREE.Matrix4().makeTranslation(0, 1.25, 0), c: new THREE.Color("#6d8a2c") });
  return merge(parts);
}
function barley() {
  const body = new THREE.SphereGeometry(.5, 20, 16), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const k = 1 - .2 * Math.exp(-((a - 1.57) ** 2) * 9) + .035 * Math.cos(a * 9);
    p.setXYZ(i, x * k * .52, y * 1.25, z * k * .44);
  }
  body.computeVertexNormals();
  return merge([
    { g: body, m: new THREE.Matrix4(), c: new THREE.Color("#d9a04a") },
    { g: new THREE.ConeGeometry(.035, 1.5, 6), m: new THREE.Matrix4().makeRotationZ(-.08).setPosition(.05, 1.25, 0), c: new THREE.Color("#e6bd6c") }
  ]);
}

export class Dive {
  constructor(reduceMotion) {
    this.reduceMotion = reduceMotion;
    this.look = { blur: .006, bloom: .5, exposure: .92, vig: .45, shadow: "#000000", sat: 1.12 };
    const s = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, .1, 80);
    this.fit = { w: 6.4, h: 7.4 };
    this.srm = 4; this.shown = 4;
    this.fog = s.fog = new THREE.FogExp2("#f2a93b", .05);
    this.beer = new THREE.Color();
    this.c = { hi: new THREE.Color(), mid: new THREE.Color(), lo: new THREE.Color() };

    // backdrop: light falls in from the top and is absorbed on the way down
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { hi: { value: this.c.hi }, mid: { value: this.c.mid }, lo: { value: this.c.lo } },
      vertexShader: `varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 hi,mid,lo; varying vec3 p; void main(){ float y = normalize(p).y; vec3 c = mix(mid,hi,smoothstep(0.,.62,y)); c = mix(c,lo,smoothstep(.05,-.6,y)); gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`
    }));
    s.add(toBack(this.sky));

    // the underside of the head
    const m4 = new THREE.Matrix4(), N = 900;
    this.foamM = new THREE.MeshStandardMaterial({ color: "#fff3dc", roughness: .45, emissive: "#fff", emissiveIntensity: .25 });
    const foam = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 9), this.foamM, N);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * 17, r = Math.pow(Math.random(), 2.4) * .75 + .16;
      foam.setMatrixAt(i, m4.makeScale(r, r * .92, r).setPosition(Math.cos(a) * d, CEIL + r * .35 + R(0, .3), Math.sin(a) * d - 5));
    }
    const lid = new THREE.Mesh(new THREE.CircleGeometry(39, 48), this.foamM); lid.rotation.x = Math.PI / 2; lid.position.y = CEIL + .5;
    s.add(toBack(foam), toBack(lid));

    // shafts of light
    const shaftT = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 256; const g = c.getContext("2d"), im = g.createImageData(64, 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) { const a = Math.sin(x / 63 * Math.PI) ** 2 * (1 - y / 255) ** 1.4 * Math.min(1, y / 40); im.data.set([255, 255, 255, a * 255], (y * 64 + x) * 4); }
      g.putImageData(im, 0, 0); return new THREE.CanvasTexture(c); })();
    this.shaftM = new THREE.MeshBasicMaterial({ map: shaftT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.shafts = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(R(1.2, 3), 14), this.shaftM); m.position.set((i - 3) * 2.7 + R(-.6, .6), CEIL - 6.6, R(-10, -4)); m.rotation.z = -.2 + R(-.06, .06); m.userData.x = m.position.x; s.add(i % 3 ? toBack(m) : m); return m; });

    // hops and barley
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.DoubleSide });
    const hopG = hopCone(), barG = barley();
    const spots = [[-2.4, 1, -1.8, 1.15, 0], [2.5, -1.4, -.9, 1, 0], [3.8, 2, -5.5, 1.2, 0], [-4.8, -2.4, -6, 1.2, 0], [6.8, -1.4, -9, 1.3, 0]];
    for (let i = 0; i < 20; i++) spots.push([R(-6, 6), R(-4, 4), R(-9, .3), R(.34, .5), 1]);
    this.bits = spots.map(([x, y, z, k, b]) => {
      const m = new THREE.Mesh(b ? barG : hopG, this.solid); m.scale.setScalar(k); m.position.set(x, y, z); m.rotation.set(b ? R(0, 6) : R(-.7, .7), R(0, 6), b ? R(0, 6) : R(-1, 1));
      m.userData = { y, ph: R(0, 6), sp: R(.05, .16) * (Math.random() < .5 ? -1 : 1) }; s.add(z < -4 ? toBack(m) : m); return m;
    });

    // bubbles
    const B = this.N = 240;
    this.bubU = { uC: { value: new THREE.Color() }, uHi: { value: new THREE.Color() }, uFog: { value: .05 }, uFogC: { value: this.c.mid } };
    this.bub = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 13), new THREE.ShaderMaterial({
      uniforms: this.bubU, transparent: true, depthWrite: false,
      vertexShader: `varying vec3 n,v; varying float d; void main(){ vec4 w = modelViewMatrix*instanceMatrix*vec4(position,1.); n = normalize(normalMatrix*normalize(mat3(instanceMatrix)*normal)); v = normalize(-w.xyz); d = -w.z; gl_Position = projectionMatrix*w; }`,
      fragmentShader: `uniform vec3 uC,uHi,uFogC; uniform float uFog; varying vec3 n,v; varying float d; void main(){ vec3 N = normalize(n); float f = pow(1.-max(dot(N,normalize(v)),0.),2.2);
        float hi = smoothstep(.955,.985,dot(N,normalize(vec3(-.42,.62,.66)))), lo = smoothstep(.75,1.,dot(N,normalize(vec3(.4,-.65,.55))))*.35;
        vec3 c = mix(uC,uHi,clamp(f*1.1+hi+lo,0.,1.)); float fog = 1.-exp(-uFog*uFog*d*d);
        gl_FragColor = vec4(mix(c,uFogC,fog), clamp(.06+f*.8+hi+lo,0.,1.)*(1.-fog*.85));
        #include <colorspace_fragment>
      }`
    }), B);
    this.bub.frustumCulled = false; s.add(this.bub);
    this.b = Array.from({ length: B }, () => this.#bubble({}, true));

    this.sun = new THREE.DirectionalLight("#fff", 3); this.sun.position.set(-3, 9, 5);
    this.hemi = new THREE.HemisphereLight("#fff", "#432", 1.2);
    s.add(this.sun, this.hemi); this.sun.layers.enableAll(); this.hemi.layers.enableAll();
    this.#fizz();
    this.rush = 0; this.lean = { x: 0, y: 0 };
  }
  #bubble(b, any) { return Object.assign(b, { x: R(-7, 7), y: any ? R(FLOOR, CEIL) : FLOOR, z: R(-10, 3.2), r: Math.random() < .07 ? R(.2, .36) : R(.03, .14), ph: R(0, 6), s: 1 }); }
  // champagne-fine bubbles climbing in strings, far too many to be meshes
  #fizz() {
    const N = 1500, p = new Float32Array(N * 3), a = new Float32Array(N * 2), g = new THREE.BufferGeometry(), S = Array.from({ length: 46 }, () => [R(-8, 8), R(-11, 2.4), R(.05, .12)]);
    for (let i = 0; i < N; i++) { const q = S[i % 46], loose = i % 4 === 0; p.set([loose ? R(-8, 8) : q[0], Math.random(), loose ? R(-11, 3) : q[1]], i * 3); a.set([loose ? R(.4, 1.3) : R(.35, .7), loose ? R(.03, .09) : q[2]], i * 2); }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("a", new THREE.BufferAttribute(a, 2));
    this.fizzU = { t: { value: 0 }, px: { value: 1 }, c: this.bubU.uHi, f: this.bubU.uFog };
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.fizzU, transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 a; uniform float t,px,f; varying float k; void main(){ float y = fract(position.y+t*a.y); vec3 p = vec3(position.x + sin(y*19.+position.x*7.)*(.02+.1*y), -7.+y*12.1, position.z + cos(y*15.+position.x)*.05); vec4 m = modelViewMatrix*vec4(p,1.); k = exp(-f*f*m.z*m.z)*smoothstep(0.,.08,y); gl_Position = projectionMatrix*m; gl_PointSize = max(1.5, a.x*px*.06/-m.z); }`,
      fragmentShader: `uniform vec3 c; varying float k; void main(){ vec2 q = gl_PointCoord-.5; float d = length(q)*2.; if (d>1.) discard; gl_FragColor = vec4(c*1.3, k*(.2+.55*smoothstep(.6,.95,d)+.9*smoothstep(.45,.1,length(q-vec2(-.13,-.15))*2.))); }` }));
    m.frustumCulled = false; this.scene.add(m);
  }
  arrive() { this.rush = 1; }

  // pop the bubble nearest a click (sx, sy in pixels). Returns its size, or 0.
  pop(sx, sy, W, H) {
    let best = null, bd = 1e9;
    for (const b of this.b) {
      if (b.y > CEIL || b.s <= 0) continue;
      _v.set(b.x, b.y, b.z).project(this.camera); if (_v.z > 1) continue;
      const d = Math.hypot((_v.x * .5 + .5) * W - sx, (.5 - _v.y * .5) * H - sy);
      const reach = Math.max(26, b.r * H / 6);
      if (d < reach && d < bd) { bd = d; best = b; }
    }
    if (!best) return 0;
    const size = best.r;
    for (let i = 0; i < 9; i++) { const k = this.b[Math.random() * this.N | 0]; if (k !== best && k.r < .15) Object.assign(k, { x: best.x + R(-.25, .25), y: best.y + R(-.2, .3), z: best.z + R(-.2, .2), r: R(.02, .05) }); }
    this.#bubble(best);
    return size;
  }

  update(dt, t, pointer) {
    this.shown = damp(this.shown, this.srm, 6, dt);
    const s = this.shown, i = Math.floor(s), b = this.beer.set(srmColor(i)).lerp(_c.set(srmColor(Math.min(40, i + 1))), s - i).lerp(_c.set("#7a1f0c"), Math.max(0, s - 22) / 18 * .5);
    const warm = Math.max(0, 1 - s / 14); b.g *= 1 - .2 * warm; b.b *= 1 - .55 * warm;      // straw reads as lemon at full screen, so pull it toward honey
    const T = Math.pow(lightThrough(s), .32), dark = s / 40;       // eased a touch so stout is murky, not a black screen
    this.c.mid.copy(b).multiplyScalar(.42 + .75 * T); this.c.hi.copy(b).lerp(_c.set("#fff1cf"), .5 * T).multiplyScalar(.8 + 1.5 * T); this.c.lo.copy(b).multiplyScalar(.08 + .5 * T);
    this.fog.color.copy(this.c.mid); this.fog.density = .048 + dark * .05;
    this.sun.color.copy(b).lerp(_c.set("#fff"), .35 + .3 * T); this.sun.intensity = 1.8 + 2.6 * T; this.hemi.intensity = .8 + 1.3 * T; this.hemi.color.copy(b); this.hemi.groundColor.copy(this.c.lo);
    this.foamM.color.set(s > 28 ? "#e0c08c" : "#fff3dc"); this.foamM.emissive.copy(b); this.foamM.emissiveIntensity = .3 + .45 * T;
    this.shaftM.color.copy(this.c.hi); this.shaftM.opacity = .16 + .3 * T;
    this.bubU.uC.value.copy(this.c.mid).multiplyScalar(1.2); this.bubU.uHi.value.copy(b).lerp(_c.set("#fff6df"), .75).multiplyScalar(.45 + .75 * T); this.bubU.uFog.value = this.fog.density;

    const calm = this.reduceMotion ? .25 : 1;
    this.rush = damp(this.rush, 0, 1.3, dt); this.fizzT = (this.fizzT || 0) + dt * calm * (1 + this.rush * 5); this.fizzU.t.value = this.fizzT;
    this.b.forEach((q, k) => {
      q.y += (.35 + q.r * 3.2) * dt * calm * (1 + this.rush * 7);
      if (q.y > CEIL - q.r * .3) this.#bubble(q);
      _m.makeScale(q.r, q.r * (1 + .05 * Math.sin(t * 5 + q.ph)), q.r).setPosition(q.x + Math.sin(t * 1.3 + q.ph) * .1 * calm, q.y, q.z);
      this.bub.setMatrixAt(k, _m);
    });
    this.bub.instanceMatrix.needsUpdate = true;
    for (const m of this.bits) { const u = m.userData; m.position.y = u.y + Math.sin(t * .4 + u.ph) * .28 * calm; m.rotation.y += u.sp * dt * calm; m.rotation.x += u.sp * .3 * dt * calm; }
    this.shafts.forEach((m, k) => { m.position.x = m.userData.x + Math.sin(t * .22 + k) * .5 * calm; });

    const c = this.camera, d = Math.min(17, frame(c, this.fit));
    this.fog.density *= Math.min(1, 9 / d); this.bubU.uFog.value = this.fog.density;
    this.lean.x = damp(this.lean.x, this.reduceMotion ? 0 : pointer.x, 2.5, dt); this.lean.y = damp(this.lean.y, this.reduceMotion ? 0 : pointer.y, 2.5, dt);
    c.position.set(this.lean.x * 1.3, .2 + this.lean.y * .7 + this.rush * (this.reduceMotion ? 0 : 3), d);
    c.lookAt(this.lean.x * .3, .5, -2);
    this.sky.position.copy(c.position);
  }
}
const _v = new THREE.Vector3(), _c = new THREE.Color(), _m = new THREE.Matrix4();
