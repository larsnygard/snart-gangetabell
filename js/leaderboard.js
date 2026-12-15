// Ledertavle. Ingen backend: tablla bygger på eige resultat + ein lokal
// "venneliste" (familiens einingar legg inn dagleg sum), alt i localStorage.
// Same dagssett for alle gjer samanlikninga rettferdig. Ingen data går ut.
import { getVenner, settVenner, getDaglege, getBruker } from './store.js';
import { rngFromString } from './rng.js';

const AVATARAR = ['🚀', '🐱', '🦊', '🐼', '🦖', '🐸', '🦄', '🐝', '🐙', '🦉', '🐬', '⭐'];
const KALLENAMN = ['Blits', 'Troll', 'Pilo', 'Bamse', 'Skogen', 'Lava', 'Stjernehav',
  'Hekkelbra', 'Snarveven', 'Torsken', 'Nordlys', 'Ulabrand', 'Fonna', 'Skipan', 'Vikingen'];

export function tilfeldigKallenavn() {
  const r = rngFromString('navn:' + Date.now() + Math.random());
  const n = KALLENAMN[Math.floor(r() * KALLENAMN.length)];
  const t = 10 + Math.floor(r() * 89);
  return `${n}${t}`;
}
export function tilfeldigAvatar() {
  const r = rngFromString('ava:' + Date.now() + Math.random());
  return AVATARAR[Math.floor(r() * AVATARAR.length)];
}

/** Venner = spelarar spelaren har "lagt til" (lokalt, anonymt kallenavn). */
export function venneliste() { return getVenner(); }
export function leggTilVenn(navn) {
  const v = venneliste();
  const rent = (navn || '').trim().slice(0, 14);
  if (!rent) return { ok: false, grunn: 'Skriv inn eit namn.' };
  if (v.some(x => x.navn.toLowerCase() === rent.toLowerCase())) return { ok: false, grunn: 'Den vennen finst frå før.' };
  if (v.length >= 20) return { ok: false, grunn: 'Maks 20 vener.' };
  v.push({ navn: rent, avatar: tilfeldigAvatar(), dager: {} });
  settVenner(v);
  return { ok: true };
}
export function fjernVenn(navn) {
  settVenner(venneliste().filter(v => v.navn !== navn));
}
export function settVennPoeng(navn, dato, poeng) {
  const v = venneliste();
  const venn = v.find(x => x.navn === navn);
  if (!venn) return false;
  venn.dager = venn.dager || {};
  venn.dager[dato] = Math.max(0, Math.min(9999, Math.round(poeng) || 0));
  settVenner(v);
  return true;
}

/** Måndagsdatoen for veka som inneheld dato (YYYY-MM-DD). */
export function visUkenr(dato) {
  const d = new Date(dato + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Er `dato` med i perioden som sluttar på `sluttDato`? */
export function datoIPeriode(dato, periode, sluttDato) {
  if (periode === 'dag') return dato === sluttDato;
  if (periode === 'manad') return dato.startsWith(sluttDato.slice(0, 7));
  const mandag = visUkenr(sluttDato);
  return dato >= mandag && dato <= sluttDato;
}

function sumFraDager(dager, periode, sluttDato) {
  let sum = 0;
  for (const [dato, r] of Object.entries(dager || {})) {
    if (datoIPeriode(dato, periode, sluttDato)) sum += (typeof r === 'number' ? r : (r.poeng || 0));
  }
  return sum;
}

function tidFraDager(dager, periode, sluttDato) {
  let t = 0;
  for (const [dato, r] of Object.entries(dager || {})) {
    if (datoIPeriode(dato, periode, sluttDato) && r && typeof r === 'object') t += r.tidMs || 0;
  }
  return t;
}

/**
 * Bygg tablla: meg + vener, poeng for perioden ('dag'|'veke'|'manad'),
 * sortert på poeng, minst tid ved lik sum.
 */
export function ledertavle(periode, sluttDato) {
  const meg = getBruker();
  const rader = [
    {
      navn: meg.navn || 'Meg', avatar: meg.avatar || '⭐', meg: true,
      poeng: sumFraDager(getDaglege(), periode, sluttDato),
      tid: tidFraDager(getDaglege(), periode, sluttDato),
    },
    ...venneliste().map(v => ({
      navn: v.navn, avatar: v.avatar, meg: false,
      poeng: sumFraDager(v.dager, periode, sluttDato),
      tid: 0,
    })),
  ].sort((a, b) => b.poeng - a.poeng || a.tid - b.tid);
  rader.forEach((r, i) => { r.plass = i + 1; });
  return rader;
}
