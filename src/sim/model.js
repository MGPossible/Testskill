/**
 * Kontinuierliches Kernmodell: zwei wässrige Kompartimente, getrennt durch
 * eine semipermeable Biomembran.
 *
 * Zustandsgrößen (SI intern):
 *   VL, VR  Volumen links/innen bzw. rechts/außen        [m³]
 *   nL, nR  Stoffmenge des gelösten Stoffs               [mol]
 *   t       Modellzeit                                    [s]
 *
 * Flüsse (Kedem–Katchalsky / Staverman):
 *   J_w = A · L_p · [ (P_L − P_R) − σ·(π_L − π_R) ]      [m³/s]  (positiv: links → rechts)
 *   J_s = A · P_s · (c_L − c_R)                          [mol/s] (positiv: links → rechts)
 *   π   = ν·φ·(n/V)·R·T                                  [Pa]    (van ’t Hoff)
 *
 * Mechanik (Modellparameter, dokumentiert in docs/MODELL.md):
 *   elastisch  ΔP = K·(V/V₀ − 1) für V > V₀, sonst 0   (tierische Zelle, Dialysesack)
 *   Zellwand   ΔP = K·(V/V₀ − 1) für V > V₀, sonst 0   (Pflanzenzelle, steifer)
 *   Säule      ΔP += ρ·g·h mit h = (V − V₀)/A Säule    (Osmometerrohr)
 *   starr      kein Wasserfluss; der notwendige Gegendruck wird angezeigt
 *
 * Keine React-, DOM- oder Canvas-Abhängigkeit.
 */

import { R, G, RHO_WATER, PATM } from './constants.js';
import { speciesByKey, osmoticFactor } from './species.js';
import { rk4Step } from './solver.js';

/** Modellregel: Mindestvolumen gegen Division durch 0 (10 attoliter, doku: docs/MODELL.md). */
export const EPS_V = 1e-21;      // m³
export const EPS_C = 1e-12;      // mol/m³

/** Gleichgewichts-Schwellen für die Statusanzeige. */
export const EQ_PRESSURE_PA = 5;      // |Triebkraft Wasser| < 5 Pa
export const EQ_CONC_MOLM3 = 0.5;     // |Δc Solut| < 0.5 mol/m³ (= 0,5 mM)

export function defaultParams() {
  return {
    speciesKey: 'saccharose',
    sigma: 1.0,
    Ps: 0,
    Lp: 1e-12,          // m s⁻¹ Pa⁻¹
    A: 1e-10,           // m² Membranfläche
    T: 298.15,          // K
    scene: 'cell',      // 'cell' | 'osmometer' | 'chamber'
    VL0: 90e-15,
    VR0: 1e-3,
    nL0: 27e-12,        // 300 mOsm/L in 90 fL
    nR0: 0,
    nFixL: 0,           // mol undurchlässiger Osmole innen (σ = 1, kein Fluss)
    nFixR: 0,           // mol undurchlässiger Osmole außen
    V0L: 90e-15,
    V0R: 1e-3,
    complianceL: { kind: 'elastic', K: 3e6 },
    complianceR: { kind: 'ambient', K: 0 },
    tubeArea: 0,
    reservoirR: true,
    lysisFactor: 1.5,
    wall: false
  };
}

export function makeState(p) {
  return {
    t: 0,
    VL: p.VL0,
    VR: p.VR0,
    nL: p.nL0,
    nR: p.nR0,
    waterMoved: 0,      // kumulierter Wasserfluss L→R [m³]
    soluteMoved: 0,     // kumulierter Solutfluss L→R [mol]
    lysed: false,
    events: []
  };
}

/* ---------- Zustandsgrößen ---------- */

export function speciesOf(p) {
  return speciesByKey(p.speciesKey);
}

/**
 * Osmolarität eines Kompartiments in osmol/m³ ≡ mOsm/L.
 * n = Stoffmenge des (ggf. permeablen) Stoffs, nFixed = Stoffmenge
 * undurchlässiger Osmole mit σ = 1.
 */
export function osmolarity(n, V, p, nFixed = 0) {
  const sp = speciesOf(p);
  return (osmoticFactor(sp) * Math.max(n, 0) + Math.max(nFixed, 0)) / Math.max(V, EPS_V);
}

