// Real headless WebGPU verification for T1 Living-World systems:
//  1. WaterRipples WGSL shader + GPU readback of expanding concentric wave-packet normals & foam
//  2. HarborTraffic 3 autonomous AI fishing vessels, COLREGs starboard avoidance, foghorn reply,
//     spray/ripple emission, and real WebGPU rendering (0 errors)
//  3. MarketEconomy dynamic daily/weather/tide pricing & GameState.sell() backward-compatible bonus
//  4. TrophyWall 3D harbor pavilion + live FishProps batch mounting top 6 record/legendary catches
//     + real WebGPU rendering (0 errors)
//  5. GameHUD market ticker / Trophy Wall panel + WorldMap markers ('榜' & '帆')
import assert from 'node:assert/strict';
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
import { HarborTraffic, AI_VESSEL_ROUTES } from '../src/world/HarborTraffic.js';
import { TrophyWall, TROPHY_WALL, TROPHY_PLAQUES } from '../src/world/TrophyWall.js';
import { getMarketReport, marketPriceFor, marketBadgeText } from '../src/game/MarketEconomy.js';
import { GameState } from '../src/game/GameState.js';
import { GameHUD } from '../src/game/GameHUD.js';
import { mapLocations, locationGroup } from '../src/game/WorldMap.js';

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

// Advance beyond lifetime -> expires cleanly back to zero active ripples
for ( let s = 0; s < 40; s ++ ) waterRipples.update( 0.1 );
assert.equal( waterRipples.activeCount, 0 );

// ---------------------------------------------------------------------------
// 2. HarborTraffic AI maritime vessels + COLREGs avoidance + foghorn reply + GPU render
const scene = new Scene();
const sprays = [], foams = [], toasts = [], hornSounds = [];
const traffic = new HarborTraffic( {
	scene,
	spray: { emit( p, v, n ) { sprays.push( n ); } },
	whaleWater: { push( e ) { foams.push( e ); } },
	onToast: ( msg ) => toasts.push( msg ),
} );
assert.equal( traffic.vessels.length, AI_VESSEL_ROUTES.length );
assert.equal( traffic.vessels.length, 3 );

const startPos0 = traffic.vessels[ 0 ].position.clone();
for ( let i = 0; i < 60; i ++ ) traffic.update( 1 / 30, { seaLevel: 0.1, windSpeed: 7, waveAmpMul: 1.0, cameraPos: traffic.vessels[ 0 ].position } );
const moved0 = traffic.vessels[ 0 ].position.distanceTo( startPos0 );
assert.ok( moved0 > 2.5, `AI vessel 海燕号 cruises smoothly along route (${ moved0.toFixed( 2 ) }m)` );
assert.ok( sprays.length > 0 && foams.length > 0, 'AI vessels emit bow spray and whitewater wake foam' );

// COLREGs starboard avoidance when player boat enters < 34 m
const v0 = traffic.vessels[ 0 ];
const speedBefore = v0.speed;
const playerNear = v0.position.clone().add( new Vector3( Math.sin( v0.yaw ) * 16, 0, Math.cos( v0.yaw ) * 16 ) );
for ( let i = 0; i < 10; i ++ ) traffic.update( 0.05, { seaLevel: 0, playerBoatPos: playerNear, cameraPos: playerNear } );
assert.equal( v0.avoiding, true, 'AI vessel engages COLREGs avoidance near player boat' );
assert.ok( v0.speed < speedBefore, 'AI vessel slows down while steering clear of player boat' );

// Friendly foghorn reply after 1.05 s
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
assert.equal( boatMarkers.length, 3 );
assert.ok( boatMarkers.every( ( m ) => m.icon === '帆' && Number.isFinite( m.x ) && Number.isFinite( m.z ) ) );

// ---------------------------------------------------------------------------
// 3. Harbor Dynamic MarketEconomy & backward-compatible GameState.sell()
const clearMorning = getMarketReport( { day: 1, hour: 8, rain: false, thunderstorm: false, tidePhase: 'mid' } );
const stormMidday = getMarketReport( { day: 1, hour: 13, rain: true, thunderstorm: true, tidePhase: 'high' } );
const rainEvening = getMarketReport( { day: 2, hour: 19, rain: true, thunderstorm: false, tidePhase: 'low' } );

assert.ok( clearMorning.hot.length >= 2, 'market lists at least 2 hot species' );
assert.ok( clearMorning.surplus && clearMorning.surplus.mul < 1, 'market lists 1 surplus discount species' );
assert.ok( stormMidday.multipliers.tuna >= 1.5, 'thunderstorm spikes tuna price >= +50%' );
assert.ok( rainEvening.multipliers.redSnapper >= 1.45, 'rain spikes redSnapper price >= +45%' );
assert.ok( marketBadgeText( 'tuna', stormMidday ).includes( '+55%' ) );
assert.ok( marketPriceFor( 'tuna', 100, stormMidday ) === 155 );

// Backward compatibility: sell() without multipliers keeps exact base value
const stateBase = new GameState( null );
const baseFish = stateBase.addFish( 'tuna', 8.0, 12 );
const saleBase = stateBase.sell( [ baseFish.id ] );
assert.equal( saleBase.total, baseFish.value );
assert.equal( saleBase.marketDelta, 0 );

