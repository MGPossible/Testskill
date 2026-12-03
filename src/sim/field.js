/**
 * Kontinuierliches Diffusionsfeld (1D) für die Kanal-Szene:
 * Fick’sches Gesetz  ∂c/∂t = D · ∂²c/∂x², diskretisiert als Finite-Volume
 * mit explizitem Zeitschritt (FTCS).
 *
 * Kammern sind starr und wasserundurchlässig gegenüber Netto-Wasserfluss –
 * diese Szene modelliert ausschließlich die Solutdiffusion (Doku: docs/MODELL.md).
 *
 * Randbedingungen: no-flux an beiden Enden (reflektierend).
 * Membran in der Mitte: optionaler Widerstand in Serie
 *   g = 1 / (dx/D + 1/P_s)      [m/s]
 * damit gilt für P_s → ∞ wieder die reine Diffusion.
 */

import { ftcsStableDt } from './solver.js';

export const FIELD_NODES_DEFAULT = 121;

export function createField(opts = {}) {
  const length = opts.length ?? 0.05;          // m
  const nodes = opts.nodes ?? FIELD_NODES_DEFAULT;
  const cLeft = Math.max(0, opts.cLeft ?? 200);   // mol/m³
  const cRight = Math.max(0, opts.cRight ?? 0);   // mol/m³
  const membrane = !!opts.membrane;
  const dx = length / (nodes - 1);
  const m = Math.floor((nodes - 1) / 2);

  const c = new Float64Array(nodes);
  for (let i = 0; i < nodes; i++) c[i] = i <= m ? cLeft : cRight;

  // Mittelwert und Anfangsstreuung für den Durchmischungsgrad
  let sum = 0;
  for (let i = 0; i < nodes; i++) sum += c[i];
  const mean = sum / nodes;
  let varSum = 0;
  for (let i = 0; i < nodes; i++) varSum += (c[i] - mean) ** 2;

  return {
    c,
    nodes,
    dx,
    length,
    membrane,
    membraneIndex: m,
    t: 0,
    range0: Math.max(cLeft - cRight, 1e-12),
    sigma0: Math.sqrt(varSum / nodes),
    crossed: 0,        // kumulierte Stoffmenge durch die Membran [mol·m⁻²]
    dt: 0
  };
}

/** Übergangsleitwert pro Flächen zwischen zwei benachbarten Knoten [m/s]. */
export function interfaceConductance(D, dx, Ps, isMembrane) {
  if (!(D > 0)) return 0;
  const diffusive = dx / D;
  if (!isMembrane) return D / dx;
  if (!(Ps > 0)) return 0;             // undurchlässige Membran
  return 1 / (diffusive + 1 / Ps);
}

/**
 * Ein FTCS-Schritt. D wird pro Schritt neu eingesetzt (Temperaturänderungen
 * wirken sofort). Zurückgegeben wird derselbe Feldreferenz (mutabel).
 */
export function stepField(field, D, Ps) {
  const { c, nodes, dx, membrane, membraneIndex } = field;
  if (!(D > 0)) return field;
  const dt = ftcsStableDt(D, dx);
  if (!(dt > 0)) return field;
  field.dt = dt;

  const g = new Float64Array(nodes - 1);
  for (let i = 0; i < nodes - 1; i++) {
    const isMembrane = membrane && i === membraneIndex;
    g[i] = interfaceConductance(D, dx, Ps, isMembrane);
  }

  const flux = new Float64Array(nodes - 1);
  for (let i = 0; i < nodes - 1; i++) flux[i] = g[i] * (c[i] - c[i + 1]);

  // flux[i] ist der Fluss von Knoten i nach i+1 (positive x-Richtung).
  // Knoten i gewinnt flux[i-1] und verliert flux[i]; an den Rändern ist
  // der outside Fluss 0 (no-flux).
  const next = new Float64Array(nodes);
  for (let i = 0; i < nodes; i++) {
    const gain = i > 0 ? flux[i - 1] : 0;
    const loss = i < nodes - 1 ? flux[i] : 0;
    next[i] = c[i] + (dt / dx) * (gain - loss);
    if (!(next[i] >= 0)) next[i] = 0;
  }

  if (membrane) field.crossed += flux[membraneIndex] * dt;
  field.c = next;
  field.t += dt;
  return field;
}

/** Gesamte Stoffmenge pro Fläche [mol/m²] – Erhaltungsgröße. */
export function fieldMass(field) {
  let sum = 0;
  for (let i = 0; i < field.nodes; i++) sum += field.c[i];
  return sum * field.dx;
}

/** Konzentrationsunterschied Maximum − Minimum [mol/m³]. */
export function fieldRange(field) {
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < field.nodes; i++) {
    if (field.c[i] < mn) mn = field.c[i];
    if (field.c[i] > mx) mx = field.c[i];
  }
  return Math.max(mx - mn, 0);
}

/**
 * Homogenitätsgrad 0 … 1 über die Standardabweichung des Profils:
 * 1 − σ(t)/σ(0). Misst, wie ähnlich die Konzentration im ganzen Kanal
 * bereits dem Mittelwert ist (nicht nur an Extremwerten).
 */
export function fieldHomogeneity(field) {
  const { c, nodes } = field;
  let sum = 0;
  for (let i = 0; i < nodes; i++) sum += c[i];
  const mean = sum / nodes;
  let varSum = 0;
  for (let i = 0; i < nodes; i++) varSum += (c[i] - mean) ** 2;
  const sigma = Math.sqrt(varSum / nodes);
  return Math.max(0, Math.min(1, 1 - sigma / Math.max(field.sigma0, 1e-12)));
}

/** Mittelwert (Erhaltungsgröße pro Länge) [mol/m³]. */
export function fieldMean(field) {
  return fieldMass(field) / field.length;
}

/** Fortschritt „90 % durchmischt“ als Zeit [s] (0, wenn nie erreicht). */
export function timeToNinety(field) {
  return fieldHomogeneity(field) >= 0.9 ? field.t : 0;
}
