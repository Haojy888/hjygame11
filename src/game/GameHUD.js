import { FISH, FISH_IDS, ALL_FISH_IDS, LEGENDARY_FISH_IDS, fishLengthCm } from './FishTable.js';
import { UPGRADES, nextLevel, FUEL_PRICE } from './Gear.js';
import { FishPortrait } from './FishPortrait.js';
import { ORDERS, CHAPTERS, GROUNDS, matchesOrder } from './Orders.js';
import { BAITS, BAIT_IDS, hasBait, baitCountLabel } from './Baits.js';
import { matchesBounty, bountyRankTitle } from './Bounties.js';
import { fishingConditions } from './Bites.js';
import { STORY_TITLE, storyObjective, storyDialogue, storyJournal } from './Story.js';
import { SEA_JOURNAL_TITLE, seaJournalObjective, seaJournalEntries, seaJournalDialogue } from './SeaJournal.js';
import { expeditionObjective, expeditionDialogue, expeditionEntries, FIELD_SUBJECTS } from './Expedition.js';
import { MARINE_SURVEYS, surveyProgress, surveyDestination, surveyTitles } from './MarineSurvey.js';
import { STATION_STEPS, STATION_ENTRIES, EVENT_TYPES, SALVAGE, RESTORATION_SITES, restorationReady, radioLogText } from './Voyage.js';
import { BOATS } from './Boats.js';
import { BoatWorkshop, WORKSHOP_CSS } from './BoatWorkshop.js';
import { SECRET_SITES, secretHint } from './Secrets.js';
import { SPYGLASS_TARGETS, SPYGLASS_TARGET_IDS, KEEPER_EPILOGUE, isLighthouseKeeperComplete } from './ExplorationLandmarks.js';
import { DRIFT_BOTTLES, DRIFT_BOTTLE_TITLE } from './DriftBottles.js';
import { TIDAL_FORAGE_SITES } from './TideSystem.js';
import { getMarketReport, marketPriceFor, marketBadgeText } from './MarketEconomy.js';
import { TROPHY_PLAQUES } from '../world/TrophyWall.js';
import { CAMPFIRE_TIME_SLOTS } from '../world/HarborCampfire.js';

function secretsStatusText( game ) {

	const c = game.secrets?.conditions || {};
	return `潮位 ${ Number.isFinite( c.tide ) ? c.tide.toFixed( 2 ) : '0.00' } 米 · ${ c.night ? '夜间' : '白天' } · ${ c.storm ? '雷暴中' : '当前无雷暴' } · M 查看 ✧，近处收竿并面向线索按 G。潮汐随游戏时刻变化，T 可继续时间。`;

}

