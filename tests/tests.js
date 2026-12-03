/**
 * Fachliche Modelltests. Läuft im Browser (tests/index.html) und in Node
 * (tests/run.mjs). Jeder Test prüft eine aus dem Modellwissen ableitbare
 * Erwartung – keine reinen Render-Tests.
 */

import {
  viscosityWater, diffusionFromRef, stokesEinstein, c2K, R, V_W, ETA_REF, T_REF
} from '../src/sim/constants.js';
import { speciesByKey, osmoticFactor, SPECIES } from '../src/sim/species.js';
import {
  defaultParams, makeState, stepModel, classify, soluteRelaxationTau,
  osmolarity, osmoticPressure, waterFlux, soluteFlux, requiredCounterPressure, EPS_V
} from '../src/sim/model.js';
import { createField, stepField, fieldMass, fieldHomogeneity, fieldMean, interfaceConductance } from '../src/sim/field.js';
import { mulberry32, createParticles, crossSolute, counts, walk, amountPerParticle } from '../src/sim/particles.js';

function approx(actual, expected, tol, unit = '') {
  const diff = Math.abs(actual - expected);
  const scale = Math.max(Math.abs(expected), 1e-15);
  const ok = diff <= tol * scale;
  return {
    ok,
    detail: `ist ${fmtN(actual)}${unit}, erwartet ${fmtN(expected)}${unit} (Toleranz ${tol * 100} %, Abweichung ${fmtN(100 * diff / scale)} %)`
  };
}

function fmtN(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v);
  if (Math.abs(v) >= 1000) return v.toFixed(0);
  if (Math.abs(v) < 0.001) return v.toExponential(2);
  return v.toFixed(4);
}

function assertFinite(value, label) {
  return { ok: Number.isFinite(value), detail: `${label} = ${value}` };
}

function integrate(p, seconds, dt) {
  let s = makeState(p);
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) s = stepModel(s, p, dt);
  return s;
}

