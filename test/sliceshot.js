// The new game's first playable (src/74-showstage.js, 75-showhud.js, 76-showplay.js) end to end in the real build:
// menu -> "Play (new)" -> song picker -> a whole short song played by a bot -> results, at laptop and phone size.
//   python3 build.py && NODE_PATH=$(npm root -g) node test/sliceshot.js <outdir> [tap,fail,picker,mic]
//   env: SIZES=1280x665,390x844   SONG=lib-drill-gcd   DIFF=normal   TIER=medium (software GL is slow: allow minutes)
// tap  the bot taps each target on the first frame after its beat (stamped at most 30 ms late, so a stalled headless
//      frame does not decide the grade) and fires the Encore when it is ready. Frames: menu, picker, count-in, mid-song,
//      a combo, the Encore offer, the Encore, the results. Fails on any page error, a miss-heavy run, or a missing HUD piece.
// fail a player who stops after four bars: the slump on stage, the TRY AGAIN sheet (must fit); one stray tap keeps the combo.
// picker  the song picker at 844x390 (a phone held sideways).
// mic  Chromium's fake mic; the synthetic guitar from test/hear/synth.js is injected into the mic chain on the audio clock,
//      one strum per target. Checks that Hear's fast onsets grade the strums and that chords lock.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = process.argv[2] || '/tmp/sliceshot'; fs.mkdirSync(out, { recursive: true });
const what = (process.argv[3] || 'tap').split(',');
const SIZES = (process.env.SIZES || '1280x665,390x844').split(',').map(s => s.split('x').map(Number));
const SONG = process.env.SONG || 'lib-drill-gcd', DIFF = process.env.DIFF || 'normal', TIER = process.env.TIER || 'medium';
const PAGE = 'file://' + path.join(__dirname, '../dist/strum-jam.html');
let fails = 0; const check = (ok, msg, d) => { if (!ok) fails++; console.log((ok ? '  ok    ' : '  FAIL  ') + msg + (d != null ? '  [' + d + ']' : '')); };

// in the page: record events, and (tap) play every target from inside the host's frame. skill: good | idle | mash
const BOT = `((mode, skill) => { const S = window.__sl = { ev: [], n: {}, combo: 0, enc: false, encReady: false, done: false, grades: {}, words: [] };
  ShowHost.on(e => { S.n[e.type] = (S.n[e.type] || 0) + 1; if (e.type === 'hit') S.grades[e.grade] = (S.grades[e.grade] || 0) + 1; if (e.type === 'combo' && (e.n === 10 || e.n === 20 || e.n === 50)) { S.combo = e.n; S.comboAt = e.beat; }
    if (e.type === 'encoreReady') { S.encReady = true; S.readyAt = e.beat; S.offers = (S.offers || 0) + 1; } if (e.type === 'encoreExpire') S.encReady = false; if (e.type === 'levelUp') (S.levels = S.levels || []).push([e.level, +e.beat.toFixed(1)]);
    if (e.type === 'encoreStart') { S.enc = true; S.encReady = false; } if (e.type === 'encoreEnd') S.enc = false; if (e.type === 'finish') { S.done = true; S.result = e.result; } });
  if (mode !== 'tap') return;
  let i = 0, mash = -9; const T = ShowHost.track, f0 = ShowHost.frame;
  ShowHost.frame = function(){ if (ShowHost.run && !ShowPlay.paused) { const now = AudioEngine.now(), b = ShowHost.beat(now);
      while (i < T.targets.length && T.targets[i].beat <= b) { const t = T.targets[i++]; if (t.kind !== 'rest' && (skill === 'good' || (S.until && t.beat < S.until))) ShowPlay.tap(t.dir === 'U' ? 'U' : 'D', Math.min(now, ShowHost.timeOf(t.beat) + 0.03)); }
      if (skill === 'mash' && b > 0 && b - mash > 0.21) { mash = b; ShowPlay.tap(undefined, now); }
      if (S.encReady && S.allowEnc) { S.encReady = false; ShowPlay.encore(); S.encAt = b; } }
    f0.call(ShowHost);
    // a capture: the test names a moment, the page stops the audio clock on it, the test shoots and lets it run again
    if (S.want && !S.frozen && ShowHost.run) { const b = ShowHost.beat(), w = S.want;
      const hit = w.beat != null ? b >= w.beat : w.combo ? S.comboAt != null && b >= S.comboAt + 0.55 : w.ready ? S.encReady && b >= S.readyAt + 0.8 : w.enc ? S.enc && b >= S.encAt + 1.3 : w.bad ? ShowStage.bad > 0.9 : false;
      if (hit) { S.frozen = true; S.want = null; AudioEngine.ctx.suspend(); } } }; })`;

