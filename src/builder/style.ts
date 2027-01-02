/** The shadow tree brings its own defaults, including the type scale, and inherits only the theme. */
export const style = `
:host {
  all: initial !important;
  display: block !important;
  width: 100% !important;
  height: 100% !important;
  min-width: 0 !important;
  min-height: 0 !important;
  container-type: size !important;
  isolation: isolate !important;
}
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent }
[hidden] { display: none !important }
.builder {
  --ink: var(--hb-ink, #232320);
  --paper: var(--hb-paper, #faf9f6);
  --accent: var(--hb-accent, #315d51);
  --on: var(--hb-on-accent, white);
  --radius: var(--hb-radius, 14px);
  --line: color-mix(in srgb, var(--ink) 13%, var(--paper));
  --mist: color-mix(in srgb, var(--ink) 5%, var(--paper));
  --quiet: color-mix(in srgb, var(--ink) 70%, var(--paper));
  --pad: clamp(10px, 5cqw, 24px);
  --stage: #2b2826;
  position: relative;
  display: grid;
  grid-template-rows: 56px minmax(0,1fr) min(44%,390px);
  grid-template-columns: minmax(0,1fr);
  width: 100%; height: 100%;
  background: var(--stage); color: var(--ink);
  color-scheme: light;
  font: 500 14px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  text-align: start; letter-spacing: normal; text-transform: none;
  -webkit-text-size-adjust: none;
  overflow: hidden;
}
svg { width: 21px; height: 21px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round }
h2,h3 { margin: 0; line-height: 1.2 }
h2 { font-size: 22px; letter-spacing: -.8px }
h3 { font-size: 14px; padding-block: 6px 3px }
button,input,select { min-height: 44px; min-width: 44px; margin: 0; color: inherit; font: inherit; border: none; border-radius: var(--radius) }
button,select,input:is([type=color],[type=range]) { cursor: pointer; touch-action: manipulation }
button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 0 13px; font-weight: 600; background: var(--mist) }
button:has(>svg:only-child) { padding: 0 }
button:disabled { cursor: default; opacity: .38 }
button:enabled:active { transform: scale(.96) }
:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px }
.builder:focus { outline: none }
.bar { padding: 6px 10px 6px var(--pad); display: flex; align-items: center; gap: 2px; color: white; overflow: auto; scrollbar-width: none }
.bar :focus-visible { outline-color: currentColor }
.bar button { background: transparent; flex-shrink: 0 }
.identity { display: flex; flex: 1; min-width: 44px; gap: 4px; align-items: center }
.identity svg { width: 16px; height: 16px; color: #d8d1c7 }
.called { position: relative; flex: 1; min-width: 0; font-weight: 650; letter-spacing: -.4px }
.name { display: block; width: 100%; background: transparent; font-size: max(16px,var(--size,17px)); font-weight: inherit; letter-spacing: inherit; padding: 0 3px; text-overflow: ellipsis }
.name::placeholder { opacity: 1; color: #f5f2ec }
.name:focus { background: #fff1 }
.name::selection { background: var(--paper); color: var(--ink) }
.whole { position: absolute; inset: 0; display: flex; align-items: center; padding: 0 4px 0 3px; visibility: hidden; pointer-events: none }
.whole span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--lines,1); overflow: hidden; font-size: var(--size,17px); line-height: 1.2; overflow-wrap: anywhere; white-space: pre-wrap }
.lines .name:not(:focus) { color: transparent }
.lines .name:not(:focus) + .whole { visibility: visible }
.long .file span, .long .identity svg { display: none }
.bar .file { background: var(--paper); color: var(--ink); margin-left: 6px; padding-inline: 14px }
.long .file { padding-inline: 0 }
.stage { position: relative; overflow: hidden; background: radial-gradient(85% 100% at 50% 36%, #46423e, var(--stage)) }
canvas { display: block; width: 100%; height: 100%; touch-action: none }
.loading { position: absolute; inset: 0; display: grid; place-content: center; color: white; gap: 12px; text-align: center }
.loading button { color: var(--ink) }
.loading:not(:has(button))::before { content: ""; margin: auto; width: 26px; height: 26px; border: 3px solid #fff3; border-top-color: white; border-radius: 50%; animation: spin .85s linear infinite }
.stage.seen::after {
  content: ""; pointer-events: none; position: absolute; right: 16px; bottom: 16px;
  width: 15px; height: 15px; border-radius: 50%; border: 2px solid #fff4; border-top-color: white; opacity: 0;
}
.stage.seen:has(canvas[aria-busy=true])::after { opacity: 1; transition: opacity .12s linear .3s; animation: spin .85s linear infinite }
@keyframes spin { to { transform: rotate(1turn) } }
canvas[aria-busy=false] ~ .loading, .stage.seen .loading:not(:has(button)) { display: none }
.sheet { background: var(--paper); border-radius: calc(var(--radius) * 1.6) calc(var(--radius) * 1.6) 0 0; overflow: hidden }
.editor,.files { display: flex; flex-direction: column; height: 100% }
.tabs { display: flex; flex: none; gap: 2px; padding: 8px; border-bottom: 1px solid var(--line); overflow-x: auto; scrollbar-width: none }
.tabs button { flex: 1; flex-direction: column; gap: 4px; height: 58px; flex-basis: max-content; flex-shrink: 0; background: transparent; font-size: 12px; font-weight: 600; color: var(--quiet); padding: 0 2px }
.tabs button[aria-pressed=true],.choices button[aria-pressed=true] { background: var(--accent); color: var(--on) }
.heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 6px var(--pad) 2px }
.heading button { font-size: 13px; background: transparent; color: var(--accent); padding: 0 4px }
.heading button svg { width: 18px }
.panel,.options { min-height: 0; padding: 2px var(--pad) max(var(--pad),env(safe-area-inset-bottom)); overflow: auto; scrollbar-width: thin; overscroll-behavior: contain; flex: 1 }
.slider,.select { min-height: 54px; display: grid; grid-template-columns: minmax(65px,25%) minmax(44px,1fr) minmax(62px,auto); align-items: center; gap: 10px; border-bottom: 1px solid var(--line) }
.slider:last-child,.select:last-child { border: none }
.value { justify-self: end; color: var(--quiet); font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap }
input[type=range] {
  width: 100%; appearance: none; touch-action: pan-y; padding: 0;
  background: linear-gradient(to right,var(--line) var(--from),var(--accent) var(--from) var(--fill),var(--line) var(--fill)) center / 100% 5px no-repeat;
}
input[type=range]::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; border-radius: 50%; background: var(--paper); border: 5px solid var(--accent); box-shadow: 0 1px 3px #0003 }
input[type=range]::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: var(--paper); border: 5px solid var(--accent) }
input[type=range].pigment { grid-column: 2/-1; background: none }
.pigment::-webkit-slider-runnable-track { background: var(--tones); height: 20px; border-radius: 12px }
.pigment::-moz-range-track { background: var(--tones); height: 20px; border-radius: 12px }
input[type=range].pigment::-webkit-slider-thumb { margin-top: -3px; width: 26px; height: 26px; background: var(--tone); border: 3px solid var(--paper); box-shadow: 0 0 0 1px #0007, 0 1px 4px #0004 }
input[type=range].pigment::-moz-range-thumb { width: 20px; height: 20px; background: var(--tone); border: 3px solid var(--paper); box-shadow: 0 0 0 1px #0007, 0 1px 4px #0004 }
.select { grid-template-columns: 30% minmax(0,1fr); padding-block: 6px }
select { width: 100%; background: var(--mist); padding-inline: 12px; font-size: 16px }
.panel > button { margin-top: 12px }
.choices,.options { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); align-content: start; gap: 8px; padding-top: 10px }
.choices.four { grid-template-columns: repeat(2,minmax(0,1fr)) }
.choices button { padding: 4px; overflow-wrap: anywhere }
.options { grid-template-columns: repeat(2,minmax(0,1fr)) }
.options button { min-height: 56px; justify-content: flex-start; padding: 6px 12px; text-align: left; font-size: 13px }
.options button svg { color: var(--accent) }
.message,textarea { grid-column: 1/-1; white-space: pre-wrap; overflow-wrap: anywhere }
textarea { min-height: 144px; width: 100%; font-size: 16px }
.status { font-size: 13px; color: var(--accent) }
.heading:has(.status:not([hidden])) button { display: none }
.colors { display: flex; justify-content: space-between; overflow-x: auto; scrollbar-width: thin; margin: 0 -4px }
.colors button { background: transparent; padding: 0; flex: 1 }
.colors span { width: 32px; height: 32px; border-radius: 50%; display: grid; place-content: center; box-shadow: inset 0 0 0 1px #0001 }
.colors [aria-pressed=true] span { outline: 2px solid var(--accent); outline-offset: 2px }
.colors [aria-pressed=false] svg { display: none }
.colors svg { color: white; filter: drop-shadow(0 1px 2px #000); stroke-width: 2.5 }
input[type=color] { width: 44px; padding: 5px; background: transparent; border: 1px dashed var(--quiet) }
.drop { outline: 4px dashed var(--accent); outline-offset: -5px }
@media (hover:hover) {
  button:enabled:hover { box-shadow: inset 0 0 0 1px currentColor }
}
@media (prefers-reduced-motion: reduce) { .loading::before, .stage.seen::after { animation: none !important } }
@container (min-width: 700px) {
  .builder { grid-template-columns: minmax(0,1fr) clamp(378px,36%,490px); grid-template-rows: 68px minmax(0,1fr) }
  .sheet { grid-area: 1 / 2 / -1 / 3; border-radius: 0 }
  .bar { padding: 8px var(--pad) }
  .stage { grid-row: 2 }
  .tabs { padding: 12px 6px }
  .tabs button { height: 64px }
  .heading { padding-top: 18px }
  h2 { font-size: 26px }
  .slider,.select { min-height: 62px }
}
@container (max-width: 370px) {
  .bar { padding-inline: 6px }
  .file span { display: none }
  .bar .file { padding: 0; margin-left: 0 }
  .identity svg { display: none }
  .slider { font-size: 13px; grid-template-columns: minmax(56px,24%) minmax(44px,1fr) auto; gap: 6px }
  .options { grid-template-columns: 1fr }
  .choices { grid-template-columns: repeat(2,minmax(0,1fr)) }
  .tabs { gap: 0; padding-inline: 2px }
  .tabs button { font-size: 11px }
}
@container (max-height: 530px) and (max-width: 699px) {
  .builder { grid-template-rows: 46px minmax(0,1fr) 52% }
  .tabs { padding-block: 2px }
  .tabs button { height: 44px }
  .tabs svg { display: none }
  .heading { padding-block: 0 }
  .heading h2 { font-size: 17px }
  .slider,.select { min-height: 46px }
}
@container (max-width: 310px) {
  .select { grid-template-columns: 1fr; gap: 2px; padding-top: 0 }
}
@container (max-height: 300px) {
  .editor,.files { overflow: auto; display: block }
  .panel,.options { overflow: visible }
}
`
