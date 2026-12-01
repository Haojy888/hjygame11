import { Vector3, Euler, Color, MathUtils, Mesh } from './engine/index.js';
import { GPU } from './engine/gpu/GPU.js';
import { SunShadows } from './engine/render/Shadows.js';
import { FrameUniforms } from './engine/render/Frame.js';

import { Engine } from './core/Engine.js';
import { Input } from './core/Input.js';
import { CDLOD } from './core/CDLOD.js';
import { G } from './core/Globals.js';
import { Profiler } from './core/Profiler.js';
import { AdaptiveResolution, QUALITY_PRESETS, loadGraphics, saveGraphics, loadGraphicsExtra, saveGraphicsExtra, renderScale } from './core/RenderQuality.js';
import { SceneRenderer, LAYERS } from './core/SceneRenderer.js';
import { DEPTH_FORMAT } from './engine/render/SceneRenderer.js';
import { installDebugViews } from './core/DebugViews.js';

import { Atmosphere, SUN_ILLUMINANCE } from './sky/Atmosphere.js';
import { Sky, sunDirectionFromTime } from './sky/Sky.js';
import { Clouds } from './sky/Clouds.js';
import { SkyProClouds } from './sky/SkyProClouds.js';
import { Environment } from './sky/Environment.js';
import { Weather } from './sky/Weather.js';
import { Rain } from './fx/Rain.js';
import { Lightning } from './fx/Lightning.js';

import { TerrainData } from './world/TerrainData.js';
import { TerrainGPU } from './world/TerrainGPU.js';
import { Terrain } from './world/Terrain.js';
import { computeShoreField } from './world/ShoreField.js';
import { WORLD } from './world/WorldLayout.js';
import { Colliders } from './world/Colliders.js';
import { Village } from './world/Village.js';
import { Reef } from './world/Reef.js';
import { DeepBeast } from './world/DeepBeast.js';
import { AbyssScene } from './world/AbyssScene.js';
import { AbyssAssets } from './world/AbyssAssets.js';
import { WreckScene } from './world/WreckScene.js';
import { BoatModel } from './world/BoatModel.js';
import { OffshoreBoatModel } from './world/OffshoreBoatModel.js';
import { Rocks } from './world/Rocks.js';
import { Debris } from './world/Debris.js';
import { Wildlife } from './world/wildlife/Wildlife.js';
import { Whale } from './world/marine/Whale.js';
import { SardineStorm } from './world/SardineStorm.js';
import { HarborTraffic } from './world/HarborTraffic.js';
import { TROPHY_WALL } from './world/TrophyWall.js';

import { OceanFFT } from './ocean/OceanFFT.js';
import { WaterSurface } from './ocean/WaterSurface.js';
import { WaterMaterial } from './ocean/WaterMaterial.js';
import { waterRipples } from './ocean/WaterRipples.js';
import { createFoamTexture } from './ocean/FoamTexture.js';
import { ShoreWaves } from './ocean/ShoreWaves.js';
import { ShoreSim } from './ocean/ShoreSim.js';
import { Caustics } from './ocean/Caustics.js';
import { installUnderwaterLighting } from './ocean/UnderwaterLighting.js';
import { RefractionPass } from './ocean/RefractionPass.js';
import { installGroundBounce } from './materials/GroundBounce.js';
import { LocalLights, addVillageLights, addBoatLights, FLASH } from './materials/LocalLights.js';
import { WaterQuery } from './ocean/WaterQuery.js';
import { Breakers } from './ocean/Breakers.js';
import { SurfFoam } from './ocean/SurfFoam.js';
import { Spray } from './fx/Spray.js';
import { SeaDetail } from './ocean/SeaDetail.js';
import { MarineSnow } from './fx/MarineSnow.js';
import { AirMotes } from './fx/AirMotes.js';

import { Underwater, LENS_REACH } from './post/Underwater.js';
import { PostFX } from './post/PostFX.js';
import { AirHaze } from './post/AirHaze.js';
import { FlyCamera } from './player/FlyCamera.js';
import { Player } from './player/Player.js';
import { PlayerAvatar } from './player/PlayerAvatar.js';
import { Game } from './game/Game.js';
import { GameState } from './game/GameState.js';
import { STAND } from './game/FishStand.js';
import { CHANDLERY } from './game/Chandlery.js';
import { BoatController } from './player/BoatController.js';
import { BoatSpray } from './player/BoatSpray.js';
import { WakeSim } from './ocean/WakeSim.js';
import { Vegetation } from './world/Vegetation.js';
import { SoundScape } from './audio/SoundScape.js';
import { updateCameraVelocity, useStaticVelocity } from './post/CameraVelocity.js';

const _up = new Vector3( 0, 1, 0 );
const _moon = new Vector3();
const _sunCol = new Color();

export class App {

	constructor() {

		const graphics = loadGraphics();
		this.settings = {
			timeOfDay: 16.2,
			day: 0, // continuous lunar day counter for 12h25m tide progression
			sunAzimuth: 0, // degrees: turns the sun's daily path about the vertical
			timeSpeed: 0, // hours per real second
			exposure: 0.55,
			renderScale: graphics.renderScale,
			qualityPreset: graphics.preset,
			targetFPS: graphics.targetFPS,
		};
		this.adaptiveResolution = new AdaptiveResolution();
		this.qs = new URLSearchParams( location.search );
		this.precompileStats = { mode: 'essential', essential: 0, deferred: 0, whaleLoaded: false };

	}

