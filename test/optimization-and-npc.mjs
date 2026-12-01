import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group, Mesh, Vector3, BufferGeometry, BufferAttribute, Scene } from '../src/engine/index.js';
import { Material } from '../src/engine/render/Material.js';
import { MeshRenderer } from '../src/engine/render/MeshRenderer.js';
import { parseGLB } from '../src/engine/loaders/GLTF.js';
import { decodePNG } from '../src/world/marine/WhaleTextures.js';
import { TerrainData } from '../src/world/TerrainData.js';
import { Colliders } from '../src/world/Colliders.js';
import { WORLD } from '../src/world/WorldLayout.js';
import { App } from '../src/App.js';
import { Vendor, addNpcClips } from '../src/game/Vendor.js';
import { STAND } from '../src/game/FishStand.js';
import { CHANDLERY } from '../src/game/Chandlery.js';
import {
	NPC_NAV_NODES, NPC_ROUTINES, DUSK_BANTER,
	routinePhase, getNpcRoutine, getNpcDialogue, pickNpcBark, nearestNavNode, findNavPath,
} from '../src/game/NpcRoutine.js';
import { mapLocations } from '../src/game/WorldMap.js';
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

// ---- 3. GTA-style 6-slot + storm NPC schedules, synthesized clips & GLB clip parity
assert.equal( routinePhase( 6.5 ), 'morning' );
assert.equal( routinePhase( 9.5 ), 'setup' );
assert.equal( routinePhase( 13 ), 'day' );
assert.equal( routinePhase( 18.5 ), 'dusk' );
assert.equal( routinePhase( 21.0 ), 'evening' );
assert.equal( routinePhase( 23.0 ), 'night' );
assert.equal( routinePhase( 2.0 ), 'night' );
assert.equal( routinePhase( 12, { rain: 0.5 } ), 'storm' );
assert.equal( routinePhase( 12, { thunderstorm: true } ), 'storm' );

const SYNTH_CLIPS = [ 'npc_walk', 'npc_brisk', 'npc_inspect', 'npc_smoke_rest' ];
for ( const [ npcId, file ] of [ [ 'joe', 'joe.glb' ], [ 'marta', 'marta.glb' ] ] ) {

	const bytes = readFileSync( new URL( '../public/models/characters/' + file, import.meta.url ) );
	const gltf = parseGLB( bytes.buffer.slice( bytes.byteOffset, bytes.byteOffset + bytes.byteLength ) );
	const baked = new Set( gltf.animations.map( ( a ) => a.name ) );

	// Exercise addNpcClips against the real parsed GLB skeleton nodes
	const fakeModel = {
		gltf,
		local: gltf.nodes.map( ( n ) => ( { t: n.translation || [ 0, 0, 0 ], r: n.rotation || [ 0, 0, 0, 1 ], s: n.scale || [ 1, 1, 1 ] } ) ),
		world: new Float32Array( gltf.nodes.length * 16 ).map( ( _, idx ) => ( idx % 16 === 0 || idx % 16 === 5 || idx % 16 === 10 || idx % 16 === 15 ) ? 1 : 0 ),
		clips: new Map( gltf.animations.map( ( a ) => [ a.name, { name: a.name, duration: 2, channels: [] } ] ) ),
	};
	addNpcClips( fakeModel );
	for ( const syn of SYNTH_CLIPS ) {

		assert.ok( fakeModel.clips.has( syn ), `${ npcId } must synthesize clip ${ syn }` );
		assert.ok( fakeModel.clips.get( syn ).duration > 0.5 );

	}
	assert.equal( fakeModel.clips.size, baked.size + SYNTH_CLIPS.length );

	const usedBaked = new Set( [ 'wave_01' ] );
	for ( const phase of [ 'morning', 'setup', 'day', 'dusk', 'evening', 'night', 'storm' ] ) {

		const slot = NPC_ROUTINES[ npcId ][ phase ];
		assert.ok( slot && slot.activity.length > 0 && NPC_NAV_NODES[ slot.node ] );
		assert.ok( fakeModel.clips.has( slot.walkClip ), `${ npcId } ${ phase } walkClip exists` );
		for ( const clip of [ ...slot.idleClips, ...slot.talkClips ] ) {

			assert.ok( fakeModel.clips.has( clip ), `${ npcId } ${ phase } clip ${ clip } must exist in baked+synth set` );
			if ( baked.has( clip ) ) usedBaked.add( clip );

		}

	}
	assert.equal( usedBaked.size, baked.size, `${ npcId } schedule + wave uses all ${ baked.size } baked clips` );

}