async function openGame(b, w, h, o){
  o = o || {};
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 500 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.addInitScript(t => { try { const s = JSON.parse(localStorage.getItem('strumjam.settings') || '{}'); s.showTier = t; s.musicOn = false; localStorage.setItem('strumjam.settings', JSON.stringify(s)); } catch (e) {} }, o.tier || TIER);
  await p.goto(PAGE); await p.waitForTimeout(800);
  await p.click('#btn-start', { force: true }); await p.waitForTimeout(1800);
  return { p, errs };
}
const shot = async (p, name) => { const f = path.join(out, name + '.png'); await p.screenshot({ path: f }); console.log('  ' + f); return f; };

const until = async (p, fn, ms, arg) => { try { await p.waitForFunction(fn, arg, { timeout: ms, polling: 50 }); return true; } catch (e) { return false; } };
// each capture stops the audio clock on its moment (software GL draws a frame in a fraction of a second, the music does not wait)
const grabber = (p, tag) => async (want, name, ms) => { await p.evaluate(w => { if (w.combo) window.__sl.comboAt = null; window.__sl.want = w; }, want); const ok = await until(p, () => window.__sl.frozen, ms); await p.waitForTimeout(want.wait || 350);
  if (ok) await shot(p, 'slice-' + tag + '-' + name); await p.evaluate(() => { window.__sl.frozen = false; return AudioEngine.ctx.resume(); }); return ok; };
const onScreen = (p, ids) => p.evaluate(ids => ids.every(id => { const e = document.getElementById(id), q = e && e.getBoundingClientRect(); return q && q.width > 20 && q.height > 14 && q.left >= -1 && q.top >= -1 && q.right <= innerWidth + 1 && q.bottom <= innerHeight + 1; }), ids);