	async init( onProgress = () => {}, onDetail = () => {} ) {

		const qs = this.qs;
		GPU.resetPipelineStats?.();
		// report a stage, then let the page paint it before the (synchronous) stage work starts
		const progress = async ( p, text, until ) => {

			onProgress( p, text, until );
			if ( typeof requestAnimationFrame === 'function' ) await new Promise( ( r ) => requestAnimationFrame( () => setTimeout( r, 0 ) ) );

		};
		await progress( 0.02, '正在启动 WebGPU…' );
		const engine = this.engine = new Engine( document.getElementById( 'app' ) );
		await engine.init();
		engine.onResize.push( () => this.adaptiveResolution.reset() );
		// systems take `renderer` first as in the three.js version: it is the Engine now (GPU access is global)
		const renderer = engine;
		const { scene, camera } = engine;
		// the near clip plane is the lens: it slices the water surface at the waterline (see Underwater)
		camera.near = 0.1;
		camera.updateProjectionMatrix();
		this.renderer = renderer;
		this.scene = scene;
		this.camera = camera;

		this.input = new Input( engine.domElement );
		this.fly = new FlyCamera( camera, engine.domElement, this.input );
		this.fly.setPose( new Vector3( 20, 6, - 20 ), Math.PI * 0.9, - 0.12 );

		// ---------------------------------------------------------------- sky
		await progress( 0.04, '正在生成大气层…' );
		this.atmosphere = new Atmosphere( renderer );
		this.sky = new Sky( this.atmosphere );
		if ( ! qs.has( 'noClouds' ) ) {

			// sky-pro-webgpu's clouds ("Partly cloudy"); ?oldClouds: the previous ones
			this.clouds = qs.has( 'oldClouds' ) ? new Clouds( renderer, this.atmosphere ) : new SkyProClouds( renderer, this.atmosphere );
			if ( this.clouds.ready ) await this.clouds.ready;
			this.sky.clouds = this.clouds;

		}

		// 3 cascades: 0-10 m (~1 cm texels, fine contact detail), 10-60 m, 60-400 m (rough far shadows);
		// contact-hardening filter sized by the sun's disc on the near cascade. Each cascade's depth range
		// is its light margin (200 m) + its extent, which keeps the depth bias small in metres.
		// Shadows come from the opaque and the late (transparent-pass) layers.
		this.csm = this.shadows = new SunShadows( { size: 2048, splits: [ 10, 60, 400 ], lightMargin: 200, normalBias: [ 0.015, 0.06, 0.3 ], bias: 0.00002 } );
		this.shadows.layerMask = ( 1 << LAYERS.OPAQUE ) | ( 1 << LAYERS.TRANSPARENT );

		this.environment = new Environment( renderer, scene, this.sky );

		// ---------------------------------------------------------------- island
		await progress( 0.06, '正在塑造海岛…' );
		this.terrainData = new TerrainData();
		this.colliders = new Colliders();
		// the village flattens building pads into the heightmap: build it before any terrain
		// data is derived (shore field, GPU textures, meshes)
		await progress( 0.12, '正在建造渔村…' );
		this.village = new Village( { scene, terrain: this.terrainData, colliders: this.colliders } );
		if ( ! qs.has( 'noVeg' ) ) {

			await progress( 0.14, '正在种植植被…' );
			this.vegetation = new Vegetation( { scene, terrain: this.terrainData, village: this.village, colliders: this.colliders } );
			useStaticVelocity( this.vegetation.group );

		}

		await progress( 0.19, '正在生成涌浪…' );
		this.shoreField = computeShoreField( this.terrainData, { res: 512, swellDir: [ WORLD.swellDir.x, WORLD.swellDir.y ] } );
		this.terrainGPU = new TerrainGPU( this.terrainData, this.shoreField );
		// terrain and rocks apply the heightfield sun shadow (long hill shadows) in their own lighting
		this.terrain = new Terrain( { scene, terrainData: this.terrainData, terrainGPU: this.terrainGPU, renderer } );
		this.rocks = new Rocks( { scene, terrain: this.terrain, village: this.village, colliders: this.colliders } );
		// driftwood (CC0 photoscans), wrack, pebbles and village clutter
		this.debris = new Debris( { scene, terrain: this.terrain, village: this.village, vegetation: this.vegetation, rocks: this.rocks, colliders: this.colliders } );
		// these apply the heightfield sun shadow in their own lighting model (see UnderwaterLighting)
		this.terrain.mesh.material.appliesHillShadow = true;
		this.rocks.material.appliesHillShadow = true;

		await progress( 0.23, '正在生成珊瑚礁…' );
		this.reef = new Reef( { scene, terrain: this.terrainData, shoreField: this.shoreField } );
		this.deepBeast = new DeepBeast( { scene, terrain: this.terrainData, colliders: this.colliders, onDiscover: ( message ) => this.game?.toast( message, 6500 ) } );
		this.abyssScene = new AbyssScene( { scene, terrain: this.terrainData, colliders: this.colliders } );
		this.abyssAssets = new AbyssAssets( { scene, placements: this.abyssScene.modelPlacements, colliders: this.colliders, terrain: this.terrainData } );
		this.wreckScene = new WreckScene( { scene, terrain: this.terrainData, colliders: this.colliders } );

		// Build every boat-dependent system from the same persisted selection.
		this.gameState = GameState.load();
		this.boat = this.gameState.boatId === 'offshore' ? new OffshoreBoatModel() : new BoatModel();
		scene.add( this.boat.group );
		const boatDock = this.boat.dock || WORLD.boatDock;
		this.boat.group.position.copy( boatDock.position );
		this.boat.group.rotation.y = boatDock.heading;

		// ---------------------------------------------------------------- ocean
		await progress( 0.3, '正在模拟海洋…' );
		this.fft = new OceanFFT( renderer );
		if ( this.reef.setOcean ) this.reef.setOcean( this.fft ); // coral / sea fan sway follows the simulated swell
		this.foamTexture = createFoamTexture( renderer );
		this.oceanLOD = new CDLOD( { gridSize: Number( qs.get( 'G' ) || 32 ), leafSize: 8, levels: 12, minY: - 25, maxY: 25 } );
		this.surface = new WaterSurface( { fft: this.fft, cdlod: this.oceanLOD, foamTexture: this.foamTexture } );
		this.surface.terrain = this.terrainGPU;
		this.seaDetail = new SeaDetail();
		this.surface.detail = this.seaDetail;
		this.shore = new ShoreWaves( this.terrainGPU );
		this.surface.shore = this.shore;
		this.caustics = qs.has( 'noCaustics' ) ? null : new Caustics( renderer, this.fft );
		if ( this.caustics ) this.caustics.detail = this.seaDetail;

		if ( ! qs.has( 'noSim' ) ) {

			this.shoreSim = new ShoreSim( renderer, { terrainGPU: this.terrainGPU, shore: this.shore } );
			this.surface.shoreSim = this.shoreSim;
			// WGSL: fn terrainWetness( xz: vec2f, h: f32 ) -> vec2f (x = wetness, y = sand foam)
			this.terrain.wetness = {
				modules: [ this.shoreSim.module ],
				code: /* wgsl */`
fn terrainWetness( xz: vec2f, h: f32 ) -> vec2f {
	let s = shoreSimSample( xz );
	let inside = shoreSimInside( shoreSimUvOf( xz ) );
	// outside the simulated region fall back to a static damp band
	let band = smoothstep( 0.45, 0.0, h );
	// foam left on the sand: the lace the water carried, stranded and popping (ShoreSim.sandFoam)
	return vec2f( max( s.y, band * ( 1.0 - inside ) ), shoreSimSandFoam( xz, s, h ) );
}`,
			};
			this.terrain.finalizeMaterial();
			// surf-zone foam look (whitewater, lace) used by the water shader
			this.surfFoam = new SurfFoam( { shoreSim: this.shoreSim } );
			this.surface.foamShading = ( args ) => this.surfFoam.shading( args );

		}

		// how much of the underwater lighting each group needs (sampler budget, see UnderwaterLighting)
		const underwaterMode = ( root, m ) => root && root.traverse( ( o ) => {

			if ( o.material ) for ( const mat of Array.isArray( o.material ) ? o.material : [ o.material ] ) mat.underwaterLighting = m;

		} );
		underwaterMode( this.village.group, 'lite' );
		underwaterMode( this.boat.group, 'lite' );
		if ( this.vegetation ) underwaterMode( this.vegetation.group, 'none' );

		this.underwaterLighting = installUnderwaterLighting( {
			fft: this.fft, caustics: this.caustics, clouds: this.clouds, terrain: this.terrainGPU,
			shore: this.shore, surface: this.surface, shoreSim: this.shoreSim,
		} );

		// sunlight bounced off the ground (one diffuse bounce, re-baked with the terrain sun shadow)
		installGroundBounce( { terrain: this.terrainGPU, clouds: this.clouds } );
		this.sceneRenderer = new SceneRenderer( engine.meshRenderer, scene, camera );
		// the water's refraction source: the scene below the water only, half resolution
		this.refraction = new RefractionPass( { meshRenderer: engine.meshRenderer, scene, camera, sceneRenderer: this.sceneRenderer, scale: 0.5 } );
		this.sceneRenderer.onBeforeWater = () => this.refraction.render( G.seaLevel.value );
		if ( this.sky.background ) this.sceneRenderer.background = this.sky.background;
		// lanterns, lamp posts, path lights, lit windows, the boat's cabin / navigation lights and the
		// flashlight (L): nearest few packed into one small uniform array each frame
		this.localLights = new LocalLights();
		addVillageLights( this.localLights, this.village );
		addBoatLights( this.localLights, this.boat );
		// rough, large or heavily overdrawn surfaces (ground, rocks, debris, foliage) take the local
		// lights as Lambert only; the village, pier and boat get the full BRDF (glints on wet wood, metal)
		for ( const root of [ this.terrain.mesh, this.rocks.group, this.debris && this.debris.group, this.vegetation && this.vegetation.group ] ) if ( root ) root.traverse( ( o ) => {

			if ( o.material ) for ( const m of Array.isArray( o.material ) ? o.material : [ o.material ] ) m.localLightsCheap = true;

		} );
		// the sea is not drawn inside the boat (its hull volume masks the surface)
		this.sceneRenderer.addHullMask( this.boat.createHullVolumeGeometry(), this.boat.group );
		this.waterMaterial = new WaterMaterial( {
			surface: this.surface, sky: this.sky, sceneCopy: this.sceneRenderer.opaqueCopy, sceneDepthHalf: this.sceneRenderer.opaqueDepthHalf.texture, refraction: this.refraction,
			hullMask: this.sceneRenderer.hullMaskRT.texture, hullMaskActive: this.sceneRenderer.hullMaskActive,
		} );
		this.waterMaterial.clouds = this.clouds;
		this.ocean = new Mesh( this.oceanLOD.geometry, this.waterMaterial );
		this.ocean.frustumCulled = false;
		this.ocean.receiveShadow = true;
		this.ocean.layers.set( LAYERS.WATER );
		// Thin alpha-tested meshes (nets, cloth, wire traps) are drawn in the late pass: the screen-space
		// AO and the refraction copy only see the opaque pass, so they neither smear dark AO halos over
		// what is behind them nor receive the noisy AO of their own strands. The boat's window glass is
		// blended: in the late pass it goes over the water seen through it (drawn earlier it would be
		// painted over by the water).
		this.scene.traverse( ( o ) => {

			if ( o.isMesh && ( o.name === 'village_fabric' || o.name === 'village_nets' || o.name === 'boat-trap' || o.name === 'boat-glass' ) ) o.layers.set( LAYERS.TRANSPARENT );

		} );
		// Terrain and water place their vertices in the vertex shader (CDLOD), so three's default motion
		// vectors (previous frame = raw grid position) are garbage there. Both are still in the world or
		// nearly so: camera-only reprojection of the real world position is what the temporal resolve needs.
		// ( the water material writes its own velocity + waterline mask outputs )
		useStaticVelocity( this.terrain.mesh );
		useStaticVelocity( this.rocks.group );
		scene.add( this.ocean );

		this.query = new WaterQuery( renderer, this.surface );

		this.marineSnow = new MarineSnow( { fft: this.fft, query: this.query, flash: FLASH } );
		scene.add( this.marineSnow.mesh );

		// ---- surf: plunging lips along the beach + spray particles (the breakers emit on the GPU;
		// spray.emit() / emitAlongPoints() for boat bow spray and splashes)
		this.spray = new Spray( renderer, { query: this.query, terrain: this.terrainGPU, sceneCopy: this.sceneRenderer.opaqueCopy, clouds: this.clouds } );
		scene.add( this.spray.mesh );
		if ( this.reef.setSpray ) this.reef.setSpray( this.spray ); // splashes of leaping fish
		this.breakers = new Breakers( renderer, {
			surface: this.surface, shore: this.shore, terrainData: this.terrainData, sky: this.sky,
			spray: this.spray, clouds: this.clouds,
		} );
		scene.add( this.breakers.mesh );
		// dust, pollen, salt aerosol, seed fluff and gnats drifting around the camera
		this.airMotes = new AirMotes( { terrain: this.terrainGPU, clouds: this.clouds, csm: this.csm, reversedDepth: true } );
		scene.add( this.airMotes.mesh );
		this.boatCtl = new BoatController( { model: this.boat, query: this.query, terrain: this.terrainData, colliders: this.colliders } );
		this.boatSpray = new BoatSpray( { boat: this.boatCtl, spray: this.spray } );
		// humpback cruising the deep water around the island: in interactive play it streams in the
		// background after entering the world (saving ~20 MB from the initial boot screen); ?bench /
		// ?fullPrecompile waits for it upfront so automated shots remain deterministic.
		this.whale = new Whale( { scene, terrain: this.terrainData, query: this.query, spray: this.spray, colliders: this.colliders } );
		// WebGPU Compute Shader 2,048-fish Sardine Storm baitball + plunging seabirds in open bay
		this.sardineStorm = new SardineStorm( { scene, terrain: this.terrainData, spray: this.spray, whaleWater: this.whale.water } );
		// Autonomous AI maritime fishing vessels cruising harbor & offshore lanes
		this.harborTraffic = new HarborTraffic( { scene, spray: this.spray, whaleWater: this.whale.water, colliders: this.colliders, terrain: this.terrainData } );
		const fullBoot = qs.has( 'bench' ) || qs.has( 'fullPrecompile' );
		const whaleReady = fullBoot ? this.loadWhale() : null;

		// interactive wake around the boat (Kelvin pattern, bow/stern waves, prop wash foam)
		this.wake = new WakeSim( renderer, { terrainGPU: this.terrainGPU, boat: this.boatCtl, colliders: this.colliders } );
		this.surface.wake = this.wake;
		this.player = new Player( { camera, input: this.input, terrain: this.terrainData, colliders: this.colliders, query: this.query, boat: this.boatCtl, reef: this.reef } );
		// birds, beach crabs, sanderlings (after spray / query / boat, which they use)
		this.wildlife = new Wildlife( {
			scene, renderer, terrain: this.terrainData, terrainGPU: this.terrainGPU, shore: this.shore,
			village: this.village, colliders: this.colliders, vegetation: this.vegetation, boat: this.boatCtl, boatModel: this.boat,
			query: this.query, spray: this.spray, csm: this.csm,
		} );
		this.freeCam = qs.has( 'fly' );

		// ---------------------------------------------------------------- post
		await progress( 0.34, '正在准备着色器…' );
		this.underwater = new Underwater( {
			depthTexture: this.sceneRenderer.sceneRT.depthTexture, maskTexture: this.sceneRenderer.waterMaskTexture,
			query: this.query, caustics: this.caustics, fft: this.fft,
		} );
		// the camera's height above the water in the same frame (GPU query): decides the side the surface
		// is seen from where the triangle facing can't be trusted
		this.waterMaterial.cameraWaterHeightNode = this.query.cameraState().x;
		// aerial perspective, marine haze and volumetric sun shafts (post)
		this.haze = qs.has( 'noHaze' ) ? null : new AirHaze( {
			depthTexture: this.sceneRenderer.sceneRT.depthTexture, underwater: this.underwater, atmosphere: this.atmosphere,
			sky: this.sky, clouds: this.clouds, terrain: this.terrainGPU, csm: this.csm,
		} );
		this.post = new PostFX( renderer, { sceneRenderer: this.sceneRenderer, camera, underwater: this.underwater, clouds: this.clouds, sunDir: this.atmosphere.sunDir, haze: this.haze } );
		G.exposure.value = this.settings.exposure;
		if ( qs.has( 'scale' ) ) {

			this.settings.renderScale = renderScale( Number( qs.get( 'scale' ) ) );
			this.settings.qualityPreset = 'manual';

		}
		this.setRenderScale( this.settings.renderScale );
		const extra = loadGraphicsExtra();
		this.shadows.enabled = extra.shadows;
		if ( this.waterMaterial?.params?.ssr ) this.waterMaterial.params.ssr.value = extra.ssr ? 1 : 0;
		this.post.aaMode = extra.aa > 0 ? 'taa' : 'none';
		if ( extra.aa > 0 ) this.post.taau.jitterPhaseOverride = extra.aa;

		// ---------------------------------------------------------------- audio
		// recorded field recordings (public/audio, credits in public/audio/CREDITS.md); ?noAudio turns it off
		this.audio = qs.has( 'noAudio' ) ? null : new SoundScape();
		this.rain = new Rain( { terrain: this.terrainGPU, query: this.query, colliders: this.colliders } );
		this.lightning = new Lightning();
		scene.add( this.rain.group, this.lightning.group );
		this.weather = new Weather( { sky: this.sky, clouds: this.clouds, haze: this.haze,
			environment: this.environment, terrain: this.terrainData, rainFx: this.rain,
			lightning: this.lightning, audio: this.audio } );
		// RAF may stop completely while hidden: cancel delayed thunder at the event, not next frame.
		const suspendWeather = () => this.weather.update( 0, camera, { active: false } );
		document.addEventListener( 'visibilitychange', suspendWeather );
		window.addEventListener( 'blur', suspendWeather );
		this.player.audio = this.audio;
		// the fishing game (rod, bites, catch, cooler, fish stand)
		this.game = new Game( this );
		if ( this.harborTraffic ) this.harborTraffic.onToast = ( msg, ms ) => this.game?.toast?.( msg, ms );
		this.avatar = new PlayerAvatar( this );
		// the lanterns at Joe's fish stand, Marta's chandlery, and the Harbor Trophy Wall (lit from dusk)
		for ( const [ s, lx, ly, lz ] of [ [ STAND, - 0.9, 1.85, 0.1 ], [ CHANDLERY, - 0.75, 1.58, - 1.45 ], [ TROPHY_WALL, 0.0, 2.38, 0.54 ] ] ) {

			const c = Math.cos( s.yaw ), sn = Math.sin( s.yaw );
			const x = s.x + lx * c + lz * sn, z = s.z - lx * sn + lz * c;
			this.localLights.add( { position: new Vector3( x, this.terrainData.heightAt( s.x, s.z ) + ly, z ), color: new Color( 1.0, 0.72, 0.42 ), intensity: 5 * 1.5, range: 11, kind: 'lantern', flicker: 0.08 } );

		}

		this.boatCtl.onSlam = ( s ) => this.audio && this.audio.hullSlap( s );
		engine.domElement.addEventListener( 'click', () => {

			if ( window.__ui && window.__ui.isPointerOverUI ) return;
			this.input.requestLock();
			if ( this.audio ) this.audio.resume();

		} );

		this.profiler = new Profiler( renderer );
		this.profiler.track( 'fft rows', this.fft.rowKernel );
		this.profiler.track( 'fft columns', this.fft.columnKernel );
		this.profiler.track( 'sky view', this.atmosphere.skyViewKernel );

		this.updateSun();
		installDebugViews( this );
		window.__app = this;
		this.gpu = GPU; // console / test access

		if ( whaleReady ) await whaleReady;
		// ---- compile pipelines asynchronously (keeps the page responsive), then prime a few
		// frames behind the loading screen so any remaining first-use stalls happen there
		// stage weights: in the browser the pipeline compile below takes far longer than everything before it
		await progress( 0.36, '正在编译着色器…', 0.95 );
		let lastDetailT = 0;
		GPU.onPipelineProgress = ( done, total ) => {

			const now = performance.now();
			if ( done === total || now - lastDetailT >= 50 ) {

				lastDetailT = now;
				onDetail( done, total );

			}

		};
		try {

			await this.precompile( { mode: fullBoot ? 'all' : 'essential' } );

		} finally {

			GPU.onPipelineProgress = null;

		}
		await progress( 0.96, '正在预热渲染…' );
		for ( let i = 0; i < 2; i ++ ) {

			this.frame( 1 / 60 );
			await GPU.queue.onSubmittedWorkDone();

		}

	}