// ---- 4. Waypoint graph connectivity & ground/pier heights on real TerrainData + pier colliders
function makeHarborColliders() {

	const colliders = new Colliders();
	const P = WORLD.pier;
	colliders.addBox( new Vector3( P.x, P.deckHeight - 0.1, ( P.zStart + P.zEnd ) * 0.5 ), new Vector3( P.width * 0.5, 0.1, ( P.zEnd - P.zStart ) * 0.5 ), 0, { walkable: true, tag: 'pier' } );
	colliders.addBox( new Vector3( P.x, P.deckHeight - 0.1, P.zEnd - P.headDepth * 0.5 ), new Vector3( P.headWidth * 0.5, 0.1, P.headDepth * 0.5 ), 0, { walkable: true, tag: 'pierHead' } );
	return colliders;

}
{

	const terrain = new TerrainData();
	const colliders = makeHarborColliders();
	assert.ok( Object.keys( NPC_NAV_NODES ).length >= 20 );
	for ( const [ id, node ] of Object.entries( NPC_NAV_NODES ) ) {

		if ( node.atStall ) continue;
		const ty = terrain.heightAt( node.x, node.z );
		const cy = colliders.groundHeightAt( node.x, node.z, Math.max( ty, 0 ) + 4 );
		const y = Number.isFinite( cy ) && cy > ty ? cy : ty;
		assert.ok( y > 0.4, `Exterior nav node ${ id } sits above water (y=${ y.toFixed( 2 ) })` );

	}
	const joeToPier = findNavPath( 'joe_stall', 'pier_head_w', 'joe' );
	assert.equal( joeToPier[ 0 ], 'joe_stall' );
	assert.equal( joeToPier[ joeToPier.length - 1 ], 'pier_head_w' );
	assert.ok( joeToPier.length >= 5, 'Joe walks boardwalk -> pier path' );
	const martaToDusk = findNavPath( 'marta_stall', 'dusk_marta', 'marta' );
	assert.equal( martaToDusk[ 0 ], 'marta_stall' );
	assert.equal( martaToDusk[ martaToDusk.length - 1 ], 'dusk_marta' );
	assert.equal( nearestNavNode( 42, - 110, 'joe' ), 'plaza_c' );

}

// ---- 5. Contextual dialogue reactions, dusk banter & ambient barks
assert.equal( DUSK_BANTER.length, 3 );
const joeLegend = getNpcDialogue( 'joe', { hour: 23, hasCatch: true, hasLegendary: true } );
assert.match( joeLegend.line, /传奇/ );
assert.equal( joeLegend.phase, 'night' );
const joeWalking = getNpcDialogue( 'joe', { hour: 18, walking: true } );
assert.match( joeWalking.line, /东滩落日处/ );
const martaLowFuel = getNpcDialogue( 'marta', { hour: 10, fuelLow: true } );
assert.match( martaLowFuel.line, /油|柴油/ );
const martaStorm = getNpcDialogue( 'marta', { hour: 14, rain: 0.6, fuelLow: false } );
assert.equal( martaStorm.phase, 'storm' );
const bark = pickNpcBark( 'joe', { hour: 7 }, 0 );
assert.equal( bark.speaker, '乔' );
assert.ok( bark.line.length > 4 );

