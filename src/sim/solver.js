/**
 * Numerik: fester Zeitschritt, Runge–Kutta 4. Ordnung.
 * Reine Berechnung – kein DOM, kein Rendering.
 */

/**
 * Ein RK4-Schritt für y' = f(y), autonomous (Parameter fix im Schritt).
 * @param {number[]} y Zustandsvektor
 * @param {(y:number[])=>number[]} f Ableitungsfunktion
 * @param {number} dt Zeitschritt in Sekunden
 */
export function rk4Step(y, f, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return y.slice();
  const k1 = f(y);
  const k2 = f(y.map((v, i) => v + 0.5 * dt * k1[i]));
  const k3 = f(y.map((v, i) => v + 0.5 * dt * k2[i]));
  const k4 = f(y.map((v, i) => v + dt * k3[i]));
  return y.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

/**
 * Stabilitätsgrenze für explizite FTCS-Diffusion:
 * r = D·dt/dx² ≤ 0.5. Zurückgegeben wird ein sicherer Schritt.
 */
export function ftcsStableDt(D, dx, safety = 0.45) {
  if (!(D > 0) || !(dx > 0)) return 0;
  return (safety * dx * dx) / D;
}
