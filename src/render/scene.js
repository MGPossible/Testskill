/**
 * Canvas-2D-Renderer. Liest ausschließlich den berechneten Zustand.
 * Dimensionierung über CSS-Größe × devicePixelRatio, Resize-robust.
 */

import { PALETTE, FONTS } from './palette.js';
import { fieldHomogeneity } from '../sim/field.js';
import { fmt, m3_TO_fL, m3_TO_mL, m_TO_um, Pa_TO_MPa, Pa_TO_kPa, osmolPerM3To_mOsmPerL } from '../sim/constants.js';

const MEMBRANE_THICKNESS = 14;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const size = { w: 0, h: 0, dpr: 1 };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (w === size.w && h === size.h && dpr === size.dpr) return false;
    size.w = w; size.h = h; size.dpr = dpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    return true;
  }

  function begin() {
    ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const g = ctx.createLinearGradient(0, 0, 0, size.h);
    g.addColorStop(0, PALETTE.bg);
    g.addColorStop(1, PALETTE.bgDeep);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size.w, size.h);
  }

  function label(text, x, y, opts = {}) {
    ctx.font = opts.mono ? FONTS.mono : FONTS.ui;
    ctx.fillStyle = opts.color || PALETTE.text;
    ctx.textAlign = opts.align || 'left';
    ctx.textBaseline = opts.baseline || 'alphabetic';
    ctx.fillText(text, x, y);
  }

  function chip(text, x, y, color, align = 'left') {
    ctx.font = FONTS.monoSmall;
    const padX = 7;
    const w = ctx.measureText(text).width + padX * 2;
    const h = 18;
    const ox = align === 'right' ? x - w : x;
    roundRect(ox, y, w, h, 5);
    ctx.fillStyle = 'rgba(12, 21, 28, 0.82)';
    ctx.fill();
    ctx.strokeStyle = color || PALETTE.contour;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = color || PALETTE.text;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, ox + padX, y + h / 2);
    return w;
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* ---------- Teilchen ---------- */

  function drawSolute(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.solute;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 30, 36, 0.9)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 250, 240, 0.55)';
    ctx.fill();
  }

  function drawWater(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.waterSoft;
    ctx.fill();
  }

  /** Flusspfeil mit Richtung und Intensität. */
  function flowArrow(x1, y1, x2, y2, intensity, color, dashed) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 2) return;
    const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const width = 1.4 + 3.4 * Math.min(1, intensity);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    if (dashed) ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - ux * 7, y2 - uy * 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ux * 11 - uy * 5.5, y2 - uy * 11 + ux * 5.5);
    ctx.lineTo(x2 - ux * 11 + uy * 5.5, y2 - uy * 11 - ux * 5.5);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  /* ---------- Membran ---------- */

  function lipidBandVertical(x, y0, y1, showHeads, pores) {
    const t = MEMBRANE_THICKNESS;
    ctx.fillStyle = 'rgba(61, 92, 106, 0.55)';
    ctx.fillRect(x - t / 2, y0, t, y1 - y0);
    if (showHeads) {
      const step = 8;
      for (let yy = y0 + 4; yy < y1 - 2; yy += step) {
        for (const side of [-1, 1]) {
          const cx = x + side * (t / 2 - 2.5);
          ctx.beginPath();
          ctx.arc(cx, yy, 2.6, 0, Math.PI * 2);
          ctx.fillStyle = PALETTE.lipidHead;
          ctx.fill();
        }
      }
    }
    if (pores) {
      for (let i = 0; i < pores; i++) {
        const yy = y0 + ((i + 0.5) * (y1 - y0)) / pores;
        ctx.fillStyle = PALETTE.protein;
        roundRect(x - t / 2 - 2, yy - 7, t + 4, 14, 4);
        ctx.fill();
        ctx.fillStyle = PALETTE.bg;
        ctx.fillRect(x - 2.2, yy - 6, 4.4, 12);
      }
    }
  }

  function lipidRing(cx, cy, r, showHeads, pores) {
    ctx.strokeStyle = 'rgba(61, 92, 106, 0.6)';
    ctx.lineWidth = MEMBRANE_THICKNESS;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    if (showHeads) {
      const n = Math.max(24, Math.round(2 * Math.PI * r / 7));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        for (const rr of [r - MEMBRANE_THICKNESS / 2 + 2.4, r + MEMBRANE_THICKNESS / 2 - 2.4]) {
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 2.1, 0, Math.PI * 2);
          ctx.fillStyle = PALETTE.lipidHead;
          ctx.fill();
        }
      }
    }
    if (pores) {
      for (let i = 0; i < pores; i++) {
        const a = (i / pores) * Math.PI * 2 + 0.2;
        const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a);
        ctx.fillStyle = PALETTE.protein;
        roundRect(-4.5, -MEMBRANE_THICKNESS / 2 - 2, 9, MEMBRANE_THICKNESS + 4, 3);
        ctx.fill();
        ctx.fillStyle = PALETTE.bg;
        ctx.fillRect(-1.8, -MEMBRANE_THICKNESS / 2 - 1, 3.6, MEMBRANE_THICKNESS + 2);
        ctx.restore();
      }
    }
  }

  /* ---------- Szene: Zelle ---------- */

  function drawCell(input) {
    const { params, st, info, bag, ui } = input;
    const pad = 14;
    const stage = { x: pad, y: pad, w: size.w - pad * 2, h: size.h - pad * 2 };
    ctx.fillStyle = PALETTE.waterFaint;
    roundRect(stage.x, stage.y, stage.w, stage.h, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.contour;
    ctx.lineWidth = 1;
    ctx.stroke();

    const cx = stage.x + stage.w * 0.42;
    const cy = stage.y + stage.h * 0.5;
    const R0 = Math.min(stage.w, stage.h) * 0.28;
    const ratio = Math.max(0.2, Math.min(2.2, info.volumeRatio));
    const rNow = R0 * Math.cbrt(ratio);

    // Bath-Teilchen (Seite 1) über das gesamte Außenmedium verteilt
    if (ui.layers.particles && bag) {
      for (const p of bag.list) {
        if (p.side !== 1) continue;
        const x = stage.x + p.x * stage.w;
        const y = stage.y + p.y * stage.h;
        if (p.type === 'water') drawWater(x, y, 2.1);
        else drawSolute(x, y, 3.4);
      }
    }

    if (params.wall) {
      // Zellwand (fix) + Protoplast
      ctx.strokeStyle = PALETTE.muted;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, R0 + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      label('Zellwand', cx, cy - R0 - 12, { color: PALETTE.muted, align: 'center' });
    }

    if (info.lysed) {
      ctx.strokeStyle = PALETTE.violet;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, rNow, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(155, 140, 255, 0.18)';
      ctx.beginPath();
      ctx.arc(cx, cy, rNow, 0, Math.PI * 2);
      ctx.fill();
      chip('Zelle lysiert (Modellzustand)', cx - 90, cy + rNow + 10, PALETTE.violet);
    } else {
      lipidRing(cx, cy, rNow, ui.layers.membrane, ui.layers.membrane && params.Lp > 5e-12 ? 10 : 0);
    }

    if (ui.layers.particles && bag) {
      for (const p of bag.list) {
        if (p.side !== 0) continue;
        const dx = (p.x - 0.5) * 2 * rNow * 0.78;
        const dy = (p.y - 0.5) * 2 * rNow * 0.78;
        const d = Math.hypot(dx, dy);
        const scale = d > rNow * 0.8 ? (rNow * 0.8) / d : 1;
        const x = cx + dx * scale, y = cy + dy * scale;
        if (p.type === 'water') drawWater(x, y, 2.2);
        else drawSolute(x, y, 3.6);
      }
    }

    // Wasser- und Solutpfeile
    const waterIntensity = Math.min(1, Math.abs(info.waterFlux) / (params.V0L * 0.25));
    if (ui.layers.waterArrows && !info.lysed && Math.abs(info.waterFlux) > 1e-22) {
      const into = info.waterFlux < 0;          // negativ = Wasser strömt in die Zelle
      const innerR = rNow - MEMBRANE_THICKNESS * 0.5;
      const outerR = rNow + 24 * (0.5 + waterIntensity);
      for (const a of [-0.55, -0.18, 0.2, 0.6, Math.PI - 0.55, Math.PI + 0.2]) {
        const xo = cx + Math.cos(a) * outerR, yo = cy + Math.sin(a) * outerR;
        const xi = cx + Math.cos(a) * innerR, yi = cy + Math.sin(a) * innerR;
        if (into) flowArrow(xo, yo, xi, yi, waterIntensity, PALETTE.water, false);
        else flowArrow(xi, yi, xo, yo, waterIntensity, PALETTE.water, false);
      }
    }
    if (ui.layers.soluteArrows && !info.lysed && Math.abs(info.soluteFlux) > 1e-21) {
      const si = Math.min(1, Math.abs(info.soluteFlux) / 1e-15);
      const y = cy + rNow * 0.5;
      const out = info.soluteFlux > 0;          // positiv = Solut von innen nach außen
      for (const side of [-1, 1]) {
        const xa = cx + side * (rNow + 28), xb = cx + side * (rNow - 4);
        if (out) flowArrow(xb, y, xa, y, si, PALETTE.solute, false);
        else flowArrow(xa, y, xb, y, si, PALETTE.solute, false);
      }
    }

    label(`Innen  ${fmt(osmolPerM3To_mOsmPerL(info.osmolarityL), 0)} mOsm/L`, cx, cy + 4,
      { mono: true, align: 'center', color: PALETTE.text });
    label(`V = ${fmt(st.VL * m3_TO_fL, 0)} fL (${fmt(ratio * 100, 0)} %)`, cx, cy + 20,
      { mono: true, align: 'center', color: PALETTE.muted });
    chip(`Außen ${fmt(osmolPerM3To_mOsmPerL(info.osmolarityR), 0)} mOsm/L · ${info.tonicity}`,
      stage.x + 8, stage.y + stage.h - 26,
      info.lysed ? PALETTE.violet : PALETTE.water);
    if (params.wall) {
      chip(`Turgor ${fmt(info.turgor * Pa_TO_MPa, 2)} MPa · Ψ_Zelle ${fmt(info.waterPotentialCell * Pa_TO_MPa, 2)} MPa`,
        stage.x + 8, stage.y + 8, PALETTE.gold);
      if (info.plasmolysed) chip('Plasmolyse: Protoplast löst sich von der Wand',
        stage.x + 8, stage.y + 30, PALETTE.violet);
    }
    label(`r = ${fmt(Math.cbrt((3 * st.VL) / (4 * Math.PI)) * m_TO_um, 1)} µm`,
      stage.x + stage.w - 8, stage.y + stage.h - 10, { mono: true, align: 'right', color: PALETTE.muted });
  }

  /* ---------- Szene: Osmometer ---------- */

  function drawOsmometer(input) {
    const { params, st, info, bag, ui } = input;
    const pad = 14;
    const stage = { x: pad, y: pad, w: size.w - pad * 2, h: size.h - pad * 2 };
    ctx.fillStyle = PALETTE.waterFaint;
    roundRect(stage.x, stage.y, stage.w, stage.h, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.contour;
    ctx.stroke();

    const beaker = { x: stage.x + stage.w * 0.34, y: stage.y + stage.h * 0.22, w: stage.w * 0.6, h: stage.h * 0.66 };
    ctx.strokeStyle = PALETTE.muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(beaker.x, beaker.y);
    ctx.lineTo(beaker.x, beaker.y + beaker.h);
    ctx.lineTo(beaker.x + beaker.w, beaker.y + beaker.h);
    ctx.lineTo(beaker.x + beaker.w, beaker.y);
    ctx.stroke();
    label('Außenmedium (Wasser)', beaker.x + beaker.w / 2, beaker.y + beaker.h + 20,
      { align: 'center', color: PALETTE.muted });

    const bagR = Math.min(beaker.w, beaker.h) * 0.34 * Math.cbrt(Math.max(0.3, info.volumeRatio));
    const bx = beaker.x + beaker.w * 0.32;
    const by = beaker.y + beaker.h * 0.58;
    lipidRing(bx, by, bagR, ui.layers.membrane, ui.layers.membrane ? 6 : 0);

    if (ui.layers.particles && bag) {
      for (const p of bag.list) {
        if (p.side === 0) {
          const dx = (p.x - 0.5) * 2 * bagR * 0.75;
          const dy = (p.y - 0.5) * 2 * bagR * 0.75;
          const d = Math.hypot(dx, dy);
          const s = d > bagR * 0.8 ? (bagR * 0.8) / d : 1;
          if (p.type === 'water') drawWater(bx + dx * s, by + dy * s, 2.2);
          else drawSolute(bx + dx * s, by + dy * s, 3.6);
        } else {
          const x = beaker.x + 6 + p.x * (beaker.w - 12);
          const y = beaker.y + 6 + p.y * (beaker.h - 12);
          if (p.type === 'water') drawWater(x, y, 2.1);
          else drawSolute(x, y, 3.4);
        }
      }
    }

    // Osmometerrohr
    const tubeX = bx - bagR - 18;
    const tubeTop = stage.y + 18;
    const tubeBottom = by;
    const hReal = params.tubeArea > 0 ? Math.max(0, (st.VL - params.V0L) / params.tubeArea) : 0;
    const hScale = Math.max(0.5, hReal * 1.6);           // Darstellungsmaßstab
    const fill = Math.min(1, hReal / hScale);
    ctx.strokeStyle = PALETTE.contour;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tubeX, tubeTop, 22, tubeBottom - tubeTop);
    ctx.fillStyle = PALETTE.waterSoft;
    ctx.fillRect(tubeX + 1, tubeBottom - (tubeBottom - tubeTop) * fill, 20, (tubeBottom - tubeTop) * fill);
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(tubeX - 6, tubeBottom - 6, 34, 8);
    label(`Säule ${fmt(hReal * 100, 1)} cm`, tubeX + 11, tubeTop - 6,
      { mono: true, align: 'center', color: PALETTE.water });

    const intensity = Math.min(1, Math.abs(info.waterFlux) / (params.V0L * 0.1));
    if (ui.layers.waterArrows && Math.abs(info.waterFlux) > 1e-24) {
      const into = info.waterFlux < 0;
      for (let i = 0; i < 3; i++) {
        const a = Math.PI * 0.15 + i * 0.5;
        const x1 = bx + Math.cos(a) * (bagR + 26), y1 = by + Math.sin(a) * (bagR + 26);
        const x2 = bx + Math.cos(a) * (bagR - 4), y2 = by + Math.sin(a) * (bagR - 4);
        if (into) flowArrow(x1, y1, x2, y2, intensity, PALETTE.water, false);
        else flowArrow(x2, y2, x1, y1, intensity, PALETTE.water, false);
      }
    }

    chip(`Sack: ${fmt(st.VL * m3_TO_mL, 2)} mL · ${fmt(osmolPerM3To_mOsmPerL(info.osmolarityL), 0)} mOsm/L`,
      stage.x + 8, stage.y + stage.h - 26, PALETTE.solute);
    const sigmaDeltaPi = Math.abs(params.sigma * (info.osmoticL - info.osmoticR));
    chip(`ΔP = ${fmt((info.pressureL - info.pressureR) * Pa_TO_kPa, 1)} kPa · σΔπ = ${fmt(sigmaDeltaPi * Pa_TO_kPa, 1)} kPa`,
      stage.x + 8, stage.y + 8, PALETTE.gold);
  }

  /* ---------- Szene: starre Kammer ---------- */

  function drawChamber(input) {
    const { params, st, info, bag, ui } = input;
    const pad = 14;
    const stage = { x: pad, y: pad, w: size.w - pad * 2, h: size.h - pad * 2 };
    const total = Math.max(params.VL0 + params.VR0, 1e-9);
    const leftW = stage.w * (st.VL / total);
    const rightW = stage.w - leftW;
    const inner = { y: stage.y + 26, h: stage.h - 52 };

    ctx.fillStyle = 'rgba(103, 212, 203, 0.14)';
    roundRect(stage.x, inner.y, leftW, inner.h, 8); ctx.fill();
    ctx.fillStyle = 'rgba(103, 212, 203, 0.08)';
    roundRect(stage.x + leftW, inner.y, rightW, inner.h, 8); ctx.fill();
    ctx.strokeStyle = PALETTE.contour;
    ctx.lineWidth = 1.5;
    roundRect(stage.x, inner.y, stage.w, inner.h, 8); ctx.stroke();

    lipidBandVertical(stage.x + leftW, inner.y, inner.y + inner.h, ui.layers.membrane,
      ui.layers.membrane && params.Lp > 5e-12 ? 6 : 0);

    if (ui.layers.particles && bag) {
      for (const p of bag.list) {
        const x = p.side === 0
          ? stage.x + 6 + p.x * Math.max(10, leftW - MEMBRANE_THICKNESS - 12)
          : stage.x + leftW + MEMBRANE_THICKNESS / 2 + 6 + p.x * Math.max(10, rightW - MEMBRANE_THICKNESS - 12);
        const y = inner.y + 6 + p.y * (inner.h - 12);
        if (p.type === 'water') drawWater(x, y, 2.1);
        else drawSolute(x, y, 3.5);
      }
    }

    const intensity = Math.min(1, Math.abs(info.waterFlux) / (params.VL0 * 0.1));
    if (ui.layers.waterArrows && Math.abs(info.waterFlux) > 1e-24) {
      const midY = inner.y + inner.h * 0.45;
      if (info.waterFlux > 0) flowArrow(stage.x + leftW - 40, midY, stage.x + leftW + 40, midY, intensity, PALETTE.water, false);
      else flowArrow(stage.x + leftW + 40, midY, stage.x + leftW - 40, midY, intensity, PALETTE.water, false);
    }
    if (ui.layers.soluteArrows && Math.abs(info.soluteFlux) > 1e-22) {
      const midY = inner.y + inner.h * 0.7;
      const si = Math.min(1, Math.abs(info.soluteFlux) / 1e-15);
      if (info.soluteFlux > 0) flowArrow(stage.x + leftW - 34, midY, stage.x + leftW + 34, midY, si, PALETTE.solute, false);
      else flowArrow(stage.x + leftW + 34, midY, stage.x + leftW - 34, midY, si, PALETTE.solute, false);
    }

    label(`L  ${fmt(osmolPerM3To_mOsmPerL(info.osmolarityL), 0)} mOsm/L`, stage.x + 10, stage.y + 18, { mono: true });
    label(`R  ${fmt(osmolPerM3To_mOsmPerL(info.osmolarityR), 0)} mOsm/L`, stage.x + stage.w - 10, stage.y + 18,
      { mono: true, align: 'right' });
    chip(`Gegendruck (starr) ${fmt(info.requiredCounterPressure * Pa_TO_kPa, 1)} kPa`,
      stage.x + stage.w / 2 - 70, stage.y + stage.h - 26, PALETTE.gold);
  }

  /* ---------- Szene: Kanal / Diffusionsfeld ---------- */

  function drawChannel(input) {
    const { field, bag, ui, params } = input;
    if (!field) return;
    const pad = 16;
    const inner = { x: pad, y: pad + 22, w: size.w - pad * 2, h: Math.max(60, size.h - pad * 2 - 60) };
    let maxC = 1e-9;
    for (let i = 0; i < field.nodes; i++) maxC = Math.max(maxC, field.c[i]);

    ctx.fillStyle = 'rgba(103, 212, 203, 0.07)';
    roundRect(inner.x, inner.y, inner.w, inner.h, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.contour;
    ctx.stroke();

    // Konzentrationsstreifen
    const stripH = inner.h * 0.42;
    const stripY = inner.y + inner.h - stripH;
    for (let i = 0; i < field.nodes; i++) {
      const x = inner.x + (i / (field.nodes - 1)) * inner.w;
      const wpx = inner.w / (field.nodes - 1) + 1;
      const a = Math.min(0.85, field.c[i] / maxC);
      ctx.fillStyle = `rgba(103, 212, 203, ${a.toFixed(3)})`;
      ctx.fillRect(x, stripY, wpx, stripH);
    }

    // Profil-Kurve (Gold)
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < field.nodes; i++) {
      const x = inner.x + (i / (field.nodes - 1)) * inner.w;
      const y = stripY + stripH - (field.c[i] / maxC) * stripH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    if (field.membrane) {
      const mx = inner.x + (field.membraneIndex / (field.nodes - 1)) * inner.w;
      lipidBandVertical(mx, inner.y, inner.y + inner.h, ui.layers.membrane,
        ui.layers.membrane && params.Ps > 1e-7 ? 5 : 0);
      label('Membran', mx, inner.y - 6, { align: 'center', color: PALETTE.muted });
    }

    if (ui.layers.particles && bag) {
      for (const p of bag.list) {
        const x = inner.x + (p.x / field.length) * inner.w;
        const y = inner.y + 8 + p.y * (inner.h - 16);
        drawSolute(x, y, 3.2);
      }
    }

    // Achsenbeschriftung
    const lengthMm = field.length * 1000;
    for (let i = 0; i <= 5; i++) {
      const x = inner.x + (i / 5) * inner.w;
      ctx.strokeStyle = PALETTE.contour;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, inner.y + inner.h);
      ctx.lineTo(x, inner.y + inner.h + 5);
      ctx.stroke();
      label(fmt((lengthMm * i) / 5, lengthMm < 30 ? 1 : 0), x, inner.y + inner.h + 18,
        { mono: true, align: 'center', color: PALETTE.muted });
    }
    label('x in mm', inner.x + inner.w, inner.y + inner.h + 18,
      { mono: true, align: 'right', color: PALETTE.muted });
    chip(`c_max ${fmt(maxC, 0)} mol/m³`, inner.x, inner.y - 14, PALETTE.water);
    chip(`${fmt(100 * fieldHomogeneity(field), 0)} % durchmischt`, inner.x + inner.w, inner.y - 14, PALETTE.gold, 'right');
  }

  function draw(input) {
    begin();
    switch (input.scene) {
      case 'channel': drawChannel(input); break;
      case 'osmometer': drawOsmometer(input); break;
      case 'chamber': drawChamber(input); break;
      default: drawCell(input);
    }
  }

  return { resize, draw, size };
}
