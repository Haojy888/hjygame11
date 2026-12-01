// Real headless WebGPU verification for T1 Living-World systems + Poly Haven CC0 3D upgrades:
//  1. WaterRipples WGSL shader + GPU readback of expanding concentric wave-packet normals & foam
//  2. HarborTraffic 3 fishing vessels + 4th CC0 wooden sailing ship ("信风号") + 2 CC0 channel
//     beacon buoys ("东港航道灯浮", "珊瑚礁外沿灯浮"), COLREGs avoidance, foghorn reply, GPU render
//  3. DriftBottleWorld real CC0 glass bottle (drift_bottle.glb) upgrade across all 8 bottles
//  4. MarketEconomy dynamic daily/weather/tide pricing & GameState.sell() backward-compatible bonus
//  5. TrophyWall StallKit scanned timber/tin + CC0 brass lanterns + CC0 bronze whale monument +
//     CC0 standing market chalkboard + live FishProps batch mounting top 6 record/legendary catches
//  6. GameHUD market ticker / Trophy Wall panel + WorldMap markers ('榜' & '帆')
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './headless.mjs';
import { GPU } from '../src/engine/gpu/GPU.js';
import { RenderTarget } from '../src/engine/gpu/Texture.js';
import { FullscreenPass } from '../src/engine/render/FullscreenPass.js';
import { readTexture } from '../src/engine/gpu/Readback.js';
import { Scene, PerspectiveCamera, Vector3 } from '../src/engine/index.js';
import { G, setFrameCamera } from '../src/engine/render/Frame.js';
import { MeshRenderer } from '../src/engine/render/MeshRenderer.js';
import { SunShadows } from '../src/engine/render/Shadows.js';
import { waterRipples, waterRipplesModule, MAX_RIPPLES } from '../src/ocean/WaterRipples.js';
import { HarborTraffic, AI_VESSEL_ROUTES, HARBOR_BUOYS } from '../src/world/HarborTraffic.js';
import { TrophyWall, TROPHY_WALL, TROPHY_PLAQUES } from '../src/world/TrophyWall.js';
import { HarborCampfire, CAMPFIRE, SHARK_MONUMENT, PIER_LAMP, CAMPFIRE_TIME_SLOTS } from '../src/world/HarborCampfire.js';
import { DriftBottleWorld } from '../src/world/DriftBottleWorld.js';
import { PierBirds } from '../src/world/PierBirds.js';
import { TerrainData } from '../src/world/TerrainData.js';
import { Colliders } from '../src/world/Colliders.js';
import { Village } from '../src/world/Village.js';
import { Rocks } from '../src/world/Rocks.js';
import { Debris } from '../src/world/Debris.js';
import { WORLD } from '../src/world/WorldLayout.js';
import { BoatModel } from '../src/world/BoatModel.js';
import { OffshoreBoatModel } from '../src/world/OffshoreBoatModel.js';
import { BoatController } from '../src/player/BoatController.js';
import { loadGLB } from '../src/engine/loaders/GLTF.js';
import { Vendor } from '../src/game/Vendor.js';
import { defaultBoatCustomization } from '../src/game/BoatCustomization.js';
import { defaultUpgrades } from '../src/game/Gear.js';
import { NPC_NAV_NODES, NPC_NAV_GRAPH, NPC_ROUTINES } from '../src/game/NpcRoutine.js';
import { LIGHTHOUSE, COASTAL_SITES } from '../src/game/ExplorationLandmarks.js';
import { WRECK_SITE } from '../src/game/Expedition.js';
import { STATION, BUOY, RESTORATION_SITES } from '../src/game/Voyage.js';
import { SECRET_SITES } from '../src/game/Secrets.js';
import { STAND } from '../src/game/FishStand.js';
import { CHANDLERY } from '../src/game/Chandlery.js';
import { getMarketReport, marketPriceFor, marketBadgeText } from '../src/game/MarketEconomy.js';
import { GameState } from '../src/game/GameState.js';
import { GameHUD } from '../src/game/GameHUD.js';
import { mapLocations, locationGroup } from '../src/game/WorldMap.js';

