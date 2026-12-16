// xtab — applikasjon. All tilstand i localStorage (js/store.js).
import { APP_VERSION } from './version.js';
import { dagensDato, dagligSett, frittSett } from './tasks.js';
import { poengForSvar, erKorrekt, takPoeng, SNIPP_4S } from './scoring.js';
import { tenketidMs, antallForNivå, kravSnittMs, vurderNivå, TENGETID_S } from './niva.js';
import { lastPool, avatarUrl, dagAvatar } from './avatar.js';
import {
  getBruker, setBruker, getDag, settDag, getStreak, registrerFullfort,
  brukFryse, vedKvartalsvis, streakAktiv, getMastery, oppdaterMastery,
  getNivå, settNivå, getAvatarer, leggTilAvatar,
  nullstillAlleData,
} from './store.js';
import { ledertavle, leggTilVenn, fjernVenn, settVennPoeng, venneliste, tilfeldigKallenavn } from './leaderboard.js';
import {
  el, visSkjerm, toast, spillLyd, settLydPa, vibrasjon, flyPoeng,
  lagTallfelt, prikkeHtml, datoNorsk, formaterTid,
} from './ui.js';

const { $ } = el;

// ================== Tilstand ==================
let dag = dagensDato(0);
let økt = null; // { oppgaver, i, poeng, streak, riktige, feil, start, t0, oppgaveT0, tidPer, svar, omprov, fritt, dagleg }

function innstillinger() { return getBruker().innstillinger || (getBruker().innstillinger = {}); }

// ================== Oppstart ==================
function boot() {
  vedKvartalsvis();
  const b = getBruker();
  settLydPa(b.innstillinger.lyd !== false);
  oppdaterTopp();
  byggTabellvalg();
  byggTallfelt();
  oppdaterHeim();
  nedtellingTikk();
  if (!b.navn) $('dlg-velkom').showModal();
  visSkjerm('heim');
  setInterval(nedtellingTikk, 1000);
  // Døgnleg nullstilling ved midnatt (lokal tid)
  setInterval(() => {
    const nytt = dagensDato(0);
    if (nytt !== dag && !økt) { dag = nytt; oppdaterTopp(); oppdaterHeim(); }
  }, 30000);
  registrerSW();
  bind();
  lastPool(); // varmer avatar-poolen (SW cache)
}

function registrerSW() {
  if ('serviceWorker' in navigator && window.isSecureContext) {
    addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { /* SW valfritt */ });
    });
  }
}

// ================== Topp / heim ==================
function oppdaterTopp() {
  $('dato-label').textContent = datoNorsk(dag);
  const s = getStreak();
  $('streak-tal').textContent = s.current;
  $('streak-boks').classList.toggle('sløkt', !streakAktiv());
  $('niva-tal').textContent = getNivå();
}

function nedtellingTikk() {
  const naa = new Date();
  const sluttenAvDagen = new Date(naa);
  sluttenAvDagen.setHours(24, 0, 0, 0);
  const t = Math.max(0, sluttenAvDagen - naa);
  const h = String(Math.floor(t / 3600000)).padStart(2, '0');
  const m = String(Math.floor(t / 60000) % 60).padStart(2, '0');
  const s = String(Math.floor(t / 1000) % 60).padStart(2, '0');
  $('nedtelling').textContent = `Ny dag om ${h}:${m}:${s}`;
}

function oppdaterHeim() {
  const nivå = getNivå();
  const antall = antallForNivå(nivå);
  const tid = tenketidMs(nivå) / 1000;
  const krav = kravSnittMs(nivå);
  const dagres = getDag(dag);
  const status = $('dag-status');
  const poengEl = $('dag-poeng');
  const knapp = $('knapp-start-dag');
  const s = getStreak();
  $('dag-niva').textContent = nivå;
  if (dagres && dagres.fullfort) {
    status.textContent = 'Fullført i dag ✅';
    poengEl.innerHTML = `${dagres.poeng} p <span class="liten">av ${takPoeng(dagres.antall)} mogleg</span>`;
    poengEl.classList.add('full');
    knapp.textContent = '▶ Spel dagens sett om att (utan poeng)';
  } else {
    status.textContent = `${s.current} dagar på rad`;
    poengEl.innerHTML = `<span class="liten">${antall} oppgåver ventar</span>`;
    poengEl.classList.remove('full');
    knapp.textContent = '▶ Start dagens oppdrag';
  }
  $('dag-krav').textContent = `Nivå ${nivå}: ${antall} oppgåver · ${tid} s tenketid per oppgåve`
    + (krav ? ` · snitt under ${krav / 1000} s per oppgåve → nivå ${nivå + 1}`
      : ' · maksnivå — berre å nyte! 🏆');
  oppdaterMiniLeiar();
}