// DOM for the fishing game, in the look of the rest of the HUD (ui/ui.css tokens, .tw-glass):
//   top right     purse and cooler / hold load
//   bottom centre the fight: line tension with its safe band, the fish's stamina, line out
//   centre        "!" when a fish takes the bait
//   panels        inventory (I / Tab) and the fish stand's offer
//   catch card    full screen: the world dims and blurs, the fish lies side-on in its own studio light
//                 (FishPortrait) with the species above and length, weight, value, record below
const CSS = WORKSHOP_CSS + /* css */`
.gm-purse { position: absolute; top: var(--tw-edge); right: var(--tw-edge); display: flex; gap: var(--tw-3); align-items: center;
	padding: var(--tw-2) var(--tw-4); border-radius: 999px; font: 500 var(--tw-fs-lg) var(--tw-font); color: var(--tw-ink); pointer-events: none;
	transition: transform var(--tw-med) var(--tw-ease), right var(--tw-slow) var(--tw-ease); }
.tw-root[data-panel='open'] .gm-purse { right: calc(var(--tw-panel-w) + 2 * var(--tw-3)); }
.tw-root.is-photo .gm-panel { display: none; }
.gm-purse.is-bump { animation: gm-bump 420ms var(--tw-ease); }
@keyframes gm-bump { 30% { transform: scale(1.08); } }
.gm-order { width: calc(228 * var(--tw-u)); max-width: calc(100vw - 2 * var(--tw-edge)); padding: var(--tw-2) var(--tw-3);
	border-radius: var(--tw-r-md); font: 500 var(--tw-fs-sm) var(--tw-font); line-height: 1.4; pointer-events: none; }
.gm-order-head, .gm-order-line { display: flex; align-items: baseline; justify-content: space-between; gap: var(--tw-2); }
.gm-order-head { color: var(--tw-ink-3); font-size: var(--tw-fs-xs); }
.gm-order-head b, .gm-order-line b { flex: none; color: var(--tw-sun); font-family: var(--tw-mono); font-weight: 600; }
.gm-order-line { margin-top: var(--tw-1); color: var(--tw-ink); font-weight: 600; }
.gm-order-line span { min-width: 0; }
.gm-order-hint, .gm-order-status { margin-top: 2px; color: var(--tw-ink-3); font-size: var(--tw-fs-xs); overflow-wrap: anywhere; }
.gm-order-status.is-ready { color: var(--tw-aqua); }
.gm-story-track { margin-top: var(--tw-2); padding-top: var(--tw-2); border-top: 1px solid var(--tw-line); color: #ccbcff;
	font-size: var(--tw-fs-xs); pointer-events: auto; }
.gm-story-track > summary { cursor: pointer; }
.gm-story-track[open] { max-height: 24vh; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.gm-story-track p { margin: var(--tw-1) 0 0; color: var(--tw-ink-2); }
.gm-story-track .gm-order-hint { color: #ccbcff; }
.gm-sea-track, .gm-sea-track .gm-order-hint { color: var(--tw-aqua); }
.gm-sea-dialogue > summary { cursor: pointer; color: var(--tw-aqua); font-weight: 600; font-size: var(--tw-fs-sm); line-height: 1.5; }
.gm-sea-dialogue > summary:focus-visible, .gm-sea-journal > summary:focus-visible { outline: 2px solid var(--tw-aqua); outline-offset: 3px; }
.gm-sea-title { color: var(--tw-sun); }
.gm-sea-journal summary { overflow-wrap: anywhere; }
.gm-expedition { color: #dbbf8a; }
.gm-field-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: var(--tw-2); margin-top: var(--tw-2); }
.gm-field-card { padding: var(--tw-2); border: 1px solid var(--tw-line); border-radius: var(--tw-r-sm); min-width: 0; }
.gm-field-card img { width: 100%; height: auto; aspect-ratio: 8 / 5; object-fit: contain; display: block; background: #0b2330; border-radius: 4px; }
.gm-field-card p { margin: 6px 0; font-size: var(--tw-fs-xs); color: var(--tw-ink-2); line-height: 1.6; }
.gm-field-card a { color: var(--tw-aqua); font-size: var(--tw-fs-xs); }
.gm-marine-survey .gm-field-card { margin-top: var(--tw-2); }
.gm-order { max-height: 56vh; overflow: auto; scrollbar-width: thin; }
.tw-root:has(.gm-catch.is-on) .gm-order { opacity: 0; visibility: hidden; }
.gm-money { font-family: var(--tw-mono); color: var(--tw-sun); font-weight: 600; }
.gm-cooler { display: flex; align-items: center; gap: var(--tw-2); color: var(--tw-ink-2); font-size: var(--tw-fs-md); }
.gm-cooler-bar { width: calc(64 * var(--tw-u)); height: calc(5 * var(--tw-u)); border-radius: 99px; background: var(--tw-fill-2); overflow: hidden; }
.gm-cooler-bar > span { display: block; height: 100%; width: 0; background: var(--tw-aqua); border-radius: inherit; transition: width var(--tw-med) var(--tw-ease); }
.gm-cooler.is-full .gm-cooler-bar > span { background: var(--tw-coral); }
.gm-fight { position: absolute; left: 50%; bottom: calc(max(calc(72 * var(--tw-u)), 13vh) + calc(58 * var(--tw-u))); transform: translateX(-50%);
	width: calc(360 * var(--tw-u)); padding: var(--tw-3) var(--tw-4); border-radius: var(--tw-r-lg); font: 500 var(--tw-fs-md) var(--tw-font); color: var(--tw-ink);
	opacity: 0; transition: opacity var(--tw-med) var(--tw-ease); pointer-events: none; }
.gm-fight.is-on { opacity: 1; }
.gm-fight-head { display: flex; justify-content: space-between; margin-bottom: var(--tw-2); }
.gm-fight-call { font-weight: 600; letter-spacing: 0.02em; }
.gm-fight-call.is-warn { color: var(--tw-coral); }
.gm-fight-call.is-good { color: var(--tw-aqua); }
.gm-fight-dist { font-family: var(--tw-mono); color: var(--tw-ink-2); }
.gm-tension { position: relative; height: calc(12 * var(--tw-u)); border-radius: 99px; background: var(--tw-fill-2); overflow: hidden; }
.gm-band { position: absolute; top: 0; bottom: 0; background: rgba(var(--tw-aqua-rgb), 0.28); border-left: 1px solid rgba(var(--tw-aqua-rgb), 0.6); border-right: 1px solid rgba(var(--tw-aqua-rgb), 0.6); }
.gm-danger { position: absolute; top: 0; bottom: 0; right: 0; width: 8%; background: rgba(255, 122, 133, 0.35); }
.gm-needle { position: absolute; top: -2px; bottom: -2px; width: 3px; margin-left: -1.5px; border-radius: 2px; background: var(--tw-ink); box-shadow: 0 0 8px rgba(255,255,255,0.6); }
.gm-needle.is-hot { background: var(--tw-coral); box-shadow: 0 0 10px var(--tw-coral); }
.gm-stamina { margin-top: var(--tw-2); display: flex; align-items: center; gap: var(--tw-2); color: var(--tw-ink-3); font-size: var(--tw-fs-sm); }
.gm-stamina-bar { flex: 1; height: calc(4 * var(--tw-u)); border-radius: 99px; background: var(--tw-fill-2); overflow: hidden; }
.gm-stamina-bar > span { display: block; height: 100%; background: var(--tw-sun); }
.gm-bite { position: absolute; left: 50%; top: 42%; transform: translate(-50%, -50%) scale(0.6); font: 800 calc(56 * var(--tw-u)) var(--tw-font);
	color: var(--tw-sun); text-shadow: 0 0 18px rgba(var(--tw-sun-rgb), 0.8), 0 2px 4px rgba(0,0,0,0.5); opacity: 0; pointer-events: none;
	transition: opacity 120ms, transform 200ms var(--tw-ease); }
.gm-bite.is-on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
.gm-cast { position: absolute; left: 50%; top: 58%; transform: translateX(-50%); width: calc(140 * var(--tw-u)); height: calc(5 * var(--tw-u));
	border-radius: 99px; background: var(--tw-fill-2); overflow: hidden; opacity: 0; transition: opacity var(--tw-fast); pointer-events: none; }
.gm-cast.is-on { opacity: 1; }
.gm-cast > span { display: block; height: 100%; width: 0; background: linear-gradient(90deg, var(--tw-aqua), var(--tw-sun)); }
.gm-dot { position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; margin: -2px; border-radius: 50%; background: rgba(255,255,255,0.7); box-shadow: 0 0 3px rgba(0,0,0,0.6); opacity: 0; pointer-events: none; }
.gm-dot.is-on { opacity: 1; }
.gm-rescue { position: absolute; top: calc(108 * var(--tw-u)); left: 50%; transform: translateX(-50%);
	width: calc(370 * var(--tw-u)); max-width: calc(100vw - 2 * var(--tw-edge)); padding: var(--tw-3) var(--tw-4);
	border-radius: var(--tw-r-lg); border: 1px solid rgba(var(--tw-sun-rgb), 0.45); color: var(--tw-ink);
	font: 500 var(--tw-fs-md) var(--tw-font); line-height: 1.5; pointer-events: auto; }
.gm-rescue[hidden] { display: none; }
.gm-rescue-title { color: var(--tw-sun); font-size: var(--tw-fs-lg); font-weight: 600; }
.gm-rescue p { margin: var(--tw-1) 0 var(--tw-2); color: var(--tw-ink-2); font-size: var(--tw-fs-sm); }
.gm-rescue-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--tw-3); }
.gm-rescue-actions .gm-btn { flex: none; }
.gm-rescue progress { display: block; width: 100%; height: calc(5 * var(--tw-u)); margin-top: var(--tw-2);
	border: 0; border-radius: 99px; overflow: hidden; background: var(--tw-fill-2); accent-color: var(--tw-sun); }
.gm-rescue progress::-webkit-progress-bar { background: var(--tw-fill-2); }
.gm-rescue progress::-webkit-progress-value { background: var(--tw-sun); }
.gm-rescue progress::-moz-progress-bar { background: var(--tw-sun); }
.tw-root[data-panel='open'] .gm-rescue { left: calc((100vw - var(--tw-panel-w) - var(--tw-3)) / 2); }
.gm-panel { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -48%); width: calc(460 * var(--tw-u)); max-width: calc(100vw - 2 * var(--tw-edge)); max-height: 76vh; display: flex; flex-direction: column; visibility: hidden;
	padding: var(--tw-4) var(--tw-5); border-radius: var(--tw-r-lg); font: 500 var(--tw-fs-md) var(--tw-font); color: var(--tw-ink);
	opacity: 0; pointer-events: none; transition: opacity var(--tw-med) var(--tw-ease), transform var(--tw-slow) var(--tw-ease); }
.gm-panel.is-open { opacity: 1; visibility: visible; pointer-events: auto; transform: translate(-50%, -50%); }
.gm-panel h2 { margin: 0 0 var(--tw-1); font-size: calc(17 * var(--tw-u)); font-weight: 600; }
.gm-panel p.gm-sub { margin: 0 0 var(--tw-3); color: var(--tw-ink-3); font-size: var(--tw-fs-sm); }
.gm-panel > h2, .gm-panel > .gm-sub, .gm-foot { flex-shrink: 0; }
.gm-list { min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable; margin: 0 calc(-1 * var(--tw-2)); padding: 0 var(--tw-2); }
.gm-row { display: grid; grid-template-columns: 1fr auto auto auto; gap: var(--tw-3); align-items: center; padding: var(--tw-2) 0; border-bottom: 1px solid var(--tw-line); }
.gm-row .gm-kg, .gm-row .gm-val { font-family: var(--tw-mono); color: var(--tw-ink-2); }
.gm-row .gm-val { color: var(--tw-sun); }
.gm-row small { color: var(--tw-aqua); margin-left: var(--tw-1); }
.gm-empty { color: var(--tw-ink-3); padding: var(--tw-4) 0; text-align: center; }
.gm-foot { display: flex; justify-content: space-between; align-items: center; margin-top: var(--tw-3); gap: var(--tw-3); }
.gm-btn { font: 600 var(--tw-fs-md) var(--tw-font); color: #0b1418; background: var(--tw-aqua); border: 0; border-radius: 999px; padding: var(--tw-2) var(--tw-4); cursor: pointer; }
.gm-btn[disabled] { opacity: 0.4; cursor: default; }
.gm-btn.is-ghost { background: var(--tw-fill-2); color: var(--tw-ink); }
.gm-mini { font: 500 var(--tw-fs-sm) var(--tw-font); color: var(--tw-ink-2); background: var(--tw-fill); border: 1px solid var(--tw-line); border-radius: 999px; padding: 2px var(--tw-2); cursor: pointer; }
.gm-gauge { display: none; align-items: center; gap: var(--tw-2); color: var(--tw-ink-2); font-size: var(--tw-fs-md); }
.gm-gauge.is-on { display: flex; }
.gm-gauge b { font-family: var(--tw-mono); font-weight: 500; color: var(--tw-ink); }
.gm-fuel-bar > span { background: var(--tw-sun); }
.gm-fuel.is-low .gm-fuel-bar > span { background: var(--tw-coral); }
.gm-sonar-dots { letter-spacing: 1px; color: var(--tw-aqua); }
.gm-sonar-extra { color: var(--tw-ink-2); font-size: var(--tw-fs-xs); max-width: calc(220 * var(--tw-u)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gm-bait-gauge { color: var(--tw-sun); font-size: var(--tw-fs-sm); }
.gm-bait-gauge b { color: var(--tw-sun); }
.gm-tide-gauge { font-size: var(--tw-fs-sm); color: var(--tw-ink-2); }
.gm-tide-gauge b { font-family: var(--tw-mono); color: var(--tw-aqua); }
.gm-tide-gauge.is-low b { color: #8ef2d6; }
.gm-tide-gauge.is-high b { color: var(--tw-sun); }
.gm-helm-warn { color: var(--tw-coral); font-weight: 600; }
.gm-bark { position: absolute; left: 50%; bottom: calc(max(calc(72 * var(--tw-u)), 13vh) + calc(56 * var(--tw-u))); transform: translateX(-50%) translateY(8px);
	max-width: min(560px, calc(100vw - 2 * var(--tw-edge))); padding: var(--tw-2) var(--tw-4); border-radius: calc(20 * var(--tw-u));
	font: 500 var(--tw-fs-sm) var(--tw-font); color: var(--tw-ink); line-height: 1.45; text-align: center;
	opacity: 0; pointer-events: none; transition: opacity 260ms var(--tw-ease), transform 260ms var(--tw-ease); }
.gm-bark.is-on { opacity: 1; transform: translateX(-50%) translateY(0); }
.tw-root:has(.gm-fight.is-on, .gm-catch.is-on, .gm-panel.is-open) .gm-bark { opacity: 0; }
.gm-bark b { color: var(--tw-sun); font-weight: 600; }
.gm-fish-ai { position: absolute; left: 50%; top: 53%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px;
	padding: 4px 12px; border-radius: 999px; font: 500 var(--tw-fs-xs) var(--tw-font); color: var(--tw-ink);
	opacity: 0; pointer-events: none; transition: opacity 180ms var(--tw-ease); }
.gm-fish-ai.is-on { opacity: 1; }
.gm-fish-ai.is-nibble { color: var(--tw-sun); }
.gm-fish-ai.is-flee { color: var(--tw-coral); }
.gm-fish-ai-bar { width: calc(54 * var(--tw-u)); height: calc(4 * var(--tw-u)); border-radius: 99px; background: var(--tw-fill-2); overflow: hidden; }
.gm-fish-ai-bar > span { display: block; height: 100%; width: 0; background: var(--tw-aqua); transition: width 120ms linear; }
.gm-fish-ai.is-nibble .gm-fish-ai-bar > span { background: var(--tw-sun); }
.gm-fish-ai.is-flee .gm-fish-ai-bar > span { background: var(--tw-coral); }
.gm-panel.gm-inv-panel { width: calc(560 * var(--tw-u)); }
.gm-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 var(--tw-3); padding-bottom: var(--tw-2); border-bottom: 1px solid var(--tw-line); flex-shrink: 0; }
.gm-tab { display: inline-flex; align-items: center; gap: 5px; font: 600 var(--tw-fs-xs) var(--tw-font); color: var(--tw-ink-2); background: var(--tw-fill);
	border: 1px solid var(--tw-line); border-radius: 999px; padding: 5px 11px; cursor: pointer; transition: background var(--tw-fast), border-color var(--tw-fast), color var(--tw-fast); }
.gm-tab:hover { background: var(--tw-fill-2); color: var(--tw-ink); }
.gm-tab[aria-selected='true'] { background: rgba(var(--tw-aqua-rgb), 0.18); border-color: var(--tw-aqua); color: var(--tw-aqua); }
.gm-tab small { font-family: var(--tw-mono); opacity: 0.85; }
.gm-tab-panel[hidden] { display: none; }
.gm-filters { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 var(--tw-2); }
.gm-chip { font: 500 var(--tw-fs-xs) var(--tw-font); color: var(--tw-ink-2); background: var(--tw-fill); border: 1px solid var(--tw-line);
	border-radius: 999px; padding: 3px 9px; cursor: pointer; }
.gm-chip[aria-pressed='true'] { background: rgba(var(--tw-sun-rgb), 0.18); border-color: var(--tw-sun); color: var(--tw-sun); }
.gm-cond-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: var(--tw-2) var(--tw-3); margin-bottom: var(--tw-2);
	border: 1px solid var(--tw-line); border-radius: var(--tw-r-md); background: var(--tw-fill); font-size: var(--tw-fs-xs); color: var(--tw-ink-2); }
.gm-cond-tag { display: inline-block; padding: 1px 7px; border-radius: 999px; background: rgba(var(--tw-aqua-rgb), 0.16); color: var(--tw-aqua); font-weight: 600; }
.gm-bait-bar { margin-bottom: var(--tw-2); padding: var(--tw-2) var(--tw-3); border: 1px solid var(--tw-line); border-radius: var(--tw-r-md); background: var(--tw-fill); }
.gm-bait-bar-head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--tw-2); margin-bottom: 6px; font-size: var(--tw-fs-xs); color: var(--tw-ink-2); }
.gm-bait-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.gm-fish-entry.is-locked { opacity: 0.72; border-style: dashed; }
.gm-fish-entry.is-legendary { border-color: rgba(var(--tw-sun-rgb), 0.55); background: linear-gradient(180deg, rgba(var(--tw-sun-rgb), 0.1), var(--tw-fill)); }
.gm-fish-silhouette { display: grid; place-items: center; width: 100%; aspect-ratio: 36 / 17; border-radius: 4px; background: rgba(8, 22, 34, 0.75); color: rgba(160, 210, 225, 0.45); }
.gm-fish-entry.is-legendary .gm-fish-silhouette { color: rgba(245, 206, 120, 0.88); background: radial-gradient(circle at 50% 45%, rgba(40, 82, 130, 0.45), rgba(8, 18, 32, 0.9)); }
.gm-fish-silhouette svg { width: 78%; height: 78%; }
.gm-legend-tag { display: inline-block; margin-bottom: 3px; padding: 1px 6px; border-radius: 4px; background: rgba(var(--tw-sun-rgb), 0.22); color: var(--tw-sun); font-size: var(--tw-fs-xs); font-weight: 600; }
.gm-backup-box { display: flex; flex-direction: column; gap: var(--tw-2); padding: var(--tw-3); border: 1px solid var(--tw-line); border-radius: var(--tw-r-md); background: var(--tw-fill); }
.gm-backup-box p { margin: 0; font-size: var(--tw-fs-xs); color: var(--tw-ink-2); line-height: 1.6; }
.gm-backup-actions { display: flex; flex-wrap: wrap; gap: var(--tw-2); align-items: center; }
.gm-backup-box textarea { width: 100%; min-height: 96px; box-sizing: border-box; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--tw-line-2);
	background: #0d202d; color: var(--tw-ink); font: 400 var(--tw-fs-xs) var(--tw-mono); resize: vertical; }
.gm-backup-status { font-size: var(--tw-fs-xs); color: var(--tw-aqua); min-height: 1.2em; }
.gm-backup-status.is-err { color: var(--tw-coral); }
.gm-bounty-card { padding: var(--tw-2) var(--tw-3); margin-top: var(--tw-2); border: 1px solid var(--tw-line); border-radius: var(--tw-r-sm); background: rgba(8, 22, 32, 0.45); }
.gm-bounty-card.is-active { border-color: var(--tw-sun); }
.gm-bounty-card p { margin: 4px 0; font-size: var(--tw-fs-xs); color: var(--tw-ink-2); line-height: 1.5; }
.gm-bounty-head { display: flex; justify-content: space-between; gap: var(--tw-2); align-items: baseline; }
.gm-bounty-head b { color: var(--tw-ink); font-size: var(--tw-fs-sm); }
.gm-bounty-head span { color: var(--tw-sun); font-family: var(--tw-mono); font-weight: 600; font-size: var(--tw-fs-sm); }
.gm-spyglass { position: absolute; inset: 0; pointer-events: none; z-index: 40; display: flex; flex-direction: column; align-items: center; justify-content: space-between;
	padding: calc(28 * var(--tw-u)) var(--tw-edge); color: #f4ead6; font: 500 var(--tw-fs-sm) var(--tw-font);
	background: radial-gradient(circle at 50% 50%, transparent 32%, rgba(4, 10, 16, 0.42) 48%, rgba(2, 6, 12, 0.96) 66%); }
.gm-spyglass[hidden] { display: none; }
.gm-spyglass-ring { position: absolute; left: 50%; top: 50%; width: min(68vh, 68vw); height: min(68vh, 68vw); transform: translate(-50%, -50%);
	border-radius: 50%; border: 2px solid rgba(226, 194, 128, 0.45); box-shadow: inset 0 0 28px rgba(0,0,0,0.45); }
.gm-spyglass-ring::before, .gm-spyglass-ring::after { content: ''; position: absolute; left: 50%; top: 50%; background: rgba(226, 194, 128, 0.35); }
.gm-spyglass-ring::before { width: 22px; height: 1px; transform: translate(-50%, -50%); }
.gm-spyglass-ring::after { width: 1px; height: 22px; transform: translate(-50%, -50%); }
.gm-spyglass-top, .gm-spyglass-bot { position: relative; z-index: 2; padding: 6px 14px; border-radius: 999px; background: rgba(6, 16, 24, 0.72); border: 1px solid rgba(226, 194, 128, 0.35); text-align: center; }
.gm-spyglass-target { color: #ffd98a; font-weight: 600; margin-top: 4px; }
.gm-shop-row { display: grid; grid-template-columns: 1fr auto; gap: var(--tw-3); align-items: center; padding: var(--tw-2) 0; border-bottom: 1px solid var(--tw-line); }
.gm-shop-row small { display: block; color: var(--tw-ink-3); font-size: var(--tw-fs-sm); margin-top: 2px; }
.gm-shop-row .gm-have { color: var(--tw-ink-3); font-size: var(--tw-fs-sm); }
.gm-panel.gm-boats { width: calc(780 * var(--tw-u)); }
.gm-boat-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--tw-3); }
.gm-boat-card { min-width: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--tw-line); border-radius: var(--tw-r-md); background: var(--tw-fill); }
.gm-boat-card.is-current { border-color: var(--tw-aqua); }
.gm-boat-image { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: contain; background: #162b38; }
.gm-boat-info { display: flex; flex: 1; flex-direction: column; gap: var(--tw-2); padding: var(--tw-3); }
.gm-boat-info h3 { margin: 0; font-size: var(--tw-fs-lg); }
.gm-boat-size { color: var(--tw-aqua); font: 500 var(--tw-fs-sm) var(--tw-mono); }
.gm-boat-info p { margin: 0; color: var(--tw-ink-2); font-size: var(--tw-fs-sm); line-height: 1.6; }
.gm-boat-info .gm-btn { margin-top: auto; width: 100%; white-space: normal; }
@media (max-width: 600px) { .gm-boat-grid { grid-template-columns: minmax(0, 1fr); } }
.gm-log { margin-top: var(--tw-3); color: var(--tw-ink-3); font-size: var(--tw-fs-sm); line-height: 1.5; }
.gm-fish-log { display: grid; grid-template-columns: repeat(auto-fit,minmax(150px,1fr)); gap: var(--tw-2); margin-top: var(--tw-2); }
.gm-fish-entry { min-width: 0; padding: var(--tw-2); border: 1px solid var(--tw-line); border-radius: var(--tw-r-md); background: var(--tw-fill); }
.gm-fish-entry img { display: block; width: 100%; height: auto; aspect-ratio: 36 / 17; object-fit: contain; }
.gm-fish-entry b { display: block; color: var(--tw-ink); }
.gm-fish-entry span { display: block; }
.gm-order-offer { padding: var(--tw-3); margin-bottom: var(--tw-2); border: 1px solid var(--tw-line-2); border-radius: var(--tw-r-md); background: var(--tw-fill); }
.gm-order-offer .gm-order-head { color: var(--tw-ink-2); }
.gm-order-offer .gm-order-line { margin-top: var(--tw-2); }
.gm-order-offer .gm-order-hint, .gm-order-offer .gm-order-status { margin-top: var(--tw-1); }
.gm-order-goal { margin-top: var(--tw-1); color: var(--tw-ink-2); font-size: var(--tw-fs-sm); }
.gm-order-reward { margin-top: var(--tw-2); color: var(--tw-sun); font-size: var(--tw-fs-xs); line-height: 1.5; }
.gm-journey { margin: var(--tw-3) 0; padding: var(--tw-3); border: 1px solid var(--tw-line); border-radius: var(--tw-r-md); font-size: var(--tw-fs-sm); line-height: 1.5; }
.gm-journey > summary { cursor: pointer; color: var(--tw-ink); font-weight: 600; }
.gm-journey h3 { margin: 0 0 var(--tw-2); font-size: var(--tw-fs-md); }
.gm-story-journal > summary, .gm-story-dialogue h3 { color: #ccbcff; }
.gm-story-entry { margin-top: var(--tw-3); }
.gm-story-entry p, .gm-story-dialogue p { margin: var(--tw-1) 0 var(--tw-2); color: var(--tw-ink-2); line-height: 1.65; white-space: pre-line; overflow-wrap: anywhere; }
.gm-story-dialogue { margin: 0 0 var(--tw-3); padding: var(--tw-3); border: 1px solid rgba(184, 161, 255, 0.3); border-radius: var(--tw-r-md); background: var(--tw-fill); }
.gm-story-dialogue h3 { margin: 0; font-size: var(--tw-fs-sm); font-weight: 600; }
.gm-story-dialogue p { font-size: var(--tw-fs-sm); }
.gm-story-choices { display: flex; flex-wrap: wrap; gap: var(--tw-2); }
.gm-story-choice { padding: var(--tw-2) var(--tw-3); border-radius: var(--tw-r-md); color: var(--tw-ink); text-align: left; white-space: normal; line-height: 1.5; }
.gm-story-choice:hover { border-color: #ccbcff; background: var(--tw-fill-2); }
.gm-story-choice:focus-visible, .gm-story-track > summary:focus-visible { outline: 2px solid #ccbcff; outline-offset: 3px; }
.gm-chapter { padding: var(--tw-2) 0; border-bottom: 1px solid var(--tw-line); color: var(--tw-ink-3); }
.gm-chapter-head { display: flex; justify-content: space-between; gap: var(--tw-2); }
.gm-chapter-head span { flex: none; }
.gm-chapter small { display: block; margin-top: 2px; font-size: var(--tw-fs-xs); }
.gm-chapter.is-current { color: var(--tw-sun); }
.gm-chapter.is-complete { color: var(--tw-aqua); }
.gm-grounds { margin-top: var(--tw-2); color: var(--tw-ink-2); }
.gm-grounds > div { display: flex; justify-content: space-between; gap: var(--tw-2); padding-top: var(--tw-1); }
.gm-grounds .is-open { color: var(--tw-aqua); }
.gm-row.is-order-match > span:first-child { color: var(--tw-aqua); }
.gm-row.is-order-match small { white-space: nowrap; }
.gm-row .gm-cm { font-family: var(--tw-mono); color: var(--tw-ink-3); }
.gm-row.has-cm { grid-template-columns: 1fr auto auto auto auto; }

@media (min-width: 900px) and (max-width: 1240px) {
	.tw-root[data-panel='open'] .gm-purse {
		max-width: calc(100vw - var(--tw-panel-w) - 2 * var(--tw-3) - 240px);
		flex-wrap: wrap;
		justify-content: flex-end;
	}
}
@media (min-width: 900px) and (max-width: 1124px) {
	.tw-root[data-panel='open'] .gm-order { display: none; }
	.tw-root[data-panel='open'] .gm-panel {
		left: calc((100vw - var(--tw-panel-w) - var(--tw-3)) / 2);
	}
}
@media (max-width: 920px) {
	.tw-root:has(.gm-panel.is-open) .gm-order { display: none; }
}

/* catch card: full screen. The world dims and blurs; the fish lies side-on in its own studio light
   (FishPortrait, a WebGPU canvas) between the name above and the numbers below */
.gm-catch-scrim { position: absolute; inset: 0; pointer-events: none; opacity: 0; visibility: hidden;
	background: radial-gradient(70% 60% at 50% 50%, rgba(10, 22, 34, 0.55) 0%, rgba(4, 9, 15, 0.86) 100%);
	-webkit-backdrop-filter: blur(10px) saturate(0.8); backdrop-filter: blur(10px) saturate(0.8);
	transition: opacity 420ms var(--tw-ease), visibility 0s linear 420ms; }
.gm-catch-scrim.is-on { opacity: 1; visibility: visible; transition: opacity 420ms var(--tw-ease), visibility 0s; }
.gm-catch { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: clamp(6px, 1.4vh, 18px);
	padding: var(--tw-6) var(--tw-edge); color: #f4ead6; font: 500 var(--tw-fs-md) var(--tw-font); text-align: center;
	pointer-events: none; opacity: 0; visibility: hidden; transition: opacity 300ms var(--tw-ease), visibility 0s linear 300ms; }
.gm-catch.is-on { opacity: 1; visibility: visible; transition: opacity 300ms var(--tw-ease), visibility 0s; }
.gm-catch-top, .gm-catch-bottom { display: flex; flex-direction: column; align-items: center; opacity: 0; }
.gm-catch.is-on .gm-catch-top { animation: gm-rise 700ms var(--tw-ease) 120ms forwards; }
.gm-catch.is-on .gm-catch-bottom { animation: gm-rise 700ms var(--tw-ease) 520ms forwards; }
@keyframes gm-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
.gm-catch-eyebrow { display: flex; align-items: center; justify-content: center; min-height: calc(26 * var(--tw-u)); margin-bottom: var(--tw-2);
	font-size: var(--tw-fs-sm); font-weight: 700; letter-spacing: 0.32em; text-transform: uppercase; color: rgba(244, 234, 214, 0.62); }
.gm-badge { display: inline-flex; align-items: center; gap: 0.5em; padding: calc(4 * var(--tw-u)) calc(12 * var(--tw-u)); border-radius: 4px;
	letter-spacing: 0.22em; font-weight: 800; transform: scale(2.4) rotate(-8deg); opacity: 0; }
.gm-catch.is-on .gm-badge { animation: gm-stamp 520ms cubic-bezier(0.3, 1.5, 0.5, 1) 900ms forwards; }
.gm-badge.is-record { color: #2a1604; background: linear-gradient(100deg, #f3cf8a 0%, #d9a441 40%, #fff0cf 50%, #d9a441 60%, #f3cf8a 100%); background-size: 250% 100%;
	box-shadow: 0 0 0 2px rgba(42, 22, 4, 0.35) inset, 0 0 26px rgba(217, 164, 65, 0.55); }
.gm-catch.is-on .gm-badge.is-record { animation: gm-stamp 520ms cubic-bezier(0.3, 1.5, 0.5, 1) 900ms forwards, gm-shine 2.6s var(--tw-ease-io) 1.6s infinite; }
.gm-badge.is-new { color: #062420; background: #6fd6c6; box-shadow: 0 0 0 2px rgba(6, 36, 32, 0.3) inset, 0 0 22px rgba(111, 214, 198, 0.45); }
.gm-badge.is-plain { color: rgba(244, 234, 214, 0.8); background: none; box-shadow: inset 0 0 0 1px rgba(244, 234, 214, 0.35); }
@keyframes gm-stamp { 0% { transform: scale(2.4) rotate(-8deg); opacity: 0; } 70% { transform: scale(0.94) rotate(-3deg); opacity: 1; } 100% { transform: scale(1) rotate(-3deg); opacity: 1; } }
@keyframes gm-shine { 0% { background-position: 100% 0; } 100% { background-position: -150% 0; } }
.gm-catch h2 { margin: 0; font-family: 'Caveat Brush', 'Kalam', var(--tw-font); font-weight: 400; font-size: clamp(38px, 6.2vw, 92px); line-height: 1; letter-spacing: 0.01em;
	color: #fbf1dc; text-shadow: 0 2px 0 rgba(0, 0, 0, 0.35), 0 8px 30px rgba(0, 0, 0, 0.45); }
.gm-catch-sci { margin-top: calc(4 * var(--tw-u)); font-family: 'Kalam', var(--tw-font); font-style: italic; color: rgba(244, 234, 214, 0.66); font-size: clamp(13px, 1.3vw, 19px); }
.gm-catch-stage { position: relative; width: min(94vw, 1400px, calc(46vh * 2.4)); aspect-ratio: 2.4 / 1; }
.gm-catch-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%;
	-webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 14%, #000 86%, transparent 100%); mask-image: linear-gradient(90deg, transparent 0%, #000 14%, #000 86%, transparent 100%); }
.gm-catch-loading { display: none; position: absolute; inset: 0; place-items: center; color: rgba(244, 234, 214, 0.7); }
.gm-catch.is-loading .gm-catch-loading { display: grid; }
.gm-catch.is-loading .gm-catch-stage canvas, .gm-catch.is-loading .gm-splash, .gm-catch.is-loading .gm-catch-stage::before { visibility: hidden; }
/* the card owns the screen: the minimap and the settings rail step aside */
.tw-root:has(.gm-catch.is-on) .gm-map, .tw-root:has(.gm-catch.is-on) .tw-rail { opacity: 0; pointer-events: none; transition: opacity 300ms; }
.gm-catch-stage::before { content: ''; position: absolute; left: 12%; right: 12%; bottom: 6%; height: 16%; border-radius: 50%;
	background: radial-gradient(closest-side, rgba(0, 0, 0, 0.5), transparent); opacity: 0; }
.gm-catch.is-on .gm-catch-stage::before { animation: gm-fade 900ms var(--tw-ease) 350ms forwards; }
@keyframes gm-fade { to { opacity: 1; } }
.gm-splash { position: absolute; left: 50%; top: 52%; width: 0; height: 0; pointer-events: none; }
.gm-splash i { position: absolute; left: 0; top: 0; width: var(--s); height: var(--s); margin: calc(var(--s) / -2); border-radius: 50%;
	background: radial-gradient(circle at 35% 35%, rgba(255, 255, 255, 0.95), rgba(190, 235, 245, 0.55) 55%, transparent 72%); opacity: 0; }
.gm-catch.is-on:not(.is-loading) .gm-splash i { animation: gm-drop 1100ms cubic-bezier(0.2, 0.7, 0.3, 1) var(--d) forwards; }
@keyframes gm-drop { 0% { opacity: 0; transform: translate(0, 0) scale(0.4); } 12% { opacity: 1; }
	100% { opacity: 0; transform: translate(var(--x), var(--y)) scale(1); } }
.gm-catch-stats { display: flex; justify-content: center; gap: clamp(8px, 1.6vw, 22px); margin-top: var(--tw-2); }
.gm-stat { min-width: clamp(96px, 11vw, 150px); padding: calc(10 * var(--tw-u)) calc(16 * var(--tw-u)) calc(9 * var(--tw-u)); border-radius: 6px;
	background: linear-gradient(180deg, rgba(232, 220, 192, 0.12), rgba(232, 220, 192, 0.05)); box-shadow: inset 0 0 0 1px rgba(214, 180, 110, 0.38), 0 10px 30px rgba(0, 0, 0, 0.25); }
.gm-stat span { display: block; font-size: var(--tw-fs-xs); font-weight: 700; letter-spacing: 0.22em; text-transform: uppercase; color: rgba(222, 190, 125, 0.9); }
.gm-stat b { display: block; margin-top: calc(4 * var(--tw-u)); font: 600 clamp(20px, 2.2vw, 32px) var(--tw-mono); color: #fbf1dc; white-space: nowrap; }
.gm-stat b small { font-size: 0.55em; font-weight: 500; color: rgba(244, 234, 214, 0.7); margin-left: 0.2em; }
.gm-stat i { display: block; white-space: nowrap; font-style: normal; font-family: var(--tw-mono); font-size: var(--tw-fs-sm); color: rgba(244, 234, 214, 0.5); margin-top: 2px; }
.gm-stat.is-value b { color: #f0c46a; }
.gm-catch-note { margin-top: var(--tw-3); min-height: 1.4em; color: rgba(244, 234, 214, 0.78); font-family: 'Kalam', var(--tw-font); font-size: clamp(14px, 1.25vw, 19px); line-height: 1.4; }
.gm-catch-note b { color: #f0c46a; font-weight: 700; }
.gm-catch-note.is-warn { color: #ff9a8a; }
.gm-catch-foot { display: flex; align-items: center; justify-content: center; gap: var(--tw-2); margin-top: var(--tw-3); color: rgba(244, 234, 214, 0.5); font-size: var(--tw-fs-sm); }
.gm-catch-foot kbd { font: 600 var(--tw-fs-xs) var(--tw-mono); color: #f4ead6; padding: 2px calc(6 * var(--tw-u)); border-radius: 4px; border: 1px solid rgba(244, 234, 214, 0.3); background: rgba(244, 234, 214, 0.08); }
.gm-catch-timer { width: calc(80 * var(--tw-u)); height: 2px; margin-left: var(--tw-2); border-radius: 2px; background: rgba(244, 234, 214, 0.15); overflow: hidden; }
.gm-catch-timer > span { display: block; height: 100%; width: 100%; background: rgba(244, 234, 214, 0.55); transform-origin: 0 50%; }
.gm-catch.is-on:not(.is-loading) .gm-catch-timer > span { animation: gm-timer var(--gm-catch-ms, 9000ms) linear forwards; }
@keyframes gm-timer { from { transform: scaleX(1); } to { transform: scaleX(0); } }
@media (prefers-reduced-motion: reduce) {
	.gm-catch.is-on .gm-catch-top, .gm-catch.is-on .gm-catch-bottom { animation: none; opacity: 1; }
	.gm-catch.is-on .gm-badge, .gm-catch.is-on .gm-badge.is-record { animation: none; transform: rotate(-3deg); opacity: 1; }
	.gm-catch.is-on .gm-splash i { animation: none; }
}
@media (max-width: 640px) {
	.gm-catch-stage { width: 96vw; }
	.gm-catch-stats { gap: 6px; }
	.gm-stat { min-width: 0; padding: 8px 10px; }
}
@media (max-height: 700px) {
	.gm-catch { gap: 6px; padding-block: var(--tw-3); }
	.gm-catch-stage { width: min(94vw, 1400px, calc(36vh * 2.4)); }
}
`;

