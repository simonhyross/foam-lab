// Beer facts shared by every room: colour table, styles, and the imaginary keg generator.

// SRM -> sRGB, index 1..40
export const SRM = ["#FFE699","#FFE699","#FFD878","#FFCA5A","#FFBF42","#FBB123","#F8A600","#F39C00","#EA8F00","#E58500","#DE7C00","#D77200","#CF6900","#CB6200","#C35900","#BB5100","#B54C00","#B04500","#A63E00","#A13700","#9B3200","#952D00","#8E2900","#882300","#821E00","#7B1A00","#771900","#701400","#6A0E00","#660D00","#5E0B00","#5A0A02","#600903","#520907","#4C0505","#470606","#440607","#3F0708","#3B0607","#3A070B","#36080A"];
export const srmColor = s => SRM[Math.max(1, Math.min(40, Math.round(s)))];

export const STYLES = [
  { name: "Pilsner", tag: "PILS", srm: 3, head: 3.0, foamy: 1.00, decay: 0.050, foam: "#fbf5e6", note: "Crisp and pale. A proper three-finger crown." },
  { name: "Hefeweizen", tag: "HEFE", srm: 5, head: 4.0, foamy: 1.35, decay: 0.035, foam: "#fdf8ec", note: "Wheat beer foams like mad. Go slow and keep it tilted.", haze: 1 },
  { name: "West Coast IPA", tag: "IPA", srm: 8, head: 2.0, foamy: 0.85, decay: 0.060, foam: "#f9efd8", note: "Two centimetres. Do not drown the hops in foam." },
  { name: "Irish Red", tag: "RED", srm: 16, head: 1.8, foamy: 0.80, decay: 0.055, foam: "#f3e2c4", note: "Modest head, deep copper body." },
  { name: "Dry Stout", tag: "STOUT", srm: 40, head: 1.5, foamy: 0.70, decay: 0.022, foam: "#e8d1aa", note: "Tight tan head. It settles slowly, so be patient.", sinks: true }
];

export const BANDS = [
  [2, "Straw", "Light lager, Berliner Weisse"],
  [4, "Gold", "Pilsner, Kölsch, Helles"],
  [6, "Deep gold", "Hefeweizen, Blonde ale, Saison"],
  [9, "Amber gold", "Pale ale, West Coast IPA"],
  [14, "Amber", "Märzen, Vienna lager, ESB"],
  [19, "Copper", "Irish red, Amber ale, Bock"],
  [26, "Brown", "Brown ale, Dunkel, Doppelbock"],
  [34, "Dark brown", "Porter, Schwarzbier"],
  [40, "Black", "Dry stout, Imperial stout"]
];
export const bandOf = srm => BANDS.find(b => srm <= b[0]) || BANDS[BANDS.length - 1];

// SRM is defined as 12.7 x the absorbance of 430 nm light through 1 cm of beer.
export const lightThrough = srm => Math.pow(10, -srm / 12.7);

const ADJ = ["Foggy", "Sleepy", "Velvet", "Rusty", "Midnight", "Grumpy", "Second-Hand", "Tidal", "Lazy", "Copper", "Feral", "Polite", "Thundering", "Quiet", "Haunted", "Unreasonable", "Barnyard", "Lunar", "Tuesday", "Crooked"];
const NOUN = ["Lighthouse", "Badger", "Accordion", "Harbour", "Orchard", "Typewriter", "Moth", "Parade", "Canal", "Weathervane", "Pigeon", "Allotment", "Bicycle", "Lantern", "Ferry", "Bassoon", "Goat", "Signal Box", "Hedge", "Toboggan"];
const KINDS = [
  { k: "Pilsner", abv: [4.4, 5.2], ibu: [25, 40], srm: [2, 4], head: 3.0, foamy: 1.0 },
  { k: "Hazy IPA", abv: [6.0, 7.2], ibu: [30, 55], srm: [4, 6], head: 2.0, foamy: 0.95, haze: 1 },
  { k: "West Coast IPA", abv: [6.2, 7.5], ibu: [55, 75], srm: [6, 10], head: 2.0, foamy: 0.85 },
  { k: "Saison", abv: [5.5, 7.0], ibu: [20, 35], srm: [4, 8], head: 3.5, foamy: 1.25, haze: .5 },
  { k: "Amber Ale", abv: [4.8, 6.0], ibu: [25, 40], srm: [11, 17], head: 2.0, foamy: 0.85 },
  { k: "Brown Ale", abv: [4.4, 5.8], ibu: [18, 30], srm: [18, 30], head: 1.8, foamy: 0.8 },
  { k: "Porter", abv: [5.0, 6.5], ibu: [25, 40], srm: [25, 35], head: 2.0, foamy: 0.8 },
  { k: "Oatmeal Stout", abv: [4.5, 6.0], ibu: [25, 40], srm: [30, 40], head: 2.2, foamy: 0.75, sinks: true },
  { k: "Sour Gose", abv: [4.2, 4.8], ibu: [5, 12], srm: [3, 4], head: 1.5, foamy: 1.1, haze: .7 },
  { k: "Barleywine", abv: [9.5, 12], ibu: [50, 90], srm: [12, 22], head: 1.2, foamy: 0.7 }
];
const NOTES = ["grapefruit pith", "fresh bread", "a whisper of clove", "toffee", "pine needles", "dark chocolate", "lemon zest", "wet stone", "stone fruit", "roasted coffee", "honey", "toasted oats", "black pepper", "mango", "brown sugar", "sea salt", "dried fig", "rye crackers"];
const FINISH = ["Finishes dry and snappy.", "Long, warming finish.", "Clean finish, dangerously easy.", "Bitter enough to make a point.", "Soft and pillowy on the tongue.", "Tart finish that wakes you up."];
const pick = a => a[Math.floor(Math.random() * a.length)];
const between = ([a, b]) => a + Math.random() * (b - a);

export function brewOne() {
  const kind = pick(KINDS);
  const n1 = pick(NOTES);
  let n2 = pick(NOTES);
  while (n2 === n1) n2 = pick(NOTES);
  return {
    name: `${pick(ADJ)} ${pick(NOUN)}`, kind: kind.k, recipe: kind,
    abv: between(kind.abv).toFixed(1), ibu: Math.round(between(kind.ibu)), srm: Math.round(between(kind.srm)),
    note: `Notes of ${n1} and ${n2}. ${pick(FINISH)}`
  };
}

const foamFor = srm => srm > 28 ? "#e8d1aa" : srm > 14 ? "#f3e2c4" : "#fbf3e0";

// Turn a cellar keg, or a colour found inside the beer, into something the guest tap can pour.
export function guestFromKeg(b) {
  const r = b.recipe;
  return { name: b.name, tag: "GUEST", srm: b.srm, head: r.head, foamy: r.foamy, decay: b.srm > 28 ? 0.025 : 0.05, foam: foamFor(b.srm), haze: r.haze, sinks: r.sinks, note: `${b.kind}, ${b.abv}%, straight from the cellar.` };
}
export function guestFromColour(srm) {
  const [, name, eg] = bandOf(srm);
  return { name: `House ${name}`, tag: "GUEST", srm, head: 2.5, foamy: 0.95, decay: srm > 28 ? 0.025 : 0.05, foam: foamFor(srm), sinks: srm > 34, note: `SRM ${srm}, somewhere near ${eg.split(",")[0]}.` };
}