	// Stream the offshore humpback whale once (idempotent) and asynchronously prewarm its pipelines.
	loadWhale() {

		if ( this._whalePromise ) return this._whalePromise;
		if ( ! this.whale ) return Promise.resolve( null );
		this._whalePromise = this.whale.load().then( () => {

			this.precompileStats.whaleLoaded = true;
			if ( this.reef && this.reef.setWhale ) this.reef.setWhale( this.whale ); // escort fish, foam and slick
			if ( this._renderStarted ) this.prewarmObject( this.whale.group );
			return this.whale;

		} ).catch( ( e ) => {

			console.warn( 'whale model failed to load', e );
			this.whale = null;
			return null;

		} );
		return this._whalePromise;

	}

	// Distant / storm / deep-sea subtrees that are never visible at spawn and can safely prewarm
	// asynchronously on worker threads right after the world appears.
	deferredPrecompileRoots() {

		return [
			this.abyssScene?.group,
			this.abyssAssets?.group,
			this.wreckScene?.group,
			this.deepBeast?.group,
			this.rain?.group,
			this.lightning?.group,
			this.marineSnow?.mesh,
			this.whale?.group,
			this.game?.voyage?.world?.group,
			this.game?.secrets?.world?.group,
		].filter( Boolean );

	}

	// Queue WebGPU async render pipelines for a subtree across all active passes without stalling frames.
	prewarmObject( root ) {

		if ( ! root || ! this.engine?.meshRenderer || ! this.sceneRenderer ) return 0;
		const mr = this.engine.meshRenderer, sr = this.sceneRenderer;
		let added = 0;
		if ( this.shadows?.cascades?.length ) added += mr.precompilePass( root, {
			label: 'prewarm shadow', kind: 'depth', depthFormat: 'depth32float', depthCompare: 'less-equal',
			layerMask: this.shadows.layerMask, depthBias: 2, depthBiasSlopeScale: 1.5, frameBlock: this.shadows.cascades[ 0 ].block,
		} );
		added += mr.precompilePass( root, {
			label: 'prewarm opaque', kind: 'main', late: false, colorFormats: sr.sceneRT.formats,
			depthFormat: DEPTH_FORMAT, depthCompare: 'greater-equal', layerMask: 1 << LAYERS.OPAQUE,
		} );
		if ( this.refraction ) {

			this.refraction._clipY = G.seaLevel.value + 0.4;
			added += mr.precompilePass( root, {
				label: 'prewarm refraction', kind: 'color', late: false, colorFormats: this.refraction.target.formats,
				depthFormat: DEPTH_FORMAT, depthCompare: 'greater-equal', layerMask: 1 << LAYERS.OPAQUE,
				filter: this.refraction._filter, defines: this.refraction._defines, frameBlock: this.refraction.block,
			} );

		}
		added += mr.precompilePass( root, {
			label: 'prewarm transparent', kind: 'main', late: true, colorFormats: sr.sceneRT.formats,
			depthFormat: DEPTH_FORMAT, depthCompare: 'greater-equal', layerMask: ( 1 << LAYERS.WATER ) | ( 1 << LAYERS.TRANSPARENT ),
		} );
		this.precompileStats.deferred += added;
		return added;

	}

