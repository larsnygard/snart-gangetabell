// xtab — applikasjon. All tilstand i localStorage (js/store.js). All tekst via i18n (js/i18n.js).
import { APP_VERSION } from './version.js';
import { dagensDato, dagligSett } from './tasks.js';
import { poengForSvar, erKorrekt, takPoeng, SNIPP_4S } from './scoring.js';
import {
  MODAR, MINUTT_MS, TJUE_ANTALL, normaliserFilter, filterForSpel,
  spelSett, fridPoeng, rekordNyckel,
} from './games.js';
import { tenketidMs, antallForNivå, kravSnittMs, vurderNivå, TENGETID_S } from './niva.js';
import { lastPool, avatarUrl, dagAvatar } from './avatar.js';
import {
  getBruker, setBruker, getDag, settDag, getStreak, registrerFullfort,
  brukFryse, vedKvartalsvis, streakAktiv, getMastery, oppdaterMastery,
  getNivå, settNivå, getAvatarer, leggTilAvatar, oppdaterMinibest, getMinibest,
  nullstillAlleData,
} from './store.js';
import {
  el, visSkjerm, toast, spillLyd, settLydPa, vibrasjon, flyPoeng,
  lagTallfelt, prikkeHtml, datoNorsk, formaterTid,
} from './ui.js';
import { t, applyStatic, lastSpråk, lagretSpråk, settSpråk, intlLokale, MÅL } from './i18n.js';
import { rngFromString } from './rng.js';

const { $ } = el;

// Anonymt kallenamn (velkomstdialogen) — heilt lokalt, ingen data går ut.
const KALLENAMN = ['Blits', 'Troll', 'Pilo', 'Bamse', 'Skogen', 'Lava', 'Stjernehav',
  'Hekkelbra', 'Snarveven', 'Torsken', 'Nordlys', 'Ulabrand', 'Fonna', 'Skipan', 'Vikingen'];
function tilfeldigKallenavn() {
  const r = rngFromString('navn:' + Date.now() + Math.random());
  const n = KALLENAMN[Math.floor(r() * KALLENAMN.length)];
  const nr = 10 + Math.floor(r() * 89);
  return `${n}${nr}`;
}

// ================== Tilstand ==================
let dag = dagensDato(0);
let økt = null; // { oppgaver, i, poeng, streak, riktige, feil, start, t0, oppgaveT0, tidPer, svar, omprov, fritt, dagleg }
let sisteRender = null; // kva som må bygges på nytt ved språkbyte

function innstillinger() { return getBruker().innstillinger || (getBruker().innstillinger = {}); }

// ================== Oppstart ==================
async function boot() {
  const startSpråk = lagretSpråk()
    || (MÅL.includes(navigator.language.slice(0, 2)) ? navigator.language.slice(0, 2) : 'nn');
  await lastSpråk(startSpråk);
  applyStatic();
  vedKvartalsvis();
  const b = getBruker();
  settLydPa(b.innstillinger.lyd !== false);
  oppdaterTopp();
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
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const registrer = () =>
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { /* SW valfritt */ });
  // i18n-hentinga kan gjere at «load» allereie er gått — registrer då med ein gong.
  if (document.readyState === 'complete') registrer();
  else addEventListener('load', registrer, { once: true });
}

// ---------- Språkbyte: bytt katalog og bygg att noverande skjerm ----------
async function byttSpråk(kode) {
  settSpråk(kode);
  $('inn-språk').value = kode;
  try {
    await lastSpråk(kode);
  } catch {
    await lastSpråk('nn'); // språkfil borte? ta grunnsporet
    settSpråk('nn');
    $('inn-språk').value = 'nn';
  }
  applyStatic();
  oppdaterTopp();
  byggTallfelt();
  if (sisteRender) sisteRender();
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
  const ms = Math.max(0, sluttenAvDagen - naa);
  const h = String(Math.floor(ms / 3600000)).padStart(2, '0');
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, '0');
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  $('nedtelling').textContent = t('nedtelling', { t: `${h}:${m}:${s}` });
}

function oppdaterHeim() {
  sisteRender = oppdaterHeim;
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
    status.textContent = t('heim.fullfort');
    poengEl.innerHTML = `${dagres.poeng} p <span class="liten">${t('heim.av', { max: takPoeng(dagres.antall) })}</span>`;
    poengEl.classList.add('full');
    knapp.textContent = t('heim.spelatt');
  } else {
    status.textContent = t('heim.rad', { n: s.current });
    poengEl.innerHTML = `<span class="liten">${t('heim.ventar', { n: antall })}</span>`;
    poengEl.classList.remove('full');
    knapp.textContent = t('heim.start');
  }
  $('dag-krav').textContent = t('heim.krav', { n: nivå, a: antall, t: tid })
    + (krav ? t('heim.krav2', { k: krav / 1000, n: nivå + 1 }) : t('heim.maks'));
}

