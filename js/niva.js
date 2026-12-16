// Nivåsystemet: tenketid stramast inn level for level, og det daglege settet
// veks. Reglane:
//   • Level 1: 30 s tenketid per oppgåve, 10 oppgåver i dagssettet.
//   • Klargjer du ALLE oppgåvene med snitt under kravet, stig du éin level.
//   • Kravet frå level n er nivå (n+1) sin tid, med oppstart 30→20 s:
//     20, 15, 10, 5, 4, 3, 2, 1, 1  (ms) — level 10 er maksekselt.
//   • Dagssettet skal spelast på ca 3 minutt: fleire oppgåver når tida kortast.
//   • Deming skjer ALDRI — nivået berre stig (aldri straffande).
export const TENGETID_S = [30, 25, 20, 15, 10, 5, 4, 3, 2, 1]; // ms-nivå 1–10
export const KRAV_SNITT_MS = [20000, 15000, 10000, 5000, 4000, 3000, 2000, 1000, 1000, null];
export const ANTALL_OPPGAVER = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28];
export const MAKS_NIVÅ = TENGETID_S.length;

export function tenketidMs(nivå) {
  return TENGETID_S[Math.min(Math.max(nivå, 1), MAKS_NIVÅ) - 1] * 1000;
}
export function antallForNivå(nivå) {
  return ANTALL_OPPGAVER[Math.min(Math.max(nivå, 1), MAKS_NIVÅ) - 1];
}
export function kravSnittMs(nivå) {
  return KRAV_SNITT_MS[Math.min(Math.max(nivå, 1), MAKS_NIVÅ) - 1];
}

/**
 * Vurder ei fullført dagsøkt: alle oppgåver cleared + snitt svarstid under kravet
 * → opp éin level. Returnerer {opp, nytt, krav} — aldri deming.
 * @param {number} nivå  noverande nivå
 * @param {number} snittMs  snitt svarstid per oppgåve (ms)
 * @param {boolean} alleCleared  alle oppgåver svarte rett (også etter omprov)
 */
export function vurderNivå(nivå, snittMs, alleCleared) {
  const krav = kravSnittMs(nivå);
  if (nivå >= MAKS_NIVÅ || krav === null) return { opp: false, nytt: nivå, krav: null };
  if (alleCleared && snittMs <= krav) return { opp: true, nytt: nivå + 1, krav };
  return { opp: false, nytt: nivå, krav };
}