// Wire headless local file & image decoders so all 6 Poly Haven CC0 .glb assets really load on GPU!
globalThis.__assetFile = ( url ) => {

	const rel = url.replace( /^\//, '' );
	const buf = readFileSync( new URL( '../public/' + rel, import.meta.url ) );
	return buf.buffer.slice( buf.byteOffset, buf.byteOffset + buf.byteLength );

};
globalThis.__assetImage = ( bytes, mime ) => {

	assert.ok( bytes && bytes.length > 32, 'embedded CC0 image has valid bytes' );
	if ( mime === 'image/jpeg' ) assert.ok( bytes[ 0 ] === 0xff && bytes[ 1 ] === 0xd8, 'valid JPEG magic header' );
	else if ( mime === 'image/png' ) assert.ok( bytes[ 0 ] === 0x89 && bytes[ 1 ] === 0x50, 'valid PNG magic header' );
	return { width: 8, height: 8, data: new Uint8Array( 8 * 8 * 4 ).fill( 180 ) };

};

await GPU.init( { headless: true } );
const errors = [];
GPU.device.addEventListener( 'uncapturederror', ( e ) => errors.push( e.error.message ) );

// ---------------------------------------------------------------------------
// 1. Real-time WaterRipples GPU WGSL verification + readback
waterRipples.clear();
waterRipples.emit( 0, 0, { amp: 0.55, speed: 3.0, life: 2.6, wavelength: 1.4, foam: 0.65 } );
for ( let s = 0; s < 6; s ++ ) waterRipples.update( 0.08 ); // ring radius ~ 1.6 m
assert.equal( waterRipples.activeCount, 1 );
assert.equal( MAX_RIPPLES, 16 );

const ripRT = new RenderTarget( 64, 64, { colors: [ 'rgba32float' ], label: 'waterRipplesTestRT' } );
const ripPass = new FullscreenPass( {
	label: 'waterRipplesEval',
	modules: [ waterRipplesModule ],
	colorFormats: [ 'rgba32float' ],
	code: /* wgsl */`
fn fragment( in: FSIn ) -> vec4f {
	let p = ( in.uv - 0.5 ) * 8.0;
	let w = waterRipples( p );
	return vec4f( w.x, w.y, w.z, 1.0 );
}`,
} );
GPU.beginFrame();
ripPass.render( { colorViews: [ ripRT.texture ] } );
GPU.submit();
await GPU.pipelinesReady();
await GPU.queue.onSubmittedWorkDone();

const ripRead = await readTexture( ripRT.texture );
const ripPixels = new Float32Array( ripRead.data );
let maxSlope = 0, maxFoam = 0;
for ( let i = 0; i < ripPixels.length; i += 4 ) {

	assert.ok( Number.isFinite( ripPixels[ i ] ) && Number.isFinite( ripPixels[ i + 1 ] ) && Number.isFinite( ripPixels[ i + 2 ] ), 'ripple outputs finite' );
	maxSlope = Math.max( maxSlope, Math.hypot( ripPixels[ i ], ripPixels[ i + 1 ] ) );
	maxFoam = Math.max( maxFoam, ripPixels[ i + 2 ] );

}
assert.ok( maxSlope > 0.04, `WaterRipples GPU wave packet produces clear normal slope (${ maxSlope.toFixed( 4 ) })` );
assert.ok( maxFoam > 0.02, `WaterRipples GPU wave packet produces crest foam (${ maxFoam.toFixed( 4 ) })` );

for ( let s = 0; s < 40; s ++ ) waterRipples.update( 0.1 );
assert.equal( waterRipples.activeCount, 0 );

// ---------------------------------------------------------------------------
// 2. HarborTraffic 4 AI vessels (incl. CC0 sailing ship) + 2 CC0 buoys + COLREGs + horn reply
const scene = new Scene();
const sprays = [], foams = [], toasts = [], hornSounds = [];
const traffic = new HarborTraffic( {
	scene,
	spray: { emit( p, v, n ) { sprays.push( n ); } },
	whaleWater: { push( e ) { foams.push( e ); } },
	onToast: ( msg ) => toasts.push( msg ),
} );
await traffic.ready;
assert.equal( traffic.vessels.length, AI_VESSEL_ROUTES.length );
assert.equal( traffic.vessels.length, 4 );
assert.equal( traffic.buoys.length, HARBOR_BUOYS.length );
assert.equal( traffic.cc0Loaded.sailingShip, true, 'CC0 sailing_ship.glb loaded for 信风号' );
assert.equal( traffic.cc0Loaded.buoys, true, 'CC0 ocean_buoy.glb loaded for harbor & reef channel buoys' );

const startPos0 = traffic.vessels[ 0 ].position.clone();
for ( let i = 0; i < 60; i ++ ) traffic.update( 1 / 30, { seaLevel: 0.1, windSpeed: 7, waveAmpMul: 1.0, cameraPos: traffic.vessels[ 0 ].position } );
const moved0 = traffic.vessels[ 0 ].position.distanceTo( startPos0 );
assert.ok( moved0 > 2.5, `AI vessel 海燕号 cruises smoothly along route (${ moved0.toFixed( 2 ) }m)` );
assert.ok( sprays.length > 0 && foams.length > 0, 'AI vessels emit bow spray and whitewater wake foam' );

const v0 = traffic.vessels[ 0 ];
const speedBefore = v0.speed;
const playerNear = v0.position.clone().add( new Vector3( Math.sin( v0.yaw ) * 16, 0, Math.cos( v0.yaw ) * 16 ) );
for ( let i = 0; i < 10; i ++ ) traffic.update( 0.05, { seaLevel: 0, playerBoatPos: playerNear, cameraPos: playerNear } );
assert.equal( v0.avoiding, true, 'AI vessel engages COLREGs avoidance near player boat' );
assert.ok( v0.speed < speedBefore, 'AI vessel slows down while steering clear of player boat' );

const replied = traffic.onPlayerHorn( playerNear );
assert.equal( replied, '海燕号', 'Nearby AI vessel 海燕号 queues foghorn reply' );
for ( let i = 0; i < 40; i ++ ) {

	traffic.update( 0.04, {
		seaLevel: 0,
		playerBoatPos: playerNear,
		cameraPos: playerNear,
		audio: { boatHorn: () => hornSounds.push( 1 ) },
	} );

}
assert.ok( hornSounds.length >= 1, 'AI vessel sounds friendly delayed foghorn reply' );
assert.ok( toasts.some( ( t ) => t.includes( '雾笛' ) ), 'AI vessel displays radio/horn greeting toast' );

const boatMarkers = traffic.mapMarkers();
assert.equal( boatMarkers.length, 4 );
assert.ok( boatMarkers.some( ( m ) => m.label.includes( '信风号' ) ), 'WorldMap tracks CC0 sailing ship 信风号' );
assert.ok( boatMarkers.every( ( m ) => m.icon === '帆' && Number.isFinite( m.x ) && Number.isFinite( m.z ) ) );

// ---------------------------------------------------------------------------
// 3. DriftBottleWorld CC0 glass bottle upgrade
const bottles = new DriftBottleWorld( { scene } );
await bottles.ready;
assert.equal( bottles.cc0Loaded, true, 'CC0 drift_bottle.glb loaded across all 8 drift bottles' );
bottles.update( 0.016, 1.5, 0.1, [], new Vector3( 0, 0, 0 ) );

// ---------------------------------------------------------------------------
// 4. Harbor Dynamic MarketEconomy & backward-compatible GameState.sell()
const clearMorning = getMarketReport( { day: 1, hour: 8, rain: false, thunderstorm: false, tidePhase: 'mid' } );
const stormMidday = getMarketReport( { day: 1, hour: 13, rain: true, thunderstorm: true, tidePhase: 'high' } );
const rainEvening = getMarketReport( { day: 2, hour: 19, rain: true, thunderstorm: false, tidePhase: 'low' } );

assert.ok( clearMorning.hot.length >= 2, 'market lists at least 2 hot species' );
assert.ok( clearMorning.surplus && clearMorning.surplus.mul < 1, 'market lists 1 surplus discount species' );
assert.ok( stormMidday.multipliers.tuna >= 1.5, 'thunderstorm spikes tuna price >= +50%' );
assert.ok( rainEvening.multipliers.redSnapper >= 1.45, 'rain spikes redSnapper price >= +45%' );
assert.ok( marketBadgeText( 'tuna', stormMidday ).includes( '+55%' ) );
assert.ok( marketPriceFor( 'tuna', 100, stormMidday ) === 155 );

const stateBase = new GameState( null );
const baseFish = stateBase.addFish( 'tuna', 8.0, 12 );
const saleBase = stateBase.sell( [ baseFish.id ] );
assert.equal( saleBase.total, baseFish.value );
assert.equal( saleBase.marketDelta, 0 );

const stateHot = new GameState( null );
const hotFish = stateHot.addFish( 'tuna', 8.0, 12 );
const saleHot = stateHot.sell( [ hotFish.id ], stormMidday.multipliers );
assert.equal( saleHot.baseTotal, hotFish.value );
assert.ok( saleHot.total > hotFish.value && saleHot.marketDelta > 0, `storm tuna sells with market bonus (+$${ saleHot.marketDelta })` );

// ---------------------------------------------------------------------------
// 5. Harbor 3D Trophy Wall + StallKit scanned shell + 3 CC0 models + 6 mounted 3D trophies
const trophyWall = new TrophyWall( {
	scene,
	terrain: { heightAt: () => 1.98 },
	colliders: { addBox() {} },
} );
await trophyWall.ready;
assert.equal( trophyWall.x, TROPHY_WALL.x );
assert.equal( trophyWall.z, TROPHY_WALL.z );
assert.equal( trophyWall.cc0Loaded.lanterns, true, 'CC0 brass_lantern.glb mounted on Trophy Wall eaves' );
assert.equal( trophyWall.cc0Loaded.whaleStatue, true, 'CC0 bronze_whale_statue.glb mounted on harbor plinth' );
assert.equal( trophyWall.cc0Loaded.chalkboard, true, 'CC0 standing_chalkboard.glb mounted beside boardwalk' );

const trophyState = new GameState( null );
trophyState.addFish( 'grunt', 0.8, 10 );
trophyState.addFish( 'yellowtail', 1.4, 10 );
trophyState.addFish( 'redSnapper', 6.5, 11 );
trophyState.addFish( 'tuna', 11.2, 12 );
trophyState.addFish( 'mahi', 14.5, 13 );
trophyState.addFish( 'tarpon', 28.0, 21 );
trophyState.addFish( 'blueMarlin', 54.0, 14 );

const mounted = trophyWall.syncFromLog( trophyState.log );
assert.equal( mounted.length, TROPHY_PLAQUES.length, 'mounts top 6 trophies onto all 6 plaques' );
assert.equal( mounted[ 0 ].species, 'blueMarlin', 'legendary catch takes #1 honor plaque' );
assert.equal( mounted[ 1 ].species, 'tarpon', 'heaviest regular catch takes #2 plaque' );
for ( const m of mounted ) {

	assert.ok( m.worldPos.y > 2.5 && m.worldPos.y < 5.0, `mounted trophy ${ m.species } sits cleanly on plaque above ground` );
	const slot = trophyWall.slotBySpecies[ m.species ];
	assert.ok( trophyWall.props.batch.data[ slot * 16 + 1 ] > 2.5, 'GPU instance buffer updated for mounted trophy' );

}
const gruntSlot = trophyWall.slotBySpecies.grunt;
assert.ok( trophyWall.props.batch.data[ gruntSlot * 16 + 1 ] < - 1000, '7th species stays parked below ground' );
assert.equal( trophyWall.inRange( new Vector3( TROPHY_WALL.x - 1.8, 2.0, TROPHY_WALL.z ) ), true );
assert.equal( trophyWall.inRange( new Vector3( 0, 2.0, 0 ) ), false );
trophyWall.updateMarketBoard( stormMidday );
assert.equal( trophyWall.marketSign.lastKey, stormMidday.key, 'diegetic market chalkboard tracks current report key' );

// 5b. Beach Fisherman Campfire + 4 more CC0 GLBs (stone_fire_pit, wooden_bench, vintage_oil_lamp, bronze_shark_statue)
const addedLights = [];
const campfire = new HarborCampfire( {
	scene,
	terrain: { heightAt: () => 1.34 },
	colliders: { addBox() {} },
	localLights: { add( l ) { addedLights.push( l ); } },
} );
await campfire.ready;
assert.equal( campfire.cc0Loaded.firePit, true, 'CC0 stone_fire_pit.glb loaded' );
assert.equal( campfire.cc0Loaded.benches, true, 'CC0 wooden_bench.glb loaded' );
assert.equal( campfire.cc0Loaded.oilLamps, true, 'CC0 vintage_oil_lamp.glb loaded' );
assert.equal( campfire.cc0Loaded.sharkStatue, true, 'CC0 bronze_shark_statue.glb loaded' );
assert.equal( addedLights.length, 2, 'Campfire and pier oil lamp register flickering LocalLights' );
assert.equal( campfire.inRange( new Vector3( CAMPFIRE.x + 1.5, 1.34, CAMPFIRE.z ) ), true );
assert.equal( campfire.inRange( new Vector3( 0, 1.34, 0 ) ), false );
assert.equal( CAMPFIRE_TIME_SLOTS.length, 4 );

// Render ALL 6 CC0 PBR .glb models + HarborTraffic + TrophyWall + DriftBottles on real WebGPU!
const cam = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
cam.position.set( TROPHY_WALL.x - 5.2, TROPHY_WALL.y + 1.8, TROPHY_WALL.z - 0.8 );
cam.lookAt( TROPHY_WALL.x, TROPHY_WALL.y + 1.4, TROPHY_WALL.z );
cam.updateMatrixWorld();
G.sunDir.value.set( 0.45, 0.72, 0.35 ).normalize();
G.sunColor.value.setRGB( 3, 2.9, 2.7 );
G.skyIrradiance.value.setRGB( 0.25, 0.35, 0.48 );
G.night.value = 0.85;

const rt = new RenderTarget( 256, 144, { colors: [ 'rgba16float', 'rgba16float', 'rgba8unorm' ], depth: 'depth32float', label: 'livingWorldRT' } );
const mr = new MeshRenderer();
const shadows = new SunShadows();
// Frame 1: Trophy Wall + lanterns + bronze whale + market chalkboard
// Frame 2: Harbor buoys + sailing ship + bottles
for ( let f = 0; f < 4; f ++ ) {

	if ( f === 2 ) {

		cam.position.set( 140, 18, 260 );
		cam.lookAt( traffic.vessels[ 3 ].position );
		cam.updateMatrixWorld();

	}
	GPU.beginFrame();
	G.dt.value = 1 / 60;
	G.time.value += 1 / 60;
	setFrameCamera( cam, 256, 144 );
	shadows.render( scene, mr, shadows.update( cam, G.sunDir.value ) );
	mr.render( scene, {
		camera: cam, kind: 'main',
		colorViews: rt.textures.map( ( t ) => t.view() ), colorFormats: rt.formats,
		clearColors: [ [ 0.05, 0.12, 0.20, 1 ], [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ] ],
		depthView: rt.depthTexture.view(), depthFormat: 'depth32float', clearDepth: 0,
	} );
	GPU.submit();

}
await GPU.pipelinesReady();
await GPU.queue.onSubmittedWorkDone();

// ---------------------------------------------------------------------------
// 6. GameHUD market ticker & Trophy Wall panel + WorldMap markers
const standEl = {
	innerHTML: '',
	classList: { add() {}, remove() {}, toggle() {} },
	querySelector() { return { onclick: null, focus() {} }; },
	querySelectorAll() { return []; },
};
const mockGame = {
	state: trophyState,
	hour: 13,
	trophyWall,
	campfire,
	mealBuff: { remaining: 600, fishName: '黑鳍金枪鱼' },
	marketReport: () => stormMidday,
	app: {
		player: { position: new Vector3( 54, 2, - 72 ) },
		weather: { rain: true, thunderstorm: true },
		harborTraffic: traffic,
	},
	sell() {},
	sellAll() {},
};
const hudStub = Object.create( GameHUD.prototype );
hudStub.game = mockGame;
hudStub.stand = standEl;
hudStub.vendor = { name: '乔 · 鱼贩', kind: 'buyer' };
hudStub.renderStand();
assert.ok( standEl.innerHTML.includes( '今日港口鱼市行情' ), 'Joe stand shows live harbor market ticker' );
assert.ok( standEl.innerHTML.includes( '+55%' ), 'Joe stand shows live storm hot badge' );

hudStub.vendor = { name: '港口鱼王标本墙', kind: 'trophy' };
hudStub.renderTrophyWall();
assert.ok( standEl.innerHTML.includes( '大西洋蓝枪鱼' ), 'Trophy wall HUD lists mounted legendary #1 trophy' );
assert.ok( standEl.innerHTML.includes( '54.00 kg' ), 'Trophy wall HUD displays personal record weight' );

hudStub.vendor = { name: '海滩渔夫篝火营地', kind: 'campfire' };
hudStub.renderCampfire();
assert.ok( standEl.innerHTML.includes( '黎明早潮' ) && standEl.innerHTML.includes( '深夜蓝眼泪' ), 'Campfire HUD lists all time-advance slots' );
assert.ok( standEl.innerHTML.includes( '暖胃海风' ), 'Campfire HUD displays active grilled-fish buff' );

const locs = mapLocations( mockGame );
const twMarker = locs.find( ( l ) => l.id === 'trophyWall' );
assert.ok( twMarker && twMarker.icon === '榜', 'WorldMap exposes Trophy Wall marker 榜' );
assert.equal( locationGroup( twMarker ), 'harbor' );
const cfMarker = locs.find( ( l ) => l.id === 'campfire' );
assert.ok( cfMarker && cfMarker.icon === '火', 'WorldMap exposes Campfire marker 火' );
assert.equal( locationGroup( cfMarker ), 'harbor' );
const sailMarkers = locs.filter( ( l ) => l.icon === '帆' );
assert.equal( sailMarkers.length, 4, 'WorldMap tracks all 4 autonomous AI vessels 帆' );
assert.equal( locationGroup( sailMarkers[ 0 ] ), 'explore' );

// ---------------------------------------------------------------------------
// 7. Full-World Anti-Clipping & Grounding Regression Suite (real Village + Rocks + Debris + Boats + NPCs)
const worldScene = new Scene();
const td = new TerrainData();
td.data = td;
td.gpu = { module: { code: '' }, sunModulationModule: { code: '' } };
const worldColliders = new Colliders();
const village = new Village( { scene: worldScene, terrain: td, colliders: worldColliders } );
const rocks = new Rocks( { scene: worldScene, terrain: td, colliders: worldColliders, village } );
new Debris( { scene: worldScene, terrain: td, village, vegetation: null, rocks, colliders: worldColliders } );
// Register FishStand & Chandlery solid boxes matching runtime stalls
worldColliders.addBox( new Vector3( STAND.x, td.heightAt( STAND.x, STAND.z ) + 1.2, STAND.z ), new Vector3( 1.45, 1.2, 0.95 ), STAND.yaw, { tag: 'fishStand' } );
worldColliders.addBox( new Vector3( CHANDLERY.x, td.heightAt( CHANDLERY.x, CHANDLERY.z ) + 0.45, CHANDLERY.z ), new Vector3( 1.0, 0.45, 0.4 ), CHANDLERY.yaw, { tag: 'chandlery' } );

const obbDist2D = ( bx, px, pz ) => {

	const dx = px - bx.center.x, dz = pz - bx.center.z;
	const lx = Math.abs( dx * bx.cos - dz * bx.sin );
	const lz = Math.abs( dx * bx.sin + dz * bx.cos );
	const ox = Math.max( 0, lx - bx.half.x ), oz = Math.max( 0, lz - bx.half.z );
	return ( ox > 0 || oz > 0 ) ? Math.hypot( ox, oz ) : - Math.min( bx.half.x - lx, bx.half.z - lz );

};
const minWorldClear = ( x, z, r = 0, ignoreTags = [], includeWalkable = false ) => {

	let minCl = Infinity, worst = '';
	for ( const cy of worldColliders.cylinders ) {

		if ( cy.yMax < 0.1 || ignoreTags.includes( cy.tag ) ) continue;
		const cl = Math.hypot( x - cy.x, z - cy.z ) - cy.radius - r;
		if ( cl < minCl ) { minCl = cl; worst = `CYL:${ cy.tag }(${ cy.x.toFixed( 1 ) },${ cy.z.toFixed( 1 ) })`; }

	}
	for ( const bx of worldColliders.boxes ) {

		if ( ignoreTags.includes( bx.tag ) ) continue;
		if ( ! includeWalkable && ( bx.walkable || ! bx.solid ) ) continue;
		const cl = obbDist2D( bx, x, z ) - r;
		if ( cl < minCl ) { minCl = cl; worst = `BOX:${ bx.tag }(${ bx.center.x.toFixed( 1 ) },${ bx.center.z.toFixed( 1 ) })`; }

	}
	return { minCl, worst };

};

// 7a. Harbor landmarks clear of EVERY village building, stair, porch, post, rack, crate, rock & 61 driftwood logs
const twC = Math.cos( TROPHY_WALL.yaw ), twS = Math.sin( TROPHY_WALL.yaw );
const twToW = ( lx, lz ) => ( { x: TROPHY_WALL.x + lx * twC + lz * twS, z: TROPHY_WALL.z - lx * twS + lz * twC } );
const cfC = Math.cos( CAMPFIRE.yaw ), cfS = Math.sin( CAMPFIRE.yaw );
const cfToW = ( lx, lz ) => ( { x: CAMPFIRE.x + lx * cfC + lz * cfS, z: CAMPFIRE.z - lx * cfS + lz * cfC } );
const landmarkChecks = [
	{ name: 'TrophyWall', x: TROPHY_WALL.x, z: TROPHY_WALL.z, r: 0.9, minReq: 1.4, ignore: [ 'boardwalk' ] },
	{ name: 'WhaleMonument', ...twToW( 2.72, 0.15 ), r: 0.72, minReq: 1.3, ignore: [ 'boardwalk' ] },
	{ name: 'MarketBoard', ...twToW( - 2.18, 0.48 ), r: 0.45, minReq: 1.2, ignore: [ 'boardwalk' ] },
	{ name: 'CampfirePit', x: CAMPFIRE.x, z: CAMPFIRE.z, r: 0.90, minReq: 2.0, ignore: [] },
	{ name: 'CampBench1', ...cfToW( - 1.95, - 0.85 ), r: 0.65, minReq: 2.0, ignore: [] },
	{ name: 'CampBench2', ...cfToW( 1.55, - 1.55 ), r: 0.65, minReq: 2.0, ignore: [] },
	{ name: 'CampLampPost', ...cfToW( - 0.18, - 1.85 ), r: 0.25, minReq: 2.0, ignore: [] },
	{ name: 'SharkMonument', x: SHARK_MONUMENT.x, z: SHARK_MONUMENT.z, r: 0.72, minReq: 2.5, ignore: [] },
];
for ( const lm of landmarkChecks ) {

	const res = minWorldClear( lm.x, lm.z, lm.r, [ 'pierDeck', ...lm.ignore ], true );
	assert.ok( res.minCl >= lm.minReq, `${ lm.name } clear of all village/stair/rock/driftwood obstacles (got ${ res.minCl.toFixed( 2 ) }m vs ${ res.worst })` );

}

// 7b. Pier-head oil lamp sits flush on barrel lid (y = 3.13) and well clear of lobster traps & crates
assert.equal( PIER_LAMP.y, 3.13, 'PIER_LAMP rests flush on west pier-head barrel lid (DK 2.30 + 0.83)' );
const pierLampClear = minWorldClear( PIER_LAMP.x, PIER_LAMP.z, 0.1, [ 'barrel', 'pierCap', 'pierRail' ] );
assert.ok( pierLampClear.minCl >= 0.85, `PIER_LAMP clear of pier traps/crates/piles (got ${ pierLampClear.minCl.toFixed( 2 ) }m vs ${ pierLampClear.worst })` );

// 7c. All 4 PierBirds perch directly on built village_wood pier handrails (within 5 mm!)
const pierBirds = new PierBirds( { scene: worldScene } );
const woodMesh = village.meshes.find( ( m ) => m.name === 'village_wood' );
const woodPos = woodMesh.geometry.attributes.position;
for ( const b of pierBirds.birds ) {

	let railTopY = - Infinity;
	for ( let i = 0; i < woodPos.count; i ++ ) {

		const vx = woodPos.getX( i ), vy = woodPos.getY( i ), vz = woodPos.getZ( i );
		if ( Math.abs( vx - b.home.x ) < 0.14 && Math.abs( vz - b.home.z ) < 1.6 && vy > 2.8 && vy < 3.6 && vy > railTopY ) railTopY = vy;

	}
	assert.ok( Math.abs( b.home.y - railTopY ) < 0.006, `PierGull at (${ b.home.x }, ${ b.home.z }) sits flush on handrail (y=${ b.home.y.toFixed( 3 ) } vs rail=${ railTopY.toFixed( 3 ) })` );

}

// 7d. All 4 AI vessel routes clear ALL offshore rocks, buoys, Lighthouse, Station, Wreck, coastal/diving sites & shallow seabed
const offshoreRocks = worldColliders.cylinders.filter( ( c ) => c.tag === 'rock' && c.z > 10 );
const seaObstacles = [
	...offshoreRocks.map( ( rk ) => ( { name: `rock(${ rk.x.toFixed( 0 ) },${ rk.z.toFixed( 0 ) })`, x: rk.x, z: rk.z, r: rk.radius } ) ),
	...HARBOR_BUOYS.map( ( b ) => ( { name: `buoy:${ b.id }`, x: b.x, z: b.z, r: 2.5 } ) ),
	...[ [ - 155, 185 ], [ - 182, 218 ], [ 76, 193 ], [ 152, 290 ] ].map( ( [ x, z ], i ) => ( { name: `expBuoy:${ i + 1 }`, x, z, r: 2.5 } ) ),
	{ name: 'StationBuoy', x: BUOY.x, z: BUOY.z, r: 4 },
	...Object.values( COASTAL_SITES || {} ).filter( ( s ) => Number.isFinite( s.x ) ).map( ( s ) => ( { name: `coastal:${ s.name }`, x: s.x, z: s.z, r: 10 } ) ),
	...SECRET_SITES.filter( ( s ) => s.z > 20 ).map( ( s ) => ( { name: `secret:${ s.id }`, x: s.x, z: s.z, r: 12 } ) ),
	...RESTORATION_SITES.map( ( s ) => ( { name: `restore:${ s.id }`, x: s.x, z: s.z, r: 8 } ) ),
	{ name: 'Lighthouse', x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 24 },
	{ name: 'Station', x: STATION.x, z: STATION.z, r: 24 },
	{ name: 'PierHead', x: WORLD.pier.x, z: 36.5, r: 15 },
	{ name: 'BoatDock', x: WORLD.boatDock.position.x, z: WORLD.boatDock.position.z, r: 12 },
	{ name: 'WreckSite', x: WRECK_SITE.x, z: WRECK_SITE.z, r: 20 },
];
for ( const rt of AI_VESSEL_ROUTES ) {

	const hullR = rt.cc0Model ? 10.0 : ( rt.scale > 1.1 ? 6.0 : 4.5 );
	for ( let i = 0; i < rt.waypoints.length; i ++ ) {

		const a = rt.waypoints[ i ], b = rt.waypoints[ ( i + 1 ) % rt.waypoints.length ];
		const steps = Math.max( 10, Math.ceil( Math.hypot( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ) / 2 ) );
		for ( let s = 0; s <= steps; s ++ ) {

			const x = a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * ( s / steps ), z = a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * ( s / steps );
			const lowTideDepth = - 0.55 - td.heightAt( x, z );
			assert.ok( lowTideDepth >= 4.5, `AI route ${ rt.id } stays in deep water at (${ x.toFixed( 0 ) },${ z.toFixed( 0 ) }) (depth=${ lowTideDepth.toFixed( 2 ) }m)` );
			for ( const ob of seaObstacles ) {

				const cl = Math.hypot( x - ob.x, z - ob.z ) - ob.r - hullR;
				assert.ok( cl >= 12.0, `AI route ${ rt.id } clears ${ ob.name } (cl=${ cl.toFixed( 1 ) }m)` );

			}

		}

	}

}
// Vessel-to-vessel COLREGs starboard avoidance engages when two AI boats approach < 26 m
const shipAvoidTest = new HarborTraffic( { scene: new Scene() } );
shipAvoidTest.vessels[ 1 ].position.copy( shipAvoidTest.vessels[ 0 ].position ).add( new Vector3( 14, 0, 8 ) );
shipAvoidTest.update( 0.05, { seaLevel: 0 } );
assert.equal( shipAvoidTest.vessels[ 0 ].avoiding, true, 'AI vessel engages vessel-to-vessel COLREGs avoidance near another AI vessel' );
assert.equal( shipAvoidTest.vessels[ 1 ].avoiding, true, 'Both approaching AI vessels steer clear of each other' );

// 7e. All exterior NPC pedestrian edges clear every village obstacle & new harbor landmark
worldColliders.addBox( new Vector3( TROPHY_WALL.x, 3, TROPHY_WALL.z ), new Vector3( 1.68, 1.32, 0.42 ), TROPHY_WALL.yaw, { tag: 'trophyWall' } );
const whaleW = twToW( 2.72, 0.15 );
worldColliders.addBox( new Vector3( whaleW.x, 3, whaleW.z ), new Vector3( 0.65, 0.85, 0.78 ), TROPHY_WALL.yaw + 0.25, { tag: 'harborWhaleMonument' } );
const boardW = twToW( - 2.18, 0.48 );
worldColliders.addBox( new Vector3( boardW.x, 3, boardW.z ), new Vector3( 0.48, 0.65, 0.42 ), TROPHY_WALL.yaw + 0.32, { tag: 'harborMarketBoard' } );
worldColliders.addBox( new Vector3( CAMPFIRE.x, 2, CAMPFIRE.z ), new Vector3( 0.85, 0.35, 0.85 ), CAMPFIRE.yaw, { tag: 'campfirePit' } );
worldColliders.addBox( new Vector3( SHARK_MONUMENT.x, 2, SHARK_MONUMENT.z ), new Vector3( 0.60, 0.80, 0.68 ), SHARK_MONUMENT.yaw, { tag: 'harborSharkMonument' } );
const checkedEdges = new Set();
for ( const [ a, nbrs ] of Object.entries( NPC_NAV_GRAPH ) ) {

	for ( const b of nbrs ) {

		const key = [ a, b ].sort().join( '--' );
		if ( checkedEdges.has( key ) ) continue;
		checkedEdges.add( key );
		if ( NPC_NAV_NODES[ a ].atStall || NPC_NAV_NODES[ b ].atStall ) continue;
		const A = NPC_NAV_NODES[ a ], B = NPC_NAV_NODES[ b ];
		const steps = Math.max( 10, Math.ceil( Math.hypot( B.x - A.x, B.z - A.z ) / 0.35 ) );
		for ( let s = 0; s <= steps; s ++ ) {

			const x = A.x + ( B.x - A.x ) * ( s / steps ), z = A.z + ( B.z - A.z ) * ( s / steps );
			const cl = minWorldClear( x, z, 0, [ 'pile', 'pierRail', 'pierCap', 'pierArch' ] );
			assert.ok( cl.minCl >= 0.48, `NPC edge ${ a }->${ b } clears ${ cl.worst } (got ${ cl.minCl.toFixed( 2 ) }m)` );

		}

	}

}

// 7f. BoatOutfitting fishHold cooler clears ALL deck traps, baitBarrel, hauler, baitTote & coiled pot warp on BOTH hulls
for ( const BoatCls of [ BoatModel, OffshoreBoatModel ] ) {

	const boat = new BoatCls();
	boat.applyCustomization( defaultBoatCustomization( boat.profileId ), { ...defaultUpgrades(), hold: 1 } );
	const holdGeo = boat.outfitting.parts.fishHold.geometry;
	holdGeo.computeBoundingBox();
	const hb = holdGeo.boundingBox;
	const sx = boat.visualScale?.x ?? 1, sz = boat.visualScale?.z ?? 1;
	const deckObstacles = [
		...boat.colliders.filter( ( c ) => ! [ 'deck', 'roof', 'bulwark', 'transom', 'houseWall' ].includes( c.tag ) ),
		// Non-collided visual deck gear (DeckGear.js bait tote & yellow pot warp coil)
		{ tag: 'baitTote', center: new Vector3( - 0.72 * sx, 0.53, - 1.45 * sz ), half: new Vector3( 0.30 * sx, 0.18, 0.19 * sz ) },
		{ tag: 'potWarpCoil', center: new Vector3( - 0.50 * sx, 0.42, - 2.15 * sz ), half: new Vector3( 0.22 * sx, 0.08, 0.22 * sz ) },
	];
	for ( const c of deckObstacles ) {

		const ox = Math.min( hb.max.x, c.center.x + c.half.x ) - Math.max( hb.min.x, c.center.x - c.half.x );
		const oy = Math.min( hb.max.y, c.center.y + c.half.y ) - Math.max( hb.min.y, c.center.y - c.half.y );
		const oz = Math.min( hb.max.z, c.center.z + c.half.z ) - Math.max( hb.min.z, c.center.z - c.half.z );
		const touching = ox > - 0.06 && oy > - 0.05 && oz > - 0.06;
		assert.equal( touching, false, `${ boat.profileId } fishHold clears deck ${ c.tag } with >= 6 cm margin (ox=${ ox.toFixed( 3 ) }, oz=${ oz.toFixed( 3 ) })` );

	}
	boat.dispose();

}

// 7g. Otto stands cleanly OFF the pier/boardwalk walkway (clear of all obstacles), Vendor hides stick fallback during GLB load, and loadGLB deduplicates concurrent fetches
for ( const [ slotName, routine, minAxisDist, axisX ] of [
	[ 'otto.day', NPC_ROUTINES.otto.day, 2.5, WORLD.pier.x ],
	[ 'otto.night', NPC_ROUTINES.otto.night, 2.0, 54.6 ],
] ) {

	const base = NPC_NAV_NODES[ routine.node ];
	const off = routine.standOffset || [ 0, 0 ];
	const wx = base.x + off[ 0 ], wz = base.z + off[ 1 ];
	assert.ok( Math.abs( wx - axisX ) >= minAxisDist, `${ slotName } stands well off walkway centerline (x=${ wx.toFixed( 1 ) } vs axis=${ axisX })` );
	const cl = minWorldClear( wx, wz, 0.4, [ 'pierDeck' ], true );
	assert.ok( cl.minCl >= 1.2, `${ slotName } clear of all harbor/village/driftwood obstacles (got ${ cl.minCl.toFixed( 2 ) }m vs ${ cl.worst })` );

}
{

	const prevAssetFile = globalThis.__assetFile;
	const prevFetch = globalThis.fetch;
	try {

		delete globalThis.__assetFile;
		const sampleBuf = readFileSync( new URL( '../public/models/harbor-cc0/ocean_buoy.glb', import.meta.url ) );
		const ab = sampleBuf.buffer.slice( sampleBuf.byteOffset, sampleBuf.byteOffset + sampleBuf.byteLength );
		let fetchCount = 0;
		globalThis.fetch = async () => {

			fetchCount ++;
			return { ok: true, status: 200, arrayBuffer: async () => ab.slice( 0 ) };

		};
		const [ g1, g2, g3 ] = await Promise.all( [
			loadGLB( '/models/cc0/ocean_buoy.glb?dedupTest=1' ),
			loadGLB( '/models/cc0/ocean_buoy.glb?dedupTest=1' ),
			loadGLB( '/models/cc0/ocean_buoy.glb?dedupTest=1' ),
		] );
		assert.equal( fetchCount, 1, 'loadGLB deduplicates 3 concurrent requests for the same URL into 1 fetch' );
		assert.ok( g1.json && g2.json && g3.json, 'all deduplicated callers receive parsed GLB output' );

		// Vendor with character config keeps blocky procedural figure hidden while loading
		let resolveChar;
		globalThis.fetch = () => new Promise( ( r ) => { resolveChar = r; } );
		const dummyVendor = new Vendor( {
			id: 'otto-test',
			name: '测试船工',
			position: new Vector3( 51.6, 1.6, - 64.8 ),
			character: { url: '/models/characters/joe.glb?pendingTest=1', idle: 'idle', talk: 'talk', greet: 'greet' },
		} );
		assert.equal( dummyVendor.figure.visible, false, 'Vendor hides procedural stick-figure fallback while Rocketbox GLB is loading' );
		resolveChar( { ok: true, status: 200, arrayBuffer: async () => ab.slice( 0 ) } );

	} finally {

		globalThis.__assetFile = prevAssetFile;
		globalThis.fetch = prevFetch;

	}

}

// 7h. Physical 120 Hz marine collision: full-speed player boat CANNOT pass through AI ships (海燕号 / 信风号) or channel buoys,
//     approaching AI vessels brake short of an anchored player boat, and swimming capsules are physically blocked!
{

	const seaColliders = new Colliders();
	const seaTraffic = new HarborTraffic( { scene: new Scene(), colliders: seaColliders } );
	assert.equal( seaColliders.boxes.filter( ( b ) => b.tag === 'aiVessel' ).length, 4, 'all 4 AI vessels register dynamic oriented box colliders' );
	assert.equal( seaColliders.cylinders.filter( ( c ) => c.tag === 'channelBuoy' ).length, 2, 'both harbor channel buoys register solid cylinder colliders' );

	const makeFlatQuery = () => {

		const q = {
			count: 1, cpuValid: true, version: 1, resultTime: 0, latency: 0.016,
			points: new Float32Array( 256 ), cpu: new Float32Array( 256 ), resultInputs: new Float32Array( 256 ),
			allocate( _n, count ) { const s = this.count; this.count += count; return s; },
			setPoint( slot, x, z ) { this.points[ slot * 4 ] = x; this.points[ slot * 4 + 1 ] = z; },
			tick( t ) {
				this.resultInputs.set( this.points );
				for ( let i = 0; i < this.count; i ++ ) { this.cpu[ i * 4 ] = 0; this.cpu[ i * 4 + 1 ] = 0; this.cpu[ i * 4 + 2 ] = 0; this.cpu[ i * 4 + 3 ] = - 40; }
				this.resultTime = t; this.version ++;
			},
		};
		return q;

	};

	const testBoatModel = new BoatModel();
	const flatQuery = makeFlatQuery();
	const ramBoat = new BoatController( { model: testBoatModel, query: flatQuery, terrain: { heightAt: () => - 40 }, colliders: seaColliders } );
	let slamHits = 0;
	ramBoat.onSlam = () => { slamHits ++; };

	// Test A: Ram stationary 海燕号 broadside at full throttle (14 m/s) for 3.0 s
	const petrel = seaTraffic.vessels[ 0 ];
	petrel.position.set( 200, 0, 200 );
	petrel.yaw = Math.PI / 2; // oriented along +X, broadside faces -Z
	seaColliders.updateBox( petrel.collider, petrel.position.x + Math.sin( petrel.yaw ) * petrel.colliderZOff, petrel.colliderYOff, petrel.position.z + Math.cos( petrel.yaw ) * petrel.colliderZOff, petrel.yaw );
	ramBoat.position.set( 200, 0, 182 );
	ramBoat.quaternion.setFromAxisAngle( new Vector3( 0, 1, 0 ), 0 ); // heading +Z straight into petrel broadside
	ramBoat.velocity.set( 0, 0, 14 );
	ramBoat.angular.set( 0, 0, 0 );
	ramBoat.moored = false;
	ramBoat.driven = true;
	ramBoat.rpm = 1;
	ramBoat.throttle = 1;
	let minObbClearPetrel = Infinity;
	for ( let f = 0; f < 180; f ++ ) {

		ramBoat.setInput( 1, 0, 1 / 60 );
		ramBoat.queueQueries();
		flatQuery.tick( ( f + 1 ) / 60 );
		ramBoat.update( 1 / 60 );
		assert.equal( ramBoat.isFinite(), true, 'boat remains finite during full-speed ship collision' );
		minObbClearPetrel = Math.min( minObbClearPetrel, obbDist2D( petrel.collider, ramBoat.position.x, ramBoat.position.z ) );

	}
	assert.ok( minObbClearPetrel >= 1.2, `player boat CANNOT sail through 海燕号 at 14 m/s (min OBB center clearance=${ minObbClearPetrel.toFixed( 2 ) }m)` );
	assert.ok( ramBoat.position.z < petrel.position.z, `player boat blocked on approach side of 海燕号 (z=${ ramBoat.position.z.toFixed( 2 ) } < ${ petrel.position.z })` );
	assert.ok( slamHits >= 1, 'hull slam callback fires on high-speed vessel collision' );

	// Test B: Ram 17 m sailing ship 信风号 broadside at full throttle (14 m/s)
	const tradewind = seaTraffic.vessels[ 3 ];
	tradewind.position.set( 260, 0, 260 );
	tradewind.yaw = Math.PI / 2;
	seaColliders.updateBox( tradewind.collider, tradewind.position.x + Math.sin( tradewind.yaw ) * tradewind.colliderZOff, tradewind.colliderYOff, tradewind.position.z + Math.cos( tradewind.yaw ) * tradewind.colliderZOff, tradewind.yaw );
	ramBoat.position.set( 260, 0, 240 );
	ramBoat.quaternion.setFromAxisAngle( new Vector3( 0, 1, 0 ), 0 );
	ramBoat.velocity.set( 0, 0, 14 );
	ramBoat.angular.set( 0, 0, 0 );
	let minObbClearShip = Infinity;
	for ( let f = 0; f < 180; f ++ ) {

		ramBoat.setInput( 1, 0, 1 / 60 );
		ramBoat.queueQueries();
		flatQuery.tick( 4 + ( f + 1 ) / 60 );
		ramBoat.update( 1 / 60 );
		assert.equal( ramBoat.isFinite(), true, 'boat remains finite during full-speed sailing-ship collision' );
		minObbClearShip = Math.min( minObbClearShip, obbDist2D( tradewind.collider, ramBoat.position.x, ramBoat.position.z ) );

	}
	assert.ok( minObbClearShip >= 1.2, `player boat CANNOT sail through 信风号 at 14 m/s (min OBB clearance=${ minObbClearShip.toFixed( 2 ) }m)` );
	assert.ok( ramBoat.position.z < tradewind.position.z, 'player boat blocked on approach side of 信风号' );

	// Test C: Ram channel beacon buoy dead-center at full throttle (14 m/s)
	const buoy0 = HARBOR_BUOYS[ 0 ];
	ramBoat.position.set( buoy0.x, 0, buoy0.z - 16 );
	ramBoat.quaternion.setFromAxisAngle( new Vector3( 0, 1, 0 ), 0 );
	ramBoat.velocity.set( 0, 0, 14 );
	ramBoat.angular.set( 0, 0, 0 );
	let minBuoyDist = Infinity;
	for ( let f = 0; f < 180; f ++ ) {

		ramBoat.setInput( 1, 0, 1 / 60 );
		ramBoat.queueQueries();
		flatQuery.tick( 8 + ( f + 1 ) / 60 );
		ramBoat.update( 1 / 60 );
		assert.equal( ramBoat.isFinite(), true, 'boat remains finite during buoy collision' );
		minBuoyDist = Math.min( minBuoyDist, Math.hypot( ramBoat.position.x - buoy0.x, ramBoat.position.z - buoy0.z ) );

	}
	assert.ok( minBuoyDist >= 1.35, `player boat CANNOT tunnel through channel buoy at 14 m/s (min center dist=${ minBuoyDist.toFixed( 2 ) }m)` );

	// Test D: Approaching AI vessel brakes/guards short of a parked player boat directly ahead
	petrel.position.set( 70, 0, 90 );
	petrel.yaw = 0;
	petrel.speed = petrel.spec.speed;
	const parkedPlayer = new Vector3( 70, 0, 102 );
	let minAiDist = Infinity;
	for ( let f = 0; f < 120; f ++ ) {

		seaTraffic.update( 0.05, { seaLevel: 0, playerBoatPos: parkedPlayer } );
		const d = Math.hypot( petrel.position.x - parkedPlayer.x, petrel.position.z - parkedPlayer.z );
		minAiDist = Math.min( minAiDist, d );

	}
	assert.ok( minAiDist >= 6.5, `approaching AI vessel brakes/steers clear of parked player boat (min dist=${ minAiDist.toFixed( 2 ) }m)` );

	// Test E: Swimmer capsule is physically pushed out of AI vessel & buoy colliders, while raycast does not self-occlude
	const swimmer = new Vector3( petrel.collider.center.x, - 0.3, petrel.collider.center.z );
	assert.equal( seaColliders.resolveCapsule( swimmer, 0.45, 1.75, 0 ), true, 'swimmer capsule collides solidly with AI vessel' );
	assert.ok( obbDist2D( petrel.collider, swimmer.x, swimmer.z ) >= 0.44, 'swimmer pushed cleanly outside AI vessel hull' );
	const buoySwimmer = new Vector3( buoy0.x + 0.2, - 0.3, buoy0.z );
	assert.equal( seaColliders.resolveCapsule( buoySwimmer, 0.45, 1.75, 0 ), true, 'swimmer capsule collides solidly with channel buoy' );
	assert.ok( Math.hypot( buoySwimmer.x - buoy0.x, buoySwimmer.z - buoy0.z ) >= 1.29, 'swimmer pushed cleanly outside channel buoy' );
	assert.equal( seaColliders.raycast( new Vector3( buoy0.x, 0.5, buoy0.z - 5 ), new Vector3( 0, 0, 1 ), 5 ), 5, 'non-occluding marine buoy collider never self-blocks interaction raycast' );

	testBoatModel.dispose();

}

// 7i. Additional hardening regressions: AI herding depth guard, NPC solid cylinder, fuel-empty cruise/RPM lock,
//     vertical range guards on TrophyWall/Campfire, and save-import missing-ID NaN sanitization
{

	// AI vessel cannot be herded into shallow water or dry beach by a chasing player boat
	const herdColliders = new Colliders();
	const herdTraffic = new HarborTraffic( { scene: new Scene(), colliders: herdColliders, terrain: td } );
	const p0 = herdTraffic.vessels[ 0 ];
	p0.position.set( 55, 0, 72 );
	p0.yaw = Math.PI;
	let minHerdDepth = Infinity;
	for ( let i = 0; i < 600; i ++ ) {

		const chaser = new Vector3( p0.position.x - 8, 0, p0.position.z + 16 );
		herdTraffic.update( 0.05, { seaLevel: 0, playerBoatPos: chaser } );
		minHerdDepth = Math.min( minHerdDepth, - td.heightAt( p0.position.x, p0.position.z ) );

	}
	assert.ok( minHerdDepth >= 3.0, `chased AI vessel stays in deep water and never beaches (minDepth=${ minHerdDepth.toFixed( 2 ) }m)` );

	// Dynamic NPC solid cylinder blocks player clipping through Otto on open sand, and activates for Joe when away from stall
	const npcColliders = new Colliders();
	const ottoNpc = new Vendor( {
		id: 'otto', name: '奥托', kind: 'elder',
		position: new Vector3( 51.6, 1.6, - 64.8 ), yaw: 0.72,
		stall: { x: 51.6, y: 1.6, z: - 64.8, yaw: 0.72, terrain: td, colliders: npcColliders },
	} );
	const playerWalk = new Vector3( 51.6, 1.6, - 64.8 );
	assert.equal( npcColliders.resolveCapsule( playerWalk, 0.3, 1.75, 0.35 ), true, 'player capsule collides solidly with Otto NPC' );
	assert.ok( Math.hypot( playerWalk.x - ottoNpc.position.x, playerWalk.z - ottoNpc.position.z ) >= 0.60, 'player pushed cleanly outside Otto collider' );

	// Fuel-empty BoatController rejects cruise control, clamps throttle, and lets engine RPM spool down to 0
	const dryModel = new BoatModel();
	const dryQuery = {
		count: 1, cpuValid: true, version: 1, resultTime: 0, latency: 0.016,
		points: new Float32Array( 256 ), cpu: new Float32Array( 256 ), resultInputs: new Float32Array( 256 ),
		allocate( _n, count ) { const s = this.count; this.count += count; return s; },
		setPoint() {},
	};
	const dryBoat = new BoatController( { model: dryModel, query: dryQuery, terrain: { heightAt: () => - 30 }, colliders: new Colliders() } );
	dryBoat.driven = true; dryBoat.moored = false; dryBoat.hasWater = true; dryBoat.rpm = 0.7; dryBoat.fuelEmpty = true;
	assert.equal( dryBoat.setCruise( true ), false, 'cruise control refuses to engage when fuel tank is empty' );
	dryBoat.setInput( 1, 0, 0.1 );
	assert.equal( dryBoat.throttleTarget, 0, 'throttle target forced to 0 when fuelEmpty is true' );
	for ( let i = 0; i < 60; i ++ ) dryBoat.update( 0.1 );
	assert.ok( dryBoat.rpm < 0.02, `empty-tank engine RPM drops to 0 instead of idling (got ${ dryBoat.rpm.toFixed( 3 ) })` );
	dryModel.dispose();

	// Vertical height bounds on TrophyWall & Campfire inRange
	assert.equal( trophyWall.inRange( new Vector3( TROPHY_WALL.x, trophyWall.y + 6.0, TROPHY_WALL.z ) ), false, 'TrophyWall.inRange rejects elevated vertical mismatch' );
	assert.equal( campfire.inRange( new Vector3( CAMPFIRE.x, campfire.y + 6.0, CAMPFIRE.z ) ), false, 'Campfire.inRange rejects elevated vertical mismatch' );

	// Corrupted save import with missing fish.id / negative money never poisons _nextId with NaN
	const badSave = new GameState( null );
	assert.equal( badSave.fromJSON( { v: 2, money: - 50, inventory: [ { species: 'grunt', kg: 0.9 }, { species: 'tuna', kg: - 2 } ] } ), true );
	assert.equal( badSave.money, 0, 'negative saved money clamped to 0' );
	assert.equal( badSave.inventory.length, 1, 'non-positive fish weight filtered out on load' );
	assert.ok( Number.isSafeInteger( badSave.inventory[ 0 ].id ) && badSave.inventory[ 0 ].id >= 1, 'missing fish.id assigned a valid integer ID' );
	const newCatch = badSave.addFish( 'yellowtail', 1.2, 10 );
	assert.ok( Number.isSafeInteger( newCatch.id ) && newCatch.id > badSave.inventory[ 0 ].id, 'subsequent catch gets valid monotonic ID (never NaN)' );

}

assert.deepEqual( errors, [], `zero WebGPU validation errors (got: ${ errors.join( '; ' ) })` );
console.log( `harbor-living-world OK (ripple slope=${ maxSlope.toFixed( 3 ) }, 10/10 CC0 PBR GLBs rendered, 4 AI vessels + 2 buoys + campfire, storm tuna +55%, 6/6 3D trophies mounted, full-world + 120Hz marine anti-clipping 100% PASS, 0 GPU errors)` );
process.exit( 0 );
