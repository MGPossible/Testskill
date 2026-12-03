/**
 * UI-Anbindung und Simulationsschleife.
 * Berechnung (src/sim) und Darstellung (src/render) lesen denselben Zustand;
 * React- oder Renderzyklen beeinflussen die Modellzeit nicht.
 */

import { BASE_UI, PRESETS, presetByKey, modelParams, sphereFromRadius } from './sim/scenarios.js';
import { makeState, stepModel, classify, speciesOf, osmolarity, concentration, EPS_V } from './sim/model.js';
import { createField, stepField, fieldHomogeneity, fieldMass, fieldRange, interfaceConductance } from './sim/field.js';
import { mulberry32, createParticles, walk, crossSolute, crossWater, walkField, amountPerParticle } from './sim/particles.js';
import { SPECIES, speciesByKey } from './sim/species.js';
import { ftcsStableDt } from './sim/solver.js';
import { createRenderer } from './render/scene.js';
import { createChart } from './render/chart.js';
import {
  diffusionFromRef, fmt, fmtAuto, fmtDuration, m3_TO_fL, m3_TO_uL, m3_TO_mL,
  mol_TO_nmol, Pa_TO_kPa, Pa_TO_MPa, osmolPerM3To_mOsmPerL, V_W
} from './sim/constants.js';

const DT_MODEL = 0.01;        // s Modellzeit pro RK4-Schritt
const MAX_STEPS_PER_FRAME = 4000;
const MAX_PARTICLE_DT = 6;    // s – Teilchenbewegung pro Frame begrenzt
const HISTORY_MAX = 1200;

