#!/usr/bin/env node
// Avhengnadstause testar for PWA-en: side ↔ worker ↔ disk ↔ manifest ↔ versjon.
// Kjør: node tests/test_pwa.js
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROT = join(dirname(fileURLToPath(import.meta.url)), '..');
const les = f => readFileSync(join(ROT, f), 'utf8');

let ok = 0, feil = 0;
const sjekk = (namn, sann, detalj = '') => {
  if (sann) { ok++; console.log('  ✔ ' + namn); }
  else { feil++; console.error('  ✘ ' + namn + (detalj ? ' — ' + detalj : '')); }
};

console.log('PWA: manifest, service worker, ikon, versjons-einskap\n');

// ---------- manifest ----------
const man = JSON.parse(les('manifest.json'));
for (const f of ['name', 'short_name', 'start_url', 'scope', 'display', 'icons']) {
  sjekk(`manifest har ${f}`, f in man);
}
sjekk('short_name ≤ 12 teikn', man.short_name.length <= 12, man.short_name);
sjekk('display standalone', man.display === 'standalone');
sjekk('start_url relativ', !man.start_url.startsWith('/') && !/^https?:/.test(man.start_url), man.start_url);
sjekk('scope relativ', !man.scope.startsWith('/'), man.scope);
sjekk('theme_color', /^#[0-9a-f]{6}$/i.test(man.theme_color));
sjekk('bakgrunnsfarg', /^#[0-9a-f]{6}$/i.test(man.background_color));
const ikons = man.icons || [];
sjekk('192 PNG any', ikons.some(i => i.sizes === '192x192' && i.type === 'image/png' && i.purpose === 'any'));
sjekk('512 PNG any', ikons.some(i => i.sizes === '512x512' && i.type === 'image/png' && i.purpose === 'any'));
sjekk('maskable-192', ikons.some(i => i.sizes === '192x192' && i.purpose === 'maskable'));
sjekk('maskable-512', ikons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
for (const i of ikons) {
  const p = join(ROT, i.src);
  sjekk(`ikon finst: ${i.src}`, existsSync(p));
  if (existsSync(p)) {
    const b = readFileSync(p);
    // PNG IHDR: reell storleik må stemme med påstått sizes (bytes 16:24, big-endian)
    const bredde = b.readUInt32BE(16), høgde = b.readUInt32BE(20);
    sjekk(`storleik stemmer: ${i.src} = ${i.sizes}`, `${bredde}x${høgde}` === i.sizes, `reell ${bredde}x${høgde}`);
  }
}

// ---------- service worker ----------
const sw = les('sw.js');
sjekk('install-lyssnar', /addEventListener\(\s*'install'/.test(sw));
sjekk('activate-lyssnar', /addEventListener\(\s*'activate'/.test(sw));
sjekk('fetch-lyssnar', /addEventListener\(\s*'fetch'/.test(sw));
sjekk('versjonert cache-namn', /CACHE\s*=\s*'xtab-v'/.test(sw));
sjekk('allSettled (ikkje addAll)', /allSettled/.test(sw) && !/\baddAll\b/.test(sw));
sjekk('slettar gamle caches i activate', /caches\.delete/.test(sw));
sjekk('hoppa over ikkje-GET', /method\s*!==\s*'GET'/.test(sw));
sjekk('hoppa over framandd opphav', /origin\s*!==/.test(sw));
sjekk('eksakt match for assets', /caches\.match\(req\)/.test(sw));
sjekk('ignoreSearch BERRE for navigasjon', (sw.match(/ignoreSearch/g) || []).length === 2
  && /req\.mode === 'navigate'/.test(sw));

// ASSETS-lista i sw.js: alle filer finst på disk
const assets = [...sw.matchAll(/'(\.\/[^']*)'/g)].map(m => m[1]);
sjekk('ASSETS-lista er ikkje tom', assets.length >= 10);
for (const a of assets) {
  const p = join(ROT, a === './' ? 'index.html' : a.replace(/^\.\//, ''));
  sjekk(`sw precache: ${a} finst`, existsSync(p));
}

// ---------- sida ↔ worker ----------
const html = les('index.html');
const sider = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1])
  .filter(u => !/^https?:|^#|^mailto:/.test(u) && !u.startsWith('data:'));
for (const u of sider) {
  const norm = u.split('?')[0];
  sjekk(`sida lastar ${u} — finst på disk`, existsSync(join(ROT, norm)));
  sjekk(`sida lastar ${u} — er prechacha`, assets.includes('./' + norm) || (norm === 'manifest.json' && assets.includes('./manifest.json')));
}
sjekk('index.html er prechacha (navigasjons-dokument)', assets.includes('./index.html') && assets.includes('./'));
sjekk('manifest-lenkje i hovud', /rel="manifest"/.test(html));
sjekk('theme-color i hovud', /name="theme-color"/.test(html));
sjekk('apple-touch-icon i hovud', /apple-touch-icon/.test(html));
sjekk('SW-registrering i main.js', /serviceWorker/.test(les('js/main.js')));

// ---------- versjonseinskap: js/version.js === manifest === sw-cache-tagg ----------
const vers = les('js/version.js');
const v = (vers.match(/APP_VERSION\s*=\s*'([\d.]+)'/) || [])[1];
sjekk('APP_VERSION finst', !!v, vers.slice(0, 80));
sjekk('manifest.version = APP_VERSION', !('version' in man) || man.version === v, `${man.version} vs ${v}`);
const swV = (sw.match(/APP_VERSION\s*=\s*'([\d.]+)'/) || [])[1];
sjekk('sw.js APP_VERSION = version.js', swV === v, `${swV} vs ${v}`);
const tagg = (sw.match(/CACHE\s*=\s*'xtab-v'\s*\+\s*APP_VERSION\s*\+\s*'-'\s*\+\s*BUILD/) || [])[0];
sjekk('sw cache-tagg = v<versjon>-<build>', !!tagg);

// ---------- språk & tilgjengelegheit ----------
sjekk('lang="nn" (standard)', /lang="nn"/.test(html));
sjekk('språkvelgar med fire språk', /<select id="inn-språk"/.test(html) && /value="nn"/.test(html) && /value="nb"/.test(html) && /value="se"/.test(html) && /value="en"/.test(html));
for (const k of ['nn', 'nb', 'se', 'en']) sjekk(`språkkatalog loc/${k}.json gyldig JSON`, (() => { try { JSON.parse(les(`loc/${k}.json`)); return true; } catch { return false; } })());
// Alle data-i18n-nøklar i HTML + t()-nøklar i JS finst i nn-katalogen (grunnsporet).
{
  const nn = JSON.parse(les('loc/nn.json'));
  const htmlKeys = [...html.matchAll(/data-i18n(?:-[a-z]+)?="([^"]+)"/g)].map(m => m[1]);
  const jsKelder = ['js/main.js', 'js/ui.js'].map(les).join('\n');
  const jsKeys = [...jsKelder.matchAll(/\bt\('([a-zøåæ.]+)'/g)].map(m => m[1]);
  // Dynamiske prefiks ('fritt.' + mod) slår opp modusar/årsker — utvida eksplisitt.
  const { MODAR: M, ARSKER: A } = { MODAR: ['minutt', 'feilfri', 'tjue', 'chill'], ARSKER: ['tidsslutt', 'feil', 'ferdig'] };
  const dynKeys = [...M.flatMap(m => [`fritt.${m}`, `fritt.${m}.ikon`, `fritt.${m}.ting`]),
                   ...A.map(a => `fritt.arsak.${a}`)];
  const manglar = [...new Set([...htmlKeys, ...jsKeys.filter(k => !k.endsWith('.')), ...dynKeys])].filter(k => !(k in nn));
  sjekk('alle i18n-nøklar dekte i nn.json', manglar.length === 0, manglar.join(', '));
  const modarKjelde = (les('js/games.js').match(/export const MODAR = \[([^\]]+)\]/) || ['', ''])[1];
  sjekk('modusar i games.js = test-dekka modusar', modarKjelde.replace(/['"\s]/g, '') === M.join(','), modarKjelde);
  // Alle fire katalogane har same nøkelsett som nn.
  for (const k of ['nb', 'se', 'en']) {
    const d = JSON.parse(les(`loc/${k}.json`));
    const a = Object.keys(nn), b = Object.keys(d);
    const skilnad = [...a.filter(x => !(x in d)), ...b.filter(x => !(x in nn))];
    sjekk(`${k}.json har same nøklar som nn`, skilnad.length === 0, skilnad.join(', '));
  }
}
sjekk('hopp-til-lenkje', /class="hopp-til"/.test(html));
sjekk('viewport-fit=cover', /viewport-fit=cover/.test(html));
sjekk('aria-live på tilbakemelding', /role="status" aria-live="assertive"/.test(html));
// Samanlikningsknappane: teiknet peikar mot den store sida — «<» = høgre størst (h), «>» = venstre størst (v).
const slåKnappar = [...html.matchAll(/data-svar="(v|h|li)"[^>]*>(?:&lt;|&gt;|=)(?=<\/button>)/g)]
  .map(m => [m[0].includes('&lt;') ? 'lt' : m[0].includes('&gt;') ? 'gt' : '=', m[1]]);
sjekk('«<»-knappen svarer h (høgre størst)', slåKnappar.some(([g, s]) => g === 'lt' && s === 'h'), JSON.stringify(slåKnappar));
sjekk('«>»-knappen svarer v (venstre størst)', slåKnappar.some(([g, s]) => g === 'gt' && s === 'v'));
sjekk('«=»-knappen svarer li', slåKnappar.some(([g, s]) => g === '=' && s === 'li'));
sjekk('reducert-rørsle i CSS', /prefers-reduced-motion/.test(les('css/style.css')));
sjekk('ingen raud feilfarge i CSS', !/#e\d{2}[a-f0-9]{3}\b/i.test(les('css/style.css').match(/--feil:[^;]+/)?.[0] || ''));

sjekk('ingen ledertavle att i HTML/JS', !/ledartavle|Ledertavle|skjerm-leiar|leaderboard/.test(html) && !/ledertavle/.test(les('js/main.js')));
sjekk('galleribrikker er klikkbare (tabindex + role)', /tabindex="0" role="button"/.test(les('js/main.js')));
sjekk('avatar-dialog med nedlastingslenkje finst', /<dialog id="dlg-avatar">/.test(html) && /id="knapp-avatar-last" download/.test(html));
sjekk('openAvatarModal: showModal + blob-nedlasting', /showModal\(\)/.test(les('js/main.js')) && /URL\.createObjectURL/.test(les('js/main.js')));

// ---------- kjerne-logikk (modulane, reine ES-funksjonar) ----------
const { dagligSett, frittSett } = await import(join(ROT, 'js/tasks.js'));
const { poengForSvar, erKorrekt, takPoeng } = await import(join(ROT, 'js/scoring.js'));

const a = dagligSett('2026-12-15', 10), b = dagligSett('2026-12-15', 10), c = dagligSett('2026-12-16', 10);
sjekk('dagssett er deterministisk (same dato, 2 køyringar)', JSON.stringify(a) === JSON.stringify(b));
sjekk('ulike datoar gir ulikt sett', JSON.stringify(a) !== JSON.stringify(c));
sjekk('nivå 1: dagssettet har 10 oppgåver', a.length === 10, String(a.length));
sjekk('oppgåvene har nummer 1–10', a.every((o, i) => o.nr === i + 1));
sjekk('nivåskalert sett: fleire oppgåver gir lengre sett', dagligSett('2026-12-15', 28).length === 28);
const typar = new Set(a.map(o => o.type));
for (const t of ['direkte', 'manglende', 'produkt', 'sammenligning', 'rekke']) {
  sjekk(`typen «${t}» er med i dagssettet`, typar.has(t));
}
sjekk('alle oppgåver har svar', a.every(o => o.svar != null));
sjekk('alle svar er kontrollerbare (erKorrekt)', a.every(o => {
  const sv = o.type === 'produkt' ? o.svarPar[0] : o.svar;
  return erKorrekt(o, sv);
}));
sjekk('dagssett svarer ikkje på mastery', JSON.stringify(dagligSett('2026-12-15', 10)) === JSON.stringify(a));

// ---------- nivåsystem ----------
const { TENGETID_S, KRAV_SNITT_MS, ANTALL_OPPGAVER, tenketidMs, antallForNivå, kravSnittMs, vurderNivå } =
  await import(join(ROT, 'js/niva.js'));
sjekk('10 nivå med tenketid 30,25,20,15,10,5,4,3,2,1', TENGETID_S.join(',') === '30,25,20,15,10,5,4,3,2,1', TENGETID_S.join(','));
sjekk('nivå 1 = 30 s tenketid', tenketidMs(1) === 30000);
sjekk('nivå 1 = 10 oppgåver i dagssettet', antallForNivå(1) === 10);
sjekk('fleire oppgåver på høgare nivå', ANTALL_OPPGAVER.every((n, i) => i === 0 || n > ANTALL_OPPGAVER[i - 1]));
sjekk('oppgåveauke gir ~3 min daglig tid på alle nivå', ANTALL_OPPGAVER.every((n, i) => n * TENGETID_S[i] <= 300000),
  ANTALL_OPPGAVER.map((n, i) => `${n}×${TENGETID_S[i]}s=${(n * TENGETID_S[i] / 60000).toFixed(1)}m`).join(' '));
sjekk('krav for nivå 1 = 20 s snitt (brukar sin regel)', kravSnittMs(1) === 20000);
sjekk('klår alle + snitt 19 s → nivå 2', vurderNivå(1, 19000, true).opp === true && vurderNivå(1, 19000, true).nytt === 2);
sjekk('snitt over kravet → nivået står', vurderNivå(1, 21000, true).opp === false);
sjekk('ikkje alle klåre → ingen opprykk (sjølv med lågt snitt)', vurderNivå(1, 5000, false).opp === false);
sjekk('nivået går ALDRI ned', vurderNivå(5, 999999, false).nytt === 5);
sjekk('maksnivå: ingen høgare krav', kravSnittMs(10) === null && vurderNivå(10, 100, true).nytt === 10);

// ---------- avatarar ----------
const { dagAvatar, avatarUrl } = await import(join(ROT, 'js/avatar.js'));
const poolMan = JSON.parse(les('img/avatars/pool.json'));
sjekk('avatar-pool: 256 filer i manustet', poolMan.count === 256 && poolMan.files.length === 256);
sjekk('alle avatar-filane finst på disk', poolMan.files.every(f => existsSync(join(ROT, 'img/avatars', f))));
sjekk('avatarUrl peikar på img/avatars/', avatarUrl('x.jpg') === 'img/avatars/x.jpg');
const d1 = dagAvatar(poolMan.files, [], '2026-12-16'), d2 = dagAvatar(poolMan.files, [], '2026-12-16');
sjekk('dagens avatar er deterministisk (same dag = same avatar for alle)', d1.fil === d2.fil);
sjekk('ulike dagar gir ulik avatar', dagAvatar(poolMan.files, [], '2026-12-17').fil !== d1.fil);
const d3 = dagAvatar(poolMan.files, [d1.fil], '2026-12-16');
sjekk('allereie eigd avatar → neste ledige i samlinga', d3.fil !== d1.fil && d3.ny === true);
sjekk('pool = 256 avatarar — tilsvarande 8+ år med daglege premiar', poolMan.count >= 256);

// ---------- talltastatur ----------
const uiKjelde = les('js/ui.js');
sjekk('talltastaturen er standard 3×3 + × 0 ⌫ på botnen', /'1',\s*'2',\s*'3',\s*'4',\s*'5',\s*'6',\s*'7',\s*'8',\s*'9',\s*'gange',\s*'0',\s*'slett'/.test(uiKjelde));
sjekk('tallfeltet er ALLTID 3 kolonner (ikkje 4×3)', !/tallfelt[^}]*repeat\(4/.test(les('css/style.css')));
sjekk('ingje ✓-tast ("tok") att i nokon fil', !/'tok'/.test(uiKjelde) && !/data-tast="tok"/.test(html));
sjekk('× er gangeteikn på tasten', /'gange' \? '×'/.test(uiKjelde));
sjekk('Svar-knapp for levering', /id="knapp-svar"/.test(html));

const f = frittSett('7', 12, { '7x8': { riktige: 0, feil: 9, snittTid: 0 } }, 'testseed');
sjekk('fritt sett: valt antall', f.length === 12);
sjekk('fritt sett: alle oppgåver inneheld tabell 7', f.every(o => o.a === 7 || o.b === 7 || o.type === 'sammenligning'));

// Variasjon: same oppgåve skal aldri kome att aftan om kvarandre.
const { miniSett } = await import(join(ROT, 'js/tasks.js'));
const { normaliserFilter, MODAR } = await import(join(ROT, 'js/games.js'));
sjekk('fire modusar: minutt/feilfri/tjue/chill', MODAR.join(',') === 'minutt,feilfri,tjue,chill', MODAR.join(','));
const signatur = o => (o.type === 'sammenligning' || o.type === 'rekke')
  ? `${o.type}:${o.n ?? ''}`
  : `${o.type}:${Math.min(o.a, o.b)}x${Math.max(o.a, o.b)}`;
for (const [namn, val, maxUnike] of [
  ['alle', { mod: 'minutt', typar: 'alle', tabellar: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, 40],
  ['direkte-tabell', { mod: 'feilfri', typar: 'direkte', tabellar: [7] }, 10],
  ['tøffe', { mod: 'tjue', typar: 'taffe', tabellar: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, 10],
]) {
  const s = { mod: val.mod, ...normaliserFilter(val) };
  for (const [seedA, seedB] of [['frø-1', 100], ['frø-2', 60], ['frø-3', 200]]) {
    const sett = miniSett(s, seedA, seedB);
    let nabo = 0;
    for (let i = 1; i < sett.length; i++) if (signatur(sett[i]) === signatur(sett[i - 1])) nabo++;
    sjekk(`variasjon (${namn} ${seedA}): ingen like oppgåver i rekkje`, nabo === 0, `naboDup=${nabo}`);
    sjekk(`variasjon (${namn} ${seedA}): flest mogleg unike`, new Set(sett.map(signatur)).size >= maxUnike, `unik=${new Set(sett.map(signatur)).size}/${seedB}`);
  }
  const a = miniSett(s, 'frø-A', 40).map(signatur).join(',');
  const b = miniSett(s, 'frø-B', 40).map(signatur).join(',');
  sjekk(`variasjon (${namn}): ulikt innhald for ulike frø`, a !== b);
  const fV = frittSett('7', 30, { '7x8': { riktige: 0, feil: 9, snittTid: 0 } }, 'frø-f');
  let fNabo = 0;
  for (let i = 1; i < fV.length; i++) if (signatur(fV[i]) === signatur(fV[i - 1])) fNabo++;
  sjekk('variasjon (favorittøving): ingen like oppgåver i rekkje', fNabo === 0, `naboDup=${fNabo}`);
}
// Det daglege settet: datobunde frø (stabil gjennom dagen), men variert rekkje.
for (const dato of ['2026-12-17', '2026-12-18', '2026-12-19', '2027-01-05']) {
  const d1 = dagligSett(dato), d2 = dagligSett(dato);
  let dNabo = 0;
  for (let i = 1; i < d1.length; i++) if (signatur(d1[i]) === signatur(d1[i - 1])) dNabo++;
  sjekk(`variasjon (dagleg ${dato}): ingen like oppgåver i rekkje`, dNabo === 0, `naboDup=${dNabo}`);
  sjekk(`dagleg ${dato}: same rekkje for alle (datofrø)`,
    d1.map(signatur).join(',') === d2.map(signatur).join(','));
  const typer = d1.map(o => o.type);
  const kode = typer.map(t => ({ direkte: 'D', hoyre: 'H', venstre: 'V', sammenligning: 'S', rekke: 'R', produkt: 'P' })[t]).join('');
  sjekk(`dagleg ${dato}: alle oppgåvetypar blanda (ikkje i klynger)`,
    new Set(typer).size >= 5 && !/D{4}|S{3}|R{3}/.test(kode), kode);
}

sjekk('poeng: 10 + 10 innan 2 s', poengForSvar(true, 1500, 0).poeng === 20);
sjekk('poeng: 10 + 5 innan 4 s', poengForSvar(true, 3500, 0).poeng === 15);
sjekk('poeng: berre 10 over 4 s', poengForSvar(true, 5000, 0).poeng === 10);
sjekk('poeng: streak +5 på 5 på rad', poengForSvar(true, 5000, 4).poeng === 15);
sjekk('poeng: streak +10 på 10 på rad', poengForSvar(true, 5000, 9).poeng === 20);
sjekk('feil: 0 poeng, streak-nullstilling', poengForSvar(false, 100, 7).poeng === 0 && poengForSvar(false, 100, 7).streak === 0);
sjekk('omprov: 0 poeng', poengForSvar(true, 100, 0, true).poeng === 0);
sjekk('takPoeng for 25 = 25×(10+10) + streakbonusar', takPoeng(25) === 25 * 20 + 3 * 5 + 2 * 10, String(takPoeng(25)));
sjekk('produkt godtek alle par', erKorrekt({ type: 'produkt', produkt: 12, svarPar: [[2, 6], [3, 4]] }, [4, 3]));
sjekk('produkt avvisar 2·5=12', !erKorrekt({ type: 'produkt', produkt: 12, svarPar: [[2, 6], [3, 4]] }, [2, 5]));

console.log(`\n${ok} OK, ${feil} FEIL`);
process.exit(feil ? 1 : 0);
