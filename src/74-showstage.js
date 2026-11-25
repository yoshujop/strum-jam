// ============================================================================================================
// ShowStage: the 3D scene of the new game (the club, the band, the crowd, the camera, the lights).
// ============================================================================================================
// One WebGL canvas through GFX. The scene is built once (ShowStage.init) and then only reacts: Show events go in
// through event(), the player's own strums through strum(), and frame() animates and draws. It knows nothing about
// scoring or the DOM; 75-showhud.js draws the HUD over it and 76-showplay.js runs the session.
//
//   await ShowStage.init(canvas)        -> true when the 3D is up (false: no WebGL2 / no models; the HUD still plays)
//   ShowStage.reset(track | null)       a new run (null: the attract loop behind the song picker)
//   ShowStage.event(e, state)           every Show event (hit, miss, lock, combo, levelUp, sectionStart, encore...)
//   ShowStage.strum(dir)                the player strummed (1 down, -1 up, 0 = the other way from last time)
//   ShowStage.frame(beat, dt, state)    every animation frame; beat = the music clock, dt = seconds
//   ShowStage.setTier(name)             'auto' | 'low' | 'medium' | 'high'
//
// The venue is "The Wobble Room" (an invented club): back wall + curtains, a neon sign, a drum riser with a kit, two amp
// stacks, wedge monitors, a keyboard, cables, a lamp truss, footlights, and a pit of crowd silhouettes with penlights.
// All static set dressing is TWO draws (one vertex-coloured matte mesh + ink, one emissive mesh); the crowd is one
// instanced draw, the penlights another. Riff is the hero; drums / bass / keys are near-ink mannequin stand-ins until
// they are modelled. Nothing allocates per frame.
// ============================================================================================================
const ShowStage = {
  NAME: 'THE WOBBLE ROOM',
  ok: false, ready: null, scene: null, cam: null, riff: null, band: [], spots: [], hero: null, sign: null, sky: null,
  crowd: null, pens: null, seats: null, nCrowd: 0,
  track: null, B: 4, bn: -999, vb: 0, level: 0, encore: false, done: false, attract: true,
  stopT: 0, shake: 0, bob: 0, punch: 0, jump: 0, dim: 0, dipBack: null, kickUntil: null, lastDir: -1, prepId: -1, nextT: 0,
  shot: null, shotFrom: 0, shotName: '', portrait: false, scheme: 0, signPulse: 0,

  // ---- camera shots: [px, py, pz, lx, ly, lz, fov, push (how far it creeps in over 16 beats), roll degrees] ----
  SHOTS: {
    land: { hero: [0.85, 1.02, 6.3, 0.05, 0.84, 0, 30, 0.07, 0], wide: [-1.7, 1.55, 9.0, 0.25, 0.95, -1.0, 33, 0.05, 0], low: [-1.05, 0.34, 2.25, 0.05, 1.0, 0, 50, 0.05, -2.5],
      close: [0.75, 1.3, 4.3, 0.12, 1.05, 0, 29, 0.05, 1.5], side: [2.6, 1.1, 5.2, 0.0, 0.88, -0.2, 31, 0.06, 2], encore: [0.8, 0.3, 2.2, 0.08, 1.06, 0, 52, 0.06, 5],
      attract: [1.9, 1.15, 6.6, -0.7, 0.9, 0, 30, 0.04, 0], kick: [0.4, 0.9, 6.9, 0.2, 0.86, 0, 31, 0.04, 2], final: [-1.0, 1.05, 6.6, -1.5, 0.92, 0, 31, 0.03, 0] },
    port: { hero: [1.25, 1.0, 6.0, 0.02, 0.72, 0, 36, 0.06, 0], wide: [-1.0, 1.5, 9.6, 0.1, 0.8, -0.8, 40, 0.05, 0], low: [-0.7, 0.4, 2.3, 0.02, 0.86, 0, 62, 0.05, -2.5],
      close: [0.9, 1.3, 4.6, 0.05, 0.98, 0, 34, 0.05, 1.5], side: [2.2, 1.1, 5.6, 0.0, 0.76, -0.2, 37, 0.06, 2], encore: [0.55, 0.36, 2.3, 0.02, 0.9, 0, 64, 0.06, 4],
      attract: [1.2, 1.3, 7.2, 0.0, -0.3, 0, 37, 0.04, 0], kick: [0.9, 1.35, 7.4, 0.12, 0.6, 0, 37, 0.04, 2], final: [0.9, 1.35, 7.6, 0.12, -0.2, 0, 37, 0.03, 0] } },
  CYCLE: ['hero', 'side', 'wide', 'close', 'hero', 'low'],
  // light schemes: six spot colours each; a section change moves to the next one
  SCHEMES: [['#FF5E7E', '#2EC4B6', '#FFCE3A', '#7B5CF0', '#FF8FC7', '#6CC8FF'], ['#7B5CF0', '#6CC8FF', '#2EC4B6', '#6CC8FF', '#7B5CF0', '#2EC4B6'],
    ['#FF5E7E', '#FF8A1F', '#FFCE3A', '#FFCE3A', '#FF8A1F', '#FF5E7E'], ['#2EC4B6', '#FF8FC7', '#6CC8FF', '#FF8FC7', '#2EC4B6', '#FFCE3A']],
  GOLD: ['#FFCE3A', '#FFF7E6', '#FFCE3A', '#FFF7E6', '#FFCE3A', '#FFF7E6'],
  PEN: ['#FFCE3A', '#FF5E7E', '#2EC4B6', '#6CC8FF', '#FF8FC7', '#FFF7E6'],
  O: { conf: { count: 46, spread: 0.7, speed: 5.5 }, confBig: { count: 110, spread: 0.9, speed: 6.5 }, lines: { dir: [0, 1, 0], radius: 1.2, count: 16, color: '#FFF7E6' },
    lockRing: { color: '#2EC4B6', size: 0.8 }, lockStars: { count: 5, color: '#2EC4B6', size: 0.13 }, shock: { color: '#FFF7E6', size: 3 }, shockGold: { color: '#FFCE3A', size: 4.2 },
    missBurst: { count: 5, color: '#6b6690', speed: 1.6, size: 0.07 }, pRing: { color: '#FFF7E6', size: 0.42 }, pStars: { count: 4, size: 0.1, speed: 2.1 }, pBurst: { count: 8, colors: ['#FFCE3A', '#FFF7E6', '#FF8FC7'], speed: 2.4, size: 0.06 },
    gRing: { color: '#2EC4B6', size: 0.34 }, gBurst: { count: 5, color: '#2EC4B6', speed: 2, size: 0.055 }, oBurst: { count: 3, color: '#6CC8FF', speed: 1.6, size: 0.05 }, dip: { in: 0.12, ease: 'hit' }, back: { in: 0.32 }, kick: { in: 0.14, over: 0.3 }, out: { in: 0.3 },
    eHit: { hold: 0.55 }, eMiss: { hold: 0.5 }, eLong: { hold: 1.1 } },

  init(canvas){
    if (this.ready) return this.ready;
    this.ready = this._init(canvas).catch(err => { console.error('ShowStage:', err); this.ok = false; return false; });
    return this.ready;
  },
  async _init(canvas){
    if (typeof THREE === 'undefined' || typeof GFX === 'undefined' || !Assets.list().includes('riff')) return false;
    const tier = (typeof Settings !== 'undefined' && Settings.showTier) || 'auto';
    if (!GFX.init(canvas, { tier })) return false;
    const T = THREE;
    try { if (document.fonts && document.fonts.load) await Promise.all([document.fonts.load("400 80px 'Bagel Fat One'"), document.fonts.load("700 40px 'Baloo 2'")]); } catch (e) { /* the sign falls back to a system font */ }
    const have = Assets.list(); await Assets.load(['riff', 'offcut', 'mannequin', 'guitar'].filter(n => have.includes(n)));
    const scene = this.scene = new T.Scene(), cam = this.cam = new T.PerspectiveCamera(30, 1, 0.1, 200);
    GFX.setScene(scene, cam);
    this._v = new T.Vector3(); this._v2 = new T.Vector3(); this._m = new T.Matrix4(); this._q = new T.Quaternion(); this._s = new T.Vector3(); this._c = new T.Color(); this._e = new T.Euler();
    this._look = new T.Vector3(); this._col = this.SCHEMES.concat([this.GOLD]).map(s => s.map(h => new T.Color(h)));
    this._venue(); this._actors(); this._crowd();
    scene.add(VFX.init());
    if (Rig.Trails) scene.add(Rig.Trails.init(12));
    this.ok = true;
    this.reset(null);
    return true;
  },
  setTier(name){ if (!this.ok) return; if (name === 'auto') { GFX.auto = true; GFX.setTier(GFX.pickTier()); } else { GFX.auto = false; GFX.setTier(name); } },

  // ---- the room ------------------------------------------------------------------------------------------------
  _venue(){
    const T = THREE, scene = this.scene;
    StageKit.rig('club');
    Toon.look({ rim: { dir: { az: 160, el: 28 }, color: '#bff4ff', threshold: 0.5, strength: 1.15 } });          // a back light: silhouettes come off the wall
    const floor = StageKit.floor({ size: 17, color: '#34295f', gloss: 0.75, planks: 0.55, plankStrength: 0.2, sky: '#5a48c8', mirror: 0.5 });
    floor.position.z = -6.75;                                                                                        // the boards end at the lip of the stage (z = 1.75)
    this.sky = StageKit.backdrop({ top: '#0a0722', mid: '#1c104c', bottom: '#120d2e', glow: '#6a2a9a', glowDir: [0, 0.25, -1], glowSize: 0.42 });
    scene.add(this.sky, floor);
    // two geometry builders: matte props (vertex colours, ink outline) and emissive bits
    const mk = () => ({ P: [], N: [], C: [], I: [], n: 0 }), A = mk(), E = mk(), c = new T.Color(), m4 = new T.Matrix4(), eu = new T.Euler();
    const put = (B, g, col, x, y, z, rx, ry, rz) => {
      m4.makeRotationFromEuler(eu.set(rx || 0, ry || 0, rz || 0)); m4.setPosition(x, y, z); g.applyMatrix4(m4); c.set(col);
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) { B.P.push(p.getX(i), p.getY(i), p.getZ(i)); B.N.push(n.getX(i), n.getY(i), n.getZ(i)); B.C.push(c.r, c.g, c.b); }
      if (g.index) for (let i = 0; i < g.index.count; i++) B.I.push(g.index.getX(i) + B.n); else for (let i = 0; i < p.count; i++) B.I.push(B.n + i);
      B.n += p.count; g.dispose();
    };
    const box = (col, w, h, d, x, y, z, rx, ry, rz) => put(A, new T.BoxGeometry(w, h, d), col, x, y, z, rx, ry, rz);
    const cyl = (col, r, h, x, y, z, rx, ry, rz, seg, r2) => put(A, new T.CylinderGeometry(r2 == null ? r : r2, r, h, seg || 16), col, x, y, z, rx, ry, rz);
    const glow = (col, w, h, d, x, y, z, rx, ry, rz) => put(E, new T.BoxGeometry(w, h, d), col, x, y, z, rx, ry, rz);
    const INK = '#120d2e', DARK = '#231c4f', MID = '#2f2664';
    // walls, curtains, the sign board
    box('#1d1647', 17, 8, 0.2, 0, 3.4, -4.3); box('#150f38', 17, 1.2, 0.26, 0, 0.6, -4.26); box('#191243', 0.2, 8, 12, -8, 3.4, 0); box('#191243', 0.2, 8, 12, 8, 3.4, 0);
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) cyl(i % 2 ? '#5a1f6a' : '#47185a', 0.23, 6.4, s * (4.15 + i * 0.4), 3.2, -4.02, 0, 0, 0, 8);
    box('#0d0926', 5.3, 1.9, 0.14, -0.7, 2.95, -4.12); box('#3a2f7a', 5.5, 0.09, 0.2, -0.7, 3.94, -4.1); box('#3a2f7a', 5.5, 0.09, 0.2, -0.7, 1.96, -4.1);
    // the lip of the stage and the pit
    box('#2a2058', 17, 1.4, 0.14, 0, -0.7, 1.8); box('#b9892b', 17, 0.07, 0.2, 0, -0.035, 1.8); box('#0b0822', 20, 0.1, 10, 0, -1.4, 6.7);
    for (let i = -5; i <= 5; i++) glow(i % 2 ? '#FF8FC7' : '#FFCE3A', 0.16, 0.05, 0.05, i * 1.3, -0.12, 1.9);
    // drum riser + kit (the drummer sits behind it)
    const rx0 = 0.75, ry0 = 0.36, rz0 = -2.55;
    box(MID, 3.1, 0.36, 2.1, rx0, 0.18, rz0); box('#FFCE3A', 3.1, 0.06, 0.04, rx0, 0.3, rz0 + 1.06); glow('#FF5E7E', 2.9, 0.035, 0.03, rx0, 0.12, rz0 + 1.07);
    cyl('#FF5E7E', 0.37, 0.44, rx0, ry0 + 0.38, rz0 + 0.55, Math.PI / 2, 0, 0, 24); cyl('#FFF7E6', 0.33, 0.03, rx0, ry0 + 0.38, rz0 + 0.785, Math.PI / 2, 0, 0, 24);
    cyl('#2EC4B6', 0.13, 0.035, rx0, ry0 + 0.38, rz0 + 0.8, Math.PI / 2, 0, 0, 16);
    cyl('#FFF7E6', 0.2, 0.15, rx0 - 0.5, ry0 + 0.66, rz0 + 0.35, 0.1, 0, 0.08, 18); cyl('#FF5E7E', 0.25, 0.36, rx0 + 0.62, ry0 + 0.5, rz0 + 0.3, 0, 0, 0, 18);
    cyl('#FF5E7E', 0.165, 0.2, rx0 - 0.2, ry0 + 0.98, rz0 + 0.5, 0.4, 0, 0, 16); cyl('#FF5E7E', 0.18, 0.2, rx0 + 0.24, ry0 + 0.98, rz0 + 0.5, 0.4, 0, 0, 16);
    for (const [x, y, z, r, tilt] of [[-0.82, 1.42, 0.3, 0.3, 0.22], [0.95, 1.5, 0.2, 0.33, -0.2], [-0.9, 0.98, 0.62, 0.19, 0.05]]) {
      cyl('#FFCE3A', r, 0.02, rx0 + x, ry0 + y, rz0 + z, 0.18, 0, tilt, 20, r * 0.2); cyl(INK, 0.016, y, rx0 + x, ry0 + y / 2, rz0 + z, 0, 0, 0, 6); }
    cyl(DARK, 0.19, 0.5, rx0, ry0 + 0.25, rz0 - 0.32, 0, 0, 0, 12);                                                 // the drum stool
    // amp stacks: cabinet, grille, two cones, a coloured head with a cream panel and a pilot light
    const amp = (x, z, ry, head) => { const s = Math.sin(ry), k = Math.cos(ry), at = (dx, dz) => [x + dx * k + dz * s, z - dx * s + dz * k];
      let p = at(0, 0); box(DARK, 1.05, 1.2, 0.52, p[0], 0.6, p[1], 0, ry, 0); p = at(0, 0.25); box('#3d3478', 0.9, 0.95, 0.05, p[0], 0.62, p[1], 0, ry, 0);
      for (const dy of [0.36, 0.86]) { p = at(0, 0.285); cyl('#17123a', 0.2, 0.03, p[0], dy, p[1], Math.PI / 2, 0, -ry, 18); p = at(0, 0.3); cyl('#4a4190', 0.07, 0.03, p[0], dy, p[1], Math.PI / 2, 0, -ry, 10); }
      p = at(0, 0); box(head, 0.95, 0.32, 0.44, p[0], 1.37, p[1], 0, ry, 0); p = at(0, 0.225); box('#FFF7E6', 0.82, 0.11, 0.02, p[0], 1.4, p[1], 0, ry, 0);
      p = at(0.33, 0.24); glow('#FF5E7E', 0.05, 0.05, 0.03, p[0], 1.4, p[1], 0, ry, 0); };
    amp(-3.2, -2.75, 0.28, '#FF8A1F'); amp(-4.35, -2.3, 0.45, '#2EC4B6'); amp(3.95, -2.6, -0.32, '#FF8A1F');
    // wedge monitors at the front, a keyboard on an X stand, the set list taped to the floor
    for (const s of [-1, 1]) { box(DARK, 0.78, 0.34, 0.5, s * 1.75, 0.2, 1.15, 0.38, s * -0.25, 0); box('#3d3478', 0.66, 0.24, 0.04, s * 1.75 - s * 0.06, 0.25, 0.93, 0.38, s * -0.25, 0); }
    const kx = 2.75, kz = -1.25, kr = -0.5;
    box('#2EC4B6', 1.3, 0.1, 0.4, kx, 0.98, kz, 0.06, kr, 0); box('#FFF7E6', 1.18, 0.03, 0.2, kx - 0.045, 1.04, kz + 0.08, 0.06, kr, 0);
    box(INK, 0.05, 1.25, 0.05, kx, 0.5, kz, 0, kr, 0.62); box(INK, 0.05, 1.25, 0.05, kx, 0.5, kz, 0, kr, -0.62);
    box('#FFF7E6', 0.2, 0.006, 0.28, 0.72, 0.004, 0.95, 0, 0.2, 0);
    // the lamp truss and its cans (the cones start here)
    box(INK, 11.5, 0.12, 0.12, 0, 5.62, -1.25); box(INK, 11.5, 0.12, 0.12, 0, 5.9, -1.25);
    for (const x of [-5, -3, -1, 1, 3, 5]) { cyl(DARK, 0.17, 0.36, x, 5.42, -1.25, 0.2, 0, 0, 10, 0.12); }
    // cables: from Riff's pedal to his amp, the keys to theirs, a spare coil by the monitor
    const cable = pts => put(A, new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], 0.024, p[1]))), 40, 0.022, 5, false), INK, 0, 0, 0);
    cable([[-0.25, 0.3], [-0.7, -0.2], [-0.5, -0.9], [-1.3, -1.3], [-1.9, -1.1], [-2.5, -1.7], [-3.0, -2.4]]);
    cable([[2.6, -1.5], [2.2, -2.0], [2.9, -2.4], [3.6, -2.25]]);
    cable([[0.9, 1.1], [1.3, 0.7], [1.0, 0.45], [0.75, 0.7], [1.05, 0.95], [1.35, 0.6], [2.2, 0.2], [3.4, -0.6], [4.6, -1.2]]);
    box(DARK, 0.3, 0.07, 0.2, -0.28, 0.035, 0.36, 0, 0.3, 0); glow('#2EC4B6', 0.04, 0.02, 0.04, -0.3, 0.075, 0.4);         // his pedal
    const geo = B => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(B.P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(B.N, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(B.C, 3)); g.setIndex(B.I); return g; };
    const props = Toon.mesh(geo(A), { cls: 'toon', vertexColors: true, outline: { px: 2.6 }, cast: false, reflect: true });
    const lights = Toon.mesh(geo(E), { cls: 'emit', vertexColors: true, cast: false, reflect: true });
    props.frustumCulled = false; lights.frustumCulled = false; scene.add(props, lights);
    // the neon sign: one canvas, drawn once
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 384; const x = cv.getContext('2d');
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineCap = 'round';
    const tube = (draw, col, w) => { x.shadowColor = col; x.shadowBlur = 26; x.strokeStyle = col; x.lineWidth = w; draw(); x.shadowBlur = 8; x.strokeStyle = '#ffffff'; x.globalAlpha = 0.85; x.lineWidth = w * 0.32; draw(); x.globalAlpha = 1; };
    x.font = "700 60px 'Baloo 2', sans-serif"; tube(() => x.strokeText('the', 150, 70), '#6CC8FF', 5);
    x.font = "400 128px 'Bagel Fat One', 'Arial Rounded MT Bold', sans-serif";
    tube(() => x.strokeText('WOBBLE', 330, 200), '#FF5E7E', 8); tube(() => x.strokeText('ROOM', 808, 200), '#FFCE3A', 8);
    tube(() => { x.beginPath(); x.moveTo(90, 322); for (let i = 0; i <= 28; i++) x.lineTo(90 + i * 30, 322 + Math.sin(i * 0.9) * 14); x.stroke(); }, '#2EC4B6', 6);
    const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    this.sign = new T.Mesh(new T.PlaneGeometry(4.9, 4.9 * 384 / 1024), new T.MeshBasicMaterial({ map: tex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    this.sign.position.set(-0.7, 2.95, -4.03); scene.add(this.sign);
    // six coloured spots from the truss, one warm follow spot on the hero
    const xs = [-5, -3, -1, 1, 3, 5];
    xs.forEach((sx, i) => this.spots.push(StageKit.spot({ pos: [sx, 5.3, -1.25], target: [sx * 0.6, 0, 0.3], color: this.SCHEMES[0][i], angle: 13, intensity: 0.9, beat: 0.5,
      sway: { x: 0.9, z: 0.5, speed: 0.5 + 0.07 * i, phase: i * 1.7 } })));
    this.hero = StageKit.spot({ pos: [1.6, 5.6, 4.2], target: [0, 1, 0], color: '#fff3dc', angle: 12, intensity: 1.0, cone: 0.25, flare: false, beat: 0.15 });
    scene.add(StageKit.group);
    GFX.shadow.center = new T.Vector3(0, 1, -0.6); GFX.shadow.radius = 5.5;
  },

  // ---- the band ------------------------------------------------------------------------------------------------
  _actors(){
    const scene = this.scene, R = this.riff = Cast.spawn('riff', { faceSize: 512 });
    scene.add(R.root); StageKit.blob(R.root, 0.5); R.lookAt(this.cam.position); R.pose('lean');
    this._hp = new THREE.Vector3(0, 1, 0.3);
    if (!Assets.has('mannequin')) return;
    // stand-ins: the mannequin in one near-ink tone, no face, off the shadow and mirror passes
    const dark = Toon.material({ cls: 'cloth', color: '#261e58' }), DEG = Math.PI / 180;
    Rig.definePose('sj_sit', { move: { hips: [0, -0.4, 0] }, bones: { thigh: [-82, 0, 6], shin: { bend: 86 }, spine: [6, 0, 0] } });
    Rig.definePose('sj_drum_a', { use: ['stick_hit_R', 'stick_up_L'] }); Rig.definePose('sj_drum_b', { use: ['stick_up_R', 'stick_hit_L'] });
    Rig.definePose('sj_keys_a', { bones: { upperarm: [0, -34, -16], forearm: { bend: 66, twist: -50 } }, hands: 'relax' });
    Rig.definePose('sj_keys_b', { bones: { upperarm: [0, -30, -12], forearm: { bend: 76, twist: -50 }, chest: [4, 0, 0] }, hands: 'relax' });
    const stand = (x, y, z, ry) => { const inst = Assets.spawn('mannequin', { cast: false, reflect: false });
      inst.meshes.forEach(m => { if (m.userData.sjPart === 'face') m.visible = false; else m.material = dark; });
      inst.root.position.set(x, y, z); inst.root.rotation.y = ry * DEG; scene.add(inst.root); const rig = Rig.create(inst); this.band.push({ inst, rig }); return rig; };
    const bob = [{ at: 0, pose: 'bob_down', in: 0.16, ease: 'hit', over: 0.25, settle: 0.3, follow: 0.03 }, { at: 0.5, pose: 'bob_up', in: 0.3, ease: 'snap' }];
    const drum = stand(0.75, 0.36, -2.87, 0);
    drum.layer('body', { mask: 'body' }).to('sj_sit', { in: 0 });
    drum.layer('nod', { mask: 'spine,chest,neck,head', mode: 'add' }).loop([{ at: 0, pose: 'headbang_down', in: 0.18, ease: 'hit' }, { at: 0.5, pose: 'headbang_up', in: 0.3 }], 1);
    drum.layer('arms', { mask: 'arms' }).loop([{ at: 0, pose: 'sj_drum_a', in: 0.2, ease: 'hit', lead: true, follow: 0.02 }, { at: 0.5, pose: 'sj_drum_b', in: 0.2, ease: 'hit', lead: true, follow: 0.02 }], 1);
    const bass = stand(-2.15, 0, -1.2, 22);
    bass.layer('body', { mask: 'body' }).loop(bob, 1, 0.5); bass.layer('arms', { mask: 'arms' }).to('guitar_hold', { in: 0 }); bass.plant('foot_L'); bass.plant('foot_R');
    if (Assets.has('guitar')) { const g = Assets.spawn('guitar', { cast: false, reflect: false }); g.meshes.forEach(m => { m.material = dark; }); g.root.rotation.z = 0.5;
      this.band[1].inst.attach(g.root, 'chest', { pos: [0.05, -0.3, 0.2], scale: 1.0 }); }
    const keys = stand(2.95, 0, -1.75, -28);
    keys.layer('body', { mask: 'body' }).loop(bob, 1, 0.25); keys.layer('arms', { mask: 'arms' }).loop([{ at: 0, pose: 'sj_keys_b', in: 0.14, ease: 'hit' }, { at: 0.5, pose: 'sj_keys_a', in: 0.3 }], 1);
    keys.plant('foot_L'); keys.plant('foot_R');
  },

  // ---- the pit ---------------------------------------------------------------------------------------------------
  _crowd(){
    const T = THREE, N = this.nCrowd = GFX.tierName === 'low' ? 44 : 72;
    const body = new T.CapsuleGeometry(0.21, 0.56, 4, 10); body.translate(0, 0.49, 0);
    const head = new T.SphereGeometry(0.21, 12, 8); head.translate(0, 1.16, 0);
    const arm = new T.CapsuleGeometry(0.055, 0.42, 3, 6); arm.rotateZ(-0.22); arm.translate(0.27, 1.12, 0);
    const pos = [], nor = [], idx = []; let off = 0;
    for (const g of [body, head, arm]) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); off += g.attributes.position.count; }
    const bean = new T.BufferGeometry(); bean.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); bean.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); bean.setIndex(idx);
    const crowd = this.crowd = Toon.instanced(bean, N, { cls: 'cloth', outline: false, spots: false });
    const pen = new T.CapsuleGeometry(0.026, 0.15, 3, 6); pen.translate(0, 0.08, 0);
    const pens = this.pens = Toon.instanced(pen, N, { cls: 'emit', outline: false });
    const cols = ['#17123a', '#1c1446', '#141033', '#20184f', '#1a1340'], c = this._c, S = this.seats = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const row = i % 4, u = (i * 0.618034) % 1;
      S[i * 6] = (u * 2 - 1) * (5.4 + row * 0.5) + (row % 2 ? 0.18 : -0.12);              // x
      S[i * 6 + 1] = 2.5 + row * 0.5 + ((i * 0.37) % 1) * 0.25;                             // z
      S[i * 6 + 2] = (i * 0.777) % 1;                                                        // phase
      S[i * 6 + 3] = 0.9 + ((i * 0.29) % 1) * 0.26;                                          // size
      S[i * 6 + 4] = (i * 0.431) % 1;                                                        // how early this one raises a light (0 = always)
      S[i * 6 + 5] = i % this.PEN.length;
      crowd.setColorAt(i, c.set(cols[i % cols.length])); pens.setColorAt(i, c.set(this.PEN[i % this.PEN.length])); }
    crowd.instanceColor.needsUpdate = true; pens.instanceColor.needsUpdate = true;
    this.scene.add(crowd, pens);
  },
  _crowdFrame(beat, dt){
    const N = this.nCrowd, S = this.seats, m = this._m, v = this._v, s = this._s, q = this._q, e = this._e, crowd = this.crowd, pens = this.pens;
    const amp = 0.07 + 0.035 * this.level + (this.encore ? 0.06 : 0) + this.jump * 0.25, show = this.encore ? 1.01 : 0.3 + 0.18 * this.level;
    for (let i = 0; i < N; i++) { const k = i * 6, ph = beat + S[k + 2] * 0.18, f = ph - Math.floor(ph), j = (1 - f) * (1 - f) * amp * S[k + 3], sz = S[k + 3];
      const y = -1.3 + S[k + 1] * 0.03 + j; q.identity();
      m.compose(v.set(S[k], y, S[k + 1]), q, s.set(sz, sz * (1 + j * 0.5), sz)); crowd.setMatrixAt(i, m);
      const on = S[k + 4] < show ? 1 : 0, sw = Math.sin((beat * 0.5 + S[k + 2]) * Math.PI) * 0.42;
      q.setFromEuler(e.set(0, 0, sw - 0.22));
      m.compose(v.set(S[k] + (0.3 + sw * 0.1) * sz, y + 1.36 * sz * (1 + j * 0.5), S[k + 1]), q, s.setScalar(on * (0.9 + (1 - f) * 0.3))); pens.setMatrixAt(i, m); }
    crowd.instanceMatrix.needsUpdate = true; pens.instanceMatrix.needsUpdate = true;
    if (this.jump > 0) this.jump = Math.max(0, this.jump - dt * 2.2);
  },

  // ---- a run -----------------------------------------------------------------------------------------------------
  reset(track){
    this.track = track || null; this.B = track ? track.beatsPerBar : 4; this.attract = !track; this.done = false; this.encore = false; this.level = 0; this.bn = -999;
    this.stopT = 0; this.shake = 0; this.punch = 0; this.jump = 0; this.dim = 0; this.dipBack = null; this.kickUntil = null; this.prepId = -1; this.nextT = 0; this.scheme = 0;
    if (!this.ok) return;
    this.portrait = innerHeight > innerWidth;
    const R = this.riff; R.pose('lean', this.O.out); R.hype(0); R.express('smirk'); R.strum(-1);
    this._scheme(0); this._cut(this.attract ? 'attract' : 'hero', 0);
    if (typeof VFX !== 'undefined' && VFX.clear) VFX.clear();
  },
  _cut(name, beat){ const set = this.SHOTS[this.portrait ? 'port' : 'land']; this.shot = set[name] || set.hero; this.shotName = name; this.shotFrom = beat; },
  _scheme(i){ this.scheme = i; },
  _hand(out){ const R = this.riff; if (R.guitar) { R.rig.worldPos('att_hand_R', out); out.z += 0.12; } else out.set(0, 1, 0.3); return out; },

  strum(dir){
    if (!this.ok) return;
    if (!dir) dir = -this.lastDir;
    this.lastDir = dir; this.riff.strum(dir);
  },

  event(e, st){
    if (!this.ok) return;
    const R = this.riff, O = this.O, t = e.type, beat = e.beat;
    if (t === 'hit') {
      if (e.kind !== 'rest') this.strum(e.dir === 'U' ? -1 : 1);
      const p = this._hand(this._hp), tg = this.track && this.track.targets[e.target], big = tg && (tg.accent >= 2 || tg.gate || tg.finisher);
      const k = Math.min(1, Math.max(0.42, this.cam.position.distanceTo(p) / 6)); O.pRing.size = 0.42 * k; O.pStars.size = 0.1 * k; O.gRing.size = 0.34 * k;
      if (e.grade === 'perfect') { VFX.ring(p, O.pRing); VFX.stars(p, O.pStars); VFX.burst(p, O.pBurst); this.shake = Math.max(this.shake, big ? 1 : 0.55); if (big) this.stopT = 0.05; if (this.kickUntil == null) R.express('rock', O.eHit); GFX.beat(big ? 1 : 0.6); }
      else if (e.grade === 'great') { VFX.ring(p, O.gRing); VFX.burst(p, O.gBurst); if (big && this.kickUntil == null) R.express('grin', O.eHit); GFX.beat(0.4); }
      else if (e.grade !== 'sloppy') VFX.burst(p, O.oBurst);
    }
    else if (t === 'miss') { if (this.kickUntil == null) R.express('flinch', O.eMiss); this.dim = 1; VFX.burst(this._hand(this._hp), O.missBurst); }
    else if (t === 'ghost' || t === 'extra') this.strum(0);
    else if (t === 'lock') { const p = this._v2; if (R.guitar) R.rig.worldPos('att_hand_L', p); else p.set(0.4, 1.3, 0.3); VFX.ring(p, O.lockRing); VFX.stars(p, O.lockStars); R.express('locked', O.eHit); }
    else if (t === 'wrong') R.express('flat', O.eLong);
    else if (t === 'buzz' || t === 'comboBreak') R.express('sheepish', O.eLong);
    else if (t === 'combo') {
      VFX.confetti(this._v.set(-3.4, 3.3, 0.6), O.conf); VFX.confetti(this._v.set(3.4, 3.3, 0.6), O.conf); VFX.speedLines(this._v.set(0, 1.2, 0.4), O.lines); this.jump = 1; this.punch = 1;
      if (e.n === 10 || e.n % 20 === 0) this._kick(beat, 2);
    }
    else if (t === 'levelUp') { this.level = e.level; R.hype(e.level); VFX.shock(this._v.set(0, 0.04, 0), e.level >= 4 ? O.shockGold : O.shock); this.jump = 1; this.punch = 1; if (this.kickUntil == null) R.express('yell', O.eLong); GFX.beat(1.4); }
    else if (t === 'levelDown') { this.level = e.level; R.hype(e.level); }
    else if (t === 'sectionStart') {
      this._scheme(e.section % this.SCHEMES.length);
      if (!this.encore) this._cut(e.section === 0 ? 'hero' : e.intensity >= 3 ? (e.section % 2 ? 'low' : 'close') : this.CYCLE[e.section % this.CYCLE.length], beat);
    }
    else if (t === 'encoreStart') { this.encore = true; this._cut('encore', beat); this._kick(beat, 2); this.jump = 1.4; GFX.beat(1.6);
      VFX.confetti(this._v.set(-3.4, 3.6, 0.6), O.confBig); VFX.confetti(this._v.set(3.4, 3.6, 0.6), O.confBig); VFX.shock(this._v.set(0, 0.04, 0), O.shockGold); }
    else if (t === 'encoreEnd') { this.encore = false; this._cut('hero', beat); }
    else if (t === 'encoreReady') { GFX.beat(1.2); this.punch = 0.6; }
    else if (t === 'finisher') { this._kick(beat, 99); VFX.confetti(this._v.set(0, 3.8, 0.8), O.confBig); this.shake = 1; }
    else if (t === 'finish') { this.done = true; this.encore = false; this._cut('final', beat); if (this.kickUntil == null) this._kick(beat, 99); R.express(e.result && e.result.medal === 'tryagain' ? 'sheepish' : 'camera'); }
  },
  _kick(beat, len){ const R = this.riff; R.pose('kickstand', this.O.kick); R.express('rock', this.O.eLong); this.kickUntil = beat + len; this.dipBack = null; R.rig.kick(1.4); R.rig.bounce(-0.06);
    if (this.portrait && !this.encore && !this.done) this._cut('kick', beat); },

  _onBeat(bn){
    const R = this.riff, B = this.B, bi = ((bn % B) + B) % B, L = this.level;
    GFX.beat((bi === 0 ? 0.75 : 0.4) + 0.1 * L);
    this.bob = bi === 0 ? 1 : 0.5;
    if (this.kickUntil == null && !this.done && (bi === 0 || (L >= 1 && bi === 2) || L >= 3 || this.encore)) { R.pose('lean_dip', this.O.dip); this.dipBack = bn + 0.42; R.rig.kick(0.5 + 0.15 * L); }
    this.signPulse = 1;
  },

  frame(beat, dt, st){
    if (!this.ok) return;
    const R = this.riff, T = this.track;
    const port = innerHeight > innerWidth; if (port !== this.portrait) { this.portrait = port; this._cut(this.shotName, this.shotFrom); }
    // hit-stop: the picture holds for a few frames, the music does not
    let vb = beat, dv = dt;
    if (this.stopT > 0) { this.stopT -= dt; vb = this.vb; dv = 0; } else this.vb = beat;
    const bn = Math.floor(beat); if (bn !== this.bn) { this.bn = bn; this._onBeat(bn); }
    if (this.dipBack != null && beat >= this.dipBack) { this.dipBack = null; if (this.kickUntil == null) R.pose('lean', this.O.back); }
    if (this.kickUntil != null && beat >= this.kickUntil && !this.done) { this.kickUntil = null; R.pose('lean', this.O.out); if (this.shotName === 'kick') this._cut('hero', beat); }
    // the strumming hand winds up for the next target (up before a down stroke, down before an up stroke)
    if (T) { const tg = T.targets; let i = this.nextT; while (i < tg.length && tg[i].beat < beat - 0.05) i++; this.nextT = i;
      if (i < tg.length && i !== this.prepId && tg[i].beat - beat < 0.3 && tg[i].dir) { this.prepId = i; const want = tg[i].dir === 'U' ? 1 : -1; if (R._strumT !== want) R._strumT = want * 0.85; } }
    R.update(vb, dv);
    for (let i = 0; i < this.band.length; i++) this.band[i].rig.update(vb, dv);
    this._crowdFrame(vb, dv);
    this._lights(dt); this._camera(beat, dt);
    GFX.render(dt);
  },
  _lights(dt){
    const k = 1 - Math.exp(-6 * dt), cols = this._col[this.encore ? this.SCHEMES.length : this.scheme], L = this.level;
    if (this.dim > 0) this.dim = Math.max(0, this.dim - dt * 3.5);
    const base = (0.65 + 0.2 * L + (this.encore ? 0.5 : 0)) * (1 - 0.45 * this.dim);
    for (let i = 0; i < this.spots.length; i++) { const s = this.spots[i]; s.color.lerp(cols[i], k); s.intensity += (base * (i % 2 ? 0.85 : 1.1) - s.intensity) * k; s.beat = 0.35 + 0.12 * L; }
    this.hero.intensity += ((this.attract ? 0.8 : 1.0 + 0.08 * L) * (1 - 0.3 * this.dim) - this.hero.intensity) * k;
    if (this.signPulse > 0) this.signPulse = Math.max(0, this.signPulse - dt * 3);
    const g = 1.15 + 0.5 * this.signPulse + 0.12 * L; this.sign.material.color.setRGB(g, g, g);
  },
  _camera(beat, dt){
    const s = this.shot, cam = this.cam, v = this._v, look = this._look;
    const prog = Math.min(1, Math.max(0, (beat - this.shotFrom) / 16)), push = s[7] * prog + 0.035 * this.punch;
    if (this.bob > 0) this.bob = Math.max(0, this.bob - dt * 5); if (this.punch > 0) this.punch = Math.max(0, this.punch - dt * 2.6); if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 5.5);
    look.set(s[3], s[4], s[5]); v.set(s[0], s[1], s[2]).lerp(look, push);
    const t = performance.now() / 1000, sh = this.shake * this.shake * 0.035;
    v.x += Math.sin(t * 0.31) * 0.05 + Math.sin(t * 71) * sh; v.y += Math.sin(t * 0.23) * 0.02 - this.bob * 0.014 + Math.cos(t * 83) * sh;
    cam.position.copy(v); cam.up.set(Math.sin(s[8] * Math.PI / 180), Math.cos(s[8] * Math.PI / 180), 0); cam.lookAt(look);
    const fov = s[6] - 0.9 * this.punch; if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  },
};