function oppdaterMiniLeiar() {
  const rader = ledertavle('dag', dag).filter(r => r.poeng > 0).slice(0, 5);
  const boks = $('mini-leiar');
  if (!rader.length) {
    boks.innerHTML = '<h3>🏆 Dagens ledertavle</h3><p class="lemning">Fullfør dagens oppdrag, så kjem du hit! Speler du mot vener, finn du dei under Ledertavle.</p>';
    return;
  }
  boks.innerHTML = '<h3>🏆 Dagens ledertavle</h3>' + rader.map(r =>
    `<div class="mini-rad${r.meg ? ' meg' : ''}"><span class="plass">${r.plass}.</span><span>${r.avatar}</span><span class="navn-c">${r.navn}</span><span class="poeng-c">${r.poeng.toFixed(1)} p/oppgåve</span></div>`).join('');
}

// ================== Spill ==================
function startDaglig() {
  const res = getDag(dag);
  const dagleg = !(res && res.fullfort); // atterspeling utan poeng
  startØkt(dagligSett(dag, antallForNivå(getNivå())), { fritt: false, dagleg });
}
function startFritt() {
  const tabell = $('fritt-tabell').value;
  const antall = Number($('fritt-antall').value);
  startØkt(frittSett(tabell, antall, getMastery(), dag + Date.now()), { fritt: true, dagleg: false });
}

function startØkt(oppgaver, meta) {
  økt = {
    oppgaver, i: 0, poeng: 0, streak: 0, riktige: 0, feil: 0,
    start: Date.now(), t0: 0, oppgaveT0: 0, tidPer: [], svar: '', omprov: false,
    ventarSvar: false, fritt: meta.fritt, dagleg: meta.dagleg,
  };
  visSkjerm('spill');
  $('spill-rekke').textContent = '';
  visNesteOppgave();
}

function visNesteOppgave() {
  const op = økt.oppgaver[økt.i];
  økt.svar = '';
  økt.omprov = false;
  økt.ventarSvar = true;
  økt.t0 = Date.now();
  økt.oppgaveT0 = Date.now();
  økt.sammenlikningSvar = null;

  $('framsteg').textContent = `${økt.i + 1} / ${økt.oppgaver.length}`;
  $('spill-poeng').textContent = (økt.fritt ? 'Øving · ' : '') + økt.poeng + ' p';
  $('spill-rekke').textContent = økt.streak >= 2 ? '🔥' + økt.streak : '';
  $('tilbakemelding').textContent = '';
  $('tilbakemelding').className = 'tilbakemelding';
  const sf = $('svarfelt');
  sf.textContent = '';
  sf.classList.add('tom');
  sf.hidden = op.type === 'sammenligning';
  $('sammenlikning').hidden = op.type !== 'sammenligning';
  $('knapp-svar').disabled = true;
  const klargjoring = $('klargjoring');
  klargjoring.hidden = op.type === 'sammenligning';
  klargjoring.style.opacity = '1';
  startTidsbar();
  startNedtelling();

  const sp = t => `<span class="spørsmål">${t}</span>`;
  if (op.type === 'direkte') {
    $('oppgave').innerHTML = `${op.a} × ${op.b} = ${sp('?')}`;
  } else if (op.type === 'manglende') {
    $('oppgave').innerHTML = op.side === 'hoyre'
      ? `${op.a} × ${sp('?')} = ${op.produkt}`
      : `${sp('?')} × ${op.b} = ${op.produkt}`;
  } else if (op.type === 'produkt') {
    $('oppgave').innerHTML = `${sp('?')} × ${sp('?')} = ${op.produkt}`;
  } else if (op.type === 'sammenligning') {
    $('oppgave').innerHTML = `${op.a} × ${op.b} <span class="ok">?</span> ${op.c} × ${op.d}`;
  } else if (op.type === 'rekke') {
    $('oppgave').innerHTML = `${op.ledd.join(', ')}, ${sp('?')}`;
  }
  $('oppgave').setAttribute('aria-label', oppgaveTekst(op));
}

