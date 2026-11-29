import assert from 'node:assert/strict';
import { Vector3, Scene } from '../src/engine/index.js';
import { TerrainData } from '../src/world/TerrainData.js';
import { BoatModel } from '../src/world/BoatModel.js';
import { BoatController } from '../src/player/BoatController.js';
import { Player } from '../src/player/Player.js';
import { DRIFT_BOTTLES, DRIFT_BOTTLE_IDS, DRIFT_BOTTLE_BONUS, DRIFT_BOTTLE_TITLE, normalizeDriftBottles } from '../src/game/DriftBottles.js';
import { DriftBottleWorld } from '../src/world/DriftBottleWorld.js';
import { GameState } from '../src/game/GameState.js';
import { Game } from '../src/game/Game.js';
import { GameHUD } from '../src/game/GameHUD.js';

// ---- 1. Every drift bottle sits in reachable open water on the real island heightmap
const terrain = new TerrainData();
assert.equal( DRIFT_BOTTLES.length, 8 );
for ( const b of DRIFT_BOTTLES ) {

	const h = terrain.heightAt( b.x, b.z );
	assert.ok( h < - 0.5, `Drift bottle ${ b.id } at (${ b.x }, ${ b.z }) must float in water (terrain y=${ h.toFixed( 2 ) })` );

}

// ---- 2. DriftBottleWorld geometry budget, bobbing animation & pickup detection
{

	const scene = new Scene();
	const world = new DriftBottleWorld( { scene } );
	assert.equal( world.entries.length, 8 );
	const tris = world.entries[ 0 ].mesh.geometry.index.count / 3;
	assert.ok( tris * 8 < 5000, `Drift bottles stay lightweight (${ tris * 8 } tris)` );
	const first = DRIFT_BOTTLES[ 0 ];
	const near = world.update( 0.016, 1.5, 0.2, [], new Vector3( first.x + 2, 0.5, first.z ), 7.5 );
	assert.equal( near?.id, first.id );
	const hidden = world.update( 0.016, 1.6, 0.2, [ first.id ], new Vector3( first.x + 2, 0.5, first.z ), 7.5 );
	assert.equal( hidden, null, 'Collected bottle hides and cannot be picked up again' );
	assert.equal( world.entries[ 0 ].mesh.visible, false );

}

// ---- 3. Drift bottle persistence, completion bonus & JSON save backup
{

	const map = new Map();
	const storage = { getItem: ( k ) => map.get( k ) ?? null, setItem: ( k, v ) => map.set( k, v ) };
	const st = new GameState( storage );
	assert.deepEqual( normalizeDriftBottles( null ), { found: [], rewarded: false } );
	let expectedMoney = 0;
	for ( let i = 0; i < DRIFT_BOTTLES.length; i ++ ) {

		const b = DRIFT_BOTTLES[ i ];
		const res = st.collectDriftBottle( b.id );
		assert.ok( res );
		assert.equal( st.collectDriftBottle( b.id ), null, 'Duplicate collection rejected' );
		expectedMoney += b.reward;
		if ( i === DRIFT_BOTTLES.length - 1 ) {

			assert.equal( res.completed, true );
			assert.equal( res.bonus, DRIFT_BOTTLE_BONUS );
			expectedMoney += DRIFT_BOTTLE_BONUS;

		} else {

			assert.equal( res.completed, false );
			assert.equal( res.bonus, 0 );

		}

	}
	assert.equal( st.money, expectedMoney );
	assert.equal( st.driftBottles.found.length, 8 );
	assert.equal( st.driftBottles.rewarded, true );

	// Round-trip through JSON export / import
	const exported = st.exportSaveJSON();
	const fresh = new GameState( storage );
	const imp = fresh.importSaveJSON( exported );
	assert.equal( imp.ok, true );
	assert.deepEqual( fresh.driftBottles, { found: DRIFT_BOTTLE_IDS, rewarded: true } );

}

