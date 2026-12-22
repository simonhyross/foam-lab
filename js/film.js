// The camera's film stock. Each room is shot in two layers: the far background gets a real lens blur,
// the subject is drawn sharp on top of it, then glow, tone mapping, colour grade and grain.
import * as THREE from "three";

export const BACK = 1, MIRROR = 2;          // layer 0 is the subject; MIRROR marks what the bar top reflects
export const toBack = o => { o.traverse(c => c.layers.set(BACK)); return o; };
export const mirrored = o => { o.traverse(c => c.layers.enable(MIRROR)); return o; };

const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; quadScene.add(quad);
const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const pass = (uniforms, frag, extra) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: "varying vec2 vUv;\n" + frag, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

export class Film {
  constructor(renderer) {
    this.r = renderer;
    renderer.toneMapping = THREE.NoToneMapping;          // done once, at the end
    renderer.shadowMap.autoUpdate = false;
    const half = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
    const type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const rt = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false, ...o });
    this.back = rt({ depthBuffer: true }); this.blur = rt(); this.mirror = rt({ depthBuffer: true });
    this.main = rt({ depthBuffer: true, samples: 4 });
    this.glow = Array.from({ length: 5 }, () => rt());
    this.low = false;
    this.size = new THREE.Vector2(1, 1);

    this.copyM = pass({ t: { value: null } }, `uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }`);
    // Round bokeh: a golden-angle spiral, with bright points weighted up so lamps open into discs.
    this.blurM = pass({ t: { value: this.back.texture }, r: { value: new THREE.Vector2() }, n: { value: 48 } }, `uniform sampler2D t; uniform vec2 r; uniform int n;
      void main(){ vec3 s = vec3(0.); float w = 0.;
        for (int i = 0; i < 48; i++) { if (i >= n) break; float k = sqrt((float(i)+.5)/float(n)), a = float(i)*2.39996323;
          vec3 c = min(texture2D(t, vUv + vec2(cos(a), sin(a))*k*r).rgb, vec3(24.)); float l = 1. + dot(c, vec3(.3,.5,.2))*1.5; s += c*l; w += l; }
        gl_FragColor = vec4(s/w, 1.); }`);
    this.downM = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first;
      void main(){ vec3 c = texture2D(t,vUv).rgb*4.; c += texture2D(t,vUv+px).rgb + texture2D(t,vUv-px).rgb + texture2D(t,vUv+vec2(px.x,-px.y)).rgb + texture2D(t,vUv+vec2(-px.x,px.y)).rgb; c /= 8.;
        if (first > .5) { c = min(c, vec3(30.)); float l = max(c.r,max(c.g,c.b)); c *= smoothstep(1., 3., l); }
        gl_FragColor = vec4(c,1.); }`);
    this.upM = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = vec3(0.); for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) c += texture2D(t, vUv + vec2(float(x),float(y))*px).rgb * (x==0?2.:1.)*(y==0?2.:1.); gl_FragColor = vec4(c/16.,1.); }`,
      { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.outU = { t: { value: this.main.texture }, g: { value: this.glow[0].texture }, time: { value: 0 }, res: { value: this.size }, exposure: { value: 1 }, bloom: { value: .5 }, vig: { value: .5 }, shadow: { value: new THREE.Color() }, sat: { value: 1 } };
    this.outM = pass(this.outU, `uniform sampler2D t,g; uniform float time,exposure,bloom,vig,sat; uniform vec2 res; uniform vec3 shadow;
      vec3 aces(vec3 c){ c *= 1./.6;
        const mat3 A = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        c = A*c; c = (c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(B*c,0.,1.); }
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){
        vec2 d = vUv-.5; float e = dot(d,d);
        vec2 ca = d*e*.0045;                                  // a whisper of fringing in the corners
        vec3 c = vec3(texture2D(t,vUv+ca).r, texture2D(t,vUv).g, texture2D(t,vUv-ca).b);
        c += texture2D(g,vUv).rgb*bloom;
        c *= exposure * mix(1., smoothstep(.95,.1,length(d*vec2(1.,.92))), vig);
        c = aces(c);
        float l = dot(c, vec3(.2126,.7152,.0722));
        c = mix(vec3(l), c, sat);
        c += shadow*(1.-smoothstep(0.,.35,l));
        gl_FragColor = vec4(pow(c, vec3(1./2.2)), 1.);
        gl_FragColor.rgb += (hash(vUv*res + fract(time)*91.7)-.5)*.022;
      }`);
  }

  resize(W, H, dpr) {
    const w = Math.round(W * dpr), h = Math.round(H * dpr), s = (rt, k) => rt.setSize(Math.max(2, Math.round(w / k)), Math.max(2, Math.round(h / k)));
    this.size.set(w, h);
    s(this.main, 1); s(this.back, 2); s(this.blur, 2); s(this.mirror, 3);
    this.glow.forEach((g, i) => s(g, 2 ** (i + 1)));
  }
  setLow() { if (this.low) return; this.low = true; this.blurM.uniforms.n.value = 20; this.main.samples = 2; this.main.dispose(); }

  #draw(material, target) { quad.material = material; this.r.setRenderTarget(target); this.r.render(quadScene, quadCam); }

  // room: { scene, camera, look: { blur, bloom, exposure, vig, shadow, sat }, mirrorCam? }
  render(room, t) {
    const { r } = this, { scene, camera, look } = room, bg = scene.background;
    r.autoClear = true;
    if (room.mirrorCam && !this.low) { scene.background = null; r.setRenderTarget(this.mirror); r.render(scene, room.mirrorCam); scene.background = bg; }
    camera.layers.set(BACK); r.setRenderTarget(this.back); r.render(scene, camera);
    this.blurM.uniforms.r.value.set(look.blur * this.size.y / this.size.x, look.blur); this.#draw(this.blurM, this.blur);

    this.copyM.uniforms.t.value = this.blur.texture; this.#draw(this.copyM, this.main);
    camera.layers.set(0); scene.background = null; r.autoClear = false; r.shadowMap.needsUpdate = true;
    r.clearDepth(); r.render(scene, camera);
    scene.background = bg; r.autoClear = true;

    let src = this.main;
    this.glow.forEach((g, i) => { const u = this.downM.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i ? 0 : 1; this.#draw(this.downM, g); src = g; });
    r.autoClear = false;
    for (let i = this.glow.length - 1; i > 0; i--) { const u = this.upM.uniforms, g = this.glow[i]; u.t.value = g.texture; u.px.value.set(1 / g.width, 1 / g.height); this.#draw(this.upM, this.glow[i - 1]); }
    r.autoClear = true;

    const o = this.outU; o.time.value = t; o.exposure.value = look.exposure; o.bloom.value = look.bloom; o.vig.value = look.vig; o.shadow.value.set(look.shadow); o.sat.value = look.sat;
    this.#draw(this.outM, null);
  }
}

// A camera reflected in the plane y = 0. Its picture comes out flipped left to right,
// so whatever samples it reads at (1 - x, y) of the screen.
export function mirrorCamera(cam, out) {
  out.position.copy(cam.position); out.position.y *= -1;
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements;
  _up.set(e[4], -e[5], e[6]); _fw.set(-e[8], e[9], -e[10]).add(out.position);
  out.up.copy(_up); out.lookAt(_fw);
  cam.updateProjectionMatrix();
  out.projectionMatrix.copy(cam.projectionMatrix); out.projectionMatrix.elements[8] *= -1;
  out.projectionMatrixInverse.copy(out.projectionMatrix).invert();
}
const _up = new THREE.Vector3(), _fw = new THREE.Vector3();
