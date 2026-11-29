import assert from 'node:assert/strict';
import { Scene, Vector3 } from '../src/engine/index.js';
import { TerrainData } from '../src/world/TerrainData.js';
import { FISH_AI_STATES, FishAI, computeAttractiveness } from '../src/game/FishAI.js';
import {
	LUNAR_TIDE_PERIOD_H, TIDAL_FORAGE_SITES,
	lunarTideAmplitude, lunarTideAt, evaluateReefClearance, TideSystem,
} from '../src/game/TideSystem.js';
import { TidalForageWorld } from '../src/world/TidalForageWorld.js';
import { habitatAt, fishingConditions } from '../src/game/Bites.js';
import { GameState } from '../src/game/GameState.js';
import { Game } from '../src/game/Game.js';
import { GameHUD } from '../src/game/GameHUD.js';
import { mapLocations } from '../src/game/WorldMap.js';

let seed = 424242;
const rng = () => ( ( seed = ( seed * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 );

// =========================================================================
// PART 1: GTA 3-Layer Fish Behavior AI State Machine (Perception -> Decision -> Action)
// =========================================================================
assert.deepEqual( FISH_AI_STATES, [ 'patrol', 'curious', 'inspect', 'nibble', 'bite', 'fight', 'flee' ] );

const pierHab = habitatAt( { depth: 4, reefDist: 150, pierDist: 1 } );
const sandHab = habitatAt( { depth: 0, reefDist: 200, pierDist: 200 } );

// Attractiveness reflects habitat richness, bait & rising tide
const aPlain = computeAttractiveness( { habitat: pierHab, hour: 14, context: { bait: 'standard', tide: 0 } } );
const aLiveRising = computeAttractiveness( { habitat: pierHab, hour: 14, context: { bait: 'live', tide: 0.45, tideTrend: 'rising' } } );
assert.equal( computeAttractiveness( { habitat: sandHab, hour: 14 } ), 0, 'Barren sand has 0 attractiveness' );
assert.ok( aLiveRising > aPlain, 'Specialized bait + rising/high tide increases fish perception attractiveness' );

// Reaction latency & gradual state progression: patrol -> curious -> inspect -> nibble -> bite -> fight
{

	const ai = new FishAI( { habitat: pierHab, hour: 16, context: { bait: 'live', tide: 0.4, tideTrend: 'rising' }, depth: 4, rng } );
	assert.equal( ai.aiState, 'patrol' );

	// After 0.1s the fish must NOT instantly jump to bite (splash settle + reaction latency!)
	ai.update( 0.1 );
	assert.equal( ai.aiState, 'patrol', 'Fish has settling & reaction latency — never teleports to bite' );

	const visited = new Set( [ ai.aiState ] );
	let sawPendingLatency = false;
	let sawNibbleDip = false;
	let sawInspectShift = false;
	let reachedBite = false;

	for ( let i = 0; i < 600 && ! reachedBite; i ++ ) {

		const ev = ai.update( 0.05 );
		visited.add( ai.aiState );
		if ( ai.pending && ai.pending.total >= 0.25 && ai.pending.total <= 0.85 ) sawPendingLatency = true;
		if ( ai.aiState === 'inspect' && ( Math.abs( ai.intent.bobberShiftX ) > 0.001 || Math.abs( ai.intent.bobberShiftZ ) > 0.001 ) ) sawInspectShift = true;
		if ( ai.aiState === 'nibble' && ai.intent.bobberDip > 0.15 ) sawNibbleDip = true;
		if ( ev.bite || ai.aiState === 'bite' ) reachedBite = true;

	}
	assert.ok( sawPendingLatency, 'Decision layer applies 0.3–0.8s reaction latency before transitions' );
	assert.ok( visited.has( 'curious' ) && visited.has( 'inspect' ) && visited.has( 'nibble' ) && visited.has( 'bite' ),
		`Fish progresses smoothly through patrol->curious->inspect->nibble->bite (visited: ${ [ ...visited ].join( ',' ) })` );
	assert.ok( sawInspectShift, 'Action intent generates subtle lateral float movement during inspect' );
	assert.ok( sawNibbleDip, 'Action intent dips bobber rhythmically during nibble probes' );
	assert.ok( ai.species && ai.kg > 0, 'Species and weight are chosen upon curiosity' );
	assert.equal( ai.phase, 'take' );
	assert.equal( ai.commitFight(), true );
	assert.equal( ai.aiState, 'fight' );

}

// Early strike spooking & boat engine noise -> suspicion -> flee -> patrol recovery
{

	const ai = new FishAI( { habitat: pierHab, hour: 15, context: { bait: 'live' }, depth: 4, rng } );
	// Advance to nibble state
	for ( let i = 0; i < 400 && ai.aiState !== 'nibble'; i ++ ) ai.update( 0.05 );
	assert.equal( ai.aiState, 'nibble', 'Reached nibble state for early-strike test' );

	// First premature strike spooks fish back to inspect with warning
	const first = ai.onEarlyStrike();
	assert.equal( first.outcome, 'spooked' );
	assert.equal( ai.aiState, 'inspect' );

	// Second premature strike drives suspicion over threshold -> flee!
	const second = ai.onEarlyStrike();
	assert.equal( second.outcome, 'fled' );
	assert.equal( ai.aiState, 'flee' );
	assert.ok( ai.suspicion >= 0.68 );

	// After flee duration elapses, AI smoothly resets to patrol for a new fish
	for ( let i = 0; i < 120 && ai.aiState === 'flee'; i ++ ) ai.update( 0.05 );
	assert.equal( ai.aiState, 'patrol', 'After fleeing, fish AI resets cleanly to patrol' );

	// Roaring boat engine nearby raises suspicion and drives a curious fish away
	const noisy = new FishAI( { habitat: pierHab, hour: 15, context: { bait: 'live' }, depth: 4, rng } );
	for ( let i = 0; i < 200 && noisy.aiState !== 'curious'; i ++ ) noisy.update( 0.05 );
	assert.equal( noisy.aiState, 'curious' );
	for ( let i = 0; i < 120 && noisy.aiState !== 'flee'; i ++ ) noisy.update( 0.05, { boatNoise: 1.0 } );
	assert.equal( noisy.aiState, 'flee', 'Loud nearby boat engine spooks fish into fleeing' );

}

// Barren water never produces a fake bite
{

	const dry = new FishAI( { habitat: sandHab, hour: 12, depth: 0, rng } );
	for ( let i = 0; i < 200; i ++ ) dry.update( 0.05 );
	assert.equal( dry.aiState, 'patrol' );
	assert.equal( dry.species, null );

}

// =========================================================================
// PART 2: 12h 25m Lunar Physical Tide System, Reef Clearance & Low-Tide Foraging
// =========================================================================
assert.ok( Math.abs( LUNAR_TIDE_PERIOD_H - ( 12 + 25 / 60 ) ) < 1e-6, 'Tide period is 12h 25m' );

// Spring vs neap lunar phase modulation
assert.ok( lunarTideAmplitude( 0 ) > lunarTideAmplitude( 7.4 ) + 0.1, 'Spring tide (day 0) has larger range than neap tide (day 7.4)' );

// Real +50 min/day lunar shift
const d0Low = lunarTideAt( 6.2, 0 );
const d1SameHour = lunarTideAt( 6.2, 1 );
assert.ok( d0Low.level < - 0.65 && d0Low.exposedFlats === true, 'Day 0 ~06:12 is dead low tide exposing reef flats' );
assert.ok( d1SameHour.level > d0Low.level + 0.03, 'Day 1 at same clock hour is shifted ~50 min later in the lunar cycle' );

// Day 0 18:00 remains deep low tide (compatible with 潮蚀石窟 low-tide gate <= -0.35 m)
const d0Eve = lunarTideAt( 18.0, 0 );
assert.ok( d0Eve.level <= - 0.60, `Day 0 18:00 low tide reaches ${ d0Eve.level.toFixed( 3 ) }m` );

// TideSystem smooth slewing (<= 0.04 m/s so boats never capsize) & wave/surf energy coupling
{

	const ts = new TideSystem( 0.65 );
	const s1 = ts.step( 0.1, { hour: 18, day: 0, rain: false, thunderstorm: false } );
	assert.ok( Math.abs( s1.tide - 0.65 ) <= 0.004001, 'TideSystem caps seaLevel slew rate at 0.04 m/s' );
	const stormS = ts.step( 0.1, { hour: 12, day: 0, rain: true, thunderstorm: true, rainIntensity: 1 } );
	assert.ok( stormS.waveAmpMul > 1.0 && stormS.surfAmpMul > 1.0, 'High/storm tide boosts wave & surf energy' );

}

// Reef clearance varies with BOTH tide height AND boat hull draft (coastal 0.65m vs offshore 1.15m)
{

	const reefTop = - 1.5;
	const coastalHigh = evaluateReefClearance( reefTop, 0.60, 'coastal' );
	const offshoreLow = evaluateReefClearance( reefTop, - 0.55, 'offshore' );
	assert.equal( coastalHigh.status, 'safe', 'Coastal hull clears -1.5m reef easily at high tide' );
	assert.equal( offshoreLow.status, 'grounding', 'Offshore hull gets grounding warning over -1.5m reef at low tide' );

}

// Rising/high tide boosts shallows pelagic conditions in Bites.js
{

	const risingCond = fishingConditions( { tide: 0.42, tideTrend: 'rising', bait: 'standard' } );
	assert.ok( risingCond.shallowsPelagicMul > 1.4, 'Rising high tide drives pelagic fish into shallows' );

}

// All 5 intertidal foraging sites sit on real TerrainData (-0.35..0.0 m): submerged at high tide, exposed at low tide!
{

	const terrain = new TerrainData();
	const scene = new Scene();
	const forageWorld = new TidalForageWorld( { scene, terrain } );
	assert.equal( forageWorld.entries.length, 5 );
	let totalTris = 0;
	for ( const e of forageWorld.entries ) {

		assert.ok( e.groundY >= - 0.35 && e.groundY <= 0.0,
			`Intertidal site ${ e.site.id } sits in real intertidal band (groundY=${ e.groundY.toFixed( 3 ) })` );
		totalTris += e.mesh.geometry.index.count / 3;

	}
	assert.ok( totalTris < 3000, `Intertidal forage meshes stay lightweight (${ totalTris } tris)` );

	const first = TIDAL_FORAGE_SITES[ 0 ];
	// At high tide (+0.60 m), site is submerged & shimmer hidden
	const atHigh = forageWorld.update( 1.0, 0.60, [], new Vector3( first.x + 1, 0, first.z ), 3.6 );
	assert.equal( atHigh.exposed, false, 'High tide submerges coastal reef flat' );
	assert.equal( forageWorld.entries[ 0 ].shimmer.visible, false );

	// At low tide (-0.55 m), site physically emerges & shimmer lights up
	const atLow = forageWorld.update( 1.0, - 0.55, [], new Vector3( first.x + 1, 0, first.z ), 3.6 );
	assert.equal( atLow.exposed, true, 'Low tide physically exposes reef flat for foraging' );
	assert.equal( forageWorld.entries[ 0 ].shimmer.visible, true );

	// After collecting in current tide cycle, shimmer turns off & duplicate collect is blocked
	const store = new Map();
	const storage = { getItem: ( k ) => store.get( k ) ?? null, setItem: ( k, v ) => store.set( k, v ) };
	const state = new GameState( storage );
	const r1 = state.collectTidalForage( first.id, 3, rng );
	assert.ok( r1 && r1.reward === first.reward && r1.baitAwarded.count === first.baitCount );
	assert.equal( state.money, first.reward );
	assert.equal( state.baits.stock[ first.baitId ], first.baitCount );
	assert.equal( state.collectTidalForage( first.id, 3, rng ), null, 'Cannot gather same flat twice in one tide cycle' );

	// Next tide cycle refreshes the flat!
	const r2 = state.collectTidalForage( first.id, 4, rng );
	assert.ok( r2 && r2.totalForaged === 2, 'New lunar tide cycle refreshes intertidal flats' );

	// Round-trips cleanly through JSON export / import
	const exported = state.exportSaveJSON();
	const loaded = new GameState( storage );
	assert.equal( loaded.importSaveJSON( exported ).ok, true );
	assert.equal( loaded.tidalForage.total, 2 );

	// WorldMap includes live `贝` intertidal markers when tideSystem is present
	const ts = new TideSystem( - 0.55 );
	ts.step( 0, { hour: 6.2, day: 0 } );
	const locs = mapLocations( { state, tideSystem: ts, app: { terrainData: terrain, player: { position: new Vector3( 26, 0, - 38 ) } } } );
	const foragePins = locs.filter( ( l ) => l.id.startsWith( 'forage-' ) );
	assert.equal( foragePins.length, 5 );
	assert.match( foragePins[ 0 ].label, /退潮可赶海/ );

}

// GameHUD renders live tide gauge, shallow-reef keel warning, and FishAI state indicator safely
{

	globalThis.document = globalThis.document || { activeElement: null };
	const cls = () => {

		const s = new Set();
		return { toggle( k, on ) { if ( on ) s.add( k ); else s.delete( k ); }, has: ( k ) => s.has( k ) };

	};
	const el = () => ( { classList: cls(), style: {}, textContent: '', hidden: false, value: 0, contains: () => false } );
	const state = new GameState( { getItem: () => null, setItem() {} } );
	const hud = Object.assign( Object.create( GameHUD.prototype ), {
		game: { state },
		ui: {},
		rescue: el(), rescueTitle: el(), rescueHold: el(), rescueProgress: el(),
		tideEl: el(), tideVal: el(), tideTag: el(),
		fuelEl: el(), fuelBar: el(), fuelL: el(),
		sonarEl: el(), sonarD: el(), sonarDots: el(),
		helmEl: el(), helmSpd: el(), helmHdg: el(), helmTag: el(), helmWarn: el(),
		streakEl: el(), streakVal: el(),
		fishAiEl: el(), fishAiLabel: el(), fishAiBar: el(),
		fight: el(), bite: el(), cast: el(), castBar: el(), dot: el(),
	} );
	const ts = new TideSystem( - 0.52 );
	ts.step( 0, { hour: 6.2, day: 0 } );
	hud.update( {
		tide: ts.state,
		helm: { knots: 6.0, heading: 90, cruise: false, anchored: false, clearance: evaluateReefClearance( - 1.5, - 0.55, 'offshore' ) },
		fishAI: { state: 'nibble', label: '轻口试探', awareness: 0.82, suspicion: 0.1 },
		bite: false,
	} );
	assert.equal( hud.tideEl.classList.has( 'is-on' ), true );
	assert.equal( hud.tideEl.classList.has( 'is-low' ), true );
	assert.match( hud.tideTag.textContent, /可赶海/ );
	assert.match( hud.helmWarn.textContent, /浅礁搁浅/ );
	assert.equal( hud.fishAiEl.classList.has( 'is-on' ), true );
	assert.equal( hud.fishAiEl.classList.has( 'is-nibble' ), true );
	assert.equal( hud.fishAiLabel.textContent, '轻口试探' );

}

console.log( 'Fish AI 3-layer state machine & 12h25m lunar tide system tests passed.' );
