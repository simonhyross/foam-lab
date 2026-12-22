// The cellar: a brick vault and three barrels of beer that does not exist.
import * as THREE from "three";
import { srmColor } from "./beer.js";
import { toBack } from "./film.js";
import { frame } from "./frame.js";
import * as tex from "./textures.js";

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const L = 2.5, HEAD = .82, BELLY = 1.02;
const SPOT = [[-1.06, BELLY, 0], [1.06, BELLY, 0], [0, BELLY + 1.76, -.1]];
const bounce = t => { const n = 7.56, d = 2.75; return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + .75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + .9375 : n * (t -= 2.625 / d) * t + .984; };

export class Cellar {
  constructor(env, reduceMotion) {
    this.reduceMotion = reduceMotion;
    this.look = { blur: .0065, bloom: .6, exposure: 1.12, vig: .8, shadow: "#0a0410", sat: 1.02 };
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color("#0a0605"); s.fog = new THREE.Fog("#0a0605", 9, 25);
    s.environment = env; s.environmentIntensity = .22;
    this.camera = new THREE.PerspectiveCamera(38, 1, .1, 60);
    this.fit = { w: 4.6, h: 4.5 };
    this.selected = 2; this.focus = new THREE.Vector3(0, 1.9, 0); this.lean = { x: 0, y: 0 };

    const arch = tex.brick({ repeat: [9, 13] }), wall = new THREE.MeshStandardMaterial({ map: arch.map, bumpMap: arch.bump, bumpScale: 1.4, roughness: .95, side: THREE.BackSide });
    const V = 5.4, vault = new THREE.Mesh(new THREE.CylinderGeometry(V, V, 34, 48, 1, true, -Math.PI / 2, Math.PI), wall);
    vault.geometry.rotateX(-Math.PI / 2); vault.position.set(0, .9, -7); s.add(toBack(vault));
    const side = tex.brick({ repeat: [13, .5] }), sideM = new THREE.MeshStandardMaterial({ map: side.map, bumpMap: side.bump, bumpScale: 1.4, roughness: .95 });
    for (const k of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(34, 1), sideM); m.position.set(k * V, .45, -7); m.rotation.y = -k * Math.PI / 2; s.add(toBack(m)); }
    const ribT = tex.brick({ repeat: [14, .3] }), ribM = new THREE.MeshStandardMaterial({ map: ribT.map, bumpMap: ribT.bump, bumpScale: 1.4, roughness: .95 });
    for (const z of [-3.2, -8.5, -14]) { const r = new THREE.Mesh(new THREE.TorusGeometry(V - .05, .28, 8, 48, Math.PI), ribM); r.position.set(0, .9, z); s.add(toBack(r)); }
    const endT = tex.brick({ repeat: [3, 3] }), end = new THREE.Mesh(new THREE.CircleGeometry(6.4, 40), new THREE.MeshStandardMaterial({ map: endT.map, bumpMap: endT.bump, bumpScale: 1.4, roughness: .95 })); end.position.set(0, .9, -18); s.add(toBack(end));
    // the near floor stays sharp under the barrels, the far floor blurs with the vault
    for (const [z0, z1] of [[10, -2.2], [-2.2, -24]]) {
      const len = z0 - z1, fl = tex.brick({ repeat: [5, len * .35] }), f = new THREE.Mesh(new THREE.PlaneGeometry(14, len), new THREE.MeshPhysicalMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: 2, color: "#8f857b", roughness: .42, clearcoat: .5, clearcoatRoughness: .3 }));
      f.rotation.x = -Math.PI / 2; f.position.z = (z0 + z1) / 2; f.receiveShadow = true; s.add(z0 < 0 ? toBack(f) : f);
    }

    // barrel parts
    const prof = []; for (let i = 0; i <= 24; i++) { const u = i / 24 * 2 - 1; prof.push(new THREE.Vector2(HEAD + (BELLY - HEAD) * (1 - u * u), u * L / 2)); }
    const bodyG = new THREE.LatheGeometry(prof, 56); bodyG.rotateX(Math.PI / 2);
    const staves = tex.wood({ base: "#7c4a22", planks: 18, repeat: [1, 1], w: 512, h: 1024 }); staves.rotation = Math.PI / 2; staves.center.set(.5, .5);
    this.bodyM = new THREE.MeshStandardMaterial({ map: staves, bumpMap: staves, bumpScale: .5, roughness: .6 });
    this.ironM = new THREE.MeshStandardMaterial({ color: "#3a3d3c", metalness: .9, roughness: .42, envMapIntensity: 3 });
    const hoops = [-.94, -.66, -.3, .3, .66, .94].map(u => { const r = HEAD + (BELLY - HEAD) * (1 - u * u) + .008, g = new THREE.CylinderGeometry(r + .004, r + .004, .11, 56, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, u * L / 2); return g; });
    const headG = new THREE.CircleGeometry(HEAD - .02, 56), rimG = new THREE.TorusGeometry(HEAD - .02, .035, 10, 56);
    this.make = () => {
      const g = new THREE.Group(), sh = o => (o.castShadow = o.receiveShadow = true, o);
      g.add(sh(new THREE.Mesh(bodyG, this.bodyM)), ...hoops.map(h => sh(new THREE.Mesh(h, this.ironM))));
      const face = new THREE.Mesh(headG, new THREE.MeshStandardMaterial({ roughness: .75, color: "#7a4a24" })); face.position.z = L / 2 - .06; face.receiveShadow = true;
      const rim = new THREE.Mesh(rimG, this.bodyM); rim.position.z = L / 2 - .01;
      g.add(face, rim); g.userData.face = face; return g;
    };
    this.barrels = SPOT.map((p, i) => { const g = this.make(); g.userData.i = i; s.add(g); return g; });

    // more barrels resting along the walls
    const rest = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { rest.push([k * 4.05, BELLY, -3.4 - i * 2.2, k]); if (i % 3 !== 2) rest.push([k * 4.25, BELLY + 1.78, -4.5 - i * 2.2, k]); }
    const dimHead = new THREE.CircleGeometry(HEAD - .02, 40); dimHead.translate(0, 0, L / 2 - .06);
    [[bodyG, this.bodyM], ...hoops.map(h => [h, this.ironM]), [dimHead, new THREE.MeshStandardMaterial({ color: "#5d3517", roughness: .8 })]].forEach(([g, m]) => {
      const im = new THREE.InstancedMesh(g, m, rest.length);
      rest.forEach(([x, y, z, k], i) => { q.setFromEuler(new THREE.Euler(0, -k * 1.42, 0)); im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(.98, .98, .98))); });
      s.add(toBack(im));
    });
    const beam = new THREE.MeshStandardMaterial({ map: tex.wood({ base: "#4a2912", planks: 1 }), roughness: .8 });
    for (const z of [-.75, .75]) { const b = new THREE.Mesh(new THREE.BoxGeometry(4.9, .16, .22), beam); b.position.set(0, .08, z); b.castShadow = b.receiveShadow = true; s.add(b); }

    // lanterns
    const glow = tex.glow("255,170,80"), frameM = new THREE.MeshStandardMaterial({ color: "#241a12", metalness: .8, roughness: .5 });
    this.lamps = [[-3, 4.1, 1.1, 70], [3, 4.1, .6, 70], [0, 5.1, -6, 34], [0, 5.1, -12, 26]].map(([x, y, z, k]) => {
      const g = new THREE.Group();
      const flame = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc878").multiplyScalar(22) })); flame.scale.y = 1.6;
      const top = new THREE.Mesh(new THREE.ConeGeometry(.26, .2, 6), frameM); top.position.y = .36; const bot = new THREE.Mesh(new THREE.CylinderGeometry(.22, .24, .06, 6), frameM); bot.position.y = -.26;
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 3), frameM); chain.position.y = 1.9;
      g.add(flame, top, bot, chain);
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, r = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .54), frameM); r.position.set(Math.cos(a) * .21, .03, Math.sin(a) * .21); g.add(r); }
      const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .7 })); h.scale.setScalar(2.2); g.add(h);
      const l = new THREE.PointLight("#ffb168", k, 15, 1.9); g.add(l); g.position.set(x, y, z); if (z < -2) toBack(g); s.add(g);
      return { g, l, k, ph: Math.random() * 9 };
    });
    const key = new THREE.SpotLight("#ffcf98", 150, 18, .5, .8, 1.9); key.position.set(-2.4, 5.6, 6.5); key.target.position.set(0, 1.7, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0008; key.shadow.radius = 4;
    s.add(key, key.target, new THREE.HemisphereLight("#ffb877", "#1a0d08", .3));
    s.traverse(o => { if (o.isLight) o.layers.enableAll(); });
    // light falling from the lanterns, thick with dust
    const beamM = tex.beam("#ffb066", .2);
    for (const [x, y, z] of [[-3, 4.1, 1.1], [3, 4.1, .6], [0, 5.1, -6]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(.2, 1.9, 4.2, 40, 1, true), beamM); m.position.set(x, y - 2.3, z); s.add(z < -2 ? toBack(m) : m); }
  }

  setKegs(kegs, instant) {
    const apply = () => this.barrels.forEach((b, i) => { const f = b.userData.face.material; f.map?.dispose(); f.map = tex.barrelHead(kegs[i], srmColor(kegs[i].srm)); f.color.set("#fff"); f.needsUpdate = true; });
    if (instant || this.reduceMotion) { apply(); this.roll = 1; this.pending = null; return; }
    this.roll = -1; this.pending = apply;                        // -1..0 rolls out, 0..1 rolls in
  }
  pick(ray) { const h = ray.intersectObjects(this.barrels, true)[0]; if (!h) return -1; let o = h.object; while (o.userData.i == null) o = o.parent; return o.userData.i; }

  update(dt, t, pointer) {
    if (this.roll < 1) { this.roll = Math.min(1, this.roll + dt / (this.roll < 0 ? .75 : 1.15)); if (this.roll >= 0 && this.pending) { this.pending(); this.pending = null; } }
    const out = Math.max(0, -this.roll), into = Math.max(0, this.roll);
    this.barrels.forEach((b, i) => {
      const [x, y, z] = SPOT[i], sel = i === this.selected && this.roll === 1;
      b.userData.push = damp(b.userData.push || 0, sel ? .34 : 0, 7, dt);
      let bx = x, by = y;
      if (this.roll < 0) {
        const k = (1 - out) ** 2;
        if (i < 2) bx = x + (i ? 1 : -1) * k * 7; else { by = y - Math.min(1.76, k * 5); bx = k * 6.5; }
      } else if (this.roll < 1) {
        if (i < 2) { const k = 1 - Math.min(1, into / .62); bx = x + (i ? 1 : -1) * k * k * 7; }
        else { const k = Math.max(0, (into - .5) / .5); by = y + (1 - bounce(k)) * 4.2; }
      }
      b.position.set(bx, by, z + b.userData.push);
      b.rotation.z = i < 2 || this.roll < 0 ? -(bx - x) / BELLY : 0;
    });
    this.lamps.forEach(({ g, l, k, ph }) => { const f = this.reduceMotion ? 1 : .9 + .07 * Math.sin(t * 9 + ph) + .05 * Math.sin(t * 23 + ph * 2); l.intensity = k * f; if (!this.reduceMotion) g.rotation.z = Math.sin(t * .8 + ph) * .025; });
    const c = this.camera, d = frame(c, this.fit), sp = SPOT[this.selected];
    this.scene.fog.near = d + 2; this.scene.fog.far = d + 18;
    this.focus.x = damp(this.focus.x, this.reduceMotion ? 0 : sp[0] * .22, 3, dt); this.focus.y = damp(this.focus.y, 1.95 + (this.reduceMotion ? 0 : (sp[1] - 1.95) * .12), 3, dt);
    this.lean.x = damp(this.lean.x, this.reduceMotion ? 0 : pointer.x, 3, dt); this.lean.y = damp(this.lean.y, this.reduceMotion ? 0 : pointer.y, 3, dt);
    this.enter = damp(this.enter ?? 0, 0, 2.2, dt);
    c.position.set(this.focus.x * 1.6 + this.lean.x * 1.2, 2.35 + this.lean.y * .4 + this.enter * 1.2, 1.25 + d + this.enter * 6);
    c.lookAt(this.focus);
  }
  arrive() { this.enter = this.reduceMotion ? 0 : 1; }
}
