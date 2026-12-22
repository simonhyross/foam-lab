// All sound is synthesised. Nothing plays until the visitor does something that makes a noise.
let ctx, out, noise, pour;
export const sound = {
  on: true,
  _ready() {
    if (!this.on) return false;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      ctx = new AC(); out = ctx.createGain(); out.gain.value = .5; out.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") ctx.resume();
    return true;
  },
  set(on) { this.on = on; if (!on) this.pour(false); },
  // the note climbs as the glass fills, same as a real one
  pour(on, level = 0) {
    if (!on) { if (pour) { const p = pour; pour = null; p.g.gain.setTargetAtTime(0, ctx.currentTime, .05); p.s.stop(ctx.currentTime + .4); } return; }
    if (!pour) {
      if (!this._ready()) return;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), l = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; s.loop = true; f.type = "bandpass"; f.Q.value = 2.2; l.type = "lowpass"; l.frequency.value = 2600; g.gain.value = 0;
      s.connect(f).connect(l).connect(g).connect(out); s.start(); g.gain.setTargetAtTime(.34, ctx.currentTime, .06); pour = { s, f, g };
    }
    pour.f.frequency.setTargetAtTime(380 + 900 * level * level + Math.random() * 60, ctx.currentTime, .05);
  },
  tone(freq, end, len, vol, type = "sine", when = 0) {
    if (!this._ready()) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + when;
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(end, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + len);
    o.connect(g).connect(out); o.start(t); o.stop(t + len + .02);
  },
  clink() { for (const [f, v] of [[2130, .16], [3390, .1], [5270, .05]]) this.tone(f, f * .995, .8, v); },
  pop(size = .1) { const f = 1500 - size * 2800; this.tone(Math.max(300, f * .6), Math.max(500, f * 1.5), .07, .22); },
  gulp() { [0, .55, 1.1].forEach(w => this.tone(170, 330, .13, .3, "sine", .8 + w)); },
  rumble(len = 1.5) {
    if (!this._ready()) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = noise; f.type = "lowpass"; f.frequency.value = 130; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.9, t + .2); g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(f).connect(g).connect(out); s.start(); s.stop(t + len); this.tone(95, 45, .25, .6, "sine", len * .85);
  }
};
