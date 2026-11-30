import assert from 'node:assert/strict';
import './headless.mjs';
import { GPU } from '../src/engine/gpu/GPU.js';
import { RenderTarget } from '../src/engine/gpu/Texture.js';
import { Scene, PerspectiveCamera, Vector3 } from '../src/engine/index.js';
import { G, setFrameCamera } from '../src/engine/render/Frame.js';
import { MeshRenderer } from '../src/engine/render/MeshRenderer.js';
import { SunShadows } from '../src/engine/render/Shadows.js';
import { SardineStorm, SARDINE_COUNT, PLUNGE_BIRD_COUNT } from '../src/world/SardineStorm.js';
import { fishingConditions } from '../src/game/Bites.js';
import { mapLocations, locationGroup } from '../src/game/WorldMap.js';
import { GameState } from '../src/game/GameState.js';

async function readStorageFloats( storageBuf ) {

	const src = storageBuf.getGPU();
	const size = storageBuf.byteLength;
	const staging = GPU.device.createBuffer( {
		label: 'sardineReadback',
		size,
		usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
	} );
	const enc = GPU.device.createCommandEncoder();
	enc.copyBufferToBuffer( src, 0, staging, 0, size );
	GPU.queue.submit( [ enc.finish() ] );
	await staging.mapAsync( GPUMapMode.READ );
	const copy = new Float32Array( staging.getMappedRange().slice( 0 ) );
	staging.unmap();
	staging.destroy();
	return copy;

}

await GPU.init( { headless: true } );
const errors = [];
GPU.device.addEventListener( 'uncapturederror', ( e ) => errors.push( e.error.message ) );

const scene = new Scene();
const sprays = [], foams = [];
const storm = new SardineStorm( {
	scene,
	terrain: { heightAt: () => - 14 },
	spray: { emit( p, v, n ) { sprays.push( n ); } },
	whaleWater: { push( e ) { foams.push( e ); } },
} );
assert.equal( storm.fishCount, SARDINE_COUNT );
assert.equal( storm.birdCount, PLUNGE_BIRD_COUNT );
assert.equal( storm.sardineMesh.geometry.instanceCount, 2048 );
assert.equal( storm.birdsMesh.geometry.instanceCount, 14 );

const cam = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
cam.position.set( storm.center.x, 4, storm.center.z - 16 );
cam.lookAt( storm.center );
cam.updateMatrixWorld();
G.sunDir.value.set( 0.45, 0.72, 0.35 ).normalize();
G.sunColor.value.setRGB( 3, 2.9, 2.7 );
G.skyIrradiance.value.setRGB( 0.25, 0.35, 0.48 );

// 1. Run 12 real GPU Compute Boids frames + render both instanced meshes
const rt = new RenderTarget( 256, 144, { colors: [ 'rgba16float', 'rgba16float', 'rgba8unorm' ], depth: 'depth32float', label: 'sardineRT' } );
const mr = new MeshRenderer();
const shadows = new SunShadows();
const initSnapshot = storm.initialData.slice();
for ( let f = 0; f < 12; f ++ ) {

	GPU.beginFrame();
	G.dt.value = 1 / 60;
	G.time.value += 1 / 60;
	storm.update( 1 / 60, { camera: cam, seaLevel: 0 } );
	setFrameCamera( cam, 256, 144 );
	shadows.render( scene, mr, shadows.update( cam, G.sunDir.value ) );
	mr.render( scene, {
		camera: cam, kind: 'main',
		colorViews: rt.textures.map( ( t ) => t.view() ), colorFormats: rt.formats,
		clearColors: [ [ 0.1, 0.3, 0.45, 1 ], [ 0, 0, 0, 0 ], [ 0, 0, 0, 0 ] ],
		depthView: rt.depthTexture.view(), depthFormat: 'depth32float', clearDepth: 0,
	} );
	GPU.submit();

}
await GPU.pipelinesReady();
await GPU.queue.onSubmittedWorkDone();

const afterCruise = await readStorageFloats( storm.bufA );
let movedSum = 0, outOfBounds = 0, badFloats = 0;
for ( let i = 0; i < SARDINE_COUNT; i ++ ) {

	const o = i * 8;
	for ( let k = 0; k < 8; k ++ ) if ( ! Number.isFinite( afterCruise[ o + k ] ) ) badFloats ++;
	const dx = afterCruise[ o ] - initSnapshot[ o ];
	const dy = afterCruise[ o + 1 ] - initSnapshot[ o + 1 ];
	const dz = afterCruise[ o + 2 ] - initSnapshot[ o + 2 ];
	movedSum += Math.hypot( dx, dy, dz );
	if ( afterCruise[ o + 1 ] > 0.25 || afterCruise[ o + 1 ] < - 14.1 ) outOfBounds ++;

}
const meanMove = movedSum / SARDINE_COUNT;
assert.equal( badFloats, 0, 'all 2,048 GPU sardine state floats stay finite' );
assert.equal( outOfBounds, 0, 'all 2,048 GPU sardines stay cleanly between seabed and surface' );
assert.ok( meanMove > 0.35, `GPU Compute Boids actively swam all 2,048 fish (meanMove=${ meanMove.toFixed( 2 ) }m)` );

