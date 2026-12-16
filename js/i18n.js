// i18n — språkvelgar: nynorsk (nn, grunnspor), bokmål (nb), davvisámegiella (se), english (en).
// Strengkatalogane ligg i i18n/<lang>.json og blir henta og cachet på disk. Allt lokalt — ingen data ut.

export const MÅL = ['nn', 'nb', 'se', 'en'];
const NØKLEL = 'xtab:lang';
// Intl-lokal for datoar: «se» fell tilbake på enklaste tilgjengelege form for samisk.
const INTL = { nn: 'nn-NO', nb: 'nb-NO', se: 'se', en: 'en-GB' };

const CACHE = new Map([['nn', null]]); // nn er grunnsporet — blir liggjande i HTML-en
let målkode = 'nn';

export function språk() { return målkode; }

export function settSpråk(kode) {
  const gyldig = MÅL.includes(kode) ? kode : 'nn';
  målkode = gyldig;
  try { localStorage.setItem(NØKLEL, gyldig); } catch { /* privat modus: berre i minnet */ }
  document.documentElement.lang = gyldig;
}

export function lagretSpråk() {
  try {
    const k = localStorage.getItem(NØKLEL);
    return MÅL.includes(k) ? k : null;
  } catch { return null; }
}

export function intlLokale() { return INTL[målkode] || 'nb-NO'; }

export async function lastSpråk(kode) {
  målkode = MÅL.includes(kode) ? kode : 'nn';
  document.documentElement.lang = målkode;
  if (CACHE.get(målkode)) return;
  const sv = await fetch('loc/' + målkode + '.json').then(r => {
    if (!r.ok) throw new Error('språkfil ' + målkode + ' → ' + r.status);
    return r.json();
  });
  const base = CACHE.get('nn') || {};
  CACHE.set(målkode, Object.assign({}, base, sv));
  if (målkode === 'nn') CACHE.set('nn', sv);
}

export function t(nøkkel, params) {
  const d = CACHE.get(målkode) || CACHE.get('nn');
  let s = (d && d[nøkkel]) || (CACHE.get('nn') && CACHE.get('nn')[nøkkel]) || nøkkel;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.replaceAll('{' + k + '}', String(v));
  }
  return s;
}

// Omset alle statiske element med data-i18n/-title/-placeholder/-aria/-key.
export function applyStatic(rot = document) {
  for (const e of rot.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n);
  for (const e of rot.querySelectorAll('[data-i18n-title]')) e.title = t(e.dataset.i18nTitle);
  for (const e of rot.querySelectorAll('[data-i18n-placeholder]')) e.placeholder = t(e.dataset.i18nPlaceholder);
  for (const e of rot.querySelectorAll('[data-i18n-aria]')) e.setAttribute('aria-label', t(e.dataset.i18nAria));
  for (const e of rot.querySelectorAll('[data-i18n-key]')) e.setAttribute('i18n-key', e.dataset.i18nKey);
}