/** Osmotischer Druck π in Pa (alle Osmole). */
export function osmoticPressure(n, V, p, nFixed = 0) {
  return osmolarity(n, V, p, nFixed) * R * p.T;
}

/** Osmotisch wirksame Osmolarität Σ σ_j·O_j in osmol/m³. */
export function effectiveOsmolarity(n, V, p, nFixed = 0) {
  const factor = osmoticFactor(speciesOf(p));
  return (p.sigma * factor * Math.max(n, 0) + Math.max(nFixed, 0)) / Math.max(V, EPS_V);
}

/** Summe der osmotischen Druckdifferenzen mit Reflexionskoeffizienten (Pa). */
export function osmoticDriving(st, p) {
  const factor = osmoticFactor(speciesOf(p));
  const VL = Math.max(st.VL, EPS_V);
  const VR = Math.max(st.VR, EPS_V);
  return R * p.T * (
    p.sigma * factor * (Math.max(st.nL, 0) / VL - Math.max(st.nR, 0) / VR) +
    (p.nFixL / VL - p.nFixR / VR)
  );
}

/** Konzentration in mol/m³ (nicht osmotisch gewichtet). */
export function concentration(n, V) {
  return Math.max(n, 0) / Math.max(V, EPS_V);
}

function elasticPressure(V, V0, comp) {
  if (!comp || comp.kind === 'rigid' || comp.kind === 'ambient') return 0;
  const strain = V / Math.max(V0, EPS_V) - 1;
  return strain > 0 ? comp.K * strain : 0;
}

/** Hydrostatischer Überdruck des Kompartiments in Pa (absolut, inkl. PATM). */
export function pressureL(st, p) {
  let value = PATM + elasticPressure(st.VL, p.V0L, p.complianceL);
  if (p.tubeArea > 0) {
    const h = Math.max(0, (st.VL - p.V0L) / p.tubeArea);
    value += RHO_WATER * G * h;
  }
  return value;
}

export function pressureR(st, p) {
  return PATM + elasticPressure(st.VR, p.V0R, p.complianceR);
}

/** Netto-Wasserfluss links → rechts in m³/s. */
export function waterFlux(st, p) {
  if (st.lysed) return 0;
  if (p.complianceL.kind === 'rigid' && p.complianceR.kind === 'rigid') return 0;
  return p.Lp * p.A * waterDriving(st, p);
}

/** Triebkraft des Wasserflusses in Pa: ΔP − Σ σ_j·Δπ_j; positiv = Wasser nach rechts. */
export function waterDriving(st, p) {
  return (pressureL(st, p) - pressureR(st, p)) - osmoticDriving(st, p);
}

/** Netto-Solutfluss links → rechts in mol/s. */
export function soluteFlux(st, p) {
  if (st.lysed) return 0;
  if (!(p.Ps > 0)) return 0;
  return p.Ps * p.A * (concentration(st.nL, st.VL) - concentration(st.nR, st.VR));
}

/** Theoretisch nötiger Gegendruck gegen die Osmose in Pa (starre Kammer). */
export function requiredCounterPressure(st, p) {
  return osmoticDriving(st, p);
}

/* ---------- Zeitableitung ---------- */

function derivative(y, p) {
  const st = { VL: y[0], VR: y[1], nL: y[2], nR: y[3], lysed: p.__lysed };
  const Jw = waterFlux(st, p);
  const Js = soluteFlux(st, p);
  return [-Jw, p.reservoirR ? 0 : Jw, -Js, p.reservoirR ? 0 : Js];
}

/**
 * Ein Integrationsschritt. Parameter werden innerhalb des Schritts nicht geändert.
 * @returns {object} neuer Zustand
 */
