// Wires the rooms, the controls and the render loop together.
import * as THREE from "three";
import { STYLES, bandOf, brewOne, guestFromColour, guestFromKeg, lightThrough, SRM, srmColor } from "./beer.js";
import { FILL_LINE, Pour } from "./game.js";
import { view } from "./frame.js";
import { sound } from "./audio.js";
import { Bar } from "./bar.js";
import { Dive } from "./dive.js";
import { Cellar } from "./cellar.js";
import { initSensors } from "./sensors.js";

const el = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } }
};
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = ms => new Promise(r => setTimeout(r, ms));

// Labels in the scene are painted with the web fonts, so give them a moment, but never block on them.
await Promise.race([Promise.all([document.fonts.load("40px Shrikhand"), document.fonts.load("700 40px Figtree")]).catch(() => {}), wait(1800)]);

const canvas = el("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
let dpr = Math.min(devicePixelRatio || 1, 2);

const game = new Pour();
const bar = new Bar(renderer, reduceMotion);
const dive = new Dive(reduceMotion);
const cellar = new Cellar(bar.scene.environment, reduceMotion);
const rooms = { bar, beer: dive, cellar };
let room = "bar", moving = false;

// ---------- layout: tell the 3D which part of the screen is free ----------
function layout() {
  const W = innerWidth, H = innerHeight, head = document.querySelector("header").getBoundingClientRect(), p = el(`room-${room}`).getBoundingClientRect();
  view.W = W; view.H = H;
  if (W > 860) view.free = { x: p.right, y: head.bottom - 6, w: Math.max(200, W - p.right), h: H - head.bottom + 6 };
  else view.free = { x: 0, y: head.bottom, w: W, h: Math.max(140, p.top - head.bottom) };
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  bar.pint.bubbleU.uPx.value = H * dpr / (2 * Math.tan(THREE.MathUtils.degToRad(bar.camera.fov / 2))) * 2;
}
addEventListener("resize", layout);
const panelWatch = new ResizeObserver(layout);
document.querySelectorAll(".room").forEach(r => panelWatch.observe(r));

// ---------- moving between rooms ----------
const wipe = el("wipe");
async function go(to, before) {
  if (to === room || moving) return;
  moving = true; setPour(false);
  wipe.style.setProperty("--beer", srmColor(room === "beer" ? dive.srm : game.style.srm));
  wipe.className = "up";
  if (room === "bar" && to === "beer" && !reduceMotion) { const t0 = performance.now(); plunge = () => { bar.plunge = (performance.now() - t0) / 700; }; }
  await wait(reduceMotion ? 30 : 640);
  plunge = null; bar.plunge = 0;
  before?.();
  el(`room-${room}`).hidden = true; room = to; el(`room-${room}`).hidden = false;
  document.body.dataset.room = room;
  document.querySelectorAll("[data-go]").forEach(b => b.dataset.go === room ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  layout(); rooms[room].arrive?.();
  await wait(60);
  wipe.className = "down";
  await wait(reduceMotion ? 20 : 700);
  wipe.className = ""; moving = false;
}
let plunge = null;
document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => {
  if (b.dataset.go === "beer" && room === "bar") setSrm(game.style.srm);
  go(b.dataset.go);
}));

// ---------- the bar ----------
const ui = { head: el("g-head"), fill: el("g-fill"), spill: el("g-spill"), tilt: el("tilt"), tiltV: el("tilt-v"), pour: el("pourBtn"), serve: el("serveBtn"), next: el("nextBtn"), drink: el("drinkBtn"), water: el("waterBtn"), coach: el("coach"), play: el("play"), verdict: el("verdict") };
let tally = store.get("foamlab.tally", { n: 0, sum: 0, best: null });

