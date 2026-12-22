// The bar: tiles, taps, bottles, lamps, and the pour itself.
import * as THREE from "three";
import { STYLES, srmColor } from "./beer.js";
import { FILL_LINE, GLASS_CM } from "./game.js";
import { GH, Pint } from "./pint.js";
import { BACK, MIRROR, mirrorCamera, mirrored, toBack } from "./film.js";
import { frame } from "./frame.js";
import * as tex from "./textures.js";

const GAP = 2.1, NOZ_Y = GH + .12 + .46;
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Bar {
  constructor(renderer, film, reduceMotion) {
    this.reduceMotion = reduceMotion; this.film = film;
    this.look = { blur: .0085, bloom: .34, exposure: 1, vig: .85, shadow: "#02100c", sat: 1.06 };
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color("#04120d");
    scene.fog = new THREE.Fog("#04120d", 11, 26);
    this.camera = new THREE.PerspectiveCamera(27, 1, .1, 60);
    this.target = new THREE.Vector3(0, 2, 0);
    this.mirrorCam = new THREE.PerspectiveCamera(); this.mirrorCam.layers.set(MIRROR);
    this.fit = { w: 3.5, h: 5.15, y: 2.32 };           // what must stay in frame around the glass
    this.styles = [...STYLES, null];                  // last tap is the guest line
    this.active = 0;
    this.intro = reduceMotion ? 1 : 0;
    this.tipsy = 0;

    this.#room(); this.#taps();
    // Photograph the finished room once: the beer refracts it, the brass and glass reflect it.
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    scene.environment = this.#studio(renderer);
    const cube = new THREE.CubeCamera(.9, 40, rt); cube.position.set(0, 1.7, .2); cube.children.forEach(c => c.layers.enableAll());
    scene.add(cube); cube.update(renderer, scene); scene.remove(cube);

    this.pint = new Pint(rt.texture, tex.foam(), tex.droplets());
    this.pint.uniforms.uBack.value = film.blur.texture; this.pint.uniforms.uRes.value = film.size;
    mirrored(this.pint.root);
    scene.add(this.pint.root);
    this.#marks(); this.#fluids(); this.#air();
    scene.traverse(o => { if (o.isLight) o.layers.enableAll(); });
    this.selectTap(0, true);
  }

  #studio(renderer) {
    const s = new THREE.Scene(), box = (w, h, d, x, y, z, c, k) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
      m.position.set(x, y, z); s.add(m);
    };
    s.background = new THREE.Color("#0b1f18").multiplyScalar(.7);
    box(10, .1, 10, 0, -4, 0, "#3a1c0b", .8);
    box(2.2, .2, 2.2, -3, 4, 2, "#ffcf8f", 14); box(2.2, .2, 2.2, 3, 4, 1, "#ffcf8f", 14);
    box(.4, 4, .4, -5, 1, 3, "#ffe7c4", 9); box(.3, 3.4, .3, 5, 1, 2.5, "#ffd9a4", 7);
    box(7, .3, .2, 0, .4, -5, "#ffb455", 5);
    const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .03).texture;
    p.dispose();
    return t;
  }

  #room() {
    const s = this.scene, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    // --- glazed wall tiles, each set a hair crooked so they catch the light differently
    const W = .74, H = .37, cols = 60, rows = 25;
    const shape = new THREE.Shape([[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([x, y]) => new THREE.Vector2(x * (W - .05), y * (H - .05))));
    const tileG = new THREE.ExtrudeGeometry(shape, { depth: .04, bevelEnabled: true, bevelSize: .018, bevelThickness: .02, bevelSegments: 2 });
    const tiles = new THREE.InstancedMesh(tileG, new THREE.MeshStandardMaterial({ roughness: .16, metalness: .05, envMapIntensity: .75 }), cols * rows);
    let i = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const j = () => (Math.random() - .5) * .035;
      m4.compose(new THREE.Vector3((c - cols / 2 + (r % 2 ? .5 : 0)) * W, -1.2 + r * H, -4.4), q.setFromEuler(e.set(j(), j(), j() * .2)), new THREE.Vector3(1, 1, 1));
      tiles.setMatrixAt(i, m4);
      const band = r === 18 || r === 20;
      col.setHSL(band ? .11 : .42 + Math.random() * .025, band ? .5 : .58, (band ? .2 : .034) + Math.random() * .02);
      tiles.setColorAt(i++, col);
    }
    const grout = new THREE.Mesh(new THREE.PlaneGeometry(48, 12), new THREE.MeshStandardMaterial({ color: "#0b1a14", roughness: .95 }));
    grout.position.set(0, 3, -4.38);
    s.add(toBack(tiles), toBack(grout));

    // --- bar top
    const w = tex.wood({ base: "#4a2612", light: "150,84,40", planks: 4, repeat: [3.4, 1] });
    const top = new THREE.Mesh(new THREE.BoxGeometry(48, .3, 7), new THREE.MeshPhysicalMaterial({ map: w, bumpMap: w, bumpScale: .6, roughness: .42, clearcoat: .5, clearcoatRoughness: .22, envMapIntensity: .5 }));
    // polished: the mirror camera's picture is laid over the grain, stronger at a glance and softer further from the glass
    top.material.onBeforeCompile = sh => {
      sh.uniforms.uMir = { value: this.film.mirror.texture }; sh.uniforms.uRes = { value: this.film.size }; sh.uniforms.uMirOn = this.mirOn = { value: 1 };
      sh.fragmentShader = "uniform sampler2D uMir; uniform vec2 uRes; uniform float uMirOn;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", `
        vec2 muv = gl_FragCoord.xy/uRes; muv.x = 1.-muv.x; muv += normal.xy*.012;
        vec3 mir = vec3(0.); float mw = 0.;
        for (int i=-4;i<=4;i++) for (int j=-1;j<=1;j++) { float g = exp(-float(i*i)*.1-float(j*j)*.6); mir += min(texture2D(uMir, muv + vec2(float(j)*.0018, float(i)*.0052)).rgb, vec3(6.))*g; mw += g; }
        float gr = pow(1.-clamp(dot(normalize(vViewPosition), normal),0.,1.), 2.2);
        outgoingLight += mir/mw*(.12+1.25*gr)*(.6+1.2*diffuseColor.r)*uMirOn;
        #include <opaque_fragment>`);
    };
    top.position.set(0, -.15, 1.9); top.receiveShadow = true;
    const matTex = tex.badge("Foam", "#7d2410", "#f3e2c4");
    this.coaster = new THREE.Mesh(new THREE.CylinderGeometry(.86, .86, .035, 64), [new THREE.MeshStandardMaterial({ color: "#d9c49c" }), new THREE.MeshStandardMaterial({ map: matTex, roughness: .9 }), new THREE.MeshStandardMaterial({ color: "#d9c49c" })]);
    this.coaster.rotation.y = Math.PI / 2; this.coaster.position.y = .018; this.coaster.receiveShadow = true;
    s.add(top, this.coaster);

    // --- back shelves with lit bottles
    const shelfM = new THREE.MeshStandardMaterial({ map: tex.wood({ planks: 1, repeat: [3, 1], h: 128 }), roughness: .5 });
    const prof = [[0, 0], [.17, 0], [.19, .03], [.19, .62], [.17, .74], [.08, .9], [.065, 1.12], [.08, 1.13], [.08, 1.18], [0, 1.18]].map(p => new THREE.Vector2(...p));
    const bottleG = new THREE.LatheGeometry(prof, 20);
    const labelG = new THREE.CylinderGeometry(.194, .194, .3, 20, 1, true, -1.2, 2.4);
    const per = 58, bottles = new THREE.InstancedMesh(bottleG, new THREE.MeshPhysicalMaterial({ roughness: .08, envMapIntensity: 1.6, emissive: "#ffffff", emissiveIntensity: 0 }), per * 2);
    const labels = new THREE.InstancedMesh(labelG, new THREE.MeshStandardMaterial({ roughness: .8 }), per * 2);
    const glass = ["#6b2b08", "#7d3a0a", "#174a22", "#8f5a12", "#3a1606", "#1c5a3a"], paper = ["#f3e2bd", "#c9502a", "#e8b44a", "#f6efdf", "#27685a"];
    for (let k = 0; k < per * 2; k++) {
      const row = k < per ? 0 : 1, x = (k % per - per / 2 + .5) * .52 + (Math.random() - .5) * .1, sy = .82 + Math.random() * .32;
      const y = row ? 3.02 : 1.12;
      m4.compose(new THREE.Vector3(x, y, -3.95), q.setFromEuler(e.set(0, Math.random() - .5, 0)), new THREE.Vector3(1, sy, 1));
      bottles.setMatrixAt(k, m4); bottles.setColorAt(k, col.set(glass[Math.random() * glass.length | 0]).multiplyScalar(.62));
      m4.compose(new THREE.Vector3(x, y + .36 * sy, -3.95), q, new THREE.Vector3(1, sy, 1));
      labels.setMatrixAt(k, m4); labels.setColorAt(k, col.set(paper[Math.random() * paper.length | 0]).multiplyScalar(.42));
    }
    s.add(mirrored(toBack(bottles)), mirrored(toBack(labels)));
    const glow = this.glowTex = tex.glow(), warm = tex.glow("255,160,60");
    for (const y of [1.06, 2.96]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(31, .1, .62), shelfM); b.position.set(0, y, -3.95);
      const led = new THREE.Mesh(new THREE.BoxGeometry(31, .05, .03), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff9f45").multiplyScalar(1.5) })); led.position.set(0, y - .06, -3.63);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(38, 2.4), new THREE.MeshBasicMaterial({ map: warm, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false })); halo.position.set(0, y + .45, -4.28);
      s.add(toBack(b), mirrored(toBack(led)), toBack(halo));
    }
    // --- neon
    const sign = this.neon = new THREE.Mesh(new THREE.PlaneGeometry(3, .94), new THREE.MeshBasicMaterial({ map: tex.neon("Happy Hour", "#ff5a36"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, color: new THREE.Color(1, 1, 1).multiplyScalar(1.9) }));
    sign.position.set(-8.95, .43, -4.2);
    const sign2 = sign.clone(); sign2.position.x = 8.95; s.add(mirrored(sign), mirrored(sign2));   // one for each end of the bar
    this.neonLight = new THREE.PointLight("#ff5a36", 3, 5, 1.8); this.neonLight.position.set(-8.95, 1.5, -2.4); s.add(this.neonLight);

    // --- pendant lamps
    const shade = new THREE.LatheGeometry([[.1, .5], [.14, .46], [.2, .36], [.52, .06], [.56, 0]].map(p => new THREE.Vector2(...p)), 40);
    const coneG = new THREE.CylinderGeometry(.5, 2.1, 3.7, 40, 1, true), beamM = tex.beam("#ffc98a", .16);
    const enamel = new THREE.MeshStandardMaterial({ color: "#0f5a41", roughness: .22, side: THREE.BackSide }), inner = new THREE.MeshStandardMaterial({ color: "#d8cfb8", roughness: .5 });
    for (const x of [-6.6, -2.5, 2.5, 6.6]) {
      const g = new THREE.Group();
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.13, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd9a0").multiplyScalar(26) })); bulb.position.y = .06;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 4), new THREE.MeshBasicMaterial({ color: "#050505" })); cord.position.y = 2.5;
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .75 })); h.scale.setScalar(2.3); h.position.y = .02;
      const beam = new THREE.Mesh(coneG, beamM); beam.position.y = -1.75;
      g.add(beam, new THREE.Mesh(shade, enamel), new THREE.Mesh(shade, inner), bulb, cord, h); g.position.set(x, 5.5, -2.2); s.add(mirrored(toBack(g)));
      const l = new THREE.PointLight("#ffc27a", 8, 9, 1.9); l.position.set(x, 5.3, -2.1); s.add(l);
    }
    // --- lights on the glass
    s.add(new THREE.HemisphereLight("#ffe6c0", "#0c2a20", .28));
    const key = this.key = new THREE.SpotLight("#ffd9a6", 88, 18, .42, .7, 1.8);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0006; key.shadow.radius = 5; key.shadow.camera.near = 3; key.shadow.camera.far = 16;
    s.add(key, key.target);
    // --- dust and far-off fairy lights, out of focus
    const N = 64, sp = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) sp.set([(k / N - .5) * 34, 6.05 - Math.abs(Math.sin(k / N * Math.PI * 7)) * .55, -3.6], k * 3);
    const fairy = new THREE.InstancedMesh(new THREE.SphereGeometry(.032, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb45e").multiplyScalar(34) }), N);
    for (let k = 0; k < N; k++) fairy.setMatrixAt(k, m4.makeTranslation(sp[k * 3], sp[k * 3 + 1], sp[k * 3 + 2]));
    s.add(toBack(fairy));
  }

  #taps() {
    const scene = this.scene, s = { add: (...o) => o.forEach(x => scene.add(mirrored(x))) }, brass = new THREE.MeshStandardMaterial({ color: "#d9a441", metalness: 1, roughness: .16, envMapIntensity: 1.15 });
    const cyl = (r1, r2, h, seg = 28) => new THREE.CylinderGeometry(r1, r2, h, seg);
    const add = (g, m, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; return o; };
    const n = this.styles.length, span = (n - 1) * GAP, railY = NOZ_Y + .62, railZ = -1.35;
    s.add(add(cyl(.17, .17, span + 2.9), brass, 0, railY, railZ, 0, Math.PI / 2));
    for (const x of [-span / 2 - GAP / 2 - .4, span / 2 + GAP / 2 + .4]) {
      s.add(add(cyl(.15, .15, railY), brass, x, railY / 2, railZ), add(cyl(.3, .38, .16), brass, x, .08, railZ), add(new THREE.SphereGeometry(.24, 28, 20), brass, x, railY, railZ));
    }
    const handleG = new THREE.LatheGeometry([[0, 0], [.07, 0], [.075, .08], [.06, .14], [.11, .5], [.145, .85], [.13, 1.02], [.07, 1.1], [0, 1.12]].map(p => new THREE.Vector2(...p)), 28);
    this.taps = this.styles.map((st, i) => {
      const g = new THREE.Group(); g.position.x = (i - (n - 1) / 2) * GAP;
      g.add(add(cyl(.24, .24, .2), brass, 0, railY, railZ + .2, Math.PI / 2));
      g.add(add(cyl(.095, .11, 1.0), brass, 0, railY, railZ + .75, Math.PI / 2));
      g.add(add(new THREE.SphereGeometry(.155, 28, 20), brass, 0, railY, 0));
      g.add(add(cyl(.1, .075, .62), brass, 0, NOZ_Y + .31, 0));
      g.add(add(cyl(.09, .09, .05), brass, 0, NOZ_Y + .025, 0));
      const handle = new THREE.Group(); handle.position.set(0, railY + .1, 0);
      handle.add(add(cyl(.05, .06, .2), brass, 0, .08, 0));
      const mat = new THREE.MeshPhysicalMaterial({ roughness: .25, clearcoat: 1, clearcoatRoughness: .1 });
      const lever = add(handleG, mat, 0, .15, 0); lever.scale.y = .8; handle.add(lever); g.add(handle);
      const badge = new THREE.Mesh(new THREE.CircleGeometry(.235, 48), new THREE.MeshStandardMaterial({ roughness: .4 }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.24, .025, 12, 48), brass);
      badge.position.set(0, railY, .165); ring.position.copy(badge.position); g.add(badge, ring);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3, 1), new THREE.MeshBasicMaterial({ visible: false })); hit.position.set(0, railY + .5, 0); hit.userData.tap = i; g.add(hit);
      s.add(g);
      const t = { g, handle, badge, mat, hit, pull: 0 };
      this.#dress(t, st);
      return t;
    });
  }
  #dress(t, st) {
    const c = st ? srmColor(st.srm) : "#27685a", ink = !st || st.srm > 14 ? "#f6e9d2" : "#2a1404";
    t.mat.color.set(c);
    t.badge.material.map?.dispose();
    t.badge.material.map = tex.badge(st ? st.tag : "GUEST", c, ink);
    t.badge.material.needsUpdate = true;
  }
  setGuest(style) { const i = this.styles.length - 1; this.styles[i] = style; this.#dress(this.taps[i], style); return i; }

  #marks() {
    const mk = (color, text) => {
      const g = new THREE.Group();
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .95 });
      const pts = r => new THREE.Mesh(new THREE.TorusGeometry(r, .009, 6, 60, 2.1), m);
      const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.tag(text, color), depthTest: false, transparent: true })); lab.scale.set(.62, .155, 1);
      g.userData = { m, pts, lab }; g.add(lab); lab.renderOrder = 8;
      this.pint.glass.add(g); return g;
    };
    this.fillMark = mk("#ffb545", "fill line"); this.headMark = mk("#fff3da", "beer to here");
  }
  #placeMark(g, y) {
    const { pts, lab } = g.userData;
    g.children.filter(c => c.isMesh).forEach(c => { c.geometry.dispose(); g.remove(c); });
    const ring = pts(this.#outer(y)); ring.rotation.x = Math.PI / 2; ring.rotation.z = -.02; ring.renderOrder = 6; g.add(ring);
    ring.position.y = 0; g.userData.x = this.#outer(y) + .1; lab.position.set(g.userData.x, 0, .12); g.position.y = y;
  }
  #outer(y) { return this.pint.constructor.radius(y) + .042; }

  #fluids() {
    const s = this.scene;
    this.streamMat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color() }, uT: { value: 0 } }, transparent: true,
      vertexShader: `uniform float uT; varying vec3 vN; varying float vY; void main(){ vY=uv.y; vec3 p=position; float y=1.-uv.y;
        p.xz *= mix(1.,.62,smoothstep(0.,.35,y)) * (1.+.12*sin(y*26.+uT*30.)); vN = normalMatrix*normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
      fragmentShader: `uniform vec3 uC; uniform float uT; varying vec3 vN; varying float vY; void main(){ float f = clamp(normalize(vN).z,0.,1.);
        vec3 b = max(uC, vec3(.05,.018,.006)); vec3 c = mix(b*.55, b*1.15+b*.12, smoothstep(.2,.9,f)); c += (.25+.55*uC.r)*smoothstep(.93,1.,dot(normalize(vN),normalize(vec3(-.45,.1,.88))));
        gl_FragColor = vec4(c,.95);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
    });
    const g = new THREE.CylinderGeometry(.062, .062, 1, 20, 24, true); g.translate(0, -.5, 0);
    this.stream = new THREE.Mesh(g, this.streamMat); this.stream.renderOrder = 1.5; s.add(mirrored(this.stream));
    this.streamLen = 0;

    // splashes and spills
    const N = this.maxDrops = 160;
    this.drops = Array.from({ length: N }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, foam: false }));
    this.dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ roughness: .15 }), N);
    this.dropMesh.frustumCulled = false; this.dropMesh.setColorAt(0, new THREE.Color()); s.add(this.dropMesh);
    this.dropI = 0;

    const shape = new THREE.Shape(), k = 40;
    for (let i = 0; i <= k; i++) { const a = i / k * Math.PI * 2, r = 1 + Math.sin(a * 3 + 1) * .1 + Math.sin(a * 5) * .06; shape[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r * .8); }
    this.puddle = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshPhysicalMaterial({ transparent: true, opacity: .78, roughness: .03, clearcoat: 1 }));
    this.puddle.rotation.x = -Math.PI / 2; this.puddle.position.y = .008; this.puddle.receiveShadow = true; this.puddle.scale.setScalar(.001); s.add(this.puddle);
  }
  #air() {
    // amber light thrown through the beer onto the bar, and the shadow where the glass sits
    this.glowPool = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.5), new THREE.MeshBasicMaterial({ map: tex.pool(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.contact = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), new THREE.MeshBasicMaterial({ map: tex.glow("0,0,0"), transparent: true, opacity: .8, depthWrite: false }));
    for (const [m, y] of [[this.contact, .004], [this.glowPool, .012]]) { m.rotation.x = -Math.PI / 2; m.position.y = y; this.scene.add(m); }
    // dust turning in the lamplight
    const N = 90, p = new Float32Array(N * 3), a = new Float32Array(N * 2), g = new THREE.BufferGeometry();
    for (let i = 0; i < N; i++) { p.set([(Math.random() - .5) * 9, Math.random() * 5.5, -1.2 + Math.random() * 4.4], i * 3); a.set([Math.random() * 6.28, .4 + Math.random() ** 3 * 2.2], i * 2); }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("a", new THREE.BufferAttribute(a, 2));
    this.dustU = { t: { value: 0 }, x: { value: 0 }, px: this.pint.bubbleU.uPx };
    const dust = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 a; uniform float t,x,px; varying float k; void main(){ vec3 p = position; p.x += sin(t*.11+a.x)*.7 + x; p.y = mod(p.y + t*.035*a.y + sin(t*.23+a.x*3.)*.12, 5.5); p.z += cos(t*.09+a.x)*.4; vec4 m = modelViewMatrix*vec4(p,1.); k = (.35+.65*sin(t*.6+a.x*5.)*.5+.325)/(.6+a.y); gl_Position = projectionMatrix*m; gl_PointSize = a.y*px*.016/-m.z; }`,
      fragmentShader: `varying float k; void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(vec3(1.,.78,.5)*k*.34*smoothstep(1.,.2,d), 1.); }` }));
    dust.frustumCulled = false; dust.renderOrder = 7; this.scene.add(dust);
  }
  #drop(p, v, r, foam, life = 1) { const d = this.drops[this.dropI = (this.dropI + 1) % this.maxDrops]; d.life = life; d.p.copy(p); d.v.copy(v); d.r = r; d.foam = foam; }

  selectTap(i, instant) {
    const st = this.styles[i]; if (!st) return;
    this.active = i; this.x = this.taps[i].g.position.x;
    const hex = srmColor(st.srm);
    this.pint.setStyle(st, hex);
    this.streamMat.uniforms.uC.value.set(hex);
    this.puddle.material.color.set(hex);
    this.beerC = new THREE.Color(hex); this.foamC = new THREE.Color(st.foam);
    const fillY = FILL_LINE * GH;
    this.#placeMark(this.fillMark, fillY); this.#placeMark(this.headMark, fillY - st.head / GLASS_CM * GH);
    this.anim = { kind: "in", t: instant ? 1 : 0 };
    if (instant) this.camX = this.x;
  }
  slideOff(done) { this.anim = { kind: "out", t: 0, done }; }
  drink(done) { this.anim = { kind: "drink", t: 0, done }; }
  get busy() { return this.anim?.kind === "out" || this.anim?.kind === "drink"; }

  pick(ray) {
    const h = ray.intersectObjects(this.taps.map(t => t.hit))[0];
    return h ? h.object.userData.tap : -1;
  }

  update(dt, t, game, pointer) {
    const { pint, reduceMotion } = this, a = this.anim;
    let x = this.x, y = pint.restY + .036, z = 0, rx = 0, tiltZ = game.served ? 0 : game.tilt * Math.PI / 180;
    if (a) {
      a.t += dt / (a.kind === "drink" ? 3.1 : a.kind === "out" ? .75 : .6);
      const k = clamp(a.t, 0, 1);
      if (a.kind === "in") x -= reduceMotion ? 0 : (1 - k) ** 3 * 6;
      if (a.kind === "out") x += k * k * k * 11;
      if (a.kind === "drink") {
        const up = ease(clamp(k / .24, 0, 1)) * (1 - ease(clamp((k - .8) / .2, 0, 1))), tip = ease(clamp((k - .2) / .5, 0, 1)) * (1 - ease(clamp((k - .76) / .2, 0, 1)));
        const c = this.camera.position;
        x = lerp(x, c.x, up); y = lerp(y, c.y - .55, up); z = lerp(0, c.z - 3.1, up); rx = tip * 1.5;
        const fit = Pint.fits(rx);
        if (game.level > fit) { const f = fit / game.level; game.foam *= f; game.liquid *= f; }
      }
      if (a.t >= 1) { const d = a.done; this.anim = null; d?.(); }
    }
    const r = pint.root;
    r.position.set(x, y, z);
    r.rotation.z = damp(r.rotation.z, tiltZ, 16, dt); r.rotation.x = rx;
    this.coaster.position.x = this.x;
    const near = clamp(1 - Math.abs(x - this.x) / 2, 0, 1), sits = near * (1 - Math.min(1, r.rotation.z * 1.1)) * (1 - clamp(z / 2, 0, 1));
    this.contact.position.x = this.x + .06; this.contact.material.opacity = .35 + .5 * sits;
    this.glowPool.position.set(this.x + 1.25 + r.rotation.z * 1.4, .012, -.1); this.glowPool.material.color.copy(this.beerC).multiplyScalar(1.15 * near * Math.min(1, game.liquid * 1.5) * (1 - clamp(z / 2, 0, 1)));
    this.dustU.t.value = this.reduceMotion ? 0 : t; this.dustU.x.value = this.x;
    const marks = !game.served && !this.busy, ls = Math.max(1, (this.camera.position.z || 11) / 11);   // keep the labels legible on phones
    for (const m of [this.fillMark, this.headMark]) { const l = m.userData.lab; l.scale.set(.62 * ls, .155 * ls, 1); l.position.x = m.userData.x + .31 * ls; }
    this.fillMark.visible = this.headMark.visible = marks;

    // beer in flight
    const pouring = game.pouring;
    const end = y + pint.streamEnd(game.level), full = NOZ_Y - end;
    this.streamLen = pouring ? Math.min(full, this.streamLen + dt * 9) : 0;
    this.stream.visible = pouring; this.stream.position.set(this.x, NOZ_Y, 0); this.stream.scale.set(1, Math.max(.01, this.streamLen), 1);
    this.streamMat.uniforms.uT.value = t;
    const landed = pouring && this.streamLen >= full - .01;
    pint.update(dt, game.liquid, game.foam, landed);
    if (landed && Math.random() < dt * 34) this.#drop(_a.set(this.x, end + .04, 0), _b.set((Math.random() - .5) * 1.3, 1 + Math.random() * 1.2, (Math.random() - .5) * 1.3), .012 + Math.random() * .016, Math.random() < .4, .24);
    if (game.spillRate > .002) {
      pint.lip(_a);
      for (let i = 0; i < 2; i++) this.#drop(_a, _b.set(-.25 - Math.random() * .5, Math.random() * .3, (Math.random() - .5) * .9), .022 + Math.random() * .035, game.foam > .01);
      this.puddleX = _a.x;
    }
    this.dropMesh.visible = false;
    this.drops.forEach((d, i) => {
      if (d.life > 0) { d.v.y -= 9 * dt; d.p.addScaledVector(d.v, dt); d.life -= dt * .9; if (d.p.y < .02) d.life = 0; this.dropMesh.visible = true; }
      _m.makeScale(d.life > 0 ? d.r : 0, d.life > 0 ? d.r * 1.25 : 0, d.life > 0 ? d.r : 0).setPosition(d.p);
      this.dropMesh.setMatrixAt(i, _m); this.dropMesh.setColorAt(i, d.foam ? this.foamC : this.beerC);
    });
    this.dropMesh.instanceMatrix.needsUpdate = this.dropMesh.instanceColor.needsUpdate = true;
    const pr = game.spilled > .002 ? Math.min(1.25, .22 + Math.sqrt(game.spilled) * 2.6) : 0;
    const ps = damp(this.puddle.scale.x, pr || .001, 4, dt);
    this.puddle.scale.setScalar(ps); this.puddle.visible = ps > .02;
    if (this.puddleX != null) this.puddle.position.x = this.puddleX - .1; this.puddle.position.z = .25;

    this.taps.forEach((tp, i) => { tp.pull = damp(tp.pull, pouring && i === this.active ? 1 : 0, 12, dt); tp.handle.rotation.x = tp.pull * .75; });
    if (!reduceMotion) { const f = Math.sin(t * 47) > .96 && Math.sin(t * 1.7) > .8 ? .35 : 1; this.neon.material.opacity = f; this.neonLight.intensity = 3 * f; }

    // camera: ease in from the door, then lean with the pointer; sway a little if the drinks are adding up
    this.intro = Math.min(1, this.intro + dt / 2.6);
    const e = 1 - ease(this.intro), sway = reduceMotion ? 0 : Math.min(.05, this.tipsy * .012);
    this.camX = damp(this.camX, this.x + Math.sin(r.rotation.z) * .55, 5, dt);          // keep a tipped glass in frame
    const px = reduceMotion ? 0 : pointer.x, py = reduceMotion ? 0 : pointer.y;
    this.lean ??= { x: 0, y: 0 }; this.lean.x = damp(this.lean.x, px, 3, dt); this.lean.y = damp(this.lean.y, py, 3, dt);
    const c = this.camera, d = frame(c, this.fit);
    this.scene.fog.near = d + 3; this.scene.fog.far = d + 17;           // phones stand further back, so the haze moves too
    c.position.set(this.camX + this.lean.x * 1.1 + e * 3.5 + Math.sin(t * .7) * sway * 9, this.fit.y + .62 + this.lean.y * .55 + e * 1.6 + Math.sin(t * 1.1) * sway * 3, d + e * 5);
    c.lookAt(this.target.set(this.camX, this.fit.y, 0));
    if (sway) c.rotateZ(Math.sin(t * .9) * sway);
    if (this.plunge) { const k = ease(Math.min(1, this.plunge)); c.position.lerp(_a.set(this.x, 3.3, 1.2), k * .85); c.lookAt(_b.set(this.camX, lerp(this.fit.y, 1.4, k), 0)); }
    c.updateMatrixWorld(); mirrorCamera(c, this.mirrorCam); if (this.mirOn) this.mirOn.value = this.film.low ? 0 : 1;
    this.key.position.set(this.camX - 2.6, 7.6, 4.6); this.key.target.position.set(this.camX, 1.4, 0);
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4();
