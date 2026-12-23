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
  share: '<path d="M12 15V4M8 7.500L12 4l4 3.500M6 11H5v9h14v-9h-1"/>',
};

export const icon = (name, size = 24) =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;

/** Fill <i data-icon="name"> placeholders in index.html. */
export function fillIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => { el.innerHTML = icon(el.dataset.icon, el.dataset.size || 24); });
}
