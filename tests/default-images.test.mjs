// Images par défaut de l'inscription (brief ONBOARDING_IMAGES_DEFAUT, 07/12/2026) : galerie de photos,
// logo dessiné, reconnaissance par le nom de fichier.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const photos = await import('../src/lib/defaultHeroPhotos.ts');
const logo = await import('../src/lib/generatedLogo.ts');
const names = await import('../shared/defaultImages.mjs');
const publicDir = fileURLToPath(new URL('../public', import.meta.url));

/** `hsl(h s% l%)` → luminance relative WCAG. */
function luminance(css) {
  const [h, s, l] = css.match(/[\d.]+/g).map(Number);
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => { const k = (n + h / 30) % 12; return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [f(0), f(8), f(4)].map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

test('galerie : chaque photo et sa vignette existent, moins de 5 Mo ; tennis et padel', () => {
  assert.equal(photos.DEFAULT_PHOTOS.length, 10);
  assert.equal(new Set(photos.DEFAULT_PHOTOS.map(p => p.id)).size, 10);
  assert.deepEqual([...new Set(photos.DEFAULT_PHOTOS.map(p => p.sport))], ['tennis', 'padel']);
  for (const photo of photos.DEFAULT_PHOTOS) {
    for (const src of [photo.src, photo.thumb]) {
      const file = `${publicDir}${src}`;
      assert.ok(existsSync(file), src);
      assert.ok(statSync(file).size < 5 * 1024 * 1024, src);
      assert.match(src, /^\/default-photos\/[a-z0-9-]+\.(jpg|webp|png)$/);
    }
  }
});

test('galerie : choix d’office stable par club, selon le sport ; le sport du club d’abord', () => {
  const a = photos.defaultPhotoFor('62060421', ['Tennis']);
  assert.equal(photos.defaultPhotoFor('62060421', ['Tennis']).id, a.id, 'stable');
  assert.equal(a.sport, 'tennis');
  assert.equal(photos.defaultPhotoFor('62060421', ['Padel', 'Tennis']).sport, 'padel');
  assert.equal(photos.defaultPhotoFor('1', []).sport, 'tennis', 'sans sport : tennis');
  const seen = new Set(Array.from({ length: 40 }, (_, i) => photos.defaultPhotoFor(String(60000000 + i), ['Tennis']).id));
  assert.ok(seen.size > 1, 'les clubs ne reçoivent pas tous la même');
  assert.deepEqual(photos.galleryFor(['Padel']).slice(0, 4).map(p => p.sport), ['padel', 'padel', 'padel', 'padel']);
  assert.equal(photos.defaultPhotoById('../x'), null);
});

test('logo dessiné : initiales lisibles (≥ 4,5:1) sur la couleur, même claire', () => {
  for (const color of ['#c8102e', '#1f6f43', '#1d3f8f', '#e8c547', '#ffffff', '#000000']) {
    const { fill, ink } = logo.generatedLogoColors(color);
    assert.ok(ratio(fill, ink) >= 4.5, `${color} : ${ratio(fill, ink).toFixed(2)}`);
  }
});

test('logo dessiné : disque plein, texte centré, réduit s’il déborde', () => {
  const calls = [];
  const ctx = {
    set fillStyle(v) { calls.push(['fillStyle', v]); }, set font(v) { calls.push(['font', v]); },
    set textAlign(v) { calls.push(['textAlign', v]); }, set textBaseline(v) { calls.push(['textBaseline', v]); },
    beginPath() {}, arc: (...a) => calls.push(['arc', ...a]), fill: () => calls.push(['fill']), clearRect() {},
    // 100 px par caractère à 100 px de corps : « MTC » déborde à 512.
    measureText(text) { const px = Number(calls.filter(c => c[0] === 'font').at(-1)[1].match(/(\d+)px/)[1]); return { width: text.length * px }; },
    fillText: (...a) => calls.push(['fillText', ...a]),
  };
  logo.drawGeneratedLogo(ctx, 512, 'MTC', '#1f6f43');
  assert.deepEqual(calls.find(c => c[0] === 'arc'), ['arc', 256, 256, 256, 0, Math.PI * 2]);
  const fonts = calls.filter(c => c[0] === 'font').map(c => Number(c[1].match(/(\d+)px/)[1]));
  assert.equal(fonts.length, 2, 'réduit une fois');
  assert.ok(fonts[1] * 3 <= 512 * 0.7 + 3);
  const text = calls.find(c => c[0] === 'fillText');
  assert.equal(text[1], 'MTC'); assert.equal(text[2], 256);
});

test('noms reconnus : seulement les fichiers rangés par club-signup', () => {
  const base = 'https://x.supabase.co/storage/v1/object/public/content-images/c1/config/';
  assert.equal(names.isGeneratedLogo(`${base}1733580000000-logo-generated.png`), true);
  assert.equal(names.isGeneratedLogo(`${base}1733580000000-logo-generated.png?v=2`), true);
  assert.equal(names.isGeneratedLogo(`${base}1733580000000-logo.png`), false);
  assert.equal(names.isGeneratedLogo(`${base}logo/1733580000000-clean-1024.png`), false);
  assert.equal(names.isGeneratedLogo(undefined), false);
  assert.equal(names.isIllustrationPhoto(`${base}1733580000000-hero-illustration.jpg`), true);
  assert.equal(names.isIllustrationPhoto(`${base}1733580000000-hero-image.jpg`), false);
  assert.equal(names.isIllustrationPhoto('/default-photos/tennis-dur-1.jpg'), false);
});