// Live market sale with multipliers grants positive storm premium
const stateHot = new GameState( null );
const hotFish = stateHot.addFish( 'tuna', 8.0, 12 );
const saleHot = stateHot.sell( [ hotFish.id ], stormMidday.multipliers );
assert.equal( saleHot.baseTotal, hotFish.value );
assert.ok( saleHot.total > hotFish.value && saleHot.marketDelta > 0, `storm tuna sells with market bonus (+$${ saleHot.marketDelta })` );

// ---------------------------------------------------------------------------
// 4. Harbor 3D Trophy Wall + dynamic mounting of top 6 catches + real WebGPU render
const trophyWall = new TrophyWall( {
	scene,
	terrain: { heightAt: () => 1.98 },
	colliders: { addBox() {} },
} );
assert.equal( trophyWall.x, TROPHY_WALL.x );
assert.equal( trophyWall.z, TROPHY_WALL.z );
assert.equal( trophyWall.mounted.length, 0 );

const trophyState = new GameState( null );
trophyState.addFish( 'grunt', 0.8, 10 );
trophyState.addFish( 'yellowtail', 1.4, 10 );
trophyState.addFish( 'redSnapper', 6.5, 11 );
trophyState.addFish( 'tuna', 11.2, 12 );
trophyState.addFish( 'mahi', 14.5, 13 );
trophyState.addFish( 'tarpon', 28.0, 21 );
trophyState.addFish( 'blueMarlin', 54.0, 14 ); // legendary -> ranked #1!

const mounted = trophyWall.syncFromLog( trophyState.log );
assert.equal( mounted.length, TROPHY_PLAQUES.length, 'mounts top 6 trophies onto all 6 plaques' );
assert.equal( mounted[ 0 ].species, 'blueMarlin', 'legendary catch takes #1 honor plaque' );
assert.equal( mounted[ 1 ].species, 'tarpon', 'heaviest regular catch takes #2 plaque' );
for ( const m of mounted ) {

	assert.ok( m.worldPos.y > 2.5 && m.worldPos.y < 5.0, `mounted trophy ${ m.species } sits cleanly on plaque above ground` );
	const slot = trophyWall.slotBySpecies[ m.species ];
	assert.ok( trophyWall.props.batch.data[ slot * 16 + 1 ] > 2.5, 'GPU instance buffer updated for mounted trophy' );

}
// Unmounted species (grunt was 7th lightest) stays parked below world
const gruntSlot = trophyWall.slotBySpecies.grunt;
assert.ok( trophyWall.props.batch.data[ gruntSlot * 16 + 1 ] < - 1000, '7th species stays parked below ground' );
assert.equal( trophyWall.inRange( new Vector3( TROPHY_WALL.x - 1.8, 2.0, TROPHY_WALL.z ) ), true );
assert.equal( trophyWall.inRange( new Vector3( 0, 2.0, 0 ) ), false );

// Render HarborTraffic + TrophyWall + mounted 3D FishProps on real WebGPU!
const cam = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
cam.position.set( TROPHY_WALL.x - 4.5, TROPHY_WALL.y + 1.6, TROPHY_WALL.z - 0.8 );
cam.lookAt( TROPHY_WALL.x, TROPHY_WALL.y + 1.5, TROPHY_WALL.z );
cam.updateMatrixWorld();
G.sunDir.value.set( 0.45, 0.72, 0.35 ).normalize();
G.sunColor.value.setRGB( 3, 2.9, 2.7 );
G.skyIrradiance.value.setRGB( 0.25, 0.35, 0.48 );
G.night.value = 0.85; // also exercise emissive nav lights & trophy wall gallery bulbs!

const rt = new RenderTarget( 256, 144, { colors: [ 'rgba16float', 'rgba16float', 'rgba8unorm' ], depth: 'depth32float', label: 'livingWorldRT' } );
const mr = new MeshRenderer();
const shadows = new SunShadows();
for ( let f = 0; f < 3; f ++ ) {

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
// 5. GameHUD market ticker & Trophy Wall panel + WorldMap markers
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

const locs = mapLocations( mockGame );
const twMarker = locs.find( ( l ) => l.id === 'trophyWall' );
assert.ok( twMarker && twMarker.icon === '榜', 'WorldMap exposes Trophy Wall marker 榜' );
assert.equal( locationGroup( twMarker ), 'harbor' );
const sailMarkers = locs.filter( ( l ) => l.icon === '帆' );
assert.equal( sailMarkers.length, 3, 'WorldMap tracks all 3 autonomous AI fishing vessels 帆' );
assert.equal( locationGroup( sailMarkers[ 0 ] ), 'explore' );

assert.deepEqual( errors, [], `zero WebGPU validation errors (got: ${ errors.join( '; ' ) })` );
console.log( `harbor-living-world OK (ripple slope=${ maxSlope.toFixed( 3 ) }, 3 AI vessels, storm tuna +55%, 6/6 3D trophies mounted, 0 GPU errors)` );
process.exit( 0 );