// ---- 6. Vendor multi-location walking, brisk storm shelter, clock-jump snap, empty-stall signpost & live map tracking
{

	const terrain = new TerrainData();
	const colliders = makeHarborColliders();
	const standY = terrain.heightAt( STAND.x, STAND.z );
	const joe = new Vendor( {
		id: 'joe',
		name: '乔 · 鱼贩',
		kind: 'buyer',
		position: new Vector3( STAND.x, standY + 0.06, STAND.z ),
		yaw: STAND.yaw,
		radius: 3.2,
		stall: { x: STAND.x, y: standY, z: STAND.z, yaw: STAND.yaw, fixedY: standY + 0.06, terrain, colliders },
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

	// Start in daytime at stall
	joe.update( 0.05, new Vector3( home.x + 1.5, home.y, home.z ), { hour: 17.4, rain: 0 } );
	assert.equal( joe.routine.phase, 'day' );
	assert.equal( joe.atStall, true );
	assert.equal( joe.inRange( home ), true );

	// Live clock transition 17.4 -> 17.6 (dusk): Joe starts walking to east beach with npc_walk
	for ( let i = 0; i < 45; i ++ ) joe.update( 0.1, new Vector3( home.x + 2, home.y, home.z ), { hour: 17.6, rain: 0 } );
	assert.equal( joe.routine.phase, 'dusk' );
	assert.equal( joe.walking, true, 'Live schedule change walks Joe node-by-node across waypoints' );
	assert.equal( joe.character.current, 'npc_walk', 'Walking selects synthesized npc_walk clip' );
	assert.ok( joe.position.distanceTo( home ) > 4.0, 'Joe physically walked >4 m away from stall' );
	assert.equal( joe.nearEmptyStall( home ), true, 'Empty stall detects player while Joe is away' );
	assert.equal( joe.inRange( home ), false, 'Cannot interact with Joe at an empty stall after he walked away' );

	// Sudden rain mid-walk -> briskly walks back to stall with npc_brisk
	joe.update( 0.1, new Vector3( joe.position.x + 2, joe.position.y, joe.position.z ), { hour: 17.65, rain: 0.6 } );
	assert.equal( joe.routine.phase, 'storm' );
	assert.equal( joe.character.current, 'npc_brisk', 'Rain shelter walk switches to brisk clip' );

	// Big clock slider jump (17.65 -> 7.0 morning) snaps directly to pier head
	joe.update( 0.1, new Vector3( 50.5, 2.3, 35 ), { hour: 7.0, rain: 0 } );
	assert.equal( joe.routine.phase, 'morning' );
	assert.equal( joe.walking, false, 'Large clock jump snaps directly to destination' );
	assert.ok( Math.hypot( joe.position.x - 50.5, joe.position.z - 36.5 ) < 0.2, 'Joe stands at morning pier head' );
	assert.ok( Math.abs( joe.position.y - 2.3 ) < 0.15, 'Joe stands on elevated pier deck (2.3 m)' );
	assert.equal( joe.inRange( new Vector3( 50.5, 2.3, 35.5 ) ), true, 'Player can talk/sell fish to Joe on the pier' );

	// WorldMap tracks Joe's live pier position & current landmark label
	const state = new GameState( { getItem: () => null, setItem() {} } );
	const locs = mapLocations( {
		state,
		app: { player: { position: new Vector3( 55, 2.3, 30 ) } },
		stand: { vendor: joe },
	} );
	const joePin = locs.find( ( l ) => l.id === 'joe' );
	assert.ok( Math.hypot( joePin.x - 50.5, joePin.z - 36.5 ) < 0.5, 'WorldMap pins Joe at live pier position' );
	assert.match( joePin.label, /码头西头/ );

	// Legacy stub vendor (no homePosition) still passes inRange
	const legacy = Object.assign( Object.create( Vendor.prototype ), { position: new Vector3( CHANDLERY.x, 2, CHANDLERY.z ), radius: 3 } );
	assert.equal( legacy.inRange( new Vector3( CHANDLERY.x + 1, 2, CHANDLERY.z ) ), true );
	assert.equal( legacy.inRange( new Vector3( CHANDLERY.x + 10, 2, CHANDLERY.z ) ), false );

}

// ---- 7. GameHUD routine badge, showBark subtitle, and plain-stub compatibility
{

	const makeEl = () => {

		const cls = new Set();
		return {
			innerHTML: '',
			classList: { toggle( k, on ) { if ( on ) cls.add( k ); else cls.delete( k ); }, add( k ) { cls.add( k ); }, remove( k ) { cls.delete( k ); }, has: ( k ) => cls.has( k ) },
			querySelector() { return { onclick: null, focus() {} }; },
			querySelectorAll() { return []; },
		};

	};
	const state = new GameState( { getItem: () => null, setItem() {} } );
	const game = { state, hour: 18.5, app: { weather: { rainIntensity: 0, thunderstorm: false } } };
	const hud = Object.assign( Object.create( GameHUD.prototype ), {
		game,
		stand: makeEl(),
		barkEl: makeEl(),
		vendor: new Vendor( { id: 'joe', name: '乔 · 鱼贩', kind: 'buyer', position: new Vector3(), yaw: 0 } ),
		boatView: false,
	} );
	hud.renderStand();
	assert.match( hud.stand.innerHTML, /data-npc-routine/ );
	assert.match( hud.stand.innerHTML, /黄昏日程/ );
	assert.match( hud.stand.innerHTML, /东滩落日处/ );

	hud.showBark( '乔', '夕阳把整片海都染成橘红色了。', 50 );
	assert.equal( hud.barkEl.classList.has( 'is-on' ), true );
	assert.match( hud.barkEl.innerHTML, /乔.*橘红色/ );
	hud.hideBark();
	assert.equal( hud.barkEl.classList.has( 'is-on' ), false );
	assert.equal( hud._barkTimer, null );

	// .gm-bark must clear the ~42u tall .tw-prompt pill cleanly (offset >= 52u above prompt bottom)
	const hudSrc = readFileSync( new URL( '../src/game/GameHUD.js', import.meta.url ), 'utf8' );
	const barkOffsetMatch = hudSrc.match( /\.gm-bark\s*\{[^}]*bottom:\s*calc\(max\(calc\(72 \* var\(--tw-u\)\), 13vh\) \+ calc\((\d+) \* var\(--tw-u\)\)\)/ );
	assert.ok( barkOffsetMatch && Number( barkOffsetMatch[ 1 ] ) >= 52, '.gm-bark sits cleanly above .tw-prompt without overlapping it' );

	hud.vendor = { kind: 'shop', name: '玛尔塔', greeting: '欢迎' };
	hud.renderShop();
	assert.match( hud.stand.innerHTML, /欢迎/ );
	assert.doesNotMatch( hud.stand.innerHTML, /data-npc-routine/ );

}

// ---- 8. Whale baked PNG integrity (compatible with WhaleTextures.decodePNG)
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

console.log( 'Optimization & GTA NPC routine tests passed.' );