	// Spread Tier-2 deferred shader warmup across idle slices after startup, then stream the whale.
	scheduleBackgroundWarmup() {

		if ( this._bgWarmupStarted ) return;
		this._bgWarmupStarted = true;
		const roots = this.deferredPrecompileRoots();
		let idx = 0;
		const schedule = typeof requestIdleCallback === 'function'
			? ( fn ) => requestIdleCallback( fn, { timeout: 600 } )
			: ( fn ) => setTimeout( fn, 80 );
		const step = () => {

			if ( idx < roots.length ) {

				this.prewarmObject( roots[ idx ++ ] );
				schedule( step );
				return;

			}
			this.loadWhale();

		};
		schedule( step );

	}

	// Build pipelines up front, then wait for the GPU (keeps first-use compiles behind the loading
	// screen). `mode = 'essential'` skips distant/rare Tier-2 subtrees during boot so the player enters
	// the island faster while `scheduleBackgroundWarmup()` warms Tier-2 asynchronously in the background.
	async precompile( { mode = 'all' } = {} ) {

		const mr = this.engine.meshRenderer;
		const refr = this.refraction.enabled;
		// compute / post pipelines were requested while the systems were built: let them finish first
		// (the frame below would otherwise compile each one again, synchronously); the post chain
		// builds its passes on first use, so build it now
		if ( ! this.post._built ) {

			this.post._build();
			this.post._outW = 0; // as PostFX.beginFrame: size the new targets

		}

		await GPU.pipelinesReady();
		mr.precompiling = true;
		const skip = mode === 'essential' ? new Set( this.deferredPrecompileRoots() ) : null;
		mr.precompileFilter = skip && skip.size ? ( o ) => ! skip.has( o ) : null;
		this.refraction.enabled = true;
		const sr = this.sceneRenderer, hm = sr.hullMaskRT;
		if ( sr.hullMasks.length ) mr.render( sr.hullMaskScene, {
			label: 'hull mask', kind: 'color', camera: this.camera, colorViews: [ hm.texture.view() ], colorFormats: hm.formats,
			clearColors: [ [ 0, 0, 0, 0 ] ], depthView: hm.depthTexture.view(), depthFormat: DEPTH_FORMAT, clearDepth: 0, cull: false,
		} );
		try {

			// both water variants: with the hull-mask discard (a hull on screen) and without
			for ( const hull of [ 0, 1 ] ) {

				this.waterMaterial.hullOverride = hull;
				this.frame( 1 / 60 );

			}

		} catch ( e ) {

			console.warn( 'precompile failed', e );

		}

		this.waterMaterial.hullOverride = null;
		mr.precompiling = false;
		mr.precompileFilter = null;
		this.refraction.enabled = refr;
		this.precompileStats.mode = mode;
		this.precompileStats.essential = mr.pipelines.size;
		await GPU.pipelinesReady();
		await GPU.queue.onSubmittedWorkDone();

	}

