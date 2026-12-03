const stroke = (inner) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const fill = (d) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;

export const icons = {
  home: stroke('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h5v-6h4v6h5V9.5"/>'),
  search: stroke('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  library: stroke('<path d="M5 3v18M10 3v18"/><path d="m14.5 3.6 5.5 17"/>'),
  settings: stroke(
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  ),
  play: fill('M7 4.6v14.8c0 .8.9 1.3 1.6.8l11.3-7.4a1 1 0 0 0 0-1.6L8.6 3.8C7.9 3.3 7 3.8 7 4.6z'),
  pause: fill('M6 4h4v16H6zM14 4h4v16h-4z'),
  next: fill('M5 5.2v13.6c0 .8.9 1.2 1.5.7L15 13v6h3V5h-3v6L6.5 4.5C5.9 4 5 4.4 5 5.2z'),
  prev: fill('M19 5.2v13.6c0 .8-.9 1.2-1.5.7L9 13v6H6V5h3v6l8.5-6.5c.6-.5 1.5-.1 1.5.7z'),
  shuffle: stroke('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
  repeat: stroke('<path d="m17 1 4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="m7 23-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'),
  heart: stroke(
    '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
  ),
  devices: stroke('<rect x="2" y="4" width="13" height="10" rx="1.5"/><path d="M6 18h5"/><rect x="17" y="8" width="5" height="12" rx="1"/>'),
  volume: stroke('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'),
  chevronDown: stroke('<path d="m6 9 6 6 6-6"/>'),
  music: stroke('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
  get logo() {
    return `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#1c1613"/><circle cx="20" cy="20" r="15.5" fill="none" stroke="#3a2e26" stroke-width="1"/><circle cx="20" cy="20" r="12.5" fill="none" stroke="#3a2e26" stroke-width="1"/><path d="M8 14a14 14 0 0 1 8-6.4" stroke="#6b5a4c" stroke-width="1.6" stroke-linecap="round" fill="none"/><circle cx="20" cy="20" r="7.5" fill="#d8572a"/><circle cx="20" cy="20" r="1.6" fill="#f4ead8"/></svg>`;
  },
};
