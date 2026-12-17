const { test, expect } = require('@playwright/test');
const vm = require('node:vm');

// the game's scripts (js/*.js, in load order): the player is in js/media.js
const html = require('./support/source').gameSource();
const player = html.slice(html.indexOf('const SONGS='), html.indexOf('// nothing plays while the tab is hidden'));

// Run the shipping player with a controlled clock and transport. No audio hardware or live network is needed.
function setup(music, fetch) {
  const frames = [];
  const timers = new Map();
  const ctx = vm.createContext({
    save: { music }, fetch, performance: { now: () => 0 }, location: { protocol: 'https:' },
    matchMedia: () => ({ matches: false }), addEventListener() {}, setInterval() {},
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    AbortController, isTouch: true, tabIdle: false, howOpen: false, state: 'LOAD', WANTED: { lvl: 0 }, ev: null, toast() {},
    AC: { state: 'running', currentTime: 0, createGain: () => ({ gain: {}, connect() {} }),
      decodeAudioData() { frames.push('decode'); } }, night: 0, lerp: () => 18000
  });
  vm.runInContext(player, ctx);
  return { run: code => vm.runInContext(code, ctx), timers, frames };
}

test('saved Music Off defers downloads and race predecode until enabled', () => {
  const urls = [];
  const { run, frames } = setup(false, url => { urls.push(url); return new Promise(() => {}); });
  run('musicInit(); musicTick()');
  expect(urls).toEqual([]);
  run('state="INTRO"; SONGS.race.st="fetched"; SONGS.race.bytes=new ArrayBuffer(4); musicTick()');
  expect(frames).toEqual([]);
  run('save.music=true; state="WARDROBE"; musicTick()');
  expect(urls).toContain('audio/showroom.mp3');
});

test('a stalled whole-response audio download times out and enters retry', async () => {
  const { run, timers } = setup(false, (url, { signal }) => Promise.resolve({
    ok: true, body: null, arrayBuffer: () => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    })
  }));
  run('songFetch("chase")');
  await new Promise(resolve => setImmediate(resolve));
  expect(timers.size).toBe(1);
  const [[expire, delay]] = timers;
  expect(delay).toBeGreaterThan(12000);
  expire();
  await new Promise(resolve => setImmediate(resolve));
  expect(run('[SONGS.chase.st,SONGS.chase.err,SONGS.chase.retryAt]')).toEqual(['failed','timeout',3000]);
});

// The opening cue (16 s) outlasts the 7.6 s flyover: it plays to its end in the Wardrobe room, skipped flyover or not,
// and the garage music follows it. The garage song is fetched while the cue plays, so it's ready to take over.
test('the opening cue plays on into the Wardrobe room until it ends, then the garage music follows', () => {
  const urls = [];
  const { run } = setup(true, url => { urls.push(url); return new Promise(() => {}); });
  run('musicInit(); state="ARRIVAL"; var arrivalSince=0; musicTick()');
  expect(urls).toContain('audio/reveal.mp3');
  expect(urls, 'the garage song loads while the cue plays').toContain('audio/showroom.mp3');
  run('state="WARDROBE"; SONGS.reveal.p={until:16.4}; AC.currentTime=8');
  expect(run('musicWant()[0]'), 'in the Wardrobe room, mid-cue').toBe('reveal');
  expect(run('AC.currentTime=16.3; musicWant()[0]'), 'the cue has a moment left: the garage music takes over').toBe('lounge');
  expect(run('AC.currentTime=10; SONGS.reveal.p.end=11; musicWant()[0]'), 'a cue already fading out').toBe('lounge');
  expect(run('delete SONGS.reveal.p.end; state="ARRIVAL"; howOpen=true; musicWant()[0]'), 'How to play, mid-cue').toBe('reveal');
  expect(run('AC.currentTime=16.3; musicWant()[0]'), 'How to play after the cue: the garage music').toBe('lounge');
  expect(run('howOpen=false; AC.currentTime=10; state="DRIVE"; musicWant()[0]'), 'driving off ends the cue').toBe('coast');
  expect(run('state="WARDROBE"; SONGS.reveal.p=null; musicWant()[0]'), 'no cue (reduced motion)').toBe('lounge');
});

// The road song is next after the Wardrobe room. While the opening cue still plays there, it loads and decodes too, so
// driving off mid-cue starts it at once. It used to load only once the car was moving: on a computer the composed
// backup filled the wait and the cruise song then faded in over it, two songs at once.
test('the cruise song is ready before you drive off, even while the opening cue still plays', async () => {
  const urls = [];
  const { run } = setup(true, url => { urls.push(url); return Promise.resolve({ ok: true, body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); });
  run('musicInit(); state="WARDROBE"; SONGS.reveal.p={until:16.4,bus:{gain:{setTargetAtTime(){}}},tone:{frequency:{setTargetAtTime(){}}},srcs:[]}; AC.currentTime=8');
  expect(run('musicWant()[0]')).toBe('reveal');
  run('musicTick()');
  expect(urls, 'the cruise song loads in the Wardrobe room').toContain('audio/cruise.mp3');
  await new Promise(r => setTimeout(r, 0));
  run('musicTick()');
  expect(run('SONGS.coast.st'), 'and is decoded there, ready to play').toBe('decoding');
  run('SONGS.coast.st="ready"; SONGS.coast.buf={}; AC.currentTime=60; SONGS.reveal.p=null; musicTick()');
  expect(run('SONGS.coast.buf'), 'not freed while it waits').not.toBeNull();
});

test('intro skips and changes of wanted or race state select the right recording', () => {
  const { run } = setup(false, () => new Promise(() => {}));
  run('save.music=true; state="ARRIVAL"; let arrivalSince=0');
  expect(run('musicWant()[0]')).toBe('reveal');
  run('matchMedia=()=>({matches:true})');
  expect(run('musicWant()[0]')).toBeNull();
  expect(run('state="WARDROBE"; musicWant()[0]')).toBe('lounge');
  expect(run('state="DRIVE"; musicWant()[0]')).toBe('coast');
  expect(run('WANTED.lvl=2; musicWant()[0]')).toBe('chase');
  expect(run('state="PAUSE"; musicWant()')).toEqual(['chase', 0.5]);
  expect(run('state="DRIVE"; WANTED.lvl=0; musicWant()[0]')).toBe('coast');
  expect(run('ev={}; musicWant()[0]')).toBe('race');
  expect(run('ev=null; musicWant()[0]')).toBe('coast');
});

// A laptop whose connection dropped or changed while the cruise song downloaded (ERR_INTERNET_DISCONNECTED, then
// ERR_NETWORK_CHANGED, 17 Dec 2026): the song failed, its retries failed too, and a changed network doesn't always fire
// "online". Driving off wanted it again, but it waited for its timer (and on main, after three retries, for good)
test('a failed song is tried again as soon as a state wants it anew, not only on its timer', () => {
  const urls = [];
  const { run } = setup(true, url => { urls.push(url); return new Promise(() => {}); });
  run('musicInit(); state="GARAGE"; musicTick()');
  // the cruise song failed a while ago; its next try is a minute away
  run('Object.assign(SONGS.coast,{st:"failed",err:"network",tries:4,retryAt:60000})');
  urls.length = 0;
  run('state="WARDROBE"; musicTick()');   // still the garage song: no need to try the cruise song yet
  expect(urls).toEqual([]);
  run('state="DRIVE"; musicTick()');      // out on the road: the cruise song is wanted again
  expect(urls).toEqual(['audio/cruise.mp3']);
  expect(run('SONGS.coast.st')).toBe('loading');
});
