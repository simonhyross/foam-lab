// A 3D nonic pint. The beer surface is rebuilt every frame as a level plane cut through the glass,
// so it stays flat (plus a bit of slosh) however the glass is held.
import * as THREE from "three";
import { capacity } from "./game.js";

export const GH = 2.62;                       // inside height
const RIM_R = 0.72, BASE = 0.12;
const PROFILE = [[0, .5], [.35, .535], [1.1, .585], [1.65, .625], [1.9, .69], [2.05, .735], [2.2, .715], [2.36, .685], [GH, RIM_R]];
const curve = new THREE.CatmullRomCurve3(PROFILE.map(([y, r]) => new THREE.Vector3(r, y, 0)), false, "centripetal");
const PTS = curve.getPoints(72).map(p => new THREE.Vector2(p.x, p.y));

const N_LUT = 128, LUT = new Float32Array(N_LUT + 1);
for (let i = 0, j = 0; i <= N_LUT; i++) {
  const y = i / N_LUT * GH;
  while (j < PTS.length - 2 && PTS[j + 1].y < y) j++;
  const a = PTS[j], b = PTS[j + 1];
  LUT[i] = a.x + (b.x - a.x) * THREE.MathUtils.clamp((y - a.y) / (b.y - a.y), 0, 1);
}
export const radiusAt = y => {
  const f = THREE.MathUtils.clamp(y / GH, 0, 1) * N_LUT, i = Math.min(N_LUT - 1, f | 0);
  return LUT[i] + (LUT[i + 1] - LUT[i]) * (f - i);
};

const SEG = 72, RINGS = 9;
const UP = new THREE.Vector3(0, 1, 0);