function oppgaveTekst(op) {
  if (op.type === 'direkte') return `${op.a} gonger ${op.b} er kor mykje?`;
  if (op.type === 'manglende') return op.side === 'hoyre'
    ? `${op.a} gonger kva er ${op.produkt}?` : `Kva gonger ${op.b} er ${op.produkt}?`;
  if (op.type === 'produkt') return `Kva to tal gonger ${op.produkt}? Svaret er to tal, skillde med gangteikn.`;
  if (op.type === 'sammenligning') return `${op.a} gonger ${op.b} samanlikna med ${op.c} gonger ${op.d}. Kva er størst?`;
  return `Kva er neste tal i følgja: ${op.ledd.join(', ')}?`;
}

// Tidsbar: spenover nivået si tenketid; bonus-grensa (2 s / 4 s) ligg i scoring.js.
let tidsRaf = null;
function startTidsbar() {
  const bar = $('tidsbar');
  cancelAnimationFrame(tidsRaf);
  const T = økt.fritt ? SNIPP_4S * 1.5 : tenketidMs(getNivå());
  const start = performance.now();
  const beveg = (no) => {
    const f = Math.min(1, (no - start) / T);
    bar.style.transform = `scaleX(${1 - f})`;
    if (f < 1) tidsRaf = requestAnimationFrame(beveg);
  };
  bar.style.transform = 'scaleX(1)';
  tidsRaf = requestAnimationFrame(beveg);
}
function stoppTidsbar() { cancelAnimationFrame(tidsRaf); }

// Tenketida: berre for daglege sett — utløp = vis fasit, la spelaren øve vidare (utan poeng).
let tenketidUr = null;
function startNedtelling() {
  clearTimeout(tenketidUr);
  if (økt.fritt) return;
  tenketidUr = setTimeout(tidsUtløp, tenketidMs(getNivå()));
}
function stoppNedtelling() { clearTimeout(tenketidUr); }
function tidsUtløp() {
  if (!økt || !økt.ventarSvar) return;
  visFasitOgOmprov('Tida er ute — ingen fare!');
}

// ---------- Svarinnsamling ----------
function sifferEndring(t) {
  if (!økt || !økt.ventarSvar) return;
  const op = økt.oppgaver[økt.i];
  const sf = $('svarfelt');
  if (t === 'slett') økt.svar = økt.svar.slice(0, -1);
  else if (t === 'gange') {
    // Gangteiknet skil dei to faktorane i produkt-oppgåver; elles: ingen effekt.
    if (op.type === 'produkt' && !økt.svar.includes(',') && økt.svar.length < 6) økt.svar += ',';
  }
  else if (t === ',') { if (op.type === 'produkt' && !økt.svar.includes(',') && økt.svar) økt.svar += ','; }
  else if (økt.svar.length < 4) økt.svar += t;
  sf.textContent = økt.svar.replace(/,/g, ' × ');
  sf.classList.toggle('tom', !økt.svar);
  $('knapp-svar').disabled = !gyldigSvar();
  spillLyd('klikk', innstillinger());
}
function gyldigSvar() {
  const op = økt.oppgaver[økt.i];
  if (!økt.svar) return false;
  if (op.type === 'produkt') return økt.svar.split(/[\s,×x*]+/).filter(Boolean).length === 2;
  return /^\d+$/.test(økt.svar);
}
function tolkSvar() {
  const op = økt.oppgaver[økt.i];
  if (op.type === 'produkt') return økt.svar.split(/[\s,×x*]+/).filter(Boolean).map(Number);
  return økt.svar;
}

function sammenlikningSvar(svar) {
  if (!økt || !økt.ventarSvar) return;
  økt.sammenlikningSvar = svar;
  for (const b of document.querySelectorAll('.slå-velg')) {
    b.setAttribute('aria-pressed', String(b.dataset.svar === svar));
  }
  leverSvar();
}

