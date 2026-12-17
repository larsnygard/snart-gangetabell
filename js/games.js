// Spelmodi for fritreninga — «Treningsleikar» — eigen regelmodule, slik at
// dei vanlege reglane (dagleg sett, nivå, strek, avatarar) får HALDRE seg
// urørte. Mini-spela påverkar IKKJE nivå, strek, mestring eller avatarar.
//
// Fire modus:
//   kvar   — vanleg fritreningssett (eige tempo), men med dei nye poengreglane
//   tel    — flest rett innanfor total tid (1/3/5 min); feil tel ikkje,
//            oppgåva bytar berre når du svarer
//   beste  — fast tid per oppgåve; fyrste feil eller tidsutløp = SPELDET ER SLUTT
//   trepp  — tida per oppgåve minkar éitt sekund for kvar oppgåve, heilt
//            ned til 3 s — før feil/utløp
//
// Poengreglar for alle minispela:
//   • 10 grunnpoeng for kvart rett svar
//   • 1-, 2-, 5- og 10-tabellen gir HALVE poeng (lette facta skal ikkje vinne mykje)
//   • hardare facta (6–9) gir 1,5× grunnpoeng
//   • synkande fartspoeng: 2× grunnpoeng i bonus heilt i start av tida,
//     lineært mot 0 heile vegen ut tida per oppgåve
import { miniSett } from './tasks.js';

export const MODAR = ['kvar', 'tel', 'beste', 'trepp'];
export const TIDSGRENSE_MIN = 3000; // «trepp» stoppar å minkje ved 3 s per oppgåve
export const TREPP_STEG_MS = 1000;

// Førhandsdefinerte spel — modus + oppgåvelag + tidsramme i éitt trykk.
// tel: tidS = TOTAL tid; beste: tidS = tid per oppgåve; trepp: startS = starttid.
export const PRESETS = [
  { key: 'sekunds', mod: 'tel', tidS: 60, tabell: 'blande', typar: 'alle', namn: '60-sekunders' },
  { key: 'utana', mod: 'beste', tidS: 10, tabell: 'blande', typar: 'alle', namn: 'Utanfor' },
  { key: 'stigen', mod: 'trepp', startS: 10, tabell: 'blande', typar: 'alle', namn: 'Stigaren' },
  { key: 'maraton', mod: 'tel', tidS: 180, tabell: 'blande', typar: 'alle', namn: '3-minuttarsmaraton' },
  { key: 'seks', mod: 'tel', tidS: 60, tabell: '6', typar: 'direkte', namn: '6-fabrikken' },
  { key: 'sju', mod: 'tel', tidS: 60, tabell: '7', typar: 'direkte', namn: '7-fabrikken' },
  { key: 'taffe', mod: 'beste', tidS: 8, tabell: 'blande', typar: 'taffe', namn: 'Tøffe fakta' },
  { key: 'størst', mod: 'tel', tidS: 90, tabell: 'blande', typar: 'sammenligning', namn: 'Kven er størst?' },
  { key: 'rekkje', mod: 'tel', tidS: 90, tabell: 'blande', typar: 'rekke', namn: 'Rekkje-leiken' },
  { key: 'produkt', mod: 'tel', tidS: 120, tabell: 'blande', typar: 'produkt', namn: 'Produktjakta' },
];

export function preset(key) {
  return PRESETS.find(p => p.key === key) || null;
}

// Frå preset til spelval-forma som speløktet brukar.
export function spelvalAvPreset(p) {
  return {
    preset: p.key,
    mod: p.mod,
    tidS: p.tidS ?? 60,          // tel: totaltid (s)
    startS: p.startS ?? 10,      // trepp: starttid per oppgåve (s)
    tidPerS: p.tidS ?? 10,       // beste: tid per oppgåve (s)
    antall: 20,                  // kvar: tal på oppgåver
    tabell: p.tabell ?? 'blande',
    typar: p.typar ?? 'alle',
  };
}

