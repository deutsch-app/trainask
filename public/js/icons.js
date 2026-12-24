// All symbols as inline SVG (no emoji: they look different on every phone and screen readers read them out).

const P = {
  train: '<rect x="5" y="3" width="14" height="14" rx="4"/><path d="M5 11h14M8 17l-2.500 4M16 17l2.500 4M9 14h.01M15 14h.01"/>',
  tram: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M6 12h12M12 6V3M8 3h8M9 18l-2 3M15 18l2 3M9.500 15h.01M14.500 15h.01"/>',
  bus: '<rect x="4" y="4" width="16" height="13" rx="3"/><path d="M4 11h16M7 17v3M17 17v3M8 14h.01M16 14h.01"/>',
  ferry: '<path d="M4 14l8-3 8 3-2 5H6zM7 12V7h10v5M12 7V4"/>',
  walk: '<circle cx="13" cy="4" r="1.600"/><path d="M12.500 8l-2 6 3.500 3 1 5M10.500 14l-1 3.500-3 4M12.500 8l-4 2-1 3.500M12.500 8l2.500 3.500 3 1"/>',
  run: '<circle cx="15" cy="4" r="1.600"/><path d="M13.500 8l-3.500 5 4 2.500-1 5.500M10 13l-2 4H4M13.500 8L9 7.500 6.500 10.500M13.500 8l2.500 3.500h3.500"/>',
  still: '<circle cx="12" cy="4" r="1.600"/><path d="M12 8v7M12 15l-2 6M12 15l2 6M12 8.500l-3 5M12 8.500l3 5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  work: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5h6v3M3 13h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s7-6.500 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>',
  alert: '<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7"/>',
  swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
  exit: '<path d="M13 4H5v16h8M10 12h11M17 8l4 4-4 4"/>',
  flag: '<path d="M6 21V4h12l-2.500 4L18 12H6"/>',
  map: '<path d="M9 4L3 6.500v13L9 17l6 3 6-2.500v-13L15 7zM9 4v13M15 7v13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  play: '<path d="M7 4.500v15l12-7.500z" fill="currentColor"/>',
  key: '<circle cx="8" cy="15" r="4.500"/><path d="M11.500 11.500L20 3M16 7l3 3M13.500 9.500l2 2"/>',
  bug: '<rect x="7" y="8" width="10" height="12" rx="5"/><path d="M9 8a3 3 0 0 1 6 0M12 12v8M3 14h4M17 14h4M4 8l3 2.500M20 8l-3 2.500M4 20l3.500-2.500M20 20l-3.500-2.500"/>',
  github: '<path stroke="none" fill="currentColor" d="M12 2C6.480 2 2 6.580 2 12.250c0 4.530 2.870 8.370 6.840 9.730.5.1.680-.220.680-.490v-1.700c-2.780.620-3.370-1.370-3.370-1.370-.450-1.180-1.110-1.500-1.110-1.500-.910-.630.070-.620.070-.620 1 .070 1.530 1.060 1.530 1.060.9 1.570 2.350 1.120 2.920.850.090-.660.350-1.120.630-1.370-2.220-.260-4.560-1.140-4.560-5.070 0-1.120.390-2.030 1.030-2.750-.1-.260-.450-1.300.1-2.710 0 0 .840-.280 2.750 1.050a9.300 9.300 0 0 1 5 0c1.910-1.330 2.750-1.050 2.750-1.050.550 1.410.2 2.450.1 2.710.640.720 1.030 1.630 1.030 2.750 0 3.940-2.340 4.810-4.570 5.060.360.320.680.940.680 1.900v2.820c0 .270.180.590.690.490A10.100 10.100 0 0 0 22 12.250C22 6.580 17.520 2 12 2z"/>',
  star: '<path d="M12 3.500l2.600 5.500 6 .800-4.400 4.200 1.100 6L12 17.100 6.700 20l1.100-6L3.400 9.800l6-.800z"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.600 2.200c-.700.400-1.100.900-1.100 1.800M12 17h.01"/>',
  stairs: '<path d="M4 20h4v-4h4v-4h4V8h4"/>',
  lift: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9.500 10L12 7l2.500 3M9.500 14l2.500 3 2.500-3"/>',
  split: '<path d="M12 21v-8M12 13L6 6M12 13l6-7M6 10V6h4M18 10V6h-4"/>',
  speak: '<path d="M4 9.500v5h4l5 4v-13l-5 4zM16.500 9a4 4 0 0 1 0 6"/>',
  share: '<path d="M12 15V4M8 7.500L12 4l4 3.500M6 11H5v9h14v-9h-1"/>',
};

export const icon = (name, size = 24) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;

/** Fill <i data-icon="name"> placeholders in index.html. */
export function fillIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = icon(el.dataset.icon, el.dataset.size || 24); });
}
