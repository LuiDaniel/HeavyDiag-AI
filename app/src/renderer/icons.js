/* Iconos lineales propios (24×24, trazo 1.75). Uso: ic('home') */
window.ICONS = {
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  excavator:'<path d="M3 18h11"/><rect x="2.5" y="15" width="12" height="5" rx="2.5"/><path d="M4 15v-3h6v3"/><path d="M7 12V8h3l1 4"/><path d="M10 12l6-6 4 5"/><path d="M20 11l1.5 3.5h-3.2"/>',
  pulse:'<path d="M3 12h4l2.5-6 4 12 2.5-6h5"/>',
  library:'<path d="M4 4h4v16H4z"/><path d="M10 4h4v16h-4z"/><path d="m16.2 4.6 3.8-1 3 15.4-3.8 1z" transform="translate(-2.2 .6)"/>',
  barcode:'<path d="M4 6v12M7 6v12M11 6v12M14 6v12M18 6v12M20 6v12"/><path d="M2 4V2h3M22 4V2h-3M2 20v2h3M22 20v2h-3" opacity=".5"/>',
  schematic:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h3v6h4V9h3"/><circle cx="7" cy="9" r="1"/><circle cx="17" cy="9" r="1"/>',
  upload:'<path d="M12 15V4"/><path d="m7 8 5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  sparkle:'<path d="M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.5l-1.8-5L5 9.7l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  history:'<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v4h4"/><path d="M12 7.5V12l3 2"/>',
  report:'<path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path d="M14 2v5h5"/><path d="M8 13h8M8 17h5"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  chev:'<path d="m9 6 6 6-6 6"/>',
  chevl:'<path d="m15 6-6 6 6 6"/>',
  chevd:'<path d="m6 9 6 6 6-6"/>',
  check:'<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  checkc:'<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.7L16 9.6"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  min:'<path d="M5 12h14"/>',
  max:'<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  alert:'<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.2v.1"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.1"/>',
  shield:'<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file:'<path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path d="M14 2v5h5"/>',
  doc:'<path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path d="M14 2v5h5M8 12h8M8 16h8"/>',
  ext:'<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  wifi:'<path d="M2 8.5a15 15 0 0 1 20 0"/><path d="M5 12a10 10 0 0 1 14 0"/><path d="M8.5 15.5a5 5 0 0 1 7 0"/><path d="M12 19h.01"/>',
  wifioff:'<path d="M3 3l18 18"/><path d="M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 4-2.4M2 8.5A15 15 0 0 1 7 5.6M14 9.4a10 10 0 0 1 5 2.6M17.5 6a15 15 0 0 1 4.5 2.5"/><path d="M12 19h.01"/>',
  db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  cpu:'<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  zoomin:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/>',
  zoomout:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>',
  rotate:'<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v4h-4"/>',
  fit:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  send:'<path d="M5 12h13"/><path d="m13 6 6 6-6 6"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  key:'<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  moon:'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  backup:'<path d="M12 3v12"/><path d="m8 11 4 4 4-4"/><path d="M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  more:'<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  side:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/><path d="m15 10-2 2 2 2"/>',
  meter:'<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-6"/><path d="M12 18h.01"/>',
  bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  tag:'<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  phone:'<rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/>',
  monitor:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  clip:'<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.6 8.5a2 2 0 0 1-2.8-2.8L15.5 7"/>',
  refresh:'<path d="M20 11a8 8 0 0 0-14.8-4M4 13a8 8 0 0 0 14.8 4"/><path d="M4 4v4h4M20 20v-4h-4"/>',
  trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  hash:'<path d="M5 9h14M5 15h14M10 3 8 21M16 3l-2 18"/>'
};
window.ic = (n, cls='') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]||''}</svg>`;

/* Ilustración de excavadora (SVG, colores por variables CSS) */
let exN = 0;
window.excavator = (tint='#F2BD2B', shade='#C9951A') => excavatorSvg(tint, shade, 'ex' + (++exN));
const excavatorSvg = (tint, shade, gid) => `
<svg viewBox="0 0 260 150" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
  <defs>
    <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tint}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
  </defs>
  <ellipse cx="128" cy="140" rx="98" ry="7" fill="#000" opacity=".28"/>
  <rect x="44" y="110" width="132" height="26" rx="13" fill="#2A2F36"/>
  <rect x="48" y="113" width="124" height="20" rx="10" fill="#383E47"/>
  <g fill="#1F2329">${[62,82,102,122,142,160].map(x=>`<circle cx="${x}" cy="123" r="6.5"/>`).join('')}</g>
  <g fill="#4A515C">${[62,82,102,122,142,160].map(x=>`<circle cx="${x}" cy="123" r="2.4"/>`).join('')}</g>
  <rect x="88" y="102" width="44" height="10" rx="3" fill="#2A2F36"/>
  <path d="M40 84a8 8 0 0 1 8-8h26v30H48a8 8 0 0 1-8-8z" fill="${shade}"/>
  <rect x="52" y="74" width="104" height="32" rx="6" fill="url(#${gid})"/>
  <rect x="52" y="74" width="104" height="3" rx="1.5" fill="#fff" opacity=".35"/>
  <rect x="60" y="83" width="26" height="3" rx="1.5" fill="#000" opacity=".25"/>
  <rect x="60" y="89" width="26" height="3" rx="1.5" fill="#000" opacity=".25"/>
  <rect x="70" y="62" width="6" height="14" rx="1.5" fill="#2A2F36"/>
  <path d="M104 74V48a6 6 0 0 1 6-6h28a6 6 0 0 1 6 6v26z" fill="url(#${gid})"/>
  <path d="M110 70V51a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v19z" fill="#1B2430"/>
  <path d="M113 51h9l-7 16h-2z" fill="#fff" opacity=".14"/>
  <path d="M146 92 C 160 58, 176 38, 196 30" stroke="${shade}" stroke-width="15" stroke-linecap="round" fill="none"/>
  <path d="M146 92 C 160 58, 176 38, 196 30" stroke="url(#${gid})" stroke-width="11" stroke-linecap="round" fill="none"/>
  <path d="M154 80 L178 50" stroke="#C7CDD5" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M196 30 L220 92" stroke="${shade}" stroke-width="10" stroke-linecap="round"/>
  <path d="M200 40 L214 78" stroke="#C7CDD5" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="196" cy="30" r="4" fill="#2A2F36"/>
  <path d="M212 86 L234 90 L230 114 Q216 120 206 108 Z" fill="#3B424C"/>
  <path d="M230 114 L226 118 M222 116 L219 120 M214 114 L211 118" stroke="#3B424C" stroke-width="3" stroke-linecap="round"/>
  <circle cx="220" cy="92" r="3.5" fill="#2A2F36"/>
</svg>`;

/* Marca de la aplicación */
window.logo = `<svg class="logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8 21 7v10l-9 5.2L3 17V7z" fill="#F2BD2B"/><path d="M6.5 12.5h2.6l1.6-3.4 2.4 6 1.7-2.6h2.7" fill="none" stroke="#1C1604" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
