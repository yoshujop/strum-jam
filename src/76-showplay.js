// ============================================================================================================
// ShowPlay: the session of the new game ("Play (new)" on the menu): song picker -> the 3D show -> results.
// ============================================================================================================
// Glue only. The rules live in Show (58-show.js), the clock / mic / chord check in ShowHost (59-showhost.js), the
// picture in ShowStage (74-showstage.js) and ShowHud (75-showhud.js). The old 2D game is untouched: this screen is its
// own <section id="scr-show"> with the one WebGL canvas, and every other screen is hidden while it is up.
//
//   ShowPlay.open()                     from the menu: the stage's attract loop behind the song picker
//   ShowPlay.play(song?, opts?)         start a run (opts: { difficulty, mode: 'tap' | 'mic' })
//   ShowPlay.tap(dir, t?)               a strum from keys / touch ('D' | 'U' | undefined = any); t = audio-clock time
//   ShowPlay.encore()  .pause()  .resume()  .retry()  .close()
//
// Input   tap mode: SPACE / click / touch = a strum (any direction), arrow keys or J / K = down / up (the right
//         direction keeps the grade, the wrong one costs a step); ENTER or the button = Encore; ESC / P = pause.
//         mic mode: Hear's fast onsets time the strum (ShowHost), Hear.spanVerdict locks the chord afterwards;
//         SPACE / ENTER / the button = Encore.
// Timing  taps are stamped on the audio clock minus the output latency and the player's own offset
//         (Settings.showLag, ms; the picker's stepper and "Shift my timing" on the results set it). The mic's
//         offset stays Settings.latency, as in the rest of the game.
// ============================================================================================================
const ShowPlay = {
  root: null, up: false, running: false, paused: false, song: null, track: null, result: null, raf: 0, lastT: 0, state: null, fin: 0,
  diff: 'normal', mode: 'tap', el: {},

  mount(){
    if (this.root) return;
    const root = this.root = document.createElement('section'); root.id = 'scr-show'; root.hidden = true;
    root.innerHTML = '<canvas id="show-gl" aria-label="The show: a 3D stage. Strum on the arrows."></canvas>';
    document.body.appendChild(root);
    ShowHud.mount(root);
    const mk = (id, cls, html) => { const d = document.createElement('div'); d.id = id; d.className = cls; d.hidden = true; d.innerHTML = html; root.appendChild(d); return d; };
    this.el.pick = mk('sh-pick', 'sh-over', `<div class="sh-panel"><button class="btn btn-sm sh-x" id="sh-close" type="button" aria-label="Back to the menu">✕</button>
<h2>The Show<span class="sh-tag">NEW · 3D preview</span></h2><p class="sh-note" style="margin:2px 0 8px">Tonight at ${ShowStage.NAME.replace(/^THE /, 'the ').replace(/\b(\w)(\w*)/g, (m, a, b) => a + b.toLowerCase())}. Hit the strums, lock the chords, bring the house down.</p>
<div class="sh-list" id="sh-list" role="listbox" aria-label="Songs"></div>
<h3>Difficulty</h3><div class="sh-seg" id="sh-diff"><button type="button" data-v="easy">Easy<small>changes + strong beats</small></button><button type="button" data-v="normal">Normal<small>the song's strum</small></button><button type="button" data-v="hard">Hard<small>ups, mutes, syncopation</small></button></div>
<h3>Play with</h3><div class="sh-seg" id="sh-mode"><button type="button" data-v="tap">Keys / touch<small>tap the strums</small></button><button type="button" data-v="mic">My guitar<small>the mic hears you</small></button></div>
<div class="sh-lat"><span>Timing offset</span><button type="button" id="sh-lat-m" aria-label="Earlier">−</button><output id="sh-lat-v">0 ms</output><button type="button" id="sh-lat-p" aria-label="Later">+</button></div>
<button class="btn sh-go" id="sh-go" type="button">Take the stage</button></div>`);
    this.el.pause = mk('sh-pausebox', 'sh-over', `<div class="sh-panel"><h2>Paused</h2><button class="btn sh-go" id="sh-resume" type="button">Back to it</button><button class="btn" id="sh-restart" type="button">Restart</button><button class="btn" id="sh-p-songs" type="button">Songs</button><button class="btn" id="sh-p-home" type="button">Menu</button>
<h3>Picture quality</h3><div class="sh-seg" id="sh-tier"><button type="button" data-v="auto">Auto</button><button type="button" data-v="low">Low</button><button type="button" data-v="medium">Medium</button><button type="button" data-v="high">High</button></div></div>`);
    this.el.res = mk('sh-res', 'sh-over', '<div class="sh-panel" id="sh-res-in"></div>');
    this.el.load = mk('sh-load', '', 'Setting the stage…');
    const $s = id => document.getElementById(id);
    // the picker
    const list = $s('sh-list');
    LIBRARY.forEach((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.setAttribute('role', 'option');
      const chords = [...new Set(s.sections.flatMap(x => x.bars).join(' ').split(/\s+/).filter(t => /^[A-G]/.test(t)))];
      b.innerHTML = '<span><b></b><small></small></span><i></i>'; b.querySelector('b').textContent = s.title; b.querySelector('small').textContent = (s.artist || '') + ' · ' + chords.slice(0, 5).join(' ') + (chords.length > 5 ? ' …' : '');
      b.querySelector('i').textContent = ['', 'Easy', 'Medium', 'Hard'][s.level || 1] + ' · ' + s.bpm + ' bpm'; list.appendChild(b); });
    list.onclick = e => { const b = e.target.closest('button'); if (b) this.pick(+b.dataset.i); };
    const seg = (id, key, after) => { $s(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; this[key] = b.dataset.v; this.syncPick(); if (after) after(b.dataset.v); }; };
    seg('sh-diff', 'diff'); seg('sh-mode', 'mode');
    seg('sh-tier', 'tier', v => { Settings.showTier = v; saveSettings(); ShowStage.setTier(v); });
    const lat = d => { Settings.showLag = Math.max(-150, Math.min(250, (Settings.showLag || 0) + d)); saveSettings(); this.syncPick(); };
    $s('sh-lat-m').onclick = () => lat(-10); $s('sh-lat-p').onclick = () => lat(10);
    $s('sh-go').onclick = () => this.play();
    $s('sh-close').onclick = () => this.close();
    $s('sh-resume').onclick = () => this.resume(); $s('sh-restart').onclick = () => this.retry();
    $s('sh-p-songs').onclick = () => this.toPicker(); $s('sh-p-home').onclick = () => this.close();
    this.el.res.onclick = e => { const id = e.target.id;
      if (id === 'sh-again') this.retry(); else if (id === 'sh-nextsong') { this.pick((this.songI + 1) % LIBRARY.length); this.play(); } else if (id === 'sh-songs') this.toPicker(); else if (id === 'sh-home') this.close();
      else if (id === 'sh-fix') this.fixTiming(e.target); };
    ShowHud.el.pauseBtn.onclick = () => this.pause();
    ShowHud.el.enc.onclick = e => { e.stopPropagation(); this.encore(); };
    // strums: anywhere on the screen that is not a button
    root.addEventListener('pointerdown', e => { if (!this.running || this.paused || e.target.closest('button, .sh-over')) return; e.preventDefault(); if (this.mode !== 'mic') this.tap(undefined); });
    document.addEventListener('keydown', e => this.key(e));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.running && !this.paused) this.pause(); });
    this.tier = Settings.showTier || 'auto'; this.diff = Settings.showDiff || 'normal'; this.songI = Math.max(0, LIBRARY.findIndex(s => s.id === Settings.showSong));
    if (this.songI < 0 || !Settings.showSong) this.songI = Math.max(0, LIBRARY.findIndex(s => s.id === 'lib-drill-gcd'));
  },
  syncPick(){
    const on = (id, v) => document.querySelectorAll('#' + id + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === String(v)));
    on('sh-diff', this.diff); on('sh-mode', this.mode); on('sh-tier', this.tier);
    document.querySelectorAll('#sh-list button').forEach(b => { const o = +b.dataset.i === this.songI; b.classList.toggle('on', o); b.setAttribute('aria-selected', o); });
    const v = Settings.showLag || 0; document.getElementById('sh-lat-v').textContent = (v > 0 ? '+' : '') + v + ' ms';
  },
  pick(i){ this.songI = i; this.syncPick(); const s = LIBRARY[i]; if (s && s.sections) { try { const ch = compileSong(validateSong(s, 'library'), { shapes: Settings.shapes || 'standard' }), ev = ch.events.find(e => e.notes); if (ev) AudioEngine.strum(ev.notes.map(n => n.midi), undefined, 0.016, 0.6); } catch (e) {} } },

  // ---- screens -------------------------------------------------------------------------------------------------
  open(){
    this.mount();
    if (typeof UI !== 'undefined') { UI.screen = 'show'; for (const s of ['title', 'play', 'battle', 'online', 'song', 'game', 'results', 'story']) { const el = document.getElementById('scr-' + s); if (el) el.hidden = true; } }
    this.root.hidden = false; this.up = true;
    AudioEngine.ensure();
    this.mode = typeof Mic !== 'undefined' && Mic.on ? 'mic' : 'tap';
    this.toPicker();
    this.el.load.hidden = false;
    ShowStage.init(document.getElementById('show-gl')).then(ok => { this.el.load.hidden = true; if (!ok) { this.el.load.textContent = '3D needs WebGL 2: playing with the HUD only'; this.el.load.hidden = false; setTimeout(() => { this.el.load.hidden = true; }, 4000); } });
    if (!this._frame) this._frame = t => this.frame(t);
    if (!this.raf) { this.lastT = performance.now(); this.raf = requestAnimationFrame(this._frame); }
  },
  toPicker(){
    this.stopRun();
    ShowHud.show(false); this.el.res.hidden = true; this.el.pause.hidden = true; this.el.pick.hidden = false;
    ShowStage.reset(null); this.syncPick();
    const b = document.querySelector('#sh-list button.on'); if (b && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
  },
  close(){
    this.stopRun(); this.up = false;
    if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0;
    this.root.hidden = true;
    if (typeof UI !== 'undefined') UI.show('title', true);
  },
  stopRun(){
    clearTimeout(this.fin);
    if (this.paused) { this.paused = false; const c = AudioEngine.ctx; if (c && c.state !== 'running') c.resume().catch(() => {}); }
    ShowHost.stop(); this.running = false; this.state = null;
  },

  // ---- a run ---------------------------------------------------------------------------------------------------
  async play(song, o){
    o = o || {};
    if (!song) song = LIBRARY[this.songI];
    if (o.difficulty) this.diff = o.difficulty; if (o.mode) this.mode = o.mode;
    this.stopRun();
    AudioEngine.ensure();
    let mode = this.mode;
    if (mode === 'mic') { let ok = typeof Mic !== 'undefined' && Mic.on; if (!ok && typeof Mic !== 'undefined') { try { ok = await Mic.start(); } catch (e) { ok = false; } }
      if (!ok) { mode = this.mode = 'tap'; this.note('No microphone: playing with keys / touch'); } }
    Settings.showDiff = this.diff; Settings.showSong = song.id; saveSettings();
    this.song = song = validateSong(song, song.source || 'library');
    this.result = null; this.el.pick.hidden = true; this.el.res.hidden = true; this.el.pause.hidden = true;
    const track = ShowHost.start(song, { mode, difficulty: this.diff, onEvent: (e, st) => this.onEvent(e, st) });
    if (!track) { this.note('That song has nothing to strum'); this.toPicker(); return null; }
    this.track = track; this.running = true; this.paused = false; this.runMode = mode;
    ShowStage.reset(track);
    ShowHud.start(track, ShowHost.chart, { mode, title: song.title });
    return track;
  },
  retry(){ return this.play(this.song || LIBRARY[this.songI]); },
  note(text){ const l = this.el.load; l.textContent = text; l.hidden = false; clearTimeout(this.noteT); this.noteT = setTimeout(() => { l.hidden = true; }, 3200); },

  onEvent(e, st){
    if (st) this.state = st;
    ShowStage.event(e, st); ShowHud.event(e, st);
    if (e.type === 'finish') { this.result = e.result; this.running = false; this.fin = setTimeout(() => this.showResults(), 1500); }
  },
  showResults(){
    if (!this.result || !this.up) return;
    ShowHud.show(false);
    document.getElementById('sh-res-in').innerHTML = ShowHud.results(this.result, { title: this.song.title });
    this.el.res.hidden = false;
    const b = document.getElementById('sh-again'); if (b) b.focus();
  },
  fixTiming(btn){
    const off = this.result ? this.result.offsetMs || 0 : 0;
    if (this.result && this.result.mode === 'mic') Settings.latency = Math.max(0, Math.min(400, (Settings.latency || 0) + off)); else Settings.showLag = Math.max(-150, Math.min(250, (Settings.showLag || 0) + off));
    saveSettings(); btn.textContent = 'Shifted ' + (off > 0 ? '+' : '') + off + ' ms'; btn.disabled = true;
  },

  // ---- input ---------------------------------------------------------------------------------------------------
  // mic mode: the note model must keep listening while a run is on (UI.loop asks every frame and passes it to Mic.analyze)
  wantEar(){ return this.running && !this.paused && this.runMode === 'mic'; },
  lag(){ return AudioEngine.outputLatency() + (Settings.showLag || 0) / 1000; },
  tap(dir, t){
    if (!this.running || this.paused || !ShowHost.run) return null;
    const r = ShowHost.tap(dir, undefined, t != null ? t : AudioEngine.now() - this.lag());
    if (r && r.ghost) {                                                           // a stray strum still sounds (a dead, quiet one)
      const ev = this.curEvent(); if (ev && ev.notes) AudioEngine.strum(ev.notes.map(n => n.midi), undefined, 0.006, 0.22);
    }
    return r;
  },
  curEvent(){ const ch = ShowHost.chart; if (!ch) return null; const b = ShowHost.beat(); let best = null; for (const e of ch.events) { if (e.rest) continue; if (e.beat <= b + 0.25) best = e; else break; } return best || ch.events.find(e => !e.rest); },
  encore(){ return this.running && !this.paused ? ShowHost.encore() : false; },
  key(e){
    if (!this.up || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName || '')) return;
    const k = e.key, c = e.code;
    if (k === 'Escape' || ((k === 'p' || k === 'P') && this.running)) { e.preventDefault(); if (this.paused) this.resume(); else if (this.running) this.pause(); else if (!this.el.pick.hidden) this.close(); return; }
    if (!this.running || this.paused) return;
    if (e.repeat) { if (c === 'Space' || k.startsWith('Arrow')) e.preventDefault(); return; }
    const mic = this.runMode === 'mic';
    if (k === 'Enter' || k === 'e' || k === 'E' || (mic && c === 'Space')) { e.preventDefault(); this.encore(); }
    else if (mic) return;
    else if (c === 'Space') { e.preventDefault(); this.tap(undefined); }
    else if (k === 'ArrowDown' || k === 'j' || k === 'J' || k === 's' || k === 'S') { e.preventDefault(); this.tap('D'); }
    else if (k === 'ArrowUp' || k === 'k' || k === 'K' || k === 'w' || k === 'W') { e.preventDefault(); this.tap('U'); }
  },
  pause(){
    if (!this.running || this.paused) return;
    this.paused = true; const c = AudioEngine.ctx; if (c) c.suspend().catch(() => {});
    if (ShowHost.raf) { cancelAnimationFrame(ShowHost.raf); ShowHost.raf = 0; }          // no judging while the clock winds down
    this.el.pause.hidden = false; this.syncPick();
  },
  resume(){
    if (!this.paused) return;
    this.paused = false; this.el.pause.hidden = true; const c = AudioEngine.ctx; if (c) c.resume().catch(() => {});
    if (ShowHost.run && !ShowHost.raf) ShowHost.loop();
  },

  // ---- the frame -------------------------------------------------------------------------------------------------
  frame(t){
    this.raf = this.up ? requestAnimationFrame(this._frame) : 0;
    const dt = Math.min(0.1, Math.max(0, (t - this.lastT) / 1000)); this.lastT = t;
    let beat;
    if (ShowHost.run || this.result) {
      const c = AudioEngine.ctx;
      if (this.paused && c && c.state === 'running') c.suspend().catch(() => {});       // a key press woke the audio: keep it paused
      beat = Groove.beatAt(AudioEngine.smoothNow() - AudioEngine.outputLatency());
      if (ShowHost.run) this.state = ShowHost.run.state();
    } else beat = t / 1000 * 1.6;
    ShowStage.frame(beat, this.paused ? 0 : dt, this.state);
    if (this.track) ShowHud.frame(beat, this.state);
  },
};
