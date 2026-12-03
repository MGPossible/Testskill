/**
 * Versuchspresets. Jedes Preset setzt alle Eingaben synchron und benennt,
 * was verändert wird. Die zugehörigen Aufgaben stehen im Didaktikpanel.
 */

import { c2K } from './constants.js';
import { speciesByKey, osmoticFactor } from './species.js';

export const BASE_UI = {
  scene: 'cell',           // 'channel' | 'osmometer' | 'cell' | 'chamber'
  speciesKey: 'nacl',
  tempC: 25,
  sigma: 1.0,
  psLog: -9,               // log10 P_s  [m/s]
  lpLog: -12,              // log10 L_p  [m s⁻¹ Pa⁻¹]
  cLeft: 154,              // mmol/L (Analyse-Konzentration des Soluts)
  cRight: 154,             // mmol/L
  fixLeft: 0,              // mOsm/L undurchlässige Osmole innen (σ = 1)
  fixRight: 0,             // mOsm/L undurchlässige Osmole außen
  radiusUm: 2.78,          // Zellradius (Kugeläquivalent)
  volL_mL: 5,              // Volumen links/innen bei Osmometer und Kammer
  volR_mL: 20,             // Volumen rechts/außen
  reservoirR: true,        // Außenmedium = großer Puffer
  wall: false,             // Zellwand (Pflanzenzelle)
  kMPa: 0.2,               // Elastizitätsmodul-Parameter K in MPa
  lysisFactor: 1.5,        // Lyse-Schwelle (V/V₀), tierische Zelle
  tubeAreaMm2: 3,          // Querschnitt des Osmometerrohrs
  channelLengthCm: 5,      // Kanallänge Diffusionsszene
  channelMembrane: false,  // Membran im Kanal
  timeFactor: 1,
  seed: 20260,
  layers: { particles: true, waterArrows: true, soluteArrows: true, profile: true, membrane: true }
};

/** Kugeläquivalent: Volumen und Membranfläche aus dem Radius. */
export function sphereFromRadius(radiusUm) {
  const r = Math.max(radiusUm, 0.5) * 1e-6;
  return { r, volume: (4 / 3) * Math.PI * r ** 3, area: 4 * Math.PI * r * r };
}

/**
 * Rechenparameter aus der Benutzereingabe. Alle Umrechnungen passieren hier,
 * nie in einer UI-Komponente.
 */
export function modelParams(ui) {
  const sp = speciesByKey(ui.speciesKey);
  const T = c2K(ui.tempC);
  const Ps = Math.pow(10, ui.psLog);
  const Lp = Math.pow(10, ui.lpLog);
  const cL = Math.max(0, ui.cLeft) * 1;      // mmol/L ≡ mol/m³
  const cR = Math.max(0, ui.cRight) * 1;

  let VL0, VR0, A, complianceL, complianceR, tubeArea = 0, V0L, V0R, reservoirR;

  if (ui.scene === 'cell') {
    const s = sphereFromRadius(ui.radiusUm);
    VL0 = s.volume; V0L = s.volume; A = s.area;
    VR0 = ui.reservoirR ? 1e-3 : ui.volR_mL * 1e-6;
    V0R = VR0;
    complianceL = ui.wall
      ? { kind: 'wall', K: ui.kMPa * 1e6 }
      : { kind: 'elastic', K: ui.kMPa * 1e6 };
    complianceR = { kind: 'ambient', K: 0 };
    reservoirR = ui.reservoirR;
  } else if (ui.scene === 'osmometer') {
    VL0 = ui.volL_mL * 1e-6; V0L = VL0;
    const s = sphereFromRadius(Math.cbrt((3 * VL0) / (4 * Math.PI)) * 1e6);
    A = s.area;
    VR0 = ui.volR_mL * 1e-6; V0R = VR0;
    complianceL = { kind: 'elastic', K: ui.kMPa * 1e6 };
    complianceR = { kind: 'ambient', K: 0 };
    tubeArea = ui.tubeAreaMm2 * 1e-6;
    reservoirR = false;
  } else if (ui.scene === 'chamber') { // starre Kammern
    VL0 = ui.volL_mL * 1e-6; V0L = VL0;
    VR0 = ui.volR_mL * 1e-6; V0R = VR0;
    A = 1e-4;                            // 1 cm² Membranfläche (Geometrieangabe)
    complianceL = { kind: 'rigid', K: 0 };
    complianceR = { kind: 'rigid', K: 0 };
    reservoirR = false;
  } else {
    // 'channel': Feld-Szene, Kompartimentsmodell wird hier nicht verwendet.
    VL0 = 1e-6; V0L = 1e-6; VR0 = 1e-6; V0R = 1e-6;
    A = 1e-4;
    complianceL = { kind: 'ambient', K: 0 };
    complianceR = { kind: 'ambient', K: 0 };
    reservoirR = false;
  }

  return {
    speciesKey: ui.speciesKey,
    sigma: ui.sigma,
    Ps, Lp, A, T,
    scene: ui.scene,
    VL0, VR0, V0L, V0R,
    nL0: cL * VL0,
    nR0: cR * VR0,
    nFixL: Math.max(0, ui.fixLeft) * VL0,     // mOsm/L ≡ osmol/m³
    nFixR: ui.reservoirR ? Math.max(0, ui.fixRight) * 1e-3 : Math.max(0, ui.fixRight) * VR0,
    complianceL, complianceR, tubeArea,
    reservoirR,
    lysisFactor: ui.wall ? 0 : ui.lysisFactor,
    wall: ui.wall,
    osmoticFactor: osmoticFactor(sp),
    speciesLabel: sp.label
  };
}

