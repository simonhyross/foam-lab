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
  constructor(envCube, foamTex, dropTex) {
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
      uN: { value: new THREE.Vector3(0, 1, 0) }, uLiq: { value: 0 }, uTop: { value: 0 }, uLace: { value: 0 }, uTime: { value: 0 },
      uDrops: { value: dropTex }, uCold: { value: .3 }, uBack: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }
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
              vec3 absorb = pow(max(uBeer, vec3(.0015)), vec3(.5 + 1.7*path));
              float up = clamp(vL.y/2.6,0.,1.);
              // light from the lamp side is focused into a bright band on the far side, as a glass of liquid does
              float side = dot(N, normalize(cross(vec3(0.,1.,0.), -V)));
              float focus = exp(-pow((side-.42)*3.4,2.))*.9 + exp(-pow((side+.78)*7.,2.))*.35;
              vec3 beer = seen*absorb*3.2 + absorb*(.16+.42*up)*(1.+uHaze*.7) + absorb*uBeer*focus*(.55+.75*up);
              beer *= mix(.72, 1., smoothstep(0.,.5,vL.y));
              beer += uBeer*uBeer*pow(1.-nv,3.)*.3;
              float tex = texture2D(uFoamTex, vec2(vUv.x*9., vL.y*2.1)).r, fine = texture2D(uFoamTex, vec2(vUv.x*23.+.3, vL.y*5.3)).r;
              tex = mix(fine, tex, .35 + .65*exp(-abs(edge)*9.));
              vec3 fo = uFoam*vec3(1.06,.9,.69)*(.42+.7*light)*(.5+.62*tex);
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
    this.foamTop = new Surface(new THREE.MeshStandardMaterial({ roughness: .85, map: foamTex, bumpMap: foamTex, bumpScale: 2.6, envMapIntensity: .4, side: THREE.DoubleSide }), .62);
    this.foamTop.mesh.renderOrder = 1;
    this.foamTop.mesh.receiveShadow = true;

    // The glass itself: nearly invisible face-on, bright at the edges.
    const outer = PTS.map(p => new THREE.Vector2(p.x + .035, p.y));
    const shell = new THREE.LatheGeometry([
      new THREE.Vector2(.001, -BASE), new THREE.Vector2(.47, -BASE), new THREE.Vector2(.525, -BASE + .03), new THREE.Vector2(.535, 0),
      ...outer.slice(1), new THREE.Vector2(RIM_R + .03, GH + .02), new THREE.Vector2(RIM_R + .012, GH + .028), new THREE.Vector2(RIM_R, GH + .012)
    ], 96);
    const vert = /* glsl */`varying vec3 vW, vN, vL, vV; varying vec2 vUv;
      void main(){ vL = position; vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); vV = normalMatrix*normal; gl_Position = projectionMatrix*viewMatrix*w; }`;
    const over = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };   // premultiplied
    // Far wall of the glass: bends the blurred room behind it.
    this.back = new THREE.Mesh(shell, new THREE.ShaderMaterial({ ...over, side: THREE.BackSide, uniforms: U, vertexShader: vert, fragmentShader: /* glsl */`
      varying vec3 vW, vN, vL, vV; uniform sampler2D uBack; uniform samplerCube uEnv; uniform vec2 uRes;
      void main(){ vec3 N = -normalize(vN), V = normalize(vW-cameraPosition); float e = 1.-abs(dot(N,V));
        vec2 uv = gl_FragCoord.xy/uRes, n = normalize(vV).xy;
        vec3 bent = texture2D(uBack, clamp(uv + n*(.015+.09*e*e), .002, .998)).rgb;
        vec3 glint = textureLod(uEnv, reflect(V,N), 1.).rgb;
        float a = smoothstep(.0,.75,e)*.85;
        gl_FragColor = vec4(bent*vec3(.86,.95,.9)*a + glint*(.05+.5*pow(e,4.)), a); }` }));
    this.back.renderOrder = 0.5;
    // Near wall: studio strip lights, edge reflections, condensation.
    this.front = new THREE.Mesh(shell, new THREE.ShaderMaterial({ ...over, uniforms: U, vertexShader: vert, fragmentShader: /* glsl */`
      varying vec3 vW, vN, vL, vV; varying vec2 vUv; uniform samplerCube uEnv; uniform sampler2D uDrops; uniform vec3 uBeer, uFoam, uN; uniform float uLiq, uTop, uCold;
      float strip(vec3 R, float at, float w, float lo, float hi){ float a = atan(R.x, R.z); return smoothstep(w, w*.55, abs(a-at)) * smoothstep(lo, lo+.12, R.y) * smoothstep(hi, hi-.12, R.y); }
      vec3 lit(vec3 V, vec3 N, float lod){ vec3 R = reflect(V,N); return textureLod(uEnv,R,lod).rgb + vec3(1.,.93,.82)*(strip(R,-1.02,.2,-.5,.62)*2.4 + strip(R,1.25,.07,-.6,.5)*1.5); }
      void main(){
        vec3 N = normalize(vN), V = normalize(vW-cameraPosition); float nv = clamp(-dot(N,V),0.,1.), e = 1.-nv;
        float F = .045 + .9*pow(e,4.2);
        vec3 R = reflect(V,N), c = lit(V,N,1.)*F;
        c += vec3(1.,.95,.88)*(strip(R,-1.02,.13,-.42,.55)*.55 + strip(R,1.3,.05,-.5,.4)*.3)*smoothstep(0.,.3,vL.y);
        c += vec3(1.,.96,.88)*smoothstep(2.6,2.635,vL.y)*(.25+.5*pow(max(N.y,0.),2.));
        float a = F*.55 + .5*smoothstep(.86,1.,e);
        c += vec3(.55,.75,.66)*smoothstep(.78,1.,e)*.035;
        if (vL.y < 0.) { c += uBeer*(.1+.5*pow(e,2.))*step(.01,uTop)*.5; a += .08; }                  // light collects in the heavy base
        // droplets
        vec4 d = texture2D(uDrops, vUv); vec2 dn = d.rg*2.-1.;
        float cold = uCold*mix(.35, 1., smoothstep(uTop+.25, uTop-.35, vL.y))*smoothstep(2.62,2.3,vL.y);
        float m = smoothstep(.12,.4,d.b)*step(d.a, cold)*smoothstep(0.,.06,vL.y);
        if (m > .01) {
          vec3 T = normalize(vec3(vN.z,0.,-vN.x)), B = normalize(cross(N,T)); if (B.y < 0.) B = -B;
          vec3 Nd = normalize(N + T*dn.x*.95 + B*dn.y*.95);
          float dl = dot(vL-vec3(0.,uLiq,0.),uN), dt = dot(vL-vec3(0.,uTop,0.),uN);
          vec3 tint = dt > 0. ? vec3(.05,.09,.07) : dl > 0. ? uFoam*.5 : uBeer*.75;
          vec3 w = tint*mix(1.75,.28,smoothstep(-.75,.7,dn.y));                                       // a droplet shows the room upside down
          float s = pow(max(dot(reflect(V,Nd), normalize(vec3(-.5,.62,.6))),0.), 60.);
          w += vec3(1.,.95,.86)*(s*3.2 + .1*pow(1.-max(-dot(Nd,V),0.),3.));
          float k = m*mix(.55,.9,1.-d.b);
          c = mix(c, w, k); a = mix(a, 1., k);
        }
        gl_FragColor = vec4(c, clamp(a,0.,1.)); }` }));
    this.front.renderOrder = 5;
    this.shade = new THREE.Mesh(shell, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); this.shade.castShadow = true;

    // rising bubbles, kept just inside the wall
    const NB = 620, SITES = 26, site = Array.from({ length: SITES }, () => [Math.random() * 6.283, .55 + Math.random() * .42, .07 + Math.random() * .08]), bp = new Float32Array(NB * 3), bs = new Float32Array(NB * 2);
    for (let i = 0; i < NB; i++) {                         // most bubbles climb in fine strings from a few rough spots in the glass
      const free = i % 5 === 0, q = site[i % SITES];
      bp.set(free ? [Math.random() * 6.283, Math.random(), .5 + Math.random() * .46] : [q[0], Math.random(), q[1]], i * 3);
      bs.set([free ? .2 + Math.random() ** 3 * .75 : .16 + Math.random() * .16, free ? .05 + Math.random() * .1 : q[2]], i * 2);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(bp, 3)); bg.setAttribute("aS", new THREE.BufferAttribute(bs, 2));
    this.bubbleU = { uN: U.uN, uLiq: U.uLiq, uRise: { value: 0 }, uPx: { value: 1 }, uCol: { value: new THREE.Color() } };
    this.bubbles = new THREE.Points(bg, new THREE.ShaderMaterial({
      uniforms: this.bubbleU, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: /* glsl */`attribute vec2 aS; uniform vec3 uN; uniform float uLiq,uRise,uPx; varying float vA;
        void main(){ float y = fract(position.y + uRise*aS.y*3.)*${GH.toFixed(2)};
          float r = mix(.5,.6,smoothstep(0.,1.6,y)) * position.z;
          float a = position.x + sin(uRise*2.+position.y*21.+position.x*9.)*(.012+.03*y/2.6);
          vec3 p = vec3(cos(a)*r, y, sin(a)*r);
          vec4 mv = modelViewMatrix*vec4(p,1.);
          vec3 n = normalize(normalMatrix*vec3(cos(a),0.,sin(a)));
          vA = step(dot(p-vec3(0.,uLiq,0.),uN), -.02) * smoothstep(-.1,.5,dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix*mv; gl_PointSize = max(1.6, aS.x*(.75+.4*y/2.6)*uPx*.042/-mv.z); }`,
      fragmentShader: /* glsl */`uniform vec3 uCol; varying float vA;
        void main(){ vec2 q = gl_PointCoord-.5; float d = length(q)*2.; if(d>1.||vA<.01) discard;
          float ring = smoothstep(.55,.9,d)*smoothstep(1.,.92,d), hi = smoothstep(.35,.0,length(q-vec2(-.14,-.16))*2.);
          gl_FragColor = vec4(uCol, vA*(ring*.4+hi*.8+.12));
          #include <colorspace_fragment>
        }`
    }));
    this.bubbles.frustumCulled = false; this.bubbles.renderOrder = 3;

    this.glass.add(this.body, this.beerTop.mesh, this.foamTop.mesh, this.back, this.front, this.shade, this.bubbles);
  }

  setStyle(s, hex) {
    this.style = s;
    this.uniforms.uBeer.value.set(hex);
    this.uniforms.uFoam.value.set(s.foam);
    this.uniforms.uHaze.value = s.haze || 0;
    this.beerTop.mesh.material.color.set(hex);
    this.foamTop.mesh.material.color.set(s.foam);
    this.bubbleU.uCol.value.set(s.srm > 28 ? "#c89a5e" : "#fff6dc");
    this.lace = 0; this.cold = .3;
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
    this.cold = Math.min(1, (this.cold ?? .3) + dt * (.02 + .11 * Math.min(1, liquid * 2))); U.uCold.value = this.cold;   // cold beer, warm room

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
