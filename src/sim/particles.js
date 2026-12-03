/**
 * Teilchenebene (statistisch, skaliert).
 *
 * Die Teilchen sind KEINE Moleküle im Maßstab 1:1. Ein Teilchen steht für eine
 * im Szenario dokumentierte Stoffmenge. important:
 *   - Die Bewegung der Solutteilchen folgt einem Random Walk mit dem echten
 *     Diffusionskoeffizienten D(T) (unterteilt in Subschritte).
 *   - Die Membranübergänge folgen exakt dem einseitigen Flussausdruck
 *     p_i = P_s · A · dt / V_seite, erwarteter Nettofluss = P_s · A · (c_L − c_R).
 *   - Wasserteilchen-Bewegung ist dekorativ (Status „darstellung“); Richtung und
 *     Anzahl der Wasserübergänge kommen aus dem kontinuierlichen Modell.
 */

import { V_W } from './constants.js';

/** deterministischer PRNG (mulberry32) – reproduzierbare Versuche. */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standardnormalverteilte Zufallszahl (Box–Muller mit dem seedeten RNG). */
export function gaussian(rng) {
  const u = Math.max(rng(), 1e-12);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function createParticles(rng, cfg) {
  const list = [];
  const push = (type, side, x, y) => list.push({ type, side, x, y });
  const nSolute = cfg.nSolute ?? 0;
  const nWater = cfg.nWater ?? 0;
  const half = cfg.split ?? 0.5; // Anteil der Solutteilchen auf Seite 0

  for (let i = 0; i < nSolute; i++) {
    const side = i < Math.round(nSolute * half) ? 0 : 1;
    push('solute', side, rng(), rng());
  }
  for (let i = 0; i < nWater; i++) {
    const side = rng() < half ? 0 : 1;
    push('water', side, rng(), rng());
  }
  return { list, accumWater: 0, accumVisualL: 0, accumVisualR: 0 };
}

function reflect(v, pad) {
  if (v < pad) return pad + (pad - v) * 0.5;
  if (v > 1 - pad) return 1 - pad - (v - (1 - pad)) * 0.5;
  return v;
}

/**
 * Random-Walk-Schritt für Solutteilchen in einer Kammer.
 * @param {object} bag Ergebnis von createParticles
 * @param {function} rng seedeter Zufallsgenerator
 * @param {object} ctx { dt, D, widthL, widthR, jitter }
 */
export function walk(bag, rng, ctx) {
  const dt = ctx.dt;
  if (!(dt > 0)) return bag;
  const subSteps = 4;
  const h = dt / subSteps;
  const pad = 0.03;
  for (const p of bag.list) {
    if (p.type === 'solute' && ctx.D > 0) {
      const width = p.side === 0 ? ctx.widthL : ctx.widthR;
      if (!(width > 0)) continue;
      for (let s = 0; s < subSteps; s++) {
        const sigma = Math.sqrt(2 * ctx.D * h);
        p.x = reflect(p.x + gaussian(rng) * sigma / width, pad);
        p.y = reflect(p.y + gaussian(rng) * sigma / width, pad);
      }
    } else if (p.type === 'water') {
      // dekorative Brown’sche Bewegung, Status: „darstellung“
      const jitter = ctx.jitter ?? 0.02;
      p.x = reflect(p.x + gaussian(rng) * jitter, pad);
      p.y = reflect(p.y + gaussian(rng) * jitter, pad);
    }
  }
  return bag;
}

/**
 * Membranübergänge.
 * @param {object} ctx { Ps, A, VL, VR, dt, membrane:boolean }
 * @returns {number} Netto-Stoffmenge links → rechts in Teilchen (Vorzeichen)
 */
export function crossSolute(bag, rng, ctx) {
  if (!ctx.membrane || !(ctx.Ps > 0)) return 0;
  const pL = Math.min(1, ctx.Ps * ctx.A * ctx.dt / Math.max(ctx.VL, 1e-14));
  const pR = Math.min(1, ctx.Ps * ctx.A * ctx.dt / Math.max(ctx.VR, 1e-14));
  let net = 0;
  for (const p of bag.list) {
    if (p.type !== 'solute') continue;
    if (p.side === 0 && rng() < pL) { p.side = 1; p.x = 0.02; net += 1; }
    else if (p.side === 1 && rng() < pR) { p.side = 0; p.x = 0.98; net -= 1; }
  }
  return net;
}

/**
 * Wasserübergänge aus dem kontinuierlichen Nettofluss.
 * @param {object} ctx { Jw (m³/s), dt, volumePerParticle (m³), exchange (illustrativ) }
 */
export function crossWater(bag, rng, ctx) {
  const perParticle = Math.max(ctx.volumePerParticle, 1e-20);
  bag.accumWater += (ctx.Jw * ctx.dt) / perParticle;
  let moved = 0;
  while (bag.accumWater >= 1) {
    bag.accumWater -= 1;
    const candidate = pickSide(bag, rng, 0);
    if (candidate) { candidate.side = 1; candidate.x = 0.03; moved++; }
    else { bag.accumWater = 0; break; }
  }
  while (bag.accumWater <= -1) {
    bag.accumWater += 1;
    const candidate = pickSide(bag, rng, 1);
    if (candidate) { candidate.side = 0; candidate.x = 0.97; moved--; }
    else { bag.accumWater = 0; break; }
  }

  // beidseitiger Dauer-austausch, rein visuell (dynamic equilibrium)
  const exchange = Math.max(0, ctx.exchange ?? 0);
  bag.accumVisualL += exchange;
  bag.accumVisualR += exchange;
  while (bag.accumVisualL >= 1) {
    bag.accumVisualL -= 1;
    const c = pickSide(bag, rng, 0);
    if (c) { c.side = 1; c.x = 0.03; } else break;
  }
  while (bag.accumVisualR >= 1) {
    bag.accumVisualR -= 1;
    const c = pickSide(bag, rng, 1);
    if (c) { c.side = 0; c.x = 0.97; } else break;
  }
  return moved;
}

function pickSide(bag, rng, side) {
  const candidates = [];
  for (const p of bag.list) if (p.type === 'water' && p.side === side) candidates.push(p);
  if (!candidates.length) return null;
  return candidates[Math.floor(rng() * candidates.length)];
}

export function counts(bag) {
  const out = { soluteL: 0, soluteR: 0, waterL: 0, waterR: 0, total: bag.list.length };
  for (const p of bag.list) {
    if (p.type === 'solute') out.soluteL += p.side === 0 ? 1 : 0;
    else out.waterL += p.side === 0 ? 1 : 0;
  }
  out.soluteR = countType(bag, 'solute') - out.soluteL;
  out.waterR = countType(bag, 'water') - out.waterL;
  return out;
}

function countType(bag, type) {
  let n = 0;
  for (const p of bag.list) if (p.type === type) n++;
  return n;
}

/**
 * Teilchen im 1D-Kanal (Position in Metern, Reflexion an den Enden).
 * @param {object} ctx { D, dt, length, dx, membraneX, gInterface }
 */
export function walkField(bag, rng, ctx) {
  const subSteps = 3;
  const h = ctx.dt / subSteps;
  for (const p of bag.list) {
    for (let s = 0; s < subSteps; s++) {
      const sigma = Math.sqrt(2 * ctx.D * h);
      p.x += gaussian(rng) * sigma;
      if (p.x < 0) p.x = -p.x;
      if (p.x > ctx.length) p.x = 2 * ctx.length - p.x;
      p.x = Math.max(0, Math.min(ctx.length, p.x));
    }
    if (ctx.membraneX != null && ctx.gInterface > 0) {
      const pCross = Math.min(1, ctx.gInterface * h / Math.max(ctx.dx, 1e-9));
      const dist = Math.abs(p.x - ctx.membraneX);
      if (dist < ctx.dx * 0.75 && rng() < pCross) {
        p.x = p.x < ctx.membraneX ? ctx.membraneX + ctx.dx * 0.5 : ctx.membraneX - ctx.dx * 0.5;
      }
    }
  }
  return bag;
}

/** Stoffmenge pro Teilchen, damit Teilchenzahl und Modell konsistent bleiben. */
export function amountPerParticle(totalAmount, particleCount) {
  if (!(particleCount > 0) || !(totalAmount > 0)) return 0;
  return totalAmount / particleCount;
}

export { V_W };