// ================== Spill ==================
function startDaglig() {
  const res = getDag(dag);
  const dagleg = !(res && res.fullfort); // atterspeling utan poeng
  startØkt(dagligSett(dag, antallForNivå(getNivå())), { fritt: false, dagleg });
}
// ---------- Fritreining: fire modusar + eitt delt filter ----------
// Delte filter (tabellar + typar) ligg i innstillingane og gjeld alle modusane.
function filterFraSkjerm() {
  return normaliserFilter({
    tabellar: [...document.querySelectorAll('.tabell-chip[aria-pressed="true"]')].map(b => Number(b.dataset.tabell)),
    typar: $('fritt-typar').value,
  });
}
function lagreFilter(f) {
  const b = getBruker();
  b.innstillinger.filter = f;
  setBruker(b);
}
function startFrittModus(mod) {
  const spelval = { mod, tabellar: filterFraSkjerm().tabellar, typar: $('fritt-typar').value };
  lagreFilter(filterForSpel(spelval));
  const seed = dag + ':' + mod + ':' + Date.now();
  startØkt(spelSett(spelval, seed, getMastery()), {
    fritt: true, dagleg: false, mini: spelval, seed,
    rekordNyckel: rekordNyckel(spelval),
  });
}
function modusNamn(mod) { return t('fritt.' + mod); }

// Klokka i fritreningsøkt: nedteljing i Minuttet, oppatt teljing i dei andre.
// Feilfri har ikkje klokke — «x på rad» har plassen øvst i staden.
function fridKlokke() {
  const mod = økt.mini.mod;
  if (mod === 'feilfri') return '';
  if (mod === 'minutt') return '⏳ ' + formaterTid(Math.max(0, MINUTT_MS - (Date.now() - økt.start)));
  return '⏱ ' + formaterTid(Date.now() - økt.start);
}
function fridTopp() {
  const mod = økt.mini.mod;
  $('framsteg').textContent = fridFramsteg();
  $('spill-poeng').textContent = `${modusNamn(mod)} · ${økt.poeng} p`;
}
// Framstegsfeltet øvst i fritreningsøkta: teljar (tjue), rekkjeteljing (feilfri) eller klokke.
function fridFramsteg() {
  const mod = økt.mini.mod;
  if (mod === 'tjue') return `${økt.i + 1} / ${TJUE_ANTALL}`;
  if (mod === 'feilfri') return økt.streak >= 1 ? t('fritt.feilfri.rad', { n: økt.streak }) : '';
  return fridKlokke();
}

function startØkt(oppgaver, meta) {
  økt = {
    oppgaver, i: 0, poeng: 0, streak: 0, riktige: 0, feil: 0,
    start: Date.now(), t0: 0, oppgaveT0: 0, tidPer: [], svar: '', omprov: false,
    ventarSvar: false, fritt: meta.fritt, dagleg: meta.dagleg,
    mini: meta.mini || null, seed: meta.seed || null, sluttarsak: null,
    rekordNyckel: meta.rekordNyckel || null,
  };
  visSkjerm('spill');
  $('spill-rekke').textContent = '';
  // «Ferdig»-knappen høyrer berre til chill (utan tidspress).
  $('knapp-ferdig').hidden = !(økt.mini && økt.mini.mod === 'chill');
  visNesteOppgave();
  startFridUr();
}

function visNesteOppgave() {
  sisteRender = () => visNesteOppgave();
  const op = økt.oppgaver[økt.i];
  økt.svar = '';
  økt.omprov = false;
  økt.ventarSvar = true;
  økt.t0 = Date.now();
  økt.oppgaveT0 = Date.now();
  økt.sammenlikningSvar = null;

  const m = økt.mini;
  if (m) {
    fridTopp();
    $('spill-rekke').textContent = m.mod === 'feilfri' && økt.streak >= 1 ? '🔥' + økt.streak : '';
  } else {
    $('framsteg').textContent = `${økt.i + 1} / ${økt.oppgaver.length}`;
    $('spill-poeng').textContent = (økt.fritt ? t('spill.øving') + ' · ' : '') + økt.poeng + ' p';
  }
  if (!m) $('spill-rekke').textContent = økt.streak >= 2 ? '🔥' + økt.streak : '';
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

  const sp = x => `<span class="spørsmål">${x}</span>`;
  const Q = '?';
  if (op.type === 'direkte') {
    $('oppgave').innerHTML = `${op.a} × ${op.b} = ${sp(Q)}`;
  } else if (op.type === 'manglende') {
    $('oppgave').innerHTML = op.side === 'hoyre'
      ? `${op.a} × ${sp(Q)} = ${op.produkt}`
      : `${sp(Q)} × ${op.b} = ${op.produkt}`;
  } else if (op.type === 'produkt') {
    $('oppgave').innerHTML = `${sp(Q)} × ${sp(Q)} = ${op.produkt}`;
  } else if (op.type === 'sammenligning') {
    $('oppgave').innerHTML = `${op.a} × ${op.b} <span class="ok">${Q}</span> ${op.c} × ${op.d}`;
  } else if (op.type === 'rekke') {
    $('oppgave').innerHTML = `${op.ledd.join(', ')}, ${sp(Q)}`;
  }
  $('oppgave').setAttribute('aria-label', oppgaveTekst(op));
}