	// ---------------------------------------------------------------- sun / sky

	updateSun() {

		const s = this.settings;
		const dir = sunDirectionFromTime( s.timeOfDay ).applyAxisAngle( _up, MathUtils.degToRad( s.sunAzimuth || 0 ) );
		// the sky is always scattered sunlight, even with the sun below the horizon (twilight)
		this.atmosphere.sunDir.value.copy( dir );
		// below the horizon the moon takes over as the key light
		const night = MathUtils.smoothstep( - dir.y, 0.02, 0.18 );
		G.night.value = night;
		this.sky.starIntensity.value = night;
		const moon = _moon.set( - dir.x, Math.abs( dir.y ) * 0.8 + 0.25, - dir.z ).normalize();
		this.sky.moonDir.value.copy( moon );

		// key light: the sun until it is well below the horizon (it gives no direct light in
		// twilight anyway), then the moon
		const light = dir.y > - 0.07 ? dir : moon;
		G.sunDir.value.copy( light );

	}

	applyAtmosphereReadback() {

		const a = this.atmosphere;
		if ( ! a.sunTransmittance ) return;
		const sunTrue = a.sunDir.value;
		const sunUp = sunTrue.y > - 0.07; // same switch as updateSun()
		const T = a.sunTransmittance;
		const horizonFade = MathUtils.smoothstep( sunTrue.y, - 0.03, 0.02 );
		if ( sunUp ) _sunCol.setRGB( T[ 0 ], T[ 1 ], T[ 2 ] ).multiplyScalar( SUN_ILLUMINANCE * horizonFade );
		else _sunCol.setRGB( 0.6, 0.7, 1.0 ).multiplyScalar( 0.12 * G.night.value );
		G.sunColor.value.copy( _sunCol );
		const irr = a.skyIrradiance;
		const nightAmb = 0.012 * G.night.value;
		G.skyIrradiance.value.setRGB( irr[ 0 ] + nightAmb * 0.6, irr[ 1 ] + nightAmb * 0.7, irr[ 2 ] + nightAmb );
		G.horizonColor.value.setRGB( a.horizon[ 0 ], a.horizon[ 1 ], a.horizon[ 2 ] );
		this.weather?.applyLighting( G );

	}

