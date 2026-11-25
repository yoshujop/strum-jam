// ============================================================================================================
// ShowHud: the HUD of the new game, drawn over the 3D stage (DOM + one 2D canvas for the strum lane).
// ============================================================================================================
//   ShowHud.mount(root)                 builds the DOM once inside #scr-show (styles included)
//   ShowHud.start(track, chart, opts)   a new run: lane, chord card, section ticks. opts: { mode, title }
//   ShowHud.event(e, state)             Show events: graded words at the strike line, LOCKED stamp, commands...
//   ShowHud.frame(beat, state)          every frame: the lane, meters, the chord card's countdown
//   ShowHud.results(result, extra)      the results sheet (medal, stars, sections, tough chords)
//   ShowHud.show(on)                    the in-run HUD on / off
//
// The lane: targets scroll right to left to the strike ring. Down strokes are teal arrows pointing down, up strokes are
// yellow arrows pointing up, accents are bigger, a mute is a coral X, a hold drags a bar, a rest is a dashed ring, and the
// first strum of a new chord (a gate) rides a ticket with the chord's name. The word for a strum (PERFECT / GREAT / GOOD /
// OK / MISS) pops at the ring the instant it lands; the chord's LOCKED stamp comes later, when the note model has heard it.
// Per frame: one canvas redraw, transforms and a few text nodes that only change when their value does. No layout reads.
// ============================================================================================================
const ShowHud = {
  root: null, el: {}, track: null, chart: null, mode: 'tap', lane: null, lx: null, W: 0, H: 0, dpr: 1, strikeX: 0, laneY: 0, ppb: 80, look: 4, portrait: false,
  st: null, hitT: null, gr: null, i0: 0, evs: [], ci: -1, nextBeat: 0, last: {}, bnShown: -99, words: [], wi: 0, miss: {}, total: {}, pulse: 0, encOn: false,
  GRADES: ['perfect', 'great', 'good', 'ok', 'sloppy'], WORD: { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', ok: 'OK', sloppy: 'SLOPPY', miss: 'MISS' },
  COL: { perfect: '#FFCE3A', great: '#2EC4B6', good: '#FFF7E6', ok: '#6CC8FF', sloppy: '#9a95b8', miss: '#FF5E7E' },
  LEVEL_COL: ['#6CC8FF', '#2EC4B6', '#FFCE3A', '#FF8A1F', '#FF5E7E'],
  CSS: `
:root{--sab:env(safe-area-inset-bottom,0px)}
#scr-show{position:fixed;inset:0;z-index:40;background:radial-gradient(120% 90% at 50% 20%,#3b1d7a,#120d2e 70%);overflow:hidden;color:#FFF7E6;font-family:var(--ui);user-select:none;-webkit-user-select:none;touch-action:manipulation}
#show-gl{position:absolute;inset:0;width:100%;height:100%;display:block}
#sh-hud{position:absolute;inset:0;pointer-events:none}
#sh-hud.enc::after{content:'';position:absolute;inset:0;border:6px solid #FFCE3A;box-shadow:inset 0 0 60px rgba(255,206,58,.55);pointer-events:none;animation:shEnc .5s ease-in-out infinite alternate}
@keyframes shEnc{to{box-shadow:inset 0 0 90px rgba(255,206,58,.8)}}
.sh-ink{-webkit-text-stroke:6px #1E1B2E;paint-order:stroke fill;text-shadow:0 4px 0 #1E1B2E}
.sh-top{position:absolute;left:0;right:0;top:0;display:grid;grid-template-columns:auto minmax(0,1fr) minmax(120px,30%) auto;align-items:start;gap:12px;padding:calc(10px + env(safe-area-inset-top)) calc(14px + env(safe-area-inset-right)) 0 calc(14px + env(safe-area-inset-left))}
.sh-pause{pointer-events:auto;width:46px;height:46px;border:3px solid #1E1B2E;border-radius:14px;background:#FFF7E6;box-shadow:0 4px 0 #1E1B2E;font:900 18px/1 var(--ui);color:#1E1B2E;cursor:pointer}
.sh-song{min-width:0;justify-self:start;max-width:100%;background:#1E1B2E;border:3px solid #1E1B2E;border-radius:14px;padding:5px 12px 8px;box-shadow:0 4px 0 rgba(0,0,0,.35)}
.sh-song b{display:block;font:400 19px/1.15 var(--display);color:#FFCE3A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sh-song span{display:block;font-weight:700;font-size:12.5px;line-height:1.2;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sh-prog{position:relative;display:block;height:6px;margin-top:5px;border-radius:4px;background:#3A3552;overflow:hidden;min-width:150px}
.sh-prog i{position:absolute;inset:0;background:#2EC4B6;transform-origin:0 50%;transform:scaleX(0)}
.sh-prog s{position:absolute;top:0;bottom:0;width:2px;background:#1E1B2E}
.sh-hype{justify-self:center;width:100%;max-width:330px;padding-top:3px;text-align:center}
.sh-hype-bar{position:relative;height:20px;border:3px solid #1E1B2E;border-radius:12px;background:#2a2350;overflow:hidden;box-shadow:0 4px 0 rgba(0,0,0,.35)}
.sh-hype-bar i{position:absolute;inset:0;background:#6CC8FF;transform-origin:0 50%;transform:scaleX(0);transition:background .3s}
.sh-hype-bar s{position:absolute;top:0;bottom:0;width:3px;background:#1E1B2E;opacity:.75}
.sh-hype span{display:inline-block;margin-top:3px;font:400 15px/1 var(--display);letter-spacing:.3px;-webkit-text-stroke:4px #1E1B2E;paint-order:stroke fill}
.sh-score{text-align:right;min-width:104px}
.sh-score b{display:block;font:400 34px/1 var(--display);-webkit-text-stroke:6px #1E1B2E;paint-order:stroke fill;text-shadow:0 3px 0 #1E1B2E}
.sh-score span{display:inline-block;margin-top:2px;font:400 17px/1.1 var(--display);color:#FFCE3A;-webkit-text-stroke:5px #1E1B2E;paint-order:stroke fill;min-height:19px}
.sh-score span em{font-style:normal;color:#FF8FC7;margin-left:6px}
#sh-lane{position:absolute;left:0;right:0;bottom:0;width:100%;display:block;pointer-events:none}
.sh-card{position:absolute;left:calc(14px + env(safe-area-inset-left));top:86px;display:flex;align-items:flex-start;gap:8px}
.sh-now,.sh-next{background:#FFF7E6;color:#1E1B2E;border:3px solid #1E1B2E;border-radius:16px;box-shadow:0 5px 0 #1E1B2E;text-align:center;padding:4px 6px 2px}
.sh-now{width:132px}.sh-now b{display:block;font:400 30px/1.05 var(--display)}.sh-now svg{display:block;width:100%;height:auto}
.sh-next{width:84px;background:#e9dfc8;transform-origin:0 0;margin-top:14px}.sh-next small{display:block;font-weight:800;font-size:10.5px;letter-spacing:.6px;opacity:.7}.sh-next b{display:block;font:400 19px/1.05 var(--display)}
.sh-next svg{display:block;width:100%;height:auto}.sh-next.soon{background:#FFCE3A;animation:shSoon .3s ease-in-out infinite alternate}
@keyframes shSoon{to{transform:scale(1.07) rotate(-2deg)}}
.sh-pips{display:flex;gap:3px;justify-content:center;margin:2px 0 4px}.sh-pips i{width:9px;height:9px;border-radius:50%;border:2px solid #1E1B2E;background:#1E1B2E}.sh-pips i.off{background:transparent;opacity:.4}
.sh-stamp{position:absolute;left:calc(20px + env(safe-area-inset-left));top:270px;font:400 30px/1 var(--display);padding:6px 14px 8px;border:5px solid currentColor;border-radius:12px;color:#2EC4B6;background:rgba(30,27,46,.88);transform:rotate(-9deg);opacity:0;white-space:nowrap}
.sh-enc{position:absolute;right:calc(16px + env(safe-area-inset-right));bottom:150px;width:92px;height:92px;border-radius:50%;border:4px solid #1E1B2E;background:conic-gradient(#FFCE3A calc(var(--p,0)*1%),#2a2350 0);box-shadow:0 5px 0 #1E1B2E;display:grid;place-items:center;pointer-events:auto;cursor:pointer;padding:0;color:#FFF7E6;opacity:.92}
.sh-enc::before{content:'';position:absolute;inset:9px;border-radius:50%;background:#1E1B2E}
.sh-enc span{position:relative;font:400 14px/1.05 var(--display);text-align:center}.sh-enc small{display:block;font:800 9.5px/1.3 var(--ui);opacity:.75;letter-spacing:.4px}
.sh-enc.ready{animation:shReady .32s ease-in-out infinite alternate;opacity:1}.sh-enc.ready::before{background:#FF5E7E}.sh-enc.ready span{font-size:16px}
.sh-enc.live::before{background:#FFCE3A}.sh-enc.live span{color:#1E1B2E}
@keyframes shReady{to{transform:scale(1.13) rotate(4deg)}}
.sh-w{position:absolute;left:0;top:0;font:400 46px/1 var(--display);white-space:nowrap;opacity:0;will-change:transform,opacity;text-align:center}
.sh-w small{display:block;font:800 13px/1 var(--ui);letter-spacing:1.5px;-webkit-text-stroke:4px #1E1B2E;margin-top:2px}
.sh-cmd{position:absolute;left:50%;top:38%;font:400 clamp(54px,11vw,118px)/1 var(--display);white-space:nowrap;opacity:0;color:#FFCE3A;-webkit-text-stroke:10px #1E1B2E;paint-order:stroke fill;text-shadow:0 7px 0 #1E1B2E;will-change:transform,opacity}
.sh-hint{position:absolute;left:50%;bottom:150px;transform:translateX(-50%);background:#1E1B2E;border-radius:12px;padding:6px 14px;font-weight:800;font-size:14px;white-space:nowrap;transition:opacity .4s}
.sh-over{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:calc(12px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left));background:rgba(18,13,46,.55)}
.sh-panel{background:#FFF7E6;color:#1E1B2E;border:4px solid #1E1B2E;border-radius:24px;box-shadow:0 8px 0 #1E1B2E;padding:16px 18px;max-height:100%;overflow:auto;-webkit-overflow-scrolling:touch}
.sh-panel h2{margin:0;font:400 34px/1 var(--display)}.sh-panel h3{margin:10px 0 5px;font:800 12px/1 var(--ui);letter-spacing:1.2px;text-transform:uppercase;opacity:.65}
.sh-x{position:absolute;right:12px;top:10px}
#sh-pick{justify-content:flex-start;background:linear-gradient(90deg,rgba(18,13,46,.72),rgba(18,13,46,0) 62%)}
#sh-pick .sh-panel{position:relative;width:min(470px,100%);display:flex;flex-direction:column;gap:2px}
.sh-tag{display:inline-block;background:#FF5E7E;color:#FFF7E6;border:3px solid #1E1B2E;border-radius:10px;padding:1px 9px;font-weight:800;font-size:12px;transform:rotate(-3deg);margin-left:8px;vertical-align:middle}
.sh-list{flex:1 1 auto;min-height:110px;max-height:232px;overflow:auto;border:3px solid #1E1B2E;border-radius:14px;background:#fff;-webkit-overflow-scrolling:touch}
.sh-list button{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;width:100%;border:0;border-bottom:2px solid #e9dfc8;background:none;padding:7px 10px;text-align:left;font:inherit;color:inherit;cursor:pointer;align-items:center}
.sh-list button b{font-weight:800;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}.sh-list button small{font-weight:600;opacity:.7;font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sh-list button i{font-style:normal;font-weight:800;font-size:11.5px;background:#e9dfc8;border-radius:8px;padding:2px 7px;white-space:nowrap}
.sh-list button.on{background:#FFCE3A}.sh-list button.on i{background:#1E1B2E;color:#FFF7E6}
.sh-seg{display:flex;border:3px solid #1E1B2E;border-radius:13px;overflow:hidden;background:#fff}
.sh-seg button{flex:1;border:0;border-right:3px solid #1E1B2E;background:none;font:800 14px/1.1 var(--ui);color:inherit;padding:8px 4px;cursor:pointer;min-height:40px}.sh-seg button:last-child{border-right:0}
.sh-seg button.on{background:#2EC4B6}.sh-seg button small{display:block;font-weight:700;font-size:10.5px;opacity:.75}
.sh-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.sh-row>*{flex:1 1 0}
.sh-lat{display:flex;align-items:center;gap:6px;font-weight:800;font-size:13px;margin-top:8px}.sh-lat button{width:34px;height:34px;min-height:0;border:3px solid #1E1B2E;border-radius:10px;background:#fff;font:900 16px/1 var(--ui);cursor:pointer;color:inherit}
.sh-lat span{flex:1}.sh-lat output{min-width:58px;text-align:center}
.sh-go{margin-top:10px;width:100%;min-height:54px;font:400 26px/1 var(--display)!important;background:#FF5E7E!important;color:#FFF7E6!important}
.sh-note{font-size:12px;font-weight:700;opacity:.7;margin:6px 0 0}
#sh-load{position:absolute;right:18px;bottom:16px;background:#1E1B2E;border-radius:12px;padding:6px 14px;font-weight:800;font-size:13px}
#sh-pausebox .sh-panel{width:min(360px,100%);text-align:center}#sh-pausebox .btn{width:100%;margin-top:9px}
#sh-res{justify-content:flex-start;background:linear-gradient(90deg,rgba(18,13,46,.6),rgba(18,13,46,0) 80%)}#sh-res .sh-panel{width:min(700px,100%)}
.sh-res-grid{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:4px 22px}
.sh-medal{display:flex;align-items:center;gap:14px}.sh-medal svg{width:104px;height:104px;flex:none}
.sh-medal h2{font-size:40px}.sh-stars{font-size:26px;letter-spacing:2px;color:#d9cfb6;line-height:1.1}.sh-stars b{color:#FFB020;-webkit-text-stroke:1.5px #1E1B2E}
.sh-big{display:flex;gap:8px;margin-top:10px}.sh-big div{flex:1;background:#fff;border:3px solid #1E1B2E;border-radius:14px;padding:5px 4px;text-align:center}
.sh-big b{display:block;font:400 23px/1.1 var(--display)}.sh-big small{font-weight:800;font-size:10.5px;letter-spacing:.6px;text-transform:uppercase;opacity:.65}
.sh-chips{display:flex;flex-wrap:wrap;gap:5px}.sh-chips span{border:2.5px solid #1E1B2E;border-radius:10px;padding:1px 8px;font-weight:800;font-size:12.5px;background:#fff}
.sh-secs{display:grid;gap:4px}.sh-secs div{display:grid;grid-template-columns:minmax(0,1fr) 74px auto;gap:8px;align-items:center;font-weight:800;font-size:13.5px}
.sh-secs i{display:block;height:9px;border-radius:5px;background:#e3d9c0;overflow:hidden}.sh-secs i u{display:block;height:100%;background:#2EC4B6}
.sh-secs em{font-style:normal;font-size:11.5px;border:2.5px solid #1E1B2E;border-radius:9px;padding:0 7px;min-width:66px;text-align:center}
.m-perfect{background:#FFCE3A}.m-superb{background:#2EC4B6}.m-ok{background:#fff}.m-tryagain{background:#FF8FA6}
.sh-tough{display:flex;gap:8px}.sh-tough div{width:84px;text-align:center;background:#fff;border:3px solid #1E1B2E;border-radius:12px;padding:2px 3px}.sh-tough b{font:400 18px/1.1 var(--display);display:block}
.sh-tough small{font-weight:800;font-size:10.5px;display:block;line-height:1.2;padding-bottom:2px}.sh-tough svg{width:100%;height:auto;display:block}
.sh-btns{display:flex;gap:9px;margin-top:13px;flex-wrap:wrap}.sh-btns .btn{flex:1 1 0;white-space:nowrap}.sh-btns .btn.go{background:#FF5E7E;color:#FFF7E6;flex:1.4 1 0}
.sh-time{font-weight:700;font-size:12.5px;margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}.sh-time .btn{min-height:32px;padding:2px 10px;font-size:12.5px}
@media (orientation:portrait){
  .sh-top{grid-template-columns:auto minmax(0,1fr) auto;gap:8px;padding-left:calc(10px + env(safe-area-inset-left));padding-right:calc(10px + env(safe-area-inset-right))}
  .sh-hype{grid-column:1/-1;grid-row:2;max-width:none;display:flex;align-items:center;gap:8px;padding-top:0}.sh-hype-bar{flex:1;height:16px}.sh-hype span{margin:0;font-size:13px;min-width:92px;text-align:right}
  .sh-score b{font-size:27px}.sh-score span{font-size:14px}.sh-score{min-width:84px}
  .sh-song b{font-size:15px}.sh-song{padding:4px 9px 6px}.sh-prog{min-width:90px}
  .sh-pause{width:42px;height:42px}
  .sh-card{top:auto;bottom:calc(158px + env(safe-area-inset-bottom));left:calc(8px + env(safe-area-inset-left));gap:6px;align-items:flex-end}
  .sh-now{width:94px;border-radius:13px}.sh-now b{font-size:22px}.sh-next{width:62px;margin:0;border-radius:12px}.sh-next b{font-size:15px}.sh-next small{font-size:9px}
  .sh-stamp{top:auto;bottom:calc(326px + env(safe-area-inset-bottom));left:calc(12px + env(safe-area-inset-left));font-size:24px}
  .sh-enc{bottom:calc(160px + env(safe-area-inset-bottom));right:calc(10px + env(safe-area-inset-right));width:78px;height:78px}.sh-enc span{font-size:12px}
  .sh-w{font-size:36px}.sh-hint{bottom:calc(300px + env(safe-area-inset-bottom));font-size:12.5px}
  #sh-pick{align-items:flex-end;background:linear-gradient(0deg,rgba(18,13,46,.8),rgba(18,13,46,0) 75%);padding-left:8px;padding-right:8px}
  #sh-pick .sh-panel{width:100%;padding:12px 12px}.sh-list{max-height:176px}.sh-panel h2{font-size:28px}
  .sh-res-grid{grid-template-columns:minmax(0,1fr)}.sh-medal svg{width:80px;height:80px}.sh-medal h2{font-size:32px}
  #sh-res{align-items:flex-end;background:linear-gradient(0deg,rgba(18,13,46,.7),rgba(18,13,46,0) 70%)}#sh-res .sh-panel{padding:12px;max-height:64%}
}
@media (orientation:landscape) and (max-height:480px){
  .sh-card{top:62px;gap:6px}.sh-now{width:86px;border-radius:13px}.sh-now b{font-size:20px}.sh-next{width:58px;margin-top:6px;border-radius:12px}.sh-next b{font-size:14px}.sh-next small{font-size:9px}
  .sh-stamp{top:74px;left:calc(180px + env(safe-area-inset-left));font-size:22px}.sh-enc{width:72px;height:72px;bottom:116px}.sh-enc span{font-size:12px}
  .sh-song b{font-size:15px}.sh-song{padding:3px 9px 6px}.sh-score b{font-size:26px}.sh-score span{font-size:14px}.sh-hype-bar{height:16px}.sh-hype span{font-size:13px}
  .sh-pause{width:42px;height:42px}.sh-hint{bottom:114px;font-size:12.5px}.sh-list{max-height:92px}.sh-panel{padding:10px 14px}.sh-panel h2{font-size:26px}
  .sh-medal svg{width:70px;height:70px}.sh-medal h2{font-size:30px}.sh-big b{font-size:19px}.sh-btns{margin-top:8px}
}
`,

  mount(root){
    if (this.root) return;
    this.root = root;
    const st = document.createElement('style'); st.textContent = this.CSS; document.head.appendChild(st);
    const hud = document.createElement('div'); hud.id = 'sh-hud'; hud.hidden = true;
    hud.innerHTML = `<canvas id="sh-lane" aria-hidden="true"></canvas>
<div class="sh-top"><button class="sh-pause" id="sh-pause-btn" type="button" aria-label="Pause">❚❚</button>
<div class="sh-song"><b id="sh-title"></b><span id="sh-sec"></span><i class="sh-prog" id="sh-progbox"><i id="sh-prog"></i></i></div>
<div class="sh-hype"><div class="sh-hype-bar"><i id="sh-hype-fill"></i><s style="left:18%"></s><s style="left:40%"></s><s style="left:62%"></s><s style="left:85%"></s></div><span id="sh-level">Warming up</span></div>
<div class="sh-score"><b id="sh-score">0</b><span id="sh-combo"></span></div></div>
<div class="sh-card" id="sh-card"><div class="sh-now"><b id="sh-now-name"></b><div id="sh-now-svg"></div></div><div class="sh-next" id="sh-next"><small>NEXT</small><b id="sh-next-name"></b><div class="sh-pips" id="sh-pips"><i></i><i></i><i></i><i></i></div><div id="sh-next-svg"></div></div></div>
<div class="sh-stamp" id="sh-stamp"></div>
<button class="sh-enc" id="sh-enc" type="button" aria-label="Encore"><span id="sh-enc-t">ENCORE<small></small></span></button>
<div class="sh-hint" id="sh-hint"></div>
<div id="sh-words"></div><div class="sh-cmd" id="sh-cmd"></div>`;
    root.appendChild(hud);
    const ids = ['sh-hud', 'sh-lane', 'sh-title', 'sh-sec', 'sh-prog', 'sh-progbox', 'sh-hype-fill', 'sh-level', 'sh-score', 'sh-combo', 'sh-card', 'sh-now-name', 'sh-now-svg', 'sh-next', 'sh-next-name', 'sh-next-svg', 'sh-pips', 'sh-stamp', 'sh-enc', 'sh-enc-t', 'sh-hint', 'sh-words', 'sh-cmd', 'sh-pause-btn'];
    for (const id of ids) this.el[id.slice(3).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = document.getElementById(id);
    for (let i = 0; i < 5; i++) { const w = document.createElement('div'); w.className = 'sh-w sh-ink'; this.el.words.appendChild(w); this.words.push(w); }
    this.lane = this.el.lane; this.lx = this.lane.getContext('2d');
    this.pips = [...this.el.pips.children];
    // arrow shapes, unit size (about 1 x 1), pointing down; drawn scaled
    const a = this.pArrow = new Path2D(); a.moveTo(-0.2, -0.5); a.lineTo(0.2, -0.5); a.lineTo(0.2, 0.02); a.lineTo(0.47, 0.02); a.lineTo(0, 0.52); a.lineTo(-0.47, 0.02); a.lineTo(-0.2, 0.02); a.closePath();
    const x = this.pX = new Path2D(); const k = 0.16, r = 0.44;
    x.moveTo(-r, -r + k); x.lineTo(-r + k, -r); x.lineTo(0, -k); x.lineTo(r - k, -r); x.lineTo(r, -r + k); x.lineTo(k, 0); x.lineTo(r, r - k); x.lineTo(r - k, r); x.lineTo(0, k); x.lineTo(-r + k, r); x.lineTo(-r, r - k); x.lineTo(-k, 0); x.closePath();
    addEventListener('resize', () => this.layout());
  },
  show(on){ this.el.hud.hidden = !on; if (on) this.layout(); },

  layout(){
    if (!this.root || this.el.hud.hidden) return;
    const W = this.root.clientWidth, Hs = this.root.clientHeight, port = this.portrait = Hs > W, low = !port && Hs <= 480;
    let safe = 0; try { safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0; } catch (e) {}
    const H = (port ? 146 : low ? 102 : 128) + safe, dpr = this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = W; this.H = H; this.safe = safe;
    this.lane.style.height = H + 'px'; this.lane.width = Math.round(W * dpr); this.lane.height = Math.round(H * dpr);
    this.strikeX = Math.round(port ? W * 0.2 : Math.max(150, W * 0.17)); this.laneY = Math.round((H - safe) * 0.56);
    const bpm = this.track ? this.track.bpm : 100, sec = port ? 1.9 : 2.7;
    this.look = sec * bpm / 60; this.ppb = (W - this.strikeX - 20) / this.look;
    this.wordY = Hs - H - (port ? 6 : low ? 44 : 58); this.low = low;      // phones: on the lane's top edge, under the chord card
  },

  start(track, chart, o){
    o = o || {};
    this.track = track; this.chart = chart; this.mode = o.mode || 'tap';
    const N = track.targets.length;
    this.st = new Uint8Array(N); this.hitT = new Float32Array(N); this.gr = new Uint8Array(N); this.i0 = 0; this.callI = 0;
    this.evs = chart ? chart.events.filter(e => !e.rest && e.v) : []; this.ci = -2; this.last = {}; this.bnShown = -99; this.miss = {}; this.total = {}; this.encOn = false; this.pulse = 0;
    for (const t of track.targets) if (t.chord) this.total[t.chord] = (this.total[t.chord] || 0) + 1;
    const E = this.el;
    E.title.textContent = o.title || track.title || ''; E.sec.textContent = 'Get ready'; E.score.textContent = '0'; E.combo.textContent = ''; E.level.textContent = 'Warming up';
    E.hypeFill.style.transform = 'scaleX(0)'; E.hypeFill.style.background = this.LEVEL_COL[0]; E.prog.style.transform = 'scaleX(0)';
    E.enc.className = 'sh-enc'; E.enc.style.setProperty('--p', 0); E.enc.hidden = !!track.noEncore; E.encT.firstChild.nodeValue = 'ENCORE'; E.encT.lastChild.textContent = '';
    E.hud.classList.remove('enc'); E.stamp.style.opacity = 0; E.cmd.style.opacity = 0;
    E.hint.textContent = this.mode === 'mic' ? 'Strum your guitar on the arrows' : ('ontouchstart' in window ? 'Tap anywhere on the arrows' : 'SPACE on the arrows  ·  ↓ ↑ for bonus style');
    E.hint.style.opacity = 1;
    E.progbox.querySelectorAll('s').forEach(s => s.remove());
    const len = track.endBeat - track.startBeat;
    track.sections.forEach((s, i) => { if (!i) return; const m = document.createElement('s'); m.style.left = (100 * (s.startBeat - track.startBeat) / len) + '%'; E.progbox.appendChild(m); });
    E.card.hidden = !this.evs.length;
    this.show(true); this.layout(); this.chord(track.startBeat - 8);
  },

  // ---- the chord card: what to hold now, what comes next and how many beats away ---------------------------------
  chord(beat){
    const evs = this.evs; if (!evs.length) return;
    let ci = Math.max(0, this.ci); while (ci + 1 < evs.length && evs[ci + 1].beat <= beat + 0.02) ci++;
    if (ci !== this.ci) {
      this.ci = ci; const ev = evs[ci], E = this.el, capo = this.chart.capo || 0;
      E.nowName.textContent = ev.label; E.nowSvg.innerHTML = miniDiagram(ev.v, capo);
      let n = ci + 1; while (n < evs.length && evs[n].label === ev.label) n++;
      const nx = evs[n];
      if (nx) { E.nextName.textContent = nx.label; E.nextSvg.innerHTML = miniDiagram(nx.v, 0); this.nextBeat = nx.beat; E.next.style.visibility = ''; }
      else { this.nextBeat = Infinity; E.next.style.visibility = 'hidden'; }
      this.last.pips = -1; this.last.soon = null;
    }
    const left = this.nextBeat - beat, pips = left > 4 ? 4 : Math.max(0, Math.ceil(left - 0.02)), soon = left <= 2;
    if (pips !== this.last.pips) { this.last.pips = pips; for (let i = 0; i < 4; i++) this.pips[i].className = i < pips ? '' : 'off'; }
    if (soon !== this.last.soon) { this.last.soon = soon; this.el.next.classList.toggle('soon', soon); }
  },

  // ---- words ---------------------------------------------------------------------------------------------------
  KF: { pop: [{ transform: 'translate(-50%,10px) scale(.4) rotate(-8deg)', opacity: 0 }, { transform: 'translate(-50%,-6px) scale(1.25) rotate(-5deg)', opacity: 1, offset: 0.16 }, { transform: 'translate(-50%,-10px) scale(1) rotate(-4deg)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-14px) scale(1) rotate(-4deg)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-34px) scale(.96) rotate(-4deg)', opacity: 0 }],
    miss: [{ transform: 'translate(-50%,0) scale(1.1) rotate(6deg)', opacity: 1 }, { transform: 'translate(-58%,4px) scale(1) rotate(3deg)', opacity: 1, offset: 0.15 }, { transform: 'translate(-44%,8px) scale(1) rotate(7deg)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,10px) scale(1) rotate(6deg)', opacity: 1, offset: 0.65 }, { transform: 'translate(-50%,26px) scale(.9) rotate(9deg)', opacity: 0 }],
    cmd: [{ transform: 'translate(-50%,-50%) scale(.2) rotate(-14deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.18) rotate(-6deg)', opacity: 1, offset: 0.12 }, { transform: 'translate(-50%,-50%) scale(1) rotate(-5deg)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1.02) rotate(-4deg)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-50%) scale(1.5) rotate(-3deg)', opacity: 0 }],
    count: [{ transform: 'translate(-50%,-50%) scale(1.7)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-50%) scale(.8)', opacity: 0 }],
    stamp: [{ transform: 'rotate(-9deg) scale(2.2)', opacity: 0 }, { transform: 'rotate(-9deg) scale(.92)', opacity: 1, offset: 0.14 }, { transform: 'rotate(-9deg) scale(1)', opacity: 1, offset: 0.22 }, { transform: 'rotate(-9deg) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'rotate(-9deg) scale(1)', opacity: 0 }] },
  word(grade, early, showTiming){
    const w = this.words[this.wi = (this.wi + 1) % this.words.length];
    w.textContent = this.WORD[grade] || grade; w.style.color = this.COL[grade] || '#FFF7E6';
    if (showTiming && grade !== 'perfect' && grade !== 'miss' && grade !== 'sloppy') { const s = document.createElement('small'); s.textContent = early ? 'EARLY' : 'LATE'; w.appendChild(s); }
    w.style.left = this.strikeX + (this.portrait ? 40 : 10) + 'px'; w.style.top = this.wordY + 'px';
    w.style.fontSize = Math.round((this.portrait ? 31 : this.low ? 36 : 46) * (grade === 'perfect' ? 1 : grade === 'miss' ? 0.72 : 0.82)) + 'px';
    if (w.animate) w.animate(grade === 'miss' ? this.KF.miss : this.KF.pop, { duration: grade === 'perfect' ? 560 : 480, easing: 'linear' });
  },
  command(text, kind, ms, color){
    const c = this.el.cmd; c.textContent = text; c.style.color = color || '#FFCE3A';
    if (c.animate) c.animate(this.KF[kind || 'cmd'], { duration: ms || 1300, easing: 'linear' });
  },
  stamp(text, color){
    const s = this.el.stamp; s.textContent = text; s.style.color = color;
    if (s.animate) s.animate(this.KF.stamp, { duration: 1100, easing: 'ease-out' });
  },

  event(e, st){
    const t = e.type, T = this.track; if (!T) return;
    if (t === 'hit') {
      const i = e.target; this.st[i] = 1; this.hitT[i] = performance.now() / 1000; this.gr[i] = Math.max(0, this.GRADES.indexOf(e.grade));
      if (e.kind !== 'rest' || e.grade !== 'perfect') this.word(e.grade, e.early, e.ms != null && Math.abs(e.ms) > 25);
      this.pulse = e.grade === 'perfect' ? 1 : 0.6;
      if (this.el.hint.style.opacity !== '0' && e.combo >= 4) this.el.hint.style.opacity = 0;
    }
    else if (t === 'miss') { const i = e.target, tg = T.targets[i]; this.st[i] = 2; this.hitT[i] = performance.now() / 1000; if (tg && tg.chord) this.miss[tg.chord] = (this.miss[tg.chord] || 0) + 1; this.word('miss'); }
    else if (t === 'ghost') { if (e.penalty) this.word('miss'); }
    else if (t === 'lock') this.stamp(e.chord + ' LOCKED', '#2EC4B6');
    else if (t === 'buzz') this.stamp(e.chord + ' buzzy', '#FFB020');
    else if (t === 'wrong') { this.stamp('not ' + e.chord + '!', '#FF5E7E'); this.miss[e.chord] = (this.miss[e.chord] || 0) + 2; }
    else if (t === 'command') this.command(e.word);
    else if (t === 'sectionStart') this.el.sec.textContent = e.name || '';
    else if (t === 'combo') { if (e.n >= 20 && e.n % 20 === 0) this.command(e.n + ' COMBO!', 'cmd', 900, '#FF8FC7'); }
    else if (t === 'levelUp') { this.command(e.name + '!', 'cmd', 1000, this.LEVEL_COL[e.level]); }
    else if (t === 'encoreReady') { this.el.enc.classList.add('ready'); this.el.encT.firstChild.nodeValue = 'ENCORE!'; this.el.encT.lastChild.textContent = this.mode === 'mic' ? 'SPACE' : ('ontouchstart' in window ? 'TAP' : 'ENTER'); }
    else if (t === 'encoreStart') { this.encOn = true; this.el.enc.className = 'sh-enc live'; this.el.encT.firstChild.nodeValue = 'x1.5'; this.el.encT.lastChild.textContent = 'ENCORE'; this.el.hud.classList.add('enc'); this.command('ENCORE!', 'cmd', 1200, '#FFCE3A'); }
    else if (t === 'encoreEnd') { this.encOn = false; this.el.enc.className = 'sh-enc'; this.el.encT.firstChild.nodeValue = 'ENCORE'; this.el.encT.lastChild.textContent = ''; this.el.hud.classList.remove('enc'); }
    else if (t === 'finish') { this.el.hud.classList.remove('enc'); this.el.hint.style.opacity = 0; }
  },

  // ---- per frame -----------------------------------------------------------------------------------------------
  frame(beat, st){
    const T = this.track; if (!T || this.el.hud.hidden) return;
    const E = this.el, L = this.last;
    if (st) {
      if (st.score !== L.score) { L.score = st.score; E.score.textContent = st.score.toLocaleString('en-US'); }
      const ck = st.combo * 8 + st.mult; if (ck !== L.ck) { L.ck = ck; E.combo.textContent = st.combo >= 2 ? st.combo + ' combo' : ''; if (st.mult > 1) { const m = document.createElement('em'); m.textContent = 'x' + st.mult; E.combo.appendChild(m); } }
      const hy = Math.round(st.hype * 200); if (hy !== L.hy) { L.hy = hy; E.hypeFill.style.transform = 'scaleX(' + (hy / 200) + ')'; }
      if (st.level !== L.level) { L.level = st.level; E.level.textContent = st.levelName; E.hypeFill.style.background = this.LEVEL_COL[st.level]; }
      const en = st.encoreActive ? 100 : Math.round(st.encore * 100); if (en !== L.en) { L.en = en; E.enc.style.setProperty('--p', en); }
    }
    const pr = Math.round(600 * Math.min(1, Math.max(0, (beat - T.startBeat) / (T.endBeat - T.startBeat)))); if (pr !== L.pr) { L.pr = pr; E.prog.style.transform = 'scaleX(' + (pr / 600) + ')'; }
    // the count-in, like the drummer's sticks: 1 2 3 4
    const bn = Math.floor(beat + 0.04);
    if (beat < T.startBeat && bn !== this.bnShown && bn >= T.startBeat - T.beatsPerBar) { this.bnShown = bn; this.command(String(bn - (T.startBeat - T.beatsPerBar) + 1), 'count', 60000 / T.bpm * 0.92, '#FFF7E6'); }
    this.chord(beat);
    this.drawLane(beat);
  },

  drawLane(beat){
    const c = this.lx, T = this.track, tg = T.targets, dpr = this.dpr, W = this.W, H = this.H, sx = this.strikeX, y = this.laneY, ppb = this.ppb, now = performance.now() / 1000;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const top = 14, bot = H - this.safe - 8, R = this.portrait ? 25 : this.low ? 21 : 27;
    // the band
    c.fillStyle = 'rgba(22,16,56,0.9)'; c.fillRect(0, top, W, H - top);
    c.fillStyle = '#1E1B2E'; c.fillRect(0, top - 5, W, 5); c.fillStyle = this.encOn ? '#FFCE3A' : '#FFF7E6'; c.fillRect(0, top, W, 3);
    // the band's own bar (call and response): tinted, with ghost arrows
    for (let k = 0; k < T.calls.length; k++) { const cl = T.calls[k], x0 = sx + (cl.beat - beat) * ppb, x1 = x0 + cl.len * ppb; if (x1 < 0 || x0 > W) continue;
      c.fillStyle = 'rgba(108,200,255,0.16)'; c.fillRect(Math.max(0, x0), top + 3, Math.min(W, x1) - Math.max(0, x0), H);
      c.fillStyle = '#6CC8FF'; c.font = "800 12px 'Baloo 2', sans-serif"; c.textAlign = 'left'; c.fillText('THE BAND PLAYS: LISTEN', Math.max(8, x0 + 8), top + 18);
      c.globalAlpha = 0.5; for (let j = 0; j < cl.hits.length; j++) { const h = cl.hits[j], x = sx + (h.beat - beat) * ppb; if (x > -40 && x < W + 40) this.glyph(c, x, y, R * 0.8, h.dir, '#6CC8FF', false); } c.globalAlpha = 1; }
    // beat grid
    const B = T.beatsPerBar, b0 = Math.ceil(beat - sx / ppb), b1 = Math.floor(beat + (W - sx) / ppb);
    for (let b = b0; b <= b1; b++) { if (b < T.startBeat - B || b > T.endBeat) continue; const x = Math.round(sx + (b - beat) * ppb), bar = ((b - T.startBeat) % B + B) % B === 0;
      c.fillStyle = bar ? 'rgba(255,247,230,0.5)' : 'rgba(255,247,230,0.16)'; c.fillRect(x - (bar ? 1.5 : 1), bar ? top + 8 : y - 24, bar ? 3 : 2, bar ? bot - top - 8 : 48); }
    // the strike ring
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - 0.07);
    const f = beat - Math.floor(beat), tick = beat >= T.startBeat - B ? (1 - f) * (1 - f) : 0, rr = R + 7 + this.pulse * 7;
    c.lineWidth = 9; c.strokeStyle = '#1E1B2E'; c.beginPath(); c.arc(sx, y, rr, 0, 6.2832); c.stroke();
    c.lineWidth = 4; c.strokeStyle = this.pulse > 0.05 ? '#FFCE3A' : '#FFF7E6'; c.globalAlpha = 0.75 + 0.25 * tick; c.beginPath(); c.arc(sx, y, rr, 0, 6.2832); c.stroke(); c.globalAlpha = 1;
    c.fillStyle = '#FFF7E6'; c.globalAlpha = 0.08 + 0.16 * tick; c.beginPath(); c.arc(sx, y, rr - 4, 0, 6.2832); c.fill(); c.globalAlpha = 1;
    // targets, furthest first so the nearest is on top
    let i0 = this.i0; while (i0 < tg.length && tg[i0].beat + (tg[i0].len || 0) < beat - (sx + 60) / ppb) i0++; this.i0 = i0;
    let i1 = i0; const far = beat + (W - sx + 60) / ppb; while (i1 < tg.length && tg[i1].beat <= far) i1++;
    for (let i = i1 - 1; i >= i0; i--) {
      const t = tg[i], s = this.st[i], x = sx + (t.beat - beat) * ppb, age = now - this.hitT[i];
      const size = R * (t.finisher ? 1.4 : t.accent >= 2 ? 1.22 : t.accent ? 1.06 : 0.9);
      if (t.kind === 'hold') { const x1 = sx + (t.beat + t.len - beat) * ppb, xa = s === 1 ? Math.max(sx, x) : x;
        if (x1 > xa) { c.fillStyle = '#1E1B2E'; this.rr(c, xa - 4, y - 13, x1 - xa + 8, 26, 13); c.fill(); c.fillStyle = s === 2 ? '#5c5780' : s === 1 ? '#FFF7E6' : '#2EC4B6'; this.rr(c, xa, y - 9, x1 - xa, 18, 9); c.fill(); } }
      if (s === 1) {                                                               // a hit: a ring pops at the strike line in the grade's colour
        if (age < 0.22) { const k = age / 0.22, col = this.COL[this.GRADES[this.gr[i]]]; c.globalAlpha = 1 - k; c.lineWidth = 7 * (1 - k) + 2; c.strokeStyle = col; c.beginPath(); c.arc(sx, y, R + 6 + k * 26, 0, 6.2832); c.stroke();
          this.glyph(c, sx, y, size * (1 + k * 0.5), t.kind === 'mute' ? 'X' : t.kind === 'rest' ? 'R' : t.dir, col, false); c.globalAlpha = 1; }
        continue;
      }
      if (x < -50) continue;
      if (s === 2) { c.globalAlpha = Math.max(0, 0.55 - age * 0.9); this.glyph(c, x, y + Math.min(14, age * 60), size * 0.9, t.kind === 'mute' ? 'X' : t.kind === 'rest' ? 'R' : t.dir, '#6b6690', false); c.globalAlpha = 1; continue; }
      if (t.gate && t.chord) { c.fillStyle = 'rgba(255,206,58,0.5)'; c.fillRect(x - 1.5, top + 6, 3, bot - top - 6); }
      this.glyph(c, x, y, size, t.kind === 'mute' ? 'X' : t.kind === 'rest' ? 'R' : t.dir || 'D', null, t.accent >= 2 || t.finisher);
      if ((t.gate || t.finisher) && t.chord) this.ticket(c, x, top + 1, t.finisher ? 'FINISH' : t.chord);
    }
  },
  rr(c, x, y, w, h, r){ c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arc(x + w - r, y + r, r, -1.5708, 0); c.lineTo(x + w, y + h - r); c.arc(x + w - r, y + h - r, r, 0, 1.5708); c.lineTo(x + r, y + h); c.arc(x + r, y + h - r, r, 1.5708, 3.1416); c.lineTo(x, y + r); c.arc(x + r, y + r, r, 3.1416, 4.7124); c.closePath(); },
  // one target: D / U arrows, X mute, R rest
  glyph(c, x, y, size, dir, col, accent){
    const s = size * 1.72;
    c.save(); c.translate(x, y);
    if (dir === 'R') { c.lineWidth = 4; c.setLineDash([7, 6]); c.strokeStyle = col || '#FF8FC7'; c.beginPath(); c.arc(0, 0, size * 0.8, 0, 6.2832); c.stroke(); c.setLineDash([]); c.fillStyle = col || '#FF8FC7'; c.font = "800 " + Math.round(size * 0.62) + "px 'Baloo 2', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('shh', 0, 1); c.restore(); return; }
    c.scale(s, dir === 'U' ? -s : s); c.lineJoin = 'round';
    const p = dir === 'X' ? this.pX : this.pArrow;
    c.lineWidth = 11 / s; c.strokeStyle = '#1E1B2E'; c.stroke(p);
    c.fillStyle = col || (dir === 'X' ? '#FF5E7E' : dir === 'U' ? '#FFCE3A' : '#2EC4B6'); c.fill(p);
    if (accent) { c.lineWidth = 3 / s; c.strokeStyle = '#FFF7E6'; c.stroke(p); }
    c.restore();
  },
  ticket(c, x, y, name){
    c.font = "400 17px 'Bagel Fat One', 'Baloo 2', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = Math.max(34, c.measureText(name).width + 16), h = 25;
    c.fillStyle = '#1E1B2E'; this.rr(c, x - w / 2 - 3, y - 3, w + 6, h + 6, 10); c.fill();
    c.fillStyle = '#FFCE3A'; this.rr(c, x - w / 2, y, w, h, 7); c.fill();
    c.fillStyle = '#1E1B2E'; c.fillText(name, x, y + h / 2 + 1);
  },

  // ---- results -------------------------------------------------------------------------------------------------
  MEDAL: { perfect: ['PERFECT!', '#FFCE3A', '#FF8A1F'], superb: ['SUPERB!', '#2EC4B6', '#1b8f85'], ok: ['OK!', '#d9d4e8', '#9a95b8'], tryagain: ['TRY AGAIN', '#e39a7a', '#b0603f'] },
  results(r, x){
    x = x || {};
    const M = this.MEDAL[r.medal] || this.MEDAL.ok, esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const medal = `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M38 6h18l10 34H50z" fill="#FF5E7E" stroke="#1E1B2E" stroke-width="5" stroke-linejoin="round"/><path d="M82 6H64L54 40h16z" fill="#7B5CF0" stroke="#1E1B2E" stroke-width="5" stroke-linejoin="round"/>
<circle cx="60" cy="74" r="38" fill="${M[1]}" stroke="#1E1B2E" stroke-width="6"/><circle cx="60" cy="74" r="27" fill="none" stroke="${M[2]}" stroke-width="5"/>
<path d="M60 52l6.5 13.5 14.8 2-10.8 10.3 2.7 14.7L60 85.4 46.8 92.5l2.7-14.7-10.8-10.3 14.8-2z" fill="#FFF7E6" stroke="#1E1B2E" stroke-width="4.5" stroke-linejoin="round"/></svg>`;
    const stars = '<b>' + '★'.repeat(r.stars) + '</b>' + '★'.repeat(5 - r.stars);
    const lv = ['Warming up', 'Grooving', 'On a roll', 'On fire', 'LEGENDARY'][r.levelMax] || '';
    const cn = r.counts, chip = (k, n) => n ? `<span style="background:${this.COL[k]}">${this.WORD[k]} ${n}</span>` : '';
    const secs = r.sections.map(s => `<div><span>${esc(s.name)}</span><i><u style="width:${Math.round(s.accuracy * 100)}%"></u></i><em class="m-${s.medal}">${(this.MEDAL[s.medal] || M)[0].replace('!', '')}</em></div>`).join('');
    const evs = this.evs, tough = Object.keys(this.miss).map(k => ({ k, n: this.miss[k], of: this.total[k] || 1 })).filter(t => t.n >= 3 && t.n / t.of >= 0.15).sort((a, b) => b.n / b.of - a.n / a.of).slice(0, 3);
    const toughHtml = tough.length ? '<h3>Tough chords</h3><div class="sh-tough">' + tough.map(t => { const ev = evs.find(e => e.label === t.k); return `<div><b>${esc(t.k)}</b>${ev ? miniDiagram(ev.v, 0) : ''}<small>missed ${Math.min(t.n, t.of)} of ${t.of}</small></div>`; }).join('') + '</div>' : '';
    const off = r.offsetMs || 0, timing = Math.abs(off) >= 35 && r.hits >= 8 ? `<div class="sh-time"><span>Your strums landed about <b>${Math.abs(off)} ms ${off > 0 ? 'late' : 'early'}</b>.</span><button class="btn" id="sh-fix" type="button">Shift my timing</button></div>` : '';
    return `<div class="sh-res-grid"><div>
<div class="sh-medal">${medal}<div><h2>${M[0]}</h2><div class="sh-stars" aria-label="${r.stars} of 5 stars">${stars}</div></div></div>
<div class="sh-big"><div><b>${r.score.toLocaleString('en-US')}</b><small>Score</small></div><div><b>${Math.round(r.accuracy * 100)}%</b><small>Accuracy</small></div><div><b>${r.maxCombo}</b><small>Best combo</small></div></div>
<h3>Strums</h3><div class="sh-chips">${chip('perfect', cn.perfect)}${chip('great', cn.great)}${chip('good', cn.good)}${chip('ok', cn.ok)}${chip('sloppy', cn.sloppy)}${chip('miss', cn.miss)}</div>
<p class="sh-note">${esc(x.title || '')} · ${esc(r.difficulty)} · ${r.mode === 'mic' ? 'guitar' : 'tap'} · crowd peaked at ${esc(lv)}${r.encores ? ' · ' + r.encores + ' encore' + (r.encores > 1 ? 's' : '') : ''}${r.locks ? ' · ' + r.locks + ' chords locked' : ''}</p>
</div><div><h3>Sections</h3><div class="sh-secs">${secs}</div>${toughHtml}${timing}</div></div>
<div class="sh-btns"><button class="btn go" id="sh-again" type="button">Retry</button><button class="btn" id="sh-nextsong" type="button">Next song</button><button class="btn" id="sh-songs" type="button">Songs</button><button class="btn" id="sh-home" type="button">Menu</button></div>`;
  },
};
