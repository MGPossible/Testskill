/**
 * SVG-Zeitdiagramm mit zwei Achsen (Volumen %, Osmolarität mOsm/L),
 * Referenzkurve, Ereignismarken und bedienbarem Marker (Maus, Touch, Tastatur).
 */

import { fmt } from '../sim/constants.js';
import { PALETTE } from './palette.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 640, H = 240;
const M = { top: 30, right: 58, bottom: 34, left: 56 };

function el(name, attrs = {}) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function text(x, y, str, opts = {}) {
  const t = el('text', {
    x, y, fill: opts.fill || PALETTE.muted,
    'font-size': opts.size || 11,
    'font-family': opts.mono ? '"Cascadia Mono", Consolas, Menlo, monospace' : '"Segoe UI", system-ui, sans-serif',
    'text-anchor': opts.anchor || 'start'
  });
  t.textContent = str;
  return t;
}

export function createChart(host, readoutEl) {
  const svg = el('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    tabindex: '0',
    'aria-label': 'Zeitdiagramm: relatives Zellvolumen und Osmolarität. Mit den Pfeiltasten den Marker bewegen.'
  });
  svg.style.width = '100%';
  svg.style.height = 'auto';
  svg.style.touchAction = 'pan-y';
  host.appendChild(svg);

  let state = { history: [], reference: [], events: [], index: -1, showVolume: true, showOsmo: true, leftLabel: 'V/V₀ in %' };

  function xScale(t, tMax) { return M.left + (t / Math.max(tMax, 1e-6)) * (W - M.left - M.right); }

  function render() {
    svg.replaceChildren();
    const hist = state.history;
    if (!hist.length) {
      svg.appendChild(text(W / 2, H / 2, 'Noch keine Messpunkte – Simulation starten.',
        { anchor: 'middle', fill: PALETTE.muted }));
      return;
    }
    const tMax = Math.max(hist[hist.length - 1].t, 1e-6);
    let oMax = 10;
    for (const s of hist) oMax = Math.max(oMax, s.oL, s.oR);
    if (state.reference.length) for (const s of state.reference) oMax = Math.max(oMax, s.oL, s.oR);
    let vMax = 120;
    for (const s of hist) vMax = Math.max(vMax, s.ratio * 100);

    // Achsen
    svg.appendChild(el('line', { x1: M.left, y1: H - M.bottom, x2: W - M.right, y2: H - M.bottom, stroke: PALETTE.contour }));
    svg.appendChild(el('line', { x1: M.left, y1: M.top, x2: M.left, y2: H - M.bottom, stroke: PALETTE.contour }));
    svg.appendChild(el('line', { x1: W - M.right, y1: M.top, x2: W - M.right, y2: H - M.bottom, stroke: PALETTE.contour }));

    for (let i = 0; i <= 4; i++) {
      const t = (tMax * i) / 4;
      const x = xScale(t, tMax);
      svg.appendChild(el('line', { x1: x, y1: H - M.bottom, x2: x, y2: H - M.bottom + 4, stroke: PALETTE.contour }));
      svg.appendChild(text(x, H - M.bottom + 16, fmt(t, t < 20 ? 1 : 0), { anchor: 'middle', mono: true }));
    }
    svg.appendChild(text(W - M.right, H - 6, 'Modellzeit in s', { anchor: 'end' }));

    for (let i = 0; i <= 4; i++) {
      const y = H - M.bottom - (i / 4) * (H - M.top - M.bottom);
      svg.appendChild(text(M.left - 6, y + 4, fmt((vMax * i) / 4, 0), { anchor: 'end', mono: true, fill: PALETTE.water }));
      svg.appendChild(text(W - M.right + 6, y + 4, fmt((oMax * i) / 4, 0), { anchor: 'start', mono: true, fill: PALETTE.solute }));
      svg.appendChild(el('line', {
        x1: M.left, y1: y, x2: W - M.right, y2: y,
        stroke: 'rgba(43, 69, 83, 0.45)', 'stroke-dasharray': '2 5'
      }));
    }
    svg.appendChild(text(M.left - 6, M.top - 4, state.leftLabel, { anchor: 'end', fill: PALETTE.water }));
    svg.appendChild(text(W - M.right + 6, M.top - 4, 'mOsm/L', { anchor: 'start', fill: PALETTE.solute }));

    // Referenz
    if (state.reference.length > 1) {
      const pts = state.reference.map((s) => `${xScale(s.t, tMax).toFixed(1)},${(H - M.bottom - (s.ratio * 100 / vMax) * (H - M.top - M.bottom)).toFixed(1)}`).join(' ');
      svg.appendChild(el('polyline', { points: pts, fill: 'none', stroke: PALETTE.gold, 'stroke-width': 2, 'stroke-dasharray': '6 5', opacity: 0.85 }));
      svg.appendChild(text(M.left + 6, M.top + 14, 'Referenz (V/V₀)', { fill: PALETTE.gold }));
    }

    // Serien
    if (state.showVolume) {
      const pts = hist.map((s) => `${xScale(s.t, tMax).toFixed(1)},${(H - M.bottom - (s.ratio * 100 / vMax) * (H - M.top - M.bottom)).toFixed(1)}`).join(' ');
      svg.appendChild(el('polyline', { points: pts, fill: 'none', stroke: PALETTE.water, 'stroke-width': 2.4 }));
    }
    if (state.showOsmo) {
      const inPts = hist.map((s) => `${xScale(s.t, tMax).toFixed(1)},${(H - M.bottom - (s.oL / oMax) * (H - M.top - M.bottom)).toFixed(1)}`).join(' ');
      const outPts = hist.map((s) => `${xScale(s.t, tMax).toFixed(1)},${(H - M.bottom - (s.oR / oMax) * (H - M.top - M.bottom)).toFixed(1)}`).join(' ');
      svg.appendChild(el('polyline', { points: inPts, fill: 'none', stroke: PALETTE.solute, 'stroke-width': 2, 'stroke-dasharray': '1 0' }));
      svg.appendChild(el('polyline', { points: outPts, fill: 'none', stroke: PALETTE.violet, 'stroke-width': 2, 'stroke-dasharray': '7 4' }));
    }

    // gleichgewichtige Referenzlinie 100 %
    const yIso = H - M.bottom - (100 / vMax) * (H - M.top - M.bottom);
    svg.appendChild(el('line', { x1: M.left, y1: yIso, x2: W - M.right, y2: yIso, stroke: PALETTE.contour, 'stroke-dasharray': '4 4' }));
    svg.appendChild(text(W - M.right - 4, yIso - 4, 'Ausgangsvolumen', { anchor: 'end', size: 10 }));

    // Ereignisse
    for (const ev of state.events) {
      const x = xScale(ev.t, tMax);
      svg.appendChild(el('line', { x1: x, y1: M.top, x2: x, y2: H - M.bottom, stroke: PALETTE.violet, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }));
      svg.appendChild(text(x + 4, M.top + 12, ev.kind === 'lyse' ? 'Lyse' : ev.kind, { fill: PALETTE.violet, size: 10 }));
    }

    // Marker
    if (state.index >= 0 && state.index < hist.length) {
      const s = hist[state.index];
      const x = xScale(s.t, tMax);
      svg.appendChild(el('line', { x1: x, y1: M.top, x2: x, y2: H - M.bottom, stroke: PALETTE.text, 'stroke-width': 1 }));
      const yV = H - M.bottom - (s.ratio * 100 / vMax) * (H - M.top - M.bottom);
      const yO = H - M.bottom - (s.oL / oMax) * (H - M.top - M.bottom);
      svg.appendChild(el('circle', { cx: x, cy: yV, r: 4.5, fill: PALETTE.water }));
      svg.appendChild(el('circle', { cx: x, cy: yO, r: 4.5, fill: PALETTE.solute }));
      if (readoutEl) {
        readoutEl.textContent =
          `Marker bei t = ${fmt(s.t, 1)} s · V/V₀ = ${fmt(s.ratio * 100, 0)} % · ` +
          `O innen = ${fmt(s.oL, 0)} mOsm/L · O außen = ${fmt(s.oR, 0)} mOsm/L`;
      }
    } else if (readoutEl) {
      readoutEl.textContent = 'Marker: Diagramm anklicken oder mit ← → bewegen.';
    }
  }

  function indexFromClientX(clientX) {
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * W;
    const tMax = state.history.length ? state.history[state.history.length - 1].t : 1;
    const frac = Math.max(0, Math.min(1, (px - M.left) / (W - M.left - M.right)));
    const target = frac * tMax;
    let best = 0, bestDist = Infinity;
    for (let i = 0; i < state.history.length; i++) {
      const d = Math.abs(state.history[i].t - target);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return best;
  }

  svg.addEventListener('pointerdown', (e) => {
    state.index = indexFromClientX(e.clientX);
    render();
  });
  svg.addEventListener('pointermove', (e) => {
    if (e.buttons === 1) { state.index = indexFromClientX(e.clientX); render(); }
  });
  svg.addEventListener('keydown', (e) => {
    if (!state.history.length) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      state.index = state.index < 0 ? 0 : Math.max(0, Math.min(state.history.length - 1, state.index + dir));
      render();
    } else if (e.key === 'Home') { state.index = 0; render(); }
    else if (e.key === 'End') { state.index = state.history.length - 1; render(); }
  });

  return {
    update({ history, reference, events, showVolume, showOsmo, leftLabel }) {
      state.history = history || [];
      state.reference = reference || [];
      state.events = events || [];
      if (showVolume !== undefined) state.showVolume = showVolume;
      if (showOsmo !== undefined) state.showOsmo = showOsmo;
      if (leftLabel !== undefined) state.leftLabel = leftLabel;
      if (state.index >= state.history.length) state.index = state.history.length - 1;
      render();
    },
    resetMarker() { state.index = -1; render(); }
  };
}
