import test from 'node:test';
import assert from 'node:assert/strict';
import { GIF_URL, toGifs } from '../supabase/functions/gif-search/gifs.ts';

const v = (url, width = 200, height = 150) => ({ url, width, height, size: 1 });

test('gif-search: KLIPY items become publishable GIFs, ads and foreign hosts dropped', () => {
  const gifs = toGifs([
    {
      id: 1, slug: 'ace', title: 'Ace', type: 'gif',
      file: {
        md: { gif: v('https://static.klipy.com/md.gif'), webp: v('https://static.klipy.com/md.webp', 320, 240) },
        sm: { gif: v('https://static1.klipy.com/sm.gif'), webp: v('https://static1.klipy.com/sm.webp', 100, 75) },
      },
    },
    { type: 'ad', content: '<div>pub</div>', width: 300, height: 250 },
    { slug: 'evil', file: { md: { gif: v('https://evil.example/x.gif') } } },
    { slug: 'small', file: { sm: { gif: v('https://static2.klipy.com/sm.gif') } } },
    { slug: 'zero', file: { md: { gif: v('https://static.klipy.com/z.gif', 0, 10) } } },
  ]);
  assert.deepEqual(gifs, [
    {
      slug: 'ace', title: 'Ace',
      preview: { url: 'https://static1.klipy.com/sm.webp', width: 100, height: 75 },
      url: 'https://static.klipy.com/md.webp', width: 320, height: 240,
    },
    {
      slug: 'small', title: '',
      preview: { url: 'https://static2.klipy.com/sm.gif', width: 200, height: 150 },
      url: 'https://static2.klipy.com/sm.gif', width: 200, height: 150,
    },
  ]);
  assert.deepEqual(toGifs(null), []);
  assert.equal(GIF_URL.test('https://static.klipy.com.evil.example/x.gif'), false);
  assert.equal(GIF_URL.test('https://static3.klipy.com/x.gif'), false);
});
