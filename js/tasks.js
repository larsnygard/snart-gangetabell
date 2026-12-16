// Oppgategenerering. Dagsfrøet (YYYY-MM-DD) gir AKKURAT samme sett til alle
// brukere — grunnlaget for rettferdig daglig konkurranse.
import { rngFromString, shuffled, pick } from './rng.js';

// "Tøffe" faktum som barn oftest trenger mer øving på — vektlegges i direkte-oppgaver.
const TØFFE = [
  [6, 6], [6, 7], [7, 6], [6, 8], [8, 6], [7, 7], [7, 8], [8, 7], [8, 8],
  [7, 9], [9, 7], [8, 9], [9, 8], [9, 9], [6, 9], [9, 6],
];
const ENKLE = [
  [1, 3], [2, 4], [3, 3], [2, 7], [4, 4], [3, 5], [2, 9], [4, 5], [5, 5],
  [3, 7], [4, 6], [5, 6], [2, 5], [3, 8], [4, 8], [5, 7], [10, 3], [10, 7], [5, 8], [10, 5],
];

// Produkter med minst to gyldige faktorpar innenfor 1–10 (for ? × ? = p).
const PRODUKTER_FLERE_PAR = (() => {
  const map = new Map();
  for (let a = 1; a <= 10; a++) {
    for (let b = a; b <= 10; b++) {
      const p = a * b;
      if (!map.has(p)) map.set(p, []);
      map.get(p).push([a, b]);
    }
  }
  return [...map.entries()].filter(([, par]) => par.length >= 2).map(([p, par]) => ({ p, par }));
})();

// Pedagogiske strategitips for spesifikke faktum.
function tipsFor(a, b) {
  if (a === 9 || b === 9) {
    const anna = a === 9 ? b : a;
    return `9 × ${anna} er 10 × ${anna} − ${anna} = ${10 * anna} − ${anna} = ${9 * anna}`;
  }
  if (a === 8 || b === 8) {
    const anna = a === 8 ? b : a;
    return `8 × ${anna} er dobbelt av 4 × ${anna}: ${4 * anna} + ${4 * anna} = ${8 * anna}`;
  }
  if (a === 6 || b === 6) {
    const anna = a === 6 ? b : a;
    return `6 × ${anna} er 3 × ${anna} og enda ei 3 × ${anna}: ${3 * anna} + ${3 * anna} = ${6 * anna}`;
  }
  return null;
}

function direktOppgave(rng, pair) {
  const [a, b] = pair;
  return {
    type: 'direkte', a, b, produkt: a * b,
    svar: String(a * b),
    forklaring: `${a} grupper med ${b} prikker til saman er ${a * b}`,
    prikker: { grupper: a, per: b },
    tips: tipsFor(a, b),
  };
}

function manglendeFaktor(rng, a, b, side) {
  const p = a * b;
  return {
    type: 'manglende', side, a, b, produkt: p,
    svar: side === 'hoyre' ? String(b) : String(a),
    forklaring: side === 'hoyre'
      ? `${a} × ${b} = ${p}, så det manglande talet er ${b}`
      : `${a} × ${b} = ${p}, så det manglande talet er ${a}`,
    prikker: { grupper: a, per: b, marker: side === 'hoyre' ? b : a },
    tips: tipsFor(a, b),
  };
}

function produktOppgave(rng, entry) {
  const { p, par } = entry;
  const [a, b] = pick(rng, par);
  return {
    type: 'produkt', a, b, produkt: p, gyldigePar: par,
    svar: `${a} · ${b}`,
    svarPar: par.map(([x, y]) => [x, y]),
    forklaring: par.map(([x, y]) => `${x} × ${y} = ${p}`).join('   '),
    tips: null,
  };
}

function sammenligningOppgave(rng) {
  const alle = ENKLE.concat(TØFFE);
  const [a, b] = pick(rng, alle);
  const [c, d] = pick(rng, alle);
  const venstre = a * b, hoyre = c * d;
  const svar = venstre > hoyre ? 'v' : hoyre > venstre ? 'h' : 'li';
  return {
    type: 'sammenligning', a, b, c, d, venstre, hoyre,
    svar,
    forklaring: `${a} × ${b} = ${venstre}   ${c} × ${d} = ${hoyre}`,
    tips: null,
  };
}

function rekkeFolgeOppgave(rng) {
  const n = 2 + Math.floor(rng() * 9); // 2–10
  const len = pick(rng, [3, 4]);       // 3–4 kjente ledd; svaret er neste ledd
  const ledd = [];
  for (let k = 1; k <= len; k++) ledd.push(n * k);
  const svaret = n * (len + 1);
  return {
    type: 'rekke', n, ledd,
    svar: String(svaret),
    forklaring: `Vi teljer i ${n}-vis: ${ledd.join(', ')}, ${svaret}`,
    tips: null,
  };
}