export const TESTS = [
  {
    name: 'Viskosität Wasser bei 25 °C und 0 °C',
    run: () => {
      const a = viscosityWater(298.15) * 1e3;
      const b = viscosityWater(273.15) * 1e3;
      const r1 = approx(a, 0.89, 0.03, ' mPa·s');
      const r2 = approx(b, 1.79, 0.04, ' mPa·s');
      return { ok: r1.ok && r2.ok, detail: `${r1.detail}; ${r2.detail}` };
    }
  },
  {
    name: 'Diffusion wächst mit der Temperatur (Stokes–Einstein)',
    run: () => {
      const D25 = diffusionFromRef(5.6e-10, c2K(25));
      const D37 = diffusionFromRef(5.6e-10, c2K(37));
      const D10 = diffusionFromRef(5.6e-10, c2K(10));
      const ref = approx(D25, 5.6e-10, 1e-9);
      const mono = D37 > D25 && D25 > D10;
      return { ok: ref.ok && mono, detail: `D(25)=${fmtN(D25)}, D(37)=${fmtN(D37)}, D(10)=${fmtN(D10)} m²/s` };
    }
  },
  {
    name: 'Stokes–Einstein für Saccharose ≈ 5,6·10⁻¹⁰ m²/s',
    run: () => {
      const d = stokesEinstein(0.44e-9, T_REF);
      return approx(d, 5.2e-10, 0.15, ' m²/s');
    }
  },
  {
    name: 'Osmolarität: mol/m³ ≡ mOsm/L',
    run: () => {
      const p = { ...defaultParams(), speciesKey: 'nacl' };
      // 154 mmol/L NaCl in 90 fL: n = c·V
      const V = 90e-18;
      const n = 154 * V;               // mmol/L ≡ mol/m³
      const O = osmolarity(n, V, p);
      return approx(O, 154 * osmoticFactor(speciesByKey('nacl')), 1e-6, ' mOsm/L');
    }
  },
  {
    name: 'van ’t Hoff: Erythrozyt-Inhalt ≈ 765 kPa osmotischer Druck',
    run: () => {
      const p = { ...defaultParams(), speciesKey: 'nacl', T: c2K(37) };
      const V = 90e-18;
      const n = 154 * V;
      return approx(osmoticPressure(n, V, p), 770e3, 0.05, ' Pa');
    }
  },
  {
    name: 'Starre Kammern: kein Wasserfluss, Gegendruck = σ·Δπ',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'chamber', speciesKey: 'saccharose', sigma: 1, Ps: 0,
        VL0: 10e-6, VR0: 10e-6, V0L: 10e-6, V0R: 10e-6, nL0: 300 * 10e-6, nR0: 0,
        complianceL: { kind: 'rigid', K: 0 }, complianceR: { kind: 'rigid', K: 0 }
      };
      const s = makeState(p);
      const f = waterFlux(s, p);
      const need = requiredCounterPressure(s, p);
      const sigmaDP = p.sigma * (osmoticPressure(s.nL, s.VL, p) - osmoticPressure(s.nR, s.VR, p));
      const r1 = approx(f, 0, 0);
      const r2 = approx(need, sigmaDP, 1e-9);
      return { ok: f === 0 && r2.ok, detail: `J_w = ${fmtN(f)} m³/s; ${r2.detail}` };
    }
  },
  {
    name: 'Solutrelaxation folgt exakt der analytischen Zeitkonstante',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'chamber', speciesKey: 'saccharose', sigma: 0, Ps: 1e-5,
        VL0: 10e-6, VR0: 10e-6, V0L: 10e-6, V0R: 10e-6, nL0: 3e-6, nR0: 0,
        complianceL: { kind: 'rigid', K: 0 }, complianceR: { kind: 'rigid', K: 0 },
        reservoirR: false, A: 1e-4
      };
      const tau = soluteRelaxationTau(p);
      const s = integrate(p, tau, 0.01);
      const ratio = (s.nL - s.nR) / (p.nL0 - p.nR0);
      return approx(ratio, Math.exp(-1), 0.01);
    }
  },
  {
    name: 'Erhaltung: Solutstoffmenge und Gesamtvolumen (endliches Außenmedium)',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'osmometer', speciesKey: 'saccharose', sigma: 1, Ps: 0, Lp: 1e-12,
        VL0: 5e-6, VR0: 20e-6, V0L: 5e-6, V0R: 20e-6, nL0: 500 * 5e-6, nR0: 0,
        complianceL: { kind: 'elastic', K: 2e6 }, complianceR: { kind: 'ambient', K: 0 },
        tubeArea: 3e-6, reservoirR: false, A: 1.4e-3
      };
      const s0 = makeState(p);
      const s1 = integrate(p, 3000, 0.02);
      const rMass = approx(s1.nL + s1.nR, s0.nL + s0.nR, 1e-9);
      const rVol = approx(s1.VL + s1.VR, s0.VL + s0.VR, 1e-9);
      const moved = s1.VL > s0.VL;   // Osmose in den Saccharose-Sack
      return { ok: rMass.ok && rVol.ok && moved, detail: `${rMass.detail}; ${rVol.detail}; Volumen Sack ${fmtN(s0.VL)} → ${fmtN(s1.VL)} m³` };
    }
  },
  {
    name: 'Osmometer-Gleichgewicht: ΔP = σ·Δπ',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'osmometer', speciesKey: 'saccharose', sigma: 1, Ps: 0,
        VL0: 5e-6, VR0: 20e-6, V0L: 5e-6, V0R: 20e-6, nL0: 500 * 5e-6, nR0: 0,
        complianceL: { kind: 'elastic', K: 2e6 }, complianceR: { kind: 'ambient', K: 0 },
        tubeArea: 3e-6, reservoirR: false, A: 1.4e-3
      };
      p.Lp = 1e-12;
      const s = integrate(p, 12000, 0.05);
      const info = classify(s, p);
      const sigmaDP = p.sigma * (info.osmoticL - info.osmoticR);
      const dP = info.pressureL - info.pressureR;
      const r = approx(dP, sigmaDP, 0.02);
      return { ok: r.ok && Math.abs(info.driving) < 1e3, detail: `ΔP = ${fmtN(dP / 1e3)} kPa, σΔπ = ${fmtN(sigmaDP / 1e3)} kPa; ${r.detail}` };
    }
  },
  {
    name: 'Isotonische Zelle: Volumen bleibt unverändert',
    run: () => {
      const A = 4 * Math.PI * (2.78e-6) ** 2;
      const p = {
        ...defaultParams(), scene: 'cell', speciesKey: 'nacl', sigma: 1, Ps: 1e-9, Lp: 1e-12,
        VL0: 90e-18, V0L: 90e-18, nL0: 154 * 90e-18,
        VR0: 1e-3, V0R: 1e-3, nR0: 154 * 1e-3,
        complianceL: { kind: 'elastic', K: 2e5 }, complianceR: { kind: 'ambient', K: 0 },
        reservoirR: true, wall: false, lysisFactor: 1.5, A
      };
      const s = integrate(p, 60, 0.01);
      const diff = Math.abs(s.VL - p.VL0);
      return { ok: diff < 1e-20, detail: `ΔV = ${fmtN(diff)} m³ nach 60 s (isotonisch außen wie innen)` };
    }
  },
  {
    name: 'Hypotonisches Außenmedium: monoton wachsendes Volumen bis Lyse',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'cell', speciesKey: 'nacl', sigma: 1, Ps: 1e-9, Lp: 1e-12,
        VL0: 90e-18, V0L: 90e-18, nL0: 154 * 90e-18, VR0: 1e-3, V0R: 1e-3, nR0: 40 * 1e-3,
        complianceL: { kind: 'elastic', K: 2e5 }, complianceR: { kind: 'ambient', K: 0 },
        reservoirR: true, lysisFactor: 1.5, wall: false,
        A: 4 * Math.PI * (2.78e-6) ** 2
      };
      let s = makeState(p);
      let prev = s.VL;
      let monotonic = true;
      for (let i = 0; i < 300000; i++) {
        s = stepModel(s, p, 0.02);
        if (!s.lysed && s.VL < prev - 1e-20) monotonic = false;
        prev = s.VL;
        if (s.lysed) break;
      }
      return { ok: s.lysed && monotonic, detail: `lysiert nach ${fmtN(s.t)} s, Volumen ${fmtN(prev * 1e18)} fL, monoton=${monotonic}` };
    }
  },
  {
    name: 'Hypertonisches Außenmedium: Volumen sinkt',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'cell', speciesKey: 'nacl', sigma: 1, Ps: 1e-9, Lp: 1e-12,
        VL0: 90e-18, V0L: 90e-18, nL0: 154 * 90e-18, VR0: 1e-3, V0R: 1e-3, nR0: 320 * 1e-3,
        complianceL: { kind: 'elastic', K: 2e5 }, complianceR: { kind: 'ambient', K: 0 },
        reservoirR: true, wall: false, A: 4 * Math.PI * (2.78e-6) ** 2
      };
      const s = integrate(p, 900, 0.02);
      return { ok: s.VL < p.VL0 * 0.85, detail: `V = ${fmtN(s.VL * 1e18)} fL statt ${fmtN(p.VL0 * 1e18)} fL nach 900 s` };
    }
  },
  {
    name: 'σ = 0: keine osmotische Triebkraft',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'cell', speciesKey: 'ethanol', sigma: 0, Ps: 5e-6, Lp: 1e-12,
        VL0: 90e-18, V0L: 90e-18, nL0: 150 * 90e-18, VR0: 1e-3, V0R: 1e-3, nR0: 0,
        complianceL: { kind: 'elastic', K: 2e5 }, complianceR: { kind: 'ambient', K: 0 },
        reservoirR: true, A: 4 * Math.PI * (2.78e-6) ** 2
      };
      const s = makeState(p);
      return { ok: waterFlux(s, p) === 0, detail: `J_w = ${fmtN(waterFlux(s, p))} m³/s bei Δπ ≠ 0 und σ = 0` };
    }
  },
  {
    name: 'Schrittweitenunabhängigkeit (RK4, dt/2 vs. dt)',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'osmometer', speciesKey: 'saccharose', sigma: 1, Ps: 0,
        VL0: 5e-6, VR0: 20e-6, V0L: 5e-6, V0R: 20e-6, nL0: 500 * 5e-6, nR0: 0,
        complianceL: { kind: 'elastic', K: 2e6 }, complianceR: { kind: 'ambient', K: 0 },
        tubeArea: 3e-6, reservoirR: false, Lp: 1e-12
      };
      const a = integrate(p, 300, 0.02);
      const b = integrate(p, 300, 0.01);
      return approx(a.VL, b.VL, 0.005, ' m³');
    }
  },
  {
    name: 'Extremparameter: keine NaN/Infinity-Werte',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'osmometer', speciesKey: 'nacl', sigma: 1, Ps: 1e-2, Lp: 1e-8,
        VL0: 1e-12, VR0: 1e-3, V0L: 1e-12, V0R: 1e-3, nL0: 1e-9, nR0: 0,
        complianceL: { kind: 'elastic', K: 2e5 }, complianceR: { kind: 'ambient', K: 0 },
        tubeArea: 1e-7, reservoirR: false
      };
      const s = integrate(p, 5, 0.005);
      const info = classify(s, p);
      const checks = [
        assertFinite(s.VL, 'VL'), assertFinite(s.nL, 'nL'),
        assertFinite(info.waterFlux, 'J_w'), assertFinite(info.soluteFlux, 'J_s'),
        assertFinite(info.osmolarityL, 'O_L'), assertFinite(info.turgor, 'Turgor')
      ];
      return {
        ok: checks.every((c) => c.ok) && s.VL >= EPS_V,
        detail: checks.map((c) => c.detail).join('; ')
      };
    }
  },
  {
    name: 'Feld: Stoffmenge bleibt exakt erhalten',
    run: () => {
      const f = createField({ length: 0.05, nodes: 121, cLeft: 200, cRight: 0, membrane: false });
      const m0 = fieldMass(f);
      for (let i = 0; i < 400; i++) stepField(f, 5.6e-10, 0);
      return approx(fieldMass(f), m0, 1e-12, ' mol/m²');
    }
  },
  {
    name: 'Feld: Homogenität steigt monoton und converge gegen Mittelwert',
    run: () => {
      const f = createField({ length: 0.02, nodes: 101, cLeft: 150, cRight: 0, membrane: false });
      const mean = fieldMean(f);
      let prev = -1, monotonic = true, steps = 0;
      while (steps < 20000 && fieldHomogeneity(f) < 0.9) {
        stepField(f, 8.4e-10, 0);
        const h = fieldHomogeneity(f);
        if (h < prev - 1e-9) monotonic = false;
        prev = h;
        steps++;
      }
      let maxDev = 0;
      for (let i = 0; i < f.nodes; i++) maxDev = Math.max(maxDev, Math.abs(f.c[i] - mean) / mean);
      return {
        ok: monotonic && prev >= 0.9 && maxDev < 0.15,
        detail: `Homogenität ${fmtN(prev)} nach ${steps} Schritten (${fmtN(f.t)} s), max. Abweichung ${fmtN(maxDev)}`
      };
    }
  },
  {
    name: 'Feld: Mischzeit wächst mit L² (Fick)',
    run: () => {
      const runUntil = (length) => {
        const f = createField({ length, nodes: 121, cLeft: 200, cRight: 0, membrane: false });
        let i = 0;
        while (fieldHomogeneity(f) < 0.9 && i < 60000) { stepField(f, 5.6e-10, 0); i++; }
        return f.t;
      };
      const t2 = runUntil(0.02);
      const t4 = runUntil(0.04);
      return approx(t4 / t2, 4, 0.25);
    }
  },
  {
    name: 'Feld: undurchlässige Membran blockiert den Übergang',
    run: () => {
      const f = createField({ length: 0.02, nodes: 121, cLeft: 150, cRight: 0, membrane: true });
      for (let i = 0; i < 2000; i++) stepField(f, 8.4e-10, 0);
      const left = f.c[f.membraneIndex];
      const right = f.c[f.membraneIndex + 1];
      return { ok: f.crossed === 0 && right < 1e-9 && left > 100, detail: `c links ${fmtN(left)}, c rechts ${fmtN(right)}, crossed ${fmtN(f.crossed)}` };
    }
  },
  {
    name: 'Feld: sehr hohe P_s nähert die Membran an reine Diffusion an',
    run: () => {
      const mk = (Ps) => {
        const f = createField({ length: 0.02, nodes: 121, cLeft: 150, cRight: 0, membrane: true });
        for (let i = 0; i < 1500; i++) stepField(f, 8.4e-10, Ps);
        return f;
      };
      const open = mk(1e9);
      const noMem = createField({ length: 0.02, nodes: 121, cLeft: 150, cRight: 0, membrane: false });
      for (let i = 0; i < 1500; i++) stepField(noMem, 8.4e-10, 0);
      return approx(fieldHomogeneity(open), fieldHomogeneity(noMem), 0.05);
    }
  },
  {
    name: 'Feld: Leitwert der Membran in Serie (1/(dx/D + 1/P_s))',
    run: () => {
      const D = 8.4e-10, dx = 0.0002, Ps = 5e-6;
      const g = interfaceConductance(D, dx, Ps, true);
      const expected = 1 / (dx / D + 1 / Ps);
      const limit = interfaceConductance(D, dx, Infinity, true);
      return { ok: approx(g, expected, 1e-9).ok && limit <= D / dx * 1.000001, detail: `g = ${fmtN(g)} m/s, rein diffursiv D/dx = ${fmtN(D / dx)} m/s` };
    }
  },
  {
    name: 'Teilchen: Übergangsrate folgt exakt p = P_s·A·dt/V',
    run: () => {
      // Alle Teilchen starten auf Seite L. Erwartet: N·(1−p)^Schritte verbleiben,
      // denn der einseitige Fluss ist P_s·A·c_L und p_i = P_s·A·dt/V_L.
      const N = 400, pStep = 0.05, steps = 20;
      const V = 10e-6, VR = 1e-2, A = 1e-4, dt = 5;
      const Ps = (pStep * V) / (A * dt);
      const rng = mulberry32(4242);
      const bag = createParticles(rng, { nSolute: N, nWater: 0, split: 1 });
      for (let i = 0; i < steps; i++) {
        crossSolute(bag, rng, { Ps, A, VL: V, VR, dt, membrane: true });
      }
      const c = counts(bag);
      const expected = N * Math.pow(1 - pStep, steps);
      return {
        ok: approx(c.soluteL, expected, 0.12).ok && c.total === N,
        detail: `verblieben ${c.soluteL} von ${N}, erwartet ${fmtN(expected)} (Stichprobe einer Binomialverteilung)`
      };
    }
  },
  {
    name: 'Teilchen: Gesamtzahl erhalten, Seed deterministisch',
    run: () => {
      const rngA = mulberry32(777);
      const rngB = mulberry32(777);
      const cfg = { nSolute: 60, nWater: 40, split: 0.6 };
      const bagA = createParticles(rngA, cfg);
      const bagB = createParticles(rngB, cfg);
      const ctx = { dt: 0.05, D: 1e-9, widthL: 1e-5, widthR: 1e-5, jitter: 0.01 };
      for (let i = 0; i < 20; i++) { walk(bagA, rngA, ctx); walk(bagB, rngB, ctx); }
      const same = bagA.list.every((p, i) => p.x === bagB.list[i].x && p.y === bagB.list[i].y && p.side === bagB.list[i].side);
      const c = counts(bagA);
      return { ok: same && c.total === 100 && c.soluteL + c.soluteR + c.waterL + c.waterR === 100, detail: `total ${c.total}, deterministisch=${same}` };
    }
  },
  {
    name: 'Reset: Ausgangszustand ist exakt reproduzierbar',
    run: () => {
      const p = { ...defaultParams(), scene: 'cell', reservoirR: false, VR0: 1e-3, V0R: 1e-3 };
      const a = makeState(p);
      const b = stepModel(makeState(p), p, 0.5);
      const back = makeState(p);
      return { ok: a.VL === p.VL0 && a.nL === p.nL0 && back.VL === a.VL && back.t === 0 && b.t === 0.5, detail: 'makeState liefert definierten Anfangszustand' };
    }
  },
  {
    name: 'Einheiten: molares Wasservolumen und Osmolarität konsistent',
    run: () => {
      // 1 L Wasser ≈ 55,5 mol → V_W ≈ 18,07 cm³/mol
      const molPerLiter = 1 / V_W / 1000 * 1e-3 * 1000; // 1 m³ / V_W = mol, /1000 → mol/L
      const ok = approx(molPerLiter, 55.35, 0.02, ' mol/L');
      const sp = speciesByKey('albumin');
      return { ok: ok.ok && osmoticFactor(sp) === 1, detail: `${ok.detail}; Albumin ν = 1` };
    }
  },
  {
    name: 'Stoffbibliothek: Werte plausibel und vollständig',
    run: () => {
      const missing = SPECIES.filter((s) => !(s.D25 > 0) || !(s.sigma >= 0) || s.sigma > 1 || !(s.nu > 0));
      const ethanol = speciesByKey('ethanol');
      const okEthanol = approx(ethanol.D25, 8.4e-10, 1e-9).ok;
      const okO2 = approx(speciesByKey('o2').D25, 2.1e-9, 1e-9).ok;
      return { ok: missing.length === 0 && okEthanol && okO2, detail: `unvollständige Einträge: ${missing.length}; Ethanol/O₂-Werte geprüft` };
    }
  },
  {
    name: 'Permeabler Solut + undurchlässige Osmole: Schwellen bis zur Lyse',
    run: () => {
      // Klassischer Versuch mit penetrantem Stoff: innen undurchlässige Osmole,
      // außen Harnstoff. Solut strömt hinein, Wasser folgt → Schwellen → Lyse.
      const A = 4 * Math.PI * (2.78e-6) ** 2;
      const p = {
        ...defaultParams(), scene: 'cell', speciesKey: 'harnstoff', sigma: 0.6,
        Ps: 1e-4, Lp: 1e-12,
        VL0: 90e-18, V0L: 90e-18, nL0: 0, nFixL: 286 * 90e-18, nFixR: 0,
        VR0: 1e-3, V0R: 1e-3, nR0: 300 * 1e-3,
        complianceL: { kind: 'elastic', K: 2e5 }, complianceR: { kind: 'ambient', K: 0 },
        reservoirR: true, wall: false, lysisFactor: 1.5, A
      };
      let s = makeState(p);
      let maxV = s.VL;
      for (let i = 0; i < 200000; i++) {
        s = stepModel(s, p, 0.5);
        maxV = Math.max(maxV, s.VL);
        if (s.lysed) break;
      }
      return {
        ok: s.lysed && maxV >= p.V0L * 1.5,
        detail: `V_max ${fmtN(maxV * 1e18)} fL, Lyse bei t = ${fmtN(s.t)} s (penetranter Solut erhöht die innere Osmolarität)`
      };
    }
  },
  {
    name: 'Undurchlässige Osmole steuern die Tonizität unabhängig vom permeablen Solut',
    run: () => {
      const p = {
        ...defaultParams(), scene: 'cell', speciesKey: 'o2', sigma: 0, Ps: 1e-4, Lp: 1e-12,
        VL0: 90e-18, V0L: 90e-18, nL0: 0, nFixL: 286 * 90e-18, nFixR: 0,
        VR0: 1e-3, V0R: 1e-3, nR0: 0,
        complianceL: { kind: 'elastic', K: 2e5 }, complianceR: { kind: 'ambient', K: 0 },
        reservoirR: true, wall: false, lysisFactor: 3, A: 4 * Math.PI * (2.78e-6) ** 2
      };
      const s0 = makeState(p);
      const info = classify(s0, p);
      return {
        ok: waterFlux(s0, p) < 0 && info.effectiveL > 200 && info.effectiveR === 0,
        detail: `J_w = ${fmtN(waterFlux(s0, p))} m³/s, wirksame Osmolarität innen ${fmtN(info.effectiveL)} mOsm/L, außen ${fmtN(info.effectiveR)}`
      };
    }
  }
];

export function runAll() {
  const results = [];
  for (const t of TESTS) {
    try {
      const r = t.run();
      results.push({ name: t.name, ok: Boolean(r && r.ok), detail: r ? r.detail : 'kein Ergebnis' });
    } catch (err) {
      results.push({ name: t.name, ok: false, detail: `Fehler: ${err && err.message ? err.message : err}` });
    }
  }
  return results;
}