// ---- 4. BoatController sea anchor & cruise autopilot physics
{

	const model = new BoatModel();
	const query = { allocate: () => 0, latency: 0, version: 0, cpuValid: false, setPoint() {} };
	const b = new BoatController( { model, query, terrain: { heightAt: () => - 15 }, colliders: { resolveCapsule: () => false } } );

	// Deep water (>70 m) rejects anchor
	const tooDeep = b.toggleAnchor( 85 );
	assert.equal( tooDeep.anchored, false );
	assert.equal( tooDeep.reason, 'tooDeep' );

	// Normal depth drops anchor and pulls boat back when drifted
	b.moored = false;
	b.position.set( 0, 0, 120 );
	const dropped = b.toggleAnchor( 18 );
	assert.equal( dropped.anchored, true );
	assert.equal( b.anchored, true );
	b.position.set( 6, 0, 120 ); // 6 m away (> 1.5 m chain slack)
	b.velocity.set( 2, 0, 0 );
	b.step( 1 / 60 );
	assert.ok( b.velocity.x < 2, 'Anchor chain pulls back & damps drift velocity' );

	// Turning cruise on releases anchor and locks current heading
	assert.equal( b.setCruise( true ), true );
	assert.equal( b.cruiseActive, true );
	assert.equal( b.anchored, false );
	assert.equal( b.setCruise( false ), false );
	assert.equal( b.cruiseActive, false );

}

// ---- 5. Player helm controls (C cruise, K anchor, Space horn, manual disengage)
{

	const events = [];
	const pressed = new Set(), held = new Set();
	const input = {
		hit: ( k ) => pressed.delete( k ),
		down: ( k ) => held.has( k ),
		consumeLook: () => ( { x: 0, y: 0 } ),
		consumeWheel: () => 0,
	};
	const boat = {
		driven: true, capsized: false, anchored: false, cruiseActive: false, cruiseHeading: 0, cruiseThrottle: 0.62, speed: 5,
		position: new Vector3( 0, 0, 100 ), quaternion: { clone() { return this; }, multiply() { return this; } },
		angular: new Vector3( 0, 0, 0 ),
		model: { helmEye: new Vector3( 0, 1.6, 0 ), chaseDistance: 13 },
		setCruise( on ) { this.cruiseActive = !! on; return this.cruiseActive; },
		getYaw: () => 0.25,
		toWorld( l, o ) { return o.copy( this.position ).add( l ); },
		lastInput: null,
		setInput( t, s ) { this.lastInput = { t, s }; },
	};
	const camera = { position: new Vector3(), quaternion: { copy() { return this; }, multiply() { return this; }, setFromEuler() { return this; } } };
	const player = Object.assign( Object.create( Player.prototype ), {
		input, boat, camera, mode: 'boat', camMode: 'first', helmYaw: 0, helmPitch: 0, position: new Vector3(),
		onCruiseChange: ( on ) => events.push( 'cruise:' + on ),
		onAnchorToggle: () => events.push( 'anchor' ),
		onAnchorAutoRaise: () => events.push( 'autoRaise' ),
		onBoatHorn: () => events.push( 'horn' ),
	} );

	// Press C -> enables cruise and steers toward locked heading
	pressed.add( 'KeyC' );
	player.updateBoat( 1 / 60 );
	assert.equal( boat.cruiseActive, true );
	assert.ok( boat.lastInput.t > 0.5, 'Cruise applies steady throttle' );
	assert.ok( boat.lastInput.s < 0, 'Cruise corrects positive yaw error back toward 0 heading' );
	assert.ok( events.includes( 'cruise:true' ) );

	// Press Space & K -> triggers horn & anchor callbacks
	pressed.add( 'Space' );
	pressed.add( 'KeyK' );
	player.updateBoat( 1 / 60 );
	assert.ok( events.includes( 'horn' ) && events.includes( 'anchor' ) );

	// Manual W cancels cruise and auto-raises anchor
	boat.anchored = true;
	held.add( 'KeyW' );
	player.updateBoat( 1 / 60 );
	assert.equal( boat.cruiseActive, false );
	assert.equal( boat.anchored, false );
	assert.ok( events.includes( 'cruise:false' ) && events.includes( 'autoRaise' ) );

}

