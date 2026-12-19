// Dei fire fritreningsmodusane — eigen regelmodule, slik at dei vanlege
// reglane (dagleg sett, nivå, strek, avatarar) får HALDRE seg urørte.
// Fritreninga påverkar IKKJE nivå, strek eller avatarar — berre mestringa.
//
//   minutt  — 1 minutt på kloka; kor mange oppgåver klarer du?
//   feilfri — så mange oppgåver på rad utan feil som råd
//   tjue    — 20 oppgåver på kortast mogleg tid (fartspoeng)
//   chill   — berre oppgåver: eige tempo, inga tid, løys så mange du vil,
//             avslutt med «Ferdig» — fasiten er antal rette og feil
//
// Delte filter for alle modusane: kva gangetabellar (chips 1–10) og kva
// typar oppgåver. I minutt/tjue/chill: éin feil = fasit + omprov, økta går
// vidare (feilen trekkjer berre i teljinga). I feilfri stoppar fyrste feil økta.
import { miniSett } from './tasks.js';

export const MODAR = ['minutt', 'feilfri', 'tjue', 'chill'];
export const MINUTT_MS = 60000;
export const TJUE_ANTALL = 20;
export const TJUE_FART_MS = 5000; // fartspoeng: 0 s → +10, 5 s → 0 (5 s = 1 p)

// Delte filter — normaliser til gyldige verdiar (hugsast spelval kan vere gammalt).
export function normaliserFilter(f) {
  const tabellar = Array.isArray(f.tabellar)
    ? f.tabellar.map(Number).filter(n => n >= 1 && n <= 10) : [];
  return {
    tabellar: tabellar.length ? [...new Set(tabellar)].sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    typar: f.typar ?? 'alle',
  };
}

// Delte filter speløktet spelar etter (forma harmonerer med miniSett).
export function filterForSpel(spelval) {
  return normaliserFilter({ tabellar: spelval.tabellar, typar: spelval.typar });
}

// Setet som spelast: minutt/feilfri/chill får 100 oppgåver (uendeleg i
// praksis — økta tek slutt på tid/feil/ferdig), «tjue» får nøyaktig 20.
export function spelSett(spelval, seed, mastery = null) {
  const antall = spelval.mod === 'tjue' ? TJUE_ANTALL : 100;
  return miniSett(filterForSpel(spelval), seed, antall, mastery);
}

// Nyckelen minibesten lagrast under: modus + filter (rekorden gjeld nettopp
// dette oppsettet — byte av tabell gir ny rekordøks).
export function rekordNyckel(spelval) {
  const f = filterForSpel(spelval);
  return `m:${spelval.mod}:${f.tabellar.join('+')}:${f.typar}`;
}

// Poeng for eitt svar i dei tre teljande modusane:
//   minutt/feilfri/chill: 1 p per rette (teljinga er fasiten)
//   tjue: 1 p + fartspoeng (opptil +10, lineært mot 0 ved 5 s)
export function fridPoeng(mod, svartMs) {
  if (mod === 'tjue') {
    const f = Math.max(0, 1 - svartMs / TJUE_FART_MS);
    return 1 + Math.round(10 * f);
  }
  return 1;
}
