// `--primary-ink` (lib/theme.ts, BO + PWA) : la couleur du club écrite en texte sur blanc.
import test from 'node:test';
import assert from 'node:assert/strict';

const copies = {
  bo: await import('../src/lib/theme.ts'),
  pwa: await import('../pwa/src/lib/theme.ts'),
};

const hslToRgb = (h, s, l) => {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
};
const contrastOnWhite = (token) => {
  const [h, s, l] = token.replace(/%/g, '').split(' ').map(Number);
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = hslToRgb(h, s, l).map(lin);
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};

for (const [name, { clubThemeTokens, THEMED_TOKENS }] of Object.entries(copies)) {
  test(`${name} — le rouge du CAC reste inchangé`, () => {
    const t = clubThemeTokens({ primary: '#e51828' });
    assert.equal(t['--primary-ink'], t['--primary']);
  });

  test(`${name} — un jaune pâle est assombri à la même teinte, 4,5:1 sur blanc`, () => {
    const t = clubThemeTokens({ primary: '#ebeb66' });
    assert.equal(t['--primary'], '60 77% 66%');
    assert.equal(t['--primary-ink'], '60 77% 27%');
    assert.ok(contrastOnWhite(t['--primary-ink']) >= 4.5);
  });

  test(`${name} — toute couleur donne une encre lisible`, () => {
    for (const c of ['#ffffff', '#ffeb3b', '#4caf50', '#1e88e5', '#00e5ff', '#ff9800']) {
      assert.ok(contrastOnWhite(clubThemeTokens({ primary: c })['--primary-ink']) >= 4.5, c);
    }
  });

  test(`${name} — le token est retiré avec les autres`, () => {
    assert.ok(THEMED_TOKENS.includes('--primary-ink'));
  });
}