export function stepModel(st, p, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return st;
  if (st.lysed) return { ...st, t: st.t + dt };
  const y = [st.VL, st.VR, st.nL, st.nR];
  const params = { ...p, __lysed: st.lysed };
  const next = rk4Step(y, (v) => derivative(v, params), dt);

  const out = { ...st, t: st.t + dt };
  out.VL = sanitize(next[0], p.VL0);
  out.VR = p.reservoirR ? st.VR : sanitize(next[1], p.VR0);
  out.nL = Math.max(next[2], 0);
  out.nR = p.reservoirR ? st.nR : Math.max(next[3], 0);

  const JwAvg = (waterFlux(st, p) + waterFlux(out, p)) / 2;
  const JsAvg = (soluteFlux(st, p) + soluteFlux(out, p)) / 2;
  out.waterMoved = st.waterMoved + JwAvg * dt;
  out.soluteMoved = st.soluteMoved + JsAvg * dt;

  if (p.scene === 'cell' && !p.wall && p.lysisFactor > 1 &&
      out.VL >= p.lysisFactor * p.V0L) {
    out.lysed = true;
    out.events = st.events.concat([{ t: out.t, kind: 'lyse' }]);
    // Modellregel: Membran zerstört, Inhalt mischt sich in das Außenmedium.
    if (p.reservoirR) {
      out.soluteMoved += out.nL;
      out.nL = 0;
    } else {
      out.nR += out.nL;
      out.nL = 0;
    }
    out.VL = Math.min(out.VL, p.V0L * p.lysisFactor);
  }
  return out;
}

function sanitize(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(value, EPS_V);
}

/* ---------- Einordnung / Status ---------- */

export function classify(st, p) {
  const O_L = osmolarity(st.nL, st.VL, p, p.nFixL);
  const O_R = osmolarity(st.nR, st.VR, p, p.nFixR);
  const effR = effectiveOsmolarity(st.nR, st.VR, p, p.nFixR);
  const effL = effectiveOsmolarity(st.nL, st.VL, p, p.nFixL);
  const mean = Math.max((effL + effR) / 2, 1e-9);
  let tonicity = 'isotonisch';
  if (effR > effL + 0.02 * mean) tonicity = 'hypertonisch (außen)';
  else if (effR < effL - 0.02 * mean) tonicity = 'hypotonisch (außen)';

  const turgor = elasticPressure(st.VL, p.V0L, p.complianceL);
  const plasmolysed = p.wall && st.VL < p.V0L * 0.995;
  const driving = waterDriving(st, p);
  const dC = concentration(st.nL, st.VL) - concentration(st.nR, st.VR);
  const equilibrium = Math.abs(driving) < EQ_PRESSURE_PA && Math.abs(dC) < EQ_CONC_MOLM3;

  return {
    osmolarityL: O_L,
    osmolarityR: O_R,
    effectiveL: effL,
    effectiveR: effR,
    osmoticL: osmoticPressure(st.nL, st.VL, p, p.nFixL),
    osmoticR: osmoticPressure(st.nR, st.VR, p, p.nFixR),
    pressureL: pressureL(st, p),
    pressureR: pressureR(st, p),
    driving,
    waterFlux: waterFlux(st, p),
    soluteFlux: soluteFlux(st, p),
    requiredCounterPressure: requiredCounterPressure(st, p),
    turgor,
    waterPotentialCell: turgor - osmoticPressure(st.nL, st.VL, p, p.nFixL),
    waterPotentialBath: -osmoticPressure(st.nR, st.VR, p, p.nFixR),
    tonicity,
    plasmolysed,
    lysed: st.lysed,
    equilibrium,
    volumeRatio: st.VL / Math.max(p.V0L, EPS_V),
    rigid: p.complianceL.kind === 'rigid' && p.complianceR.kind === 'rigid'
  };
}

/** Analytische Relaxationszeit der Solutverteilung bei starren Volumen (Testreferenz). */
export function soluteRelaxationTau(p) {
  if (!(p.Ps > 0)) return Infinity;
  return 1 / (p.Ps * p.A * (1 / Math.max(p.VL0, EPS_V) + 1 / Math.max(p.VR0, EPS_V)));
}

/**
 * Geschlossene Osmolarität eines Kompartiments, wenn Solut und Volumen bekannt –
 * Hilfsfunktion für Vorhersage und Tests.
 */
export function osmolarityFromConc(cMolPerL, factor) {
  return cMolPerL * factor; // mol/L → osmol/m³ ist zahlenmäßig identisch zu mOsm/L · 1
}