const h = ( tag, cls, html ) => {

	const e = document.createElement( tag );
	if ( cls ) e.className = cls;
	if ( html !== undefined ) e.innerHTML = html;
	return e;

};

export class GameHUD {

	constructor( ui, game ) {

		this.ui = ui;
		this.game = game;
		const style = h( 'style' );
		style.textContent = CSS;
		document.head.append( style );

		this.purse = h( 'div', 'gm-purse tw-glass', `<span class="gm-money">$0</span><span class="gm-cooler"><span class="gm-cooler-label">保温箱</span><span class="gm-cooler-bar"><span></span></span><span class="gm-cooler-kg">0 / 30 kg</span></span><span class="gm-gauge gm-tide-gauge"><span>潮汐</span><b class="gm-tide-val">0.00m</b><span class="gm-tide-tag">平潮</span></span><span class="gm-gauge gm-streak"><span>连钓</span><b class="gm-streak-val">×2</b></span><span class="gm-gauge gm-bait-gauge"><span>鱼饵</span><b class="gm-bait-name">通用虾饵</b><span class="gm-bait-count">无限</span></span><span class="gm-gauge gm-helm"><span>航海</span><b class="gm-helm-spd">0.0 kn</b><span class="gm-helm-hdg">北 0°</span><span class="gm-helm-tag"></span><span class="gm-helm-warn"></span></span><span class="gm-gauge gm-fuel"><span>燃油</span><span class="gm-cooler-bar gm-fuel-bar"><span></span></span><b class="gm-fuel-l">40 L</b></span><span class="gm-gauge gm-sonar"><span>探鱼器</span><b class="gm-sonar-d">0 m</b><span class="gm-sonar-dots"></span><span class="gm-sonar-extra"></span></span>` );
		this.tideEl = this.purse.querySelector( '.gm-tide-gauge' );
		this.tideVal = this.purse.querySelector( '.gm-tide-val' );
		this.tideTag = this.purse.querySelector( '.gm-tide-tag' );
		this.fuelEl = this.purse.querySelector( '.gm-fuel' );
		this.fuelBar = this.purse.querySelector( '.gm-fuel-bar > span' );
		this.fuelL = this.purse.querySelector( '.gm-fuel-l' );
		this.sonarEl = this.purse.querySelector( '.gm-sonar' );
		this.sonarD = this.purse.querySelector( '.gm-sonar-d' );
		this.sonarDots = this.purse.querySelector( '.gm-sonar-dots' );
		this.sonarExtra = this.purse.querySelector( '.gm-sonar-extra' );
		this.helmEl = this.purse.querySelector( '.gm-helm' );
		this.helmSpd = this.purse.querySelector( '.gm-helm-spd' );
		this.helmHdg = this.purse.querySelector( '.gm-helm-hdg' );
		this.helmTag = this.purse.querySelector( '.gm-helm-tag' );
		this.helmWarn = this.purse.querySelector( '.gm-helm-warn' );
		this.streakEl = this.purse.querySelector( '.gm-streak' );
		this.streakVal = this.purse.querySelector( '.gm-streak-val' );
		this.baitEl = this.purse.querySelector( '.gm-bait-gauge' );
		this.baitName = this.purse.querySelector( '.gm-bait-name' );
		this.baitCount = this.purse.querySelector( '.gm-bait-count' );
		this.moneyEl = this.purse.querySelector( '.gm-money' );
		this.coolerEl = this.purse.querySelector( '.gm-cooler' );
		this.coolerBar = this.purse.querySelector( '.gm-cooler-bar > span' );
		this.coolerKg = this.purse.querySelector( '.gm-cooler-kg' );
		this.coolerLabel = this.purse.querySelector( '.gm-cooler-label' );

		this.fight = h( 'div', 'gm-fight tw-glass', `
			<div class="gm-fight-head"><span class="gm-fight-call">鱼上钩了！</span><span class="gm-fight-dist">0 m</span></div>
			<div class="gm-tension"><span class="gm-band"></span><span class="gm-danger"></span><span class="gm-needle"></span></div>
			<div class="gm-stamina"><span>鱼体力</span><span class="gm-stamina-bar"><span></span></span></div>` );
		this.fCall = this.fight.querySelector( '.gm-fight-call' );
		this.fDist = this.fight.querySelector( '.gm-fight-dist' );
		this.fBand = this.fight.querySelector( '.gm-band' );
		this.fNeedle = this.fight.querySelector( '.gm-needle' );
		this.fStam = this.fight.querySelector( '.gm-stamina-bar > span' );

		this.bite = h( 'div', 'gm-bite', '!' );
		this.fishAiEl = h( 'div', 'gm-fish-ai tw-glass', '<span class="gm-fish-ai-label"></span><span class="gm-fish-ai-bar"><span></span></span>' );
		this.fishAiLabel = this.fishAiEl.querySelector( '.gm-fish-ai-label' );
		this.fishAiBar = this.fishAiEl.querySelector( '.gm-fish-ai-bar > span' );
		this.barkEl = h( 'div', 'gm-bark tw-glass' );
		this._barkTimer = null;
		this.cast = h( 'div', 'gm-cast', '<span></span>' );
		this.castBar = this.cast.firstChild;
		this.dot = h( 'div', 'gm-dot' );
		this.rescue = h( 'section', 'gm-rescue tw-glass tw-interactive', `
			<div class="gm-rescue-title" role="status">船只已翻覆</div>
			<p>免费回港，保留渔获、金币和任务进度；取消当前鱼线。按 Esc 可使用鼠标点击。</p>
			<div class="gm-rescue-actions"><span class="gm-rescue-hold">长按 X 2 秒</span><button type="button" class="gm-btn">救援回港</button></div>
			<progress max="1" value="0" aria-label="长按救援进度"></progress>` );
		this.rescue.hidden = true;
		this.rescueTitle = this.rescue.querySelector( '.gm-rescue-title' );
		this.rescueHold = this.rescue.querySelector( '.gm-rescue-hold' );
		this.rescueProgress = this.rescue.querySelector( 'progress' );
		this.rescue.querySelector( 'button' ).onclick = () => game.rescueToHarbor();
		this.catchScrim = h( 'div', 'gm-catch-scrim' );
		this.catchCard = h( 'div', 'gm-catch tw-glass' );
		this.catchOpen = false;
		this.spyglass = h( 'div', 'gm-spyglass', `<div class="gm-spyglass-ring"></div><div class="gm-spyglass-top"><span class="gm-spyglass-readout">灯塔望远镜 · 0° · 3.5×</span><div class="gm-spyglass-target"></div></div><div class="gm-spyglass-bot">转动鼠标远眺海面 · 滚轮变焦 · 对准目标按 G 标记坐标 · Esc 或再次按 G 退出</div>` );
		this.spyglass.hidden = true;
		this.spyglassReadout = this.spyglass.querySelector( '.gm-spyglass-readout' );
		this.spyglassTarget = this.spyglass.querySelector( '.gm-spyglass-target' );
		const hud = ui.hud || ui.root;
		hud.append( this.catchScrim, this.spyglass, this.purse, this.fight, this.bite, this.fishAiEl, this.barkEl, this.cast, this.dot, this.rescue, this.catchCard );
		this.orderCard = h( 'div', 'gm-order tw-glass' );
		( hud.querySelector( '.tw-tl' ) || hud ).append( this.orderCard );

		// panels (interactive)
		this.inv = h( 'div', 'gm-panel gm-inv-panel tw-glass tw-interactive' );
		this.stand = h( 'div', 'gm-panel tw-glass tw-interactive' );
		ui.root.append( this.inv, this.stand );
		this.invOpen = false;
		this.standOpen = false;
		this.invTab = 'catch';
		this.fishFilter = 'all';
		this.photoFilter = 'all';
		this.catchSort = 'recent';
		this._backupMsg = null;
		this.workshop = new BoatWorkshop( this );
		this._last = {};
		game.state.onChange( () => this.refresh() );
		this.refresh();

	}

	toast( text, ms ) {

		this.ui.toast( text, ms );

	}

	showBark( speaker, line, ms = 4200 ) {

		if ( ! this.barkEl || ! line ) return;
		if ( this._barkTimer ) clearTimeout( this._barkTimer );
		this.barkEl.innerHTML = speaker ? `<b>${ speaker }</b>：“${ line }”` : line;
		this.barkEl.classList.add( 'is-on' );
		this._barkTimer = setTimeout( () => {

			this.barkEl?.classList?.remove( 'is-on' );
			this._barkTimer = null;

		}, ms );

	}

	hideBark() {

		if ( this._barkTimer ) { clearTimeout( this._barkTimer ); this._barkTimer = null; }
		this.barkEl?.classList?.remove( 'is-on' );

	}

	refresh() {

		const s = this.game.state;
		const st = s.stats;
		this.moneyEl.textContent = `$${ s.money.toLocaleString() }`;
		const kg = s.holdKg;
		this.coolerLabel.textContent = s.upgrades.hold > 0 ? '鱼舱' : '保温箱';
		this.coolerKg.textContent = `${ kg.toFixed( 1 ) } / ${ st.holdKg } kg`;
		this.coolerBar.style.width = `${ Math.min( 100, kg / st.holdKg * 100 ) }%`;
		this.coolerEl.classList.toggle( 'is-full', kg > st.holdKg * 0.9 );
		if ( this._last.money !== undefined && this._last.money !== s.money ) {

			this.purse.classList.remove( 'is-bump' );
			void this.purse.offsetWidth;
			this.purse.classList.add( 'is-bump' );

		}

		this._last.money = s.money;
		this.renderOrderCard();
		const panel = this.invOpen ? this.inv : this.standOpen ? this.stand : null;
		const scrollTop = panel?.querySelector( '.gm-list' )?.scrollTop || 0;
		const journeyOpen = panel?.querySelector( 'details.gm-journey' )?.open || false;
		const storyOpen = panel?.querySelector( 'details.gm-story-journal' )?.open || false;
		const seaOpen = panel?.querySelector( 'details.gm-sea-journal' )?.open || false;
		const dialogueOpen = panel?.querySelector( 'details.gm-sea-dialogue' )?.open || false;
		const expeditionOpen = panel?.querySelector( 'details.gm-expedition-journal' )?.open || false;
		const fieldOpen = panel?.querySelector( 'details.gm-field-guide' )?.open || false;
		const wreckDialogueOpen = panel?.querySelector( 'details.gm-expedition-dialogue' )?.open || false;
		const surveyOpen = panel?.querySelector( 'details.gm-marine-survey' )?.open || false;
		const voyageOpen = [ 'gm-radio', 'gm-cabin', 'gm-station-dialogue', 'gm-restoration', 'gm-secrets', 'gm-bounty-board', 'gm-bait-shop', 'gm-keeper-log' ].map( ( cls ) => [ cls, panel?.querySelector( `details.${ cls }` )?.open || false ] );
		const focused = typeof document !== 'undefined' && panel?.contains?.( document.activeElement ) ? document.activeElement : null;
		const focusAttribute = focused && [ 'data-release', 'data-sell', 'data-all', 'data-buy', 'data-buy-bait', 'data-equip-bait', 'data-bounty-accept', 'data-bounty-abandon', 'data-bounty-refresh', 'data-inv-tab', 'data-fish-filter', 'data-photo-filter', 'data-catch-sort', 'data-fuel', 'data-close', 'data-story', 'data-sea-journal', 'data-expedition', 'data-survey', 'data-survey-route', 'data-radio', 'data-exhibit', 'data-cabin-photo', 'data-station-return', 'data-restoration' ].find( ( name ) => focused.hasAttribute( name ) );
		const focusSelector = focusAttribute ? `[${ focusAttribute }="${ focused.getAttribute( focusAttribute ) }"]`
			: focused?.tagName === 'SUMMARY' ? [ 'gm-radio', 'gm-cabin', 'gm-station-dialogue', 'gm-restoration', 'gm-secrets', 'gm-bounty-board', 'gm-bait-shop', 'gm-keeper-log', 'gm-marine-survey', 'gm-expedition-dialogue', 'gm-expedition-journal', 'gm-field-guide', 'gm-sea-dialogue', 'gm-sea-journal', 'gm-story-journal', 'gm-journey' ].find( ( cls ) => focused.parentElement?.classList.contains( cls ) ) : null;
		if ( this.invOpen ) this.renderInventory();
		if ( this.standOpen ) {

			if ( this.vendor?.kind === 'shop' ) this.renderShop();
			else if ( this.vendor?.kind === 'elder' ) this.renderElder();
			else if ( this.vendor?.kind === 'trophy' ) this.renderTrophyWall();
			else if ( this.vendor?.kind === 'campfire' ) this.renderCampfire();
			else this.renderStand();

		}
		const journey = panel?.querySelector( 'details.gm-journey' );
		if ( journey ) journey.open = journeyOpen;
		const story = panel?.querySelector( 'details.gm-story-journal' );
		if ( story ) story.open = storyOpen;
		const sea = panel?.querySelector( 'details.gm-sea-journal' );
		if ( sea ) sea.open = seaOpen;
		const dialogue = panel?.querySelector( 'details.gm-sea-dialogue' );
		if ( dialogue ) dialogue.open = dialogueOpen;
		for ( const [ selector, open ] of [ [ 'details.gm-expedition-journal', expeditionOpen ], [ 'details.gm-field-guide', fieldOpen ], [ 'details.gm-expedition-dialogue', wreckDialogueOpen ], [ 'details.gm-marine-survey', surveyOpen ] ] ) {

			const details = panel?.querySelector( selector ); if ( details ) details.open = open;

		}
		for ( const [ cls, open ] of voyageOpen ) { const el = panel?.querySelector( `details.${ cls }` ); if ( el ) el.open = open; }
		if ( focusSelector ) {

			const nextFocus = panel.querySelector( focusSelector.startsWith( '[' ) ? focusSelector : `details.${ focusSelector } > summary` )
				|| ( focusAttribute === 'data-sea-journal' ? panel.querySelector( 'details.gm-sea-dialogue > summary' ) : focusAttribute === 'data-expedition' ? panel.querySelector( 'details.gm-expedition-dialogue > summary' ) : [ 'data-survey', 'data-survey-route' ].includes( focusAttribute ) ? panel.querySelector( 'details.gm-marine-survey > summary' ) : focusAttribute === 'data-radio' ? panel.querySelector( 'details.gm-radio > summary' ) : focusAttribute === 'data-station-return' ? panel.querySelector( 'details.gm-station-dialogue > summary' ) : focusAttribute === 'data-restoration' ? panel.querySelector( 'details.gm-restoration > summary' ) : null );
			nextFocus?.focus( { preventScroll: true } );

		}
		const list = panel?.querySelector( '.gm-list' );
		if ( list ) list.scrollTop = scrollTop;

	}

