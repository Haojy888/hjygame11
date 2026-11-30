import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group, Vector3 } from '../src/engine/index.js';
import { ALL_FISH_IDS, LEGENDARY_FISH_IDS } from '../src/game/FishTable.js';
import { RealFish } from '../src/game/RealFish.js';
import { GameHUD } from '../src/game/GameHUD.js';
import { GameState } from '../src/game/GameState.js';
import { NPC_NAV_NODES, NPC_ROUTINES, EVENING_BANTER, getNpcDialogue, getNpcRoutine, pickNpcBark } from '../src/game/NpcRoutine.js';
import { buildCaptainHat } from '../src/game/Vendor.js';
import { mapLocations } from '../src/game/WorldMap.js';
import { TideSystem, TIDAL_FORAGE_SITES } from '../src/game/TideSystem.js';
import { TidalForageWorld } from '../src/world/TidalForageWorld.js';
import { parseGLB as parseDebrisGLB } from '../src/world/debris/GLB.js';
import { PierBirds } from '../src/world/PierBirds.js';
import { BoatModel } from '../src/world/BoatModel.js';
import { OffshoreBoatModel } from '../src/world/OffshoreBoatModel.js';
import { defaultBoatCustomization } from '../src/game/BoatCustomization.js';
import { defaultUpgrades } from '../src/game/Gear.js';

// 1. Offshore legendary billfish GLBs + WebGPU-rendered studio portraits
const realFish = new RealFish();
assert.equal( realFish.resolved( 'not-a-fish' ), true, 'unknown species resolves immediately to fallback' );
const guideState = new GameState( { getItem: () => null, setItem() {} } );
for ( const id of LEGENDARY_FISH_IDS ) {

	assert.ok( ALL_FISH_IDS.includes( id ), `${ id } included in ALL_FISH_IDS` );
	assert.equal( realFish.resolved( id ), false, `${ id } recognized as a supported RealFish GLB species` );
	const png = readFileSync( new URL( `../public/images/fish-realistic/${ id }.png`, import.meta.url ) );
	assert.deepEqual( [ ...png.subarray( 0, 8 ) ], [ 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a ], `${ id }.png valid PNG magic` );
	assert.equal( png.readUInt32BE( 16 ), 360, `${ id }.png width = 360` );
	assert.equal( png.readUInt32BE( 20 ), 170, `${ id }.png height = 170` );
	const mockHudGuide = Object.assign( Object.create( GameHUD.prototype ), { game: { state: guideState }, fishFilter: 'legendary' } );
	assert.doesNotMatch( mockHudGuide.fishGuideMarkup(), new RegExp( `images/fish-realistic/${ id }\\.png` ), `${ id } uncaught guide keeps silhouette` );
	guideState.log[ id ] = { count: 1, bestKg: 42, bestCm: 215 };
	assert.match( mockHudGuide.fishGuideMarkup(), new RegExp( `images/fish-realistic/${ id }\\.png` ), `${ id } caught guide uses studio PNG` );

}

// 2. Third island NPC: 老船工「奥托 (Otto)」 — routine, hat geometry, evening banter, map pin, tide HUD
assert.ok( NPC_ROUTINES.otto, 'otto routine registered' );
for ( const phase of [ 'morning', 'setup', 'day', 'dusk', 'evening', 'night', 'storm' ] ) {

	const slot = NPC_ROUTINES.otto[ phase ];
	assert.ok( slot, `otto has ${ phase } slot` );
	assert.ok( NPC_NAV_NODES[ slot.node ], `otto ${ phase } node ${ slot.node } exists` );
	assert.ok( Array.isArray( slot.greetings ) && slot.greetings.length >= 2, `otto ${ phase } has greeting lines` );
	assert.ok( Array.isArray( slot.barks ) && slot.barks.length >= 2, `otto ${ phase } has bark lines` );

}
assert.equal( getNpcRoutine( 'otto', { hour: 6.5 } ).node, 'beach_east', 'otto patrols east shore flats in morning' );
assert.equal( getNpcRoutine( 'otto', { hour: 10.0 } ).node, 'plaza_s', 'otto mends nets in plaza during setup' );
assert.equal( getNpcRoutine( 'otto', { hour: 12.0 } ).node, 'pier_entry', 'otto keeps watch at pier entry midday' );
assert.equal( getNpcRoutine( 'otto', { hour: 18.5 } ).node, 'pier_head_w', 'otto gazes at lighthouse from pier west head at dusk' );
assert.equal( getNpcRoutine( 'otto', { hour: 20.5 } ).node, 'plaza_s', 'otto joins Joe at village plaza in evening' );
assert.equal( getNpcRoutine( 'otto', { hour: 12.0, thunderstorm: true } ).node, 'plaza_s', 'otto shelters during storm' );
assert.equal( pickNpcBark( 'otto', { hour: 12.0 }, 0 ).speaker, '奥托' );
assert.ok( EVENING_BANTER.length >= 3, 'Joe & Otto have evening banter pairs' );
for ( const pair of EVENING_BANTER ) {

	assert.equal( pair.length, 2 );
	assert.ok( pair.some( ( p ) => p.speaker === '乔' ) && pair.some( ( p ) => p.speaker === '奥托' ) );
	assert.ok( pair[ 0 ].line.length > 6 && pair[ 1 ].line.length > 6 );

}
const lowTideDlg = getNpcDialogue( 'otto', { hour: 12.0, tide: - 0.35 } );
assert.match( lowTideDlg.line, /退潮|礁盘|赶海/, 'otto gives low-tide foraging guidance when tide is out' );
const walkingDlg = getNpcDialogue( 'otto', { hour: 12.0, walking: true } );
assert.match( walkingDlg.activity, /正前往/, 'otto has walking dialogue' );

