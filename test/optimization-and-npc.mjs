import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group, Mesh, Vector3, BufferGeometry, BufferAttribute } from '../src/engine/index.js';
import { Material } from '../src/engine/render/Material.js';
import { MeshRenderer } from '../src/engine/render/MeshRenderer.js';
import { parseGLB } from '../src/engine/loaders/GLTF.js';
import { decodePNG } from '../src/world/marine/WhaleTextures.js';
import { App } from '../src/App.js';
import { Vendor } from '../src/game/Vendor.js';
import { STAND } from '../src/game/FishStand.js';
import { CHANDLERY } from '../src/game/Chandlery.js';
import { routinePhase, getNpcRoutine, getNpcDialogue, NPC_ROUTINES } from '../src/game/NpcRoutine.js';
import { GameHUD } from '../src/game/GameHUD.js';
import { GameState } from '../src/game/GameState.js';

// ---- 1. Tiered precompile filtering on MeshRenderer
const mr = new MeshRenderer();
const scene = new Group();
const keepGroup = new Group();
const deferGroup = new Group();
const tri = new BufferGeometry();
tri.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
const mKeep = new Mesh( tri, new Material( { name: 'keep' } ) );
const mDefer = new Mesh( tri, new Material( { name: 'defer' } ) );
mDefer.visible = false;
keepGroup.add( mKeep );
deferGroup.add( mDefer );
scene.add( keepGroup, deferGroup );

mr.precompiling = true;
mr.precompileFilter = ( o ) => o !== deferGroup;
const tier1 = mr.collect( scene, { cull: false } );
assert.equal( tier1.opaque.length, 1, 'Tier-1 precompile skips deferred subtree' );
assert.equal( tier1.opaque[ 0 ].object, mKeep );

mr.precompileFilter = null;
const all = mr.collect( scene, { cull: false } );
assert.equal( all.opaque.length, 2, 'Unfiltered precompile visits hidden deferred meshes too' );
mr.precompiling = false;

// ---- 2. Deferred whale streaming & background warmup contract on App
{

	let whaleLoads = 0, reefWhale = null, prewarmed = [];
	const whaleGroup = new Group();
	const abyssGroup = new Group();
	const stormGroup = new Group();
	const appStub = Object.assign( Object.create( App.prototype ), {
		_renderStarted: true,
		precompileStats: { mode: 'essential', essential: 0, deferred: 0, whaleLoaded: false },
		whale: { group: whaleGroup, async load() { whaleLoads ++; } },
		reef: { setWhale( w ) { reefWhale = w; } },
		abyssScene: { group: abyssGroup },
		rain: { group: stormGroup },
		prewarmObject( root ) { prewarmed.push( root ); return 1; },
	} );
	const roots = appStub.deferredPrecompileRoots();
	assert.ok( roots.includes( abyssGroup ) && roots.includes( stormGroup ) && roots.includes( whaleGroup ) );
	const p1 = appStub.loadWhale();
	const p2 = appStub.loadWhale();
	assert.equal( p1, p2, 'loadWhale is idempotent' );
	await p1;
	assert.equal( whaleLoads, 1 );
	assert.equal( reefWhale, appStub.whale );
	assert.equal( appStub.precompileStats.whaleLoaded, true );
	assert.ok( prewarmed.includes( whaleGroup ), 'whale pipelines prewarm asynchronously after loading' );

}

// ---- 3. NPC daily routines, phases, and GLB clip parity
assert.equal( routinePhase( 6.5 ), 'morning' );
assert.equal( routinePhase( 13 ), 'day' );
assert.equal( routinePhase( 18.5 ), 'dusk' );
assert.equal( routinePhase( 22.5 ), 'night' );
assert.equal( routinePhase( 2.0 ), 'night' );
assert.equal( routinePhase( 12, { rain: 0.5 } ), 'storm' );
assert.equal( routinePhase( 12, { thunderstorm: true } ), 'storm' );

for ( const [ npcId, file ] of [ [ 'joe', 'joe.glb' ], [ 'marta', 'marta.glb' ] ] ) {

	const bytes = readFileSync( new URL( '../public/models/characters/' + file, import.meta.url ) );
	const gltf = parseGLB( bytes.buffer.slice( bytes.byteOffset, bytes.byteOffset + bytes.byteLength ) );
	const baked = new Set( gltf.animations.map( ( a ) => a.name ) );
	const used = new Set( [ 'wave_01' ] );
	for ( const phase of [ 'morning', 'day', 'dusk', 'night', 'storm' ] ) {

		const slot = NPC_ROUTINES[ npcId ][ phase ];
		assert.ok( slot && slot.activity.length > 0 );
		for ( const clip of [ ...slot.idleClips, ...slot.talkClips ] ) {

			assert.ok( baked.has( clip ), `${ npcId } ${ phase } clip ${ clip } must exist in ${ file }` );
			used.add( clip );

		}

	}
	assert.equal( used.size, baked.size, `${ npcId } routine + wave should utilize all ${ baked.size } baked clips` );

}