async function tapRun(b, w, h){
  const tag = w + 'x' + h; console.log('TAP ' + tag + '  ' + SONG + ' ' + DIFF + ' tier ' + TIER);
  const { p, errs } = await openGame(b, w, h);
  await shot(p, 'slice-' + tag + '-0-menu');
  check(await p.evaluate(() => { const b = document.getElementById('btn-show'), r = b.getBoundingClientRect(); return r.width > 60 && r.bottom <= innerHeight && r.right <= innerWidth && r.top >= 0; }), 'the menu shows "Play (new)" on screen');
  await p.click('#btn-show');
  const ok3d = await p.evaluate(() => ShowStage.ready);
  check(ok3d, 'the 3D stage starts (GFX + models)', await p.evaluate(() => GFX.tierName + ', ' + (GFX.caps && GFX.caps.gpu)));
  await p.waitForTimeout(2500);
  await shot(p, 'slice-' + tag + '-1-picker');
  check(await p.evaluate(() => document.getElementById('scr-game').hidden && document.getElementById('scr-title').hidden && !document.getElementById('scr-show').hidden), 'the old screens (and the 2D stage canvas) are hidden during the show');
  check(await onScreen(p, ['sh-list', 'sh-diff', 'sh-mode', 'sh-go', 'sh-close']), 'picker: the song list, difficulty, input and the big button are all on screen');
  const info = await p.evaluate(([song, diff]) => { ShowPlay.pick(LIBRARY.findIndex(s => s.id === song)); return ShowPlay.play(null, { difficulty: diff, mode: 'tap' }).then(T => ({ judged: T.judged, apm: T.apm, bpm: T.bpm, dur: T.durationSec, B: T.beatsPerBar, end: T.endBeat, last: T.sections[T.sections.length - 1].startBeat })); }, [SONG, DIFF]);
  await p.evaluate(BOT + `('tap', 'good')`);
  console.log('  track: ' + JSON.stringify(info));
  const grab = grabber(p, tag);
  // tapping along with the count-in is free: a click, no MISS, no danger
  const pre = await p.evaluate(async () => { await new Promise(r => { const f = () => ShowHost.beat() > -3.9 ? r() : setTimeout(f, 30); f(); }); for (let i = 0; i < 4; i++) { ShowPlay.tap(undefined); await new Promise(r => setTimeout(r, 60)); } const st = ShowHost.state(); return { ghost: window.__sl.n.ghost || 0, miss: window.__sl.n.miss || 0, danger: st.danger, hype: st.hype }; });
  check(pre.ghost >= 3 && pre.miss === 0 && pre.danger === 0, 'taps during the count-in are free', JSON.stringify(pre));
  check(await grab({ beat: -3.4, wait: 420 }, '2-countin', 30000), 'count-in (with the first-run practice arrows)');
  check(await grab({ beat: info.B * 4 + 1.06, wait: 160 }, '3-playing', 60000), 'mid-song');
  const hud = await p.evaluate(() => { const vis = id => { const e = document.getElementById(id), r = e && e.getBoundingClientRect(); return !!e && !e.hidden && r.width > 8 && r.height > 8 && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; };
    return { lane: vis('sh-lane'), card: vis('sh-card'), score: vis('sh-score'), hype: vis('sh-hype-fill') || vis('sh-level'), pause: vis('sh-pause-btn'), encm: vis('sh-encm'), sec: document.getElementById('sh-sec').textContent, bad: +ShowStage.bad.toFixed(2), shot: ShowStage.shotName }; });
  check(hud.lane && !hud.card && hud.score && hud.pause && hud.encm && hud.sec && hud.bad < 0.2, 'HUD on screen: lane, section, score, pause, Encore meter; no chord flashcard in tap mode', JSON.stringify(hud));
  // pause / resume keeps the clock
  const pz = await p.evaluate(async () => { ShowPlay.pause(); await new Promise(r => setTimeout(r, 700)); const b0 = ShowHost.beat(); await new Promise(r => setTimeout(r, 500)); const b1 = ShowHost.beat(), box = !document.getElementById('sh-pausebox').hidden; ShowPlay.resume(); await new Promise(r => setTimeout(r, 400)); return { b0, b1, box, b2: ShowHost.beat() }; });
  check(pz.box && Math.abs(pz.b1 - pz.b0) < 0.1 && pz.b2 > pz.b1, 'pause freezes the music clock, resume carries on', pz.b0.toFixed(2) + ' ' + pz.b1.toFixed(2) + ' ' + pz.b2.toFixed(2));
  check(await grab({ combo: 1 }, '4-combo', 90000), 'a 10 / 20 / 50 combo happens (the Kickstand)');
  check(await grab({ ready: 1 }, '5-encore-offer', 120000), 'the Encore is offered (lane-wide prompt)');
  await p.evaluate(() => { window.__sl.allowEnc = true; });
  check(await grab({ enc: 1 }, '5-encore', 60000), 'the bot fires it, the Encore runs');
  check(await until(p, () => window.__sl.done, (info.dur + 30) * 1000), 'the song plays to its finish');
  // a late Encore press must not restart the song from the results
  await until(p, () => !document.getElementById('sh-res').hidden, 8000); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
  check(await p.evaluate(() => !ShowPlay.running && !document.getElementById('sh-res').hidden), 'Enter while the results play out does not restart');
  await until(p, () => ShowPlay.resReady, 12000); await p.waitForTimeout(900);
  await shot(p, 'slice-' + tag + '-6-results');
  const r = await p.evaluate(() => { const S = window.__sl, R = S.result || {}; return { n: S.n, grades: S.grades, levels: S.levels, offers: S.offers, score: R.score, medal: R.medal, stars: R.stars, acc: R.accuracy, maxCombo: R.maxCombo, encores: R.encores, miss: R.counts && R.counts.miss, res: !document.getElementById('sh-res').hidden,
    fit: (() => { const b = document.querySelector('#sh-res .sh-res-body'); return b.scrollHeight <= b.clientHeight + 1 || [b.scrollHeight, b.clientHeight].join('>'); })(), stats: Object.assign({}, GFX.stats), groove: Groove.running }; });
  console.log('  result: ' + JSON.stringify({ score: r.score, medal: r.medal, stars: r.stars, acc: r.acc, maxCombo: r.maxCombo, encores: r.encores, offers: r.offers, grades: r.grades, levels: r.levels }));
  console.log('  events: ' + JSON.stringify(r.n) + '   gfx: ' + JSON.stringify(r.stats));
  check(r.res && r.fit === true && await onScreen(p, ['sh-again', 'sh-nextsong', 'sh-songs', 'sh-home']), 'results sheet fits, with Retry / Next song / Songs / Menu on screen', String(r.fit));
  // a paused stretch costs the bot nothing (its taps are stamped on the beat), so a clean run is expected
  check(r.miss <= Math.max(2, 0.04 * info.judged) && ((r.grades.perfect || 0) + (r.grades.great || 0)) >= 0.85 * (r.n.hit || 0), 'the bot plays it cleanly through the real clock', (r.n.hit || 0) + ' hits, ' + r.miss + ' misses');
  check(r.medal === 'perfect' || r.medal === 'superb', 'medal for a clean run', r.medal + ', ' + r.stars + ' stars');
  check(['sectionStart', 'hit', 'combo', 'levelUp', 'finish'].every(t => r.n[t]), 'Show events reached the stage and the HUD');
  const top = (r.levels || []).find(l => l[0] === 4);
  check(r.encores === 1 && (!top || top[1] >= Math.min(info.last, 0.6 * info.end) - 0.5), 'the song has an arc: one Encore, the top hype level only late', JSON.stringify(r.levels));
  check(!r.groove, 'the band stops at the end');
  // back to the picker, then out to the old menu, which still works
  await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  check(await p.evaluate(() => !document.getElementById('sh-pick').hidden && document.getElementById('sh-hud').hidden), 'Esc on the results goes back to the picker');
  await p.click('#sh-close'); await p.waitForTimeout(700);
  check(await p.evaluate(() => document.getElementById('scr-show').hidden && !document.getElementById('scr-title').hidden && UI.screen === 'title'), 'closing returns to the old menu');
  check(!errs.length, 'no page errors', errs.join(' | ').slice(0, 600));
  await p.close();
}

