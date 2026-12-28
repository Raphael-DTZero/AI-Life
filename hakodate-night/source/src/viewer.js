// 大相簿：先見到內嵌細相，同時去 photos/ 攞大相，攞到先換；攞唔到就留返細相。兩指／滾輪放大，拖住睇，雙撳切換
import { CLOCK } from './tour.js';
const $ = s => document.querySelector(s), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const ORDER = ['s1', 's2', 's3', 's4', 's5', 's6', 'ride', 's7', 'night', 's8'];
export function makeViewer({ t_, photos }) {
  const pv = $('#pv'), z = $('#pvz'), im = $('#pvi'), P = new Map(), ready = {}; let id = null, nav = false, ar = 1, s = 1, x = 0, y = 0, fw = 0, fh = 0, moved = 0, t0 = 0, last = 0, lx = 0; const max = 6;
  const V = { open, close: () => pv.close(), go, zoomAt, get id() { return id; }, get s() { return s; }, get big() { return !!ready[id]; }, get w() { return im.naturalWidth; } };
  const TM = { ...CLOCK, s6: 1134, ride: 1031 }, hm = m => ' ' + (m / 60 | 0) + ':' + String(m % 60).padStart(2, '0'); // 相嘅真拍攝時間；纜車站嗰張係落山之後 18:54 影
  const name = k => k === 'ride' ? t_('g_ridep') + hm(TM.ride) : k === 'night' ? t_('pv_night') : t_('n_' + k) + hm(TM[k]);
  function lay() { const w = z.clientWidth, h = z.clientHeight; if (!w) return; fw = Math.min(w, h * ar); fh = fw / ar; im.style.width = fw + 'px'; im.style.height = fh + 'px'; put(); }
  function put() { const w = z.clientWidth, h = z.clientHeight, W = fw * s, H = fh * s; x = W <= w ? (w - W) / 2 : clamp(x, w - W, 0); y = H <= h ? (h - H) / 2 : clamp(y, h - H, 0); im.style.transform = `translate(${x}px,${y}px) scale(${s})`; pv.classList.toggle('z', s > 1.02); z.classList.toggle('in', s > 1.02); }
  function zoomAt(k, cx, cy) { const n = clamp(k, 1, max); x = cx - (cx - x) * n / s; y = cy - (cy - y) * n / s; s = n; put(); }
  function show(src, a) { ar = a; s = 1; im.src = src; im.alt = $('#pvt').textContent; lay(); }
  function go(k) {
    id = k; const p = photos[k], u = `photos/${k}.jpg`; $('#pvt').textContent = name(k); $('#pvd').hidden = true; $('#pvs').textContent = t_('pv_cc'); show(ready[k] || p.src, p.ar);
    const ok = () => { if (id === k) { im.src = ready[k]; $('#pvs').textContent = t_('pv_cc'); $('#pvd').href = u; $('#pvd').download = `hakodate-${k}.jpg`; $('#pvd').hidden = false; } };
    if (ready[k]) return ok(); $('#pvs').textContent = t_('pv_load'); const i = new Image(); i.onload = () => { ready[k] = i.src; ok(); }; i.onerror = () => { if (id === k) $('#pvs').textContent = t_('pv_small'); }; i.src = u;
  }
  function open(k, shot, title, one) { nav = !shot && !one; for (const b of ['#pvp', '#pvn']) $(b).hidden = !nav; for (const e of pv.querySelectorAll('[data-a]')) e.setAttribute('aria-label', t_(e.dataset.a)); if (!pv.open) pv.showModal(); if (shot) { id = null; $('#pvt').textContent = title; $('#pvs').textContent = t_('pv_now'); $('#pvd').hidden = true; const i = new Image(); i.onload = () => show(shot, i.width / i.height); i.src = shot; } else go(k); }
  const step = d => { if (nav) go(ORDER[(ORDER.indexOf(id) + d + ORDER.length) % ORDER.length]); };
  const mid = () => { const a = [...P.values()]; return a.length > 1 ? [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1])] : [a[0][0], a[0][1], 0]; };
  z.addEventListener('pointerdown', e => { try { z.setPointerCapture(e.pointerId); } catch { } if (!P.size) { moved = 0; t0 = e.timeStamp; lx = e.clientX; } else moved = 99; P.set(e.pointerId, [e.clientX, e.clientY]); });
  z.addEventListener('pointermove', e => { if (!P.has(e.pointerId)) return; const a = mid(); P.set(e.pointerId, [e.clientX, e.clientY]); const b = mid(); moved += Math.hypot(b[0] - a[0], b[1] - a[1]); if (a[2] && b[2]) zoomAt(s * b[2] / a[2], b[0], b[1]); if (s > 1.02) { x += b[0] - a[0]; y += b[1] - a[1]; put(); } });
  const up = e => { if (!P.delete(e.pointerId) || P.size || e.type === 'pointercancel') return; const dx = e.clientX - lx; if (moved < 9) { const two = e.timeStamp - last < 320; last = two ? 0 : e.timeStamp; if (e.pointerType === 'mouse' || two) zoomAt(s > 1.02 ? 1 : 3, e.clientX, e.clientY); } else if (s <= 1.02 && Math.abs(dx) > 60 && moved < 900 && e.timeStamp - t0 < 700) step(dx < 0 ? 1 : -1); };
  z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up); z.addEventListener('wheel', e => { e.preventDefault(); zoomAt(s * Math.exp(-e.deltaY * .0016), e.clientX, e.clientY); }, { passive: false });
  pv.addEventListener('keydown', e => { e.stopPropagation(); if (e.code === 'ArrowLeft') step(-1); if (e.code === 'ArrowRight') step(1); if (e.key === '+' || e.key === '=') zoomAt(s * 1.4, z.clientWidth / 2, z.clientHeight / 2); if (e.key === '-') zoomAt(s / 1.4, z.clientWidth / 2, z.clientHeight / 2); });
  pv.addEventListener('close', () => { P.clear(); id = null; im.removeAttribute('src'); }); $('#pvx').onclick = () => pv.close(); $('#pvp').onclick = () => step(-1); $('#pvn').onclick = () => step(1); addEventListener('resize', () => pv.open && lay());
  document.querySelectorAll('.b-pics').forEach(b => b.onclick = () => open('s1'));
  return V;
}