const hatGeo = buildCaptainHat();
assert.ok( hatGeo.attributes.position.count > 40, 'Sou\'wester fisherman hat has valid vertices' );
assert.ok( hatGeo.attributes.normal && hatGeo.attributes.color, 'hat has normals & linear colors' );
for ( const v of hatGeo.attributes.position.array ) assert.ok( Number.isFinite( v ), 'hat positions finite' );

const state = new GameState( { getItem: () => null, setItem() {} } );
const tideSystem = new TideSystem( - 0.45 );
tideSystem.step( 0.05, { hour: 18.0, day: 0 } ); // low tide
const fakeGame = {
	state,
	tideSystem,
	hour: 18.0,
	boat: { position: new Vector3( 64, 0, 36 ) },
	market: { vendor: { home: new Vector3( 49.3, 0, 26.8 ), position: new Vector3( 49.3, 0, 26.8 ) } },
	chandlery: { vendor: { home: new Vector3( 62.6, 0, 14.3 ), position: new Vector3( 62.6, 0, 14.3 ) } },
	harborElder: { name: '奥托 · 老船工', home: new Vector3( 55.0, 0, - 60.0 ), position: new Vector3( 50.5, 2.3, 36.5 ), getDialogue: ( ctx ) => getNpcDialogue( 'otto', ctx ) },
	app: { player: { position: new Vector3( 50, 0, 20 ), mode: 'walk' }, terrainData: { heightAt: () => - 0.15 }, weather: {} },
	campaign: { current() { return null; } },
	bounties: null,
	story: null,
	seaJournal: null,
	expedition: null,
	voyage: null,
	restoration: null,
	secrets: null,
	survey: null,
	bottles: null,
	lighthouse: null,
};
const locs = mapLocations( fakeGame );
const ottoPin = locs.find( l => l.id === 'otto' );
assert.ok( ottoPin, 'WorldMap lists harbor elder Otto' );
assert.equal( ottoPin.icon, '奥' );
assert.equal( ottoPin.x, 50.5 );
assert.equal( ottoPin.z, 36.5 );

const hudPanel = { innerHTML: '', querySelector() { return { onclick: null }; } };
const mockHud = Object.assign( Object.create( GameHUD.prototype ), { game: fakeGame, stand: hudPanel, vendor: fakeGame.harborElder } );
mockHud.renderElder();
assert.match( hudPanel.innerHTML, /奥托 · 老船工/, 'Elder panel renders header' );
assert.match( hudPanel.innerHTML, /月球潮汐预报/, 'Elder panel renders tide forecast section' );
for ( const site of TIDAL_FORAGE_SITES ) {

	assert.ok( hudPanel.innerHTML.includes( site.name ), `Elder panel lists forage site ${ site.name }` );

}

// 3. Upgraded TidalForageWorld: real scanned lambis_shell.glb parses cleanly + exposed crabs animate at low tide & hide at high tide
const shellBytes = readFileSync( new URL( '../public/models/debris/lambis_shell.glb', import.meta.url ) );
const parsedShell = parseDebrisGLB( shellBytes.buffer.slice( shellBytes.byteOffset, shellBytes.byteOffset + shellBytes.byteLength ) );
assert.ok( parsedShell.meshes.length >= 1 && parsedShell.meshes[ 0 ].geometry.attributes.position.count > 50, 'lambis_shell.glb parses via debris GLB loader' );