// A disc that fills the glass at a given plane.
class Surface {
  constructor(material, uvScale = 1) {
    this.uvScale = uvScale;
    const g = this.geometry = new THREE.BufferGeometry(), idx = [];
    this.pos = new Float32Array((SEG * RINGS + 1) * 3);
    this.uv = new Float32Array((SEG * RINGS + 1) * 2);
    for (let s = 0; s < SEG; s++) {
      const t = (s + 1) % SEG;
      idx.push(0, 1 + s, 1 + t);
      for (let r = 0; r < RINGS - 1; r++) {
        const a = 1 + r * SEG;
        idx.push(a + s, a + SEG + s, a + SEG + t, a + s, a + SEG + t, a + t);
      }
    }
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }
  // c: height on the glass axis, n: plane normal (both in glass space), lift(f, x, z): bump along n
  update(c, n, lift) {
    const u = _u.set(1, 0, 0).addScaledVector(n, -n.x).normalize(), v = _v.crossVectors(u, n);
    const { pos, uv, uvScale } = this;
    const put = (i, x, y, z, h) => {
      pos[i * 3] = x + n.x * h; pos[i * 3 + 1] = y + n.y * h; pos[i * 3 + 2] = z + n.z * h;
      uv[i * 2] = x * uvScale + .5; uv[i * 2 + 1] = z * uvScale + .5;
    };
    put(0, 0, c, 0, lift(0, 0, 0));
    for (let s = 0; s < SEG; s++) {
      const a = -s / SEG * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const dx = u.x * ca + v.x * sa, dy = u.y * ca + v.y * sa, dz = u.z * ca + v.z * sa;
      let lo = 0, hi = 3.2;
      for (let k = 0; k < 13; k++) {
        const t = (lo + hi) / 2, y = c + dy * t, r = radiusAt(y) * .985;
        if (y >= 0 && y <= GH + .001 && (dx * t) ** 2 + (dz * t) ** 2 < r * r) lo = t; else hi = t;
      }
      for (let r = 0; r < RINGS; r++) {
        const f = 1 - Math.pow(1 - (r + 1) / RINGS, 1.5), t = lo * f;
        put(1 + r * SEG + s, dx * t, c + dy * t, dz * t, lift(f, dx * t, dz * t));
      }
    }
    this.geometry.attributes.position.needsUpdate = this.geometry.attributes.uv.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
const _u = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();

const NOISE = /* glsl */`
  float hash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float noise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
    return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

export class Pint {
  constructor(envCube, foamTex) {
    this.root = new THREE.Group();                 // pivot sits at the centre of the rim
    this.glass = new THREE.Group();                // glass space: y=0 is the inside bottom
    this.glass.position.y = -GH;
    this.root.add(this.glass);
    this.restY = GH + BASE;                        // root height when the glass stands on y=0
    this.slosh = { x: 0, z: 0, vx: 0, vz: 0 };
    this.prev = { tx: 0, tz: 0, x: 0 };
    this.lace = 0;
    this.time = 0;

    const U = this.uniforms = {
      uEnv: { value: envCube }, uFoamTex: { value: foamTex },
      uBeer: { value: new THREE.Color() }, uFoam: { value: new THREE.Color() }, uHaze: { value: 0 },
      uN: { value: new THREE.Vector3(0, 1, 0) }, uLiq: { value: 0 }, uTop: { value: 0 }, uLace: { value: 0 }, uTime: { value: 0 }
    };

    // Beer and foam seen through the side of the glass.
    this.body = new THREE.Mesh(
      new THREE.LatheGeometry([new THREE.Vector2(0.001, 0.02), ...PTS.map(p => new THREE.Vector2(p.x * .985, Math.max(.02, p.y)))], 96),
      new THREE.ShaderMaterial({
        uniforms: U, transparent: true,
        vertexShader: /* glsl */`varying vec3 vW, vN, vL; varying vec2 vUv;
          void main(){ vL = position; vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
        fragmentShader: /* glsl */`varying vec3 vW, vN, vL; varying vec2 vUv;
          uniform samplerCube uEnv; uniform sampler2D uFoamTex; uniform vec3 uBeer, uFoam, uN; uniform float uLiq, uTop, uLace, uHaze, uTime;
          ${NOISE}
          void main(){
            float dTop = dot(vL - vec3(0.,uTop,0.), uN), dLiq = dot(vL - vec3(0.,uLiq,0.), uN);
            vec3 N = normalize(vN), V = normalize(vW - cameraPosition);
            float nv = clamp(dot(-V,N),0.,1.);
            float light = .5 + .5*clamp(dot(N, normalize(vec3(-.45,.55,.7))),0.,1.);
            if (dTop > 0.) {                                  // lacing left on the empty glass
              if (vL.y > uLace) discard;
              float l = noise(vec3(vUv.x*38., vL.y*15., 1.)) * noise(vec3(vUv.x*230., vL.y*70., 4.));
              float a = smoothstep(.26,.5,l)*.55*smoothstep(uLace, uLace-.5, vL.y);
              if (a < .02) discard;
              gl_FragColor = vec4(uFoam*light, a);
            } else {
              float edge = dLiq + (noise(vec3(vL.xz*9., vL.y*9.+uTime*.15))-.5)*.05*smoothstep(0.,.1,uTop-uLiq);
              float isFoam = smoothstep(-.012,.012,edge);
              // Beer: look through it like the lens it is, then absorb light along the path.
              vec3 R = refract(V, N, 1./1.34);
              vec3 dir = reflect(-V, R);
              float path = clamp(dot(-N,R),0.,1.);
              float lod = 2.4 + uHaze*4.;
              vec3 seen = textureLod(uEnv, dir, lod).rgb;
              vec3 absorb = pow(max(uBeer, vec3(.0015)), vec3(.55 + 1.35*path));
              float up = clamp(vL.y/2.6,0.,1.);
              vec3 beer = seen*absorb*2.6 + absorb*(.42+.5*up)*light*(1.+uHaze*.5);
              beer += uBeer*pow(1.-nv,2.5)*.25;
              float tex = texture2D(uFoamTex, vec2(vUv.x*7., vL.y*1.5)).r;
              vec3 fo = uFoam*vec3(.94,.82,.64)*light*(.6+.5*tex);
              fo = mix(fo, fo*mix(vec3(1.),uBeer,.45), smoothstep(.16,0.,edge)*.55);
              gl_FragColor = vec4(mix(beer, fo, isFoam), 1.);
            }
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      }));
    this.body.renderOrder = 2;

    this.beerTop = new Surface(new THREE.MeshPhysicalMaterial({ roughness: .06, metalness: 0, transparent: true, opacity: .93 }));
    this.beerTop.mesh.renderOrder = 1;
    this.foamTop = new Surface(new THREE.MeshStandardMaterial({ roughness: .85, map: foamTex, bumpMap: foamTex, bumpScale: 1.4, envMapIntensity: .55, side: THREE.DoubleSide }), .62);
    this.foamTop.mesh.renderOrder = 1;
    this.foamTop.mesh.receiveShadow = true;

    // The glass itself: nearly invisible face-on, bright at the edges.
    const outer = PTS.map(p => new THREE.Vector2(p.x + .035, p.y));
    const shell = new THREE.LatheGeometry([
      new THREE.Vector2(.001, -BASE), new THREE.Vector2(.47, -BASE), new THREE.Vector2(.525, -BASE + .03), new THREE.Vector2(.535, 0),
      ...outer.slice(1), new THREE.Vector2(RIM_R + .03, GH + .02), new THREE.Vector2(RIM_R + .012, GH + .028), new THREE.Vector2(RIM_R, GH + .012)
    ], 96);
    const glassMat = side => {
      const m = new THREE.MeshPhysicalMaterial({ color: 0xeaf4ee, roughness: .04, metalness: 0, transparent: true, opacity: 1, side, depthWrite: false, envMapIntensity: 1.5 });
      m.onBeforeCompile = s => {
        s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `
          float fr = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.6);
          float spec = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
          diffuseColor.a = clamp(.035 + fr*.62 + smoothstep(.75, 2.2, spec)*.75, 0., .95);
          #include <opaque_fragment>`);
      };
      return m;
    };
    this.back = new THREE.Mesh(shell, glassMat(THREE.BackSide)); this.back.renderOrder = 0.5;
    this.front = new THREE.Mesh(shell, glassMat(THREE.FrontSide)); this.front.renderOrder = 5;
    this.front.castShadow = true;

    // rising bubbles, kept just inside the wall
    const NB = 150, bp = new Float32Array(NB * 3), bs = new Float32Array(NB * 2);
    for (let i = 0; i < NB; i++) { bp.set([Math.random() * Math.PI * 2, Math.random(), .82 + Math.random() * .14], i * 3); bs.set([.35 + Math.random() * .9, .05 + Math.random() * .1], i * 2); }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(bp, 3)); bg.setAttribute("aS", new THREE.BufferAttribute(bs, 2));
    this.bubbleU = { uN: U.uN, uLiq: U.uLiq, uRise: { value: 0 }, uPx: { value: 1 }, uCol: { value: new THREE.Color() } };
    this.bubbles = new THREE.Points(bg, new THREE.ShaderMaterial({
      uniforms: this.bubbleU, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: /* glsl */`attribute vec2 aS; uniform vec3 uN; uniform float uLiq,uRise,uPx; varying float vA;
        void main(){ float y = fract(position.y + uRise*aS.y*3.)*${GH.toFixed(2)};
          float r = mix(.5,.6,smoothstep(0.,1.6,y)) * position.z;
          float a = position.x + sin(uRise*2.+position.x*9.)*.02;
          vec3 p = vec3(cos(a)*r, y, sin(a)*r);
          vec4 mv = modelViewMatrix*vec4(p,1.);
          vec3 n = normalize(normalMatrix*vec3(cos(a),0.,sin(a)));
          vA = step(dot(p-vec3(0.,uLiq,0.),uN), -.02) * smoothstep(.05,.4,dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix*mv; gl_PointSize = aS.x*uPx*.042/-mv.z; }`,
      fragmentShader: /* glsl */`uniform vec3 uCol; varying float vA;
        void main(){ vec2 q = gl_PointCoord-.5; float d = length(q)*2.; if(d>1.||vA<.01) discard;
          float ring = smoothstep(.55,.9,d)*smoothstep(1.,.92,d), hi = smoothstep(.35,.0,length(q-vec2(-.14,-.16))*2.);
          gl_FragColor = vec4(uCol, vA*(ring*.5+hi*.9+.08));
          #include <colorspace_fragment>
        }`
    }));
    this.bubbles.frustumCulled = false; this.bubbles.renderOrder = 3;

    this.glass.add(this.body, this.beerTop.mesh, this.foamTop.mesh, this.back, this.front, this.bubbles);
  }

  setStyle(s, hex) {
    this.style = s;
    this.uniforms.uBeer.value.set(hex);
    this.uniforms.uFoam.value.set(s.foam);
    this.uniforms.uHaze.value = s.haze || 0;
    this.beerTop.mesh.material.color.set(hex);
    this.foamTop.mesh.material.color.set(s.foam);
    this.bubbleU.uCol.value.set(s.srm > 28 ? "#c89a5e" : "#fff6dc");
    this.lace = 0;
  }

  // liquid, foam: fractions of glass height. hit: is beer landing on the surface right now?
  update(dt, liquid, foam, hit = false) {
    this.time += dt;
    const r = this.root, k = this.slosh, p = this.prev;
    // slosh: a damped spring kicked by tilting and sliding the glass
    const kick = 1.1, damp = foam > .04 ? 7 : 3.2;
    k.vx += (-95 * k.x - damp * k.vx) * dt + (r.rotation.z - p.tz) * kick - THREE.MathUtils.clamp((r.position.x - p.x) * .55, -.5, .5);
    k.vz += (-95 * k.z - damp * k.vz) * dt - (r.rotation.x - p.tx) * kick;
    k.x = THREE.MathUtils.clamp(k.x + k.vx * dt, -.28, .28); k.z = THREE.MathUtils.clamp(k.z + k.vz * dt, -.28, .28);
    p.tz = r.rotation.z; p.tx = r.rotation.x; p.x = r.position.x;

    const n = _n.set(k.x, 1, k.z).normalize().applyQuaternion(_q.copy(r.quaternion).invert());
    const total = liquid + foam;
    const liqY = liquid * GH, topY = total * GH;
    const U = this.uniforms;
    U.uN.value.copy(n); U.uLiq.value = liqY; U.uTop.value = topY; U.uTime.value = this.time;
    this.lace = Math.max(this.lace, foam > .02 ? topY : 0);
    U.uLace.value = this.lace;

    const has = total > .004, hasFoam = foam > .004;
    this.body.visible = has || this.lace > 0;
    this.beerTop.mesh.visible = has && !hasFoam;
    this.foamTop.mesh.visible = hasFoam;
    this.bubbles.visible = liquid > .02;
    const t = this.time, dimple = hit ? 1 : 0;
    if (hasFoam) {
      const dome = Math.min(.17, foam * 1.1);
      this.foamTop.update(topY, n, (f, x, z) => {
        const bump = Math.sin(x * 9 + 1.3) * Math.sin(z * 8 + .4) * .016 + Math.sin(x * 17 - z * 13) * .008;
        return (dome * (1 - f ** 4) + bump * (1 - f * f)) - dimple * .07 * Math.exp(-(x * x + z * z) * 60) * (1 + .4 * Math.sin(t * 30));
      });
    } else if (has) {
      this.beerTop.update(topY, n, (f, x, z) => dimple * .02 * Math.sin(Math.hypot(x, z) * 38 - t * 22) * (1 - f));
    }
    this.bubbleU.uRise.value += dt * (this.style?.sinks ? -.5 : 1);
  }

  // Tip the glass far enough and beer has to leave. Returns the level that still fits.
  static radius(y) { return radiusAt(y); }
  static fits(angle) { return angle >= 1.45 ? 0 : Math.max(0, capacity(angle)); }

  // World height where a stream falling straight down through the rim centre lands.
  streamEnd(total) {
    this.root.updateWorldMatrix(true, false);
    _q.copy(this.root.quaternion).invert();
    let y = 0;
    for (; y > -GH - .2; y -= .025) {
      _p.set(0, y, 0).applyQuaternion(_q); _p.y += GH;
      if (_p.y <= 0 || Math.hypot(_p.x, _p.z) > radiusAt(_p.y) * .97) break;
      if ((_p.y - total * GH) * this.uniforms.uN.value.y + _p.x * this.uniforms.uN.value.x + _p.z * this.uniforms.uN.value.z < 0) break;
    }
    return y;
  }
  // lowest point of the rim, in root's parent space
  lip(out) {
    _e.copy(this.root.rotation);
    out.set(-RIM_R - .03, 0, 0).applyEuler(_e).add(this.root.position);
    return out;
  }
}
