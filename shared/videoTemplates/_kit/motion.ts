// Easings et courbes d'animation partagés par les modèles vidéo (fonctions pures de T).

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const Easing = {
  easeOutCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: (t: number) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeInQuad: (t: number) => t * t,
};
export const M = {
  enter: (T: number, s: number, d = 0.6) => Easing.easeOutCubic(clamp((T - s) / d, 0, 1)),
  pop: (T: number, s: number, d = 0.5) => Easing.easeOutBack(clamp((T - s) / d, 0, 1)),
  draw: (T: number, s: number, d = 0.6) => Easing.easeInOutCubic(clamp((T - s) / d, 0, 1)),
};
export const decay = (T: number, t0: number, rate: number) => (T < t0 ? 0 : Math.exp(-(T - t0) * rate));