// things going wrong: a player who stops (the stage must show it), a masher, and the sheet after a bad run
async function failRun(b, w, h){
  const tag = w + 'x' + h; console.log('FAIL ' + tag + '  ' + SONG);
  const { p, errs } = await openGame(b, w, h);
  await p.click('#btn-show'); await p.evaluate(() => ShowStage.ready); await p.waitForTimeout(800);
  const info = await p.evaluate(([song, diff]) => { ShowPlay.pick(LIBRARY.findIndex(s => s.id === song)); return ShowPlay.play(null, { difficulty: diff, mode: 'tap' }).then(T => ({ judged: T.judged, dur: T.durationSec, B: T.beatsPerBar })); }, [SONG, DIFF]);
  await p.evaluate(BOT + `('tap', 'idle')`); await p.evaluate(B => { window.__sl.until = B * 4; }, info.B);        // plays the first bars, then stops
  const grab = grabber(p, tag);
  // one stray tap at a combo does not break it
  const stray = await p.evaluate(async B => { await new Promise(r => { const f = () => ShowHost.beat() > B * 3 + 0.3 ? r() : setTimeout(f, 20); f(); }); const c0 = ShowHost.state().combo; ShowPlay.tap(undefined, ShowHost.timeOf(B * 3 + 0.27)); return { c0, c1: ShowHost.state().combo, br: window.__sl.n.comboBreak || 0 }; }, info.B);
  check(stray.c0 >= 3 && stray.c1 === stray.c0, 'one stray tap does not break the combo', JSON.stringify(stray));
  check(await grab({ bad: 1, wait: 500 }, '7-failing', 60000), 'a miss streak shows on stage (slump, lights, crowd)');
  const st = await p.evaluate(() => ({ bad: +ShowStage.bad.toFixed(2), slumped: ShowStage.slumped, pose: ShowStage.poseName, sat: +GFX.grade.saturation.toFixed(2) }));
  check(st.slumped && st.pose === 'slump' && st.sat < 0.7, 'Riff slumps and the colour drains', JSON.stringify(st));
  check(await until(p, () => window.__sl.done, (info.dur + 30) * 1000), 'the song still plays to its finish');
  await until(p, () => ShowPlay.resReady, 14000); await p.waitForTimeout(900);
  await shot(p, 'slice-' + tag + '-8-tryagain');
  const r = await p.evaluate(() => { const R = window.__sl.result, b = document.querySelector('#sh-res .sh-res-body'); return { medal: R.medal, fit: b.scrollHeight <= b.clientHeight + 1 || [b.scrollHeight, b.clientHeight].join('>'), pose: ShowStage.poseName, tough: !!document.querySelector('.sh-tough'), encores: R.encores, levelMax: R.levelMax }; });
  check(r.medal === 'tryagain' && r.pose === 'slump', 'TRY AGAIN: Riff is sheepish, not doing the Kickstand', JSON.stringify(r));
  check(r.fit === true && !r.tough && await onScreen(p, ['sh-again', 'sh-nextsong', 'sh-songs', 'sh-home']), 'the sheet fits after a bad run: every button on screen, no "tough chords" in tap mode', JSON.stringify(r) + ' ' + JSON.stringify(await p.evaluate(() => { const b = document.querySelector('#sh-res .sh-res-body'), q = b.getBoundingClientRect(); return [...b.querySelectorAll('*')].filter(e => e.getBoundingClientRect().bottom > q.bottom + 0.5).map(e => e.className || e.tagName).slice(0, 6); })));
  check(!errs.length, 'no page errors', errs.join(' | ').slice(0, 600));
  await p.close();
}