// ---------- Svarlevering ----------
function leverSvar() {
  if (!økt || !økt.ventarSvar) return;
  const op = økt.oppgaver[økt.i];
  if (op.type !== 'sammenligning' && !gyldigSvar()) return; // tomt/ufullstendig svar tel ikkje
  const svartMs = Date.now() - økt.t0;
  const korrekt = op.type === 'sammenligning'
    ? økt.sammenlikningSvar === op.svar
    : erKorrekt(op, tolkSvar());

  if (op.type === 'produkt' && korrekt) {
    const p = tolkSvar();
    $('svarfelt').textContent = `${p[0]} × ${p[1]}`;
    $('svarfelt').classList.remove('tom');
  }

  const innstr = innstillinger();
  const t = $('tilbakemelding');

  if (korrekt) {
    stoppTidsbar();
    stoppNedtelling();
    økt.ventarSvar = false;
    // Klåringstida for oppgåva = heile tida frå ho først vist til ho er løyst (tel med omprov).
    økt.tidPer.push(Date.now() - økt.oppgaveT0);
    const r = poengForSvar(true, svartMs, økt.streak, økt.omprov);
    økt.streak = r.streak;
    økt.riktige += 1;
    if (!økt.fritt) økt.poeng += r.poeng;
    $('spill-poeng').textContent = (økt.fritt ? 'Øving · ' : '') + økt.poeng + ' p';
    $('spill-rekke').textContent = økt.streak >= 2 ? '🔥' + økt.streak : '';

    const ros = ['Flott!', 'Bra jobba!', 'Smyge!', 'Precis!', 'Ellesau!', 'Du er geit!'];
    let tekst = ros[Math.floor(Math.random() * ros.length)];
    const bonusTekst = [];
    if (r.bonus.tid) bonusTekst.push(`⚡ +${r.bonus.tid} rask!`);
    if (r.bonus.rekke) bonusTekst.push(`🔥 +${r.bonus.rekke} rekkje!`);
    if (bonusTekst.length) tekst += '  ' + bonusTekst.join(' ');
    t.textContent = tekst;
    t.className = 'tilbakemelding god';

    if (!økt.fritt) {
      const re = $('svarfelt').getBoundingClientRect();
      flyPoeng('+' + r.poeng, re.left + re.width / 2 - 20, re.top - 10);
    }
    spillLyd(r.bonus.rekke ? 'bonus' : 'riktig', innstr);
    vibrasjon(r.bonus.rekke ? [30, 40, 60] : 35, innstr.vibrasjon !== false);
    const flamme = $('flamme');
    flamme.classList.remove('puls');
    void flamme.offsetWidth;
    flamme.classList.add('puls');

    oppdaterMastery(op, true, svartMs);
    setTimeout(neste, 950);
  } else {
    økt.feil += 1;
    økt.streak = 0;
    spillLyd('feil', innstr);
    vibrasjon([50, 30, 50], innstr.vibrasjon !== false);
    $('oppgave').classList.add('rists');
    setTimeout(() => $('oppgave').classList.remove('rists'), 600);
    visFasitOgOmprov(null);
    oppdaterMastery(op, false, svartMs);
  }
}

// Vennleg, ikkje straffande: vis fasit + forklaring, la omprov skje (utan bonus).
function visFasitOgOmprov(innleiing) {
  const op = økt.oppgaver[økt.i];
  stoppTidsbar();
  stoppNedtelling();
  const fasit = op.type === 'sammenligning'
    ? (op.svar === 'li' ? 'Dei er like store' : `${op.svar === 'v' ? op.a + '×' + op.b : op.c + '×' + op.d} er størst`)
    : `Svaret er ${op.svar}`;
  $('tilbakemelding').className = 'tilbakemelding mit';
  $('tilbakemelding').innerHTML = `${innleiing ? innleiing + ' ' : ''}${fasit}<div class="forklaring">${op.forklaring}</div>`
    + (op.tips ? `<div class="tips-tekst">💡 ${op.tips}</div>` : '')
    + (op.prikker ? prikkeHtml(op.prikker.grupper, op.prikker.per, op.prikker.marker) : '');
  setTimeout(() => {
    $('tilbakemelding').innerHTML += '<div class="forklaring">Prøv ei gang til — no tel ikkje poenga, men du lærer! 🙂</div>';
    klargjoringForOmprov();
  }, 2300);
}

function klargjoringForOmprov() {
  const op = økt.oppgaver[økt.i];
  økt.omprov = true;
  økt.ventarSvar = true;
  økt.t0 = Date.now();
  økt.svar = '';
  $('sammenlikning').hidden = op.type !== 'sammenligning';
  $('klargjoring').hidden = op.type === 'sammenligning';
  $('svarfelt').textContent = '';
  $('svarfelt').classList.add('tom');
  $('knapp-svar').disabled = true;
  for (const b of document.querySelectorAll('.slå-velg')) b.setAttribute('aria-pressed', 'false');
}

function neste() {
  økt.i += 1;
  if (økt.i >= økt.oppgaver.length) { avslutt(); return; }
  visNesteOppgave();
}