// Hugsast spelval (fritreninga sine eige innstillingar) — normaliser tal.
export function normaliserSpelval(s) {
  const mod = MODAR.includes(s.mod) ? s.mod : 'tel';
  return {
    preset: s.preset ?? null,
    mod,
    tidS: Math.min(600, Math.max(15, Number(s.tidS) || 60)),
    startS: Math.min(30, Math.max(4, Number(s.startS) || 10)),
    tidPerS: Math.min(30, Math.max(2, Number(s.tidPerS) || 10)),
    antall: Math.min(30, Math.max(5, Number(s.antall) || 20)),
    tabell: s.tabell ?? 'blande',
    typar: s.typar ?? 'alle',
  };
}

// Total tid i «tel»-modussen (ms).
export function telTotalMs(spelval) { return normaliserSpelval(spelval).tidS * 1000; }

// Tida per oppgåve i «beste»-modussen (ms).
export function besteTidMs(spelval) { return normaliserSpelval(spelval).tidPerS * 1000; }

// Tida per oppgåve i «trepp»-modussen: startS, startS−1, … ned til 3 s (ms).
export function treppTidMs(spelval, i) {
  const start = normaliserSpelval(spelval).startS;
  return Math.max(TIDSGRENSE_MIN, (start - i) * 1000);
}

// Tida speløktet har per oppgåve for oppgåve nr. i (0-basert) — felles inngang.
export function tidPerOppgåveMs(spelval, i) {
  const s = normaliserSpelval(spelval);
  if (s.mod === 'trepp') return treppTidMs(s, i);
  if (s.mod === 'beste') return besteTidMs(s);
  return null; // kvar + tel: ingen fast tid per oppgåve (tel har totaltid)
}

// Setet som spelast: minispela får 100 oppgåver (uendeleg i praksis —
// økta tek slutt på tid/feil), «kvar» får det valde talet.
export function spelSett(spelval, seed, mastery = null) {
  const s = normaliserSpelval(spelval);
  const antall = s.mod === 'kvar' ? s.antall : 100;
  return miniSett(s, seed, antall, mastery);
}

// ---------- poeng ----------
export function erTøftFaktum(a, b) {
  // 6–9-tabellane sine krevjande kombinasjonar (tilsvarar TØFFE i tasks.js,
  // pluss 3×9/4×8-sona som barn øvjer mest på).
  const liten = Math.min(a, b), stor = Math.max(a, b);
  return liten >= 6 || (liten >= 3 && stor >= 8);
}

// Grunnpoeng per oppgåve: 1/2/5/10-innslaget = halv sum, tøffe fakta = 1,5×.
export function grunnpoengFor(oppgave) {
  const halvFaktor = x => x === 1 || x === 2 || x === 5 || x === 10;
  let halv = false, hard = false;
  const par = oppgave.type === 'sammenligning'
    ? [[oppgave.a, oppgave.b], [oppgave.c, oppgave.d]]
    : oppgave.type === 'produkt'
      ? (oppgave.gyldigePar || [[oppgave.a, oppgave.b]])
      : [[oppgave.a, oppgave.b]];
  for (const [a, b] of par) {
    if (halvFaktor(a) || halvFaktor(b)) halv = true;
    if (erTøftFaktum(a, b)) hard = true;
  }
  let g = 10;
  if (halv) g /= 2;
  if (hard) g *= 1.5;
  return Math.round(g);
}

// Fartspoeng: 2× grunnpoeng i byrjinga av oppgåvetida, synkande lineært mot 0.
export function tidPoeng(g, svartMs, tidMs) {
  const f = Math.max(0, 1 - svartMs / Math.max(1, tidMs));
  return Math.round(g * 2 * f);
}

// Heile poengsummen for eitt svar i minispel.
export function miniPoeng(oppgave, svartMs, tidMs) {
  const g = grunnpoengFor(oppgave);
  return { grunn: g, fart: tidPoeng(g, svartMs, tidMs), sum: g + tidPoeng(g, svartMs, tidMs) };
}