// Contextual dialogue reactions
const joeLegend = getNpcDialogue( 'joe', { hour: 22, hasCatch: true, hasLegendary: true } );
assert.match( joeLegend.line, /传奇/ );
assert.equal( joeLegend.phase, 'night' );
const martaLowFuel = getNpcDialogue( 'marta', { hour: 10, fuelLow: true } );
assert.match( martaLowFuel.line, /油|柴油/ );
const martaStorm = getNpcDialogue( 'marta', { hour: 14, rain: 0.6, fuelLow: false } );
assert.equal( martaStorm.phase, 'storm' );

// ---- 4. Vendor routine motion, clip switching, and backward-compatible inRange
{

	const terrain = { heightAt: () => 1.5 };
	const joe = new Vendor( {
		id: 'joe',
		name: '乔 · 鱼贩',
		kind: 'buyer',
		position: new Vector3( STAND.x, 1.56, STAND.z ),
		yaw: STAND.yaw,
		radius: 3.2,
		stall: { x: STAND.x, y: 1.5, z: STAND.z, yaw: STAND.yaw, fixedY: 1.56 },
	} );
	const home = joe.homePosition.clone();
	const played = [];
	joe.clips = { idle: 'idle_neutral_01', talk: 'gestic_talk_relaxed_01', greet: 'wave_01' };
	joe.character = {
		current: 'idle_neutral_01',
		clipDuration: () => 2.5,
		play( name ) { this.current = name; played.push( name ); },
		hold() {},
		update() {},
	};

	// Night shift moves Joe smoothly under the stall lantern while keeping home counter in range
	for ( let i = 0; i < 60; i ++ ) joe.update( 0.05, new Vector3( home.x + 1.5, home.y, home.z ), { hour: 22, rain: 0 } );
	assert.equal( joe.routine.phase, 'night' );
	assert.ok( joe.position.distanceTo( home ) > 0.2, 'Joe glides to his night-shift stance under the lantern' );
	assert.equal( joe.inRange( home ), true, 'Player standing at stall counter stays in interaction range' );
	assert.ok( played.includes( 'wave_01' ), 'Approaching player triggers wave greeting' );

	// Talking switches to varied talk clips
	joe.character.current = 'idle_neutral_01';
	joe.talking = true;
	joe._animTimer = 0;
	joe.update( 0.1, home, { hour: 22, rain: 0 } );
	assert.ok( joe.routine.talkClips.includes( joe.character.current ), 'Talking selects a valid routine talk clip' );

	// Legacy stub vendor (no homePosition) still passes inRange
	const legacy = Object.assign( Object.create( Vendor.prototype ), { position: new Vector3( CHANDLERY.x, 2, CHANDLERY.z ), radius: 3 } );
	assert.equal( legacy.inRange( new Vector3( CHANDLERY.x + 1, 2, CHANDLERY.z ) ), true );
	assert.equal( legacy.inRange( new Vector3( CHANDLERY.x + 10, 2, CHANDLERY.z ) ), false );

}

// ---- 5. GameHUD renders routine badge for real Vendors and stays compatible with plain stubs
{

	const makeEl = () => ( {
		innerHTML: '',
		classList: { toggle() {}, add() {}, remove() {} },
		querySelector() { return { onclick: null, focus() {} }; },
		querySelectorAll() { return []; },
	} );
	const state = new GameState( { getItem: () => null, setItem() {} } );
	const game = { state, hour: 18.5, app: { weather: { rainAmount: 0, thunderstorm: false } } };
	const hud = Object.assign( Object.create( GameHUD.prototype ), {
		game,
		stand: makeEl(),
		vendor: new Vendor( { id: 'joe', name: '乔 · 鱼贩', kind: 'buyer', position: new Vector3(), yaw: 0 } ),
		boatView: false,
	} );
	hud.renderStand();
	assert.match( hud.stand.innerHTML, /data-npc-routine/ );
	assert.match( hud.stand.innerHTML, /黄昏日程/ );

	hud.vendor = { kind: 'shop', name: '玛尔塔', greeting: '欢迎' };
	hud.renderShop();
	assert.match( hud.stand.innerHTML, /欢迎/ );
	assert.doesNotMatch( hud.stand.innerHTML, /data-npc-routine/ );

}

// ---- 6. Whale baked PNG integrity (compatible with WhaleTextures.decodePNG)
{

	const manifest = JSON.parse( readFileSync( new URL( '../public/models/whale/humpback.json', import.meta.url ), 'utf8' ) );
	for ( const key of [ 'albedo', 'height' ] ) {

		const file = readFileSync( new URL( '../public/models/whale/' + manifest.textures[ key ], import.meta.url ) );
		const img = await decodePNG( file.buffer.slice( file.byteOffset, file.byteOffset + file.byteLength ) );
		assert.equal( img.width, manifest.textures.size[ 0 ], `${ key } width matches humpback.json` );
		assert.equal( img.height, manifest.textures.size[ 1 ], `${ key } height matches humpback.json` );
		assert.equal( img.data.length, img.width * img.height * 4 );

	}

}

console.log( 'Optimization & NPC routine tests passed.' );