async function avslutt() {
  stoppTidsbar();
  stoppNedtelling();
  const tidMs = Date.now() - økt.start;
  const innstr = innstillinger();
  spillLyd('slutt', innstr);
  const antall = økt.oppgaver.length;

  let HTML = '';
  if (økt.fritt) {
    HTML += `<div class="res-tal">${økt.riktige}/${antall}</div>
      <p class="lemning">God økt! Du øvde på akkurat det som trengde det. 🌱</p>`;
  } else {
    const snittMs = Math.round(økt.tidPer.reduce((s, v) => s + v, 0) / antall);
    const resultat = {
      dato: dag, poeng: økt.poeng, tidMs, snittMs, riktige: økt.riktige, feil: økt.feil,
      antall, nivå: getNivå(), fullfort: økt.dagleg,
    };
    const gammal = getDag(dag);
    const nyBest = !gammal || !gammal.fullfort || økt.poeng > gammal.poeng;
    if (økt.dagleg || nyBest) settDag(dag, { ...gammal, ...resultat, fullfort: (gammal && gammal.fullfort) || økt.dagleg });

    let streakNyhet = '';
    if (økt.dagleg) {
      const s = registrerFullfort(dag);
      const kp = s.milepael[s.milepael.length - 1];
      if (kp && s.current === kp) {
        streakNyhet = `<div class="milepael">🏅 Ny milepæl: ${kp} dagar på rad!</div>`;
        spillLyd('bonus', innstr);
        vibrasjon([60, 50, 60, 50, 120], innstr.vibrasjon !== false);
      } else {
        streakNyhet = `<div class="res-streak">🔥 ${s.current} dagar på rad</div>`;
      }
    }
    const plassen = ledertavle('dag', dag).find(r => r.meg);

    // Nivåprøving: alle klårede + snitt under kravet → opp eit nivå.
    const forrigeNivå = getNivå();
    const krav = kravSnittMs(forrigeNivå);
    const nivaVurdering = vurderNivå(forrigeNivå, snittMs, økt.riktige >= antall);
    if (nivaVurdering.opp) {
      settNivå(nivaVurdering.nytt);
      spillLyd('bonus', innstr);
      vibrasjon([80, 60, 80, 60, 160], innstr.vibrasjon !== false);
    }
    const snittTekst = `Snitt ${formaterTid(snittMs)} per oppgåve`;
    const nivaRett = nivaVurdering.opp
      ? `<div class="milepael niva-opp">🚀 Nytt nivå: ${nivaVurdering.nytt}! Fleire oppgåver og kortare tenketid ventar. trykk NIVÅ for krava.</div>`
      : (krav
        ? `<div class="res-radd"><span>Nivåkrav</span><b>${formaterTid(krav)} snitt — ${snittMs <= krav ? 'oppfylt!' : `du er ${formaterTid(snittMs - krav)} unna`}</b></div>`
        : '');

    // Premie: dagens avatar til galleriet (berre ved førstegongs fullføring).
    let avatarHtml = '';
    if (økt.dagleg) {
      const premie = await premieAvatar(dag, innstr);
      if (premie) {
        avatarHtml = `<div class="premie">
          <div class="premie-ramme"><img src="${avatarUrl(premie.fil)}" alt="Dagens avatar: ${premie.fil}"></div>
          <div>${premie.ny ? '🎁 Ny avatar til galleriet!' : '🎁 Dagens avatar (allereie i samlinga di)'}</div>
        </div>`;
      }
    }

    const tid = `${økt.riktige} riktig · ${økt.feil} feil · ${formaterTid(tidMs)}`;
    HTML += `<div class="res-tal">${økt.poeng} p</div>
      <p class="lemning">av ${takPoeng(antall)} moglege · ${snittTekst}</p>
      ${streakNyhet}
      ${nivaRett}
      ${avatarHtml}
      <div class="res-radd"><span>I dag</span><b>${tid}</b></div>
      <div class="res-radd"><span>Plass i dag</span><b>${plassen ? plassen.plass : '–'}.</b></div>
      <button class="cta" id="knapp-del">📤 Del resultatet</button>`;
  }
  HTML += `<div class="rad" style="margin-top:.8rem">
      <button class="kt" id="knapp-res-heim">🏠 Heim</button>
      <button class="kt" id="knapp-res-leiar">🏆 Tavla</button>
    </div>`;
  $('resultat-kort').innerHTML = HTML;
  $('knapp-res-heim').addEventListener('click', () => { visSkjerm('heim'); oppdaterTopp(); oppdaterHeim(); });
  $('knapp-res-leiar').addEventListener('click', () => visLeiar('dag'));
  const del = $('knapp-del');
  if (del) del.addEventListener('click', delResultat);
  visSkjerm('resultat');
  økt = null;
}

async function premieAvatar(dato, innstr) {
  const pool = await lastPool();
  if (!pool.length) return null;
  const eigde = getAvatarer().map(a => a.fil);
  const val = dagAvatar(pool, eigde, dato);
  if (!val) return null;
  const r = leggTilAvatar(val.fil, dato);
  spillLyd('bonus', innstr);
  return { ...val, ny: r.ny };
}