	renderOrderCard() {

		const trackOpen = this.orderCard.querySelector?.( '.gm-main-story-track' )?.open || false;
		const seaTrackOpen = this.orderCard.querySelector?.( '.gm-sea-track' )?.open || false;
		const active = this.game.state.story?.stage > 0;
		const objective = active ? storyObjective( this.game.state ) : null;
		const seaStage = this.game.state.seaJournal?.stage || 0;
		const sea = seaStage > 0 && seaStage < 4 ? seaJournalObjective( this.game.state ) : null;
		const wreckStage = this.game.state.expedition?.stage || 0, wreck = wreckStage > 0 && wreckStage < 5 ? expeditionObjective( this.game.state ) : null;
		const wreckOpen = this.orderCard.querySelector?.( '.gm-expedition-track' )?.open || false;
		const voyage = this.game.state.voyage, stationOpen = this.orderCard.querySelector?.( '.gm-station-track' )?.open || false;
		this.orderCard.innerHTML = this.orderMarkup( true ) + ( objective ? `<details class="gm-story-track gm-main-story-track tw-interactive" ${ trackOpen ? 'open' : '' }>
			<summary>☆ ${ objective.title } · I 日志</summary><p>${ objective.text }</p>${ objective.location ? '<div class="gm-order-hint">蓝紫色 ☆ 指向支线目标</div>' : '' }</details>` : '' )
			+ ( sea ? `<details class="gm-story-track gm-sea-track tw-interactive" ${ seaTrackOpen ? 'open' : '' }><summary>◎ 探索 · ${ sea.title }</summary><p>${ sea.text }</p><div class="gm-order-hint">绿色 ◎ 指向见闻目标 · M 看路线 · I 看见闻</div></details>` : '' )
			+ ( wreck ? `<details class="gm-story-track gm-expedition-track tw-interactive" ${ wreckOpen ? 'open' : '' }><summary>⚓ ${ wreck.title }</summary><p>${ wreck.text }</p><div class="gm-order-hint">M 查看 ⚓ 目标 · I 探索日志</div></details>` : '' )
			+ ( voyage?.station > 0 && voyage.station < 5 ? `<details class="gm-story-track gm-station-track tw-interactive" ${ stationOpen ? 'open' : '' }><summary>▤ 失联的海洋观测站</summary><p>${ STATION_STEPS[ voyage.station ] }</p><div class="gm-order-hint">M 查看 ▤ · 船上 B 电台</div></details>` : '' );

	}

	storyJournalMarkup() {

		const s = this.game.state;
		if ( ! s.story?.stage ) return '';
		const objective = storyObjective( s );
		const entries = storyJournal( s ).map( ( entry ) => `<article class="gm-story-entry"><b>${ entry.title }</b><p>${ entry.text }</p></article>` ).join( '' );
		return `<details class="gm-journey gm-story-journal"><summary>☆ ${ STORY_TITLE } · ${ s.story.stage === 6 ? '已完成' : '进行中' }</summary>
			<div class="gm-story-entry"><b>${ objective.title }</b><p>${ objective.text }</p></div>${ entries }</details>`;

	}

	storyDialogueMarkup( kind ) {

		const dialogue = this.game.state.story ? storyDialogue( this.game.state, kind ) : null;
		if ( ! dialogue ) return '';
		return `<section class="gm-story-dialogue" aria-label="支线对话"><h3>☆ ${ STORY_TITLE }</h3><p>${ dialogue.text }</p>
			<div class="gm-story-choices">${ dialogue.choices.map( ( choice ) => `<button type="button" class="gm-mini gm-story-choice" data-story="${ choice.id }">${ choice.label }</button>` ).join( '' ) }</div></section>`;

	}

	seaJournalMarkup() {

		const s = this.game.state;
		if ( ! s.seaJournal || ( ! s.seaJournal.stage && ! s.isGroundUnlocked( 'deep' ) ) ) return '';
		const objective = seaJournalObjective( s );
		const complete = s.seaJournal.stage === 4;
		const entries = seaJournalEntries( s ).map( ( entry ) => `<article class="gm-story-entry"><b>${ entry.title }</b><p>${ entry.text }</p></article>` ).join( '' );
		return `<details class="gm-journey gm-sea-journal"><summary>航海见闻 · ${ SEA_JOURNAL_TITLE } · ${ complete ? '已完成' : s.seaJournal.stage ? '探索中' : '可探寻' }</summary>
			${ complete ? '<p class="gm-sea-title">纪念称号 · 深海见证者</p>' : '' }<div class="gm-story-entry"><b>${ objective.title }</b><p>${ objective.text }</p></div>${ entries }</details>`;

	}

	seaJournalDialogueMarkup( kind ) {

		const dialogue = this.game.state.seaJournal ? seaJournalDialogue( this.game.state, kind ) : null;
		if ( ! dialogue ) return '';
		return `<details class="gm-story-dialogue gm-sea-dialogue"><summary>聊聊海上的见闻 · ${ SEA_JOURNAL_TITLE }</summary><p>${ dialogue.text }</p>
			<div class="gm-story-choices">${ dialogue.choices.map( ( choice ) => `<button type="button" class="gm-mini gm-story-choice" data-sea-journal="${ choice.id }">${ choice.label }</button>` ).join( '' ) }</div></details>`;

	}

	bindStoryChoices() {

		for ( const button of this.stand.querySelectorAll( '[data-story]' ) ) button.onclick = () => this.game.talkStory( button.dataset.story );
		for ( const button of this.stand.querySelectorAll( '[data-sea-journal]' ) ) button.onclick = () => this.game.talkSeaJournal( button.dataset.seaJournal );
		for ( const button of this.stand.querySelectorAll( '[data-expedition]' ) ) button.onclick = () => this.game.talkExpedition( button.dataset.expedition );
		for ( const button of this.stand.querySelectorAll( '[data-survey]' ) ) button.onclick = () => this.game.claimSurvey( button.dataset.survey );
		this.bindSurveyRoutes( this.stand );
		for ( const button of this.stand.querySelectorAll( '[data-station-return]' ) ) button.onclick = () => this.game.returnStation();
		for ( const button of this.stand.querySelectorAll( '[data-restoration]' ) ) button.onclick = () => this.game.talkRestoration( button.dataset.restoration );

	}

	bindSurveyRoutes( panel ) {

		for ( const button of panel.querySelectorAll( '[data-survey-route]' ) ) button.onclick = () => this.game.navigateSurvey( button.dataset.surveyRoute );

	}

	expeditionMarkup( kind = null ) {

		const state = this.game.state;
		if ( ! state.expedition || ! state.isGroundUnlocked( 'reef' ) ) return '';
		if ( kind ) {

			const d = expeditionDialogue( state, kind );
			return d ? `<details class="gm-story-dialogue gm-expedition-dialogue"><summary>⚓ 归潮号的最后一程</summary><p>${ d.text }</p><div class="gm-story-choices">${ d.choices.map( ( c ) => `<button type="button" class="gm-mini gm-story-choice" data-expedition="${ c.id }">${ c.label }</button>` ).join( '' ) }</div></details>` : '';

		}
		const goal = expeditionObjective( state );
		return `<details class="gm-journey gm-expedition-journal"><summary>⚓ 归潮号的最后一程 · ${ state.expedition.stage === 5 ? '已归港' : state.expedition.stage ? '探索中' : '可探寻' }</summary><p>${ goal.text }</p>${ expeditionEntries( state ).map( ( text, i ) => `<article class="gm-story-entry"><b>见闻 ${ i + 1 }</b><p>${ text }</p></article>` ).join( '' ) }</details>`;

	}

	radioMarkup() {

		const state = this.game.state, v = state.voyage;
		if ( ! v ) return '';
		const aboard = [ 'boat', 'deck' ].includes( this.game.app?.player.mode ), open = state.isGroundUnlocked( 'reef' ), e = v.event;
		return `<details class="gm-journey gm-radio"><summary>▤ 船载电台 · ${ e ? e.accepted ? '航程进行中' : '收到新消息' : '守听中' }</summary><p class="gm-sub">船上按 B 打开；电台以文字播报，不会接管镜头。未回应或错过消息没有惩罚。${ aboard ? '' : '回应消息需要回到船上。' }</p>
			${ this.restorationMarkup() }
			<article class="gm-field-card"><b>失联的海洋观测站 · ${ v.station === 5 ? '已修复并回港' : `${ v.station } / 5` }</b><p>${ open ? STATION_STEPS[ v.station ] : '开放珊瑚礁后，可回应海湾七号的旧呼号。' }</p>${ open && v.station === 0 ? '<p>“这里是海湾七号，自动值守……有人收到吗？”</p><button class="gm-mini" data-radio="accept" ' + ( aboard ? '' : 'disabled' ) + '>回应旧呼号</button>' : '' }${ STATION_ENTRIES.slice( 0, v.station ).map( ( text ) => `<p>${ text }</p>` ).join( '' ) }</article>
			${ e ? `<article class="gm-field-card"><b>${ EVENT_TYPES[ e.type ].name }</b><p>${ EVENT_TYPES[ e.type ].text }</p><p>${ EVENT_TYPES[ e.type ].task }</p><p>剩余约 ${ Math.ceil( e.remaining / 60 ) } 分钟航行时间；菜单、下潜和离船时暂停。</p>${ ! e.accepted ? `<button class="gm-mini" data-radio="respond" ${ aboard ? '' : 'disabled' }>回应并标记坐标</button>` : '<p>已回应 · M 查看电台坐标</p>' } <button class="gm-mini" data-radio="decline" ${ aboard ? '' : 'disabled' }>结束这次消息</button></article>` : '<p>在开放礁区后的海上航行片刻，会收到新的消息。黄昏和夜间有机会遇到银色鱼群与微光。</p>' }
			<details><summary>最近的电台与航海记录 · ${ v.log.length }</summary>${ v.log.slice().reverse().map( ( entry ) => `<p><b>${ Math.floor( entry.hour ) }:${ String( Math.floor( entry.hour % 1 * 60 ) ).padStart( 2, '0' ) }</b> ${ radioLogText( entry.kind ) }</p>` ).join( '' ) || '<p>等待下一次出航。</p>' }</details></details>`;

	}

	secretsMarkup() {

		const s = this.game.state.secrets; if ( ! s ) return '';
		const c = this.game.secrets?.conditions || {};
		return `<details class="gm-journey gm-secrets"><summary>✧ 追潮寻迹 · ${ s.found.length } / ${ SECRET_SITES.length }</summary>
			<p class="gm-sub" data-secret-status>${ secretsStatusText( this.game ) }</p>
			${ SECRET_SITES.map( site => `<article class="gm-story-entry"><b>${ site.name } · ${ s.found.includes( site.id ) ? site.keepsake : '尚未记录' }</b><p${ s.found.includes( site.id ) ? '' : ` data-secret-hint="${ site.id }"` }>${ s.found.includes( site.id ) ? site.clue : secretHint( site.id, s, c ) }</p></article>` ).join( '' ) }
			${ s.found.length === SECRET_SITES.length ? '<p>纪念称号：追潮寻迹者。三段见闻已留在这片海湾。</p>' : '' }</details>`;

	}

	cabinMarkup() {

		const state = this.game.state, v = state.voyage; if ( ! v ) return '';
		const aboard = [ 'boat', 'deck' ].includes( this.game.app?.player.mode );
		return `<details class="gm-journey gm-cabin"><summary>我的驾驶舱 · 收藏 ${ v.salvaged.length } / ${ SALVAGE.length }</summary><p class="gm-sub">需要远海大船的绞盘打捞：潜水挂绳，回船停稳，在目标 12 米内长按 G 约 12 秒。松手暂停；雷暴、倾斜或船速过快时暂停，离开范围后重新起吊。船上可更换实物陈列与墙上的照片。</p>
			<p>${ v.hooked ? '已挂绳：' + SALVAGE.find( ( s ) => s.id === v.hooked )?.name + ' · M 查看位置' : '还没有挂绳的打捞物。' }</p>
			<div class="gm-story-choices"><button class="gm-mini" data-exhibit="none" ${ aboard ? '' : 'disabled' }>收起实物</button>${ SALVAGE.map( ( s ) => `<button class="gm-mini" data-exhibit="${ s.id }" ${ aboard && v.salvaged.includes( s.id ) ? '' : 'disabled' }>${ s.name }${ v.display === s.id ? ' · 陈列中' : v.salvaged.includes( s.id ) ? '' : ' · 待打捞' }</button>` ).join( '' ) }</div>
			<p>选择自己的照片放进相框：</p><div class="gm-story-choices"><button class="gm-mini" data-cabin-photo="none" ${ aboard ? '' : 'disabled' }>收起照片</button>${ Object.keys( state.fieldPhotos ).map( ( id ) => `<button class="gm-mini" data-cabin-photo="${ id }" ${ aboard ? '' : 'disabled' }>${ FIELD_SUBJECTS[ id ].name }${ v.photo === id ? ' · 陈列中' : '' }</button>` ).join( '' ) }</div></details>`;

	}

	stationDialogueMarkup( kind ) {

		const v = this.game.state.voyage; if ( ! v?.station || ! [ 'buyer', 'shop' ].includes( kind ) ) return '';
		return `<details class="gm-story-dialogue gm-station-dialogue"><summary>▤ 聊聊海湾七号</summary><p>${ kind === 'shop' ? v.station >= 4 ? '玛尔塔：“电台里又能听到海湾七号了。出门前留够油，回来记得让我看看你打捞的旧物件。”' : '玛尔塔：“从控制台朝南的一面靠近，就能接通设备。雷暴天先等一等，海床上的东西可以下次再看。”' : v.station === 4 ? '乔：“那些观测员都平安回去了，每年还寄信来。下封回信，我会告诉他们，海湾七号的灯又亮了。多亏你跑这一趟。”' : v.station === 5 ? '乔：“信已经寄出去了。也许明年他们会回来看看，听听自己留下的站又在为过路的船报天气。”' : '乔：“旧呼号还在？观测员们当年都安全撤离了。也许海里留下的记录，能告诉你站为什么一直等着回应。”' }</p>${ kind === 'buyer' && v.station === 4 ? '<button class="gm-mini" data-station-return>告诉乔观测站已经修复</button>' : '' }</details>`;

	}

	restorationMarkup( shop = false ) {

		const state = this.game.state, r = state.voyage?.restoration;
		if ( ! r || ! state.isGroundUnlocked( 'reef' ) ) return '';
		const aboard = [ 'boat', 'deck' ].includes( this.game.app?.player.mode );
		return `<details class="gm-journey gm-restoration"><summary>♧ 海湾复苏 · ${ r.reported ? '海湾守护者' : `${ r.done.length } / 3` }</summary><p>玛尔塔：“以前人们只记得带走鱼。我想试试，能不能给它们留下一个家。旧网和瓶罐先带回来，苗架我已经备好了。”</p>
			<p class="gm-sub">自愿参加，没有限时，不改变钓鱼主线。M 查看 ♧；收竿下潜，L 开灯，靠近并面向目标长按 G 约 3 秒。松手、移开视线或打开菜单会重置本次操作；已完成的潜点永久保留。每处回收或布置获得 $20。</p>
			${ ! r.active ? `<button class="gm-mini" ${ shop ? 'data-restoration' : 'data-radio' }="restore-start" ${ shop || aboard ? '' : 'disabled' }>接下行动 · 领取回收袋与苗架</button>${ ! shop && ! aboard ? '<p>回船用 B 回应，或到玛尔塔的船具店接取。</p>' : '' }` : '' }
			${ RESTORATION_SITES.map( ( s ) => `<article class="gm-field-card"><b>${ r.done.includes( s.id ) ? '✓' : '○' } ${ s.name }</b><p>${ r.done.includes( s.id ) ? s.result : ! r.active ? '接下行动后在地图标记位置。' : restorationReady( r, s.id ) ? `${ s.action } · (${ s.x }, ${ s.z })` : '先完成幽灵网和废弃物回收，再来布置苗架。' }</p></article>` ).join( '' ) }
			${ r.reported ? '<p>玛尔塔：“港口日志里会记着你。回去看看吧，小鱼已经游回来了。”<br>「海湾守护者」· 谢礼已领取，潜点可以继续回访。</p>' : r.done.length === 3 ? shop ? '<button class="gm-mini" data-restoration="restore-report">交付行动记录 · +$80 · 海湾守护者</button>' : '<p>三处行动已完成 · 回港找玛尔塔，交付行动记录领取 $80 谢礼与纪念称号。</p>' : '' }</details>`;

	}