function oppgaveTekst(op) {
  if (op.type === 'direkte') return t('aria.direkte', { a: op.a, b: op.b });
  if (op.type === 'manglende') return op.side === 'hoyre'
    ? t('aria.mangh', { a: op.a, p: op.produkt }) : t('aria.mangv', { b: op.b, p: op.produkt });
  if (op.type === 'produkt') return t('aria.produkt', { p: op.produkt });
  if (op.type === 'sammenligning') return t('aria.samn', { a: op.a, b: op.b, c: op.c, d: op.d });
  return t('aria.rekke', { ledd: op.ledd.join(', ') });
}

// Tidsbar: spenna over nivået si tenketid; bonus-grensa (2 s / 4 s) ligg i scoring.js.
let tidsRaf = null;
function startTidsbar() {
  const bar = $('tidsbar');
  cancelAnimationFrame(tidsRaf);
  // Fritreining: ingi tid per oppgåve (Minuttet har ur på heile økta).
  if (økt.mini) { bar.style.visibility = 'hidden'; return; }
  bar.style.visibility = 'visible';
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
// Fritreininga har ingi tid per oppgåve (Minuttet har tid på HEILE økta, sjå fridUr).
let tenketidUr = null;
function startNedtelling() {
  clearTimeout(tenketidUr);
  if (økt.fritt) return;
  tenketidUr = setTimeout(tidsUtløp, tenketidMs(getNivå()));
}
function stoppNedtelling() { clearTimeout(tenketidUr); }
function tidsUtløp() {
  if (!økt || !økt.ventarSvar) return;
  visFasitOgOmprov(t('utløp'));
}

// Fritreingsuret: tel/kortar kloka på skjermen; Minuttet tek slutt når tida er ute.
let fridUr = null;
function startFridUr() {
  clearInterval(fridUr);
  if (!økt || !økt.mini) return;
  fridUr = setInterval(() => {
    if (!økt || !økt.mini) { clearInterval(fridUr); return; }
    $('framsteg').textContent = fridFramsteg();
    if (økt.mini.mod === 'minutt' && Date.now() - økt.start >= MINUTT_MS) {
      clearInterval(fridUr);
      avsluttFrid('tidsslutt');
    }
  }, 250);
}
function stoppFridUr() { clearInterval(fridUr); }

// ---------- Svarinnsamling ----------
function sifferEndring(tast) {
  if (!økt || !økt.ventarSvar) return;
  const op = økt.oppgaver[økt.i];
  const sf = $('svarfelt');
  if (tast === 'slett') økt.svar = økt.svar.slice(0, -1);
  else if (tast === 'gange') {
    // Gangteiknet skil dei to faktorane i produkt-oppgåver; elles: ingen effekt.
    if (op.type === 'produkt' && !økt.svar.includes(',') && økt.svar.length < 6) økt.svar += ',';
  }
  else if (tast === ',') { if (op.type === 'produkt' && !økt.svar.includes(',') && økt.svar) økt.svar += ','; }
  else if (økt.svar.length < 4) økt.svar += tast;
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
  const tb = $('tilbakemelding');

  if (korrekt) {
    stoppTidsbar();
    stoppNedtelling();
    økt.ventarSvar = false;
    // Klåringstida for oppgåva = heile tida frå ho først vist til ho er løyst (tel med omprov).
    økt.tidPer.push(Date.now() - økt.oppgaveT0);
    const r = poengForSvar(true, svartMs, økt.streak, økt.omprov);
    økt.streak = r.streak;
    økt.riktige += 1;
    let fridP = 0;
    if (økt.mini) {
      // Fritreining: 1 p per rette; «tjue» legg til fartspoeng (0–10).
      fridP = fridPoeng(økt.mini.mod, svartMs);
      økt.poeng += fridP;
    } else if (!økt.fritt) {
      økt.poeng += r.poeng;
    }
    $('spill-poeng').textContent = økt.mini
      ? `${modusNamn(økt.mini.mod)} · ${økt.poeng} p`
      : (økt.fritt ? t('spill.øving') + ' · ' : '') + økt.poeng + ' p';
    if (økt.mini && økt.mini.mod === 'feilfri') {
      $('spill-rekke').textContent = økt.streak >= 1 ? '🔥' + økt.streak : '';
      $('framsteg').textContent = t('fritt.feilfri.rad', { n: økt.streak });
    } else if (!økt.mini) $('spill-rekke').textContent = økt.streak >= 2 ? '🔥' + økt.streak : '';

    const ros = [t('ros.1'), t('ros.2'), t('ros.3'), t('ros.4'), t('ros.5'), t('ros.6')];
    let tekst = ros[Math.floor(Math.random() * ros.length)];
    const bonusTekst = [];
    if (!økt.mini) {
      if (r.bonus.tid) bonusTekst.push(t('bonus.tid', { n: r.bonus.tid }));
      if (r.bonus.rekke) bonusTekst.push(t('bonus.rekke', { n: r.bonus.rekke }));
    } else if (fridP > 1) {
      bonusTekst.push(t('bonus.tid', { n: fridP - 1 }));
    }
    if (bonusTekst.length) tekst += '  ' + bonusTekst.join(' ');
    tb.textContent = tekst;
    tb.className = 'tilbakemelding god';

    if (!økt.fritt) {
      const re = $('svarfelt').getBoundingClientRect();
      const vinn = økt.mini ? fridP : r.poeng;
      flyPoeng('+' + vinn, re.left + re.width / 2 - 20, re.top - 10);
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
    if (økt.mini && økt.mini.mod === 'feilfri') {
      // «Feilfri»: fyrste feil stoppar økta — vis fasit ei kort stund, avslutt.
      oppdaterMastery(op, false, svartMs);
      stoppTidsbar(); stoppNedtelling(); stoppFridUr();
      økt.ventarSvar = false;
      visFasitKort(t('fritt.feilfri.stopp'));
      setTimeout(() => avsluttFrid('feil'), 1700);
      return;
    }
    visFasitOgOmprov(null);
    oppdaterMastery(op, false, svartMs);
  }
}

// Vennleg, ikkje straffande: vis fasit + forklaring, la omprov skje (utan bonus).
function visFasitOgOmprov(innleiing) {
  if (!økt) return;
  const op = økt.oppgaver[økt.i];
  stoppTidsbar();
  stoppNedtelling();
  const fasit = op.type === 'sammenligning'
    ? (op.svar === 'li' ? t('fasit.like')
      : t('fasit.størst', { uttrykk: `${op.svar === 'v' ? op.a + '×' + op.b : op.c + '×' + op.d}` }))
    : t('fasit.svar', { s: op.svar });
  const forklaring = op.forklaring.k ? t(op.forklaring.k, op.forklaring.p) : op.forklaring.tekst;
  $('tilbakemelding').className = 'tilbakemelding mit';
  $('tilbakemelding').innerHTML = `${innleiing ? innleiing + ' ' : ''}${fasit}<div class="forklaring">${forklaring}</div>`
    + (op.tips ? `<div class="tips-tekst">💡 ${t(op.tips.k, op.tips.p)}</div>` : '')
    + (op.prikker ? prikkeHtml(op.prikker.grupper, op.prikker.per, op.prikker.marker) : '');
  setTimeout(() => {
    if (!økt) return; // økta er avslutta medan fasiten stod (tidsutløp/avbrot)
    $('tilbakemelding').innerHTML += `<div class="forklaring">${t('omprov')}</div>`;
    klargjoringForOmprov();
  }, 2300);
}

function klargjoringForOmprov() {
  if (!økt) return;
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
  if (!økt) return; // økta allereie avslutta (t.d. nedteljinga gjekk undervegs)
  økt.i += 1;
  if (økt.i >= økt.oppgaver.length) { avslutt(); return; }
  visNesteOppgave();
}

// Korte fasitvisningar for minispel som tek slutt (ingen omprov).
function visFasitKort(innleiing) {
  const op = økt.oppgaver[økt.i];
  const fasit = op.type === 'sammenligning'
    ? (op.svar === 'li' ? t('fasit.like')
      : t('fasit.størst', { uttrykk: `${op.svar === 'v' ? op.a + '×' + op.b : op.c + '×' + op.d}` }))
    : t('fasit.svar', { s: op.svar });
  $('tilbakemelding').className = 'tilbakemelding mit';
  $('tilbakemelding').innerHTML = `${innleiing ? innleiing + ' ' : ''}${fasit}`;
  $('klargjoring').hidden = true;
  $('sammenlikning').hidden = true;
}

// Avslutting av fritreingsøkt: tel rekord for modusen (berre mestring —
// nivå, strek og avatarar er urørte), bygg kort av data.
function avsluttFrid(årsak) {
  if (!økt) return; // allereie avslutta (avbrot/undervegs)
  stoppTidsbar(); stoppNedtelling(); stoppFridUr();
  økt.ventarSvar = false;
  økt.sluttarsak = årsak;
  const tidMs = Date.now() - økt.start;
  const innstr = innstillinger();
  spillLyd('slutt', innstr);
  const mod = økt.mini.mod;
  const data = {
    frid: økt.mini, mod, namn: modusNamn(mod),
    riktige: økt.riktige, feil: økt.feil, poeng: økt.poeng,
    tidMs, årsak, rekord: null,
  };
  const snittMs = økt.riktige ? Math.round(økt.tidPer.reduce((s, v) => s + v, 0) / økt.riktige) : 0;
  data.snittMs = snittMs;
  data.rekord = oppdaterMinibest(økt.rekordNyckel, { poeng: økt.poeng, riktige: økt.riktige, tidMs, dato: dag });
  renderResultat(data);
  visSkjerm('resultat');
  økt = null;
}

async function avslutt() {
  if (økt.mini) { avsluttFrid('ferdig'); return; }
  stoppTidsbar();
  stoppNedtelling();
  const tidMs = Date.now() - økt.start;
  const innstr = innstillinger();
  spillLyd('slutt', innstr);
  const antall = økt.oppgaver.length;
  const data = { fritt: økt.fritt, riktige: økt.riktige, feil: økt.feil, poeng: økt.poeng, tidMs, antall };

  if (økt.fritt) {
    renderResultat(data);
    visSkjerm('resultat');
    økt = null;
    return;
  }

  const snittMs = Math.round(økt.tidPer.reduce((s, v) => s + v, 0) / antall);
  const resultat = {
    dato: dag, poeng: økt.poeng, tidMs, snittMs, riktige: økt.riktige, feil: økt.feil,
    antall, nivå: getNivå(), fullfort: økt.dagleg,
  };
  const gammal = getDag(dag);
  const nyBest = !gammal || !gammal.fullfort || økt.poeng > gammal.poeng;
  if (økt.dagleg || nyBest) settDag(dag, { ...gammal, ...resultat, fullfort: (gammal && gammal.fullfort) || økt.dagleg });

  data.snittMs = snittMs;
  data.streakNyhetData = null;
  if (økt.dagleg) {
    const s = registrerFullfort(dag);
    const kp = s.milepael[s.milepael.length - 1];
    if (kp && s.current === kp) {
      data.streakNyhetData = { type: 'milepael', n: kp };
      spillLyd('bonus', innstr);
      vibrasjon([60, 50, 60, 50, 120], innstr.vibrasjon !== false);
    } else {
      data.streakNyhetData = { type: 'streak', n: s.current };
    }
  }

  // Nivåprøving: alle klårede + snitt under kravet → opp eit nivå.
  const forrigeNivå = getNivå();
  const krav = kravSnittMs(forrigeNivå);
  const nivaVurdering = vurderNivå(forrigeNivå, snittMs, økt.riktige >= antall);
  if (nivaVurdering.opp) {
    settNivå(nivaVurdering.nytt);
    spillLyd('bonus', innstr);
    vibrasjon([80, 60, 80, 60, 160], innstr.vibrasjon !== false);
  }
  data.nivaOpp = nivaVurdering.opp ? nivaVurdering.nytt : null;
  data.krav = krav ? { ms: krav, snittMs } : null;

  // Premie: dagens avatar til galleriet (berre ved førstegongs fullføring).
  data.premie = null;
  if (økt.dagleg) {
    premieAvatar(dag, innstr).then(p => {
      data.premie = p;
      renderResultat(data); // premien er klar — bygg kortet på nytt
    });
  }

  renderResultat(data);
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

// Bygger resultatkortet — kan køyrast på nytt ved språkbyte (data er berre tal).
function renderResultat(data) {
  sisteRender = () => renderResultat(data);
  const premie = data.premie;
  const ferdigPremie = premie && !(premie instanceof Promise) ? premie : null;
  let HTML = '';
  if (data.frid) {
    // Fasiten per modus: Minuttet tel poeng, Feilfri tel rekkja,
    // Tjue viser tida, chill viser rette/feil (brukarkravet).
    const hovudtal = data.mod === 'feilfri' ? `${data.riktige}`
      : (data.mod === 'tjue' ? formaterTid(data.tidMs)
        : (data.mod === 'chill' ? `${data.riktige}/${data.riktige + data.feil}` : `${data.poeng} p`));
    const årskTekst = t('fritt.arsak.' + data.årsak);
    const rekord = data.rekord && data.rekord.slo && data.rekord.gamal
      ? `<div class="milepael">🏆 ${data.mod === 'tjue'
          ? t('fritt.rekord.tid', { for: formaterTid(data.rekord.gamal.tidMs) })
          : (data.mod === 'feilfri'
              ? t('fritt.rekord.rad', { n: data.rekord.gamal.riktige })
              : t('mini.rekord', { for: data.rekord.gamal.poeng }))}</div>`
      : '';
    const poengRad = data.mod === 'chill' ? ''
      : `<div class="res-radd"><span>${t('fritt.poeng')}</span><b>${data.poeng} p</b></div>`;
    const tidRad = data.mod === 'tjue'
      ? ''
      : `<div class="res-radd"><span>${t('res.tid', { r: data.riktige, f: data.feil, t: formaterTid(data.tidMs) })}</span></div>`;
    HTML = `<div class="res-tal">${hovudtal}</div>
      <p class="lemning">${data.namn} — ${årskTekst}</p>
      ${rekord}
      ${poengRad}
      <div class="res-radd"><span>${t('mini.rette')}</span><b>${data.riktige} ✓ · ${data.feil} ✗</b></div>
      ${tidRad}
      <div class="rad" style="margin-top:.8rem">
        <button class="cta" id="knapp-mini-att">🔁 ${t('mini.att')}</button>
      </div>`;
    $('resultat-kort').innerHTML = HTML;
    $('knapp-mini-att').addEventListener('click', () => {
      const frid = data.frid;
      startØkt(spelSett(frid, dag + ':' + Date.now(), getMastery()), {
        fritt: true, dagleg: false, mini: frid, seed: null,
        rekordNyckel: rekordNyckel(frid),
      });
    });
    const heim = document.createElement('div');
    heim.className = 'rad';
    heim.style.marginTop = '.8rem';
    heim.innerHTML = `<button class="kt" id="knapp-mini-heim">${t('res.heim')}</button>`;
    $('resultat-kort').appendChild(heim);
    $('knapp-mini-heim').addEventListener('click', () => {
      visSkjerm('fritt-oppsett'); frittOppsettVis();
    });
    return;
  }
  { // Dagleg sett (fritreingsøkter returnerer ovanfor)
    const snittTekst = t('res.snitt', { t: formaterTid(data.snittMs) });
    let streakNyhet = '';
    if (data.streakNyhetData?.type === 'milepael') streakNyhet = `<div class="milepael">${t('res.milepæl', { n: data.streakNyhetData.n })}</div>`;
    else if (data.streakNyhetData) streakNyhet = `<div class="res-streak">${t('res.streak', { n: data.streakNyhetData.n })}</div>`;
    const nivaRett = data.nivaOpp
      ? `<div class="milepael niva-opp">${t('res.nivaopp', { n: data.nivaOpp })}</div>`
      : (data.krav
        ? `<div class="res-radd"><span>${t('res.nivakrav')}</span><b>${t('res.snittkrav', {
            t: formaterTid(data.krav.ms),
            state: data.krav.snittMs <= data.krav.ms
              ? t('res.oppfylt')
              : t('res.unna', { t: formaterTid(data.krav.snittMs - data.krav.ms) }),
          })}</b></div>`
        : '');
    let avatarHtml = '';
    if (ferdigPremie) {
      avatarHtml = `<div class="premie">
        <div class="premie-ramme"><img src="${avatarUrl(ferdigPremie.fil)}" alt="${t('res.avataralt', { fil: ferdigPremie.fil })}"></div>
        <div>${ferdigPremie.ny ? t('res.avatarny') : t('res.avatargammal')}</div>
      </div>`;
    }
    const tid = t('res.tid', { r: data.riktige, f: data.feil, t: formaterTid(data.tidMs) });
    HTML += `<div class="res-tal">${data.poeng} p</div>
      <p class="lemning">${t('res.moglege', { max: takPoeng(data.antall), snitt: snittTekst })}</p>
      ${streakNyhet}
      ${nivaRett}
      ${avatarHtml}
      <div class="res-radd"><span>${t('res.idag')}</span><b>${tid}</b></div>
      <button class="cta" id="knapp-del">${t('res.del')}</button>`;
  }
  HTML += `<div class="rad" style="margin-top:.8rem">
      <button class="kt" id="knapp-res-heim">${t('res.heim')}</button>
      <button class="kt" id="knapp-res-galleri">${t('res.galleri')}</button>
    </div>`;
  $('resultat-kort').innerHTML = HTML;
  $('knapp-res-heim').addEventListener('click', () => { visSkjerm('heim'); oppdaterTopp(); oppdaterHeim(); });
  $('knapp-res-galleri').addEventListener('click', () => visGalleri(null));
  for (const b of $('resultat-kort').querySelectorAll('.premie')) {
    b.addEventListener('click', () => openAvatarModal(b.querySelector('img').src));
  }
  const del = $('knapp-del');
  if (del) del.addEventListener('click', delResultat);
}

function delResultat() {
  const r = getDag(dag);
  const tekst = t('del.tekst', {
    dag, p: r.poeng, a: r.antall, n: r.nivå || 1, t: formaterTid(r.snittMs),
  });
  if (navigator.share) {
    navigator.share({ title: 'xtab', text: tekst }).catch(() => { /* avbrote */ });
  } else if (navigator.clipboard) {
    navigator.clipboard.writeText(tekst).then(() => toast(t('del.kopiert'))).catch(() => toast(tekst));
  } else toast(tekst);
}

// Premien kjem som promise (pool-henting) — renderResultat tek imot data.premie
// når han er klar (sjå avslutt).

// ================== Galleri ==================
function visGalleri(sisteFil) {
  sisteRender = () => visGalleri(sisteFil);
  visSkjerm('galleri');
  const eige = getAvatarer();
  lastPool().then(pool => {
    $('galleri-alle').textContent = pool.length || eige.length;
    $('galleri-teljar').innerHTML = t('galleri.teljar', { n: eige.length, max: pool.length || '—' })
      + (eige.length ? ` · ${Math.round(eige.length / (pool.length || 1) * 100)} %` : '');
    const rekke = [...eige].reverse(); // nyaste fyrst
    $('galleri-rutenett').innerHTML = rekke.map((a) => {
      const ny = a.fil === sisteFil;
      return `<figure class="galleri-brikke${ny ? ' ny' : ''}" tabindex="0" role="button"
        aria-label="${t('galleri.brikke.aria', { dato: datoNorsk(a.dato) })}">
        <img src="${avatarUrl(a.fil)}" alt="${t('galleri.avatar.alt', { fil: a.fil })}" loading="lazy">
        <figcaption>${datoNorsk(a.dato)}</figcaption></figure>`;
    }).join('');
    const nyBoks = $('galleri-nyboks');
    if (sisteFil) {
      nyBoks.hidden = false;
      nyBoks.innerHTML = `<div class="premie-ramme"><img src="${avatarUrl(sisteFil)}" alt="${t('galleri.ny.alt')}"></div><span>${t('galleri.ny')}</span>`;
    } else nyBoks.hidden = true;
  });
}

// ================== Avatar i full storleik + nedlasting ==================
function openAvatarModal(kjelde) {
  const dlg = $('dlg-avatar');
  const img = $('dlg-avatar-bilete');
  const lenkje = $('knapp-avatar-last');
  img.src = kjelde;
  const fil = kjelde.slice(kjelde.lastIndexOf('/') + 1);
  lenkje.download = 'xtab-avatar-' + fil.replace(/\.jpg$/i, '.jpg');
  // Lasta ned biletet som reell fil (fetch → blobURL) — verkar òg frå cache offline.
  fetch(kjelde).then(r => r.blob()).then(blob => {
    if (lenkje.dataset.blobUrl) URL.revokeObjectURL(lenkje.dataset.blobUrl);
    const url = URL.createObjectURL(blob);
    lenkje.dataset.blobUrl = url;
    lenkje.href = url;
  }).catch(() => { lenkje.href = kjelde; });
  if (!dlg.open) dlg.showModal();
}
function lukkAvatarModal() {
  const dlg = $('dlg-avatar');
  if (dlg.open) dlg.close();
}

// ================== Innstillingar ==================
function visInnstillinger() {
  sisteRender = visInnstillinger;
  visSkjerm('innstillinger');
  const b = getBruker();
  $('inn-navn').value = b.navn || '';
  $('inn-lyd').checked = b.innstillinger.lyd !== false;
  $('inn-vibrasjon').checked = b.innstillinger.vibrasjon !== false;
  $('inn-språk').value = lagretSpråk() || 'nn';
  const s = getStreak();
  $('fryse-status').innerHTML = t('inn.frysestatus', { n: s.freezes, s: s.current })
    + (s.freezeActive ? t('inn.fryseaktiv') : '');
  const nivå = getNivå();
  $('niva-forklaring').innerHTML =
    t('inn.niva1', { n: nivå, a: antallForNivå(nivå), t: tenketidMs(nivå) / 1000 }) + '<br>'
    + t('inn.niva2', { tider: TENGETID_S.join(' → ') }) + '<br>'
    + t('inn.niva3', { n: getAvatarer().length });
  byggForelderVising();
  $('versjonsfot').textContent = t('inn.lagtved', { v: APP_VERSION, d: nyttDato() });
}
function nyttDato() {
  const b = getBruker();
  try { return new Date(b.opprettet).toLocaleDateString(intlLokale()); } catch { return '–'; }
}

// Dei fire modusknappane — éin knapp startar økta med ein gong.
function renderModusKnappar() {
  const boks = $('modus-radd');
  boks.innerHTML = '';
  for (const mod of MODAR) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'modus-knapp';
    b.dataset.mod = mod;
    b.setAttribute('aria-label', t('fritt.' + mod + '.ting'));
    b.innerHTML = `<span class="modus-ikon">${t('fritt.' + mod + '.ikon')}</span><span>${t('fritt.' + mod)}</span><span class="modus-ting">${t('fritt.' + mod + '.ting')}</span>`;
    b.addEventListener('click', () => startFrittModus(mod));
    boks.appendChild(b);
  }
}

// Delte filter: tabell-chips (1–10) + typevelgar — eitt felles val for alle modusane.
function renderTabellChips() {
  const boks = $('tabell-chips');
  boks.innerHTML = '';
  for (let i = 1; i <= 10; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tabell-chip';
    b.dataset.tabell = String(i);
    b.textContent = String(i);
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', t('fritt.gange', { n: i }));
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      oppdaterAlleChips();
    });
    boks.appendChild(b);
  }
}
// Null må vere vald: er alle chips av, tel alle tabellane (vis alle som valde).
function oppdaterAlleChips() {
  const chips = [...document.querySelectorAll('.tabell-chip')];
  if (!chips.some(c => c.getAttribute('aria-pressed') === 'true')) {
    chips.forEach(c => c.setAttribute('aria-pressed', 'true'));
  }
}