function delResultat() {
  const r = getDag(dag);
  const tekst = `⚡ xtab ${dag}: ${r.poeng} poeng på ${r.antall} oppgåver (nivå ${r.nivå || 1})! Snitt ${formaterTid(r.snittMs)} per oppgåve.`;
  if (navigator.share) {
    navigator.share({ title: 'xtab', text: tekst }).catch(() => { /* avbrote */ });
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(tekst).then(() => toast('Resultatet er kopiert! 📋')).catch(() => toast(tekst));
  } else toast(tekst);
}

// ================== Galleri ==================
function visGalleri(sisteFil) {
  visSkjerm('galleri');
  const eige = getAvatarer();
  lastPool().then(pool => {
    $('galleri-alle').textContent = pool.length || eige.length;
    $('galleri-teljar').innerHTML = `<b>${eige.length}</b> av ${pool.length || '—'} avatarar samla`
      + (eige.length ? ` · ${Math.round(eige.length / (pool.length || 1) * 100)} %` : '');
    const rekke = [...eige].reverse(); // nyaste fyrst
    $('galleri-rutenett').innerHTML = rekke.map((a, i) => {
      const ny = a.fil === sisteFil;
      return `<figure class="galleri-brikke${ny ? ' ny' : ''}">
        <img src="${avatarUrl(a.fil)}" alt="Avatar ${a.fil}" loading="lazy">
        <figcaption>${datoNorsk(a.dato)}</figcaption></figure>`;
    }).join('');
    const nyBoks = $('galleri-nyboks');
    if (sisteFil) {
      nyBoks.hidden = false;
      nyBoks.innerHTML = `<div class="premie-ramme"><img src="${avatarUrl(sisteFil)}" alt="Nyaste avatar"></div><span>🎁 Nyaste premie</span>`;
    } else nyBoks.hidden = true;
  });
}

// ================== Ledertavle ==================
let leiarPeriode = 'dag';
function visLeiar(periode) {
  leiarPeriode = periode || leiarPeriode;
  visSkjerm('leiar');
  for (const f of document.querySelectorAll('.fane')) {
    const aktiv = f.dataset.periode === leiarPeriode;
    f.classList.toggle('aktiv', aktiv);
    f.setAttribute('aria-selected', String(aktiv));
  }
  const rader = ledertavle(leiarPeriode, dag);
  const tittel = { dag: 'I dag', veke: 'Denne veka', manad: 'Denne månaden' }[leiarPeriode];
  $('leiar-liste').innerHTML =
    `<p class="lemning">Alle spelarar på same nivå får dei same oppgåvene. Poeng per oppgåve gjer at ulike nivå kan målast mot kvarandre.</p>` +
    rader.map(r =>
      `<div class="mini-rad${r.meg ? ' meg' : ''}"><span class="plass">${r.plass}.</span><span>${r.avatar}</span><span class="navn-c">${r.navn}</span><span class="poeng-c">${r.poeng.toFixed(1)} p/oppgåve</span></div>`).join('')
    + `<p class="lemning" style="margin-top:.4rem">${tittel} · ${rader.length} spelar(ar)</p>`;
  oppdaterVennliste();
}

function oppdaterVennliste() {
  const v = venneliste();
  const antall = antallForNivå(getNivå());
  const dagLabel = dag.slice(8) + '.' + dag.slice(5, 7);
  $('venn-liste').innerHTML = v.map(venn => {
    const d = venn.dager && venn.dager[dag];
    const p = d ? d.poeng : '';
    const a = d && d.antall ? d.antall : '';
    return `<div class="venn-rad"><span>${venn.avatar}</span><span class="navn-c">${venn.navn}</span>
      <label style="font-size:.8rem">poeng ${dagLabel}: <input type="number" min="0" max="9999" inputmode="numeric" value="${p}" data-venn="${venn.navn}" data-felt="poeng" aria-label="Poeng for ${venn.navn} i dag"></label>
      <label style="font-size:.8rem">oppgåver: <input type="number" min="1" max="60" inputmode="numeric" value="${a}" placeholder="${antall}" data-venn="${venn.navn}" data-felt="antall" aria-label="Tal oppgåver for ${venn.navn} i dag"></label>
      <button class="slett-venn" data-venn="${venn.navn}" aria-label="Fjern ${venn.navn}">✕</button></div>`;
  }).join('');
  for (const inp of $('venn-liste').querySelectorAll('input')) {
    inp.addEventListener('change', () => {
      const venn = venneliste().find(x => x.navn === inp.dataset.venn);
      const d = (venn.dager && venn.dager[dag]) || {};
      d[inp.dataset.felt] = inp.value;
      settVennPoeng(inp.dataset.venn, dag, d.poeng, d.antall || antall);
      visLeiar();
    });
  }
  for (const b of $('venn-liste').querySelectorAll('button.slett-venn')) {
    b.addEventListener('click', () => { fjernVenn(b.dataset.venn); visLeiar(); });
  }
}