	marineSurveyMarkup( shop = false ) {

		const state = this.game.state;
		if ( ! state.isGroundUnlocked( 'reef' ) ) return '';
		const count = state.surveyClaims?.length || 0;
		const titles = surveyTitles( state );
		return `<details class="gm-journey gm-marine-survey"><summary>◉ 海湾生态调查 · ${ count } / ${ MARINE_SURVEYS.length }${ titles.length ? ' · ' + titles.join( '、' ) : '' }</summary><p class="gm-sub">玛尔塔：“带照片回来就好，让海里的邻居留在原地。”旧照片也计入，交付后照片保留；每份酬金只领取一次。选择导航后，拍完一项会自动指向下一处，集齐后指向船具店。</p>${ MARINE_SURVEYS.map( ( survey ) => {

			const progress = surveyProgress( state, survey.id );
			const destination = surveyDestination( state, survey.id );
			const route = destination ? `<button type="button" class="gm-mini" data-survey-route="${ survey.id }">${ progress.ready ? '导航回玛尔塔处交付' : '导航：' + FIELD_SUBJECTS[ progress.missing[ 0 ] ].name }</button>` : '';
			return `<article class="gm-field-card"><b>${ survey.title } · $${ survey.reward }</b><p>${ survey.text }</p><p>${ survey.subjects.map( ( id ) => `${ state.fieldPhotos?.[ id ] ? '✓' : '○' } ${ FIELD_SUBJECTS[ id ].name }` ).join( '　' ) }</p><p>${ progress.claimed ? '已归档 · 酬金已领取' : ! progress.unlocked ? '开放远海深水钓场后可交付' : `已拍摄 ${ progress.count } / ${ survey.subjects.length }` }</p>${ route }${ progress.ready ? shop ? `<button class="gm-mini" data-survey="${ survey.id }">交付调查 · +$${ survey.reward }</button>` : '<p>照片已齐全 · 到玛尔塔的船具店领取酬金</p>' : '' }</article>`;

		} ).join( '' ) }</details>`;

	}

	fieldGuideMarkup( flat = false ) {

		const photos = this.game.state.fieldPhotos || {};
		const filter = this.photoFilter || 'all';
		const entries = Object.entries( FIELD_SUBJECTS ).filter( ( [ id ] ) => filter === 'all' || ( filter === 'taken' ? !! photos[ id ] : ! photos[ id ] ) );
		const filters = `<div class="gm-filters" role="group" aria-label="摄影筛选">${ [
			[ 'all', `全部 (${ Object.keys( FIELD_SUBJECTS ).length })` ],
			[ 'taken', `已拍摄 (${ Object.keys( photos ).length })` ],
			[ 'missing', `未拍摄 (${ Object.keys( FIELD_SUBJECTS ).length - Object.keys( photos ).length })` ],
		].map( ( [ id, label ] ) => `<button type="button" class="gm-chip" data-photo-filter="${ id }" aria-pressed="${ filter === id }">${ label }</button>` ).join( '' ) }</div>`;
		const body = `<p class="gm-sub">潜水时按 P 取景，将目标放在画面中间，再按 G 拍摄。已收录目标可随时再次对准按 G 重拍并保留更满意的新构图；按 P 返回后可查看或下载照片。</p>${ filters }<div class="gm-field-grid">${ entries.map( ( [ id, subject ] ) => {

			const photo = photos[ id ];
			return `<article class="gm-field-card"><b>${ subject.name }${ photo ? ' ✓' : '' }</b>${ photo ? `<img src="${ photo.image }" alt="拍摄的${ subject.name }" loading="lazy"><p>${ Math.floor( photo.hour ) }:${ String( Math.floor( photo.hour % 1 * 60 ) ).padStart( 2, '0' ) } · 水下约 ${ Math.max( 0, Math.round( - photo.y ) ) } 米</p><a href="${ photo.image }" download="潮汐海岸-${ id }.jpg">下载照片</a>` : '<p>尚未拍摄 · 期待下一次相遇</p>' }<p>${ subject.note }</p></article>`;

		} ).join( '' ) || '<div class="gm-empty">当前筛选下没有条目。</div>' }</div>`;
		return `<details class="gm-journey gm-field-guide" ${ flat ? 'open' : '' }><summary>▣ 水下摄影图鉴 · ${ Object.keys( photos ).length } / ${ Object.keys( FIELD_SUBJECTS ).length }</summary>${ body }</details>`;

	}

	orderMarkup( compact = false ) {

		const s = this.game.state, order = s.currentOrder;
		if ( ! order ) {

			const bounty = s.activeBounty;
			if ( bounty ) {

				const stock = s.inventory.filter( ( fish ) => matchesBounty( bounty, fish ) ).length;
				const delivered = s.bounties?.delivered || 0;
				return `<div class="gm-order-head"><span>港口悬赏 · 已完成 ${ s.bounties?.completed || 0 } 项</span><b>+$${ bounty.reward }</b></div>
					<div class="gm-order-line"><span>${ bounty.title }</span><b>${ delivered } / ${ bounty.count }</b></div>
					<div class="gm-order-goal">${ FISH[ bounty.species ].name } ≥ ${ bounty.minKg } kg · ${ bounty.count } 条</div>
					<div class="gm-order-status ${ stock ? 'is-ready' : '' }">已交付 ${ delivered } / ${ bounty.count } 条 · 仓内合格 ${ stock } 条</div>
					<div class="gm-order-hint">${ bounty.hint }</div>`;

			}
			const rank = bountyRankTitle( s.bounties?.completed || 0 );
			return `<div class="gm-order-head"><span>航程 ${ ORDERS.length } / ${ ORDERS.length }</span><b>${ rank || '全部完成' }</b></div>
				<div class="gm-order-line">潮汐大师 · 全部完成</div>
				<div class="gm-order-hint">所有钓场已开放。可到乔的鱼摊接取港口轮换悬赏，或挑战远海三大传奇巨物！</div>`;

		}

		const chapter = CHAPTERS[ order.chapter ];
		const stock = s.inventory.filter( ( fish ) => matchesOrder( order, fish ) ).length;
		return `
			<div class="gm-order-head"><span>第 ${ order.chapter + 1 } 章 · ${ chapter.name }</span><b>${ s.orderIndex + 1 } / ${ ORDERS.length }</b></div>
			<div class="gm-order-line"><span>${ order.title }</span><b>+$${ order.reward }</b></div>
			<div class="gm-order-goal">${ FISH[ order.species ].name } ≥ ${ order.minKg } kg · ${ order.count } 条</div>
			<div class="gm-order-status ${ stock ? 'is-ready' : '' }">已交付 ${ s.orderDelivered } / ${ order.count } 条 · 仓内合格 ${ stock } 条</div>
			<div class="gm-order-hint">${ order.hint }</div>
			${ compact ? '' : `<div class="gm-order-hint">可分批卖给乔，交齐后领取任务奖金；每条鱼只计入一个任务。</div>
			<div class="gm-order-reward">本章完成奖励：${ chapter.rewardText }</div>` }`;

	}

	journeyMarkup( collapsible = false ) {

		const s = this.game.state;
		const chapters = CHAPTERS.map( ( chapter, i ) => {

			const count = chapter.end - chapter.start;
			const done = Math.max( 0, Math.min( count, s.orderIndex - chapter.start ) );
			const complete = done === count;
			const current = s.orderIndex >= chapter.start && ! complete;
			return `<div class="gm-chapter ${ complete ? 'is-complete' : current ? 'is-current' : '' }">
				<div class="gm-chapter-head"><b>第 ${ i + 1 } 章 · ${ chapter.name }</b><span>${ complete ? '已完成' : current ? `进行中 ${ done } / ${ count }` : '待开启' }</span></div>
				<small>${ chapter.rewardText }</small></div>`;

		} ).join( '' );
		const grounds = Object.entries( GROUNDS ).map( ( [ id, ground ] ) => {

			const open = s.isGroundUnlocked( id );
			const chapter = CHAPTERS.findIndex( ( c ) => c.end === ground.unlockAfter );
			return `<div><span>${ ground.name }</span><span class="${ open ? 'is-open' : '' }">${ open ? '已开放' : `完成第 ${ chapter + 1 } 章解锁` }</span></div>`;

		} ).join( '' );
		const content = `${ chapters }<div class="gm-grounds"><b>钓场通行</b>${ grounds }</div>${ s.legacyAccess ? '<div class="gm-order-hint">已保留旧存档钓场权限。</div>' : '' }`;
		const heading = `任务航程 · ${ s.orderIndex } / ${ ORDERS.length } 已完成`;
		return collapsible
			? `<details class="gm-journey"><summary>${ heading }</summary>${ content }</details>`
			: `<section class="gm-journey"><h3>${ heading }</h3>${ content }</section>`;

	}

	// per frame
	update( { fight, casting, power, bite, aiming, fuel = null, sonar = null, bait = null, helm = null, tide = null, fishAI = null, streak = 0, rescue = null } ) {

		if ( this.catchOpen ) this.catchCard.classList.toggle( 'is-loading', !! this.portrait?.loading );
		if ( this.invOpen && this.game.secrets ) {

			const status = this.inv.querySelector( '[data-secret-status]' ), text = secretsStatusText( this.game );
			if ( status && status.textContent !== text ) {

				status.textContent = text;
				for ( const hint of this.inv.querySelectorAll( '[data-secret-hint]' ) ) hint.textContent = this.game.secrets.hint( hint.dataset.secretHint );

			}

		}
		const showRescue = !! rescue && ! this.game.worldMap?.open && ! this.invOpen && ! this.standOpen && ! this.catchOpen && ! this.ui.helpOpen && ! this.ui.photoMode;
		if ( ! showRescue && this.rescue.contains( document.activeElement ) ) document.activeElement.blur();
		this.rescue.hidden = ! showRescue;
		if ( showRescue ) {

			const title = rescue.capsized ? '船只已翻覆' : '准备救援回港';
			if ( this.rescueTitle.textContent !== title ) this.rescueTitle.textContent = title;
			const hold = Math.max( 0, Math.min( 1, rescue.hold ) );
			this.rescueHold.textContent = hold > 0 ? `继续按住 X · ${ ( ( 1 - hold ) * 2 ).toFixed( 1 ) } 秒` : '长按 X 2 秒';
			this.rescueProgress.value = hold;

		}

		if ( this.tideEl ) {

			this.tideEl.classList.toggle( 'is-on', !! tide );
			if ( tide ) {

				const sign = tide.tide >= 0 ? '+' : '';
				const arrow = tide.trend === 'rising' ? '↑' : tide.trend === 'falling' ? '↓' : '·';
				const val = `${ sign }${ tide.tide.toFixed( 2 ) }m`;
				if ( this.tideVal && this.tideVal.textContent !== val ) this.tideVal.textContent = val;
				const tag = `${ arrow }${ tide.phaseLabel }${ tide.exposedFlats ? '·可赶海' : '' }`;
				if ( this.tideTag && this.tideTag.textContent !== tag ) this.tideTag.textContent = tag;
				this.tideEl.classList.toggle( 'is-low', !! tide.exposedFlats );
				this.tideEl.classList.toggle( 'is-high', tide.phase === 'high' );

			}

		}
		if ( this.streakEl ) {

			const on = streak >= 2;
			this.streakEl.classList.toggle( 'is-on', on );
			if ( on && this.streakVal ) {

				const bonus = streak >= 5 ? ' +15%' : streak >= 3 ? ' +8%' : '';
				const label = `×${ streak }${ bonus }`;
				if ( this.streakVal.textContent !== label ) this.streakVal.textContent = label;

			}

		}
		if ( this.helmEl ) {

			this.helmEl.classList.toggle( 'is-on', !! helm );
			if ( helm ) {

				const spd = `${ helm.knots.toFixed( 1 ) } kn`;
				if ( this.helmSpd && this.helmSpd.textContent !== spd ) this.helmSpd.textContent = spd;
				const dirs = [ '北', '东北', '东', '东南', '南', '西南', '西', '西北' ];
				const hdg = `${ dirs[ Math.round( helm.heading / 45 ) % 8 ] } ${ helm.heading }°`;
				if ( this.helmHdg && this.helmHdg.textContent !== hdg ) this.helmHdg.textContent = hdg;
				const tag = helm.cruise ? '· 巡航' : helm.anchored ? '· 锚泊' : '';
				if ( this.helmTag && this.helmTag.textContent !== tag ) this.helmTag.textContent = tag;
				if ( this.helmWarn ) {

					const c = helm.clearance;
					const warn = c?.status === 'grounding' ? `· 浅礁搁浅 ${ c.waterDepth.toFixed( 1 ) }m!`
						: c?.status === 'shallow' ? `· 浅滩注意 ${ c.waterDepth.toFixed( 1 ) }m` : '';
					if ( this.helmWarn.textContent !== warn ) this.helmWarn.textContent = warn;

				}

			}

		}
		// boat instruments in the purse: fuel while aboard, the fish finder when fitted, active bait when rod is out
		if ( this.baitEl ) {

			this.baitEl.classList.toggle( 'is-on', !! bait );
			if ( bait ) {

				if ( this.baitName && this.baitName.textContent !== bait.name ) this.baitName.textContent = bait.name;
				const cnt = `${ bait.count } [Q]`;
				if ( this.baitCount && this.baitCount.textContent !== cnt ) this.baitCount.textContent = cnt;

			}

		}
		this.fuelEl.classList.toggle( 'is-on', !! fuel );
		if ( fuel ) {

			this.fuelBar.style.width = `${ fuel.litres / fuel.tank * 100 }%`;
			this.fuelL.textContent = `${ fuel.litres.toFixed( 0 ) } L`;
			this.fuelEl.classList.toggle( 'is-low', fuel.litres < fuel.tank * 0.15 );

		}

		this.sonarEl.classList.toggle( 'is-on', !! sonar );
		if ( sonar ) {

			const dText = `${ sonar.depth.toFixed( 1 ) } m`;
			if ( this.sonarD.textContent !== dText ) this.sonarD.textContent = dText;
			const n = Math.round( sonar.fish * 4 );
			const dots = '●'.repeat( n ) + '○'.repeat( 4 - n );
			if ( this.sonarDots.textContent !== dots ) this.sonarDots.textContent = dots;
			if ( this.sonarExtra ) {

				const parts = [];
				if ( sonar.zone ) parts.push( sonar.zone );
				if ( sonar.species?.length ) parts.push( '活跃：' + sonar.species.slice( 0, 2 ).join( '·' ) );
				if ( sonar.condTag ) parts.push( sonar.condTag );
				const extra = parts.join( ' | ' );
				if ( this.sonarExtra.textContent !== extra ) this.sonarExtra.textContent = extra;

			}

		}


		this.fight.classList.toggle( 'is-on', !! fight );
		if ( fight ) {

			const T = Math.min( fight.tension, 1.05 );
			this.fNeedle.style.left = `${ T / 1.05 * 100 }%`;
			this.fNeedle.classList.toggle( 'is-hot', fight.tension > fight.band[ 1 ] );
			this.fBand.style.left = `${ fight.band[ 0 ] / 1.05 * 100 }%`;
			this.fBand.style.width = `${ ( fight.band[ 1 ] - fight.band[ 0 ] ) / 1.05 * 100 }%`;
			this.fStam.style.width = `${ fight.stamina * 100 }%`;
			const altSuffix = fight.breachPhase === 'airborne' && ( fight.breachHeight || 0 ) > 0.1
				? ` · ↑ 跃空 +${ fight.breachHeight.toFixed( 1 ) } m`
				: ( fight.fishDepth || 0 ) > 0.45
					? ` · ↓ 水下 ${ fight.fishDepth.toFixed( 1 ) } m`
					: '';
			this.fDist.textContent = `${ fight.distance.toFixed( 1 ) } m${ altSuffix }`;
			let call = '收线', cls = '';
			if ( ( fight.counterBannerT || 0 ) > 0 ) { call = '★ 压竿泄力成功！'; cls = 'is-good'; }
			else if ( fight.breachPhase === 'airborne' ) {

				call = fight.bowing ? '✓ 压竿泄力中…' : '⚡ 空中洗鳃 · 松手压竿！';
				cls = fight.bowing ? 'is-good' : 'is-warn';

			} else if ( fight.breachPhase === 'telegraph' ) { call = '↑ 即将跃水洗鳃！'; cls = 'is-warn'; }
			else if ( fight.tension > 0.88 ) { call = '松手减压！'; cls = 'is-warn'; }
			else if ( fight.surge > 0.55 ) { call = '鱼正在冲刺！'; cls = 'is-warn'; }
			else if ( fight.distance < 2.8 ) { call = '准备抄网起鱼！'; cls = 'is-good'; }
			else if ( fight.tension < 0.15 ) { call = '鱼线松了！'; cls = 'is-warn'; }
			else if ( fight.tension >= fight.band[ 0 ] && fight.tension <= fight.band[ 1 ] ) { call = '张力合适'; cls = 'is-good'; }
			this.fCall.textContent = call;
			this.fCall.className = 'gm-fight-call ' + cls;

		}

		this.bite.classList.toggle( 'is-on', !! bite );
		if ( this.fishAiEl ) {

			const showAI = !! fishAI && ! bite && ! fight && [ 'curious', 'inspect', 'nibble', 'flee' ].includes( fishAI.state );
			this.fishAiEl.classList.toggle( 'is-on', showAI );
			this.fishAiEl.classList.toggle( 'is-nibble', fishAI?.state === 'nibble' );
			this.fishAiEl.classList.toggle( 'is-flee', fishAI?.state === 'flee' );
			if ( showAI ) {

				if ( this.fishAiLabel && this.fishAiLabel.textContent !== fishAI.label ) this.fishAiLabel.textContent = fishAI.label;
				if ( this.fishAiBar ) this.fishAiBar.style.width = `${ Math.round( Math.max( 0, Math.min( 1, fishAI.state === 'flee' ? 1 : fishAI.awareness || 0 ) ) * 100 ) }%`;

			}

		}
		this.cast.classList.toggle( 'is-on', !! casting );
		if ( casting ) this.castBar.style.width = `${ power * 100 }%`;
		this.dot.classList.toggle( 'is-on', !! aiming && ! this.invOpen && ! this.standOpen );

	}

	// ---- catch card
	prepareCatch( species ) {

		try {

			if ( ! this.portrait ) this.portrait = new FishPortrait();
			this.portrait.realFish.load( species );

		} catch ( e ) {

			console.warn( 'fish portrait unavailable', e );

		}

	}

