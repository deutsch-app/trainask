// The background: OpenFreeMap's style "fiord" in the app's petrol instead of its violet blue. The same map, other hues and darker ground.

import type { StyleSpecification } from "maplibre-gl";

const STYLE = "https://tiles.openfreemap.org/styles/fiord";
const FLAT: Partial<Record<string, string>> = { "#45516e": "#112d3c", "#38435c": "#0a1c29", "#3c4357": "#1b3a4a", "#3d4355": "#1b3a4a" };

export function atNight(style: StyleSpecification): StyleSpecification {
  const layers = style.layers.map((layer) => {
    if (!layer.paint) return layer;
    const dark = layer.type === "symbol" ? 1 : 0.62;
    const paint: unknown = JSON.parse(JSON.stringify(layer.paint)
      .replace(/hsl(a?)\(2[0-3]\d,(\d+)%,(\d+)%/g, (_, alpha: string, sat: string, light: string) => `hsl${alpha}(202,${sat}%,${Math.round(Number(light) * dark)}%`)
      .replace(/#[\da-f]{6}/gi, (c) => FLAT[c.toLowerCase()] ?? c));
    return { ...layer, paint } as typeof layer;
  });
  return { ...style, layers };
}

let night: Promise<StyleSpecification | null> | null = null;
/** null: it can't be loaded now. Loaded once. */
export function nightStyle(): Promise<StyleSpecification | null> {
  return (night ??= fetch(STYLE, { signal: AbortSignal.timeout(10_000) }).then(async (r) => {
    if (!r.ok) throw new Error(`style: ${r.status}`);
    const style = (await r.json()) as StyleSpecification;
    try { return atNight(style); } catch { return style; } // they changed it: the original is better than nothing
  }).catch(() => { night = null; return null; }));
}
