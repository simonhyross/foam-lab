// Tilting with real things: a phone's motion sensor, or a MacBook lid through foamlab_hinge.py.
export function initSensors({ setTilt, isServed, phoneBtn, lidBtn, msg }) {
  const say = s => { msg.textContent = s || ""; msg.hidden = !s; };
  const clampTilt = v => Math.max(0, Math.min(40, v));

  // ---- phone
  const phone = { on: false, base: null, smooth: null };
  const touch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  let framed = false; try { framed = window.top !== window.self; } catch { framed = true; }   // embedded pages get no motion data
  if ("DeviceOrientationEvent" in window && touch && !framed) phoneBtn.hidden = false;
  function rollOf(e) {   // left/right roll relative to the screen, whichever way the phone is turned
    const a = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
    if (a === 90) return e.beta;
    if (a === -90 || a === 270) return -e.beta;
    if (a === 180) return -e.gamma;
    return e.gamma;
  }
  function onOrient(e) {
    if (e.gamma == null) return;
    const roll = rollOf(e);
    phone.base ??= roll;
    phone.smooth = phone.smooth == null ? roll : phone.smooth + (roll - phone.smooth) * 0.3;
    if (!isServed()) setTilt(clampTilt(phone.base - phone.smooth));
  }
  function phoneStop(text) {
    phone.on = false; removeEventListener("deviceorientation", onOrient);
    phoneBtn.textContent = "Tilt with your phone"; phoneBtn.classList.remove("on"); say(text);
  }
  phoneBtn.addEventListener("click", async () => {
    if (phone.on) return phoneStop("");
    try {
      if (typeof DeviceOrientationEvent.requestPermission === "function" && await DeviceOrientationEvent.requestPermission() !== "granted")
        return phoneStop("Motion access was declined. On iPhone, reload the page and tap Allow.");
    } catch { return phoneStop("This browser would not share motion data."); }
    phone.on = true; phone.base = phone.smooth = null;
    addEventListener("deviceorientation", onOrient);
    phoneBtn.textContent = "Stop phone tilt"; phoneBtn.classList.add("on");
    say("Upright is how you're holding it now. Roll left to tip the glass.");
    setTimeout(() => { if (phone.on && phone.base == null) phoneStop("No motion data came through. This device may not have a motion sensor."); }, 1500);
  });

  // ---- MacBook lid, only when served by foamlab_hinge.py
  const lid = { on: false, base: null, src: null, smooth: null };
  if (["localhost", "127.0.0.1"].includes(location.hostname) && !touch) lidBtn.hidden = false;
  function lidStop(text) {
    lid.on = false; lid.src?.close(); lid.src = null;
    lidBtn.textContent = "Tilt with the lid"; lidBtn.classList.remove("on"); say(text);
  }
  lidBtn.addEventListener("click", () => {
    if (lid.on) return lidStop("");
    lid.on = true; lid.base = lid.smooth = null;
    lidBtn.textContent = "Stop lid tilt"; lidBtn.classList.add("on");
    say("Connecting to the hinge sensor…");
    lid.src = new EventSource("/angle");
    lid.src.onmessage = e => {
      const d = JSON.parse(e.data);
      if (d.angle == null) { if (d.error) lidStop(d.error); return; }
      lid.base ??= d.angle;                                  // where the lid is now = upright glass
      lid.smooth = lid.smooth == null ? d.angle : lid.smooth + (d.angle - lid.smooth) * 0.35;
      if (!isServed()) setTilt(clampTilt(lid.base - lid.smooth));
      say(`Lid at ${Math.round(d.angle)}°, glass upright at ${Math.round(lid.base)}°. Close the screen toward you to tip the glass.`);
    };
    lid.src.onerror = () => lidStop("Lost the hinge sensor. Is foamlab_hinge.py still running?");
  });

  // a new glass means a new "upright" for phones
  return { recentre() { phone.base = phone.smooth = null; } };
}