	// T: let the day run (about 8 minutes per day) or stop it
	toggleTime() {

		const s = this.settings;
		if ( s.timeSpeed !== 0 ) {

			this._timeSpeed = s.timeSpeed;
			s.timeSpeed = 0;

		} else {

			s.timeSpeed = this._timeSpeed || 0.05;

		}

		if ( this.ui ) {

			this.ui.s.advance = s.timeSpeed !== 0;
			this.ui.ui.refresh();
			this.ui.ui.toast( s.timeSpeed !== 0 ? '时间已继续' : '时间已暂停' );

		}

	}

	// Free (debug) camera on F; the walker / boat resumes where it was left.
	setFreeCam( on ) {

		if ( on === this.freeCam ) return;
		this.freeCam = on;
		if ( on ) {

			const e = new Euler().setFromQuaternion( this.camera.quaternion, 'YXZ' );
			this.fly.setPose( this.camera.position.clone(), e.y, e.x );
			this.fly.velocity.set( 0, 0, 0 );

		} else if ( this.player.mode !== 'boat' && this.player.mode !== 'deck' ) {

			this.dropPlayerAtCamera();

		}

	}

	// Leaving the free camera: the player continues from where the camera is, facing the same way,
	// and falls from there (swimming at once if the camera is under water).
	dropPlayerAtCamera() {

		const p = this.player, c = this.camera.position;
		const e = new Euler().setFromQuaternion( this.camera.quaternion, 'YXZ' );
		p.yaw = e.y;
		p.pitch = MathUtils.clamp( e.x, - 1.5, 1.5 );
		p.velocity.set( 0, 0, 0 );
		const ground = Math.max( this.terrainData.heightAt( c.x, c.z ), this.colliders.groundHeightAt( c.x, c.z, c.y ) );
		const water = this.cameraWaterHeight ?? 0;
		if ( c.y < water ) {

			p.mode = 'swim';
			p.position.set( c.x, Math.max( c.y - 0.16, ground + 0.3 ), c.z );

		} else {

			// drop from where the camera is: gravity brings you down onto the ground or a deck, or into
			// the sea (the walker starts swimming once it is out of its depth)
			p.mode = 'walk';
			p.position.set( c.x, Math.max( c.y - 1.62, ground ), c.z );
			p.grounded = false;

		}

		p.waterH = water;
		p.waterMean = water;

	}

	// ---------------------------------------------------------------- loop

	start() {

		this._renderStarted = true;
		this.adaptiveResolution.reset();
		this.engine.start( ( dt, t ) => this.frame( dt, t ) );

	}

	updateFPS( dt ) {

		if ( ! Number.isFinite( dt ) || dt <= 0 ) return;
		const f = this._fps || ( this._fps = { el: document.getElementById( 'fps' ), acc: 0, n: 0, worst: 0 } );
		f.acc += dt;
		f.n ++;
		f.worst = Math.max( f.worst, dt );
		if ( f.acc >= 0.5 ) {

			const fps = f.n / f.acc;
			let text = `${ fps.toFixed( 0 ) } 帧/秒 · 平均 ${ ( 1000 * f.acc / f.n ).toFixed( 1 ) } 毫秒 · 最长 ${ ( f.worst * 1000 ).toFixed( 1 ) } 毫秒`;
			if ( this.profiler && this.profiler.enabled ) {

				const p = this.profiler.result;
				text += ` · GPU 计算 ${ p.compute.toFixed( 2 ) } 渲染 ${ p.render.toFixed( 2 ) }`;

			}

			if ( f.el ) f.el.textContent = text;
			this.fps = fps;
			f.acc = 0;
			f.n = 0;
			f.worst = 0;

		}

	}

	frame( dt ) {

		const t0 = performance.now();
		const frameTime = this._renderStarted ? this.engine.frameDelta ?? dt : dt;
		this.updateRenderQuality( frameTime );
		this._frame( dt, frameTime );
		const ms = performance.now() - t0;
		this.cpuMs = this.cpuMs === undefined ? ms : this.cpuMs * 0.95 + ms * 0.05;

	}