	// info: GameState.lastCatch ({ species, kg, cm, value, newSpecies, record, prevBestKg, prevBestCm, kept })
	showCatch( info, ms = 9000 ) {

		const f = FISH[ info.species ];
		const inch = info.cm / 2.54, lb = info.kg * 2.20462;
		const badge = f.legendary
			? `<span class="gm-badge is-record">★ 远海传奇${ info.record ? ' · 新纪录' : '' }</span>`
			: info.record ? '<span class="gm-badge is-record">★ 刷新纪录</span>'
				: info.newSpecies ? '<span class="gm-badge is-new">新鱼种</span>' : '<span class="gm-badge is-plain">钓获</span>';
		let note;
		if ( ! info.kept ) note = `<div class="gm-catch-note is-warn">${ this.game.state.upgrades.hold > 0 ? '鱼舱' : '保温箱' }已满 · 已将鱼放生</div>`;
		else if ( info.record ) note = `<div class="gm-catch-note">原纪录 <b>${ info.prevBestKg.toFixed( 2 ) } kg</b> · ${ info.prevBestCm } cm，刷新了 ${ ( info.kg - info.prevBestKg ).toFixed( 2 ) } kg！</div>`;
		else if ( info.newSpecies ) note = '<div class="gm-catch-note">鱼类图鉴新增一个鱼种。</div>';
		else note = `<div class="gm-catch-note">个人最佳：${ info.prevBestKg.toFixed( 2 ) } kg · ${ info.prevBestCm } cm</div>`;
		const bonuses = [
			info.perfectStrike ? '★ 精准刺鱼' : '',
			info.breachSaved > 0 ? `⚡ 压竿泄力 ×${ info.breachSaved }` : '',
			info.streak >= 3 ? `连钓手感 ×${ info.streak }（鱼价 +${ info.streak >= 5 ? 15 : 8 }%）` : '',
		].filter( Boolean );
		if ( bonuses.length ) note += `<div class="gm-catch-note">${ bonuses.join( ' · ' ) }</div>`;
		// splash burst around the fish as it lands in view
		let drops = '';
		for ( let i = 0; i < 26; i ++ ) {

			const a = ( i / 26 ) * Math.PI * 2 + Math.random() * 0.3, r = 90 + Math.random() * 260;
			drops += `<i style="--s:${ ( 4 + Math.random() * 12 ).toFixed( 1 ) }px;--x:${ ( Math.cos( a ) * r * 1.8 ).toFixed( 0 ) }px;--y:${ ( Math.sin( a ) * r * 0.55 - 40 ).toFixed( 0 ) }px;--d:${ ( 250 + Math.random() * 220 ).toFixed( 0 ) }ms"></i>`;

		}

		const c = this.catchCard;
		c.style.setProperty( '--gm-catch-ms', `${ ms }ms` );
		c.innerHTML = `
			<div class="gm-catch-top">
				<div class="gm-catch-eyebrow">${ badge }</div>
				<h2>${ f.name }</h2>
				<div class="gm-catch-sci">${ f.sci || '' }</div>
			</div>
			<div class="gm-catch-stage"><canvas></canvas><div class="gm-catch-loading" role="status">正在准备展示渔获…</div><div class="gm-splash">${ drops }</div></div>
			<div class="gm-catch-bottom">
				<div class="gm-catch-stats">
					<div class="gm-stat"><span>长度</span><b>${ info.cm }<small>cm</small></b><i>${ inch.toFixed( 1 ) } 英寸</i></div>
					<div class="gm-stat"><span>重量</span><b>${ info.kg < 1 ? info.kg.toFixed( 2 ) : info.kg.toFixed( 1 ) }<small>kg</small></b><i>${ lb.toFixed( 1 ) } 磅</i></div>
					<div class="gm-stat is-value"><span>价值</span><b>$${ info.value }</b><i>${ info.kept ? '已留存' : '已放生' }</i></div>
				</div>
				${ note }
				<div class="gm-catch-foot">点击鼠标或按 <kbd>E</kbd> 继续<span class="gm-catch-timer"><span></span></span></div>
			</div>`;
		// the fish itself: the real model in a studio, drawn live into the stage canvas
		try {

			this.prepareCatch( info.species );
			if ( this.portrait?.attach( c.querySelector( '.gm-catch-stage canvas' ) ) ) this.portrait.show( info.species, info.kg );

		} catch ( e ) {

			console.warn( 'fish portrait unavailable', e );

		}
		c.classList.toggle( 'is-loading', !! this.portrait?.loading );
		// restart the entrance even when a card is already up
		c.classList.remove( 'is-on' );
		void c.offsetWidth;
		c.classList.add( 'is-on' );
		this.catchScrim.classList.add( 'is-on' );
		this.catchOpen = true;

	}

	hideCatch() {

		this.catchCard.classList.remove( 'is-on' );
		this.catchCard.classList.remove( 'is-loading' );
		this.catchScrim.classList.remove( 'is-on' );
		this.catchOpen = false;
		if ( this.portrait ) this.portrait.detach();

	}

	setSpyglass( view ) {

		if ( ! this.spyglass ) return;
		const active = !! view?.active;
		if ( this.spyglass.hidden === active ) this.spyglass.hidden = ! active;
		if ( ! active ) return;
		const bearing = Math.round( ( ( view.bearing % 360 ) + 360 ) % 360 );
		const dirs = [ '北', '东北', '东', '东南', '南', '西南', '西', '西北' ];
		const dir = dirs[ Math.round( bearing / 45 ) % 8 ];
		const zoom = Number.isFinite( view.zoom ) ? view.zoom.toFixed( 1 ) : '3.5';
		const line = `灯塔望远镜 · ${ dir } ${ bearing }° · ${ zoom }× · 已标记 ${ view.spottedCount || 0 } / ${ SPYGLASS_TARGET_IDS.length }`;
		if ( this.spyglassReadout && this.spyglassReadout.textContent !== line ) this.spyglassReadout.textContent = line;
		const tgt = view.target
			? ( view.targetSpotted ? `✓ ${ view.target.name }（已标记 · 坐标已写入地图）` : `◎ 发现目标：${ view.target.name } · 按 G 标记坐标并记入守塔人手记` )
			: '扫视远海、航道浮标与鲸影海域以发现可标记目标';
		if ( this.spyglassTarget && this.spyglassTarget.textContent !== tgt ) this.spyglassTarget.textContent = tgt;

	}

	driftBottlesMarkup() {

		const s = this.game.state?.driftBottles;
		if ( ! s ) return '';
		const found = new Set( s.found || [] );
		const complete = found.size === DRIFT_BOTTLES.length;
		const rows = DRIFT_BOTTLES.map( ( b ) => {

			if ( ! found.has( b.id ) ) return `<article class="gm-story-entry"><b>未拾取 · ${ b.zone }</b><p>海面上漂浮着一只带海玻微光的软木塞瓶，靠近按 G 捞起阅读。</p></article>`;
			return `<article class="gm-story-entry"><b>${ b.title } · ${ b.author }</b><p>${ b.letter }</p><div class="gm-order-hint">航海小贴士：${ b.hint }</div></article>`;

		} ).join( '' );
		return `<details class="gm-journey gm-story-journal gm-drift-bottles"><summary>漂流瓶信笺 · ${ found.size } / ${ DRIFT_BOTTLES.length }${ complete ? ` · 称号「${ DRIFT_BOTTLE_TITLE }」` : '' }</summary>
			<div class="gm-order-hint">港湾、珊瑚礁与远海航道共漂浮着 ${ DRIFT_BOTTLES.length } 只玻璃漂流瓶（夜间会泛起微光），靠近按 G 拾取可获打捞金币与海岸秘闻。</div>${ rows }</details>`;

	}

	landmarksMarkup() {

		if ( ! this.game.landmarks ) return '';
		const s = this.game.state;
		const progress = surveyProgress( s, 'coastal-life' );
		const commission = progress.unlocked && ! progress.claimed ? `<p class="gm-order-hint">摄影委托 · 海岸新邻居：${ progress.count } / 4 · 集齐后回玛尔塔处领取 $120 与「海岸寻影者」称号。已有照片计入。</p><button type="button" class="gm-mini" data-survey-route="coastal-life">${ progress.ready ? '导航回港交付' : '开始摄影航线' }</button>` : '';
		const spotted = s.lighthouseLog?.spotted || [];
		const keeperComplete = isLighthouseKeeperComplete( s );
		const stories = spotted.map( ( id ) => {

			const t = SPYGLASS_TARGETS[ id ];
			return t ? `<article class="gm-story-entry"><b>${ t.storyTitle }</b><p>${ t.storyText }</p></article>` : '';

		} ).join( '' );
		const keeperLog = `<details class="gm-journey gm-keeper-log"><summary>灯塔望远镜与守塔人手记 · ${ spotted.length } / ${ SPYGLASS_TARGET_IDS.length }${ keeperComplete ? ' · 守望灯塔人' : '' }</summary>
			<p class="gm-sub">登上归航灯塔顶层回廊，面对黄铜望远镜按 G 远眺海面，标记远处鲸影、活跃鱼群、漂流信标木与航道叠标线，逐段解锁守塔人留下的值班故事。</p>
			${ stories || '<p class="gm-sub">尚未在望远镜中标记远海目标。登顶后向海面扫视吧。</p>' }
			${ keeperComplete ? `<article class="gm-story-entry"><b class="gm-sea-title">${ KEEPER_EPILOGUE.title }</b><p>${ KEEPER_EPILOGUE.text }</p></article>` : '' }
		</details>`;
		return `<div class="gm-order-offer"><div class="gm-order-head">归航灯塔与海上见闻</div><p class="gm-sub">灯塔电源：${ s.landmarks.lighthouseLit ? '已修复 · 夜间自动亮灯' : '等待修复 · 南侧码头登梯，沿旋梯到顶部控制箱按 G' }。按 M 查找灯塔、海豚巡游水域、海鳗礁洞、海马草庭和鲸落骨廊；潜水后按 P 取景、G 收录照片。</p>${ commission }</div>${ keeperLog }`;

	}

	bountyBoardMarkup( interactive = false ) {

		const s = this.game.state;
		if ( ! s.campaignComplete ) return '';
		const active = s.activeBounty;
		const pool = s.availableBounties?.() || [];
		const rank = bountyRankTitle( s.bounties?.completed || 0 );
		const cards = pool.map( ( b ) => {

			const isCurrent = active?.id === b.id;
			const tierLabel = b.tier === 'legend' ? '★ 传奇悬赏' : b.tier === 'deep' ? '远海悬赏' : b.tier === 'reef' ? '珊瑚礁悬赏' : '近岸悬赏';
			const stock = s.inventory.filter( ( f ) => matchesBounty( b, f ) ).length;
			return `<article class="gm-bounty-card ${ isCurrent ? 'is-active' : '' }">
				<div class="gm-bounty-head"><b>${ tierLabel } · ${ b.title }</b><span>+$${ b.reward }</span></div>
				<p>目标：${ FISH[ b.species ].name } ≥ ${ b.minKg } kg · ${ b.count } 条${ isCurrent ? `（已交付 ${ s.bounties.delivered } / ${ b.count } · 仓内合格 ${ stock }）` : '' }</p>
				<p>${ b.hint }</p>
				${ interactive ? ( isCurrent
					? '<button type="button" class="gm-mini" data-bounty-abandon="1">放弃当前悬赏</button>'
					: `<button type="button" class="gm-mini" data-bounty-accept="${ b.id }">接取此悬赏</button>` ) : '' }
			</article>`;

		} ).join( '' );
		return `<details class="gm-journey gm-bounty-board" ${ interactive ? 'open' : '' }><summary>⚓ 港口轮换悬赏 · 已完成 ${ s.bounties?.completed || 0 } 项${ rank ? ' · ' + rank : '' }</summary>
			<p class="gm-sub">完成 8 节主线后开启；每次可接取 1 项悬赏，向乔出售合格渔获自动结算悬赏奖金。${ interactive ? '' : '前往乔的鱼摊接取或轮换悬赏。' }</p>
			${ cards }
			${ interactive ? '<div class="gm-backup-actions" style="margin-top:8px"><button type="button" class="gm-mini" data-bounty-refresh="1">轮换下一批悬赏</button></div>' : '' }
		</details>`;

	}

	baitBarMarkup() {

		const s = this.game.state;
		const equipped = s.equippedBait || 'standard';
		const owned = BAIT_IDS.filter( ( id ) => hasBait( s.baits, id ) );
		const chips = owned.map( ( id ) => `<button type="button" class="gm-chip" data-equip-bait="${ id }" aria-pressed="${ equipped === id }">${ BAITS[ id ].name } · ${ baitCountLabel( s.baits, id ) }</button>` ).join( '' );
		return `<div class="gm-bait-bar"><div class="gm-bait-bar-head"><b>当前鱼饵：${ BAITS[ equipped ].name }</b><span>持竿按 Q 快捷切换 · 玛尔塔处补充</span></div><div class="gm-bait-chips">${ chips }</div><div class="gm-order-hint">${ BAITS[ equipped ].summary }</div></div>`;

	}

	fishingConditionsMarkup() {

		const ctx = this.game.fishingContext?.() || { tide: 0, rain: false, thunderstorm: false, bait: this.game.state.equippedBait || 'standard' };
		const cond = fishingConditions( { ...ctx, hour: this.game.hour ?? 12 } );
		const ts = this.game.tideSystem?.state;
		const tideText = ts
			? `${ ts.tide >= 0 ? '+' : '' }${ ts.tide.toFixed( 2 ) }m（${ ts.phaseLabel }·${ ts.springLabel } · 下次${ ts.nextExtreme.label } ${ ts.nextExtreme.clock }）`
			: `${ ( ctx.tide ?? 0 ).toFixed( 2 ) }m（${ cond.tideState === 'high' ? '高潮（大鱼活跃）' : cond.tideState === 'low' ? '低潮（底栖觅食）' : '平潮' }）`;
		const weatherText = cond.weatherState === 'storm' ? '雷暴' : cond.weatherState === 'rain' ? '降雨' : '晴朗';
		const forageCount = this.game.state?.tidalForage?.total || 0;
		const forageText = forageCount > 0 ? ` · 赶海 ${ forageCount } 次` : '';
		const tags = cond.tags.map( ( t ) => `<span class="gm-cond-tag">${ t }</span>` ).join( '' );
		return `<div class="gm-cond-strip"><span>海况鱼情：潮汐 ${ tideText } · 天气 ${ weatherText }${ forageText }</span>${ tags }</div>`;

	}

	fishGuideMarkup() {

		const s = this.game.state;
		const filter = this.fishFilter || 'all';
		const imageBase = ( ( import.meta.env && import.meta.env.BASE_URL ) || '/' ) + 'images/fish-realistic/';
		const caughtCount = ALL_FISH_IDS.filter( ( id ) => ( s.log?.[ id ]?.count || 0 ) > 0 ).length;
		const timeLabel = { day: '白天', dawnDusk: '黎明/黄昏', night: '夜间', any: '全天' };
		const habLabels = { shallows: '浅滩', pier: '码头', reef: '珊瑚礁', bay: '海湾', deep: '深水' };
		const filterSpecs = [
			[ 'all', `全部 (${ ALL_FISH_IDS.length })` ],
			[ 'caught', `已捕获 (${ caughtCount })` ],
			[ 'missing', `未发现 (${ ALL_FISH_IDS.length - caughtCount })` ],
			[ 'shallows', '浅滩' ], [ 'pier', '码头' ], [ 'reef', '珊瑚礁' ], [ 'bay', '海湾' ], [ 'deep', '深水' ],
			[ 'legendary', `★ 传奇 (${ LEGENDARY_FISH_IDS.length })` ],
		];
		const filteredIds = ALL_FISH_IDS.filter( ( id ) => {

			const f = FISH[ id ], caught = ( s.log?.[ id ]?.count || 0 ) > 0;
			if ( filter === 'caught' ) return caught;
			if ( filter === 'missing' ) return ! caught;
			if ( filter === 'legendary' ) return !! f.legendary;
			if ( Object.hasOwn( habLabels, filter ) ) return ( f.habitat?.[ filter ] || 0 ) > 0;
			return true;

		} );
		const billfishSvg = '<svg viewBox="0 0 180 70" fill="currentColor" aria-hidden="true"><path d="M12 36 L58 29 C76 16 108 12 134 25 L154 29 L172 13 L163 35 L172 57 L154 41 L134 45 C106 54 78 48 56 40 L12 36 Z M76 23 L95 4 L124 22 Z"/></svg>';
		const genericSvg = '<svg viewBox="0 0 180 70" fill="currentColor" aria-hidden="true"><path d="M22 35 C45 14 95 12 132 28 L162 14 L152 35 L162 56 L132 42 C95 58 45 56 22 35 Z"/></svg>';
		const cards = filteredIds.map( ( k ) => {

			const f = FISH[ k ], v = s.log?.[ k ], caught = ( v?.count || 0 ) > 0;
			const waters = Object.keys( f.habitat ).map( ( w ) => habLabels[ w ] || w ).join( '·' );
			if ( ! caught ) {

				return `<article class="gm-fish-entry is-locked ${ f.legendary ? 'is-legendary' : '' }">
					<div class="gm-fish-silhouette">${ f.legendary ? billfishSvg : genericSvg }</div>
					${ f.legendary ? '<span class="gm-legend-tag">★ 远海传奇</span>' : '' }
					<b>${ f.legendary ? f.name : '未发现鱼种' }</b>
					<span>${ waters } · ${ timeLabel[ f.time ] || '全天' }</span>
					<span>${ f.requires || '探索对应水域与时段以收录' }</span>
				</article>`;

			}
			const visual = `${ f.legendary ? '<span class="gm-legend-tag">★ 远海传奇</span>' : '' }<img src="${ imageBase + k }.png" alt="${ f.name }" width="360" height="170" loading="lazy" decoding="async">`;
			return `<article class="gm-fish-entry ${ f.legendary ? 'is-legendary' : '' }">${ visual }<b>${ f.name }</b><span>已捕获 ${ v.count } 条 · $${ f.price }/kg</span><span>最大 ${ v.bestKg.toFixed( 2 ) } kg · ${ v.bestCm ?? Math.round( fishLengthCm( k, v.bestKg ) ) } cm</span></article>`;

		} ).join( '' );
		return `<div class="gm-log"><b>鱼类图鉴 · 已收录 ${ caughtCount } / ${ ALL_FISH_IDS.length }</b>
			<div class="gm-filters" role="group" aria-label="图鉴筛选" style="margin-top:6px">${ filterSpecs.map( ( [ id, label ] ) => `<button type="button" class="gm-chip" data-fish-filter="${ id }" aria-pressed="${ filter === id }">${ label }</button>` ).join( '' ) }</div>
			<div class="gm-fish-log">${ cards || '<div class="gm-empty">当前筛选下没有鱼种。</div>' }</div></div>`;

	}