// ================== Innstillingar ==================
function visInnstillinger() {
  visSkjerm('innstillinger');
  const b = getBruker();
  $('inn-navn').value = b.navn || '';
  $('inn-lyd').checked = b.innstillinger.lyd !== false;
  $('inn-vibrasjon').checked = b.innstillinger.vibrasjon !== false;
  const s = getStreak();
  $('fryse-status').innerHTML = `🧊 Fryse tilgjengeleg: <b>${s.freezes}</b> · Rekkje: <b>${s.current}</b> dagar`
    + (s.freezeActive ? ' · <b>aktiv no</b> ❄️' : '');
  const nivå = getNivå();
  $('niva-forklaring').innerHTML =
    `Du er på <b>nivå ${nivå}</b>: ${antallForNivå(nivå)} oppgåver, ${tenketidMs(nivå) / 1000} s tenketid.<br>`
    + `Nivåa har ${TENGETID_S.join(' → ')} sekund tenketid. Klargjer du dagssettet med snitt under krava, stig du — nivået går ALDRI ned.<br>`
    + `Fullførte dagssett: <b>${getAvatarer().length}</b> avatarar i galleriet.`;
  byggForelderVising();
  $('versjonsfot').textContent = `v${APP_VERSION} · Lagt ved: ${nyttDato()}`;
}
function nyttDato() {
  const b = getBruker();
  try { return new Date(b.opprettet).toLocaleDateString('nb-NO'); } catch { return '–'; }
}

function byggTabellvalg() {
  const s = $('fritt-tabell');
  for (let i = 1; i <= 10; i++) {
    const o = document.createElement('option');
    o.value = String(i); o.textContent = `Gange ${i}`;
    s.appendChild(o);
  }
}

function byggForelderVising() {
  const m = getMastery();
  const rader = [];
  for (let a = 1; a <= 10; a++) {
    for (let b = a; b <= 10; b++) {
      const e = m[`${a}x${b}`];
      if (!e || e.riktige + e.feil === 0) continue;
      const total = e.riktige + e.feil;
      const andel = e.riktige / total;
      rader.push({ par: `${a}×${b}`, andel, snitt: e.snittTid });
    }
  }
  const vakre = rader.filter(r => r.andel >= 0.9 && r.snitt <= 2500).length;
  if (!rader.length) {
    $('forelder-vising').innerHTML = '<p class="lemning">Spelet startar — statistikken kjem hit etter kvart.</p>';
    return;
  }
  const farg = r => r.andel >= 0.9 && r.snitt <= 2500 ? 'mest' : r.andel >= 0.7 ? 'midt' : 'svak';
  const tabell = rader.map(r => `<div class="master-celle ${farg(r)}" title="${Math.round(r.andel * 100)} % rett, snitt ${(r.snitt / 1000).toFixed(1)} s">${r.par}</div>`).join('');
  const slov = rader.filter(r => farg(r) === 'svak').slice(0, 3).map(r => r.par).join(', ');
  $('forelder-vising').innerHTML =
    `<p class="lemning" style="margin:0">📊 <b>${vakre}</b> av ${rader.length} faktum meistra (≥90 % rett under 2,5 s).
     ${slov ? 'Tren mest på: <b>' + slov + '</b>.' : 'Alle faktum ser gode ut! 🎉'}</p>
     <div class="master-tabell">${tabell}</div>
     <p class="privat" style="margin-top:.4rem">Grønt = meistra · blått = greitt · oransje = tren meir. Alt ligg berre på denne eininga.</p>`;
}