// the picker on a phone held sideways
async function pickerRun(b, w, h){
  console.log('PICKER ' + w + 'x' + h);
  const { p, errs } = await openGame(b, w, h);
  await p.click('#btn-show'); await p.evaluate(() => ShowStage.ready); await p.waitForTimeout(1500);
  await shot(p, 'slice-' + w + 'x' + h + '-1-picker');
  const m = await p.evaluate(() => ['sh-list', 'sh-diff', 'sh-mode', 'sh-go'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().height)));
  check(await onScreen(p, ['sh-list', 'sh-diff', 'sh-mode', 'sh-go', 'sh-close']) && m[1] >= 30 && m[2] >= 30 && m[0] >= 80, 'everything on the picker is on screen and big enough to press', m.join(' '));
  check(!errs.length, 'no page errors', errs.join(' | ').slice(0, 600));
  await p.close();
}

// mic mode: the synthetic guitar strums each target's chord into the mic chain, on the beat
async function micRun(b, w, h){
  console.log('MIC ' + w + 'x' + h + '  ' + SONG);
  const S = require('./hear/synth.js');
  const { p, errs } = await openGame(b, w, h, { tier: 'low' });
  for (let i = 0; i < 600; i++) { if (await p.evaluate(() => Listen.ready || !!Listen.failed)) break; await p.waitForTimeout(100); }
  const st0 = await p.evaluate(() => ({ ready: Listen.ready, failed: Listen.failed }));
  await p.click('#btn-show'); await p.evaluate(() => ShowStage.ready);
  if (process.env.NO3D) await p.evaluate(() => { ShowStage.ok = false; });
  const names = await p.evaluate(song => { const s = LIBRARY.find(x => x.id === song); return [...new Set(compileSong(validateSong(s, 'library'), { shapes: Settings.shapes || 'standard' }).events.filter(e => !e.rest).map(e => e.label))]; }, SONG);
  const clips = {};
  for (const n of names) { if (!S.CH[n]) { console.log('  (no synth chord for ' + n + ', skipping mic run)'); await p.close(); return; }
    S.setSeed(77 + n.charCodeAt(0)); let y = S.room(S.strum(S.CH[n], 1.2, {}), 0.25); y = S.MICS.laptop(y); clips[n] = S.pcm16b64(S.norm(y, 0.3)); }
  const info = await p.evaluate(async ([song, clips]) => {
    Settings.headphones = true;
    const T = await ShowPlay.play(LIBRARY.find(s => s.id === song), { difficulty: 'easy', mode: 'mic' });
    if (!T || ShowPlay.runMode !== 'mic') return { mode: ShowPlay.runMode };
    const ctx = AudioEngine.ctx, dec = b64 => { const bin = atob(b64), n = bin.length >> 1, buf = ctx.createBuffer(1, n, 48000), x = buf.getChannelData(0); for (let i = 0; i < n; i++) { let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; x[i] = v / 32767; } return buf; };
    const bufs = {}; for (const k in clips) bufs[k] = dec(clips[k]);
    // as test/hear/lib.js does: the fake device's beeps are unplugged, the clips (and a quiet noise floor) go where the mic went
    try { await Listen.attaching; } catch (e) {} await new Promise(r => setTimeout(r, 400));          // the capture worklet is plugged in asynchronously
    try { Mic.src.disconnect(); } catch (e) {}
    const bus = ctx.createGain(); bus.connect(Mic.anLong); bus.connect(Mic.anSmall); if (Listen.node) bus.connect(Listen.node);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.003;
    const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true; ns.connect(bus); ns.start();
    const lat = (Settings.latency || 0) / 1000; let n = 0;
    for (const t of T.targets) { if (t.kind === 'rest' || !bufs[t.chord]) continue; const s = ctx.createBufferSource(); s.buffer = bufs[t.chord]; s.connect(bus); const at = ShowHost.timeOf(t.beat) + lat; if (at > ctx.currentTime + 0.05) { s.start(at); n++; } }
    window.__on = []; Hear.onOnset(o => window.__on.push([+ShowHost.beat(o.t - lat).toFixed(2), +o.strength.toFixed(1), o.kind, +o.lag.toFixed(2)])); window.__hit = []; ShowHost.on(e => { if (e.type === 'hit') window.__hit.push([e.target, e.ms, e.grade]); });
    return { mode: 'mic', judged: T.judged, played: n, dur: T.durationSec, spans: T.spans.length };
  }, [SONG, clips]);
  console.log('  ' + JSON.stringify(Object.assign({ listen: st0 }, info)));
  if (info.mode !== 'mic') { check(false, 'mic mode starts with the fake microphone', JSON.stringify(info)); await p.close(); return; }
  await p.evaluate(BOT + `('mic', 'good')`);
  try { await p.waitForFunction(() => window.__sl.n.lock >= 2, null, { timeout: 60000 }); } catch (e) {}
  await p.waitForTimeout(150); await shot(p, 'slice-mic-' + w + 'x' + h + '-playing');
  try { await p.waitForFunction(() => window.__sl.done, null, { timeout: (info.dur + 40) * 1000 }); } catch (e) {}
  await p.waitForTimeout(2600); await shot(p, 'slice-mic-' + w + 'x' + h + '-results');
  const r = await p.evaluate(() => { const S = window.__sl, R = S.result || {}; return { n: S.n, grades: S.grades, score: R.score, medal: R.medal, acc: R.accuracy, locks: R.locks, wrongs: R.wrongs, buzzes: R.buzzes, miss: R.counts && R.counts.miss, off: R.offsetMs, lat: Hear.latency && Hear.latency.onset, model: Hear.latency && Hear.latency.model }; });
  console.log('  result: ' + JSON.stringify(r));
  if (process.env.DEBUG) console.log(JSON.stringify(await p.evaluate(() => ({ on: window.__on.slice(0, 40), hit: window.__hit.slice(0, 16), tg: ShowHost.track.targets.slice(0, 8).map(t => [t.beat, t.kind]) }))));
  check((r.n.hit || 0) >= 0.7 * info.played, 'Hear.onOnset times the synthetic strums: most targets are hit', (r.n.hit || 0) + ' of ' + info.played);
  check(((r.grades.perfect || 0) + (r.grades.great || 0)) >= 0.7 * (r.n.hit || 1), 'strums on the beat grade perfect / great', JSON.stringify(r.grades));
  if (st0.ready) check((r.locks || 0) >= 0.4 * info.spans && !(r.wrongs > 2), 'the right chords lock after the fact (Hear.spanVerdict)', r.locks + ' locks of ' + info.spans + ' spans, ' + r.wrongs + ' wrong, ' + r.buzzes + ' buzzy');
  else console.log('  (the note model did not load here: chord lock not checked)');
  check(!errs.length, 'no page errors', errs.join(' | ').slice(0, 600));
  await p.close();
}

(async () => {
  const args = ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  let b = await chromium.launch({ args });
  if (what.includes('tap')) for (const [w, h] of SIZES) await tapRun(b, w, h);
  if (what.includes('fail')) for (const [w, h] of SIZES) await failRun(b, w, h);
  if (what.includes('picker')) await pickerRun(b, 844, 390);
  await b.close();
  if (what.includes('mic')) { b = await chromium.launch({ args }); await micRun(b, 640, 360); await b.close(); }      // small and on the low tier: software GL must not starve the audio thread's messages
  console.log(fails ? fails + ' FAILED' : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
