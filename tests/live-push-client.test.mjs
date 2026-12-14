import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
const req = createRequire(new URL('../pwa/package.json', import.meta.url));
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/matches' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.localStorage = dom.window.localStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = req('react'), { act, createElement: h } = React;
const { createRoot } = req('react-dom/client');
const { MemoryRouter } = req('react-router-dom');
const { QueryClient, QueryClientProvider } = req('@tanstack/react-query');
const src = resolve(new URL('../pwa/src', import.meta.url).pathname);

function harness({ prefs = null, supported = true } = {}) {
  const calls = [];
  let follows = [];
  const push = {
    coursePushSupported: () => supported,
    syncPush: async () => prefs,
    enablePush: async (_club, _user, patch) => {
      calls.push(['enablePush', patch]);
      prefs = { courses: prefs?.courses ?? false, live: patch.live ?? prefs?.live ?? false };
      return prefs;
    },
    disablePushCategory: async (_club, _user, patch) => {
      calls.push(['disablePushCategory', patch]);
      prefs = { ...prefs, ...patch };
      return prefs;
    },
    onPushPreferences: () => () => {},
  };
  const supabase = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === 'live_my_follows') return { data: follows, error: null };
      if (name === 'live_follow') {
        follows = args.p_on ? [...follows, args.p_match] : follows.filter((id) => id !== args.p_match);
        return { data: args.p_on, error: null };
      }
      return { data: null, error: null };
    },
  };
  const cache = new Map();
  function load(file) {
    if (file.endsWith('.css')) return {};
    if (file.endsWith('/lib/supabase.ts')) return { supabase };
    if (file.endsWith('/lib/coursePush.ts')) return push;
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const require = (name) => {
      if (!name.startsWith('.')) return req(name);
      const path = resolve(dirname(file), name);
      return load([path, `${path}.ts`, `${path}.tsx`].find(existsSync));
    };
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(require, module, module.exports);
    return module.exports;
  }
  const live = load(resolve(src, 'components/live/LivePush.tsx'));
  live.useLiveFollowPrompt = load(resolve(src, 'hooks/useLiveFollowPrompt.ts')).useLiveFollowPrompt;
  return { calls, live };
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 15)); });
const buttons = () => [...document.querySelectorAll('button')];
const button = (text) => buttons().find((b) => b.textContent.includes(text));
async function click(text) {
  assert.ok(button(text), `button ${text}`);
  await act(async () => button(text).click());
  await flush();
}
async function mount(element) {
  const root = createRoot(document.getElementById('root'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await act(async () => root.render(h(QueryClientProvider, { client }, h(MemoryRouter, null, element))));
  await flush();
  return { close: () => act(async () => root.unmount()) };
}

test('follow button subscribes the device first, then toggles the match alerts', async () => {
  const { calls, live } = harness();
  const screen = await mount(h(live.LiveFollowButton, { clubId: 'club', userId: 'me', matchId: 'm1' }));
  try {
    await click('Fins de set + fil');
    assert.deepEqual(calls.filter(([n]) => n !== 'live_my_follows').map(([n]) => n), ['enablePush', 'live_follow']);
    assert.deepEqual(calls.find(([n]) => n === 'enablePush')[1], {}, 'following never changes the device preferences');
    assert.ok(button('Activé'));
    await click('Activé');
    assert.equal(calls.filter(([n]) => n === 'enablePush').length, 1);
    assert.equal(calls.at(-1)[1].p_on, false);
    assert.ok(button('Fins de set + fil'));
  } finally { await screen.close(); }
});

test('follow button always shows its label; its accessible name follows the state', async () => {
  const { live } = harness();
  const screen = await mount(h(live.LiveFollowButton, { clubId: 'club', userId: 'me', matchId: 'm1' }));
  try {
    assert.equal(buttons()[0].textContent, 'Fins de set + fil');
    assert.equal(buttons()[0].getAttribute('aria-label'), 'Recevoir les fins de set et le fil de ce match');
    await act(async () => buttons()[0].click()); await flush();
    assert.equal(buttons()[0].textContent, 'Activé');
    assert.equal(buttons()[0].getAttribute('aria-label'), 'Activé : ne plus recevoir les fins de set et le fil de ce match');
  } finally { await screen.close(); }
});

test('live header uses the short label « Suivre »', async () => {
  const { live } = harness();
  const screen = await mount(h(live.LiveFollowButton, { clubId: 'club', userId: 'me', matchId: 'm1', short: true }));
  try {
    assert.equal(buttons()[0].textContent, 'Suivre');
    assert.equal(buttons()[0].getAttribute('aria-label'), 'Recevoir les fins de set et le fil de ce match');
  } finally { await screen.close(); }
});

test('follow button reports each successful change (live page toast)', async () => {
  const { live } = harness();
  const changes = [];
  const screen = await mount(h(live.LiveFollowButton, {
    clubId: 'club', userId: 'me', matchId: 'm1', onChange: (on) => changes.push(on),
  }));
  try {
    await act(async () => buttons()[0].click()); await flush();
    await act(async () => buttons()[0].click()); await flush();
    assert.deepEqual(changes, [true, false]);
  } finally { await screen.close(); }
});

test('follow button is hidden where push is unsupported', async () => {
  const { live } = harness({ supported: false });
  const screen = await mount(h(live.LiveFollowButton, { clubId: 'club', userId: 'me', matchId: 'm1' }));
  try { assert.equal(buttons().length, 0); } finally { await screen.close(); }
});

test('live home banner: visitors are invited to log in, « Plus tard » is remembered', async () => {
  localStorage.clear();
  const { live } = harness();
  let screen = await mount(h(live.LivePushBanner, { clubId: 'club', userId: null, isMember: false }));
  try {
    assert.ok([...document.querySelectorAll('a')].some((a) => a.textContent === 'Se connecter'));
    await click('Plus tard');
    assert.doesNotMatch(document.body.textContent, /Se connecter/);
  } finally { await screen.close(); }
  screen = await mount(h(live.LivePushBanner, { clubId: 'club', userId: null, isMember: false }));
  try { assert.doesNotMatch(document.body.textContent, /Se connecter/); } finally { await screen.close(); }
});

test('live home banner: a member turns Live alerts on; nothing shows once they are on', async () => {
  localStorage.clear();
  const { calls, live } = harness({ prefs: { courses: true, live: false } });
  let screen = await mount(h(live.LivePushBanner, { clubId: 'club', userId: 'me', isMember: true }));
  try {
    await click('Activer');
    assert.deepEqual(calls.find(([n]) => n === 'enablePush')[1], { live: true });
    assert.match(document.body.textContent, /Alertes Live activées/);
  } finally { await screen.close(); }
  const on = harness({ prefs: { courses: false, live: true } });
  screen = await mount(h(on.live.LivePushBanner, { clubId: 'club', userId: 'me', isMember: true }));
  try { assert.equal(buttons().length, 0); } finally { await screen.close(); }
});

test('profile switch is disabled where push is unsupported', async () => {
  const { live } = harness({ supported: false });
  const screen = await mount(h(live.LivePushSettings, { clubId: 'club', userId: 'me' }));
  try {
    assert.equal(document.querySelector('[role="switch"]').disabled, true);
    assert.match(document.body.textContent, /Fins de set \+ fil/, 'the per-match follow is explained even when Live is off');
  } finally { await screen.close(); }
});

test('profile switch turns Live alerts on and off without unsubscribing the device', async () => {
  const { calls, live } = harness({ prefs: { courses: true, live: false } });
  const screen = await mount(h(live.LivePushSettings, { clubId: 'club', userId: 'me' }));
  try {
    const toggle = async () => {
      const row = document.querySelector('[role="switch"]');
      await act(async () => row.click());
      await flush();
      return document.querySelector('[role="switch"]').getAttribute('aria-checked');
    };
    assert.equal(document.querySelector('[role="switch"]').getAttribute('aria-label'), 'Live');
    assert.match(document.body.textContent, /Début des matchs du club\./);
    assert.match(document.body.textContent, /touchez « Fins de set \+ fil » sur la carte du match\./);
    assert.equal(await toggle(), 'true');
    assert.equal(await toggle(), 'false');
    assert.deepEqual(calls.map(([n, a]) => [n, a]), [['enablePush', { live: true }], ['disablePushCategory', { live: false }]]);
  } finally { await screen.close(); }
});

function promptScreen(live, props = {}) {
  function Page() {
    const prompt = live.useLiveFollowPrompt('club', 'me', props.matchId ?? 'm1', props.enabled ?? true);
    const [focus, setFocus] = React.useState(false);
    return h('div', null,
      !prompt.visible && h(live.LiveFollowButton, { clubId: 'club', userId: 'me', matchId: props.matchId ?? 'm1', autoFocus: focus }),
      prompt.visible && h(live.LiveFollowPrompt, {
        clubId: 'club', userId: 'me', matchId: props.matchId ?? 'm1',
        onDecline: () => { setFocus(true); prompt.decline(); },
        onChange: () => setFocus(true),
      }));
  }
  return mount(h(Page));
}

test('follow prompt: « Activer » follows the match once, then gives way to the header button', async () => {
  localStorage.clear();
  const { calls, live } = harness();
  const screen = await promptScreen(live);
  try {
    assert.match(document.body.textContent, /Suivre ce match jusqu’au bout \?/);
    assert.ok(!button('Fins de set + fil'), 'the header button is hidden while the card shows');
    assert.equal(calls.filter(([n]) => n === 'enablePush').length, 0, 'no permission asked before the click');
    await click('Activer');
    assert.deepEqual(calls.filter(([n]) => n !== 'live_my_follows').map(([n]) => n), ['enablePush', 'live_follow']);
    assert.doesNotMatch(document.body.textContent, /jusqu’au bout/);
    assert.equal(document.activeElement, button('Activé'), 'focus moves to the button that replaces the card');
  } finally { await screen.close(); }
});

test('follow prompt: never claims the start alert was received', async () => {
  localStorage.clear();
  const screen = await promptScreen(harness({ prefs: { courses: false, live: true } }).live);
  try {
    assert.doesNotMatch(document.body.textContent, /prévenu du début|aussi/);
    assert.match(document.body.textContent, /Activez pour recevoir chaque fin de set, la fin du match et les commentaires du fil\./);
  } finally { await screen.close(); }
});

test('follow prompt: « Non merci » hides it for the match; after two refusals it never comes back', async () => {
  localStorage.clear();
  const { live } = harness();
  for (const matchId of ['m1', 'm2']) {
    const screen = await promptScreen(live, { matchId });
    try {
      await click('Non merci');
      assert.doesNotMatch(document.body.textContent, /jusqu’au bout/);
      assert.equal(document.activeElement, button('Fins de set + fil'));
    } finally { await screen.close(); }
  }
  let screen = await promptScreen(live, { matchId: 'm1' });
  try { assert.doesNotMatch(document.body.textContent, /jusqu’au bout/); } finally { await screen.close(); }
  screen = await promptScreen(live, { matchId: 'm3' });
  try { assert.doesNotMatch(document.body.textContent, /jusqu’au bout/); } finally { await screen.close(); }
});

test('follow prompt: one refusal of the same match twice counts once', async () => {
  localStorage.clear();
  const { live } = harness();
  localStorage.setItem('live-follow-prompt:me:m1', '1');
  localStorage.setItem('live-follow-prompt:me', '1');
  const screen = await promptScreen(live, { matchId: 'm2' });
  try { assert.match(document.body.textContent, /jusqu’au bout/); } finally { await screen.close(); }
});

test('follow prompt: absent when not allowed, unsupported or already followed', async () => {
  localStorage.clear();
  let screen = await promptScreen(harness().live, { enabled: false });
  try { assert.doesNotMatch(document.body.textContent, /jusqu’au bout/); } finally { await screen.close(); }
  screen = await promptScreen(harness({ supported: false }).live);
  try { assert.doesNotMatch(document.body.textContent, /jusqu’au bout/); } finally { await screen.close(); }
  const followed = harness();
  const screen2 = await mount(h(followed.live.LiveFollowButton, { clubId: 'club', userId: 'me', matchId: 'm1' }));
  await click('Fins de set + fil');
  await screen2.close();
  screen = await promptScreen(followed.live);
  try { assert.doesNotMatch(document.body.textContent, /jusqu’au bout/); } finally { await screen.close(); }
});
