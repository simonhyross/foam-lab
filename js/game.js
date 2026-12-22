// Perfect Pour rules. No drawing in here, just beer, foam and arithmetic.
import { STYLES } from "./beer.js";

export const GLASS_CM = 15;      // a nonic pint is about 15 cm tall
export const GLASS_ML = 568;     // imperial pint
export const FILL_LINE = 0.94;   // fraction of glass height
export const MAX_TILT = 40;
const FOAM_VOL = 3.2;            // foam takes about 3x the volume of the beer in it
const RIM_OVER_HEIGHT = 72 / 262;

// How full the glass can be (fraction of height, on its axis) before the low side of the rim spills.
export const capacity = tiltRad => 1 - RIM_OVER_HEIGHT * Math.tan(tiltRad);

export class Pour {
  constructor(style = STYLES[0]) { this.reset(style); }

  reset(style) {
    Object.assign(this, { style, liquid: 0, foam: 0, spilled: 0, tilt: MAX_TILT, pouring: false, served: false, spillRate: 0, result: null });
  }
  get level() { return this.liquid + this.foam; }
  get headCm() { return this.foam * GLASS_CM; }
  get spillMl() { return this.spilled * GLASS_ML; }
  get untouched() { return this.level < 0.005 && this.spilled === 0; }

  setTilt(deg) { if (!this.served) this.tilt = Math.max(0, Math.min(MAX_TILT, deg)); }
  setPouring(on) { this.pouring = on && !this.served; }

  step(dt) {
    this.spillRate = 0;
    if (this.served) return;
    const s = this.style;
    if (this.pouring) {
      const flow = 0.105 * dt;                           // about 9.5 s to fill an empty glass
      const fall = 1 - Math.min(1, this.level);          // longer drop, more agitation
      const upright = 1 - this.tilt / MAX_TILT;
      const frac = Math.min(0.92, s.foamy * (0.06 + 0.62 * upright * upright) * (0.55 + 0.45 * fall));
      this.liquid += flow * (1 - frac);
      this.foam += flow * frac * FOAM_VOL;
    }
    // foam collapses back into beer
    const collapse = this.foam * s.decay * dt;
    this.foam -= collapse;
    this.liquid += collapse / FOAM_VOL;
    // overflow: foam goes first
    const over = this.level - capacity(this.tilt * Math.PI / 180);
    if (over > 0) {
      const fromFoam = Math.min(this.foam, over), fromLiquid = over - fromFoam;
      this.foam -= fromFoam;
      this.liquid -= fromLiquid;
      const lost = fromFoam / FOAM_VOL + fromLiquid;
      this.spilled += lost;
      this.spillRate = lost / Math.max(dt, 1e-4);
    }
  }

  // If the glass went upright right now and got topped up to the line, how much head would it end with?
  #headIfStraightened() {
    const p = new Pour(this.style);
    p.liquid = this.liquid; p.foam = this.foam; p.tilt = 0; p.pouring = true;
    for (let i = 0; i < 150 && p.level < FILL_LINE; i++) p.step(0.1);
    return p.foam;
  }

  coach() {
    if (this.served) return "";
    const target = this.style.head / GLASS_CM, left = FILL_LINE - this.level;
    if (this.spillRate > 0.01) return "It's going over the side! Straighten up or ease off.";
    if (this.level < 0.03) return "Keep the glass tilted and hold to pour.";
    if (left < -0.03) return "Over the line. Let the foam settle a bit.";
    if (left < 0.03) {
      if (this.tilt > 8) return "Full. Straighten it before you serve.";
      const d = this.foam - target;
      return Math.abs(d) < 0.027 ? "That's the one. Serve it!" : d > 0 ? "Bit too foamy. Wait, then top it up." : "Head's a little thin. Serve it or risk a splash more.";
    }
    if (this.tilt > 4 && this.level > capacity(this.tilt * Math.PI / 180) - 0.08) return "Close to the lip. Ease it a little more upright.";
    if (this.tilt > 15 && this.#headIfStraightened() < target + 0.01) return "Now straighten the glass to build the head.";
    if (this.foam > target * 1.35) return "Easy, that's a lot of foam. Tilt it or let it settle.";
    if (this.tilt <= 15 && this.#headIfStraightened() > target + 0.05) return "Tilt it back a bit, the head is getting ahead of you.";
    return this.tilt > 15 ? "Nice, sliding down the side." : "Head's building. Watch the line.";
  }

  serve() {
    if (this.served) return this.result;
    this.pouring = false; this.served = true;
    const want = this.style.head, head = this.headCm, spill = this.spillMl;
    const fillErr = (this.level - FILL_LINE) * GLASS_CM, headErr = head - want;
    const score = Math.max(0, Math.min(100, Math.round(100 - Math.abs(fillErr) * 14 - Math.abs(headErr) * 16 - spill * 0.35 - (this.tilt > 8 ? 10 : 0))));
    const notes = [];
    if (Math.abs(fillErr) < 0.4) notes.push("Right on the fill line.");
    else notes.push(fillErr < 0 ? `Short pour, ${Math.abs(fillErr).toFixed(1)} cm under the line. The regulars noticed.` : `Over the line by ${fillErr.toFixed(1)} cm.`);
    if (Math.abs(headErr) < 0.4) notes.push(`Head of ${head.toFixed(1)} cm. Textbook.`);
    else if (headErr < 0) notes.push(`Head is ${head.toFixed(1)} cm, wanted ${want.toFixed(1)}. Straighten the glass sooner to build more foam.`);
    else notes.push(`Head is ${head.toFixed(1)} cm, wanted ${want.toFixed(1)}. Pour down the side longer, or let it settle.`);
    if (spill > 3) notes.push(`${Math.round(spill)} ml on the bar. Someone fetch a towel.`);
    if (this.tilt > 8) notes.push("You served it sideways. Straighten the glass before you hand it over.");
    const title = score >= 92 ? "Cellar master. Frame this pint." : score >= 78 ? "A very respectable pour." : score >= 55 ? "Drinkable. The bartender winces slightly." : score >= 30 ? "That is mostly a glass." : "We are going to pretend that didn't happen.";
    return this.result = { score, title, notes };
  }
}
