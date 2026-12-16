// Avatar-samlinga: kvart fullført dagssett gir éin ny, tilfeldig avatar frå
// Sáhkku-poolen (256 sarte figurar). Utvalet er deterministisk per dato —
// alle spelarar på same nivå får same avatar den dagen ("dagens avatar"),
// men kven som ALLEREIE eig den, gjer at ho hoppar til neste ledige.
// Heilt lokalt: inga netverk, ingen personlege data.
import { rngFromString } from './rng.js';

const POOL_FIL = 'img/avatars/pool.json';

let poolLøfte = null;
/** Lastar filnamna i poolen éin gong per økt (offline: service worker cache). */
export function lastPool() {
  if (poolLøfte) return poolLøfte;
  poolLøfte = fetch(POOL_FIL)
    .then(r => (r.ok ? r.json() : { files: [] }))
    .then(d => (d.files || []).map(f => (f.endsWith('.jpg') ? f : f + '.jpg')))
    .catch(() => []);
  return poolLøfte;
}

export function avatarUrl(fil) {
  return 'img/avatars/' + fil;
}

/**
 * Deterministisk dagvalg: startindeks frå datoen, går gjennom poolen og
 * vel den første spelaren ENNO ikkje eig. Alle på same nivå får altså
*  same «dagens avatar»-rekkje — rettferdig kappløp utan nett.
 * @param {string[]} pool  filnamn
 * @param {string[]} eigde  allereie samla (filnamn)
 * @param {string} dato  YYYY-MM-DD
 */
export function dagAvatar(pool, eigde, dato) {
  if (!pool.length) return null;
  const r = rngFromString('avatar:' + dato);
  const start = Math.floor(r() * pool.length);
  const eigdeSet = new Set(eigde);
  for (let i = 0; i < pool.length; i++) {
    const kandidat = pool[(start + i) % pool.length];
    if (!eigdeSet.has(kandidat)) return { fil: kandidat, ny: true };
  }
  // Heile samlinga er full: sy fram den daglege likevel (uten å telje på nytt).
  return { fil: pool[start], ny: false };
}