export function dagensDato(fremoverDager = 0) {
  const d = new Date();
  d.setDate(d.getDate() + fremoverDager);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Dagens oppgavesett for datoen (YYYY-MM-DD): deterministisk frå frøet,
 * sortert pedagogisk progressivt (enklast fyrst). Talet på oppgåver kjem
 *frå nivået (10–28) — fordelinga skal spelast på ca 3 minutt.
 * Fordeling: ~40 % direkte, 24 % manglande faktor, 16 % samanlikning,
 * 12 % rekkjefølgje, 8 % produkt (minst eitt av kvar type frå 10 oppgåver).
 */
export function dagligSett(dato, antall = 25) {
  const rng = rngFromString('gangetabell:' + dato + ':' + antall);
  const andel = { direkte: 0.40, hoyre: 0.14, venstre: 0.10, sammenligning: 0.16, rekke: 0.12, produkt: 0.08 };
  const ant = {};
  for (const [k, v] of Object.entries(andel)) ant[k] = Math.max(1, Math.round(antall * v));
  ant.direkte += antall - Object.values(ant).reduce((s, v) => s + v, 0);

  const oppgaver = [];
  const tosifre = shuffled(rng, TØFFE);
  const enkle = shuffled(rng, ENKLE);
  const Neste = () => tosifre.pop() || enkle.pop();

  for (let i = 0; i < ant.direkte; i++) {
    oppgaver.push(direktOppgave(rng, i % 3 === 0 ? enkle.pop() : Neste()));
  }
  for (let i = 0; i < ant.hoyre; i++) {
    const [a, b] = Neste();
    oppgaver.push(manglendeFaktor(rng, a, b, 'hoyre'));
  }
  for (let i = 0; i < ant.venstre; i++) {
    const [a, b] = Neste();
    oppgaver.push(manglendeFaktor(rng, a, b, 'venstre'));
  }
  for (let i = 0; i < ant.sammenligning; i++) {
    oppgaver.push(sammenligningOppgave(rng));
  }
  for (let i = 0; i < ant.rekke; i++) {
    oppgaver.push(rekkeFolgeOppgave(rng));
  }
  const produkter = shuffled(rng, PRODUKTER_FLERE_PAR);
  for (let i = 0; i < ant.produkt; i++) {
    oppgaver.push(produktOppgave(rng, produkter.pop()));
  }

  const vekt = { direkte: 0, manglende: 1, rekke: 2, sammenligning: 3, produkt: 4 };
  oppgaver.sort((x, y) => vekt[x.type] - vekt[y.type]
    || ((x.produkt || 0) - (y.produkt || 0))
    || (x.n || 0) - (y.n || 0));
  oppgaver.forEach((oppgave, i) => { oppgave.nr = i + 1; });
  return oppgaver;
}

/**
 * Fritrening: eige tempo, ingen poengpress. Vektlegg faktorpar brukeren
 * sliter med (mastery-data) — dagens sett påverkast IKKJE av dette.
 */
export function frittSett(tabell, antall, mastery, seed) {
  const rng = rngFromString(`fritt:${tabell}:${antall}:${seed}`);
  const tabellVelg = tabell === 'blande' ? null : Number(tabell);
  const alle = [];
  for (let a = 1; a <= 10; a++) {
    for (let b = 1; b <= 10; b++) {
      if (tabellVelg && a !== tabellVelg && b !== tabellVelg) continue;
      alle.push([a, b]);
    }
  }
  // Vekt: par med flest feil i mastery kjem oftare.
  const vekter = alle.map(([a, b]) => {
    const m = (mastery && mastery[`${a}x${b}`]) || null;
    const feil = m ? m.feil : 0;
    const riktige = m ? m.riktige : 0;
    const tungt = TØFFE.some(([x, y]) => x === a && y === b) ? 1 : 0;
    return Math.max(1 + 3 * feil + tungt - 0.3 * riktige, 0.1);
  });
  const total = vekter.reduce((s, v) => s + v, 0);
  const oppgaver = [];
  for (let i = 0; i < antall; i++) {
    let r = rng() * total;
    let idx = alle.length - 1;
    for (let j = 0; j < vekter.length; j++) {
      r -= vekter[j];
      if (r <= 0) { idx = j; break; }
    }
    const [a, b] = alle[idx];
    const t = (i % 5 === 4) ? 'manglende' : pick(rng, ['direkte', 'direkte', 'manglende']);
    oppgaver.push(t === 'manglende'
      ? manglendeFaktor(rng, a, b, rng() < 0.5 ? 'hoyre' : 'venstre')
      : direktOppgave(rng, [a, b]));
  }
  oppgaver.forEach((oppgave, i) => { oppgave.nr = i + 1; });
  return oppgaver;
}