// 2. Diver / boat cleave verification directly on the GPU!
const diverPos = storm.center.clone();
for ( let f = 0; f < 18; f ++ ) {

	GPU.beginFrame();
	G.dt.value = 1 / 60;
	G.time.value += 1 / 60;
	storm.update( 1 / 60, { camera: cam, seaLevel: 0, diverPos } );
	GPU.submit();

}
await GPU.queue.onSubmittedWorkDone();
const afterDive = await readStorageFloats( storm.bufA );
let maxPanic = 0, insideCore = 0, startledCount = 0;
for ( let i = 0; i < SARDINE_COUNT; i ++ ) {

	const o = i * 8;
	const d = Math.hypot( afterDive[ o ] - diverPos.x, afterDive[ o + 1 ] - diverPos.y, afterDive[ o + 2 ] - diverPos.z );
	const p = afterDive[ o + 7 ];
	if ( p > maxPanic ) maxPanic = p;
	if ( p > 0.25 ) startledCount ++;
	if ( d < 1.6 ) insideCore ++;

}
assert.ok( maxPanic > 0.5 && startledCount > 50, `diver entering baitball triggers GPU panic wave (maxPanic=${ maxPanic.toFixed( 2 ) }, startled=${ startledCount })` );
assert.ok( insideCore < 30, `GPU repulsor cleaves an open tunnel around the diver (insideCore=${ insideCore } / 2048)` );

// 3. Distance culling disables meshes & compute cleanly beyond 420 m
const farCam = new PerspectiveCamera( 60, 16 / 9, 0.1, 1000 );
farCam.position.set( 1000, 10, 1000 );
storm.update( 0.05, { camera: farCam, seaLevel: 0 } );
assert.equal( storm.active, false );
assert.equal( storm.sardineMesh.visible, false );
assert.equal( storm.birdsMesh.visible, false );

// 4. Boiling splashes, hotspot fishing bonuses, and WorldMap live tracking
for ( let i = 0; i < 60; i ++ ) {

	GPU.beginFrame();
	storm.update( 0.05, { camera: cam, seaLevel: 0 } );
	GPU.submit();

}
await GPU.queue.onSubmittedWorkDone();
assert.ok( sprays.length > 0 && foams.length > 0, 'boiling baitball & diving birds emit spray and surface foam' );
assert.equal( storm.isHotspotAt( storm.center ), true );
assert.equal( storm.isHotspotAt( new Vector3( 500, 0, 500 ) ), false );

const cond = fishingConditions( { hotspot: 'baitball', allowLegendary: true } );
assert.ok( cond.tags.includes( '沙丁鱼风暴' ), 'fishingConditions exposes 沙丁鱼风暴 tag' );
assert.ok( cond.predatorMul > 1.5 && cond.delayMul < 0.75, 'baitball boosts pelagic predators & bite speed' );

const state = new GameState( { getItem: () => null, setItem() {} } );
const locs = mapLocations( {
	state,
	app: { sardineStorm: storm, player: { position: new Vector3() } },
	boat: { position: new Vector3( 64, 0, 36 ) },
	market: { vendor: { home: new Vector3( 49, 0, 26 ), position: new Vector3( 49, 0, 26 ) } },
	chandlery: { vendor: { home: new Vector3( 62, 0, 14 ), position: new Vector3( 62, 0, 14 ) } },
} );
const pin = locs.find( ( l ) => l.id === 'sardineStorm' );
assert.ok( pin && pin.icon === '漩', 'WorldMap tracks live SardineStorm pin' );
assert.equal( locationGroup( pin ), 'explore' );

assert.deepEqual( errors, [], 'ZERO WebGPU / WGSL errors expected: ' + errors.join( '; ' ) );
console.log( 'GPU SardineStorm passed:', { fish: SARDINE_COUNT, birds: PLUNGE_BIRD_COUNT, meanMove: + meanMove.toFixed( 2 ), maxPanic: + maxPanic.toFixed( 2 ), startledCount, insideCore, sprays: sprays.length, foams: foams.length, drawStats: mr.stats } );
storm.dispose();
process.exit( 0 );