export const PRESETS = [
  {
    key: 'kanal-diffusion',
    label: '1 · Saccharose diffundiert in Wasser',
    short: 'Ohne Membran: ein Konzentrationsgefälle gleicht sich über Zeit aus.',
    scene: 'channel',
    ui: {
      ...BASE_UI, scene: 'channel', speciesKey: 'saccharose', sigma: 1, psLog: -9,
      cLeft: 200, cRight: 0, channelLengthCm: 5, channelMembrane: false,
      timeFactor: 20000, layers: { ...BASE_UI.layers, profile: true }
    },
    tasks: [
      'Schätze: Wie lange dauert es, bis der Kanal durchmischt ist?',
      'Halbiere die Kanallänge und vergleiche die Mischzeit – sie wächst mit L².',
      'Erhöhe die Temperatur und begründe die Änderung über die Viskosität.'
    ]
  },
  {
    key: 'kanal-membran',
    label: '2 · Ethanol durch die Biomembran',
    short: 'Permeabler Stoff: Solut diffundiert, Wasser folgt kaum (σ ≈ 0,15).',
    scene: 'channel',
    ui: {
      ...BASE_UI, scene: 'channel', speciesKey: 'ethanol', sigma: 0.15, psLog: -6,
      cLeft: 150, cRight: 0, channelLengthCm: 2, channelMembrane: true,
      timeFactor: 6000
    },
    tasks: [
      'Vergleiche die Durchmischung mit und ohne Membran (Membran-Schalter im Kanal).',
      'Setze P_s um zwei Zehnerpotenzen kleiner – was passiert mit der Grenzschicht?',
      'Welcher Stoff wäre ein „ineffektiver Osmol“? Begründe mit σ.'
    ]
  },
  {
    key: 'osmometer',
    label: '3 · Dialyse-Osmometer (Saccharose)',
    short: 'Undurchlässiger Stoff: Wasser strömt in den Sack, Säule steigt.',
    scene: 'osmometer',
    ui: {
      ...BASE_UI, scene: 'osmometer', speciesKey: 'saccharose', sigma: 1, psLog: -12,
      lpLog: -12, cLeft: 500, cRight: 0, volL_mL: 5, volR_mL: 20,
      kMPa: 2, tubeAreaMm2: 3, timeFactor: 60
    },
    tasks: [
      'Beobachte Säulenhöhe und Volumen: Wann hört der Anstieg auf?',
      'Erhöhe c rechts auf 100 mmol/L – die Triebkraft sinkt messbar.',
      'Warum steigt die Säule nicht 100 m hoch? (Elastizität des Sacks)'
    ]
  },
  {
    key: 'starre-kammer',
    label: '4 · Osmose in starrer Kammer',
    short: 'Kein Volumenänderung möglich: es baut sich Gegendruck auf.',
    scene: 'chamber',
    ui: {
      ...BASE_UI, scene: 'chamber', speciesKey: 'saccharose', sigma: 1, psLog: -12,
      lpLog: -12, cLeft: 300, cRight: 0, volL_mL: 10, volR_mL: 10, timeFactor: 10
    },
    tasks: [
      'Warum ändert sich das Volumen kaum, der Druck aber schon?',
      'Lies den theoretischen Gegendruck ab – er entspricht σ·Δπ.',
      'Tausche Saccharose gegen O₂: kein osmotischer Druck mehr.'
    ]
  },
  {
    key: 'ery-hypotonisch',
    label: '5 · Erythrozyt in hypotonischer Lösung',
    short: 'Wasser strömt ein, die Zelle schwillt und lytiert.',
    scene: 'cell',
    ui: {
      ...BASE_UI, scene: 'cell', speciesKey: 'nacl', sigma: 1, psLog: -9, lpLog: -12,
      cLeft: 154, cRight: 40, radiusUm: 2.78, wall: false, kMPa: 0.2,
      lysisFactor: 1.5, reservoirR: true, timeFactor: 3
    },
    tasks: [
      'Notiere deine Vorhersage zum Wasserfluss, bevor du startest.',
      'Erhöhe c_right schrittweise: ab wann bleibt die Zelle intakt?',
      'Vergleiche mit dem Referenzlauf (Button „Referenz“) bei 154 mmol/L.'
    ]
  },
  {
    key: 'ery-hypertonisch',
    label: '6 · Erythrozyt in hypertonischer Lösung',
    short: 'Wasser strömt aus: die Zelle schrumpft (Krenation).',
    scene: 'cell',
    ui: {
      ...BASE_UI, scene: 'cell', speciesKey: 'nacl', sigma: 1, lpLog: -12,
      cLeft: 154, cRight: 320, radiusUm: 2.78, wall: false, kMPa: 0.2,
      reservoirR: true, timeFactor: 3
    },
    tasks: [
      'Warum schrumpft die Zelle, obwohl NaCl kaum permeabel ist?',
      'Setze σ auf 0 – die osmotische Triebkraft verschwindet.',
      'Wie ändert sich die innere Osmolarität während des Wasserverlusts?'
    ]
  },
  {
    key: 'pflanze-plasmolyse',
    label: '7 · Pflanzenzelle: Plasmolyse und Turgor',
    short: 'Zellwand begrenzt die Ausdehnung; hypertonic → Plasmolyse.',
    scene: 'cell',
    ui: {
      ...BASE_UI, scene: 'cell', speciesKey: 'saccharose', sigma: 1, psLog: -12,
      lpLog: -11, cLeft: 200, cRight: 400, radiusUm: 6, wall: true, kMPa: 5,
      reservoirR: true, timeFactor: 1
    },
    tasks: [
      'Beobachte Protoplast und Wand: der Spalt ist die Plasmolyse.',
      'Senke c_right auf 50 mmol/L → Turgor steigt, Zelle wird prall.',
      'Rechne das Wasserpotential Ψ = P_turgor − π nach (Einheiten: MPa).'
    ]
  },
  {
    key: 'aquaporin',
    label: '8 · Aquaporine vs. Lipid-Doppelschicht',
    short: 'Gleiche Osmose, zehnfache Wasserpermeabilität – Zeitvergleich.',
    scene: 'cell',
    ui: {
      ...BASE_UI, scene: 'cell', speciesKey: 'nacl', sigma: 1, lpLog: -11,
      cLeft: 154, cRight: 60, radiusUm: 2.78, wall: false, kMPa: 0.2,
      reservoirR: true, timeFactor: 3
    },
    tasks: [
      'Starte, klicke „Referenz“ und setze L_p um eine Zehnerpotenz kleiner.',
      'Vergleiche die Kurven: Was ändert sich am Gleichgewicht, was an der Zeit?',
      'Warum bleibt die Gleichgewichtslage gleich? (L_p ist kinetisch, nicht thermodynamisch)'
    ]
  },
  {
    key: 'perm-solut',
    label: '9 · Penetranter Solut: Harnstoff löst die Zelle',
    short: 'Undurchlässige Osmole innen, Harnstoff außen: Wasser strömt ein, der Solut folgt – die Zelle lytiert.',
    scene: 'cell',
    ui: {
      ...BASE_UI, scene: 'cell', speciesKey: 'harnstoff', sigma: 0.6, psLog: -6,
      lpLog: -12, cLeft: 0, cRight: 300, fixLeft: 286, fixRight: 0,
      radiusUm: 2.78, wall: false, kMPa: 0.2,
      reservoirR: true, timeFactor: 60, lysisFactor: 1.5
    },
    tasks: [
      'Vergleiche die wirksamen Osmolaritäten: innen 286 mOsm/L, außen σ·300 = 180 mOsm/L.',
      'Harnstoff wandert ins Zellinnere – warum steigt die Osmolarität dort weiter an?',
      'Setze „Undurchlässige Osmole innen“ auf 0: ohne innere Osmole bleibt die Triebkraft weg.'
    ]
  }
];

export function presetByKey(key) {
  return PRESETS.find((p) => p.key === key) || PRESETS[0];
}
