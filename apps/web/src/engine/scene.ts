// What the animated kitchen should show for one stage of a recipe. Pure functions: no React, no randomness.
//
// Every stage already carries the words of what Dadi did (title, instruction, her quote, the look-for cue, the ingredient).
// This reads those words, in English, Hinglish and Devanagari, and decides: which vessel is on the counter, how high the flame
// is, which tool is in her hand, what the ingredient looks like, and what is already in the pan from earlier stages.
// It works for any recipe. An ingredient it has never heard of still gets a jar and a colour, never a blank.
import type { Stage } from "./arcade";

export type Heat = "off" | "low" | "medium" | "high";
export type Vessel = "kadhai" | "pot" | "tawa" | "cooker" | "bowl" | "board";
export type Action = "pour" | "add" | "stir" | "chop" | "grate" | "mix" | "roll" | "grind" | "wait" | "serve";
export type Tool = "karchhi" | "ladle" | "knife" | "grater" | "rolling-pin" | "tongs" | "lid" | "mortar" | "plate" | "strainer";
export type Form = "liquid" | "shreds" | "powder" | "chunks" | "grains" | "leaves" | "nuts" | "seeds";

export interface Item { key: string; label: string; color: string; top: string; form: Form }

const I = (key: string, label: string, color: string, top: string, form: Form): Item => ({ key, label, color, top, form });

/** The patterns match English, Hinglish and Devanagari spellings. No \b: it does not work for Devanagari. */
const ITEMS: [RegExp, Item][] = [
  [/ghee|घी|clarified/, I("ghee", "Ghee", "#f4be3a", "#fbd877", "liquid")],
  [/oil|\btel\b|तेल/, I("oil", "Oil", "#e8c547", "#f4dc7a", "liquid")],
  [/milk|doodh|dudh|दूध|malai|cream|मलाई/, I("milk", "Milk", "#f5f0e4", "#ffffff", "liquid")],
  [/curd|dahi|yogurt|yoghurt|दही|buttermilk|chaas|छाछ/, I("curd", "Curd", "#fbf7ee", "#ffffff", "liquid")],
  [/water|\bpani\b|पानी|stock/, I("water", "Water", "#b9dcee", "#dff1f8", "liquid")],
  [/gajar|carrot|गाजर/, I("gajar", "Carrot", "#ee6a12", "#f58a45", "shreds")],
  [/khoya|mawa|maava|मावा|खोया/, I("khoya", "Khoya", "#efdcae", "#f7ecc9", "chunks")],
  [/jaggery|\bgud\b|गुड़|गुड/, I("gud", "Jaggery", "#a8641e", "#c98438", "chunks")],
  [/sugar|cheeni|chini|shakkar|चीनी|शक्कर/, I("sugar", "Sugar", "#f2efe6", "#ffffff", "powder")],
  [/elaichi|cardamom|इलायची/, I("elaichi", "Cardamom", "#8fae6a", "#b0cc8c", "seeds")],
  [/kaju|badam|almond|cashew|pista|pistachio|kishmish|raisin|walnut|akhrot|dry ?fruit|मेवा|काजू|बादाम|किशमिश|पिस्ता/, I("nuts", "Dry fruits", "#c9954a", "#e3b878", "nuts")],
  [/haldi|turmeric|हल्दी/, I("haldi", "Turmeric", "#e0a100", "#f2c24a", "powder")],
  [/lal ?mirch|chilli|chili|mirch|मिर्च/, I("mirch", "Chilli", "#c0361a", "#dd5a3a", "powder")],
  [/jeera|cumin|जीरा|rai|mustard|sarson|सरसों|राई|ajwain|अजवाइन/, I("jeera", "Cumin", "#8a6a3a", "#b08c58", "seeds")],
  [/garam ?masala|masala|मसाला|spice/, I("masala", "Masala", "#b8451a", "#d4622f", "powder")],
  [/namak|salt|नमक/, I("namak", "Salt", "#efefef", "#ffffff", "powder")],
  [/besan|बेसन|atta|आटा|maida|मैदा|flour|suji|sooji|semolina|सूजी/, I("atta", "Flour", "#efe1b9", "#f8efd2", "powder")],
  [/rice|chawal|चावल|poha|पोहा|oats|daliya|दलिया/, I("rice", "Rice", "#f6f2e4", "#ffffff", "grains")],
  [/dal|दाल|lentil|moong|masoor|toor|urad|chana/, I("dal", "Dal", "#e3b53b", "#f0cd6a", "grains")],
  [/paneer|पनीर|tofu/, I("paneer", "Paneer", "#f7f4e8", "#ffffff", "chunks")],
  [/onion|pyaz|pyaaz|प्याज/, I("pyaz", "Onion", "#c58aa8", "#e1b2c9", "chunks")],
  [/tomato|tamatar|टमाटर/, I("tamatar", "Tomato", "#d8412b", "#ee6a52", "chunks")],
  [/potato|aloo|आलू/, I("aloo", "Potato", "#e3c27b", "#f1d9a0", "chunks")],
  [/peas|matar|मटर|beans|rajma|राजमा|chole|छोले/, I("matar", "Peas", "#6fa33f", "#93c364", "grains")],
  [/ginger|adrak|अदरक|garlic|lahsun|लहसुन/, I("adrak", "Ginger-garlic", "#d9c283", "#ebdba9", "chunks")],
  [/coriander|dhania|धनिया|mint|pudina|पुदीना|palak|spinach|पालक|methi|मेथी|curry ?leaf|kadi ?patta|कड़ी ?पत्ता|leaves|leaf/, I("hara", "Greens", "#4f8a3a", "#78b05c", "leaves")],
  [/coconut|nariyal|नारियल/, I("nariyal", "Coconut", "#f1ead6", "#ffffff", "shreds")],
  [/lemon|nimbu|नींबू|lime/, I("nimbu", "Lemon", "#e6d33a", "#f3e872", "liquid")],
  [/tea|chai|चाय|coffee/, I("chai", "Tea", "#9a5b2a", "#bb7c48", "liquid")],
  [/egg|anda|अंडा/, I("anda", "Egg", "#f7e4a2", "#fff1c2", "liquid")],
  [/dough|aata|गूंध|गुंथ|knead/, I("dough", "Dough", "#ecd9a8", "#f6e8c4", "chunks")],
];