// Opne fritrenings skjermen: attstil delte filter + regeltekst.
function frittOppsettVis() {
  sisteRender = frittOppsettVis;
  renderModusKnappar();
  renderTabellChips();
  const f = normaliserFilter(innstillinger().filter || {});
  for (const c of document.querySelectorAll('.tabell-chip')) {
    c.setAttribute('aria-pressed', f.tabellar.includes(Number(c.dataset.tabell)) ? 'true' : 'false');
  }
  const typar = $('fritt-typar');
  if ([...typar.options].some(o => o.value === f.typar)) typar.value = f.typar;
  const beste = getMinibest(rekordNyckel({ mod: 'minutt', tabellar: f.tabellar, typar: f.typar }));
  $('fritt-rekord').textContent = beste ? t('fritt.best', { p: beste.poeng }) : '';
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
    $('forelder-vising').innerHTML = `<p class="lemning">${t('forelder.tom')}</p>`;
    return;
  }
  const farg = r => r.andel >= 0.9 && r.snitt <= 2500 ? 'mest' : r.andel >= 0.7 ? 'midt' : 'svak';
  const tabell = rader.map(r => `<div class="master-celle ${farg(r)}" title="${t('forelder.tittel', { pct: Math.round(r.andel * 100), s: (r.snitt / 1000).toFixed(1) })}">${r.par}</div>`).join('');
  const slov = rader.filter(r => farg(r) === 'svak').slice(0, 3).map(r => r.par).join(', ');
  $('forelder-vising').innerHTML =
    `<p class="lemning" style="margin:0">📊 ${t('forelder.sum', { n: vakre, tot: rader.length })}
     ${slov ? t('forelder.slov', { par: slov }) : t('forelder.good')}</p>
     <div class="master-tabell">${tabell}</div>
     <p class="privat" style="margin-top:.4rem">${t('forelder.farg')}</p>`;
}

