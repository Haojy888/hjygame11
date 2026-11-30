import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from '../src/engine/index.js';
import { StorageBuffer } from '../src/engine/gpu/Texture.js';
import { CatchMinigame, breachProfile } from '../src/game/CatchMinigame.js';
import { CatchDisplay, mouthAnchor } from '../src/game/CatchDisplay.js';
import { FishingRod } from '../src/game/FishingRod.js';
import { Game } from '../src/game/Game.js';
import { GameHUD } from '../src/game/GameHUD.js';

StorageBuffer.prototype.write = function () {};

// 1. Species breach profiles: billfish & tarpon are high-leaping tail-walkers; reef/bottom fish fight deeper
assert.equal( breachProfile( 'blueMarlin' ).kind, 'tailwalk' );
assert.ok( breachProfile( 'blueMarlin' ).height >= 2.5, 'blueMarlin leaps high' );
assert.equal( breachProfile( 'sailfish' ).kind, 'tailwalk' );
assert.equal( breachProfile( 'tarpon' ).kind, 'tailwalk' );
assert.equal( breachProfile( 'mahi' ).kind, 'leap' );
assert.equal( breachProfile( 'grouper' ).kind, 'surface_roll' );
assert.ok( breachProfile( 'blueMarlin' ).chance > breachProfile( 'grouper' ).chance * 4 );