const FALLBACKS = ["#b06a3a", "#8a7a3a", "#a05a7a", "#5a8aa0", "#7a8a4a", "#a0803a"];

/** A look for an ingredient name. Unknown names still get a stable colour so a new recipe never shows a blank jar. */
export function itemFor(name: string | null): Item | null {
  const n = (name ?? "").trim().toLowerCase();
  if (!n) return null;
  for (const [re, item] of ITEMS) if (re.test(n)) return { ...item, label: name!.trim().length <= 14 ? name!.trim() : item.label };
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const color = FALLBACKS[h % FALLBACKS.length];
  return { key: `x${h % 997}`, label: name!.trim().slice(0, 14), color, top: color, form: "powder" };
}

export interface Scene {
  action: Action;
  vessel: Vessel;
  heat: Heat;
  tools: Tool[];
  /** What is being poured or handled in this stage. */
  ingredient: Item | null;
  /** What is already in the pan from earlier stages, oldest first. */
  pan: Item[];
  /** 0..1: how full the pan looks before this stage. */
  fill: number;
  lid: boolean;
  /** Short plain-words line saying what the picture shows. */
  caption: string;
}

const has = (text: string, re: RegExp) => re.test(text);
const textOf = (s: Stage) => [s.title, s.instruction, s.quote, s.checkpoint ?? "", s.ingredient ?? ""].join(" ").toLowerCase();

function actionOf(s: Stage, t: string): Action {
  if (s.kind === "pour") return "pour";
  if (has(t, /grate|kadukas|kaddukas|कद्दूकस|कद्दू कस/)) return "grate";
  if (has(t, /chop|cut|slice|dice|kaat|काट|mince|peel|छील/)) return "chop";
  if (has(t, /roll|belan|बेल/)) return "roll";
  if (has(t, /knead|mix|whisk|beat|गूंध|मिला|फेंट|combine/) && !has(t, /stir/)) return "mix";
  if (has(t, /grind|crush|pound|blend|pees|पीस|कूट|मिक्सी/)) return "grind";
  if (s.category === "serve" || has(t, /serve|plate|garnish|परोस|सजा/)) return "serve";
  if (s.category === "stir" || has(t, /stir|chala|चला|bhun|भून|saute|fry|roast|sauté|mash|घोट/)) return "stir";
  if (s.category === "wait" || has(t, /wait|rest|simmer|boil|cook|pak|उबाल|पका|ढक|cover|seeti|सीटी/)) return "wait";
  if (s.category === "add" || s.ingredient) return "add";
  return "wait";
}

function vesselOf(a: Action, t: string): Vessel {
  if (a === "chop" || a === "grate" || a === "roll") return "board";
  if (a === "mix" || a === "grind") return "bowl";
  if (has(t, /pressure ?cooker|cooker|कुकर|seeti|सीटी/)) return "cooker";
  if (has(t, /tawa|tava|तवा|dosa|chilla|paratha|पराठ|roti|chapati|chapatti/)) return "tawa";
  if (has(t, /patila|pateela|पतीला|saucepan|\bpot\b|boil|उबाल|rice|chawal|चावल|tea|chai|चाय/)) return "pot";
  return "kadhai";
}