// ================== Bindingar ==================
function bind() {
  $('knapp-innstillinger').addEventListener('click', visInnstillinger);
  $('knapp-start-dag').addEventListener('click', startDaglig);
  $('knapp-fritrening').addEventListener('click', () => { visSkjerm('fritt-oppsett'); frittOppsettVis(); });
  $('knapp-galleri').addEventListener('click', () => visGalleri(null));
  $('knapp-ferdig').addEventListener('click', () => { if (økt && økt.mini && økt.mini.mod === 'chill') avsluttFrid('ferdig'); });
  $('niva-boks').addEventListener('click', () => {
    const nivå = getNivå();
    const krav = kravSnittMs(nivå);
    toast(krav
      ? t('toast.nivakrav', { n: nivå, a: antallForNivå(nivå), t: tenketidMs(nivå) / 1000, k: krav / 1000, n2: nivå + 1 })
      : t('toast.nivamaks', { n: nivå, a: antallForNivå(nivå), t: tenketidMs(nivå) / 1000 }));
  });
  $('knapp-avbryt').addEventListener('click', () => {
    stoppTidsbar(); stoppNedtelling(); stoppFridUr(); økt = null;
    $('knapp-ferdig').hidden = true;
    visSkjerm('heim'); oppdaterHeim();
  });
  for (const b of document.querySelectorAll('.tilbake')) {
    b.addEventListener('click', () => { visSkjerm(b.dataset.att); oppdaterHeim(); });
  }
  // Avatar-dialogen: eiga lukking (møter ikkje .tilbake-løkka for skjermene)
  $('knapp-avatar-lukk').addEventListener('click', lukkAvatarModal);
  // Delegert klikk: galleribrikker og nyaste-premie opnar avataren i full storleik
  const opneFra = e => {
    const brikke = e.target.closest('.galleri-brikke, .galleri-nyboks');
    const img = brikke && brikke.querySelector('img');
    if (img) openAvatarModal(img.src);
  };
  for (const id of ['galleri-rutenett', 'galleri-nyboks']) {
    $(id).addEventListener('click', opneFra);
    $(id).addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opneFra(e); }
    });
  }
  for (const b of document.querySelectorAll('.slå-velg')) {
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => sammenlikningSvar(b.dataset.svar));
  }
  $('knapp-svar').addEventListener('click', () => leverSvar());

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
  $('inn-språk').addEventListener('change', () => byttSpråk($('inn-språk').value));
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
    toast(r.ok ? t('toast.fryse') : t(r.grunn));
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
  lagTallfelt($('tallfelt'), (tast) => {
    if (tast === 'tok') { leverSvar(); return; }
    sifferEndring(tast);
  });
}

document.addEventListener('DOMContentLoaded', () => boot().catch(e => console.error('xtab boot:', e)));