	_frame( dt, frameTime = dt ) {

		GPU.beginFrame();
		FrameUniforms.fields.frameIndex.value = GPU.frame;
		const s = this.settings;
		this.updateFPS( frameTime );
		G.dt.value = dt;
		G.time.value += dt;
		if ( s.timeSpeed !== 0 ) {

			const nextH = s.timeOfDay + dt * s.timeSpeed;
			if ( nextH >= 24 ) s.day = ( s.day || 0 ) + Math.floor( nextH / 24 );
			else if ( nextH < 0 ) s.day = Math.max( 0, ( s.day || 0 ) + Math.floor( nextH / 24 ) );
			s.timeOfDay = ( ( nextH % 24 ) + 24 ) % 24;

		}

		// ---- player / boat (boat physics first so the cameras follow this frame's pose)
		if ( this.input.hit( 'KeyF' ) ) this.setFreeCam( ! this.freeCam );
		if ( this.input.hit( 'KeyT' ) ) this.toggleTime();
		if ( this.input.hit( 'KeyL' ) ) {

			const on = this.localLights.toggleFlashlight();
			if ( this.ui ) this.ui.ui.toast( on ? '手电筒已开启' : '手电筒已关闭' );

		}

		if ( this.input.hit( 'KeyN' ) && this.audio ) {

			this.audio.setMuted( ! this.audio.muted );
			if ( this.ui ) this.ui.ui.toast( this.audio.muted ? '声音已关闭' : '声音已开启' );

		}
		this.game.secrets?.prepare( dt );
		this.game.landmarks?.prepare( dt );
		this.boatCtl.update( dt );
		this.boatSpray.update( dt );
		this.wake.update( dt );
		// Animate moving solids before player movement/camera and journal checks.
		this.deepBeast?.update( dt, this.camera, this.freeCam ? null : this.player, this.localLights );
		if ( ! this.game.hud?.workshop?.isOpen ) {

			if ( this.freeCam ) this.fly.update( dt );
			else this.player.update( dt );

		}
		this.game.update( dt );
		this.game.hud?.workshop?.updateCamera();
		this.avatar.update( this, dt );
		this.updateSun();

		this.weather.update( dt, this.camera, { active: ! document.hidden && document.hasFocus() } );
		this.atmosphere.update( dt, this.camera.position.y );
		this.applyAtmosphereReadback();

		// ---- water simulation
		this.fft.update( dt );
		this.seaDetail.update( dt );
		this.query.setCamera( this.camera.position.x, this.camera.position.z );
		this.boatCtl.queueQueries();
		this.query.update();
		if ( this.query.cpuValid ) {

			const h0 = this.query.cpu[ 0 ];
			const h = Number.isFinite( h0 ) ? h0 : ( this.cameraWaterHeight ?? 0 );
			G.cameraUnderwater.value = this.camera.position.y < h - LENS_REACH ? 1 : 0;
			G.cameraWaterHeight.value = h;
			this.cameraWaterHeight = h;

		}

		this.weather.updateEffects( dt, this.camera, { windSpeed: G.windSpeed.value,
			windDirection: G.windDir.value, underwater: !! G.cameraUnderwater.value, boat: this.boatCtl } );
		// A disappearing distant bolt must not stay locked as a static thin feature in TAA.
		const lightningVisible = this.lightning.group.visible;
		if ( this._lightningWasVisible && ! lightningVisible ) this.post.taau._needsRestart = true;
		this._lightningWasVisible = lightningVisible;
		if ( this.caustics ) this.caustics.update();
		// drawn while any part of the view can be under water (the specks above the surface are dropped)
		this.marineSnow.update( this.camera, this.camera.position.y < ( this.cameraWaterHeight ?? 0 ) + LENS_REACH );
		this.airMotes.update( dt, this.camera, this.cameraWaterHeight ?? 0 );
		if ( this.shoreSim ) this.shoreSim.update();
		this.underwaterLighting.update( this.camera );
		this.breakers.update( this.camera );
		const lurePos = this.game?.rod?.state === 'fighting' ? this.game.rod.fishMouth
			: this.game?.rod?.state === 'floating' ? this.game.rod.bobber : null;
		this.sardineStorm?.update( dt, {
			camera: this.camera,
			seaLevel: G.seaLevel.value,
			boatPos: this.boatCtl?.position || null,
			diverPos: ! this.freeCam && this.player?.mode === 'swim' ? this.player.position : null,
			lurePos,
			audio: this.audio,
		} );
		this.harborTraffic?.update( dt, {
			seaLevel: G.seaLevel.value,
			windSpeed: G.windSpeed.value,
			waveAmpMul: this.game?.tideSystem?.waveAmpMul ?? 1,
			playerBoatPos: this.boatCtl?.position || null,
			cameraPos: this.camera.position,
			audio: this.audio,
		} );
		waterRipples.update( dt );
		this.spray.update();
		if ( this.clouds ) this.clouds.update( dt, this.camera );
		this.environment.update( dt );

		// ---- world
		this.oceanLOD.update( this.camera );
		this.terrain.update( this.camera );
		this.rocks.update( this.camera );
		this.debris.update( this.camera );
		this.reef.update( dt, this.camera.position );
		this.abyssScene?.update( dt, this.camera );
		this.wreckScene?.update( dt, this.camera );
		this.abyssAssets?.update( dt, this.camera );
		this.village.update( dt );
		if ( this.vegetation ) this.vegetation.update( dt, this.camera );
		if ( this.whale ) this.whale.update( dt, this.camera );
		this.boat.update( dt );
		this.wildlife.update( dt, this.camera, this.freeCam ? null : this.player );
		this.localLights.update( this.camera, dt );

		// ---- render
		G.exposure.value = s.exposure;
		updateCameraVelocity( this.camera );
		this.post.lens.update( dt, this.camera.position.y < ( this.cameraWaterHeight ?? 0 ) );
		if ( this.post.flare ) {

			this.post.flare.setDepthHeight( this.sceneRenderer.sceneRT.height );
			this.post.flare.update( this.camera, dt, { aboveWater: this.camera.position.y > ( this.cameraWaterHeight ?? 0 ) - 0.02 } );

		}

		// the post chain sets the TAAU jitter + internal size and writes the camera into the frame
		// uniforms (setFrameCamera); shadows then render with this frame's sun and camera
		this.post.beginFrame();
		this.underwater.updateCamera( this.camera );
		this.shadows.render( this.scene, this.engine.meshRenderer, this.shadows.update( this.camera, G.sunDir.value ) );
		this.sceneRenderer.render();
		if ( this.post.flare ) this.post.flare.kernel.dispatch( 1 );
		this.post.render();
		this.post.endFrame();
		GPU.submit();
		this.game.fieldCamera?.flush();
		this.profiler.update( dt );

		this.updateAudio( dt );
		if ( this.ui ) this.ui.update( dt );
		this.input.endFrame();

	}

