/* ================================================================
   TabFlow — Glass header clock
   A large clock beside the greeting with today's date underneath.
   With the Live scene it glows in the scene's light (--scene-glow,
   set by scene/live.js) and opens the scene card on click.
   ================================================================ */

import { settings } from '../store.js';
import { q } from '../../common/util.js';

let timer = 0;

/** Split a time into its digits and its AM/PM marker (empty for the 24-hour clock).
 *  The 24-hour clock always shows two hour digits (09:30), so switching the
 *  format visibly changes the clock even when the locale drops the AM/PM. */
export function timeParts(date, { clock24h = false, clockSeconds = false } = {}) {
  const parts = new Intl.DateTimeFormat([], {
    hour: clock24h ? '2-digit' : 'numeric', minute: '2-digit', ...(clockSeconds ? { second: '2-digit' } : {}),
    ...(clock24h ? { hourCycle: 'h23' } : { hour12: true }),
  }).formatToParts(date);
  const main = parts.filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
  const period = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  return { main, period };
}

function tick() {
  const s = settings();
  const now = new Date();
  const { main, period } = timeParts(now, s);
  const time = q('#hero-clock .hero-time');
  const mark = q('#hero-clock .hero-period');
  // Compare the AM/PM too: 9:30 looks the same in both formats until the marker changes.
  if (time && (time.textContent !== main || (mark && mark.textContent !== period))) {
    time.textContent = main;
    if (mark) mark.textContent = period;
    q('#hero-clock').setAttribute('datetime', now.toISOString());
  }
  const date = q('#hero-date');
  const day = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  if (date && date.textContent !== day) date.textContent = day;
}

/** Called on every appearance pass: shows, hides and re-times the clock. */
export function renderHeroClock() {
  const clock = q('#hero-clock');
  if (!clock) return;
  const s = settings();
  const glass = document.body.dataset.design === 'glass';
  clock.hidden = !(glass && s.sceneClock);
  clearInterval(timer);
  timer = 0;
  if (!glass) return;
  tick();
  timer = setInterval(() => { if (!document.hidden) tick(); }, s.clockSeconds ? 1000 : 5000);
}
