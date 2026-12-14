// ============================================================================================================
// ShowHud: the HUD of the new game, drawn over the 3D stage (DOM + one 2D canvas for the strum lane).
// ============================================================================================================
//   ShowHud.mount(root)                 builds the DOM once inside #scr-show (styles included)
//   ShowHud.start(track, chart, opts)   a new run: lane, section ticks. opts: { mode, title, demo }
//   ShowHud.event(e, state)             Show events: the strike ring's flash, PERFECT / MISS, LOCKED stamp, banners...
//   ShowHud.frame(beat, state)          every frame: the lane, meters, the Encore offer's countdown
//   ShowHud.results(result, extra)      the results sheet's HTML;  ShowHud.playResults(el, result, done) stages it
//   ShowHud.show(on)                    the in-run HUD on / off
//   ShowHud.tapFx()                     a tap before the first note (count-in, the band's bar): the ring answers, no penalty
//   ShowHud.frameBox()                  { top, bottom } CSS pixels the HUD covers (for ShowStage.setFrame)
//
// The lane is an opaque band along the bottom. Targets scroll right to left to the strike ring: down strokes are teal
// arrows pointing down, up strokes yellow arrows pointing up, accents are bigger, a mute is a coral X, a hold drags a
// bar, a rest is a dashed ring, and the first strum of a new chord rides a ticket with the chord's name (mic mode: with
// its fingering). A ring closes on the strike ring as the next target arrives. Timing is shown AT the ring: the ring
// flashes in the grade's colour, the arrow you hit stays lit where it was when you strummed (right of the ring = early,
// left = late) with a tick on the scale under the ring. Words are kept for PERFECT and MISS. The band's own bar (call and
// response) is a tinted stretch with dots, not arrows, and the ring dims while it passes.
// Everything that used to pop over the hero (level-ups, combo calls, commands) is a banner under the top bar; only the
// count-in and FINISH! use the middle of the screen. Tap mode shows no chord diagram (nothing is fingered); mic mode has
// one compact card. Per frame: one canvas redraw, transforms and text nodes that change only when their value does.
// ============================================================================================================
const ShowHud = {
  root: null, el: {}, track: null, chart: null, mode: 'tap', lane: null, lx: null, W: 0, H: 0, dpr: 1, strikeX: 0, laneY: 0, ppb: 80, look: 4, portrait: false,
  st: null, hitT: null, hx: null, gr: null, i0: 0, evs: [], ci: -1, last: {}, bnShown: -99, miss: {}, total: {}, pulse: 0, pulseCol: '#FFCE3A', encOn: false,
  top: 22, band: 142, R: 37, demo: false, demoN: 0, tapT: -9, tickX: 0, tickT: -9, tickCol: '#fff', hits: 0, offerLen: 8, seqT: [],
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
.sh-top{position:absolute;left:0;right:0;top:0;display:grid;grid-template-columns:auto minmax(0,1fr) minmax(120px,30%) minmax(0,1fr);align-items:start;gap:12px;padding:calc(10px + env(safe-area-inset-top)) calc(14px + env(safe-area-inset-right)) 0 calc(14px + env(safe-area-inset-left))}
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
.sh-score{justify-self:end;text-align:right;min-width:112px;background:#1E1B2E;border:3px solid #1E1B2E;border-radius:14px;padding:3px 12px 6px;box-shadow:0 4px 0 rgba(0,0,0,.35)}
.sh-score b{display:block;font:800 30px/1.05 var(--ui);letter-spacing:.5px;font-variant-numeric:tabular-nums}
.sh-score span{display:block;font:800 14px/1.15 var(--ui);color:#FFCE3A;min-height:16px;white-space:nowrap}
.sh-score span em{font-style:normal;color:#1E1B2E;background:#FF8FC7;border-radius:7px;padding:0 6px;margin-left:6px}
.sh-encm{display:flex;align-items:center;gap:5px;margin-top:4px;font:800 9.5px/1 var(--ui);letter-spacing:.8px;color:#b9b3d6}
.sh-encm u{flex:1;display:block;position:relative;height:7px;border-radius:4px;background:#3A3552;overflow:hidden;text-decoration:none;min-width:46px}
.sh-encm u i{position:absolute;inset:0;background:#FFCE3A;transform-origin:0 50%;transform:scaleX(0)}
.sh-encm.full{color:#FFCE3A}.sh-encm.live{color:#FFCE3A}.sh-encm.live u i{background:#FF8FC7}.sh-encm.used{opacity:.35}
#sh-lane{position:absolute;left:0;right:0;bottom:0;width:100%;display:block;pointer-events:none}
.sh-card{position:absolute;left:calc(14px + env(safe-area-inset-left));top:84px;width:92px;background:#FFF7E6;color:#1E1B2E;border:3px solid #1E1B2E;border-radius:14px;box-shadow:0 5px 0 #1E1B2E;text-align:center;padding:3px 5px 1px}
.sh-card b{display:block;font:400 22px/1.05 var(--display)}.sh-card svg{display:block;width:100%;height:auto}
.sh-stamp{position:absolute;left:calc(8px + env(safe-area-inset-left));top:128px;font:400 21px/1 var(--display);padding:5px 10px 6px;border:4px solid currentColor;border-radius:11px;color:#2EC4B6;background:rgba(30,27,46,.92);transform:rotate(-9deg);opacity:0;white-space:nowrap}
.sh-w{position:absolute;left:0;top:0;font:400 40px/1 var(--display);white-space:nowrap;opacity:0;will-change:transform,opacity;text-align:center}
.sh-banner{position:absolute;left:50%;top:92px;font:400 clamp(24px,3.6vw,42px)/1 var(--display);white-space:nowrap;opacity:0;color:#FFCE3A;-webkit-text-stroke:7px #1E1B2E;paint-order:stroke fill;text-shadow:0 4px 0 #1E1B2E;will-change:transform,opacity}
.sh-cmd{position:absolute;left:50%;top:40%;font:400 clamp(64px,13vw,132px)/1 var(--display);white-space:nowrap;opacity:0;color:#FFCE3A;-webkit-text-stroke:10px #1E1B2E;paint-order:stroke fill;text-shadow:0 7px 0 #1E1B2E;will-change:transform,opacity}
.sh-hint{position:absolute;left:50%;bottom:190px;transform:translateX(-50%);background:#FFF7E6;color:#1E1B2E;border:3px solid #1E1B2E;border-radius:14px;box-shadow:0 4px 0 #1E1B2E;padding:5px 14px 6px;font-weight:800;font-size:15px;white-space:nowrap;transition:opacity .4s;text-align:center}
.sh-hint small{display:block;font-weight:700;font-size:11.5px;opacity:.7;line-height:1.1}
.sh-encgo{position:absolute;left:50%;bottom:172px;transform:translateX(-50%);min-width:min(440px,84vw);pointer-events:auto;cursor:pointer;border:4px solid #1E1B2E;border-radius:20px;background:#FF5E7E;color:#FFF7E6;box-shadow:0 6px 0 #1E1B2E;padding:6px 20px 12px;font:400 34px/1 var(--display);overflow:hidden;animation:shGo .28s ease-in-out infinite alternate}
.sh-encgo[hidden]{display:none}.sh-encgo small{display:block;font:800 13px/1.2 var(--ui);letter-spacing:.6px;margin-top:3px}.sh-encgo i{position:absolute;left:0;right:0;bottom:0;height:7px;background:#FFCE3A;transform-origin:0 50%}
@keyframes shGo{from{transform:translateX(-50%) scale(1)}to{transform:translateX(-50%) scale(1.05) rotate(-1deg)}}
.sh-over{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:calc(12px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left));background:rgba(18,13,46,.55)}
.sh-panel{background:#FFF7E6;color:#1E1B2E;border:4px solid #1E1B2E;border-radius:24px;box-shadow:0 8px 0 #1E1B2E;padding:16px 18px;max-height:100%;overflow:auto;-webkit-overflow-scrolling:touch}
.sh-panel h2{margin:0;font:400 34px/1 var(--display)}.sh-panel h3{margin:10px 0 5px;font:800 12px/1 var(--ui);letter-spacing:1.2px;text-transform:uppercase;opacity:.65}
.sh-x{position:absolute;right:12px;top:10px}.sh-gear{position:absolute;right:62px;top:10px}
#sh-pick{justify-content:flex-start;background:linear-gradient(90deg,rgba(18,13,46,.72),rgba(18,13,46,0) 62%)}
#sh-pick .sh-panel{position:relative;width:min(440px,100%);display:flex;flex-direction:column;gap:8px;overflow:hidden}
#sh-pick .sh-panel>*{flex:none}
.sh-tag{display:inline-block;background:#FF5E7E;color:#FFF7E6;border:3px solid #1E1B2E;border-radius:10px;padding:1px 9px;font:800 12px/1.4 var(--ui);transform:rotate(-3deg);margin-left:8px;vertical-align:middle}
#sh-pick .sh-list{flex:1 1 auto;min-height:92px;max-height:300px;overflow:auto;border:3px solid #1E1B2E;border-radius:14px;background:#fff;-webkit-overflow-scrolling:touch}
.sh-list button{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;width:100%;border:0;border-bottom:2px solid #e9dfc8;background:none;padding:7px 10px;text-align:left;font:inherit;color:inherit;cursor:pointer;align-items:center}
.sh-list button b{font-weight:800;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}.sh-list button small{font-weight:600;opacity:.7;font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sh-list button i{font-style:normal;font-weight:800;font-size:11.5px;background:#e9dfc8;border-radius:8px;padding:2px 7px;white-space:nowrap}
.sh-list button.on{background:#FFCE3A}.sh-list button.on i{background:#1E1B2E;color:#FFF7E6}
.sh-seg{display:flex;border:3px solid #1E1B2E;border-radius:13px;overflow:hidden;background:#fff}
.sh-seg button{flex:1;border:0;border-right:3px solid #1E1B2E;background:none;font:800 14px/1.1 var(--ui);color:inherit;padding:6px 4px;cursor:pointer;min-height:38px}.sh-seg button:last-child{border-right:0}
.sh-seg button.on{background:#2EC4B6}.sh-seg button small{display:block;font-weight:700;font-size:10.5px;opacity:.75}
.sh-opts{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:8px}
.sh-lat{display:flex;align-items:center;gap:6px;font-weight:800;font-size:13px;margin-top:8px;text-align:left}.sh-lat button{width:36px;height:36px;min-height:0;border:3px solid #1E1B2E;border-radius:10px;background:#fff;font:900 16px/1 var(--ui);cursor:pointer;color:inherit}
.sh-lat span{flex:1}.sh-lat span small{display:block;font-weight:600;font-size:11px;opacity:.7}.sh-lat output{min-width:58px;text-align:center}
.sh-go{width:100%;min-height:58px;font:400 28px/1 var(--display)!important;background:#FF5E7E!important;color:#FFF7E6!important}
.sh-note{font-size:12px;font-weight:700;opacity:.7;margin:0}
#sh-load{position:absolute;right:18px;bottom:16px;background:#1E1B2E;border-radius:12px;padding:6px 14px;font-weight:800;font-size:13px}
#sh-pausebox .sh-panel{width:min(360px,100%);text-align:center}#sh-pausebox .btn{width:100%;margin-top:9px}#sh-pausebox.set .run{display:none}
#sh-res{justify-content:flex-start;background:none;pointer-events:none}
#sh-res .sh-panel{pointer-events:auto;width:min(470px,100%);display:flex;flex-direction:column;overflow:hidden;padding:14px 16px;animation:shIn .32s cubic-bezier(.2,1.3,.4,1) both}
@keyframes shIn{from{transform:translateY(40px) scale(.94);opacity:0}}
.sh-res-body{flex:1 1 auto;min-height:0;overflow:hidden;padding-bottom:4px}
.sh-medal{display:flex;align-items:center;gap:12px}.sh-medal svg{width:92px;height:92px;flex:none;transform:scale(0);opacity:0}
.sh-medal h2{font-size:38px;opacity:0}.sh-stars{font-size:27px;letter-spacing:2px;color:#d9cfb6;line-height:1.1;white-space:nowrap}.sh-stars b{display:inline-block;font-weight:400;color:#d9cfb6}
.sh-stars b.on{color:#FFB020;-webkit-text-stroke:1.5px #1E1B2E;animation:shStar .34s cubic-bezier(.2,1.6,.4,1) both}
@keyframes shStar{from{transform:scale(2.4) rotate(-40deg);opacity:0}}
.s-medal .sh-medal svg{animation:shStamp .36s cubic-bezier(.3,1.5,.5,1) both;opacity:1;transform:none}.s-medal .sh-medal h2{opacity:1;animation:shStar .3s .08s both}
@keyframes shStamp{from{transform:scale(2.6) rotate(-24deg);opacity:0}60%{transform:scale(.9) rotate(4deg);opacity:1}}
.sh-big{display:flex;gap:8px;margin-top:10px}.sh-big div{flex:1;background:#fff;border:3px solid #1E1B2E;border-radius:14px;padding:4px 4px 5px;text-align:center;min-width:0}.sh-big div:first-child{flex:1.5}
.sh-big b{display:block;font:800 25px/1.1 var(--ui);font-variant-numeric:tabular-nums}.sh-big small{display:block;font-weight:800;font-size:10.5px;letter-spacing:.6px;text-transform:uppercase;opacity:.65;white-space:nowrap}
.sh-big small.rec{opacity:1;color:#FFF7E6;background:#FF5E7E;border-radius:7px;padding:1px 6px;display:inline-block;transform:rotate(-3deg)}
.sh-late{opacity:0;transform:translateY(8px);transition:opacity .3s,transform .3s}.s-rest .sh-late{opacity:1;transform:none}
.sh-secs{display:grid;gap:3px;margin-top:10px}.sh-secs.two{grid-template-columns:1fr 1fr;gap:3px 14px}
.sh-secs div{display:grid;grid-template-columns:minmax(0,1fr) 64px 38px;gap:8px;align-items:center;font-weight:800;font-size:13px;white-space:nowrap}.sh-secs span{overflow:hidden;text-overflow:ellipsis}
.sh-secs i{display:block;height:9px;border-radius:5px;background:#e3d9c0;overflow:hidden}.sh-secs i u{display:block;height:100%;background:#2EC4B6}.sh-secs i u.lo{background:#FF8FA6}.sh-secs i u.hi{background:#FFB020}
.sh-secs em{font-style:normal;font-size:12px;text-align:right}
.sh-tough{display:flex;gap:6px;margin-top:8px;align-items:center;font-weight:800;font-size:12.5px;flex-wrap:wrap}.sh-tough span{background:#fff;border:2.5px solid #1E1B2E;border-radius:10px;padding:0 8px;white-space:nowrap}
.sh-advice{margin:10px 0 0;font-weight:800;font-size:14px;line-height:1.25}
.sh-btns{flex:none;display:flex;gap:7px;margin-top:11px}.sh-btns .btn{flex:1 1 0;white-space:nowrap;min-width:0;padding-left:4px;padding-right:4px}.sh-btns .btn.go{background:#FF5E7E;color:#FFF7E6;flex:1.5 1 0}
.sh-btns .btn:disabled{opacity:.45}
.sh-time{font-weight:700;font-size:12.5px;margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}.sh-time .btn{min-height:30px;padding:1px 10px;font-size:12.5px}
@media (orientation:portrait){
  .sh-top{grid-template-columns:auto minmax(0,1fr) auto;gap:8px;padding-left:calc(10px + env(safe-area-inset-left));padding-right:calc(10px + env(safe-area-inset-right))}
  .sh-hype{grid-column:1/-1;grid-row:2;max-width:none;display:flex;align-items:center;gap:8px;padding-top:0}.sh-hype-bar{flex:1;height:16px}.sh-hype span{margin:0;font-size:13px;min-width:92px;text-align:right}
  .sh-score b{font-size:24px}.sh-score span{font-size:12.5px}.sh-score{min-width:96px;padding:2px 9px 5px}
  .sh-song b{font-size:15px}.sh-song{padding:4px 9px 6px}.sh-prog{min-width:90px}
  .sh-pause{width:42px;height:42px}
  .sh-card{top:auto;bottom:calc(238px + env(safe-area-inset-bottom));left:calc(8px + env(safe-area-inset-left));width:78px}.sh-card b{font-size:19px}
  .sh-stamp{top:auto;bottom:calc(300px + env(safe-area-inset-bottom));left:calc(6px + env(safe-area-inset-left));font-size:18px}
  .sh-banner{top:138px;-webkit-text-stroke-width:6px}
  .sh-encgo{font-size:28px;bottom:calc(190px + env(safe-area-inset-bottom))}.sh-hint{bottom:calc(200px + env(safe-area-inset-bottom));font-size:14px}
  #sh-pick{align-items:flex-end;background:linear-gradient(0deg,rgba(18,13,46,.8),rgba(18,13,46,0) 75%);padding-left:8px;padding-right:8px}
  #sh-pick .sh-panel{width:100%;padding:12px 12px;max-height:62%}#sh-pick .sh-list{max-height:190px}.sh-panel h2{font-size:28px}
  #sh-res{align-items:flex-end;padding-left:8px;padding-right:8px}#sh-res .sh-panel{width:100%;padding:11px 12px;max-height:60%}
  .sh-medal svg{width:74px;height:74px}.sh-medal h2{font-size:32px}.sh-big b{font-size:22px}.sh-btns .btn{font-size:14px}
}
@media (orientation:landscape) and (max-height:480px){
  .sh-card{top:62px;width:76px}.sh-card b{font-size:18px}.sh-stamp{top:98px;font-size:17px}
  .sh-song b{font-size:15px}.sh-song{padding:3px 9px 6px}.sh-score b{font-size:22px}.sh-score span{font-size:12.5px}.sh-score{padding:1px 9px 4px}.sh-hype-bar{height:16px}.sh-hype span{font-size:13px}
  .sh-pause{width:42px;height:42px}.sh-banner{top:66px}.sh-hint{bottom:128px;font-size:13px}.sh-encgo{bottom:124px;font-size:24px;padding:3px 16px 10px}
  .sh-panel{padding:10px 14px}.sh-panel h2{font-size:24px}
  #sh-pick .sh-panel{width:min(660px,100%);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:6px 12px;max-height:100%}
  #sh-pick h2{grid-column:1/-1}#sh-pick .sh-list{grid-row:2;max-height:none;min-height:0;height:100%}#sh-pick .sh-side{grid-row:2;display:flex;flex-direction:column;gap:6px;justify-content:center}
  .sh-opts{grid-template-columns:1fr}.sh-go{min-height:48px;font-size:24px!important}.sh-seg button{min-height:34px;padding:4px}
  #sh-res .sh-panel{width:min(430px,100%);padding:9px 13px}.sh-medal svg{width:58px;height:58px}.sh-medal h2{font-size:28px}.sh-stars{font-size:22px}.sh-big{margin-top:6px}.sh-big b{font-size:20px}
  .sh-secs{margin-top:6px}.sh-advice{margin-top:6px;font-size:13px}.sh-btns{margin-top:8px}.sh-tough{display:none}
}
`,

  mount(root){
    if (this.root) return;
    this.root = root;
    const st = document.createElement('style'); st.textContent = this.CSS; document.head.appendChild(st);
    const hud = document.createElement('div'); hud.id = 'sh-hud'; hud.hidden = true;
    hud.innerHTML = `<canvas id="sh-lane" aria-hidden="true"></canvas>
<div class="sh-top" id="sh-top"><button class="sh-pause" id="sh-pause-btn" type="button" aria-label="Pause" data-sfx="none">❚❚</button>
<div class="sh-song"><b id="sh-title"></b><span id="sh-sec"></span><i class="sh-prog" id="sh-progbox"><i id="sh-prog"></i></i></div>
<div class="sh-hype"><div class="sh-hype-bar"><i id="sh-hype-fill"></i><s style="left:18%"></s><s style="left:40%"></s><s style="left:62%"></s><s style="left:85%"></s></div><span id="sh-level">Warming up</span></div>
<div class="sh-score"><b id="sh-score">0</b><span id="sh-combo"></span><div class="sh-encm" id="sh-encm"><span id="sh-encm-t">ENCORE</span><u><i id="sh-encm-fill"></i></u></div></div></div>
<div class="sh-card" id="sh-card" hidden><b id="sh-now-name"></b><div id="sh-now-svg"></div></div>
<div class="sh-stamp" id="sh-stamp"></div>
<div class="sh-hint" id="sh-hint" hidden></div>
<button class="sh-encgo" id="sh-enc" type="button" hidden data-sfx="none"><span id="sh-enc-t">ENCORE!</span><small id="sh-enc-k"></small><i id="sh-enc-bar"></i></button>
<div class="sh-w sh-ink" id="sh-word"></div><div class="sh-banner" id="sh-banner"></div><div class="sh-cmd" id="sh-cmd"></div>`;
    root.appendChild(hud);
    const ids = ['sh-hud', 'sh-lane', 'sh-top', 'sh-title', 'sh-sec', 'sh-prog', 'sh-progbox', 'sh-hype-fill', 'sh-level', 'sh-score', 'sh-combo', 'sh-encm', 'sh-encm-t', 'sh-encm-fill', 'sh-card', 'sh-now-name', 'sh-now-svg', 'sh-stamp', 'sh-enc', 'sh-enc-t', 'sh-enc-k', 'sh-enc-bar', 'sh-hint', 'sh-word', 'sh-banner', 'sh-cmd', 'sh-pause-btn'];
    for (const id of ids) this.el[id.slice(3).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = document.getElementById(id);
    this.lane = this.el.lane; this.lx = this.lane.getContext('2d');
    // arrow shapes, unit size (about 1 x 1), pointing down; drawn scaled
    const a = this.pArrow = new Path2D(); a.moveTo(-0.2, -0.5); a.lineTo(0.2, -0.5); a.lineTo(0.2, 0.02); a.lineTo(0.47, 0.02); a.lineTo(0, 0.52); a.lineTo(-0.47, 0.02); a.lineTo(-0.2, 0.02); a.closePath();
    const x = this.pX = new Path2D(); const k = 0.16, r = 0.44;
    x.moveTo(-r, -r + k); x.lineTo(-r + k, -r); x.lineTo(0, -k); x.lineTo(r - k, -r); x.lineTo(r, -r + k); x.lineTo(k, 0); x.lineTo(r, r - k); x.lineTo(r - k, r); x.lineTo(0, k); x.lineTo(-r + k, r); x.lineTo(-r, r - k); x.lineTo(-k, 0); x.closePath();
    addEventListener('resize', () => this.layout());
  },
  show(on){ this.el.hud.hidden = !on; if (on) this.layout(); },
  frameBox(){ return this.box || (this.box = { top: 0, bottom: 0 }); },

  layout(){
    if (!this.root || this.el.hud.hidden) return;
    const W = this.root.clientWidth, Hs = this.root.clientHeight, port = this.portrait = Hs > W, low = !port && Hs <= 480, mic = this.mode === 'mic';
    let safe = 0; try { safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0; } catch (e) {}
    const band = this.band = port ? 152 : low ? 100 : 142, top = this.top = mic ? (low ? 46 : 64) : 24;       // the band, and room above it for the tickets
    const H = band + top + safe, dpr = this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = W; this.H = H; this.safe = safe; this.low = low; this.R = port ? 33 : low ? 26 : 37;
    this.lane.style.height = H + 'px'; this.lane.width = Math.round(W * dpr); this.lane.height = Math.round(H * dpr);
    this.strikeX = Math.round(port ? W * 0.25 : low ? Math.max(120, W * 0.16) : Math.max(170, W * 0.19)); this.laneY = Math.round(top + band * (port ? 0.52 : 0.54));
    const bpm = this.track ? this.track.bpm : 100, sec = port ? 1.8 : 2.7;
    this.look = sec * bpm / 60; this.ppb = (W - this.strikeX - 20) / this.look;
    this.wordY = Hs - H + top - (port ? 46 : low ? 36 : 50);
    const b = this.frameBox(); b.bottom = band + safe; try { b.top = Math.round(this.el.top.getBoundingClientRect().bottom); } catch (e) { b.top = 70; }
    this.el.banner.style.top = (port ? b.top - 34 : b.top + 8) + 'px'; this.el.banner.style.left = port ? '50%' : '29%';      // phones: over the hype bar's row, clear of the hero and the sign
  },

  start(track, chart, o){
    o = o || {};
    this.track = track; this.chart = chart; this.mode = o.mode || 'tap'; this.demo = !!o.demo;
    const N = track.targets.length, B = track.beatsPerBar;
    this.st = new Uint8Array(N); this.hitT = new Float32Array(N); this.hx = new Float32Array(N); this.gr = new Uint8Array(N); this.i0 = 0; this.hits = 0;
    this.evs = chart ? chart.events.filter(e => !e.rest && e.v) : []; this.ci = -2; this.last = {}; this.bnShown = -99; this.miss = {}; this.total = {}; this.encOn = false; this.pulse = 0; this.tapT = -9; this.tickT = -9;
    for (const t of track.targets) if (t.chord) this.total[t.chord] = (this.total[t.chord] || 0) + 1;
    this.first = Infinity; for (const t of track.targets) if (t.kind !== 'rest') { this.first = t.beat; break; }
    this.demoN = Math.min(3, B - 1); this.offerLen = 2 * B;
    const E = this.el, touch = 'ontouchstart' in window, mic = this.mode === 'mic';
    E.title.textContent = o.title || track.title || ''; E.sec.textContent = 'Get ready'; E.score.textContent = '0'; E.combo.textContent = ''; E.level.textContent = 'Warming up';
    E.hypeFill.style.transform = 'scaleX(0)'; E.hypeFill.style.background = this.LEVEL_COL[0]; E.prog.style.transform = 'scaleX(0)';
    E.enc.hidden = true; E.encK.textContent = mic ? 'press SPACE' : touch ? 'tap here' : 'press ENTER'; E.encm.className = 'sh-encm'; E.encm.hidden = !!track.noEncore; E.encmT.textContent = 'ENCORE'; E.encmFill.style.transform = 'scaleX(0)';
    E.hud.classList.remove('enc'); E.stamp.style.opacity = 0; E.cmd.style.opacity = 0; E.banner.style.opacity = 0; E.word.style.opacity = 0;
    E.hint.hidden = !this.demo;
    E.hint.innerHTML = mic ? 'Strum when the arrow hits the ring' : (touch ? 'Tap when the arrow hits the ring<small>anywhere on the screen</small>' : 'Tap when the arrow hits the ring<small>SPACE or click · ↓ ↑ keys for style</small>');
    E.hint.style.opacity = 1;
    E.progbox.querySelectorAll('s').forEach(s => s.remove());
    const len = track.endBeat - track.startBeat;
    track.sections.forEach((s, i) => { if (!i) return; const m = document.createElement('s'); m.style.left = (100 * (s.startBeat - track.startBeat) / len) + '%'; E.progbox.appendChild(m); });
    E.card.hidden = !(mic && this.evs.length);
    this.show(true); this.layout(); this.chord(track.startBeat - 8);
  },

  // ---- mic mode: one compact card with the chord to hold (the next one rides in on its ticket) ------------------------
  chord(beat){
    const evs = this.evs; if (!evs.length || this.mode !== 'mic') return;
    let ci = Math.max(0, this.ci); while (ci + 1 < evs.length && evs[ci + 1].beat <= beat + 0.02) ci++;
    if (ci !== this.ci) { this.ci = ci; const ev = evs[ci], E = this.el; E.nowName.textContent = ev.label; E.nowSvg.innerHTML = miniDiagram(ev.v, this.chart.capo || 0); }
  },

  // ---- words ---------------------------------------------------------------------------------------------------
  KF: { pop: [{ transform: 'translate(-50%,10px) scale(.4) rotate(-8deg)', opacity: 0 }, { transform: 'translate(-50%,-6px) scale(1.25) rotate(-5deg)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-10px) scale(1) rotate(-4deg)', opacity: 1, offset: 0.36 }, { transform: 'translate(-50%,-12px) scale(1) rotate(-4deg)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-26px) scale(.96) rotate(-4deg)', opacity: 0 }],
    miss: [{ transform: 'translate(-50%,0) scale(1.1) rotate(6deg)', opacity: 1 }, { transform: 'translate(-58%,4px) scale(1) rotate(3deg)', opacity: 1, offset: 0.15 }, { transform: 'translate(-44%,8px) scale(1) rotate(7deg)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,10px) scale(1) rotate(6deg)', opacity: 1, offset: 0.65 }, { transform: 'translate(-50%,22px) scale(.9) rotate(9deg)', opacity: 0 }],
    cmd: [{ transform: 'translate(-50%,-50%) scale(.2) rotate(-14deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.18) rotate(-6deg)', opacity: 1, offset: 0.12 }, { transform: 'translate(-50%,-50%) scale(1) rotate(-5deg)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1.02) rotate(-4deg)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-50%) scale(1.5) rotate(-3deg)', opacity: 0 }],
    banner: [{ transform: 'translate(-50%,-70%) scale(.5) rotate(-6deg)', opacity: 0 }, { transform: 'translate(-50%,0) scale(1.14) rotate(-3deg)', opacity: 1, offset: 0.12 }, { transform: 'translate(-50%,0) scale(1) rotate(-2deg)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,0) scale(1) rotate(-2deg)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-40%) scale(.9) rotate(-2deg)', opacity: 0 }],
    count: [{ transform: 'translate(-50%,-50%) scale(1.7)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-50%) scale(.8)', opacity: 0 }],
    stamp: [{ transform: 'rotate(-9deg) scale(2.2)', opacity: 0 }, { transform: 'rotate(-9deg) scale(.92)', opacity: 1, offset: 0.14 }, { transform: 'rotate(-9deg) scale(1)', opacity: 1, offset: 0.22 }, { transform: 'rotate(-9deg) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'rotate(-9deg) scale(1)', opacity: 0 }] },
  // the only two words at the ring: PERFECT and MISS. One element, so a new word replaces the last one.
  word(grade){
    const w = this.el.word;
    w.textContent = this.WORD[grade] || grade; w.style.color = this.COL[grade] || '#FFF7E6';
    w.style.left = this.strikeX + (this.portrait ? 26 : 8) + 'px'; w.style.top = this.wordY + 'px';
    w.style.fontSize = Math.round((this.portrait ? 30 : this.low ? 30 : 40) * (grade === 'miss' ? 0.78 : 1)) + 'px';
    if (w.animate) { if (this.wAnim) this.wAnim.cancel(); this.wAnim = w.animate(grade === 'miss' ? this.KF.miss : this.KF.pop, { duration: 340, easing: 'linear' }); }
  },
  // the middle of the screen: the count-in and FINISH! only
  command(text, kind, ms, color){
    const c = this.el.cmd; c.textContent = text; c.style.color = color || '#FFCE3A';
    if (c.animate) c.animate(this.KF[kind || 'cmd'], { duration: ms || 1300, easing: 'linear' });
  },
  // everything else that is said: a strip under the top bar, off the hero
  banner(text, color, ms){
    const c = this.el.banner; c.textContent = text; c.style.color = color || '#FFCE3A';
    if (c.animate) { if (this.bAnim) this.bAnim.cancel(); this.bAnim = c.animate(this.KF.banner, { duration: ms || 1100, easing: 'linear' }); }
  },
  stamp(text, color){
    const s = this.el.stamp; s.textContent = text; s.style.color = color;
    if (s.animate) s.animate(this.KF.stamp, { duration: 1100, easing: 'ease-out' });
  },
  tapFx(){ this.tapT = performance.now() / 1000; this.pulse = 0.5; this.pulseCol = '#FFF7E6'; },

  event(e, st){
    const t = e.type, T = this.track; if (!T) return;
    if (t === 'hit') {
      const i = e.target, now = performance.now() / 1000; this.st[i] = 1; this.hitT[i] = now; this.gr[i] = Math.max(0, this.GRADES.indexOf(e.grade));
      const off = e.ms == null ? 0 : -e.ms / 60000 * T.bpm * this.ppb, lim = this.R * 1.5; this.hx[i] = off > lim ? lim : off < -lim ? -lim : off;       // where the arrow was when it was struck
      if (e.grade === 'perfect') { if (e.kind !== 'rest') this.word('perfect'); } else if (e.ms != null) { this.tickX = this.hx[i]; this.tickT = now; this.tickCol = this.COL[e.grade]; }
      this.pulse = e.grade === 'perfect' ? 1 : 0.7; this.pulseCol = this.COL[e.grade];
      if (this.demo && ++this.hits >= 4) this.el.hint.style.opacity = 0;
    }
    else if (t === 'miss') { const i = e.target, tg = T.targets[i]; this.st[i] = 2; this.hitT[i] = performance.now() / 1000; if (tg && tg.chord) this.miss[tg.chord] = (this.miss[tg.chord] || 0) + 1; this.word('miss'); this.pulse = 0.5; this.pulseCol = this.COL.miss; }
    else if (t === 'ghost') { if (e.penalty) { this.word('miss'); this.pulse = 0.5; this.pulseCol = this.COL.miss; } else this.tapFx(); }
    else if (t === 'lock') this.stamp(e.chord + ' LOCKED', '#2EC4B6');
    else if (t === 'buzz') this.stamp(e.chord + ' buzzy', '#FFB020');
    else if (t === 'wrong') { this.stamp('not ' + e.chord + '!', '#FF5E7E'); this.miss[e.chord] = (this.miss[e.chord] || 0) + 2; }
    else if (t === 'command') { if (/^FINISH/.test(e.word)) this.command(e.word); else this.banner(e.word, '#FFF7E6', 1000); }
    else if (t === 'sectionStart') this.el.sec.textContent = e.name || '';
    else if (t === 'combo') { if (e.n === 50 || e.n % 100 === 0) this.banner(e.n + ' COMBO!', '#FF8FC7', 1000); }
    else if (t === 'levelUp') this.banner(e.name + (/!$/.test(e.name) ? '' : '!'), this.LEVEL_COL[e.level], 1100);
    else if (t === 'encoreReady') { this.el.enc.hidden = false; this.el.encm.className = 'sh-encm full'; this.el.hint.hidden = true; }
    else if (t === 'encoreExpire') { this.el.enc.hidden = true; this.el.encm.className = 'sh-encm'; }
    else if (t === 'encoreStart') { this.encOn = true; this.el.enc.hidden = true; this.el.encm.className = 'sh-encm live'; this.el.encmT.textContent = 'x1.5'; this.el.hud.classList.add('enc'); this.banner('ENCORE!', '#FFCE3A', 1200); }
    else if (t === 'encoreEnd') { this.encOn = false; this.el.encm.className = 'sh-encm used'; this.el.encmT.textContent = 'ENCORE'; this.el.hud.classList.remove('enc'); }
    else if (t === 'finish') { this.el.hud.classList.remove('enc'); this.el.hint.hidden = true; this.el.enc.hidden = true; }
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
      const en = st.encoreActive ? Math.round(100 * Math.min(1, st.encoreLeft / (this.offerLen * 1.5))) : st.encores ? 0 : Math.round(st.encore * 100); if (en !== L.en) { L.en = en; E.encmFill.style.transform = 'scaleX(' + (en / 100) + ')'; }
      if (st.encoreReady) { const o = Math.round(60 * Math.max(0, Math.min(1, st.encoreOffer / this.offerLen))); if (o !== L.of) { L.of = o; E.encBar.style.transform = 'scaleX(' + (o / 60) + ')'; } }
    }
    const pr = Math.round(600 * Math.min(1, Math.max(0, (beat - T.startBeat) / (T.endBeat - T.startBeat)))); if (pr !== L.pr) { L.pr = pr; E.prog.style.transform = 'scaleX(' + (pr / 600) + ')'; }
    // the count-in, like the drummer's sticks: 1 2 3 4
    const bn = Math.floor(beat + 0.04);
    if (beat < T.startBeat && bn !== this.bnShown && bn >= T.startBeat - T.beatsPerBar) { this.bnShown = bn; this.command(String(bn - (T.startBeat - T.beatsPerBar) + 1), 'count', 60000 / T.bpm * 0.92, '#FFF7E6'); }
    this.chord(beat);
    this.drawLane(beat);
  },

  drawLane(beat){
    const c = this.lx, T = this.track, tg = T.targets, dpr = this.dpr, W = this.W, H = this.H, sx = this.strikeX, y = this.laneY, ppb = this.ppb, now = performance.now() / 1000, mic = this.mode === 'mic';
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const top = this.top, bot = H - this.safe - 8, R = this.R, B = T.beatsPerBar;
    // the band: opaque, so the stage never shows through the notes
    c.fillStyle = '#171138'; c.fillRect(0, top, W, H - top);
    c.fillStyle = '#211a4b'; c.fillRect(0, y - R * 1.02, W, R * 2.04);                                    // the track the arrows ride
    c.fillStyle = '#1E1B2E'; c.fillRect(0, top - 5, W, 5); c.fillStyle = this.encOn ? '#FFCE3A' : '#FFF7E6'; c.fillRect(0, top, W, 3);
    // the band's own bar (call and response): a tinted stretch with dots, clearly not something to tap
    let listen = false;
    for (let k = 0; k < T.calls.length; k++) { const cl = T.calls[k], x0 = sx + (cl.beat - beat) * ppb, x1 = x0 + cl.len * ppb; if (x1 < 0 || x0 > W) continue;
      const xa = Math.max(0, x0), xb = Math.min(W, x1); if (x0 <= sx && x1 >= sx) listen = true;
      c.fillStyle = '#16305a'; c.fillRect(xa, top + 3, xb - xa, H); c.fillStyle = 'rgba(108,200,255,0.5)'; c.fillRect(xa, y - 2, xb - xa, 4);
      c.fillStyle = '#6CC8FF'; for (let j = 0; j < cl.hits.length; j++) { const x = sx + (cl.hits[j].beat - beat) * ppb; if (x > -20 && x < W + 20) { c.beginPath(); c.arc(x, y, cl.hits[j].accent ? 9 : 6, 0, 6.2832); c.fill(); } }
      const lx = Math.max(xa + 14, Math.min(xb - 190, sx + R + 26)); this.ear(c, lx + 13, top + 26);
      c.font = "400 19px 'Bagel Fat One', 'Baloo 2', sans-serif"; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#6CC8FF'; c.fillText('LISTEN: the band plays', lx + 34, top + 27); }
    // beat grid: strong bar lines, short beat ticks
    const b0 = Math.ceil(beat - sx / ppb), b1 = Math.floor(beat + (W - sx) / ppb);
    for (let b = b0; b <= b1; b++) { if (b < T.startBeat - B || b > T.endBeat) continue; const x = Math.round(sx + (b - beat) * ppb), bar = ((b - T.startBeat) % B + B) % B === 0;
      if (bar) { c.fillStyle = 'rgba(255,247,230,0.6)'; c.fillRect(x - 2, top + 3, 4, bot - top + 5); } else { c.fillStyle = 'rgba(255,247,230,0.28)'; c.fillRect(x - 1, bot - 16, 2, 16); c.fillRect(x - 1, top + 3, 2, 12); } }
    // the first run: three practice arrows on the count-in (nothing is judged yet)
    const pre = beat < this.first - 0.3;
    if (this.demo && beat < T.startBeat + 0.4) for (let k = this.demoN; k >= 1; k--) { const db = T.startBeat - k, x = sx + (db - beat) * ppb;
      if (x > sx - 4) { c.globalAlpha = 0.9; this.glyph(c, x, y, R, 'D', '#FFF7E6', false); c.globalAlpha = 1; }
      else if (beat - db < 0.5) { const q = (beat - db) / 0.5; c.globalAlpha = 1 - q; this.glyph(c, sx, y, R * (1 + q * 0.5), 'D', '#FFCE3A', false);
        c.font = "400 " + Math.round(R * 0.8) + "px 'Bagel Fat One', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 7; c.strokeStyle = '#1E1B2E'; c.lineJoin = 'round'; c.strokeText(mic ? 'STRUM!' : 'TAP!', sx + R * 2.9, y - 4 - q * 8); c.fillStyle = '#FFCE3A'; c.fillText(mic ? 'STRUM!' : 'TAP!', sx + R * 2.9, y - 4 - q * 8); c.globalAlpha = 1; } }
    // targets: find the next one to play (the approach ring closes on it)
    let i0 = this.i0; while (i0 < tg.length && tg[i0].beat + (tg[i0].len || 0) < beat - (sx + 60) / ppb) i0++; this.i0 = i0;
    let i1 = i0; const far = beat + (W - sx + 60) / ppb; while (i1 < tg.length && tg[i1].beat <= far) i1++;
    let near = 9; for (let i = i0; i < i1; i++) if (!this.st[i] && tg[i].beat >= beat - 0.06) { near = tg[i].beat - beat; break; }
    if (this.demo && pre) for (let k = this.demoN; k >= 1; k--) { const d = T.startBeat - k - beat; if (d >= -0.06 && d < near) near = d; }
    // the strike ring
    if (this.pulse > 0) this.pulse = Math.max(0, this.pulse - 0.045);
    const f = beat - Math.floor(beat), tick = beat >= T.startBeat - B ? (1 - f) * (1 - f) : 0, rr = R + 8 + this.pulse * 8, dimmed = listen && !this.demo ? 0.4 : 1;
    c.globalAlpha = dimmed; c.fillStyle = '#171138'; c.beginPath(); c.arc(sx, y, rr, 0, 6.2832); c.fill();
    c.lineWidth = 11; c.strokeStyle = '#1E1B2E'; c.beginPath(); c.arc(sx, y, rr, 0, 6.2832); c.stroke();
    if (listen && !this.demo) c.setLineDash([9, 8]);
    c.lineWidth = 5; c.strokeStyle = this.pulse > 0.05 ? this.pulseCol : '#FFF7E6'; c.globalAlpha = dimmed * (0.8 + 0.2 * tick); c.beginPath(); c.arc(sx, y, rr, 0, 6.2832); c.stroke(); c.setLineDash([]);
    if (this.pulse > 0.05) { c.fillStyle = this.pulseCol; c.globalAlpha = 0.4 * this.pulse; c.beginPath(); c.arc(sx, y, rr - 3, 0, 6.2832); c.fill(); }
    else { c.fillStyle = '#FFF7E6'; c.globalAlpha = dimmed * (0.05 + 0.12 * tick); c.beginPath(); c.arc(sx, y, rr - 3, 0, 6.2832); c.fill(); }
    c.globalAlpha = 1;
    if (near < 1 && !listen) { const q = Math.max(0, near); c.globalAlpha = (1 - q) * 0.9; c.lineWidth = 3 + 2 * (1 - q); c.strokeStyle = '#FFF7E6'; c.beginPath(); c.arc(sx, y, rr + 3 + q * R * 1.5, 0, 6.2832); c.stroke(); c.globalAlpha = 1; }
    // the timing scale under the ring: a tick where the last strum fell (right of centre = early, left = late)
    const ta = now - this.tickT;
    if (ta < 0.7) { const a = ta < 0.45 ? 1 : 1 - (ta - 0.45) / 0.25, yb = Math.min(bot - 3, y + rr + 9); c.globalAlpha = a;
      c.fillStyle = '#1E1B2E'; this.rr(c, sx - R * 1.6 - 3, yb - 5, R * 3.2 + 6, 10, 5); c.fill(); c.fillStyle = '#4a4470'; c.fillRect(sx - R * 1.6, yb - 1.5, R * 3.2, 3); c.fillStyle = '#FFF7E6'; c.fillRect(sx - 1.5, yb - 5, 3, 10);
      c.fillStyle = this.tickCol; this.rr(c, sx + this.tickX - 4, yb - 8, 8, 16, 4); c.fill(); c.lineWidth = 2; c.strokeStyle = '#1E1B2E'; c.stroke(); c.globalAlpha = 1; }
    // targets, furthest first so the nearest is on top
    for (let i = i1 - 1; i >= i0; i--) {
      const t = tg[i], s = this.st[i], x = sx + (t.beat - beat) * ppb, age = now - this.hitT[i];
      const size = R * (t.finisher ? 1.3 : t.accent >= 2 ? 1.18 : t.accent ? 1.0 : 0.84), gl = t.kind === 'mute' ? 'X' : t.kind === 'rest' ? 'R' : t.dir || 'D';
      if (t.kind === 'hold') { const x1 = sx + (t.beat + t.len - beat) * ppb, xa = s === 1 ? Math.max(sx, x) : x;
        if (x1 > xa) { c.fillStyle = '#1E1B2E'; this.rr(c, xa - 4, y - 15, x1 - xa + 8, 30, 15); c.fill(); c.fillStyle = s === 2 ? '#5c5780' : s === 1 ? '#FFF7E6' : '#2EC4B6'; this.rr(c, xa, y - 11, x1 - xa, 22, 11); c.fill(); } }
      if (s === 1) {                                                               // a hit: the arrow stays lit where it was struck, a ring pops in the grade's colour
        if (age < 0.5) { const k = age / 0.5, col = this.COL[this.GRADES[this.gr[i]]], hx = sx + this.hx[i];
          if (age < 0.25) { const q = age / 0.25; c.globalAlpha = 1 - q; c.lineWidth = 8 * (1 - q) + 2; c.strokeStyle = col; c.beginPath(); c.arc(sx, y, R + 8 + q * 30, 0, 6.2832); c.stroke(); }
          c.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4; this.glyph(c, hx, y - k * 6, size * (1 + Math.min(1, age / 0.08) * 0.16), gl, col, false); c.globalAlpha = 1; }
        continue;
      }
      if (x < -50) continue;
      if (s === 2) { c.globalAlpha = Math.max(0, 0.55 - age * 0.9); this.glyph(c, x, y + Math.min(14, age * 60), size * 0.9, gl, '#6b6690', false); c.globalAlpha = 1; continue; }
      if (t.gate && t.chord) { c.fillStyle = 'rgba(255,206,58,0.55)'; c.fillRect(x - 2, top + 6, 4, bot - top - 6); }
      this.glyph(c, x, y, size, gl, null, t.accent >= 2 || t.finisher);
      if ((t.gate || t.finisher) && t.chord) this.ticket(c, x, top, t.finisher ? 'FINISH' : t.chord, mic && !t.finisher ? this.voicing(t) : null);
    }
  },
  voicing(t){ const sp = t.span != null ? this.track.spans[t.span] : null, ev = sp && this.chart ? this.chart.events[sp.ref] : null; return ev && ev.v ? ev.v : null; },
  rr(c, x, y, w, h, r){ c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.arc(x + w - r, y + r, r, -1.5708, 0); c.lineTo(x + w, y + h - r); c.arc(x + w - r, y + h - r, r, 0, 1.5708); c.lineTo(x + r, y + h); c.arc(x + r, y + h - r, r, 1.5708, 3.1416); c.lineTo(x, y + r); c.arc(x + r, y + r, r, 3.1416, 4.7124); c.closePath(); },
  // one target: D / U arrows, X mute, R rest
  glyph(c, x, y, size, dir, col, accent){
    const s = size * 1.72;
    c.save(); c.translate(x, y);
    if (dir === 'R') { c.lineWidth = 4; c.setLineDash([7, 6]); c.strokeStyle = col || '#FF8FC7'; c.beginPath(); c.arc(0, 0, size * 0.8, 0, 6.2832); c.stroke(); c.setLineDash([]); c.fillStyle = col || '#FF8FC7'; c.font = "800 " + Math.round(size * 0.62) + "px 'Baloo 2', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('shh', 0, 1); c.restore(); return; }
    c.scale(s, dir === 'U' ? -s : s); c.lineJoin = 'round';
    const p = dir === 'X' ? this.pX : this.pArrow;
    c.lineWidth = 12 / s; c.strokeStyle = '#1E1B2E'; c.stroke(p);
    c.fillStyle = col || (dir === 'X' ? '#FF5E7E' : dir === 'U' ? '#FFCE3A' : '#2EC4B6'); c.fill(p);
    if (accent) { c.lineWidth = 3.5 / s; c.strokeStyle = '#FFF7E6'; c.stroke(p); }
    c.restore();
  },
  // a new chord's name on the lane's top edge; with a voicing (mic mode) its fingering rides above it
  ticket(c, x, y, name, v){
    c.font = "400 19px 'Bagel Fat One', 'Baloo 2', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle';
    const dw = v ? (this.low ? 34 : 44) : 0, dh = v ? y - 16 : 0, w = Math.max(38, c.measureText(name).width + 18, dw + 10), h = 27, y0 = y - 12;
    c.fillStyle = '#1E1B2E'; this.rr(c, x - w / 2 - 3, y0 - dh - 3, w + 6, h + dh + 6, 10); c.fill();
    c.fillStyle = '#FFCE3A'; this.rr(c, x - w / 2, y0, w, h, 7); c.fill();
    c.fillStyle = '#1E1B2E'; c.fillText(name, x, y0 + h / 2 + 1);
    if (!v) return;
    // the fingering: 6 strings, 4 frets, dots
    const gx = x - dw / 2 + 4, gw = dw - 8, gy = y0 - dh + 8, gh = dh - 12, fr = v.frets, sp = gw / 5; let mx = 0, mn = 99;
    for (let i = 0; i < 6; i++) if (fr[i] > 0) { if (fr[i] > mx) mx = fr[i]; if (fr[i] < mn) mn = fr[i]; }
    const base = mx <= 4 ? 1 : mn, fh = gh / 4;
    c.fillStyle = '#FFF7E6'; this.rr(c, x - dw / 2, y0 - dh, dw, dh - 2, 6); c.fill();
    c.strokeStyle = '#1E1B2E'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < 6; i++) { c.moveTo(gx + i * sp, gy); c.lineTo(gx + i * sp, gy + gh); } for (let j = 0; j <= 4; j++) { c.moveTo(gx, gy + j * fh); c.lineTo(gx + gw, gy + j * fh); } c.stroke();
    if (base === 1) c.fillRect(gx - 0.5, gy - 2, gw + 1, 3);
    for (let i = 0; i < 6; i++) { const fx = gx + i * sp; if (fr[i] > 0) { c.fillStyle = '#FF5E7E'; c.beginPath(); c.arc(fx, gy + (fr[i] - base + 0.5) * fh, Math.min(sp, fh) * 0.42, 0, 6.2832); c.fill(); c.stroke(); } else if (fr[i] < 0) { c.fillStyle = '#1E1B2E'; c.fillRect(fx - 1.5, gy - 5, 3, 3); } }
  },
  // an ear with sound coming in
  ear(c, x, y){
    c.save(); c.translate(x, y); c.lineCap = 'round'; c.strokeStyle = '#6CC8FF'; c.lineWidth = 3.2;
    c.beginPath(); c.arc(0, -2, 8, Math.PI * 0.9, Math.PI * 2.35); c.quadraticCurveTo(3, 9, -2, 11); c.stroke();
    c.lineWidth = 2.4; c.beginPath(); c.arc(0, -2, 3.6, Math.PI * 1.1, Math.PI * 2.2); c.stroke();
    c.beginPath(); c.arc(-4, 0, 13, Math.PI * 0.82, Math.PI * 1.18); c.stroke(); c.restore();
  },

  // ---- results -------------------------------------------------------------------------------------------------
  MEDAL: { perfect: ['PERFECT!', '#FFCE3A', '#FF8A1F'], superb: ['SUPERB!', '#2EC4B6', '#1b8f85'], ok: ['OK!', '#d9d4e8', '#9a95b8'], tryagain: ['TRY AGAIN', '#e39a7a', '#b0603f'] },
  // one line of advice: it also explains a medal the section list seems to contradict
  advice(r){
    const cn = r.counts, n = r.judged || 1, off = r.offsetMs || 0, secs = r.sections.filter(s => s.n), tap = r.mode !== 'mic';
    let lo = null, hi = null; for (const s of secs) { if (!lo || s.accuracy < lo.accuracy) lo = s; if (!hi || s.accuracy > hi.accuracy) hi = s; }
    if (r.hits < 0.25 * n) return tap ? 'Tap as each arrow reaches the ring. Easy is a good place to start.' : 'Strum as each arrow reaches the ring. Easy is a good place to start.';
    if (Math.abs(off) >= 45 && r.hits >= 8) return 'You are about ' + Math.abs(off) + ' ms ' + (off > 0 ? 'late: strum a touch sooner.' : 'early: wait for the ring.');
    if (lo && hi && secs.length > 1 && hi.accuracy - lo.accuracy >= 0.25) return hi.name + ' went ' + (hi.accuracy >= 0.8 ? 'great' : 'fine') + ', ' + lo.name + ' got away (' + Math.round(lo.accuracy * 100) + '%). The medal is for the whole song.';
    if (r.medal === 'tryagain') return 'Too many strums missed the ring. Watch the ring close on each arrow.';
    if (r.wrongs > 2) return 'The timing is there. Check the chord shapes that did not lock.';
    if (cn.miss === 0 && cn.perfect >= 0.9 * n) return r.difficulty === 'hard' ? 'Flawless. Take a bow.' : 'Flawless. Time for ' + (r.difficulty === 'easy' ? 'Normal' : 'Hard') + '.';
    if (cn.miss > 0.1 * n) return 'Keep the hand moving through the misses: the next arrow still counts.';
    return 'PERFECT strums build the crowd, GREAT ones only hold it. Aim for the middle of the ring.';
  },
  results(r, x){
    x = x || {};
    const M = this.MEDAL[r.medal] || this.MEDAL.ok, esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const medal = `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M38 6h18l10 34H50z" fill="#FF5E7E" stroke="#1E1B2E" stroke-width="5" stroke-linejoin="round"/><path d="M82 6H64L54 40h16z" fill="#7B5CF0" stroke="#1E1B2E" stroke-width="5" stroke-linejoin="round"/>
<circle cx="60" cy="74" r="38" fill="${M[1]}" stroke="#1E1B2E" stroke-width="6"/><circle cx="60" cy="74" r="27" fill="none" stroke="${M[2]}" stroke-width="5"/>
<path d="M60 52l6.5 13.5 14.8 2-10.8 10.3 2.7 14.7L60 85.4 46.8 92.5l2.7-14.7-10.8-10.3 14.8-2z" fill="#FFF7E6" stroke="#1E1B2E" stroke-width="4.5" stroke-linejoin="round"/></svg>`;
    const secs = r.sections.map(s => { const p = Math.round(s.accuracy * 100); return `<div><span>${esc(s.name)}</span><i><u class="${p < 55 ? 'lo' : p >= 90 ? 'hi' : ''}" style="width:${p}%"></u></i><em>${p}%</em></div>`; }).join('');
    const tough = r.mode === 'mic' ? Object.keys(this.miss).map(k => ({ k, n: this.miss[k], of: this.total[k] || 1 })).filter(t => t.n >= 3 && t.n / t.of >= 0.15).sort((a, b) => b.n / b.of - a.n / a.of).slice(0, 3) : [];
    const toughHtml = tough.length ? '<div class="sh-tough sh-late">Tough chords ' + tough.map(t => `<span>${esc(t.k)} · ${Math.min(t.n, t.of)}/${t.of}</span>`).join('') + '</div>' : '';
    const off = r.offsetMs || 0, timing = Math.abs(off) >= 35 && r.hits >= 8 ? `<div class="sh-time sh-late"><button class="btn" id="sh-fix" type="button">Shift my timing by ${off > 0 ? '+' : ''}${off} ms</button></div>` : '';
    const best = x.record ? '<small class="rec">NEW RECORD</small>' : `<small>Score${x.best ? ' · best ' + x.best.toLocaleString('en-US') : ''}</small>`;
    return `<div class="sh-res-body">
<div class="sh-medal">${medal}<div><h2>${M[0]}</h2><div class="sh-stars" id="sh-res-stars" aria-label="${r.stars} of 5 stars"><b>★</b><b>★</b><b>★</b><b>★</b><b>★</b></div></div></div>
<div class="sh-big"><div><b id="sh-res-score">0</b>${best}</div><div><b>${Math.round(r.accuracy * 100)}%</b><small>On time</small></div><div><b>${r.maxCombo}</b><small>Best combo</small></div></div>
<div class="sh-secs sh-late${r.sections.length > 4 ? ' two' : ''}">${secs}</div>${toughHtml}
<p class="sh-advice sh-late">${esc(this.advice(r))}</p>${timing}</div>
<div class="sh-btns sh-late"><button class="btn go" id="sh-again" type="button" disabled>Retry</button><button class="btn" id="sh-nextsong" type="button" disabled>Next song</button><button class="btn" id="sh-songs" type="button" disabled>Songs</button><button class="btn" id="sh-home" type="button" disabled>Menu</button></div>`;
  },
  // the sheet plays out: the score counts up, the stars pop one by one, the medal is stamped, then the advice and the buttons
  playResults(el, r, done){
    this.stopResults();
    const T = (ms, fn) => this.seqT.push(setTimeout(fn, ms)), sc = el.querySelector('#sh-res-score'), stars = el.querySelectorAll('#sh-res-stars b'), sfx = typeof Sfx !== 'undefined' && r.mode !== 'mic';
    const t0 = performance.now(), count = () => { const k = Math.min(1, (performance.now() - t0 - 250) / 850), e = k <= 0 ? 0 : 1 - (1 - k) * (1 - k); sc.textContent = Math.round(r.score * e).toLocaleString('en-US'); if (k < 1 && sc.isConnected) this.seqR = requestAnimationFrame(count); };
    count();
    let t = 1150; for (let i = 0; i < r.stars; i++) { T(t, () => { stars[i].classList.add('on'); if (sfx) try { Sfx.tick(); } catch (e) {} }); t += 300; }
    T(t + 100, () => { el.classList.add('s-medal'); if (sfx) try { Sfx.stamp(); } catch (e) {} });
    T(t + 650, () => { el.classList.add('s-rest'); el.querySelectorAll('.sh-btns button').forEach(b => { b.disabled = false; }); sc.textContent = r.score.toLocaleString('en-US'); if (done) done(); });
  },
  stopResults(){ this.seqT.forEach(clearTimeout); this.seqT.length = 0; if (this.seqR) cancelAnimationFrame(this.seqR); },
};