const scene = new Group();
const forageWorld = new TidalForageWorld( { scene, terrain: { heightAt: () => - 0.15 } } );
assert.equal( forageWorld.entries.length, TIDAL_FORAGE_SITES.length );
forageWorld.update( 0.5, 0.55 );
assert.ok( forageWorld.entries.every( e => ! e.exposed && ! e.crab.visible && ! e.shimmer.visible ), 'flats & shore crabs hide at high tide' );
forageWorld.update( 0.5, - 0.55 );
const exposed = forageWorld.entries.filter( e => e.exposed );
assert.equal( exposed.length, TIDAL_FORAGE_SITES.length, 'all 5 tidal flats expose at low tide (-0.55 m)' );
for ( const e of exposed ) assert.equal( e.crab.visible, true, 'shore crab appears when flat is exposed' );
const crabStart = exposed[ 0 ].crab.position.clone();
forageWorld.update( 2.2, - 0.55 );
assert.ok( exposed[ 0 ].crab.position.distanceTo( crabStart ) > 0.02, 'shore crab scuttles laterally along exposed flat' );

// 4. PierBirds: 4 perched seagulls flush on approach or foghorn and return to posts
const birdScene = new Group();
const pierBirds = new PierBirds( { scene: birdScene } );
assert.equal( pierBirds.birds.length, 4 );
assert.ok( pierBirds.birds.every( b => b.state === 'perched' ), 'all pier gulls start perched' );
pierBirds.update( 0.1, 0.2, new Vector3( 0, 0, 0 ) );
assert.ok( pierBirds.birds.every( b => b.state === 'perched' ), 'distant player leaves gulls perched' );
const firstPost = pierBirds.birds[ 0 ].home.clone();
pierBirds.update( 0.1, 0.3, firstPost.clone().add( new Vector3( 1.2, 0, 0 ) ) );
assert.equal( pierBirds.birds[ 0 ].state, 'flying', 'approaching player flushes nearby pier gull' );
for ( let i = 0; i < 12; i ++ ) pierBirds.update( 0.1, 0.4 + i * 0.1, new Vector3( 0, 0, 0 ) );
assert.ok( pierBirds.birds[ 0 ].root.position.y > firstPost.y + 1.0, 'flushed gull climbs into harbor flight' );
pierBirds.spookAll();
assert.ok( pierBirds.birds.every( b => b.state === 'flying' ), 'foghorn spookAll flushes remaining gulls' );
for ( let i = 0; i < 160; i ++ ) pierBirds.update( 0.1, 2.0 + i * 0.1, new Vector3( 0, 0, 0 ) );
assert.ok( pierBirds.birds.every( b => b.state === 'perched' ), 'flushed gulls circle back and land on their pier posts' );

// 5. BoatOutfitting 3D nautical fittings on BOTH coastal & offshore boats
for ( const Boat of [ BoatModel, OffshoreBoatModel ] ) {

	const model = new Boat();
	const hydroBefore = JSON.stringify( model.hydro );
	const maskBefore = model.createHullVolumeGeometry().attributes.position.array.slice();
	const cfg = defaultBoatCustomization( model.profileId );
	const upg = defaultUpgrades();
	model.applyCustomization( cfg, upg );
	const p = model.outfitting.parts;
	assert.equal( p.brassHorn.visible, true, `${ model.profileId }: permanent brass foghorn & tide clock visible` );
	for ( const k of [ 'fishFinder', 'fishFinderGlow', 'deckLights', 'deckLightsGlow', 'fishHold' ] ) {

		assert.ok( p[ k ], `${ model.profileId }: ${ k } mesh built` );
		assert.equal( p[ k ].visible, false, `${ model.profileId }: ${ k } hidden before upgrade` );
		const pos = p[ k ].geometry.attributes.position.array;
		assert.ok( pos.length > 0 && pos.every( Number.isFinite ), `${ model.profileId }: ${ k } finite geometry` );

	}
	model.applyCustomization( cfg, { ...upg, fishFinder: 1, lights: 1, hold: 1 } );
	for ( const k of [ 'fishFinder', 'fishFinderGlow', 'deckLights', 'deckLightsGlow', 'fishHold' ] ) {

		assert.equal( p[ k ].visible, true, `${ model.profileId }: ${ k } visible after upgrade` );

	}
	assert.equal( JSON.stringify( model.hydro ), hydroBefore, `${ model.profileId }: fittings preserve hydrostatics` );
	assert.deepEqual( model.createHullVolumeGeometry().attributes.position.array, maskBefore, `${ model.profileId }: fittings preserve hull volume mask` );
	model.dispose();

}

console.log( 'World 3D upgrades passed: 3 legendary billfish assets+portraits, Otto elder NPC+hat+banter+HUD, scanned tidepool shells+crabs, pier gulls, and boat 3D helm/roof/deck fittings.' );
