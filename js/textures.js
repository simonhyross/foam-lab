// Every texture is painted here at load time, so there are no image files to download.
import * as THREE from "three";

const make = (w, h, paint, { srgb = true, repeat } = {}) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
};
const rnd = (a, b) => a + Math.random() * (b - a);

// long grain with a few plank seams; planks run along x
export function wood({ base = "#5a2f15", dark = "40,18,6", light = "190,110,55", planks = 4, repeat = [1, 1], w = 1024, h = 512 } = {}) {
  return make(w, h, g => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const ph = h / planks;
    for (let p = 0; p < planks; p++) {
      g.save();
      g.beginPath(); g.rect(0, p * ph, w, ph); g.clip();
      g.fillStyle = Math.random() < .5 ? `rgba(${dark},${rnd(0, .3)})` : `rgba(${light},${rnd(0, .14)})`;
      g.fillRect(0, p * ph, w, ph);
      const phase = rnd(0, 9), k = Math.round(rnd(1, 3));
      for (let i = 0; i < 90; i++) {
        const y = p * ph + Math.random() * ph, amp = rnd(1, 7);
        g.strokeStyle = `rgba(${Math.random() < .68 ? dark : light},${rnd(.04, .22)})`;
        g.lineWidth = rnd(.5, 2.4);
        g.beginPath();
        for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / w * Math.PI * 2 * k + phase) * amp);
        g.stroke();
      }
      g.restore();
      g.fillStyle = "rgba(10,4,0,.75)"; g.fillRect(0, p * ph, w, 2.5);
    }
  }, { repeat });
}

export function foam() {
  return make(512, 512, (g, w, h) => {
    g.fillStyle = "#d8d8d8"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const r = Math.pow(Math.random(), 5) * 15 + 2, x = Math.random() * w, y = Math.random() * h;
      for (const [ox, oy] of [[0, 0], [w, 0], [0, h], [-w, 0], [0, -h]]) {
        const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        q.addColorStop(0, "#fff"); q.addColorStop(.7, "#eee"); q.addColorStop(1, "rgba(120,120,120,.55)");
        g.fillStyle = q; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 7); g.fill();
      }
    }
  }, { srgb: false, repeat: [1, 1] });
}

export function glow(inner = "255,205,130") {
  return make(128, 128, g => {
    const q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    q.addColorStop(0, `rgba(${inner},1)`); q.addColorStop(.18, `rgba(${inner},.5)`);
    q.addColorStop(.5, `rgba(${inner},.12)`); q.addColorStop(1, `rgba(${inner},0)`);
    g.fillStyle = q; g.fillRect(0, 0, 128, 128);
  });
}

export function neon(text, color) {
  return make(1024, 320, (g, w, h) => {
    let size = 170;
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    do { g.font = `${size -= 4}px Shrikhand, "Cooper Black", Georgia, serif`; } while (g.measureText(text).width > w - 160);
    for (const [blur, lw, col] of [[60, 12, color], [28, 9, color], [10, 7, color]]) {
      g.shadowColor = color; g.shadowBlur = blur; g.lineWidth = lw; g.strokeStyle = col; g.strokeText(text, w / 2, h / 2);
    }
    g.shadowBlur = 4; g.lineWidth = 3; g.strokeStyle = "#fff4e2"; g.strokeText(text, w / 2, h / 2);
  });
}

export function badge(text, bg, ink) {
  return make(256, 256, g => {
    g.fillStyle = "#f6e9d2"; g.fillRect(0, 0, 256, 256);
    g.fillStyle = bg; g.beginPath(); g.arc(128, 128, 108, 0, 7); g.fill();
    g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.arc(128, 128, 96, 0, 7); g.stroke();
    g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
    let s = 84;
    do { g.font = `${s -= 2}px Shrikhand, "Cooper Black", Georgia, serif`; } while (g.measureText(text).width > 165);
    g.fillText(text, 128, 134);
  });
}

export function tag(text, color) {
  return make(256, 64, g => {
    g.font = "700 40px Figtree, system-ui, sans-serif"; g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,.8)"; g.shadowBlur = 8;
    g.fillStyle = color; g.fillText(text, 6, 34);
  });
}

export function brick({ repeat = [1, 1] } = {}) {
  const bump = document.createElement("canvas"); bump.width = bump.height = 512;
  const b = bump.getContext("2d");
  b.fillStyle = "#222"; b.fillRect(0, 0, 512, 512);
  const map = make(512, 512, g => {
    g.fillStyle = "#3b2f28"; g.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 12; r++) for (let c = -1; c < 6; c++) {
      const bw = 512 / 5, bh = 512 / 12, x = c * bw + (r % 2 ? bw / 2 : 0), y = r * bh;
      const seed = ((c + 5) % 5) * 7 + r * 13, v = (Math.sin(seed * 12.9) * .5 + .5);
      g.fillStyle = `hsl(${14 + v * 12},${28 + v * 16}%,${22 + v * 13}%)`;
      g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
      b.fillStyle = `rgb(${150 + v * 90},${150 + v * 90},${150 + v * 90})`;
      b.fillRect(x + 4, y + 4, bw - 8, bh - 8);
    }
    for (let i = 0; i < 5000; i++) {
      const x = Math.random() * 512, y = Math.random() * 512, s = rnd(1, 4);
      g.fillStyle = `rgba(${Math.random() < .5 ? "0,0,0" : "255,220,180"},${rnd(.02, .12)})`; g.fillRect(x, y, s, s);
      b.fillStyle = `rgba(0,0,0,${rnd(.05, .3)})`; b.fillRect(x, y, s, s);
    }
  }, { repeat });
  const bt = new THREE.CanvasTexture(bump);
  bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.repeat.set(...repeat);
  return { map, bump: bt };
}

