// Små UI-hjelparar: skjermar, toast, tall-tastatur, lyd, vibrasjon, animasjonar.
import { t, intlLokale } from './i18n.js';

const $ = id => document.getElementById(id);

export const el = { $, body: document.body };

export function visSkjerm(navn) {
  for (const s of document.querySelectorAll('.skjerm')) {
    s.hidden = s.id !== 'skjerm-' + navn;
  }
  window.scrollTo(0, 0);
}

let toastTimer = null;
export function toast(tekst, ms = 2600) {
  const t = $('toast');
  t.textContent = tekst;
  t.classList.add('vis');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('vis'), ms);
}

// ---------- Lyd (WebAudio, ingen filer) ----------
let audioCtx = null;
function ctx() {
  if (!audioCtx && 'AudioContext' in window) audioCtx = new AudioContext();
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}
function tone(freq, start, varighet, type = 'sine', vol = 0.18) {
  const a = ctx();
  if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, a.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, a.currentTime + start + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + start + varighet);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + start);
  o.stop(a.currentTime + start + varighet + 0.05);
}
export function spillLyd(lyd, innstillingar) {
  if (!innstillingerLyd) return;
  const a = ctx();
  if (!a) return;
  switch (lyd) {
    case 'riktig': tone(660, 0, .12); tone(880, .09, .16); break;
    case 'feil': tone(320, 0, .18, 'triangle', .12); tone(250, .12, .2, 'triangle', .1); break;
    case 'bonus': tone(523, 0, .09); tone(659, .08, .09); tone(784, .16, .09); tone(1046, .24, .2); break;
    case 'klikk': tone(440, 0, .05, 'square', .05); break;
    case 'slutt': tone(523, 0, .12); tone(659, .11, .12); tone(784, .22, .12); tone(1046, .33, .3); break;
  }
}
let innstillingerLyd = true;
export function settLydPa(on) { innstillingerLyd = on; }

export function vibrasjon(mønster, on) {
  if (on && 'vibrate' in navigator) { try { navigator.vibrate(mønster); } catch { /* ok */ } }
}

// ---------- Poenget som flyg opp ----------
export function flyPoeng(tekst, x, y) {
  const lag = $('fly-lag');
  const n = document.createElement('div');
  n.className = 'fly-poeng';
  n.textContent = tekst;
  n.style.left = x + 'px';
  n.style.top = y + 'px';
  lag.appendChild(n);
  setTimeout(() => n.remove(), 850);
}

// ---------- Talltastatur ----------
export function lagTallfelt(felt, onEndring) {
  felt.innerHTML = '';
  // Standard talltastatur (som telefon og kassaapparat): 1 2 3 / 4 5 6 / 7 8 9 / × 0 ⌫
  const taster = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'gange', '0', 'slett'];
  for (const tast of taster) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tast' + (tast === 'slett' ? ' slett' : tast === 'gange' ? ' gange' : '');
    b.textContent = tast === 'slett' ? '⌫' : tast === 'gange' ? '×' : tast;
    b.setAttribute('aria-label',
      tast === 'slett' ? t('tast.slett') : tast === 'gange' ? t('tast.gange') : tast);
    b.addEventListener('click', () => onEndring(tast));
    felt.appendChild(b);
  }
}

// ---------- Prikk-illustrasjon (pedagogisk støtte ved feil) ----------
export function prikkeHtml(grupper, per, marker = null) {
  // Maks 6 grupper med prikkar (elles blir biletet for stort for lita skjerm);
  // teljaren i aria-label og forklaringa seier det fulle talet.
  const g = Math.min(grupper, 6), p = Math.min(per, 10);
  const visde = grupper > 6 ? ' …' : '';
  let ut = '<div class="prikker" aria-label="' + t('prikker.aria', { g: grupper, p: per }) + '">';
  for (let i = 0; i < g; i++) {
    ut += `<div class="grp${marker !== null && i === g - 1 ? ' marker' : ''}" style="grid-template-columns:repeat(${Math.min(p, 5)},8px)">`;
    for (let j = 0; j < p; j++) ut += '<div class="prikk"></div>';
    ut += '</div>';
  }
  if (visde) ut += '<span style="align-self:center;font-weight:800">…</span>';
  return ut + '</div>';
}

export function datoNorsk(dato) {
  const d = new Date(dato + 'T12:00:00');
  return d.toLocaleDateString(intlLokale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

export function formaterTid(ms) {
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m} ${t('klokke.min')} ${String(s % 60).padStart(2, '0')} ${t('klokke.sek')}` : `${s} ${t('klokke.sek')}`;
}