// 2. Breach state machine lifecycle + "Bow to the Fish" (压竿泄力) reward vs aerial mashing penalty
let seed = 42;
const detRng = () => ( ( seed = ( seed * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 );

function runBreachScenario( bowInAir ) {

	seed = 777;
	const g = new CatchMinigame( { species: 'blueMarlin', kg: 34, lineKg: 78, reelSpeed: 2.2, distance: 26, rng: detRng } );
	let sawTelegraph = false, sawLaunch = false, sawSplashdown = false, sawCounter = false;
	let peakHeight = 0, peakAirTension = 0, staminaBeforeSplash = 1, staminaAfterSplash = 1;
	for ( let i = 0; i < 60 * 25 && g.state === 'fighting'; i ++ ) {

		const airborne = g.breachPhase === 'airborne';
		const reeling = airborne ? ! bowInAir : ( g.tension < 0.7 && g.surge < 0.6 );
		if ( airborne && g.breachT > 0.9 ) staminaBeforeSplash = g.stamina;
		g.update( 1 / 60, reeling );
		if ( g.event.telegraph ) sawTelegraph = true;
		if ( g.event.launch ) sawLaunch = true;
		if ( g.breachPhase === 'airborne' ) {

			peakHeight = Math.max( peakHeight, g.breachHeight );
			peakAirTension = Math.max( peakAirTension, g.tension );

		}
		if ( g.event.splashdown ) {

			sawSplashdown = true;
			staminaAfterSplash = g.stamina;

		}
		if ( g.event.counterSuccess ) {

			sawCounter = true;
			break;

		}

	}
	return { g, sawTelegraph, sawLaunch, sawSplashdown, sawCounter, peakHeight, peakAirTension, staminaBeforeSplash, staminaAfterSplash };

}

const bowed = runBreachScenario( true );
assert.equal( bowed.sawTelegraph, true, 'blueMarlin enters telegraph before leaping' );
assert.equal( bowed.sawLaunch, true, 'blueMarlin launches into airborne breach' );
assert.equal( bowed.sawSplashdown, true, 'blueMarlin splashes back down' );
assert.equal( bowed.sawCounter, true, 'releasing LMB ("松手压竿") cleanly counters the breach' );
assert.ok( bowed.peakHeight > 1.6, `blueMarlin breaches high above waves (peak=${ bowed.peakHeight.toFixed( 2 ) }m)` );
assert.equal( bowed.g.breachSaved, 1, 'counter increments breachSaved' );
assert.ok( bowed.staminaBeforeSplash - bowed.staminaAfterSplash >= 0.08, 'clean breach counter drains extra stamina on splashdown' );

const mashed = runBreachScenario( false );
assert.equal( mashed.sawLaunch, true, 'mashing scenario also breaches' );
assert.equal( mashed.sawCounter, false, 'holding LMB through aerial head-shakes does not count as bowing' );
assert.ok( mashed.peakAirTension > bowed.peakAirTension + 0.3, 'reeling through aerial head-shakes spikes line tension far higher than bowing' );

// 3. CatchDisplay 3D live fighting & breaching articulation (all 21 species including billfish)
const scene = new Group();
const display = new CatchDisplay( { scene } );
assert.ok( mouthAnchor( 'blueMarlin' )[ 2 ] < mouthAnchor( 'grunt' )[ 2 ], 'billfish hook anchor sits cleanly behind the spear tip' );
const fightStub = new CatchMinigame( { species: 'sailfish', kg: 30, lineKg: 50, reelSpeed: 2.0, distance: 16, rng: () => 0.1 } );
fightStub.breachPhase = 'airborne';
fightStub.breachT = 0.45;
fightStub.breachHeight = 2.2;
fightStub.headShake = 0.95;
fightStub.surge = 1;
const mouthPt = new Vector3( 12, 2.2, 18 );
display.showFighting( 'sailfish', 30, { mouth: mouthPt, heading: 0.7, fight: fightStub, waterY: 0, bank: 0.3 }, 0.05 );
assert.equal( display.shown, 'sailfish' );
assert.equal( display.mode, 'fighting' );
const slot = display.slot.sailfish;
const D = display.props.batch.data;
assert.ok( D[ slot * 16 + 1 ] > 1.0, 'airborne breaching sailfish instance rises cleanly above water' );
assert.ok( Math.abs( D[ slot * 16 + 9 ] ) > 0.1, 'airborne sailfish applies vigorous body-thrashing curl' );
assert.ok( D[ slot * 16 + 11 ] >= 0.8, 'airborne sailfish flares jaws open while head-shaking' );
display.hide();
assert.equal( display.shown, null );
assert.equal( display.mode, null );
assert.ok( D[ slot * 16 + 1 ] < - 1000, 'hide() parks the fighting fish below the world' );

// 4. FishingRod 3D fishMouth tracking, skyward line attachment, bow dip & tension lineVibe
const rodScene = new Group();
const cam = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
cam.position.set( 0, 2.0, 0 );
cam.lookAt( 0, 1.5, 20 );
cam.updateMatrixWorld();
const query = {
	cpuValid: true,
	cpu: new Float32Array( 16 ),
	allocate: () => 0,
	setPoint() {},
};
query.cpu[ 0 ] = 0; // waterY = 0
query.cpu[ 3 ] = - 12; // seabed = -12 (depth = 12 m)
const rod = new FishingRod( { scene: rodScene, camera: cam, query, terrain: { heightAt: () => - 12 } } );
rod.equip( true );
rod.setState( 'floating' );
rod.bobber.set( 0, 0, 16 );
rod.hook();
assert.equal( rod.state, 'fighting' );

// Airborne breach: lineB rises skyward to fishMouth & bobber hides cleanly
fightStub.tension = 0.92;
fightStub.bowing = false;
for ( let i = 0; i < 30; i ++ ) rod.update( 1 / 60, { visible: true, fight: fightStub } );
assert.ok( rod.fishMouth.y > 1.8, `rod.fishMouth tracks airborne breach altitude (y=${ rod.fishMouth.y.toFixed( 2 ) }m)` );
assert.ok( rod.lineMat.uniforms.lineB.value.y > 1.8, 'fishing line endpoint leaps skyward attached to fish mouth' );
assert.equal( rod.bobberMesh.visible, false, 'bobber stays hidden during active 3D fish fight' );
assert.ok( rod.lineMat.uniforms.lineVibe.value.y > 0.005, 'taut airborne line vibrates in WGSL' );
assert.ok( rod.lineMat.uniforms.lineVibe.value.w > 0.3, 'high tension illuminates warm danger sheen on line' );

// Bowing to the fish lowers rod elevation & relaxes vibration
const tipYHard = rod.tip.y;
fightStub.bowing = true;
fightStub.tension = 0.4;
for ( let i = 0; i < 30; i ++ ) rod.update( 1 / 60, { visible: true, fight: fightStub } );
assert.ok( rod.tip.y < tipYHard - 0.15, 'bowing to a leaping fish visibly dips the rod tip downward' );

// 5. GameHUD fight bar + Game.prompt() breach alerts & altitude readout
globalThis.document ??= { activeElement: null };
const mkEl = () => ( { style: {}, classList: { toggle() {} }, className: '', textContent: '' } );
const fakeHud = Object.assign( Object.create( GameHUD.prototype ), {
	catchOpen: false, invOpen: false, standOpen: false, ui: {},
	game: { worldMap: { open: false } },
	rescue: { hidden: true, contains: () => false },
	fuelEl: mkEl(), sonarEl: mkEl(), fight: mkEl(), bite: mkEl(),
	cast: mkEl(), castFill: mkEl(), dot: mkEl(),
	fNeedle: mkEl(), fBand: mkEl(), fStam: mkEl(), fDist: mkEl(), fCall: mkEl(),
} );
fightStub.bowing = false;
fakeHud.update( { fight: fightStub, casting: false, power: 0, bite: false, aiming: true } );
assert.match( fakeHud.fCall.textContent, /空中洗鳃|松手压竿/, 'HUD warns player during aerial breach' );
assert.match( fakeHud.fDist.textContent, /跃空 \+2\.2 m/, 'HUD displays live breach altitude' );

fightStub.bowing = true;
fakeHud.update( { fight: fightStub, casting: false, power: 0, bite: false, aiming: true } );
assert.match( fakeHud.fCall.textContent, /压竿泄力中/, 'HUD confirms active bowing' );

const promptGame = Object.assign( Object.create( Game.prototype ), {
	rod: { equipped: true, state: 'fighting' },
	fight: fightStub,
	app: { player: { mode: 'deck' } },
} );
assert.equal( promptGame.prompt().key, '压竿' );
fightStub.bowing = false;
assert.equal( promptGame.prompt().key, '松手' );

// 6. Spray & foam bursts fire on launch & splashdown
const sprays = [], foams = [], splashes = [], chimes = [];
const fxGame = Object.assign( Object.create( Game.prototype ), {
	fight: new CatchMinigame( { species: 'tarpon', kg: 28, lineKg: 50, reelSpeed: 2.0, distance: 18, rng: () => 0.1 } ),
	rod: { fishMouth: new Vector3( 5, 0.5, 18 ), bobber: new Vector3( 5, 0, 18 ), waterY: 0, dip: 0, land() {}, endFight() {}, setState() {} },
	display: { hide() {} },
	state: { addFish: () => null, upgrades: { hold: 0 } },
	app: {
		spray: { emit( p, v, n ) { sprays.push( n ); } },
		whale: { water: { push( e ) { foams.push( e ); } } },
		audio: { fishSplash( p, pw ) { splashes.push( pw ); }, chime( k ) { chimes.push( k ); } },
	},
	_tmp: new Vector3(),
	toast() {},
} );
for ( let i = 0; i < 60 * 15 && fxGame.fight; i ++ ) fxGame.updateFight( 1 / 60, false, false );
assert.ok( sprays.length > 0, 'breaching fish emits ocean spray bursts' );
assert.ok( foams.length > 0, 'breaching fish stamps surface whitewater foam patches' );
assert.ok( splashes.length > 0, 'breaching fish triggers spatial splash audio' );
assert.ok( chimes.includes( 'counter' ), 'clean breach bow plays harmonic counter chime' );

console.log( 'T0 3D breach fight passed: species breach profiles, bow-to-fish counter reward, aerial mashing penalty, 3D live swimming/breaching CatchDisplay, skyward vibrating line, HUD altitude/alerts, and spray/foam bursts.' );