function heatOf(a: Action, t: string): Heat {
  if (a === "chop" || a === "grate" || a === "roll" || a === "mix" || a === "grind" || a === "serve") return "off";
  if (has(t, /low|slow|dhimi|dheemi|धीमी|धीमे|simmer|gentle|halki|हल्की/)) return "low";
  if (has(t, /high|tez|तेज़|तेज|roast|crackle|तड़क|tadka|तड़का|chhaunk|छौंक/)) return "high";
  return "medium";
}

function toolsOf(a: Action, t: string, lid: boolean): Tool[] {
  const out: Tool[] = [];
  if (a === "stir" || a === "add" || a === "pour" || a === "wait") out.push(has(t, /ladle|kadchhi|कलछ|soup|dal|दाल/) ? "ladle" : "karchhi");
  if (a === "chop") out.push("knife");
  if (a === "grate") out.push("grater");
  if (a === "roll") out.push("rolling-pin");
  if (a === "grind") out.push("mortar");
  if (a === "serve") out.push("plate");
  if (has(t, /tongs|chimta|चिमटा|flip|पलट/)) out.push("tongs");
  if (has(t, /strain|chhan|छान|sieve/)) out.push("strainer");
  if (lid) out.push("lid");
  return out;
}

const CAPTION: Record<Action, (i: Item | null) => string> = {
  pour: (i) => `Pour the ${i?.label.toLowerCase() ?? "ingredient"} into the pan`,
  add: (i) => `Add the ${i?.label.toLowerCase() ?? "ingredient"}`,
  stir: () => "Stir while it cooks",
  chop: (i) => `Chop the ${i?.label.toLowerCase() ?? "ingredients"}`,
  grate: (i) => `Grate the ${i?.label.toLowerCase() ?? "ingredient"}`,
  mix: () => "Mix it together",
  roll: () => "Roll it out",
  grind: () => "Grind it",
  wait: () => "Let it cook",
  serve: () => "Serve it",
};

/** The scene for stage `index` of `stages`. `index` is a position in the array, not the stage number. */
export function sceneFor(stages: Stage[], index: number): Scene {
  const s = stages[Math.max(0, Math.min(index, stages.length - 1))];
  const t = textOf(s);
  const action = actionOf(s, t);
  const lid = action === "wait" && has(t, /cover|lid|dhak|ढक|simmer|seeti|सीटी|cooker|कुकर/);
  const ingredient = itemFor(s.pours[0]?.ingredient ?? s.ingredient);
  const pan: Item[] = [];
  for (const prev of stages.slice(0, Math.max(0, index))) {
    const it = itemFor(prev.pours[0]?.ingredient ?? prev.ingredient);
    const pt = textOf(prev);
    const cooking = prev.kind === "pour" || prev.category === "add" || prev.category === "stir" || prev.category === "wait";
    const prep = has(pt, /grate|chop|cut|slice|peel|kadukas|कद्दूकस|काट/) && prev.kind !== "pour";
    if (it && cooking && !prep && !pan.some((p) => p.key === it.key)) pan.push(it);
  }
  const fill = Math.min(0.78, pan.reduce((n, p) => n + (p.form === "liquid" ? 0.2 : 0.14), 0.06));
  const vessel = vesselOf(action, t);
  const heat = heatOf(action, t);
  return { action, vessel, heat, tools: toolsOf(action, t, lid), ingredient, pan, fill, lid, caption: CAPTION[action](ingredient) };
}

/** Every ingredient the recipe uses, once each, in order. These are the jars on the shelf. */
export function recipeIngredients(stages: Stage[]): Item[] {
  const out: Item[] = [];
  for (const s of stages) {
    const it = itemFor(s.pours[0]?.ingredient ?? s.ingredient);
    if (it && !out.some((o) => o.key === it.key)) out.push(it);
  }
  return out;
}

/** Every tool the recipe uses, once each. These hang on the wall. Always includes the karchhi. */
export function recipeTools(stages: Stage[]): Tool[] {
  const out: Tool[] = ["karchhi"];
  stages.forEach((_, i) => { for (const t of sceneFor(stages, i).tools) if (!out.includes(t)) out.push(t); });
  return out;
}

/** Fraction of the way to full for a pour, clamped. */
export const fraction = (value: number, max: number) => (max > 0 ? Math.max(0, Math.min(1, value / max)) : 0);