function showTilt() { ui.tilt.value = Math.round(game.tilt); ui.tiltV.textContent = Math.round(game.tilt) + "°"; }
function setTilt(v) { game.setTilt(v); showTilt(); }
function setPour(on) {
  game.setPouring(on && !bar.busy && !moving && room === "bar");
  ui.pour.classList.toggle("on", game.pouring);
  ui.pour.textContent = game.pouring ? "Pouring…" : "Hold to pour";
  if (!game.pouring) sound.pour(false);
}
function order(tap, instant) {
  bar.selectTap(tap, instant);
  const s = bar.styles[tap];
  game.reset(s); showTilt(); sensors.recentre();
  el("o-style").textContent = s.name;
  el("o-spec").textContent = `Fill to the line, ${s.head.toFixed(1)} cm head.`;
  el("o-note").textContent = s.note;
  ui.verdict.hidden = true; ui.play.hidden = false;
}
function serve() {
  if (game.served || bar.busy) return;
  setPour(false);
  const r = game.serve();
  el("v-score").textContent = r.score; el("v-title").textContent = r.title;
  el("v-notes").replaceChildren(...r.notes.map(n => { const li = document.createElement("li"); li.textContent = n; return li; }));
  tally = { n: tally.n + 1, sum: tally.sum + r.score, best: Math.max(tally.best ?? 0, r.score) };
  store.set("foamlab.tally", tally); showTally();
  ui.play.hidden = true; ui.verdict.hidden = false;
  ui.next.disabled = false; ui.drink.disabled = game.level < .1; ui.water.hidden = bar.tipsy < 1;
  sound.clink();
  ui.next.focus({ preventScroll: true });
}
function showTally() { el("t-count").textContent = tally.n; el("t-avg").textContent = tally.n ? Math.round(tally.sum / tally.n) : "–"; el("t-best").textContent = tally.best ?? "–"; }
function next() {
  if (bar.busy) return;
  ui.next.disabled = ui.drink.disabled = true;
  let i; do { i = Math.floor(Math.random() * STYLES.length); } while (i === bar.active);
  bar.slideOff(() => { order(i); ui.pour.focus({ preventScroll: true }); });
}
ui.next.addEventListener("click", next);
ui.drink.addEventListener("click", () => {
  if (bar.busy) return;
  ui.next.disabled = ui.drink.disabled = true; sound.gulp();
  bar.drink(() => { bar.tipsy++; ui.next.disabled = false; ui.water.hidden = false; ui.next.focus({ preventScroll: true }); });
});
ui.water.addEventListener("click", () => { bar.tipsy = 0; ui.water.hidden = true; el("v-title").textContent = "Good call. The room has stopped moving."; sound.pop(.2); });
ui.serve.addEventListener("click", serve);
ui.tilt.addEventListener("input", () => setTilt(+ui.tilt.value));
ui.pour.addEventListener("pointerdown", e => { e.preventDefault(); ui.pour.setPointerCapture?.(e.pointerId); setPour(true); });
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) ui.pour.addEventListener(ev, () => setPour(false));
ui.pour.addEventListener("contextmenu", e => e.preventDefault());
addEventListener("blur", () => setPour(false));

