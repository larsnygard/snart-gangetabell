// Poengreglane: 10 grunnpoeng, hurtigheitsbonus, streak-bonus. Aldri straff for feil.
export const GRUNNPOENG = 10;
export const SNIPP_2S = 2000; // innen 2 s → +10
export const SNIPP_4S = 4000; // innen 4 s → +5
export const BONUS_2S = 10;
export const BONUS_4S = 5;

/**
 * Poeng for eitt svar.
 * @param {boolean} korrekt
 * @param {number} svartMs  millisekund frå oppgåva vist til fyrste svar
 * @param {number} streakFør  tal på riktige på rad FØR dette svaret
 * @param {boolean} omprov  om svaret kjem etter omprov (0 poeng — læring, ikkje racing)
 */
export function poengForSvar(korrekt, svartMs, streakFør, omprov = false) {
  if (!korrekt) return { poeng: 0, streak: 0, bonus: { tid: 0, rekke: 0 } };
  const streak = streakFør + 1;
  if (omprov) return { poeng: 0, streak, bonus: { tid: 0, rekke: 0 } }; // omprov: ingen poeng
  let poeng = GRUNNPOENG;
  let tid = 0;
  let rekke = 0;
  if (svartMs <= SNIPP_2S) tid = BONUS_2S;
  else if (svartMs <= SNIPP_4S) tid = BONUS_4S;
  if (streak % 10 === 0) rekke = 10;
  else if (streak % 5 === 0) rekke = 5;
  return { poeng: poeng + tid + rekke, streak, bonus: { tid, rekke } };
}

/**
 *maksimale poengsum for eit sett med `antall` oppgåver: alle svar innom 2 s,
 *heile rekkja utan feil. Bruka på heimen og i resultatvising.
 */
export function takPoeng(antall) {
  let sum = 0;
  for (let i = 1; i <= antall; i++) {
    sum += GRUNNPOENG + BONUS_2S;
    if (i % 10 === 0) sum += 10;
    else if (i % 5 === 0) sum += 5;
  }
  return sum;
}

/**
 * Poeng per oppgåve i settet — brukt for nivå-normalisert samanlikning:
 * spelarar på ulike nivå spelar ulikt mange oppgåver.
 */
export function poengPerOppgave(antall) { return takPoeng(antall) / antall; }

/**
 * Sjekk om svaret er rett. Produkt-typen godtek alle gyldige faktorpar 1–10.
 * @param {object} oppgave
 * @param {string|number[]} svar  streng, eller [a, b] for produkt-type
 */
export function erKorrekt(oppgave, svar) {
  if (oppgave.type === 'produkt') {
    const par = Array.isArray(svar) ? svar
      : String(svar).split(/[\s×x*,]+/).map(s => Number(s)).filter(Number.isFinite);
    if (par.length !== 2) return false;
    return oppgave.svarPar.some(([a, b]) =>
      (par[0] === a && par[1] === b) || (par[0] === b && par[1] === a));
  }
  return String(svar).trim() === oppgave.svar;
}