	persistRenderQuality() {

		saveGraphics( { preset: this.settings.qualityPreset, targetFPS: this.settings.targetFPS, renderScale: this._photoScale ?? this.settings.renderScale } );

	}

	persistGraphicsExtra() {

		saveGraphicsExtra( {
			shadows: this.shadows?.enabled !== false,
			ssr: ( this.waterMaterial?.params?.ssr?.value ?? 1 ) > 0.5,
			aa: this.post?.aaMode === 'none' ? 0 : ( this.post?.taau?.jitterPhaseOverride ?? 8 ),
		} );

	}

	applyLowPowerProfile() {

		this.setQualityPreset( 'smooth' );
		this.setTargetFPS( 30 );
		if ( this.shadows ) this.shadows.enabled = false;
		if ( this.waterMaterial?.params?.ssr ) this.waterMaterial.params.ssr.value = 0;
		if ( this.post ) {

			this.post.aaMode = 'taa';
			if ( this.post.taau ) this.post.taau.jitterPhaseOverride = 4;
			if ( this.post.motionBlur ) this.post.motionBlur.shutter.value = 0;

		}
		this.persistGraphicsExtra();

	}

	resetGraphicsProfile() {

		this.setQualityPreset( 'balanced' );
		this.setTargetFPS( 60 );
		if ( this.shadows ) this.shadows.enabled = true;
		if ( this.waterMaterial?.params?.ssr ) this.waterMaterial.params.ssr.value = 1;
		if ( this.post ) {

			this.post.aaMode = 'taa';
			if ( this.post.taau ) this.post.taau.jitterPhaseOverride = 8;

		}
		this.persistGraphicsExtra();

	}

	setQualityPreset( id ) {

		if ( ! Object.hasOwn( QUALITY_PRESETS, id ) ) return false;
		if ( this._photoScale !== undefined ) {

			const scale = this._photoScale; this._photoScale = undefined; this.setRenderScale( scale );

		}
		this.settings.qualityPreset = id;
		this.adaptiveResolution.reset();
		if ( id !== 'manual' ) this.setRenderScale( QUALITY_PRESETS[ id ].scale );
		this.persistRenderQuality();
		return true;

	}

	setTargetFPS( value ) {

		if ( ! [ 30, 60 ].includes( value ) ) return false;
		this.settings.targetFPS = value;
		this.adaptiveResolution.reset();
		this.persistRenderQuality();
		return true;

	}

	// Keep the output canvas and HUD full sized; only the scene, post inputs and clouds scale.
	setRenderScale( v, manual = false ) {

		const scale = renderScale( v );
		if ( manual ) { this._photoScale = undefined; this.settings.qualityPreset = 'manual'; this.adaptiveResolution.reset(); }
		this.settings.renderScale = scale;
		this.post.setScale( scale );
		if ( this.clouds ) this.clouds.resolutionScale = scale;
		if ( manual ) this.persistRenderQuality();

	}

	updateRenderQuality( dt ) {

		if ( ! this.adaptiveResolution ) return;
		const ui = this.ui?.ui, hud = this.game?.hud;
		if ( ! this._renderStarted || this.qs.has( 'bench' ) ) { this.adaptiveResolution.reset(); return; }
		if ( ui?._photo ) {

			if ( this._photoScale === undefined ) { this._photoScale = this.settings.renderScale; this.setRenderScale( 1 ); }
			this.adaptiveResolution.reset(); return;

		}
		if ( this._photoScale !== undefined ) {

			const scale = this._photoScale; this._photoScale = undefined;
			this.setRenderScale( scale ); this.adaptiveResolution.reset();

		}
		const preset = QUALITY_PRESETS[ this.settings.qualityPreset ];
		const active = preset?.adaptive && ui && ! document.hidden && document.hasFocus()
			&& ! ui._start && ! ui.panelOpen && ! ui.helpOpen && ! this.game?.worldMap?.open && ! this.game?.guide?.open
			&& ! hud?.invOpen && ! hud?.standOpen && ! hud?.catchOpen && ! hud?.workshop?.isOpen;
		if ( ! active ) { this.adaptiveResolution.reset(); return; }
		const scale = this.adaptiveResolution.update( dt, this.settings.renderScale, this.settings.targetFPS, preset.min, preset.max );
		if ( scale !== this.settings.renderScale ) this.setRenderScale( scale );

	}

	updateAudio( dt ) {

		if ( ! this.audio || ! this.audio.enabled ) return;
		const cam = this.camera;
		const p = cam.position;
		const f = this._af || ( this._af = { fwd: new Vector3(), up: new Vector3() } );
		cam.getWorldDirection( f.fwd );
		f.up.set( 0, 1, 0 ).applyQuaternion( cam.quaternion );
		const h = this.cameraWaterHeight ?? 0;
		const coast = this.terrainData.coastDistance( p.x, p.z ).d;
		const surfMul = this.game?.tideSystem?.surfAmpMul ?? 1;
		this.audio.update( dt, {
			listener: { position: p, forward: f.fwd, up: f.up },
			underwater: p.y < h ? 1 : 0,
			depthBelowSurface: Math.max( 0, h - p.y ),
			surfIntensity: Math.min( 1, ( this.shore.amplitude.value / 0.6 ) * surfMul ),
			distanceToShore: Math.abs( coast ),
			coastDistance: coast,
			waveHeight: this.shore.amplitude.value * 2,
			windSpeed: G.windSpeed.value,
			windDir: G.windDir.value,
			daylight: 1 - G.night.value,
			nearPier: Math.abs( p.x - WORLD.pier.x ) < 12 && p.z > WORLD.pier.zStart - 5 && p.z < WORLD.pier.zEnd + 8,
			boat: {
				active: this.boatCtl.driven, rpm: this.boatCtl.rpm, throttle: this.boatCtl.throttle, speed: this.boatCtl.velocity.length(),
				position: this.boat.group.position, listenerInside: this.player.mode === 'boat' && this.player.camMode === 'first',
			},
		} );

	}

}