	saveBackupMarkup() {

		const s = this.game.state;
		const speciesCount = Object.keys( s.log || {} ).filter( ( k ) => Object.hasOwn( FISH, k ) ).length;
		const photoCount = Object.keys( s.fieldPhotos || {} ).length;
		const kb = ( JSON.stringify( s.toJSON() ).length / 1024 ).toFixed( 1 );
		const msg = this._backupMsg;
		return `<div class="gm-backup-box">
			<b>存档导入 / 导出备份（JSON）</b>
			<p>当前浏览器存档：金币 $${ s.money.toLocaleString() } · 主线 ${ s.orderIndex } / ${ ORDERS.length } · 悬赏完成 ${ s.bounties?.completed || 0 } 项 · 图鉴 ${ speciesCount } / ${ ALL_FISH_IDS.length } 种 · 水下照片 ${ photoCount } / ${ Object.keys( FIELD_SUBJECTS ).length } 张 · 船型 ${ BOATS[ s.boatId ]?.name || s.boatId }（约 ${ kb } KB）。</p>
			<p>导出备份文件可防止清理浏览器缓存或更换设备丢失长线进度与照片。导入前会先校验结构，损坏的 JSON 不会覆盖原存档。</p>
			<div class="gm-backup-actions">
				<button type="button" class="gm-btn" data-save-export="file">导出 JSON 备份</button>
				<button type="button" class="gm-btn is-ghost" data-save-export="copy">复制备份文本</button>
				<label class="gm-mini" style="display:inline-flex;align-items:center;gap:4px">选择备份文件<input type="file" accept=".json,application/json" data-save-file style="display:none"></label>
			</div>
			<textarea data-save-input placeholder="也可直接把导出的 JSON 备份文本粘贴到这里，再点击下方按钮导入…"></textarea>
			<div class="gm-backup-actions">
				<button type="button" class="gm-btn" data-save-import="paste">验证并导入文本</button>
				${ msg?.boatChanged ? '<button type="button" class="gm-mini" data-save-reload="1">刷新页面以切换船体模型</button>' : '' }
			</div>
			<div class="gm-backup-status ${ msg?.err ? 'is-err' : '' }" role="status">${ msg?.text || '' }</div>
		</div>`;

	}

	setInventoryTab( tab, render = true ) {

		const valid = [ 'catch', 'quests', 'fish', 'photos', 'voyage', 'backup' ];
		if ( ! valid.includes( tab ) ) return;
		this.invTab = tab;
		if ( render && this.invOpen ) this.renderInventory();

	}

	// ---- inventory
	toggleInventory( force ) {

		this.invOpen = force ?? ! this.invOpen;
		if ( this.invOpen ) {

			this.closeStand();
			this.renderInventory();
			releaseMouse( this.game.app?.input );

		}

		this.inv.classList.toggle( 'is-open', this.invOpen );
		if ( this.invOpen ) this.inv.querySelector( '[data-close]' )?.focus?.();

	}

	renderInventory() {

		const s = this.game.state;
		const tab = this.invTab ||= 'catch';
		const sort = this.catchSort ||= 'recent';
		const invItems = [ ...s.inventory ];
		if ( sort === 'value' ) invItems.sort( ( a, b ) => b.value - a.value );
		else if ( sort === 'weight' ) invItems.sort( ( a, b ) => b.kg - a.kg );
		else invItems.reverse();
		const report = this.game.marketReport ? this.game.marketReport() : getMarketReport();
		const rows = invItems.map( ( f ) => {

			const badge = marketBadgeText( f.species, report );
			const livePrice = marketPriceFor( f.species, f.value, report );
			const priceLabel = livePrice !== f.value ? `$${ livePrice }<small>原$${ f.value }</small>` : `$${ f.value }`;
			return `<div class="gm-row has-cm"><span>${ FISH[ f.species ].name }${ f.record ? '<small>纪录</small>' : '' }${ badge ? `<small>${ badge }</small>` : '' }</span><span class="gm-cm">${ f.cm ?? Math.round( fishLengthCm( f.species, f.kg ) ) } cm</span><span class="gm-kg">${ f.kg.toFixed( 2 ) } kg</span><span class="gm-val">${ priceLabel }</span><button class="gm-mini" data-release="${ f.id }">放生</button></div>`;

		} ).join( '' );
		const caughtCount = ALL_FISH_IDS.filter( ( id ) => ( s.log?.[ id ]?.count || 0 ) > 0 ).length;
		const photoCount = Object.keys( s.fieldPhotos || {} ).length;
		const tabs = [
			[ 'catch', '鱼舱与鱼饵', `${ s.inventory.length }` ],
			[ 'quests', '航程与故事', `${ s.orderIndex }/${ ORDERS.length }` ],
			[ 'fish', '鱼类图鉴', `${ caughtCount }/${ ALL_FISH_IDS.length }` ],
			[ 'photos', '水下摄影', `${ photoCount }/${ Object.keys( FIELD_SUBJECTS ).length }` ],
			[ 'voyage', '电台与船舱', '' ],
			[ 'backup', '存档备份', '' ],
		];
		const tabBar = `<div class="gm-tabs" role="tablist" aria-label="背包分区">${ tabs.map( ( [ id, label, badge ] ) =>
			`<button type="button" class="gm-tab" role="tab" data-inv-tab="${ id }" aria-selected="${ tab === id }">${ label }${ badge ? `<small>${ badge }</small>` : '' }</button>` ).join( '' ) }</div>`;
		const sortBar = s.inventory.length > 1 ? `<div class="gm-filters" role="group" aria-label="渔获排序">${ [
			[ 'recent', '最新捕获' ], [ 'value', '按价值' ], [ 'weight', '按重量' ],
		].map( ( [ id, label ] ) => `<button type="button" class="gm-chip" data-catch-sort="${ id }" aria-pressed="${ sort === id }">${ label }</button>` ).join( '' ) }</div>` : '';

		this.inv.innerHTML = `
			<h2>${ s.upgrades.hold > 0 ? '鱼舱' : '保温箱' }</h2>
			<p class="gm-sub">共 ${ s.inventory.length } 条鱼 · 已装 ${ s.holdKg.toFixed( 1 ) } / ${ s.stats.holdKg } kg · 总价值 $${ s.holdValue }</p>
			${ tabBar }
			<div class="gm-list">
				<section class="gm-tab-panel" data-tab-panel="catch" ${ tab === 'catch' ? '' : 'hidden' }>
					${ this.fishingConditionsMarkup() }
					${ this.marketTickerMarkup( report ) }
					${ this.baitBarMarkup() }
					<div class="gm-order-offer">${ this.orderMarkup() }</div>
					${ sortBar }
					${ rows || '<div class="gm-empty">还没有渔获。去码头、海滩或船上抛竿吧。</div>' }
				</section>
				<section class="gm-tab-panel" data-tab-panel="quests" ${ tab === 'quests' ? '' : 'hidden' }>
					${ this.journeyMarkup( true ) }
					${ this.bountyBoardMarkup( false ) }
					${ this.storyJournalMarkup() }
					${ this.seaJournalMarkup() }
					${ this.secretsMarkup() }
					${ this.driftBottlesMarkup() }
					${ this.landmarksMarkup() }
					${ this.expeditionMarkup() }
					${ this.marineSurveyMarkup() }
				</section>
				<section class="gm-tab-panel" data-tab-panel="fish" ${ tab === 'fish' ? '' : 'hidden' }>
					${ this.fishGuideMarkup() }
				</section>
				<section class="gm-tab-panel" data-tab-panel="photos" ${ tab === 'photos' ? '' : 'hidden' }>
					${ this.fieldGuideMarkup( true ) }
				</section>
				<section class="gm-tab-panel" data-tab-panel="voyage" ${ tab === 'voyage' ? '' : 'hidden' }>
					${ this.radioMarkup() }
					${ this.cabinMarkup() }
				</section>
				<section class="gm-tab-panel" data-tab-panel="backup" ${ tab === 'backup' ? '' : 'hidden' }>
					${ this.saveBackupMarkup() }
				</section>
			</div>
			<div class="gm-foot"><span class="gm-sub">去码头旁的鱼摊出售渔获</span><button class="gm-btn is-ghost" data-close>关闭 (I)</button></div>`;
		this.inv.querySelector( '[data-close]' ).onclick = () => this.toggleInventory( false );
		for ( const b of this.inv.querySelectorAll( '[data-inv-tab]' ) ) b.onclick = () => this.setInventoryTab( b.dataset.invTab );
		for ( const b of this.inv.querySelectorAll( '[data-catch-sort]' ) ) b.onclick = () => { this.catchSort = b.dataset.catchSort; this.renderInventory(); };
		for ( const b of this.inv.querySelectorAll( '[data-fish-filter]' ) ) b.onclick = () => { this.fishFilter = b.dataset.fishFilter; this.renderInventory(); };
		for ( const b of this.inv.querySelectorAll( '[data-photo-filter]' ) ) b.onclick = () => { this.photoFilter = b.dataset.photoFilter; this.renderInventory(); };
		for ( const b of this.inv.querySelectorAll( '[data-equip-bait]' ) ) b.onclick = () => this.game.equipBait?.( b.dataset.equipBait );
		for ( const b of this.inv.querySelectorAll( '[data-release]' ) ) b.onclick = () => s.release( Number( b.dataset.release ) );
		for ( const b of this.inv.querySelectorAll( '[data-radio]' ) ) b.onclick = () => this.game.voyage?.command( b.dataset.radio );
		for ( const b of this.inv.querySelectorAll( '[data-exhibit]' ) ) b.onclick = () => this.game.voyage?.command( 'display', b.dataset.exhibit );
		for ( const b of this.inv.querySelectorAll( '[data-cabin-photo]' ) ) b.onclick = () => this.game.voyage?.command( 'photo', b.dataset.cabinPhoto );
		for ( const b of this.inv.querySelectorAll( '[data-save-export]' ) ) b.onclick = () => {

			const json = s.exportSaveJSON();
			if ( b.dataset.saveExport === 'copy' ) {

				const ta = this.inv.querySelector( '[data-save-input]' );
				if ( ta ) ta.value = json;
				navigator.clipboard?.writeText?.( json ).then(
					() => { this._backupMsg = { text: '备份 JSON 已复制到剪贴板，也已填入下方文本框。' }; this.renderInventory(); },
					() => { this._backupMsg = { text: '已生成备份文本并填入下方文本框，可手动全选复制。' }; this.renderInventory(); },
				);
				if ( ! navigator.clipboard?.writeText ) { this._backupMsg = { text: '已生成备份文本并填入下方文本框，可手动全选复制。' }; this.renderInventory(); }
				return;

			}
			try {

				const now = new Date();
				const stamp = `${ now.getFullYear() }${ String( now.getMonth() + 1 ).padStart( 2, '0' ) }${ String( now.getDate() ).padStart( 2, '0' ) }-${ String( now.getHours() ).padStart( 2, '0' ) }${ String( now.getMinutes() ).padStart( 2, '0' ) }`;
				const blob = new Blob( [ json ], { type: 'application/json' } );
				const url = URL.createObjectURL( blob );
				const a = document.createElement( 'a' );
				a.href = url; a.download = `tidewater-save-${ stamp }.json`;
				a.click();
				setTimeout( () => URL.revokeObjectURL( url ), 1500 );
				this._backupMsg = { text: `已导出备份文件 tidewater-save-${ stamp }.json` };
				this.renderInventory();

			} catch {

				this._backupMsg = { err: true, text: '当前环境不支持文件下载，请点击「复制备份文本」。' };
				this.renderInventory();

			}

		};
		const fileInput = this.inv.querySelector( '[data-save-file]' );
		if ( fileInput ) fileInput.onchange = () => {

			const file = fileInput.files?.[ 0 ];
			if ( ! file ) return;
			file.text().then( ( text ) => {

				const res = this.game.importSave ? this.game.importSave( text ) : s.importSaveJSON( text );
				this._backupMsg = res.ok
					? { text: `已从文件恢复存档：金币 $${ res.summary.money } · 图鉴 ${ res.summary.fishSpecies } 种 · 照片 ${ res.summary.photos } 张。`, boatChanged: res.summary.boatChanged }
					: { err: true, text: res.error };
				this.renderInventory();

			} ).catch( () => { this._backupMsg = { err: true, text: '读取文件失败，请重试。' }; this.renderInventory(); } );

		};
		const importBtn = this.inv.querySelector( '[data-save-import]' );
		if ( importBtn ) importBtn.onclick = () => {

			const text = this.inv.querySelector( '[data-save-input]' )?.value || '';
			const res = this.game.importSave ? this.game.importSave( text ) : s.importSaveJSON( text );
			this._backupMsg = res.ok
				? { text: `存档导入成功：金币 $${ res.summary.money } · 图鉴 ${ res.summary.fishSpecies } 种 · 照片 ${ res.summary.photos } 张。`, boatChanged: res.summary.boatChanged }
				: { err: true, text: res.error };
			this.renderInventory();

		};
		const reloadBtn = this.inv.querySelector( '[data-save-reload]' );
		if ( reloadBtn ) reloadBtn.onclick = () => window.location.reload();
		this.bindSurveyRoutes( this.inv );

	}

	// ---- fish stand
	openStand( vendor ) {

		this.workshop.hide();
		this.standOpen = true;
		this.boatView = false;
		this.vendor = vendor;
		this.toggleInventory( false );
		if ( vendor.kind === 'shop' ) this.renderShop();
		else if ( vendor.kind === 'elder' ) this.renderElder();
		else if ( vendor.kind === 'trophy' ) this.renderTrophyWall();
		else if ( vendor.kind === 'campfire' ) this.renderCampfire();
		else this.renderStand();
		this.stand.classList.add( 'is-open' );
		releaseMouse( this.game.app?.input );
		this.stand.querySelector( '[data-close]' )?.focus?.();

	}

	closeStand() {

		this.workshop.hide();
		this.standOpen = false;
		this.boatView = false;
		this.stand.classList.remove( 'gm-boats' );
		this.stand.classList.remove( 'is-open' );

	}

	renderStand() {

		const s = this.game.state;
		const v = this.vendor || { name: '鱼贩' };
		const order = s.currentOrder;
		const bounty = ! order ? s.activeBounty : null;
		const report = this.game.marketReport ? this.game.marketReport() : getMarketReport();
		const orderBox = `<div class="gm-order-offer">${ this.orderMarkup() }</div>`;
		let liveHoldTotal = 0;
		const rows = s.inventory.map( ( f ) => {

			const matched = ( order && matchesOrder( order, f ) ) || ( bounty && matchesBounty( bounty, f ) );
			const livePrice = marketPriceFor( f.species, f.value, report );
			const badge = marketBadgeText( f.species, report );
			liveHoldTotal += livePrice;
			const priceHtml = livePrice !== f.value ? `$${ livePrice }<small>原$${ f.value }</small>` : `$${ f.value }`;
			return `<div class="gm-row has-cm ${ matched ? 'is-order-match' : '' }"><span>${ FISH[ f.species ].name }${ matched ? `<small>${ bounty ? '符合悬赏' : '符合委托' }</small>` : '' }${ badge ? `<small>${ badge }</small>` : '' }</span><span class="gm-cm">${ f.cm ?? Math.round( fishLengthCm( f.species, f.kg ) ) } cm</span><span class="gm-kg">${ f.kg.toFixed( 2 ) } kg</span><span class="gm-val">${ priceHtml }</span><button class="gm-mini" data-sell="${ f.id }">出售</button></div>`;

		} ).join( '' );
		const delta = liveHoldTotal - s.holdValue;
		const deltaNote = delta > 0 ? `（含溢价 +$${ delta }）` : delta < 0 ? `（行情折价 -$${ Math.abs( delta ) }）` : '';
		const dlg = v.getDialogue?.( {
			hour: this.game.hour,
			rain: this.game.app?.weather?.rainIntensity ?? this.game.app?.weather?.rainAmount ?? 0,
			thunderstorm: !! this.game.app?.weather?.thunderstorm,
			hasCatch: s.inventory.length > 0,
			hasLegendary: s.inventory.some( ( f ) => FISH[ f.species ]?.legendary ),
			walking: !! v.walking,
		} );
		const subtitle = dlg?.line || ( s.inventory.length ? v.greeting || '让我看看你钓到了什么。' : v.idle || '钓到鱼再来吧。' );
		const routineLine = dlg ? `<div class="gm-order-hint" data-npc-routine>${ dlg.phaseLabel }日程 · ${ dlg.placeLabel || '鱼摊' } · ${ dlg.activity }</div>` : '';
		this.stand.innerHTML = `
			<h2>${ v.name }</h2>
			<p class="gm-sub">${ subtitle }</p>
			${ routineLine }
			<div class="gm-list">${ this.marketTickerMarkup( report ) }${ this.storyDialogueMarkup( 'buyer' ) }${ this.seaJournalDialogueMarkup( 'buyer' ) }${ this.expeditionMarkup( 'buyer' ) }${ this.stationDialogueMarkup( 'buyer' ) }${ orderBox }${ this.bountyBoardMarkup( true ) }${ rows || '<div class="gm-empty">没有可出售的鱼。</div>' }${ this.journeyMarkup() }</div>
			<div class="gm-foot"><button class="gm-btn is-ghost" data-close>离开 (E)</button><button class="gm-btn" data-all ${ s.inventory.length ? '' : 'disabled' }>全部出售 · 实收 $${ liveHoldTotal }${ deltaNote }</button></div>`;
		this.stand.querySelector( '[data-close]' ).onclick = () => this.closeStand();
		this.stand.querySelector( '[data-all]' ).onclick = () => this.game.sellAll();
		for ( const b of this.stand.querySelectorAll( '[data-sell]' ) ) b.onclick = () => this.game.sell( [ Number( b.dataset.sell ) ] );
		for ( const b of this.stand.querySelectorAll( '[data-bounty-accept]' ) ) b.onclick = () => this.game.acceptBounty?.( b.dataset.bountyAccept );
		for ( const b of this.stand.querySelectorAll( '[data-bounty-abandon]' ) ) b.onclick = () => this.game.abandonBounty?.();
		for ( const b of this.stand.querySelectorAll( '[data-bounty-refresh]' ) ) b.onclick = () => this.game.refreshBounties?.();
		this.bindStoryChoices();

	}

}