// painted end of a barrel
export function barrelHead(beer, color) {
  return make(1024, 1024, (g, w) => {
    const m = w / 2;
    g.fillStyle = "#7a4a24"; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 9; i++) {
      const x = i * w / 9;
      g.fillStyle = `rgba(${i % 2 ? "30,12,2" : "220,150,80"},${rnd(.06, .16)})`; g.fillRect(x, 0, w / 9, w);
      g.fillStyle = "rgba(20,8,0,.8)"; g.fillRect(x, 0, 4, w);
      for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(30,12,2,${rnd(.04, .18)})`; g.fillRect(x + Math.random() * w / 9, 0, rnd(1, 3), w); }
    }
    g.fillStyle = "#f3e4c8"; g.beginPath(); g.arc(m, m, 400, 0, 7); g.fill();
    g.strokeStyle = color; g.lineWidth = 26; g.beginPath(); g.arc(m, m, 372, 0, 7); g.stroke();
    g.fillStyle = "#23140a"; g.textAlign = "center"; g.textBaseline = "middle";
    const words = beer.name.split(" ");
    const lines = words.length > 2 ? [words[0], words.slice(1).join(" ")] : words;
    let s = 170;
    do { g.font = `${s -= 4}px Shrikhand, "Cooper Black", Georgia, serif`; } while (Math.max(...lines.map(l => g.measureText(l).width)) > 610);
    lines.forEach((l, i) => g.fillText(l, m, m - 60 + (i - .5) * s * 1.02));
    g.font = "700 58px Figtree, system-ui, sans-serif";
    g.fillText(beer.kind, m, m + 140);
    g.font = "700 74px Figtree, system-ui, sans-serif";
    g.fillText(`${beer.abv}%`, m, m + 235);
  });
}

// Condensation. RG: which way each droplet's surface leans, B: its thickness, A: how cold the glass must be before it shows.
export function droplets(W = 1024, H = 704) {
  const px = new Uint8Array(W * H * 4);
  for (let i = 0; i < px.length; i += 4) { px[i] = px[i + 1] = 128; px[i + 3] = 255; }
  const drop = (cx, cy, rx, ry, age) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry, q = dx * dx + dy * dy; if (q >= 1) continue;
      const i = (((y + H) % H) * W + (x + W) % W) * 4, h = Math.sqrt(1 - q) * 255; if (px[i + 2] > h) continue;
      px[i] = 128 + dx * 127; px[i + 1] = 128 + dy * 127; px[i + 2] = h; px[i + 3] = age * 255;
    }
  };
  for (let i = 0; i < 3400; i++) { const r = rnd(1.7, 3.2); drop(rnd(0, W), rnd(0, H), r, r * rnd(1, 1.2), rnd(.05, .8)); }
  for (let i = 0; i < 620; i++) { const r = rnd(3, 6.5); drop(rnd(0, W), rnd(0, H), r, r * rnd(1.02, 1.35), rnd(.25, .95)); }
  for (let i = 0; i < 70; i++) { const r = rnd(6.5, 10.5); drop(rnd(0, W), rnd(0, H), r, r * rnd(1.15, 1.5), rnd(.5, .97)); }
  for (let i = 0; i < 16; i++) {                               // runs: a heavy drop with a trail above it
    let x = rnd(0, W), y = rnd(H * .1, H * .5); const age = rnd(.6, .95); drop(x, y, rnd(7, 9.5), rnd(11, 15), age);
    for (let k = 0; k < rnd(6, 16); k++) { y += rnd(8, 17); x += rnd(-1.6, 1.6); const r = rnd(1.8, 4); drop(x, y, r, r * 1.5, age); }
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// soft pool of light, brightest at one end
export function pool() {
  return make(256, 256, g => {
    for (const [x, y, r, a] of [[128, 128, 128, .55], [104, 128, 70, .8], [96, 122, 34, .9]]) {
      const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(.45, `rgba(255,255,255,${a * .32})`); q.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = q; g.fillRect(0, 0, 256, 256);
    }
  });
}
// A shaft of lamplight for an open cone: fades toward its silhouette and along its length.
export const beam = (color, strength) => new THREE.ShaderMaterial({
  uniforms: { c: { value: new THREE.Color(color).multiplyScalar(strength) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec3 n,v; varying float y; void main(){ y = uv.y; vec4 m = modelViewMatrix*vec4(position,1.); v = normalize(-m.xyz); n = normalize(normalMatrix*normal); gl_Position = projectionMatrix*m; }`,
  fragmentShader: `uniform vec3 c; varying vec3 n,v; varying float y; void main(){ gl_FragColor = vec4(c*pow(abs(dot(normalize(n),normalize(v))),2.4)*y*y*smoothstep(1.,.9,y), 1.); }`
});