// ---- 6. Perfect Strike (<=0.55s window), Hot Streak bonus, and Foghorn whale/gull echo
{

	const toasts = [];
	const state = new GameState( null );
	const game = Object.assign( Object.create( Game.prototype ), {
		state,
		app: {
			settings: { timeOfDay: 14 },
			terrainData: { heightAt: () => - 3, coastDistance: () => ( { d: 40 } ) },
			audio: { chime: () => {}, boatHorn: () => true, hornEcho: () => {}, fishSplash: () => {}, fishFlop: () => {}, lineSnap: () => {} },
			boatCtl: { position: new Vector3( 0, 0, 120 ) },
			whale: { ready: true, brain: { position: new Vector3( 40, 0, 200 ) } },
		},
		rod: { bobber: new Vector3( 55, 0, 35 ), lineOut: 10, dip: 0, hook() {}, land() {}, setState() {}, endFight() {} },
		_pier: { x: 55, zStart: - 64, zEnd: 40, width: 2.6, headWidth: 14, headDepth: 7 },
		catchStreak: 0,
		toast( m ) { toasts.push( m ); },
	} );

	// Foghorn near whale responds with 'whale'; far from whale near shore responds with 'gull'
	assert.equal( game.soundHorn(), 'whale' );
	game.app.whale.brain.position.set( 900, 0, 900 );
	assert.equal( game.soundHorn(), 'gull' );

	// Perfect strike reduces initial stamina by 15%
	game.bite = { phase: 'take', species: 'grunt', kg: 0.7, t: 2.0, takeElapsed: 0.2 };
	game.strike();
	assert.equal( game.fight.perfectStrike, true );
	const perfectStam = game.fight.stamina;

	game.bite = { phase: 'take', species: 'grunt', kg: 0.7, t: 0.8, takeElapsed: 1.2 };
	game.strike();
	assert.ok( ! game.fight.perfectStrike );
	assert.ok( perfectStam < game.fight.stamina, 'Perfect strike starts fish with less stamina' );

	// Hot streak: 3rd catch adds +8% bonus; line snap resets streak to 0
	const baseVal = state.addFish( 'grunt', 1.0, 14 ).value;
	state.inventory.length = 0;
	for ( let i = 0; i < 3; i ++ ) {

		game.fight = { species: 'grunt', kg: 1.0, surge: 0, perfectStrike: i === 2, update: () => 'caught' };
		game.updateFight( 0.016, true );

	}
	assert.equal( game.catchStreak, 3 );
	assert.ok( state.inventory[ 2 ].value > baseVal, '3-catch streak adds value bonus' );
	assert.equal( state.lastCatch.streak, 3 );
	assert.equal( state.lastCatch.perfectStrike, true );

	game.fight = { species: 'grunt', kg: 1.0, surge: 0, update: () => 'snapped' };
	game.updateFight( 0.016, true );
	assert.equal( game.catchStreak, 0, 'Snapped line resets catch streak' );

}

// ---- 7. GameHUD helm gauge, streak gauge, and drift bottle journal markup
{

	globalThis.document = globalThis.document || { activeElement: null };
	const cls = () => {

		const s = new Set();
		return { toggle( k, on ) { if ( on ) s.add( k ); else s.delete( k ); }, has: ( k ) => s.has( k ) };

	};
	const el = () => ( { classList: cls(), style: {}, textContent: '', hidden: false, value: 0, contains: () => false } );
	const state = new GameState( { getItem: () => null, setItem() {} } );
	for ( const b of DRIFT_BOTTLES ) state.collectDriftBottle( b.id );
	const hud = Object.assign( Object.create( GameHUD.prototype ), {
		game: { state },
		ui: {},
		rescue: el(), rescueTitle: el(), rescueHold: el(), rescueProgress: el(),
		fuelEl: el(), fuelBar: el(), fuelL: el(),
		sonarEl: el(), sonarD: el(), sonarDots: el(),
		helmEl: el(), helmSpd: el(), helmHdg: el(), helmTag: el(),
		streakEl: el(), streakVal: el(),
		fight: el(), bite: el(), cast: el(), castBar: el(), dot: el(),
	} );
	hud.update( { helm: { knots: 12.4, heading: 180, cruise: true, anchored: false }, streak: 5 } );
	assert.equal( hud.helmEl.classList.has( 'is-on' ), true );
	assert.equal( hud.helmSpd.textContent, '12.4 kn' );
	assert.equal( hud.helmHdg.textContent, '南 180°' );
	assert.equal( hud.helmTag.textContent, '· 巡航' );
	assert.equal( hud.streakEl.classList.has( 'is-on' ), true );
	assert.equal( hud.streakVal.textContent, '×5 +15%' );
	const markup = hud.driftBottlesMarkup();
	assert.match( markup, new RegExp( DRIFT_BOTTLE_TITLE ) );
	assert.match( markup, /8 \/ 8/ );

}

console.log( 'Creative features passed: drift bottles, sea anchor, autopilot cruise, foghorn echoes, perfect strike, hot streak, and helm HUD.' );