GameHUD.prototype.renderShop = function () {

	if ( this.workshop?.isOpen ) return this.workshop.render();
	this.stand.classList?.toggle( 'gm-boats', !! this.boatView );
	if ( this.boatView ) return this.renderBoats();
	const s = this.game.state;
	const v = this.vendor;
	const rows = Object.entries( UPGRADES ).map( ( [ key, track ] ) => {

		const cur = track.levels[ s.upgrades[ key ] | 0 ];
		const next = nextLevel( s.upgrades, key );
		const btn = next
			? `<button class="gm-btn" data-buy="${ key }" ${ next.cost > s.money ? 'disabled' : '' }>$${ next.cost }</button>`
			: '<span class="gm-have">已升至最高级</span>';
		return `<div class="gm-shop-row"><span>${ track.name }: ${ next ? next.label : cur.label }<small>当前：${ cur.label }</small></span>${ btn }</div>`;

	} ).join( '' );
	const missing = s.stats.fuelL - s.fuelL;
	const litres = Math.min( missing, Math.floor( s.money / FUEL_PRICE ) );
	const full = missing <= 1e-3;
	const volume = litres < 0.01 ? '不足 0.01' : Number( litres.toFixed( 2 ) );
	const fuelLabel = full ? '已加满' : litres <= 0 ? '余额不足' : `${ litres >= missing ? '加满' : '加油' } ${ volume } 升 · $${ Math.ceil( litres * FUEL_PRICE ) }`;
	const fuelRow = `<div class="gm-shop-row"><span>柴油 · $${ FUEL_PRICE.toFixed( 2 ) } / 升<small>油箱：${ s.fuelL.toFixed( 1 ) } / ${ s.stats.fuelL } 升</small></span><button class="gm-btn" data-fuel ${ full || litres <= 0 ? 'disabled' : '' }>${ fuelLabel }</button></div>`;
	const boatSection = `<div class="gm-shop-row"><span>船只选择<small>当前：${ BOATS[ s.boatId ].name } · 两种船型均可免费使用</small></span><button class="gm-btn" data-boats>查看船只</button></div>`;
	const workshopSection = '<div class="gm-shop-row"><span>船坞改装与涂色<small>实船预览 · 分区涂装 · 外观部件 · 性能改装</small></span><button class="gm-btn" data-workshop>进入改装</button></div>';
	const baitRows = BAIT_IDS.filter( ( id ) => BAITS[ id ].kind !== 'infinite' ).map( ( id ) => {

		const spec = BAITS[ id ], owned = hasBait( s.baits, id ), eq = s.equippedBait === id;
		const cantBuy = spec.cost > s.money || ( spec.kind === 'permanent' && owned );
		const buyLabel = spec.kind === 'permanent' && owned ? '已拥有' : `$${ spec.cost }`;
		const equipBtn = owned ? `<button type="button" class="gm-mini" data-equip-bait="${ id }" ${ eq ? 'disabled' : '' }>${ eq ? '已装备' : '装备' }</button>` : '';
		return `<div class="gm-shop-row"><span>${ spec.name } · ${ baitCountLabel( s.baits, id ) }<small>${ spec.summary }</small></span><span style="display:flex;gap:6px;align-items:center">${ equipBtn }<button type="button" class="gm-btn" data-buy-bait="${ id }" ${ cantBuy ? 'disabled' : '' }>${ buyLabel }</button></span></div>`;

	} ).join( '' );
	const baitShop = `<details class="gm-journey gm-bait-shop"><summary>鱼饵与拟饵专柜 · 当前：${ BAITS[ s.equippedBait || 'standard' ].name }</summary><p class="gm-sub">针对不同鱼种与时段选用专用鱼饵或路亚拟饵；持竿时按 Q 可快速切换。</p>${ baitRows }</details>`;
	const dlg = v.getDialogue?.( {
		hour: this.game.hour,
		rain: this.game.app?.weather?.rainIntensity ?? this.game.app?.weather?.rainAmount ?? 0,
		thunderstorm: !! this.game.app?.weather?.thunderstorm,
		fuelLow: s.fuelL < s.stats.fuelL * 0.2,
		walking: !! v.walking,
	} );
	const subtitle = dlg?.line || v.greeting;
	const routineLine = dlg ? `<div class="gm-order-hint" data-npc-routine>${ dlg.phaseLabel }日程 · ${ dlg.placeLabel || '船具店' } · ${ dlg.activity }</div>` : '';
	this.stand.innerHTML = `
		<h2>${ v.name }</h2>
		<p class="gm-sub">${ subtitle } · 你有 $${ s.money.toLocaleString() }</p>
		${ routineLine }
		<div class="gm-list">${ this.storyDialogueMarkup( 'shop' ) }${ this.seaJournalDialogueMarkup( 'shop' ) }${ this.expeditionMarkup( 'shop' ) }${ this.stationDialogueMarkup( 'shop' ) }${ this.restorationMarkup( true ) }${ this.marineSurveyMarkup( true ) }${ baitShop }${ workshopSection }${ boatSection }${ fuelRow }${ rows }</div>
		<div class="gm-foot"><span class="gm-sub">升级购买后立即生效</span><button class="gm-btn is-ghost" data-close>离开 (E)</button></div>`;
	this.stand.querySelector( '[data-close]' ).onclick = () => this.closeStand();
	for ( const b of this.stand.querySelectorAll( '[data-buy]' ) ) b.onclick = () => this.game.buy( b.dataset.buy );
	for ( const b of this.stand.querySelectorAll( '[data-buy-bait]' ) ) b.onclick = () => this.game.buyBait?.( b.dataset.buyBait );
	for ( const b of this.stand.querySelectorAll( '[data-equip-bait]' ) ) b.onclick = () => this.game.equipBait?.( b.dataset.equipBait );
	const boatButton = this.stand.querySelector( '[data-boats]' );
	const workshopButton = this.stand.querySelector( '[data-workshop]' );
	if ( workshopButton ) workshopButton.onclick = () => this.workshop.show();
	if ( boatButton ) boatButton.onclick = () => { this.boatView = true; this.renderShop(); this.stand.querySelector( '[data-shop]' ).focus(); };
	const f = this.stand.querySelector( '[data-fuel]' );
	if ( f ) f.onclick = () => this.game.refuel();
	this.bindStoryChoices();

};

GameHUD.prototype.renderBoats = function () {

	const currentId = this.game.state.boatId;
	const base = ( import.meta.env && import.meta.env.BASE_URL ) || '/';
	const cards = Object.values( BOATS ).map( ( boat ) => {

		const current = boat.id === currentId;
		return `<article class="gm-boat-card ${ current ? 'is-current' : '' }">
			<img class="gm-boat-image" src="${ base }images/boats/${ boat.id }.png" alt="${ boat.name }外观" width="640" height="360">
			<div class="gm-boat-info"><h3>${ boat.name }</h3>
			<div class="gm-boat-size">船长 ${ boat.length.toFixed( 1 ) } 米 · 船宽 ${ boat.beam.toFixed( 1 ) } 米</div>
			<p>${ boat.description }</p>
			<button class="gm-btn" data-boat="${ boat.id }" aria-label="${ current ? '当前船只：' : '免费换船并重新载入：' }${ boat.name }" ${ current ? 'disabled' : '' }>${ current ? '当前船只' : '免费换船 · 重新载入' }</button></div>
		</article>`;

	} ).join( '' );
	this.stand.innerHTML = `<h2>船只选择</h2><p class="gm-sub">玛尔塔 · 选一艘船出海</p>
		<div class="gm-list"><p class="gm-sub">换船后返回港口并重新载入。渔获、资金和进度保留，两艘船共用升级、鱼舱、油箱及剩余燃油。</p>
		<div class="gm-boat-grid">${ cards }</div></div>
		<div class="gm-foot"><button class="gm-btn is-ghost" data-shop>返回船具店</button><button class="gm-btn is-ghost" data-close>离开 (E)</button></div>`;
	this.stand.querySelector( '[data-shop]' ).onclick = () => { this.boatView = false; this.renderShop(); this.stand.querySelector( '[data-boats]' ).focus(); };
	this.stand.querySelector( '[data-close]' ).onclick = () => this.closeStand();
	for ( const button of this.stand.querySelectorAll( '[data-boat]' ) ) button.onclick = () => this.game.selectBoat( button.dataset.boat );

};

GameHUD.prototype.renderElder = function () {

	const s = this.game.state;
	const v = this.vendor || { name: '奥托 · 老船工' };
	const ts = this.game.tideSystem?.state;
	const dlg = v.getDialogue?.( {
		hour: this.game.hour,
		rain: this.game.app?.weather?.rainIntensity ?? this.game.app?.weather?.rainAmount ?? 0,
		thunderstorm: !! this.game.app?.weather?.thunderstorm,
		tide: ts?.tide ?? this.game.secrets?.tide ?? 0,
		walking: !! v.walking,
	} );
	const subtitle = dlg?.line || v.greeting || '海风顺得很，有什么想打听的尽管问我。';
	const routineLine = dlg ? `<div class="gm-order-hint" data-npc-routine>${ dlg.phaseLabel }日程 · ${ dlg.placeLabel || '码头' } · ${ dlg.activity }</div>` : '';
	const tideCard = ts ? `<article class="gm-bounty-card is-active">
		<div class="gm-bounty-head"><b>12h25m 月球潮汐预报 · 第 ${ ts.day + 1 } 天（${ ts.springLabel }）</b><span>${ ts.tide >= 0 ? '+' : '' }${ ts.tide.toFixed( 2 ) }m</span></div>
		<p>当前潮相：${ ts.phaseLabel }（${ ts.trend === 'rising' ? '正在涨潮 ↑，鱼群正向浅滩聚拢' : ts.trend === 'falling' ? '正在退潮 ↓，礁盘渐露' : '平潮转折' }） · 下次${ ts.nextExtreme.label }约在 <b>${ ts.nextExtreme.clock }</b>。</p>
		<p>${ ts.exposedFlats ? '★ 退潮礁盘已物理露出！按 M 找「贝」标记，步行前往西滩潮池、东岸礁盘等 5 处潮坪按 G 赶海，可获金币与免费鱼饵！' : '当前水位较高，5 处潮间带礁盘淹没在水下；等潮位降至 -0.20m 以下即可步行赶海。' }</p>
	</article>` : '';
	const terrain = this.game.app?.terrainData;
	const tf = s.tidalForage;
	const doneSet = new Set( ts && tf?.lastCycle === ts.cycleId ? ( tf.collectedInCycle || [] ) : [] );
	const forageRows = TIDAL_FORAGE_SITES.map( ( site ) => {

		const gY = terrain?.heightAt?.( site.x, site.z ) ?? - 0.15;
		const exp = ( ts?.tide ?? 0 ) <= gY + 0.10;
		const status = exp ? ( doneSet.has( site.id ) ? '本潮已拾' : '★ 可赶海' ) : '涨潮淹没';
		return `<div class="gm-row"><span>${ site.name }<small>${ site.zone }</small></span><span class="gm-kg">${ status }</span><span class="gm-val">+$${ site.reward }</span><span></span></div>`;

	} ).join( '' );
	const unfoundBottles = DRIFT_BOTTLES.length - ( s.driftBottles?.found?.length || 0 );
	const tip = this.game.app?.weather?.thunderstorm
		? '雷暴天大鱼和传奇巨物开口最猛，但驾船记得减油门或按 K 抛锚定船。'
		: ( this.game.hour >= 20 || this.game.hour < 5 )
			? '夜间挂上夜光软饵去码头或远海，大海鲢和深海剑鱼最偏爱微光诱惑；船尾浪还会亮起蓝眼泪！'
			: '抛竿后留意鱼类 AI 的轻口试探——别在浮漂刚微颤时急着抽竿，等彻底黑漂 0.55 秒内刺鱼能立减鱼 15% 体力！';
	this.stand.innerHTML = `
		<h2>${ v.name }</h2>
		<p class="gm-sub">${ subtitle }</p>
		${ routineLine }
		<div class="gm-list">
			${ tideCard }
			<article class="gm-bounty-card"><div class="gm-bounty-head"><b>老船工出钓指点</b><span>海况情报</span></div><p>${ tip }</p><p>漂流瓶秘闻：海上还有 ${ unfoundBottles } / ${ DRIFT_BOTTLES.length } 只漂流瓶待捞起；已累计赶海 ${ tf?.total || 0 } 次。</p></article>
			<div class="gm-log"><b>潮间带赶海点状态（每轮 12h25m 退潮刷新）</b>${ forageRows }</div>
		</div>
		<div class="gm-foot"><span class="gm-sub">按 M 查看「贝」赶海点与岛民实时位置</span><button class="gm-btn is-ghost" data-close>告辞 (E)</button></div>`;
	this.stand.querySelector( '[data-close]' ).onclick = () => this.closeStand();

};

GameHUD.prototype.marketTickerMarkup = function ( report = null ) {

	const r = report || ( this.game.marketReport ? this.game.marketReport() : getMarketReport() );
	const chips = r.hot.map( ( h ) => `<span class="gm-chip" title="${ h.reason }">🔥 ${ h.name } +${ h.pct }%</span>` ).join( ' ' );
	const surplusNote = r.surplus ? ` · 到港充足：${ r.surplus.name } (${ r.surplus.pct }%)` : '';
	return `<article class="gm-bounty-card is-active" data-market-ticker>
		<div class="gm-bounty-head"><b>今日港口鱼市行情</b><span>${ r.periodLabel }</span></div>
		<p>${ r.headline }${ surplusNote }</p>
		<div class="gm-filters">${ chips }</div>
	</article>`;

};

GameHUD.prototype.openTrophyWall = function () {

	this.openStand( { kind: 'trophy', name: '港口鱼王标本墙' } );

};

GameHUD.prototype.renderTrophyWall = function () {

	const tw = this.game.trophyWall;
	const mounted = tw?.mounted || [];
	const totalSlots = TROPHY_PLAQUES.length;
	const cards = [];
	for ( let i = 0; i < totalSlots; i ++ ) {

		const m = mounted[ i ];
		if ( m ) {

			const badge = m.legendary ? '★ 传奇巨物' : `第 ${ i + 1 } 席`;
			cards.push( `<article class="gm-bounty-card ${ m.legendary ? 'is-active' : '' }" data-trophy-slot="${ i }">
				<div class="gm-bounty-head"><b>${ m.name } <small>${ m.sci }</small></b><span>${ badge }</span></div>
				<p>个人纪录：<b>${ m.bestKg.toFixed( 2 ) } kg</b> · 体长 <b>${ m.bestCm } cm</b> · 累计钓获 ${ m.count } 条（3D 立体标本已悬于桃花心木匾额）</p>
			</article>` );

		} else {

			cards.push( `<article class="gm-bounty-card" data-trophy-slot="${ i }">
				<div class="gm-bounty-head"><b>第 ${ i + 1 } 席 · 虚位以待</b><span>待挂标本</span></div>
				<p>钓获更多物种或刷新大鱼纪录后，将自动制作 3D 鱼王标本并挂载至港口荣誉墙。</p>
			</article>` );

		}

	}
	this.stand.innerHTML = `
		<h2>港口鱼王标本墙</h2>
		<p class="gm-sub">乔的鱼摊对面 · 现已立体展出 ${ mounted.length } / ${ totalSlots } 尊纪录鱼王（按重量与传奇度自动排行）</p>
		<div class="gm-list" data-trophy-list>${ cards.join( '' ) }</div>
		<div class="gm-foot"><span class="gm-sub">夜晚走近可欣赏黄铜画廊灯下的鱼王标本</span><button class="gm-btn is-ghost" data-close>关闭 (G)</button></div>`;
	this.stand.querySelector( '[data-close]' ).onclick = () => this.closeStand();

};

GameHUD.prototype.openCampfire = function () {

	this.openStand( { kind: 'campfire', name: '海滩渔夫篝火营地' } );

};

GameHUD.prototype.renderCampfire = function () {

	const s = this.game.state;
	const buff = this.game.mealBuff;
	const buffMins = buff?.remaining > 0 ? Math.ceil( buff.remaining / 60 ) : 0;
	const buffCard = buffMins > 0
		? `<article class="gm-bounty-card is-active" data-campfire-buff><div class="gm-bounty-head"><b>★ 「暖胃海风」烤鱼增益生效中</b><span>剩余约 ${ buffMins } 分钟</span></div><p>刚烤好的 ${ buff.fishName || '海鱼' } 余香犹在 · 抛竿距离 <b>+12%</b> · 精准刺鱼黄金窗放宽至 <b>0.70 秒</b>。</p></article>`
		: `<article class="gm-bounty-card" data-campfire-buff><div class="gm-bounty-head"><b>渔夫炭火烤鱼</b><span>未激活</span></div><p>选用鱼舱里任意 1 条海鱼现烤食用，即可获得 <b>15 分钟「暖胃海风」增益</b>（抛竿距离 +12% · 精准刺鱼窗 +0.15s）。</p></article>`;

	const restButtons = CAMPFIRE_TIME_SLOTS.map( ( slot ) =>
		`<div class="gm-shop-row"><span>${ slot.label }（${ String( Math.floor( slot.hour ) ).padStart( 2, '0' ) }:${ String( Math.round( ( slot.hour % 1 ) * 60 ) ).padStart( 2, '0' ) }）<small>${ slot.desc }</small></span><button class="gm-btn" data-rest-hour="${ slot.hour }" data-rest-label="${ slot.label }">歇息至此</button></div>`,
	).join( '' );

	const cookRows = s.inventory.slice( 0, 8 ).map( ( f ) =>
		`<div class="gm-row"><span>${ FISH[ f.species ].name }</span><span class="gm-kg">${ f.kg.toFixed( 2 ) } kg</span><span class="gm-val">$${ f.value }</span><button class="gm-mini" data-cook-fish="${ f.id }">炭火烤食</button></div>`,
	).join( '' );

	this.stand.innerHTML = `
		<h2>海滩渔夫篝火营地</h2>
		<p class="gm-sub">柴火噼啪作响，海风拂过西滩。在此围炉歇息可直达理想出钓时段与潮汐窗口，也可现烤渔获提振手感。</p>
		<div class="gm-list">
			${ buffCard }
			<div class="gm-log"><b>围炉推进时光（同步刷新潮汐、NPC 日程与港口鱼市）</b>${ restButtons }</div>
			<div class="gm-log"><b>炭火烤鱼（消耗 1 条鱼舱渔获，获 15 分钟增益）</b>${ cookRows || '<div class="gm-empty">鱼舱空空如也 · 去码头钓条小鱼来烤吧。</div>' }</div>
		</div>
		<div class="gm-foot"><span class="gm-sub">夜晚围坐在篝火旁可静赏星空与港湾灯火</span><button class="gm-btn is-ghost" data-close>起身离开 (G)</button></div>`;
	this.stand.querySelector( '[data-close]' ).onclick = () => this.closeStand();
	for ( const b of this.stand.querySelectorAll( '[data-rest-hour]' ) ) {

		b.onclick = () => this.game.restAtCampfire?.( Number( b.dataset.restHour ), b.dataset.restLabel );

	}
	for ( const b of this.stand.querySelectorAll( '[data-cook-fish]' ) ) {

		b.onclick = () => this.game.cookFishAtCampfire?.( Number( b.dataset.cookFish ) );

	}

};

function releaseMouse( input ) {

	input?.clear?.();

	try {

		if ( document.pointerLockElement && document.exitPointerLock ) document.exitPointerLock();

	} catch ( e ) { /* ignore */ }

}
