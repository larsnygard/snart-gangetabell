// Lagring i localStorage — ingen data sendast nokon stad. Nøklar under 'xtab:'.
import { dagensDato } from './tasks.js';

const PREFKS = 'xtab:';
const NOKLAR = {
  bruker: PREFKS + 'bruker',
  daglege: PREFKS + 'daglege',
  streak: PREFKS + 'streak',
  mastery: PREFKS + 'mastery',
  avatarer: PREFKS + 'avatarer',
  minibest: PREFKS + 'minibest',
};

function les(n, standard) {
  try {
    const r = localStorage.getItem(n);
    return r ? JSON.parse(r) : standard;
  } catch { return standard; }
}
function skriv(n, v) {
  try { localStorage.setItem(n, JSON.stringify(v)); } catch { /* lagarom full — ignorer */ }
}

// Nivået er ein del av brukar-objektet; gamlar versjonar har ikkje feltet.
export function getNivå() { return Math.max(1, Math.min(10, getBruker().nivå || 1)); }
export function settNivå(nivå) {
  const b = getBruker();
  b.nivå = Math.max(1, Math.min(10, nivå));
  setBruker(b);
  return b.nivå;
}

// Avatar-samlinga: [{fil, dato}] — premien for kvart fullført dagssett.
export function getAvatarer() { return les(NOKLAR.avatarer, []); }
export function leggTilAvatar(fil, dato) {
  const e = getAvatarer();
  if (e.some(a => a.fil === fil)) return { ny: false, samling: e };
  e.push({ fil, dato });
  skriv(NOKLAR.avatarer, e);
  return { ny: true, samling: e };
}

export function getBruker() {
  return les(NOKLAR.bruker, {
    navn: '', opprettet: new Date().toISOString(),
    innstillinger: { lyd: true, vibrasjon: true, tema: 'lys' },
  });
}
export function setBruker(b) { skriv(NOKLAR.bruker, b); }

export function getDaglege() { return les(NOKLAR.daglege, {}); }
export function getDag(dato) { return getDaglege()[dato] || null; }
export function settDag(dato, resultat) {
  const alle = getDaglege();
  alle[dato] = resultat;
  skriv(NOKLAR.daglege, alle);
}

export function getStreak() {
  return les(NOKLAR.streak, { current: 0, longest: 0, lastCompleted: null, freezes: 1, freezeWeek: null, freezeActive: false, milepael: [] });
}

/**
 * Oppdater streak etter fullført daglig sett (dato = 'YYYY-MM-DD').
 * Rekkja held fram ved dagleg spel. Ein aktiv fryse (brukt i går) dekkjer
 * éin dag med hol.
 */
export function registrerFullfort(dato) {
  const s = getStreak();
  const ga = dagensDato(-1), forigaa = dagensDato(-2);
  if (s.lastCompleted === dato) return s; // alt telja denne dagen
  if (s.lastCompleted === ga || (s.freezeActive && s.lastCompleted === forigaa)) {
    s.current += 1;
  } else {
    s.current = 1;
  }
  s.freezeActive = false;
  s.lastCompleted = dato;
  s.longest = Math.max(s.longest, s.current);
  for (const kp of [3, 7, 14, 30, 50, 100]) {
    if (s.current === kp && !s.milepael.includes(kp)) s.milepael.push(kp);
  }
  skriv(NOKLAR.streak, s);
  return s;
}

export function ukenr(dato) {
  const d = new Date(dato + 'T12:00:00');
  const doN = d.getDay() || 7;
  d.setDate(d.getDate() - doN + 1);
  const forste = new Date(d.getFullYear(), 0, 1);
  return d.getFullYear() + '-v' + String(Math.ceil((((d - forste) / 86400000) + forste.getDay() + 1) / 7)).padStart(2, '0');
}

/**
 * Bruk ein fryse (1 per veke). Frysen verker no: dersom morgondagen ikkje
 * blir fullført, døyr ikkje rekkja — spelaren kan ta att i i-overmorgo.
 */
export function brukFryse() {
  const s = getStreak();
  const iKveld = dagensDato(0), ga = dagensDato(-1);
  if (s.freezeActive) return { ok: false, grunn: 'fryse.aktiv' };
  if (s.freezes < 1) return { ok: false, grunn: 'fryse.brukt' };
  if (s.current < 2) return { ok: false, grunn: 'fryse.laag' };
  if (s.lastCompleted !== iKveld && s.lastCompleted !== ga) {
    return { ok: false, grunn: 'fryse.daud' };
  }
  s.freezes -= 1;
  s.freezeActive = true;
  skriv(NOKLAR.streak, s);
  return { ok: true, streak: s };
}

/** Ny veke → éin ny fryse. Kjør ved opning. */
export function vedKvartalsvis() {
  const s = getStreak();
  const uke = ukenr(dagensDato(0));
  if (s.freezeWeek !== uke) {
    s.freezeWeek = uke;
    s.freezes = 1;
    skriv(NOKLAR.streak, s);
  }
}

/** Streaken er berre «levande» sist fullførte = i dag eller i går. */
export function streakAktiv() {
  const s = getStreak();
  return s.lastCompleted === dagensDato(0) || s.lastCompleted === dagensDato(-1);
}

export function getMastery() { return les(NOKLAR.mastery, {}); }

// Minibest: betreste poengsum per spelval (modus/preset). {ny, slag, best}.
export function oppdaterMinibest(nyckel, resultat) {
  const alle = les(NOKLAR.minibest, {});
  const gamal = alle[nyckel] || null;
  const slo = !gamal || resultat.poeng > gamal.poeng;
  if (slo) alle[nyckel] = resultat;
  skriv(NOKLAR.minibest, alle);
  return { slo, gamal, best: alle[nyckel] };
}
export function getMinibest(nyckel) {
  const alle = les(NOKLAR.minibest, {});
  return nyckel ? (alle[nyckel] || null) : alle;
}

export function oppdaterMastery(oppgave, korrekt, svartMs) {
  const m = getMastery();
  const noko = (oppgave.type === 'produkt' || oppgave.type === 'sammenligning')
    ? [[oppgave.a, oppgave.b]].concat(oppgave.c ? [[oppgave.c, oppgave.d]] : [])
    : [[oppgave.a, oppgave.b]];
  for (const [a, b] of noko) {
    for (const [x, y] of [[a, b], [b, a]]) {
      const n = `${x}x${y}`;
      const e = m[n] || { riktige: 0, feil: 0, snittTid: 0, svar: 0 };
      if (korrekt) {
        e.snittTid = Math.round((e.snittTid * e.riktige + svartMs) / (e.riktige + 1));
        e.riktige += 1;
      } else {
        e.feil += 1;
      }
      m[n] = e;
    }
  }
  skriv(NOKLAR.mastery, m);
}

export function nullstillAlleData() {
  for (const n of Object.values(NOKLAR)) localStorage.removeItem(n);
}