const $ = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mountApp() {
  let ui = structuredClone(BASE_UI);
  let params = modelParams(ui);
  let st = makeState(params);
  let info = classify(st, params);
  let field = null;
  let fieldParticles = null;
  let bag = null;
  let rng = mulberry32(ui.seed);
  let running = false;
  let history = [];
  let reference = [];
  let sampleEvery = 0.05;
  let nextSampleAt = 0;
  let predictionBaseline = null;
  let statusText = 'PAUSIERT';
  let showVolume = true;
  let showOsmo = true;
  let effectiveFactor = 0;
  let currentPreset = PRESETS[0];

  const renderer = createRenderer($('stage'));
  const chart = createChart($('chartHost'), $('chartReadout'));

  /* ---------- Kontrollen aufbauen ---------- */

  const speciesSelect = $('speciesSelect');
  for (const sp of SPECIES) {
    const opt = document.createElement('option');
    opt.value = sp.key;
    opt.textContent = `${sp.label} (${sp.kind})`;
    speciesSelect.appendChild(opt);
  }

  const presetSelect = $('presetSelect');
  for (const preset of PRESETS) {
    const opt = document.createElement('option');
    opt.value = preset.key;
    opt.textContent = preset.label;
    presetSelect.appendChild(opt);
  }

  function parseNum(raw) {
    if (typeof raw === 'number') return raw;
    const v = Number(String(raw).replace(',', '.'));
    return Number.isFinite(v) ? v : null;
  }

  function bindPair(sliderId, numberId, key, opts = {}) {
    const slider = $(sliderId);
    const num = $(numberId);
    if (slider) {
      slider.min = opts.min ?? slider.min;
      slider.max = opts.max ?? slider.max;
      slider.step = opts.step ?? slider.step;
      slider.value = ui[key];
      slider.addEventListener('input', () => {
        const v = parseNum(slider.value);
        if (v === null) return;
        ui[key] = v;
        if (num) num.value = formatForNumber(v, opts.decimals ?? 2);
        applyChange(key, opts);
      });
    }
    if (num) {
      num.value = formatForNumber(ui[key], opts.decimals ?? 2);
      num.min = opts.min ?? num.min;
      num.max = opts.max ?? num.max;
      num.step = opts.step ?? num.step;
      num.addEventListener('change', () => {
        const v = parseNum(num.value);
        if (v === null) { num.value = formatForNumber(ui[key], opts.decimals ?? 2); return; }
        const clamped = Math.min(Math.max(v, opts.min ?? -Infinity), opts.max ?? Infinity);
        ui[key] = clamped;
        num.value = formatForNumber(clamped, opts.decimals ?? 2);
        if (slider) slider.value = clamped;
        applyChange(key, opts);
      });
    }
  }

  function formatForNumber(v, digits) {
    if (!Number.isFinite(v)) return '';
    return Number.isInteger(v) ? String(v) : v.toFixed(digits).replace('.', ',');
  }

  function applyChange(key, opts = {}) {
    if (opts.reset || key === 'scene' || key === 'speciesKey') {
      rebuild();
    } else {
      params = modelParams(ui);
      info = classify(st, params);
      syncSceneVisibility();
      drawFrame(0);
    }
    syncSceneVisibility();
  }

  function bindCheck(id, key, onReset) {
    const el = $(id);
    if (!el) return;
    el.checked = Boolean(key === 'layers.membrane' ? ui.layers.membrane : ui[key]);
    el.addEventListener('change', () => {
      const value = el.checked;
      if (key.startsWith('layers.')) {
        ui.layers[key.split('.')[1]] = value;
      } else {
        ui[key] = value;
      }
      if (onReset) rebuild(); else { params = modelParams(ui); info = classify(st, params); }
      syncSceneVisibility();
      drawFrame(0);
    });
  }

  bindPair('tempSlider', 'tempNumber', 'tempC', { min: 5, max: 60, step: 0.5, decimals: 1 });
  bindPair('lpSlider', 'lpNumber', 'lpLog', { min: -14, max: -9, step: 0.1, decimals: 1 });
  bindPair('psSlider', 'psNumber', 'psLog', { min: -12, max: -2, step: 0.1, decimals: 1 });
  bindPair('sigmaSlider', 'sigmaNumber', 'sigma', { min: 0, max: 1, step: 0.01, decimals: 2 });
  bindPair('cLeftSlider', 'cLeftNumber', 'cLeft', { min: 0, max: 1000, step: 1, decimals: 0 });
  bindPair('cRightSlider', 'cRightNumber', 'cRight', { min: 0, max: 1000, step: 1, decimals: 0 });
  bindPair('fixLeftSlider', 'fixLeftNumber', 'fixLeft', { min: 0, max: 600, step: 1, decimals: 0 });
  bindPair('fixRightSlider', 'fixRightNumber', 'fixRight', { min: 0, max: 600, step: 1, decimals: 0 });
  bindPair('radiusSlider', 'radiusNumber', 'radiusUm', { min: 1, max: 20, step: 0.01, decimals: 2 });
  bindPair('volLSlider', 'volLNumber', 'volL_mL', { min: 0.5, max: 50, step: 0.1, decimals: 1 });
  bindPair('volRSlider', 'volRNumber', 'volR_mL', { min: 1, max: 500, step: 1, decimals: 0 });
  bindPair('kSlider', 'kNumber', 'kMPa', { min: 0.02, max: 20, step: 0.01, decimals: 2 });
  bindPair('lysisSlider', 'lysisNumber', 'lysisFactor', { min: 1.05, max: 3, step: 0.01, decimals: 2 });
  bindPair('tubeSlider', 'tubeNumber', 'tubeAreaMm2', { min: 0.2, max: 40, step: 0.1, decimals: 1 });
  bindPair('channelLenSlider', 'channelLenNumber', 'channelLengthCm', { min: 0.5, max: 12, step: 0.1, decimals: 1 });
  bindPair('factorSlider', 'factorNumber', 'timeFactor', { min: 1, max: 20000, step: 100, decimals: 0 });

  bindCheck('reservoirCheck', 'reservoirR', true);
  bindCheck('wallCheck', 'wall', true);
  bindCheck('channelMembraneCheck', 'channelMembrane', true);
  bindCheck('layerParticles', 'layers.particles');
  bindCheck('layerWater', 'layers.waterArrows');
  bindCheck('layerSolute', 'layers.soluteArrows');
  bindCheck('layerMembrane', 'layers.membrane');
  $('seriesVolume').checked = true;
  $('seriesOsmo').checked = true;
  $('seriesVolume').addEventListener('change', (e) => {
    showVolume = e.target.checked;
    chart.update(chartPayload());
  });
  $('seriesOsmo').addEventListener('change', (e) => {
    showOsmo = e.target.checked;
    chart.update(chartPayload());
  });

  $('sceneSelect').addEventListener('change', (e) => { ui.scene = e.target.value; rebuild(); });
  speciesSelect.addEventListener('change', (e) => {
    ui.speciesKey = e.target.value;
    const sp = speciesByKey(ui.speciesKey);
    ui.sigma = sp.sigma;
    ui.psLog = Math.log10(Math.max(sp.Ps, 1e-12));
    $('sigmaSlider').value = ui.sigma;
    $('sigmaNumber').value = formatForNumber(ui.sigma, 2);
    $('psSlider').value = ui.psLog;
    $('psNumber').value = formatForNumber(ui.psLog, 1);
    rebuild();
  });

  presetSelect.addEventListener('change', (e) => loadPreset(e.target.value));

  $('btnStart').addEventListener('click', () => {
    running = !running;
    $('btnStart').textContent = running ? 'Pause' : 'Start';
    $('btnStart').setAttribute('aria-pressed', String(running));
    statusText = running ? 'LÄUFT' : 'PAUSIERT';
  });
  $('btnStep').addEventListener('click', () => { advance(MAX_PARTICLE_DT); drawFrame(0); updateReadouts(); });
  $('btnReset').addEventListener('click', () => rebuild());
  $('btnReference').addEventListener('click', () => {
    reference = history.slice();
    chart.update(chartPayload());
  });
  $('btnPrediction').addEventListener('click', () => checkPrediction());
  $('btnClearRef').addEventListener('click', () => { reference = []; chart.update(chartPayload()); });

  /* ---------- Aufbau / Reset ---------- */

  function rebuild() {
    params = modelParams(ui);
    st = makeState(params);
    info = classify(st, params);
    history = [];
    reference = [];
    chart.resetMarker();
    rng = mulberry32(ui.seed);
    nextSampleAt = 0;
    sampleEvery = ui.scene === 'channel' ? 0 : (ui.scene === 'osmometer' || ui.scene === 'chamber' ? 0.05 : 0.02);

    if (ui.scene === 'channel') {
      const length = ui.channelLengthCm * 0.01;
      field = createField({
        length,
        nodes: 121,
        cLeft: ui.cLeft,
        cRight: ui.cRight,
        membrane: ui.channelMembrane
      });
      fieldParticles = initFieldParticles(field);
      field.dt = ftcsStableDt(diffusion(params), field.dx);
      predictionBaseline = fieldDirection(field);
    } else {
      field = null;
      fieldParticles = null;
      bag = initCompartmentParticles(params);
      predictionBaseline = compartmentDirection(params, st);
    }
    syncSceneVisibility();
    updateTasks();
    updateReadouts();
    drawFrame(0);
    chart.update(chartPayload());
    running = false;
    $('btnStart').textContent = 'Start';
    $('btnStart').setAttribute('aria-pressed', 'false');
    statusText = 'PAUSIERT';
  }

  function loadPreset(key) {
    const preset = presetByKey(key);
    currentPreset = preset;
    ui = structuredClone(preset.ui);
    ui.presetKey = preset.key;
    if (reducedMotion) {
      ui.layers.particles = false;
      ui.layers.waterArrows = false;
    }
    syncControls();
    rebuild();
    $('presetNote').textContent = preset.short;
  }

  function syncControls() {
    $('sceneSelect').value = ui.scene;
    speciesSelect.value = ui.speciesKey;
    $('presetSelect').value = ui.presetKey || $('presetSelect').value;
    const pairs = [
      ['tempSlider', 'tempNumber', 'tempC', 1],
      ['lpSlider', 'lpNumber', 'lpLog', 1],
      ['psSlider', 'psNumber', 'psLog', 1],
      ['sigmaSlider', 'sigmaNumber', 'sigma', 2],
      ['cLeftSlider', 'cLeftNumber', 'cLeft', 0],
      ['cRightSlider', 'cRightNumber', 'cRight', 0],
      ['fixLeftSlider', 'fixLeftNumber', 'fixLeft', 0],
      ['fixRightSlider', 'fixRightNumber', 'fixRight', 0],
      ['radiusSlider', 'radiusNumber', 'radiusUm', 2],
      ['volLSlider', 'volLNumber', 'volL_mL', 1],
      ['volRSlider', 'volRNumber', 'volR_mL', 0],
      ['kSlider', 'kNumber', 'kMPa', 2],
      ['lysisSlider', 'lysisNumber', 'lysisFactor', 2],
      ['tubeSlider', 'tubeNumber', 'tubeAreaMm2', 1],
      ['channelLenSlider', 'channelLenNumber', 'channelLengthCm', 1],
      ['factorSlider', 'factorNumber', 'timeFactor', 0]
    ];
    for (const [s, n, k, d] of pairs) {
      $(s).value = ui[k];
      $(n).value = formatForNumber(ui[k], d);
    }
    $('reservoirCheck').checked = ui.reservoirR;
    $('wallCheck').checked = ui.wall;
    $('channelMembraneCheck').checked = ui.channelMembrane;
    $('layerParticles').checked = ui.layers.particles;
    $('layerWater').checked = ui.layers.waterArrows;
    $('layerSolute').checked = ui.layers.soluteArrows;
    $('layerMembrane').checked = ui.layers.membrane;
  }

  function syncSceneVisibility() {
    const scene = ui.scene;
    const setEnabled = (id, on) => {
      const el = $(id);
      if (!el) return;
      el.disabled = !on;
      el.setAttribute('aria-disabled', String(!on));
      const group = el.closest('[data-scene-note]');
      if (group) group.classList.toggle('is-muted', !on);
    };
    setEnabled('radiusSlider', scene === 'cell');
    setEnabled('radiusNumber', scene === 'cell');
    setEnabled('volLSlider', scene === 'osmometer' || scene === 'chamber');
    setEnabled('volLNumber', scene === 'osmometer' || scene === 'chamber');
    setEnabled('volRSlider', scene !== 'channel');
    setEnabled('volRNumber', scene !== 'channel');
    setEnabled('tubeSlider', scene === 'osmometer');
    setEnabled('tubeNumber', scene === 'osmometer');
    setEnabled('kSlider', scene === 'cell' || scene === 'osmometer');
    setEnabled('kNumber', scene === 'cell' || scene === 'osmometer');
    setEnabled('lysisSlider', scene === 'cell' && !ui.wall);
    setEnabled('lysisNumber', scene === 'cell' && !ui.wall);
    setEnabled('wallCheck', scene === 'cell');
    setEnabled('reservoirCheck', scene === 'cell');
    setEnabled('channelLenSlider', scene === 'channel');
    setEnabled('channelLenNumber', scene === 'channel');
    setEnabled('channelMembraneCheck', scene === 'channel');
    document.querySelectorAll('[data-scene-hide]').forEach((el) => {
      el.hidden = (el.dataset.sceneHide || '').split(' ').includes(scene);
    });
  }

  /* ---------- Teilchen ---------- */

  function initCompartmentParticles(p) {
    // In Puffer-Näherung wird das Außenmedium nicht gezählt – die Teilchen
    // stehen für die Stoffmenge im inneren Kompartiment.
    const totalSolute = p.reservoirR ? p.nL0 : p.nL0 + p.nR0;
    const soluteCount = totalSolute > 0 ? 140 : 0;
    const split = totalSolute > 0 ? p.nL0 / totalSolute : 0.5;
    const waterCount = 190;
    const cfg = { nSolute: soluteCount, nWater: waterCount, split };
    const b = createParticles(rng, cfg);
    b.molPerSoluteParticle = amountPerParticle(totalSolute, soluteCount);
    // Zell-Szene: Wasserteilchen beziehen sich auf das Zellvolumen, das Bad ist dekorativ.
    b.volumePerWaterParticle = p.scene === 'cell' ? p.VL0 / 60 : (p.VL0 + p.VR0) / waterCount;
    return b;
  }

  function initFieldParticles(f) {
    const n = 150;
    const totalPerArea = fieldMass(f);                 // mol pro m² Kanalquerschnitt
    const leftFrac = f.c[0] / Math.max(f.c[0] + f.c[f.nodes - 1], 1e-12);
    const list = [];
    for (let i = 0; i < n; i++) {
      const leftSide = rng() < leftFrac;
      const lo = leftSide ? 0 : f.membraneIndex * f.dx;
      const hi = leftSide ? f.membraneIndex * f.dx : f.length;
      list.push({ x: lo + rng() * (hi - lo), y: rng(), type: 'solute', side: leftSide ? 0 : 1 });
    }
    return { list, molPerParticle: totalPerArea / n, perArea: true };
  }

  /* ---------- Physik pro Frame ---------- */

  function diffusion(p) {
    return diffusionFromRef(speciesByKey(p.speciesKey).D25, p.T);
  }

  function fieldDirection(f) {
    const g = interfaceConductance(diffusion(params), f.dx, Math.pow(10, ui.psLog), f.membrane);
    if (!f.membrane || g <= 0) return 'intern';
    const left = f.c[f.membraneIndex];
    const right = f.c[f.membraneIndex + 1];
    if (left - right > 1e-9) return 'rechts';
    if (right - left > 1e-9) return 'links';
    return 'null';
  }

  function compartmentDirection(p, s) {
    const snap = classify(s, p);
    if (snap.driving > 1) return 'rechts';
    if (snap.driving < -1) return 'links';
    return 'null';
  }

  function advance(modelSeconds) {
    if (modelSeconds <= 0) return 0;
    let advanced = 0;
    if (ui.scene === 'channel') {
      const steps = Math.max(1, Math.min(400, Math.round(modelSeconds / Math.max(field.dt, 1e-6))));
      for (let i = 0; i < steps; i++) stepField(field, diffusion(params), Math.pow(10, ui.psLog));
      advanced = steps * field.dt;
      if (ui.layers.particles && fieldParticles) {
        walkField(fieldParticles, rng, {
          D: diffusion(params),
          dt: Math.min(modelSeconds, MAX_PARTICLE_DT),
          length: field.length,
          dx: field.dx,
          membraneX: field.membrane ? field.membraneIndex * field.dx : null,
          gInterface: interfaceConductance(diffusion(params), field.dx, Math.pow(10, ui.psLog), field.membrane)
        });
      }
      pushFieldSample();
    } else {
      // Schrittweite wächst mit dem Zeitfaktor, bleibt aber im stabilen Bereich
      // (größte Zeitkonstante des Systems ≫ 0,2 s).
      const dt = Math.min(0.2, Math.max(DT_MODEL, modelSeconds / 500));
      let steps = Math.round(modelSeconds / dt);
      steps = Math.max(1, Math.min(MAX_STEPS_PER_FRAME, steps));
      for (let i = 0; i < steps; i++) st = stepModel(st, params, dt);
      const dtApplied = steps * dt;
      advanced = dtApplied;
      if (bag) {
        // Charakteristische Kammerbreite für den Random Walk (Darstellungsskalierung)
        const widthL = ui.scene === 'cell'
          ? 2 * Math.cbrt((3 * st.VL) / (4 * Math.PI))
          : Math.cbrt(st.VL);
        const widthR = ui.scene === 'cell'
          ? widthL * 3
          : Math.cbrt(st.VR);
        const particleDt = Math.min(dtApplied, MAX_PARTICLE_DT);
        walk(bag, rng, {
          dt: particleDt,
          D: diffusion(params),
          widthL, widthR,
          jitter: reducedMotion ? 0 : 0.018
        });
        crossSolute(bag, rng, {
          Ps: params.Ps, A: params.A, VL: st.VL, VR: st.VR,
          dt: particleDt, membrane: params.Ps > 0
        });
        crossWater(bag, rng, {
          Jw: info.waterFlux,
          dt: particleDt,
          volumePerParticle: bag.volumePerWaterParticle,
          exchange: reducedMotion ? 0 : 0.35
        });
      }
      pushCompartmentSample();
    }
    info = classify(st, params);
    return advanced;
  }

  function pushCompartmentSample() {
    if (st.t < nextSampleAt) return;
    nextSampleAt = st.t + sampleEvery;
    history.push({
      t: st.t,
      ratio: st.VL / params.V0L,
      oL: osmolPerM3To_mOsmPerL(osmolarity(st.nL, st.VL, params)),
      oR: osmolPerM3To_mOsmPerL(osmolarity(st.nR, st.VR, params))
    });
    if (history.length > HISTORY_MAX) {
      history = history.filter((_, i) => i % 2 === 0);
      sampleEvery *= 2;
    }
  }

  function pushFieldSample() {
    const oL = field.c[0];
    const oR = field.c[field.nodes - 1];
    const last = history[history.length - 1];
    if (last && field.t - last.t < Math.max(field.dt, 0.05)) return;
    history.push({
      t: field.t,
      ratio: fieldHomogeneity(field),   // Achse links zeigt dann „durchmischt in %“
      oL, oR
    });
    if (history.length > HISTORY_MAX) {
      history = history.filter((_, i) => i % 2 === 0);
    }
  }

  /* ---------- Rendering ---------- */

  function chartPayload() {
    return {
      history,
      reference,
      events: st.events,
      showVolume,
      showOsmo,
      leftLabel: ui.scene === 'channel' ? 'durchmischt in %' : 'V/V₀ in %'
    };
  }

  function drawFrame() {
    renderer.resize();
    renderer.draw({
      scene: ui.scene,
      ui,
      params,
      st,
      info,
      bag: ui.scene === 'channel' ? fieldParticles : bag,
      field
    });
  }

  /* ---------- Messwerte ---------- */

  function updateReadouts() {
    $('statusPill').textContent = statusOf();
    $('roTime').textContent = ui.scene === 'channel' ? fmtDuration(field ? field.t : 0) : fmtDuration(st.t);
    $('roFactor').textContent = effectiveFactor > 0
      ? `${fmtAuto(effectiveFactor, 1)}× Modellzeit/Realzeit (Regler ${fmt(ui.timeFactor, 0)}×)`
      : `Regler ${fmt(ui.timeFactor, 0)}× · noch kein Lauf`;
    $('roSpecies').textContent = speciesByKey(ui.speciesKey).label;
    $('roD').textContent = `${fmtAuto(diffusion(params), 2)} m²/s`;
    $('lpValue').textContent = `aktuell L_p = ${fmtAuto(params.Lp, 2)} m s⁻¹ Pa⁻¹`;
    $('psValue').textContent = params.Ps > 0
      ? `aktuell P_s = ${fmtAuto(params.Ps, 2)} m/s · Membran für diesen Stoff durchlässig`
      : 'P_s = 0 · Membran für diesen Stoff undurchlässig';

    if (ui.scene === 'channel') {
      hideBlock('block-osmose', true);
      hideBlock('block-diffusion', false);
      $('roHomog').textContent = fmt(100 * fieldHomogeneity(field), 1) + ' %';
      $('roRange').textContent = `${fmt(fieldRange(field), 0)} mol/m³`;
      $('roMass').textContent = `${fmt(fieldMass(field), 3)} mol/m²`;
      $('roCrossed').textContent = `${fmt(field ? field.crossed * mol_TO_nmol : 0, 2)} nmol/m²`;
      $('roFlux').textContent = field && field.membrane
        ? `${fmtAuto(interfaceConductance(diffusion(params), field.dx, Math.pow(10, ui.psLog), true) * (field.c[field.membraneIndex] - field.c[field.membraneIndex + 1]), 2)} mol m⁻² s⁻¹`
        : '— (keine Membran)';
    } else {
      hideBlock('block-osmose', false);
      hideBlock('block-diffusion', true);
      $('roOL').textContent = fmt(osmolPerM3To_mOsmPerL(info.osmolarityL), 1);
      $('roOR').textContent = fmt(osmolPerM3To_mOsmPerL(info.osmolarityR), 1);
      $('roTonic').textContent = info.tonicity;
      $('roPiL').textContent = fmt(info.osmoticL * Pa_TO_kPa, 1);
      $('roPiR').textContent = fmt(info.osmoticR * Pa_TO_kPa, 1);
      $('roSigmaDP').textContent = fmt(params.sigma * (info.osmolarityR - info.osmolarityL) * params.T * 8.314462618 * Pa_TO_kPa, 1);
      $('roDP').textContent = fmt((info.pressureR - info.pressureL) * Pa_TO_kPa, 1);
      $('roDriving').textContent = `${fmtAuto(info.driving * Pa_TO_kPa, 2)} kPa`;
      $('roTurgor').textContent = fmt(info.turgor * Pa_TO_MPa, 3);
      $('roPsi').textContent = `${fmt(info.waterPotentialCell * Pa_TO_MPa, 3)} / ${fmt(info.waterPotentialBath * Pa_TO_MPa, 3)} MPa`;
      $('roVL').textContent = `${fmtVol(st.VL)} (${fmt(info.volumeRatio * 100, 1)} %)`;
      $('roVR').textContent = params.reservoirR ? 'Puffer (konstant)' : fmtVol(st.VR);
      $('roNL').textContent = `${fmtAuto(st.nL * mol_TO_nmol, 2)} nmol`;
      $('roNR').textContent = params.reservoirR ? 'Puffer' : `${fmtAuto(st.nR * mol_TO_nmol, 2)} nmol`;
      $('roJw').textContent = fmtFlux(info.waterFlux);
      $('roJs').textContent = fmtAuto(info.soluteFlux * mol_TO_nmol, 3) + ' nmol/s';
      $('roCounter').textContent = fmt(info.requiredCounterPressure * Pa_TO_kPa, 1);
    }
    $('limits').replaceChildren(...limitItems());
    chart.update(chartPayload());
  }

  function hideBlock(id, hidden) { $(id).hidden = hidden; }

  function fmtVol(m3) {
    if (m3 * m3_TO_fL < 2000) return `${fmt(m3 * m3_TO_fL, 1)} fL`;
    if (m3 * m3_TO_uL < 2000) return `${fmt(m3 * m3_TO_uL, 2)} µL`;
    return `${fmt(m3 * m3_TO_mL, 2)} mL`;
  }

  function fmtFlux(m3s) {
    const a = Math.abs(m3s);
    const dir = m3s > 0 ? '→ außen' : m3s < 0 ? '→ innen' : 'kein Nettofluss';
    if (a * m3_TO_fL < 1000) return `${fmtAuto(a * m3_TO_fL, 2)} fL/s ${dir}`;
    return `${fmtAuto(a * m3_TO_uL, 3)} µL/s ${dir}`;
  }

  function statusOf() {
    if (info.lysed) return 'LYSIERT (irreversibel)';
    if (info.plasmolysed) return 'PLASMOLYSE';
    if (running) return 'LÄUFT';
    if (st.t > 0 && info.equilibrium) return 'GLEICHGEWICHT';
    if (st.t > 0) return 'PAUSIERT';
    return 'BEREIT';
  }

  function limitItems() {
    const items = [];
    if (info.rigid) items.push('Starre Kammern: kein Netto-Wasserfluss, der osmotische Gegendruck wird angezeigt.');
    if (st.VL <= EPS_V * 3) items.push('Modellgrenze: linkes Kompartiment nahezu leer – Volumenangabe unsinnig.');
    if (info.volumeRatio > 3) items.push('Volumen > 300 % des Ausgangsvolumens: außerhalb des kalibrierten Bereichs.');
    if (ui.scene === 'osmometer') {
      const h = params.tubeArea > 0 ? Math.max(0, (st.VL - params.V0L) / params.tubeArea) : 0;
      if (h > 2) items.push(`Säulenhöhe ${fmt(h, 2)} m – im Bild gequetscht dargestellt (skaliert).`);
    }
    if (ui.scene === 'channel') {
      items.push('Kanal-Szene: nur Solutdiffusion, Wasserbewegung und Volumenänderungen sind hier nicht enthalten.');
      if (!ui.channelMembrane) items.push('Keine Membran gesetzt – Vergleichszustand zur Membran-Szene.');
    }
    if (!items.length) items.push('Keine Modellgrenze im aktuellen Zustand erreicht.');
    return items.map((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      return li;
    });
  }

  function updateTasks() {
    const tasks = currentPreset ? currentPreset.tasks : [
      'Notiere eine Vorhersage, ändere einen Regler und beobachte die Messwerte.',
      'Vergleiche zwei Läufe über „Referenz“.',
      'Erkläre das Ergebnis mit σ·Δπ und ΔP.'
    ];
    const list = $('taskList');
    list.replaceChildren(...tasks.map((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      return li;
    }));
    const scaleNote = $('modelScaleNote');
    if (ui.scene === 'channel' && fieldParticles && fieldParticles.molPerParticle) {
      scaleNote.textContent = `Teilchenmaßstab (illustrativ): 1 Teilchen ≈ ${fmtAuto(fieldParticles.molPerParticle * 1e6, 2)} µmol pro m² Kanalquerschnitt.`;
    } else if (bag && bag.molPerSoluteParticle) {
      scaleNote.textContent = `Teilchenmaßstab (illustrativ): 1 Solutteilchen ≈ ${fmtAuto(bag.molPerSoluteParticle * mol_TO_nmol, 2)} nmol, 1 Wasserteilchen ≈ ${fmtVol(bag.volumePerWaterParticle)}.`;
    } else {
      scaleNote.textContent = 'Teilchenmaßstab (illustrativ): keine Solutteilchen – Osmolarität erscheint nur als Zahl.';
    }
  }

  /* ---------- Vorhersage ---------- */

  function checkPrediction() {
    const chosen = document.querySelector('input[name="prediction"]:checked');
    const out = $('predictionResult');
    if (!chosen) { out.textContent = 'Bitte zuerst eine Vorhersage auswählen.'; out.className = 'predict warn'; return; }
    const expected = predictionBaseline;
    const map = { innen: 'links', außen: 'rechts', keiner: 'null' };
    const userValue = map[chosen.value] || chosen.value;
    if (userValue === expected) {
      out.textContent = `Vorhersage passt zum Modell: Wasserfluss ${describe(expected)}.`;
      out.className = 'predict ok';
    } else {
      out.textContent = `Modell sagt ${describe(expected)}, deine Vorhersage war ${describe(userValue)}. Starte die Simulation und prüfe den Verlauf.`;
      out.className = 'predict no';
    }
  }

  function describe(v) {
    if (v === 'links') return 'von rechts nach innen';
    if (v === 'rechts') return 'von innen nach rechts (außen)';
    if (v === 'null') return 'kein Nettofluss';
    return 'nur innerhalb des Kompartiments';
  }

  /* ---------- Loop ---------- */

  let lastTs = 0;
  let accumulator = 0;
  let readoutCounter = 0;

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    let delta = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!Number.isFinite(delta) || delta < 0) delta = 0;
    delta = Math.min(delta, 0.25);          // Tab-Wechsel / lange Pausen begrenzen

    if (running) {
      accumulator += delta * ui.timeFactor;
      const chunk = Math.min(accumulator, ui.scene === 'channel' ? 4000 : 400);
      const advanced = advance(chunk);
      if (delta > 0) effectiveFactor = advanced / delta;
      accumulator = 0;
    }
    drawFrame();
    readoutCounter += delta;
    if (readoutCounter > 0.12) { readoutCounter = 0; updateReadouts(); }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => { renderer.resize(); drawFrame(); });
  document.addEventListener('visibilitychange', () => { lastTs = 0; accumulator = 0; });

  const hashPreset = (/preset=([\w-]+)/.exec(location.hash) || [])[1];
  const startKey = PRESETS.some((p) => p.key === hashPreset) ? hashPreset : PRESETS[0].key;
  presetSelect.value = startKey;
  loadPreset(startKey);
  window.addEventListener('hashchange', () => {
    const key = (/preset=([\w-]+)/.exec(location.hash) || [])[1];
    if (key && PRESETS.some((p) => p.key === key)) loadPreset(key);
  });
  requestAnimationFrame(frame);

  return { ui, get state() { return st; }, get params() { return params; }, rebuild, advance };
}
