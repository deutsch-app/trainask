// "nach Hause", "to work": your own places become their addresses before anything is asked. Pure.

import type { MyPlaces } from "../../core/storage.ts";

type PlaceName = keyof MyPlaces;
const NEXT = "(?=\\s*(?:$|[.!?;)]|,(?!\\s*also(?!\\p{L}))|\\s(?:um|at\\s+\\d|by|bis|gegen|before|vor|in|on|am|ab|von|from|nach|to|zu[mr]?|morgen|übermorgen|heute|jetzt|sofort|now|tomorrow|today|tonight|asap|mit|with|ohne|without|via|über|und|and|bitte|please|schnell|fast|spätestens|sein|fahren|kommen|gehen|reisen|muss|will|möchte|kommt|komme|(?:mon|diens|donners|frei|sams|sonn)tags?|mittwochs?|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?!\\p{L})))";
const PLACES: [PlaceName, "from" | "to", boolean, string][] = [ // [place, start or destination, German, words]
  ["home", "from", true, `(?:von|ab)\\s+(?:zu\\s*hause|daheim)`], ["home", "from", false, `from\\s+(?:my\\s+)?home`],
  ["home", "to", true, `(?:zurück\\s+)?(?:nach\\s*hause?|zu\\s*hause|daheim|(?<=(?:mich|uns|will|muss|möchte|jetzt|wieder)\\s+)heim|^\\s*heim\\s*$)`], ["home", "to", false, `(?:back\\s+)?to\\s+(?:my\\s+)?home|(?<=^\\s*|\\b(?:me|us|go|get|going|getting|drive|back|way|be|come|train|bus|ride|return)\\s+)home`],
  ["work", "from", true, `(?:von|ab)\\s+(?:der\\s+|meiner\\s+)?arbeit|(?:vom|aus\\s+dem|ab)\\s+büro`], ["work", "from", false, `from\\s+(?:work|(?:my\\s+|the\\s+)?office)`],
  ["work", "to", true, `(?:zur|in\\s+die|auf|zu\\s+meiner)\\s+arbeit|(?:ins|zum|in\\s+mein)\\s+büro`], ["work", "to", false, `to\\s+(?:work|(?:my\\s+|the\\s+)?(?:office|job))`],
  ["work", "to", true, `^\\s*(?:arbeit|büro)`], ["work", "to", false, `^\\s*(?:work|office)`],
];
const MINE = PLACES.map(([place, role, german, words]) => ({ place, role, german, re: new RegExp(`(?<![\\p{L}\\d-])(?:${words})${NEXT}`, "iu") }));

/** "take me home" -> "take me to Neckarstraße 15, Darmstadt". missing: "home" or "work" if you haven't saved it yet. */
export function withPlaces(text: string, saved: MyPlaces): { text: string; missing: PlaceName | null } {
  let missing: PlaceName | null = null;
  for (const { place, role, german, re } of MINE) {
    if (!re.test(text)) continue;
    const address = saved[place];
    if (!address) { missing ??= place; continue; }
    text = text.replace(re, () => `${role === "from" ? (german ? "von" : "from") : german ? "nach" : "to"} ${address}`);
  }
  return { text, missing };
}
