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
// Strategitips som omsetjingsnøkkel + parametrar — teksten blir renderd i språket.
function tipsFor(a, b) {
  const anna = (a === 9 || a === 8 || a === 6) ? b : a;
  if (a === 9 || b === 9) return { k: 'tips.ni', p: { a: anna, t: 10 * anna, p: 9 * anna } };
  if (a === 8 || b === 8) return { k: 'tips.atte', p: { a: anna, f: 4 * anna, p: 8 * anna } };
  if (a === 6 || b === 6) return { k: 'tips.seks', p: { a: anna, f: 3 * anna, p: 6 * anna } };
  return null;
}

function direktOppgave(rng, pair) {
  const [a, b] = pair;
  return {
    type: 'direkte', a, b, produkt: a * b,
    svar: String(a * b),
    forklaring: { k: 'forklar.direkte', p: { a, b, p: a * b } },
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
      ? { k: 'forklar.mangh', p: { a, b, p } }
      : { k: 'forklar.mangv', p: { a, b, p } },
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
    forklaring: { tekst: par.map(([x, y]) => `${x} × ${y} = ${p}`).join('   ') },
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
    forklaring: { k: 'forklar.samn', p: { a, b, v: venstre, c, d, h: hoyre } },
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
    forklaring: { k: 'forklar.rekke', p: { n, ledd: ledd.join(', '), s: svaret } },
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
  // Jamt fordelt rekkje (ikkje klynger); frøet er datobunde, så rekkja er
  // stabil for alle gjennom dagen.
  const fordeling = jamFordeling(andel, antall);

  const oppgaver = [];
  const tosifre = shuffled(rng, TØFFE);
  const enkle = shuffled(rng, ENKLE);
  const Neste = () => tosifre.pop() || enkle.pop();
  const sign = op => (op.type === 'sammenligning' || op.type === 'rekke')
    ? null
    : `${Math.min(op.a, op.b)}x${Math.max(op.a, op.b)}`;
  const historia = [];
  const forrige = () => (historia.length ? historia[historia.length - 1] : null);
  const forrige2 = () => (historia.length > 1 ? historia[historia.length - 2] : null);
  const ette = s => { historia.push(s); if (historia.length > 2) historia.shift(); };

  for (const type of fordeling) {
    if (type === 'direkte') {
      let par = (oppgaver.length % 3 === 0 && enkle.length) ? enkle.pop() : Neste();
      let op = direktOppgave(rng, par), s = sign(op), tel = 0;
      while (s && (s === forrige() || s === forrige2()) && tel++ < 8) {
        par = Neste(); op = direktOppgave(rng, par); s = sign(op);
      }
      ette(s); oppgaver.push(op);
    } else if (type === 'hoyre' || type === 'venstre') {
      let par = Neste(), op = manglendeFaktor(rng, par[0], par[1], type), s = sign(op), tel = 0;
      while (s && (s === forrige() || s === forrige2()) && tel++ < 8) {
        par = Neste(); op = manglendeFaktor(rng, par[0], par[1], type); s = sign(op);
      }
      ette(s); oppgaver.push(op);
    } else if (type === 'sammenligning') {
      ette(null); oppgaver.push(sammenligningOppgave(rng));
    } else if (type === 'rekke') {
      let op = rekkeFolgeOppgave(rng), tel = 0;
      const forrigeN = historia.length ? historia[historia.length - 1] : null;
      while (forrigeN && op.n === forrigeN && tel++ < 8) op = rekkeFolgeOppgave(rng);
      ette(op.n); oppgaver.push(op);
    } else if (type === 'produkt') {
      const innla = PRODUKTER_FLERE_PAR[Math.floor(rng() * PRODUKTER_FLERE_PAR.length)];
      const op = produktOppgave(rng, innla);
      ette(`p:${op.produkt}`); oppgaver.push(op);
    }
  }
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
  // Vekta val gjer at svake punkt kjem oftare — men dei må IKKJE kome i
  // rekkje. Hugs dei siste valde para og val vekk frå dei (variasjon).
  const vindauge = Math.min(5, Math.max(1, alle.length - 1));
  const sist = [];
  for (let i = 0; i < antall; i++) {
    let idx = null;
    for (let forsøk = 0; forsøk < 12 && idx === null; forsøk++) {
      let r = rng() * total;
      let valgt = alle.length - 1;
      for (let j = 0; j < vekter.length; j++) {
        r -= vekter[j];
        if (r <= 0) { idx = valgt = j; break; }
      }
      if (!sist.includes(valgt)) idx = valgt;
      else idx = null;
    }
    if (idx === null) idx = Math.floor(rng() * alle.length);
    sist.push(idx);
    if (sist.length > vindauge) sist.shift();
    const [a, b] = alle[idx];
    const sistType = i > 0 ? oppgaver[i - 1].type : null;
    let t = (i % 5 === 4) ? 'manglende' : pick(rng, ['direkte', 'direkte', 'manglende']);
    // Byt slag når same oppgåvetype kom sist (variasjon i slaget òg).
    if (t === sistType) t = t === 'direkte' ? 'manglende' : 'direkte';
    oppgaver.push(t === 'manglende'
      ? manglendeFaktor(rng, a, b, rng() < 0.5 ? 'hoyre' : 'venstre')
      : direktOppgave(rng, [a, b]));
  }
  oppgaver.forEach((oppgave, i) => { oppgave.nr = i + 1; });
  return oppgaver;
}

/**
 * Sett for minispela (spelmodi i fritreninga). Same oppgåvetypar som dagssettet,
 * men med vald tabell-filter og type-fordeling. mastery verkar IKKJE inn her.
 * @param {object} spelval {mod, tabellar:number[], typar:'alle'|'favoritt'|'direkte'|'manglende'|'produkt'|'sammenligning'|'rekke'|'taffe', seed}
 */
// Deficit round-robin: vel kvar steg den typen som har største attverande
// andel (attverande tal / målandel) — spreier overskotet jamt utover i
// rekkja i staden for å klynge det (「same type oppgåve på rad」).
function jamFordeling(andel, antall) {
  const ant = {};
  for (const [k, v] of Object.entries(andel)) ant[k] = Math.max(1, Math.round(antall * v));
  ant[Object.keys(andel)[0]] += antall - Object.values(ant).reduce((s, v) => s + v, 0);
  const namn = Object.keys(andel).filter(k => ant[k] > 0);
  const resultat = [];
  for (let pos = 0; pos < antall; pos++) {
    let best = null, bestV = -1;
    for (const k of namn) {
      if (ant[k] <= 0) continue;
      const v = ant[k] / (andel[k] * antall);
      if (v > bestV) { bestV = v; best = k; }
    }
    ant[best] -= 1;
    resultat.push(best);
  }
  return resultat;
}

export function miniSett(spelval, seed, antall = 100, mastery = null) {
  const rng = rngFromString(`spel:${spelval.mod ?? ''}:${(spelval.tabellar ?? []).join('+')}:${spelval.typar}:${seed}`);
  // Fleirvalde tabellar: talet (1–10) må vere med i valet (tabellVelg = null = alle).
  const fleirval = Array.isArray(spelval.tabellar)
    && spelval.tabellar.length && spelval.tabellar.length < 10
    ? new Set(spelval.tabellar.map(Number)) : null;
  const alle = [];
  for (let a = 1; a <= 10; a++) {
    for (let b = 1; b <= 10; b++) {
      if (fleirval && !fleirval.has(a) && !fleirval.has(b)) continue;
      alle.push([a, b]);
    }
  }
  const erTøft = p => TØFFE.some(([x, y]) => x === p[0] && y === p[1]);
  const tøffe = alle.filter(erTøft);
  const parTøffe = tøffe.length ? tøffe : alle;
  // Produkt med minst to gyldige par — avgrensa til dei valde tabellane.
  const pmap = new Map();
  for (const [a, b] of alle) {
    const p = a * b;
    if (!pmap.has(p)) pmap.set(p, []);
    pmap.get(p).push([a, b]);
  }
  const flerePar = [...pmap.entries()].filter(([, par]) => par.length >= 2).map(([p, par]) => ({ p, par }));
  const parAlle = shuffled(rng, alle);
  const Neste = () => (parAlle.length ? parAlle.pop() : pick(rng, alle));
  const parTøffeSh = shuffled(rng, parTøffe);
  const NesteTøff = () => (parTøffeSh.length ? parTøffeSh.pop() : pick(rng, parTøffe));

  const typar = spelval.typar || 'alle';
  const fordeling = [];
  if (typar === 'alle') {
    const andel = { direkte: 0.40, hoyre: 0.14, venstre: 0.10, sammenligning: 0.16, rekke: 0.12, produkt: 0.08 };
    fordeling.push(...jamFordeling(andel, antall));
  } else if (typar === 'favoritt') {
    // kvar 5. — ikkje Deterministisk: manglande blandast inn tilfeldig.
    for (let i = 0; i < antall; i++) fordeling.push(rng() < 0.2 ? 'manglende' : 'direkte');
  } else if (typar === 'taffe') {
    for (let i = 0; i < antall; i++) fordeling.push('direkte');
  } else {
    for (let i = 0; i < antall; i++) fordeling.push(typar);
  }

  const produkter = shuffled(rng, flerePar);
  const oppgaver = [];
  // Signatur på factaparet — brukast mot nabo-duplikat (same oppgåve rett etter kvarandre).
  const sign = op => (op.type === 'sammenligning' || op.type === 'rekke')
    ? null
    : `${Math.min(op.a, op.b)}x${Math.max(op.a, op.b)}`;
  const historia = [];
  const forrige = () => (historia.length ? historia[historia.length - 1] : null);
  const forrige2 = () => (historia.length > 1 ? historia[historia.length - 2] : null);
  const ette = s => { historia.push(s); if (historia.length > 2) historia.shift(); };

  for (const type of fordeling) {
    if (type === 'direkte') {
      const velg = typar === 'taffe' ? NesteTøff : Neste;
      let par = velg(), op = direktOppgave(rng, par), s = sign(op), tel = 0;
      while (s && (s === forrige() || s === forrige2()) && tel++ < 8) {
        par = velg(); op = direktOppgave(rng, par); s = sign(op);
      }
      ette(s); oppgaver.push(op);
    } else if (type === 'hoyre' || type === 'venstre' || type === 'manglende') {
      // Side velst først (manglende: tilfeldi side), para med same facta
      // som dei to siste (normalisert rekkjefølgje) prøvast vekk frå.
      const side = (type === 'manglende') ? (rng() < 0.5 ? 'hoyre' : 'venstre') : type;
      const velg = typar === 'taffe' ? NesteTøff : Neste;
      let par = velg(), op = manglendeFaktor(rng, par[0], par[1], side), s = sign(op), tel = 0;
      while (s && (s === forrige() || s === forrige2()) && tel++ < 8) {
        par = velg(); op = manglendeFaktor(rng, par[0], par[1], side); s = sign(op);
      }
      ette(s); oppgaver.push(op);
    } else if (type === 'sammenligning') {
      const op = sammenligningOppgave(rng);
      ette(null); oppgaver.push(op);
    } else if (type === 'rekke') {
      // Unngå same gangen to rekker i hop (n i forrige rekkje).
      let op = rekkeFolgeOppgave(rng), tel = 0;
      const forrigeN = historia.length ? historia[historia.length - 1] : null;
      while (forrigeN && op.n === forrigeN && tel++ < 8) op = rekkeFolgeOppgave(rng);
      ette(op.n); oppgaver.push(op);
    } else if (type === 'produkt') {
      const innla = produkter.length ? produkter.pop() : (flerePar[0] || { p: 12, par: [[2, 6], [3, 4]] });
      const op = produktOppgave(rng, innla);
      ette(`p:${op.produkt}`); oppgaver.push(op);
    }
  }
  // Rekkjefølgja er allereie variert (round-robin + mot nabo-duplikat) —
  // sortering etter type/produkt ville gjeve dei like oppgåvene i klynger.
  oppgaver.forEach((oppgave, i) => { oppgave.nr = i + 1; });
  return oppgaver;
}