addEventListener("keydown", e => {
  if (room !== "bar" || moving || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target, input = t.matches?.("input"), other = t.matches?.("button, a") && t !== ui.pour;
  if (e.code === "Space" && !input && !other) { e.preventDefault(); if (!e.repeat) setPour(true); }
  else if (e.key === "ArrowLeft" && !input) { e.preventDefault(); setTilt(game.tilt + 2); }
  else if (e.key === "ArrowRight" && !input) { e.preventDefault(); setTilt(game.tilt - 2); }
  else if (e.key === "Enter" && !other) { e.preventDefault(); if (!e.repeat) game.served ? next() : serve(); }
});
addEventListener("keyup", e => { if (e.code === "Space" && game.pouring) { e.preventDefault(); setPour(false); } });
// a mouse click should not leave a button holding on to the space bar
document.addEventListener("click", e => { if (e.detail > 0) e.target.closest?.("button")?.blur(); });

// ---------- touching the scene ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), pointer = { x: 0, y: 0 };
const aim = e => { ndc.set(e.clientX / view.W * 2 - 1, 1 - e.clientY / view.H * 2); ray.setFromCamera(ndc, rooms[room].camera); return ray; };
let drag = null, tapId = null, pops = 0;
canvas.addEventListener("pointerdown", e => {
  if (moving) return;
  document.activeElement?.blur?.();
  if (room === "bar") {
    const tap = bar.pick(aim(e));
    canvas.setPointerCapture(e.pointerId);
    if (tap === bar.active) { tapId = e.pointerId; setPour(true); }
    else if (tap >= 0 && bar.styles[tap] && !bar.busy && (game.untouched || game.served)) order(tap);
    else drag = { id: e.pointerId, x: e.clientX, tilt: game.tilt };
  } else if (room === "beer") {
    const size = dive.pop(e.clientX, e.clientY, view.W, view.H);
    if (size) { pops++; sound.pop(size); el("pops").textContent = pops === 1 ? "1 popped." : `${pops} popped.`; }
  } else { const i = cellar.pick(aim(e)); if (i >= 0) choose(i); }
});
canvas.addEventListener("pointermove", e => {
  if (e.pointerType === "mouse") { pointer.x = e.clientX / view.W * 2 - 1; pointer.y = 1 - e.clientY / view.H * 2; if (room === "bar" && !drag) canvas.classList.toggle("tap", bar.pick(aim(e)) >= 0); }
  if (drag && e.pointerId === drag.id) setTilt(drag.tilt - (e.clientX - drag.x) * .22);
});
for (const ev of ["pointerup", "pointercancel"]) canvas.addEventListener(ev, e => {
  if (drag?.id === e.pointerId) drag = null;
  if (e.pointerId === tapId) { tapId = null; setPour(false); }
});

// ---------- inside the beer ----------
const srmIn = el("srm");
srmIn.style.setProperty("--track", `linear-gradient(90deg, ${SRM.slice(1).join(",")})`);
function setSrm(v) {
  srmIn.value = v; dive.srm = v; document.body.classList.toggle("pale", v < 13);
  const [, name, eg] = bandOf(v), pct = lightThrough(v) * 100;
  el("srm-v").textContent = v; el("srm-name").textContent = name; el("srm-eg").textContent = eg;
  el("srm-light").textContent = (pct >= 10 ? Math.round(pct) : pct >= 1 ? pct.toFixed(1) : pct.toFixed(2)) + "%";
}
srmIn.addEventListener("input", () => setSrm(+srmIn.value));
el("pourColour").addEventListener("click", () => go("bar", () => order(bar.setGuest(guestFromColour(dive.srm)), true)));

// ---------- the cellar ----------
let kegs = [];
function choose(i) { cellar.selected = i; [...el("kegs").children].forEach((k, j) => k.setAttribute("aria-pressed", j === i)); }
function brew(instant) {
  kegs = [brewOne(), brewOne(), brewOne()];
  el("kegs").replaceChildren(...kegs.map((b, i) => {
    const k = document.createElement("button"); k.type = "button"; k.className = "keg";
    k.innerHTML = "<b></b><small><i></i><span></span></small><p></p>";
    k.querySelector("b").textContent = b.name; k.querySelector("i").style.background = srmColor(b.srm);
    k.querySelector("span").textContent = `${b.kind}, ${b.abv}%, ${b.ibu} IBU`; k.querySelector("p").textContent = b.note;
    k.addEventListener("click", () => choose(i)); return k;
  }));
  choose(2); cellar.setKegs(kegs, instant); if (!instant) sound.rumble();
}
el("brewBtn").addEventListener("click", () => { if (cellar.roll === 1) brew(); });
el("tapKeg").addEventListener("click", () => go("bar", () => order(bar.setGuest(guestFromKeg(kegs[cellar.selected])), true)));

el("soundBtn").addEventListener("click", e => { sound.set(!sound.on); store.set("foamlab.sound", sound.on); showSound(); });
function showSound() { el("soundBtn").textContent = sound.on ? "Sound on" : "Sound off"; el("soundBtn").setAttribute("aria-pressed", sound.on); }
sound.on = store.get("foamlab.sound", true);

const sensors = initSensors({ setTilt, isServed: () => game.served, phoneBtn: el("phoneBtn"), lidBtn: el("lidBtn"), msg: el("sensorMsg") });

// ---------- go ----------
order(0, true); brew(true); setSrm(4); showTally(); showSound(); layout();
renderer.compile(bar.scene, bar.camera);

const put = (n, s) => { if (n.textContent !== s) n.textContent = s; };
let last = performance.now(), slow = 0, coachAt = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const gap = now - last, dt = Math.min(.05, gap / 1000); last = now;
  const t = now / 1000;
  plunge?.();
  if (room === "bar") {
    game.step(dt);
    if (game.pouring) sound.pour(true, Math.min(1, game.level));
    put(ui.head, game.headCm.toFixed(1) + " cm"); put(ui.fill, Math.round(game.level / FILL_LINE * 100) + "%"); put(ui.spill, Math.round(game.spillMl) + " ml");
    if (!game.served && now > coachAt) { const c = game.coach(); if (c !== ui.coach.textContent) { ui.coach.textContent = c; coachAt = now + 900; } }
    bar.update(dt, t, game, pointer);
  } else rooms[room].update(dt, t, pointer);
  renderer.render(rooms[room].scene, rooms[room].camera);
  // if the machine is struggling, trade sharpness for smoothness
  if (gap < 200) slow = gap > 26 ? slow + 1 : Math.max(0, slow - 2);
  if (slow > 45 && dpr > .8) { dpr = Math.max(.75, dpr * .8); slow = 0; layout(); }
}
requestAnimationFrame(now => { last = now; loop(now); window.foamReady = true; el("cover").classList.add("gone"); });
