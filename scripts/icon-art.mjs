// Single source for the app icon. `rounded` for the favicon; full-bleed squares for iOS/Android (the OS masks them).
export function iconSvg({ rounded = false, inset = 0 } = {}) {
  const s = 512;
  const k = 1 - inset * 2; // shrink artwork for maskable safe zone
  const t = `translate(${(s * (1 - k)) / 2} ${(s * (1 - k)) / 2}) scale(${k})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="${rounded ? 114 : 0}" fill="#2F5BD3"/>
  <g transform="${t}">
    <rect x="128" y="92" width="256" height="328" rx="28" fill="#F5F2EC"/>
    <path d="M300 92h44v104l-22-17-22 17z" fill="#F2B94B"/>
    <rect x="168" y="214" width="112" height="18" rx="9" fill="#1E1C19"/>
    <rect x="168" y="262" width="176" height="14" rx="7" fill="#1E1C19" opacity=".28"/>
    <rect x="168" y="300" width="160" height="14" rx="7" fill="#1E1C19" opacity=".28"/>
    <rect x="168" y="338" width="176" height="14" rx="7" fill="#1E1C19" opacity=".28"/>
    <rect x="168" y="376" width="96" height="14" rx="7" fill="#1E1C19" opacity=".28"/>
  </g>
</svg>`;
}
