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
import { HarborCampfire, CAMPFIRE, CAMPFIRE_TIME_SLOTS } from '../src/world/HarborCampfire.js';
import { DriftBottleWorld } from '../src/world/DriftBottleWorld.js';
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

assert.deepEqual( errors, [], `zero WebGPU validation errors (got: ${ errors.join( '; ' ) })` );
console.log( `harbor-living-world OK (ripple slope=${ maxSlope.toFixed( 3 ) }, 10/10 CC0 PBR GLBs rendered, 4 AI vessels + 2 buoys + campfire, storm tuna +55%, 6/6 3D trophies mounted, 0 GPU errors)` );
process.exit( 0 );