// ================== Bindingar ==================
function bind() {
  $('knapp-innstillinger').addEventListener('click', visInnstillinger);
  $('knapp-start-dag').addEventListener('click', startDaglig);
  $('knapp-fritrening').addEventListener('click', () => visSkjerm('fritt-oppsett'));
  $('knapp-leiar').addEventListener('click', () => visLeiar('dag'));
  $('knapp-galleri').addEventListener('click', () => visGalleri(null));
  $('knapp-start-fritt').addEventListener('click', startFritt);
  $('niva-boks').addEventListener('click', () => {
    const nivå = getNivå();
    const krav = kravSnittMs(nivå);
    toast(krav
      ? `Nivå ${nivå}: ${antallForNivå(nivå)} oppgåver, ${tenketidMs(nivå) / 1000} s tenketid. Snitt under ${krav / 1000} s → nivå ${nivå + 1}.`
      : `Nivå ${nivå} — maksnivå! ${antallForNivå(nivå)} oppgåver på ${tenketidMs(nivå) / 1000} s tenketid. 🏆`);
  });
  $('knapp-avbryt').addEventListener('click', () => {
    stoppTidsbar(); stoppNedtelling(); økt = null; visSkjerm('heim'); oppdaterHeim();
  });
  for (const b of document.querySelectorAll('.tilbake')) {
    b.addEventListener('click', () => { visSkjerm(b.dataset.att); oppdaterHeim(); });
  }
  for (const f of document.querySelectorAll('.fane')) {
    f.addEventListener('click', () => visLeiar(f.dataset.periode));
  }
  for (const b of document.querySelectorAll('.slå-velg')) {
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => sammenlikningSvar(b.dataset.svar));
  }
  $('knapp-svar').addEventListener('click', () => leverSvar());
  $('knapp-venn-tilsett').addEventListener('click', () => {
    const r = leggTilVenn($('venn-navn').value);
    if (r.ok) { $('venn-navn').value = ''; visLeiar(); } else toast(r.grunn);
  });

  // Velkomst
  $('knapp-velk-forslag').addEventListener('click', () => { $('velk-navn').value = tilfeldigKallenavn(); });
  $('knapp-velk-start').addEventListener('click', () => {
    const b = getBruker();
    b.navn = ($('velk-navn').value.trim() || tilfeldigKallenavn()).slice(0, 14);
    setBruker(b);
    $('dlg-velkom').close();
    oppdaterHeim();
  });

  // Innstillingar
  $('inn-navn').addEventListener('change', () => { const b = getBruker(); b.navn = $('inn-navn').value.trim().slice(0, 14); setBruker(b); });
  $('knapp-nytt-navn').addEventListener('click', () => { $('inn-navn').value = tilfeldigKallenavn(); });
  $('inn-lyd').addEventListener('change', () => {
    const b = getBruker(); b.innstillinger.lyd = $('inn-lyd').checked; setBruker(b); settLydPa($('inn-lyd').checked);
  });
  $('inn-vibrasjon').addEventListener('change', () => {
    const b = getBruker(); b.innstillinger.vibrasjon = $('inn-vibrasjon').checked; setBruker(b);
  });
  $('knapp-fryse').addEventListener('click', () => {
    const r = brukFryse();
    toast(r.ok ? '❄️ Frysen er aktiv! Rekkja døyr ikkje i morgon.' : r.grunn);
    visInnstillinger();
  });
  $('knapp-nullstill').addEventListener('click', () => $('dlg-nullstill').showModal());
  $('knapp-nullstill-nei').addEventListener('click', () => $('dlg-nullstill').close());
  $('knapp-nullstill-ja').addEventListener('click', () => {
    nullstillAlleData();
    $('dlg-nullstill').close();
    location.reload();
  });

  // Tastatur for talleinngang (skule-PC)
  addEventListener('keydown', (e) => {
    if (!økt || !økt.ventarSvar) return;
    const op = økt.oppgaver[økt.i];
    if (op.type === 'sammenligning') {
      // Piltasten peikar mot den store sida: ← peikar på «<» = høgre størst.
      if (e.key === 'ArrowLeft') sammenlikningSvar('h');
      if (e.key === 'ArrowRight') sammenlikningSvar('v');
      if (e.key === 'ArrowDown' || e.key === '=') sammenlikningSvar('li');
      return;
    }
    if (/^[0-9]$/.test(e.key)) sifferEndring(e.key);
    else if (e.key === 'Backspace') sifferEndring('slett');
    else if (e.key === '*' || e.key === 'x' || e.key === 'X') sifferEndring('gange');
    else if (e.key === ' ' || e.key === 'Enter' || e.key === ',') sifferEndring(e.key === ',' ? ',' : 'tok');
    const fokusTast = document.activeElement && document.activeElement.classList.contains('tast');
    if (!fokusTast && (e.key === ' ' || e.key === 'Enter')) e.preventDefault();
  });
}

function byggTallfelt() {
  lagTallfelt($('tallfelt'), (t) => {
    if (t === 'tok') { leverSvar(); return; }
    sifferEndring(t);
  });
}

document.addEventListener('DOMContentLoaded', boot);
