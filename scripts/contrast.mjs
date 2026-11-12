// WCAG contrast check for the palette. node scripts/contrast.mjs
const hex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255);
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const L = (h) => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const light = { bg: '#f5f2ec', surface: '#fffdf9' };
const dark = { bg: '#121110', surface: '#1c1b18' };
const accents = {
  ink:        { light: '#2f5bd3', dark: '#86a2ff' },
  terracotta: { light: '#b4532a', dark: '#f0956b' },
  sage:       { light: '#3d7356', dark: '#86c4a0' },
  plum:       { light: '#7a4b9a', dark: '#c3a0e6' },
  graphite:   { light: '#3f3b36', dark: '#d6d0c6' },
};
const fmt = (n) => n.toFixed(2).padStart(5);
console.log('accent       light: on bg / on surface / white-on-accent   dark: on bg / on surface');
for (const [k, a] of Object.entries(accents)) {
  console.log(k.padEnd(12), fmt(ratio(a.light, light.bg)), fmt(ratio(a.light, light.surface)), fmt(ratio('#ffffff', a.light)), '   ', fmt(ratio(a.dark, dark.bg)), fmt(ratio(a.dark, dark.surface)));
}
for (const [name, c] of Object.entries({ 'ink-2': ['#5f5951', '#aba398'], 'ink-3': ['#7a7268', '#8a8378'] })) {
  console.log(name.padEnd(12), 'light on bg', fmt(ratio(c[0], light.bg)), 'on surface', fmt(ratio(c[0], light.surface)), '| dark on bg', fmt(ratio(c[1], dark.bg)), 'on surface', fmt(ratio(c[1], dark.surface)));
}
console.log('ribbon label', fmt(ratio('#8a5a00', '#fbefd5')), 'dark', fmt(ratio('#f2b94b', '#2a2416')));
