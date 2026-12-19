// E2E: ekte Chromium mot lokal tenar — manifest, SW, cache, offline, spelrunde.
// Krev: e2e/playwright (symlink til playwright-pakken), python3 http.server på :8124.
// Kjør: node e2e/run.js
const PW = require('playwright');
const { chromium } = PW;
const { spawn } = require('child_process');

const URL = 'http://127.0.0.1:8124/';
let ok = 0, feil = 0;
const sjekk = (namn, sann, detalj = '') => {
  if (sann) { ok++; console.log('  ✔ ' + namn); }
  else { feil++; console.error('  ✘ ' + namn + (detalj ? ' — ' + detalj : '')); }
};

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM || undefined,
  });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, acceptDownloads: true, locale: 'nn' });
  const page = await ctx.newPage();

  const feiler = [];
  page.on('pageerror', e => feiler.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') feiler.push('console: ' + m.text() + ' @ ' + (m.location() && m.location().url)); });
  page.on('response', r => { if (r.status() === 404) console.log('  (404: ' + r.url() + ')'); });

  // ---------- opning + velkomst ----------
  await page.goto(URL, { waitUntil: 'networkidle' });
  sjekk('tittelen render', (await page.title()).includes('xtab'));
  sjekk('velkomstdialogen kjem ved fyrste opning', await page.locator('#dlg-velkom').isVisible());

  const cdp = await ctx.newCDPSession(page);
  const man = await cdp.send('Page.getAppManifest');
  sjekk('Chrome seier manifest = ingen feil', (man.errors || []).length === 0, JSON.stringify(man.errors));
  sjekk('manifest-iconer blir lesen', (man.manifest && man.manifest.icons || []).length >= 2);
  const install = await cdp.send('Page.getInstallabilityErrors');
  sjekk('Chrome seier installerbar (0 feil)', (install.errors || []).length === 0, JSON.stringify(install.errors));

  // ---------- velkomst → namn ----------
  await page.fill('#velk-navn', 'Testblits');
  await page.click('#knapp-velk-start');
  sjekk('velkomst lukkast', !(await page.locator('#dlg-velkom').isVisible()));
  sjekk('heimskjerm etter velkomst', await page.locator('#skjerm-heim').isVisible());
  sjekk('CTA-knapp synst', (await page.locator('#knapp-start-dag').textContent()).includes('Start'));

  // ---------- SW + cache ----------
  await page.waitForFunction(() => navigator.serviceWorker.ready, null, { timeout: 10000 });
  const reg = await page.evaluate(async () => {
    const r = (await navigator.serviceWorker.getRegistrations())[0];
    return r ? { scope: r.scope, state: r.active && r.active.state } : null;
  });
  sjekk('SW registrert og aktiv', reg && reg.state === 'activated', JSON.stringify(reg));
  const cacheInfo = await page.evaluate(async () => {
    const ks = await caches.keys();
    const out = {};
    for (const k of ks) out[k] = (await (await caches.open(k)).keys()).length;
    return out;
  });
  const cacheNamn = Object.keys(cacheInfo)[0] || '';
  sjekk('cache har namn xtab-v…', /^xtab-v\d/.test(cacheNamn), cacheNamn);
  sjekk('cache har ≥17 element', (cacheInfo[cacheNamn] || 0) >= 17, JSON.stringify(cacheInfo));
  for (const a of ['./index.html', './js/main.js', './css/style.css', './manifest.json', './icons/icon-512.png']) {
    const treft = await page.evaluate(async (a) => {
      const r = await caches.match(new URL(a, location.href).href, { ignoreSearch: true });
      return !!r;
    }, a);
    sjekk(`cachet: ${a}`, treft);
  }

  // ---------- spelrunde (dagens sett) ----------
  await page.click('#knapp-start-dag');
  sjekk('spillskjerm', await page.locator('#skjerm-spill').isVisible());
  const framstegFyrst = await page.locator('#framsteg').textContent();
  sjekk('framsteg 1/10 (nivå 1)', framstegFyrst.trim() === '1 / 10', framstegFyrst);

  // Spel heile økta: les oppgåva, svar rett via talltastaturen.
  const løyp = await page.evaluate(async () => {
    // Snik inn same logikk: oppgåvetekst → svar. Vi spelar som menneske: les tekst,
    // trykk knappar. Enklast: eksponert test-hjelpar finst ikkje — les DOM-en.
    const klikk = (sel) => document.querySelector(sel).click();
    const tast = (t) => {
      const b = [...document.querySelectorAll('.tast')].find(x => x.textContent === t);
      b.click();
    };
    const vent = (ms) => new Promise(r => setTimeout(r, ms));
    const svarFor = (oppgaveEl) => {
      const t = oppgaveEl.textContent.trim();
      // "A × B = ?" → produkt; "A × ? = P" → B; "? × B = P" → A; "? × ? = P" → par;
      // samanlikning: handterer med knapp; rekke: "a, b, c, ?" → neste.
      let m = t.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
      if (m) return { t: 'direkte', v: String(+m[1] * +m[2]) };
      m = t.match(/^(\d+)\s*×\s*\?\s*=\s*(\d+)$/);
      if (m) return { t: 'hoyre', v: String(+m[2] / +m[1]) };
      m = t.match(/^\?\s*×\s*(\d+)\s*=\s*(\d+)$/);
      if (m) return { t: 'venstre', v: String(+m[2] / +m[1]) };
      m = t.match(/^\?\s*×\s*\?\s*=\s*(\d+)$/);
      if (m) {
        const p = +m[1];
        for (let a = Math.max(2, Math.ceil(p / 10)); a <= Math.min(9, Math.floor(p / 2)); a++) {
          if (p % a === 0 && p / a <= 10 && p / a >= 2) return { t: 'par', v: [a, p / a] };
        }
        return null;
      }
      m = t.match(/^(\d+)\s*×\s*(\d+)\s*\?\s*(\d+)\s*×\s*(\d+)$/);
      if (m) {
        const v = +m[1] * +m[2], h = +m[3] * +m[4];
        // «<» opnar mot høgre (høgre størst), «>» opnar mot venstre (venstre størst)
        return { t: 'sml', v: h > v ? '<' : v > h ? '>' : '=' };
      }
      m = t.match(/^(.+?),\s*\?$/);
      if (m) {
        const ledd = m[1].split(',').map(Number);
        const d = ledd[1] - ledd[0];
        return { t: 'rekke', v: String(ledd[ledd.length - 1] + d) };
      }
      return null;
    };

    const logg = [];
    for (let runde = 0; runde < 25; runde++) {
      const synslutt = () => !document.getElementById('skjerm-resultat').hidden;
      const op = document.getElementById('oppgave');
      const sv = svarFor(op);
      if (!sv) { logg.push({ runde, feil: 'ukjend oppgåve: ' + op.textContent }); break; }
      const svars = () => {
        const s2 = svarFor(document.getElementById('oppgave'));
        if (!s2) return;
        if (s2.t === 'sml') {
          [...document.querySelectorAll('.slå-velg')].find(b => b.textContent.trim() === s2.v).click();
        } else {
          document.getElementById('svarfelt').classList.remove('tom');
          if (s2.t === 'par') {
            for (const d of String(s2.v[0])) tast(d);
            tast('×');
            for (const d of String(s2.v[1])) tast(d);
          } else for (const d of s2.v) tast(d);
          document.getElementById('knapp-svar').click();
        }
      };
      svars();
      const startNr = document.getElementById('framsteg').textContent;
      const start = Date.now();
      while (Date.now() - start < 9000) {
        await vent(150);
        if (synslutt()) break;
        if (document.getElementById('framsteg').textContent !== startNr) break;
        // feil-svar: «Prøv ei gang til»-teksten kjem etter 2,3 s → omprov utan poeng
        if (document.getElementById('tilbakemelding').textContent.includes('Prøv')) {
          await vent(400);
          svars();
          logg.push({ runde, omprov: true });
          const s2 = Date.now();
          while (Date.now() - s2 < 9000) {
            await vent(150);
            if (synslutt()) break;
            if (document.getElementById('framsteg').textContent !== startNr) break;
          }
          break;
        }
      }
      if (synslutt()) break;
      const no = document.getElementById('framsteg').textContent;
      if (no === startNr) { logg.push({ runde, feil: 'hang fast på ' + startNr }); break; }
    }
    return { logg, slutt: document.getElementById('framsteg').textContent,
      resultatSynleg: !document.getElementById('skjerm-resultat').hidden,
      poeng: document.getElementById('spill-poeng').textContent };
  });

  sjekk('spelrunden gjekk heile vegen utan fastkjøring', !løyp.logg.some(l => l.feil), JSON.stringify(løyp.logg.slice(-3)));
  sjekk('resultatskjermen kom', løyp.resultatSynleg, 'framsteg: ' + løyp.slutt);
  const resTal = (await page.locator('.res-tal').first().textContent()) || '';
  sjekk('resultatet har poengsum', /\d+/.test(resTal), resTal);
  const delTilStede = await page.locator('#knapp-del').count();
  sjekk('del-knappen finst', delTilStede === 1);

  // ---------- streak, nivå og avatar lagra ----------
  const streak = await page.evaluate(() => JSON.parse(localStorage.getItem('xtab:streak')));
  sjekk('streak = 1 etter første fullføring', streak && streak.current === 1, JSON.stringify(streak));
  const dagres = await page.evaluate(() => JSON.parse(localStorage.getItem('xtab:daglege')));
  sjekk('dagens resultat lagra', dagres && Object.values(dagres)[0].fullfort === true, JSON.stringify(dagres).slice(0, 120));
  const resTekst = await page.locator('#resultat-kort').textContent();
  sjekk('snitttid vist i resultatet', /Snitt .* per oppgåve/.test(resTekst), resTekst.slice(0, 120));
  const nivaEtter = await page.evaluate(() => JSON.parse(localStorage.getItem('xtab:bruker')).nivå);
  sjekk('rask, feilfri runde → opprykk frå nivå 1', nivaEtter === 2, 'nivå: ' + nivaEtter);
  const premieTilStede = await page.locator('#resultat-kort .premie img').count();
  sjekk('avatar-premie viste i resultatet', premieTilStede === 1);

  // ---------- galleri fyllast ----------
  await page.click('#knapp-res-heim');
  sjekk('nivånummeret i toppen oppdatert', (await page.locator('#niva-tal').textContent()) === '2');
  await page.click('#knapp-galleri');
  sjekk('galleriet opnar', await page.locator('#skjerm-galleri').isVisible());
  const brikker = await page.locator('#galleri-rutenett figure').count();
  sjekk('galleriet har ei brikke etter første dagssett', brikker === 1, 'brikker: ' + brikker);
  const galleriTeljar = await page.locator('#galleri-teljar').textContent();
  sjekk('teljaren viser 1 av 256', /1\s*av\s*256/.test(galleriTeljar), galleriTeljar);
  const avatarSynleg = await page.evaluate(async () => {
    const img = document.querySelector('#galleri-rutenett figure img');
    if (!img) return 'ingen img';
    if (!img.complete) await img.decode().catch(() => {});
    return img.naturalWidth > 0 ? 'ok' : 'lade ikkje';
  });
  sjekk('avatar-biletet faktisk lasta', avatarSynleg === 'ok', avatarSynleg);

  // ---------- avatar i full storleik + nedlasting ----------
  await page.click('#galleri-rutenett figure');
  sjekk('trykk på avataren opnar full storleik', await page.locator('#dlg-avatar').isVisible());
  const fullStorlek = await page.evaluate(() => {
    const img = document.getElementById('dlg-avatar-bilete');
    return img.decode ? img.decode().then(() => img.clientWidth >= 250) : img.clientWidth >= 250;
  });
  sjekk('dialogen viser biletet i full storleik (≥250 px)', fullStorlek === true || fullStorlek === 1);
  const nedlastbar = await page.evaluate(async () => {
    const a = document.getElementById('knapp-avatar-last');
    for (let i = 0; i < 30 && !a.href.startsWith('blob:'); i++) await new Promise(r => setTimeout(r, 100));
    return a.href.startsWith('blob:') && a.download.startsWith('xtab-avatar-');
  });
  sjekk('nedlastingslenkja er klar (blob-fil + filnamn)', nedlastbar === true);
  const nedlastet = (async () => {
    const dl = await page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
    return dl ? dl.suggestedFilename() : null;
  })();
  await page.click('#knapp-avatar-last');
  const filnamn = await nedlastet;
  sjekk('nedlasting faktisk i gang', filnamn && filnamn.startsWith('xtab-avatar-'), String(filnamn));
  await page.click('#knapp-avatar-lukk');
  sjekk('dialogen lukkast', !(await page.locator('#dlg-avatar').isVisible()));
  await page.click('#skjerm-galleri .tilbake');

  // ---------- heimatt ----------
  sjekk('heim att etter galleri', await page.locator('#skjerm-heim').isVisible());
  const dagStatus = await page.locator('#dag-status').textContent();
  sjekk('status: fullført i dag', dagStatus.includes('Fullført'), dagStatus);
  sjekk('ingen ledertavle-knapp att på heimen', (await page.locator('#knapp-leiar').count()) === 0);

  // ---------- innstillinger: brytarar, fryse, forelder ----------
  await page.click('#knapp-innstillinger');
  sjekk('innstillinger opnar', await page.locator('#skjerm-innstillinger').isVisible());
  sjekk('foreldervising har masterceller', (await page.locator('.master-celle').count()) > 0);
  await page.click('#knapp-fryse');
  const toastTekst = await page.locator('#toast').textContent();
  sjekk('fryse-tilbakemelding (streak 1 → avvisast med grunn)', /2 dagar|veka|aktiv/.test(toastTekst), toastTekst);

  // ---------- nedtelling til ny dag ----------
  await page.click('#skjerm-innstillinger .tilbake');
  const ned = await page.locator('#nedtelling').textContent();
  sjekk('nedtelling til ny dag viser tid', /\d\d:\d\d:\d\d/.test(ned), ned);

  // ---------- OFFLINE: ekte fråkopling ----------
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await ctx.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  sjekk('app renderar offline', (await page.locator('#skjerm-heim').count()) === 1 || await page.locator('#skjerm-heim').isVisible());
  sjekk('CTA kan klikkast offline', await page.locator('#knapp-start-dag').isEnabled());
  sjekk('nedtelling går offline', /\d\d:\d\d:\d\d/.test(await page.locator('#nedtelling').textContent()));
  // start ei økt offline
  await page.click('#knapp-start-dag');
  sjekk('spelar offline', await page.locator('#skjerm-spill').isVisible());
  await page.click('#knapp-avbryt');
  await ctx.setOffline(false);

  // ---------- fritreining: modusknappane + Minuttet + Feilfri (ny UI) ----------
  await page.click('#knapp-fritrening');
  sjekk('fritt-oppsettet opnar', await page.locator('#skjerm-fritt-oppsett').isVisible());
  sjekk('fire modusknappar', (await page.locator('#modus-radd .modus-knapp').count()) === 4);
  sjekk('typeveljaren har 8 typar', (await page.locator('#fritt-typar option').count()) === 8);
  sjekk('ti tabellchips', (await page.locator('#tabell-chips .tabell-chip').count()) === 10);
  sjekk('alle chips valde i utgangspunktet',
    (await page.locator('#tabell-chips .tabell-chip[aria-pressed="true"]').count()) === 10);
  sjekk('inkje gamalt preset-oppsett att', (await page.locator('#preset-radd, #fritt-modus, #knapp-start-fritt').count()) === 0);

  // Delt filter: berre tabell 7 + direkte typar → følgjer med i alle modusane.
  await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.tabell-chip')];
    chips.forEach(c => c.setAttribute('aria-pressed', c.dataset.tabell === '7' ? 'true' : 'false'));
  });
  await page.selectOption('#fritt-typar', 'direkte');

  // «Minuttet»: 60 s nedteljing → tida ute → resultatskjerm.
  await page.click('#modus-radd .modus-knapp[data-mod="minutt"]');
  sjekk('minutt-økt startar i spillskjermen', await page.locator('#skjerm-spill').isVisible());
  sjekk('ingen per-oppgåve-tidsbar i fritreining',
    await page.evaluate(() => getComputedStyle(document.getElementById('tidsbar')).visibility === 'hidden'));
  const minuttTopp = await page.evaluate(() => document.getElementById('framsteg').textContent);
  sjekk('minutt: nedteljing frå 60 s', /⏳\s*1 min 00 sek/.test(minuttTopp), minuttTopp);
  const minutt = await page.evaluate(async () => {
    const tast = (t) => {
      const b = [...document.querySelectorAll('.tast')].find(x => x.textContent === t);
      if (b) b.click();
    };
    const vent = (ms) => new Promise(r => setTimeout(r, ms));
    const svarFor = (el) => {
      const t = el.textContent.trim();
      const m = t.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
      return m ? String(+m[1] * +m[2]) : null;
    };
    const logg = [];
    const t0 = Date.now();
    for (let runde = 0; runde < 60; runde++) {
      if (!document.getElementById('skjerm-resultat').hidden) break;
      const op = document.getElementById('oppgave');
      const v = svarFor(op);
      if (!v) { logg.push({ runde, feil: 'ukjend: ' + op.textContent }); break; }
      for (const d of v) tast(d);
      document.getElementById('knapp-svar').click();
      await vent(1100);
      if (Date.now() - t0 > 64000) break;
    }
    // tida ute (60 s) → resultatskjermen skal kome av seg sjølv
    const start = Date.now();
    while (document.getElementById('skjerm-resultat').hidden && Date.now() - start < 20000) await vent(300);
    return {
      logg,
      resultat: !document.getElementById('skjerm-resultat').hidden,
      kort: document.getElementById('resultat-kort').textContent,
      att: !!document.getElementById('knapp-mini-att'),
    };
  });
  sjekk('minutt: spelar utan fastkjøring', !minutt.logg.some(l => l.feil), JSON.stringify(minutt.logg.slice(-2)));
  sjekk('minutt: tida ute → resultatskjerm', minutt.resultat && /tida er ute/.test(minutt.kort), minutt.kort.slice(0, 140));
  sjekk('minutt: poengsum i kortet', /poeng/i.test(minutt.kort) && /\d+\s*p/.test(minutt.kort), minutt.kort.slice(0, 120));
  sjekk('resultat: «Spel eine gong til» startar ny økt', minutt.att);
  await page.click('#knapp-mini-att');
  sjekk('att-spel startar ny økt', await page.locator('#skjerm-spill').isVisible());
  await page.click('#knapp-avbryt');
  sjekk('avbrot går heim', await page.locator('#skjerm-heim').isVisible());

  // «Feilfri»: éin feil stoppar økta — fasit kort, så resultatskjerm.
  await page.click('#knapp-fritrening');
  await page.click('#modus-radd .modus-knapp[data-mod="feilfri"]');
  const feilfri = await page.evaluate(async () => {
    const tast = (t) => {
      const b = [...document.querySelectorAll('.tast')].find(x => x.textContent === t);
      if (b) b.click();
    };
    const vent = (ms) => new Promise(r => setTimeout(r, ms));
    const svarFor = (el) => {
      const t = el.textContent.trim();
      const m = t.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
      return m ? String(+m[1] * +m[2]) : null;
    };
    // eitt rett svar → teljing «1 på rad» med eld
    const v1 = svarFor(document.getElementById('oppgave'));
    for (const d of v1) tast(d);
    document.getElementById('knapp-svar').click();
    await vent(1100);
    const teljing = {
      rekke: document.getElementById('spill-rekke').textContent,
      framsteg: document.getElementById('framsteg').textContent,
    };
    // så bevisst feil → økta er slutt
    for (const d of '999') tast(d);
    document.getElementById('knapp-svar').click();
    const start = Date.now();
    while (document.getElementById('skjerm-resultat').hidden && Date.now() - start < 8000) await vent(200);
    return {
      teljing,
      resultat: !document.getElementById('skjerm-resultat').hidden,
      kort: document.getElementById('resultat-kort').textContent,
    };
  });
  sjekk('feilfri: teljer rekkja (eld + «1 på rad»)',
    /🔥1/.test(feilfri.teljing.rekke) && /1 på rad/.test(feilfri.teljing.framsteg), JSON.stringify(feilfri.teljing));
  sjekk('feilfri: éin feil → resultat «du svarte feil»',
    feilfri.resultat && /du svarte feil/.test(feilfri.kort), feilfri.kort.slice(0, 140));
  sjekk('feilfri: namn på modusen i kortet', /Feilfri/.test(feilfri.kort), feilfri.kort.slice(0, 80));
  const heimFritt = await page.locator('#skjerm-fritt-oppsett .tilbake');
  await page.click('#knapp-mini-heim');
  sjekk('resultat «Heim» går til fritreningsoppsettet', await page.locator('#skjerm-fritt-oppsett').isVisible());
  sjekk('rekordtekst visast etter sloge rekord',
    /Beste:/.test(await page.locator('#fritt-rekord').textContent()), await page.locator('#fritt-rekord').textContent());
  await heimFritt.click();
  sjekk('att på heimen', await page.locator('#skjerm-heim').isVisible());

  // «Chill»: ingi klokke, «Ferdig»-knapp, fasit = rette/feil.
  await page.click('#knapp-fritrening');
  await page.click('#modus-radd .modus-knapp[data-mod="chill"]');
  sjekk('chill: «Ferdig»-knappen er synleg', await page.locator('#knapp-ferdig').isVisible());
  const chill = await page.evaluate(async () => {
    const tast = (t) => {
      const b = [...document.querySelectorAll('.tast')].find(x => x.textContent === t);
      if (b) b.click();
    };
    const vent = (ms) => new Promise(r => setTimeout(r, ms));
    const t = document.getElementById('oppgave').textContent.trim();
    const m = t.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
    for (const d of String(+m[1] * +m[2])) tast(d);
    document.getElementById('knapp-svar').click();
    await vent(1100);
    document.getElementById('knapp-ferdig').click();
    const start = Date.now();
    while (document.getElementById('skjerm-resultat').hidden && Date.now() - start < 5000) await vent(200);
    return {
      resultat: !document.getElementById('skjerm-resultat').hidden,
      kort: document.getElementById('resultat-kort').textContent,
    };
  });
  sjekk('chill: «Ferdig» → resultat «du trykte»',
    chill.resultat && /du trykte/.test(chill.kort), chill.kort.slice(0, 140));
  sjekk('chill: fasiten er antal rette/feil', /1 ✓ · 0 ✗/.test(chill.kort), chill.kort.slice(0, 120));
  await page.click('#knapp-mini-heim');
  await page.click('#skjerm-fritt-oppsett .tilbake');

  // ---------- skjermstørrelse: oppgåva utan scroll ----------
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  if (await page.locator('#dlg-velkom').isVisible()) {
    await page.fill('#velk-navn', 'Scrolltest');
    await page.click('#knapp-velk-start');
  }
  await page.click('#knapp-start-dag');
  const høyde = await page.evaluate(() => {
    const r = document.getElementById('oppgave').getBoundingClientRect();
    return { bunn: r.bottom, vindauge: innerHeight, scrollebar: document.documentElement.scrollHeight > innerHeight + 4,
      fontstorleik: parseFloat(getComputedStyle(document.getElementById('oppgave')).fontSize) };
  });
  sjekk('oppgåva får plass på 390×780 utan scroll', !høyde.scrollebar, JSON.stringify(høyde));
  sjekk('oppgavetext ≥ 44 px', høyde.fontstorleik >= 44, String(høyde.fontstorleik));
  // Måler svarknapp-høgda for oppgåva som visast (tal-tastatur ved
  // rekneoppgåver, samanlikningsknappar ved samanlikning — begge ≥ 56 px).
  const tastHøgd = await page.evaluate(() => Math.max(...['.tast', '.slå-velg']
    .flatMap(s => [...document.querySelectorAll(s)].map(el => el.getBoundingClientRect().height))
    .filter(h => h > 0)));
  sjekk('tastatur ≥ 56 px høg', tastHøgd >= 56, String(tastHøgd));

  // ---------- tabellnavn: ingen personleg info kravast ----------
  const html = await page.content();
  sjekk('ingen backend-URL i kjelde', !/https?:\/\/(?!snart|localhost|127)/.test(html), '');

  sjekk('ingen JS-feil i heile køyrsla', feiler.length === 0, feiler.slice(0, 4).join(' | '));

  await browser.close();
  console.log(`\n${ok} OK, ${feil} FEIL`);
  process.exit(feil ? 1 : 0);
})().catch(e => { console.error('KRASJ:', e); process.exit(1); });
