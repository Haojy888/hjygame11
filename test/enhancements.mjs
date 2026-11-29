// Comprehensive verification of the four enhancement areas:
// 1. Weather/tide fishing linkage, baits/lures, post-campaign rotating port bounties
// 2. Tabbed/filtered inventory UI, underwater photo overwrite retakes, upgraded sonar, JSON save backup
// 3. Lighthouse spyglass overlook & keeper stories, 3 offshore legendary billfish, 3 new dynamic radio events
// 4. Shader pipeline compile progress, Chinese compiling indicator, low-power graphics profile & persistence
import assert from 'node:assert/strict';
import { Scene, Group, Vector3, Quaternion, PerspectiveCamera } from '../src/engine/index.js';
import { GPU } from '../src/engine/gpu/GPU.js';
import { FISH, FISH_IDS, LEGENDARY_FISH_IDS, ALL_FISH_IDS, fishLengthCm } from '../src/game/FishTable.js';
import { habitatAt, pickSpecies, rollWeight, biteDelay, activeSpeciesAt, fishingConditions } from '../src/game/Bites.js';
import { BAITS, BAIT_IDS, normalizeBaits } from '../src/game/Baits.js';
import { BOUNTY_POOL, rotatingBounties, bountyRankTitle } from '../src/game/Bounties.js';
import { CatchMinigame } from '../src/game/CatchMinigame.js';
import { GameState } from '../src/game/GameState.js';
import { Game } from '../src/game/Game.js';
import { GameHUD } from '../src/game/GameHUD.js';
import { FieldCamera } from '../src/game/FieldCamera.js';
import { ExplorationWorld } from '../src/world/ExplorationWorld.js';
import { LandmarksController } from '../src/game/LandmarksController.js';
import { SPYGLASS_TARGETS, SPYGLASS_TARGET_IDS, isLighthouseKeeperComplete } from '../src/game/ExplorationLandmarks.js';
import { VoyageController } from '../src/game/VoyageController.js';
import { VoyageWorld } from '../src/world/VoyageWorld.js';
import { EVENT_TYPES, EVENT_SITES } from '../src/game/Voyage.js';
import { mapLocations } from '../src/game/WorldMap.js';
import { SPECIES, SKIN, PATTERN } from '../src/world/fish/FishSpecies.js';
import { fishGeometry } from '../src/world/fish/FishGeometry.js';
import { TerrainData } from '../src/world/TerrainData.js';
import { Colliders } from '../src/world/Colliders.js';
import { Input } from '../src/core/Input.js';
import { UI } from '../src/ui/UI.js';
import { App } from '../src/App.js';
import { normalizeGraphicsExtra, loadGraphicsExtra, saveGraphicsExtra } from '../src/core/RenderQuality.js';

let seed = 987654321;
const rng = () => ( ( seed = ( seed * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 );

// ============================================================================
// 1. Weather / tide fishing linkage, baits & lures, rotating port bounties
// ============================================================================
{

	const deep = habitatAt( { depth: 42, reefDist: 300, pierDist: 400 } );
	const reef = habitatAt( { depth: 6, reefDist: - 10, pierDist: 150 } );
	const clearDelay = biteDelay( deep, 12, () => 0.5, { tide: 0, rain: false, thunderstorm: false, bait: 'standard' } );
	const stormDelay = biteDelay( deep, 12, () => 0.5, { tide: 0.55, rain: true, thunderstorm: true, bait: 'live' } );
	assert.ok( stormDelay < clearDelay * 0.65, 'storm + high tide + live bait meaningfully speeds up bites' );

	let clearAvg = 0, stormAvg = 0;
	for ( let i = 0; i < 400; i ++ ) {

		clearAvg += rollWeight( 'tuna', rng, { tide: 0, rain: false, thunderstorm: false, bait: 'standard' } );
		stormAvg += rollWeight( 'tuna', rng, { tide: 0.55, rain: true, thunderstorm: true, bait: 'live' } );

	}
	assert.ok( stormAvg / 400 > clearAvg / 400 * 1.15, 'storm + tide + live bait shifts fish weight heavier' );

	// Bait targeting shifts catch share strongly toward target fish
	let reefPasteValuables = 0, standardValuables = 0;
	for ( let i = 0; i < 2000; i ++ ) {

		if ( [ 'wrasse', 'angel', 'yellowtail', 'parrot', 'grouper' ].includes( pickSpecies( reef, 12, rng, { bait: 'reefPaste' } ) ) ) reefPasteValuables ++;
		if ( [ 'wrasse', 'angel', 'yellowtail', 'parrot', 'grouper' ].includes( pickSpecies( reef, 12, rng, { bait: 'standard' } ) ) ) standardValuables ++;

	}
	assert.ok( reefPasteValuables > standardValuables * 1.25, 'reef paste increases reef target species frequency' );

	const active = activeSpeciesAt( deep, 12, { tide: 0.5, rain: true, bait: 'lure', allowLegendary: true }, 4 );
	assert.ok( active.length >= 3 && active.every( ( a ) => typeof a.name === 'string' && a.share > 0 ), 'sonar active species readout lists top species' );
	assert.ok( fishingConditions( { tide: 0.5, rain: true, thunderstorm: false, bait: 'lure' } ).tags.includes( '雨天活跃' ) );
	assert.ok( fishingConditions( { tide: - 0.5, rain: false, thunderstorm: true, bait: 'glow' } ).tags.includes( '雷暴狂咬' ) );

	// Bait purchasing, equipping, cycling, consuming and depletion fallback
	const mem = new Map(), storage = { getItem: ( k ) => mem.get( k ) ?? null, setItem: ( k, v ) => mem.set( k, v ) };
	const st = new GameState( storage );
	st.money = 300;
	assert.equal( st.equippedBait, 'standard' );
	assert.ok( st.buyBait( 'live' ) );
	assert.equal( st.baits.stock.live, 5 );
	assert.equal( st.equippedBait, 'live', 'first specialized bait auto-equips from standard' );
	assert.ok( st.buyBait( 'lure' ) );
	assert.equal( st.buyBait( 'lure' ), null, 'permanent lure cannot be bought twice' );
	assert.equal( st.equipBait( 'lure' ), true );
	assert.equal( st.consumeBait().consumed, false, 'permanent lure is not consumed on strike' );
	assert.equal( st.equipBait( 'live' ), true );
	for ( let i = 0; i < 4; i ++ ) assert.equal( st.consumeBait().depleted, false );
	const lastUse = st.consumeBait();
	assert.equal( lastUse.depleted, true );
	assert.equal( st.equippedBait, 'standard', 'depleted consumable falls back to free standard bait' );
	assert.equal( st.cycleBait(), 'lure', 'cycleBait steps through owned baits' );
	assert.deepEqual( GameState.load( storage ).baits, st.baits, 'bait stock & selection persist across saves' );
	assert.deepEqual( normalizeBaits( { equipped: 'bad', stock: { live: - 5, lure: 999 } } ), { equipped: 'standard', stock: { lure: 1 } } );

	// Post-campaign rotating harbour bounties
	assert.deepEqual( st.availableBounties(), [], 'bounties unlock only after completing all 8 main orders' );
	st.orderIndex = 8;
	const board = st.availableBounties( 20261129 );
	assert.equal( board.length, 3, 'rotating board offers 3 tiers (coastal/reef, deep, legendary)' );
	assert.ok( board.some( ( b ) => b.tier === 'legend' ) );
	assert.equal( st.acceptBounty( board[ 0 ].id, 20261129 ), true );
	assert.equal( st.activeBounty.id, board[ 0 ].id );
	const target = st.activeBounty;
	for ( let i = 0; i < target.count; i ++ ) st.addFish( target.species, target.minKg + 0.5 );
	const sale = st.sell();
	assert.equal( sale.bonus, 0, 'main campaign bonus stays 0 after completion' );
	assert.equal( sale.bountyBonus, target.reward, 'accepted port bounty pays separate bounty bonus' );
	assert.equal( sale.completedBounty.id, target.id );
	assert.equal( st.bounties.completed, 1 );
	assert.equal( st.activeBounty, null );
	assert.equal( bountyRankTitle( 1 ), '港口特约钓手' );
	assert.equal( bountyRankTitle( 10 ), '黄金远海猎手' );
	assert.equal( st.refreshBounties(), true );
	assert.ok( rotatingBounties( st.bounties, 20261129 ).length === 3 );
	assert.equal( BOUNTY_POOL.every( ( b ) => Object.hasOwn( FISH, b.species ) ), true );

}

// ============================================================================
// 2. UI tabs/filters, photo overwrite retake, upgraded sonar, JSON save backup
// ============================================================================
{

	const mem = new Map(), storage = { getItem: ( k ) => mem.get( k ) ?? null, setItem: ( k, v ) => mem.set( k, v ) };
	const st = new GameState( storage );
	st.money = 420;
	st.orderIndex = 8;
	st.addFish( 'grunt', 0.9 );
	st.addFish( 'blueMarlin', 38 );
	const img1 = 'data:image/jpeg;base64,' + 'AAAA'.repeat( 48 );
	const img2 = 'data:image/jpeg;base64,' + 'BBBB'.repeat( 48 );
	assert.equal( st.recordFieldPhoto( 'turtle', { image: img1, x: 1, y: - 4, z: 2, hour: 10 } ), true );
	assert.equal( st.recordFieldPhoto( 'turtle', { image: img2, x: 2, y: - 5, z: 3, hour: 15 } ), false, 'default recordFieldPhoto keeps idempotency' );
	assert.equal( st.recordFieldPhoto( 'turtle', { image: img2, x: 2, y: - 5, z: 3, hour: 15 }, { overwrite: true } ), true, 'overwrite option replaces existing photo' );
	assert.equal( st.fieldPhotos.turtle.image, img2 );
	assert.equal( st.fieldPhotos.turtle.hour, 15 );

	// Blocked storage preserves previous photo on overwrite failure
	const failState = new GameState( { getItem: () => null, setItem() { throw new Error( 'quota' ); } } );
	failState.fieldPhotos.turtle = { image: img1, x: 1, y: - 4, z: 2, hour: 10 };
	assert.equal( failState.recordFieldPhoto( 'turtle', { image: img2, x: 2, y: - 5, z: 3, hour: 15 }, { overwrite: true } ), false );
	assert.equal( failState.fieldPhotos.turtle.image, img1, 'failed overwrite rolls back to prior photo' );

	// FieldCamera live retake flow
	const terrain = new TerrainData(), colliders = new Colliders();
	const camera = new PerspectiveCamera( 62, 16 / 9, 0.05, 500 );
	const pt = new Vector3( - 30, - 8, 100 );
	camera.position.copy( pt ).add( new Vector3( 0, 0, - 6 ) ); camera.lookAt( pt ); camera.updateMatrixWorld();
	const input = Object.assign( Object.create( Input.prototype ), { enabled: true, focused: true, interrupted: false, keys: new Set(), pressed: new Set() } );
	const uiStub = { _photo: true, helpOpen: false, panelOpen: false, _start: false, photoHint: { textContent: '' }, _pokePhotoHint() {} };
	const camGame = {
		state: st, hour: 17.5, fight: null, landing: null, rescueHold: 0,
		hud: { invOpen: false, standOpen: false, catchOpen: false }, worldMap: { open: false }, guide: { open: false },
		messages: [], toast( m ) { this.messages.push( m ); },
		app: {
			player: { mode: 'swim' }, camera, input, terrainData: terrain, colliders,
			wreckScene: { position: pt.clone().add( new Vector3( 0, - 2, 0 ) ), cavePosition: pt.clone().add( new Vector3( 100, 0, 0 ) ), jellyPositions: [] },
			ui: { ui: uiStub }, boatCtl: { capsized: false }, engine: { canvas: { width: 1280, height: 720 } },
		},
	};
	const fc = new FieldCamera( camGame );
	const prevDoc = globalThis.document;
	let currentImg = img1;
	globalThis.document = { createElement: () => ( { width: 0, height: 0, getContext: () => ( { drawImage() {} } ), toDataURL: () => currentImg } ) };
	try {

		input.pressed.add( 'KeyG' ); fc.update( 0.1 ); input.endFrame();
		assert.equal( fc.pending, 'wreck' ); assert.equal( fc.pendingOverwrite, false );
		assert.equal( fc.flush(), true );
		assert.equal( st.fieldPhotos.wreck.image, img1 );
		// Now aim again after cooldown and retake with new composition
		fc.cooldown = 0; currentImg = img2;
		fc.update( 0.1 );
		assert.match( uiStub.photoHint.textContent, /重拍覆盖/ );
		input.pressed.add( 'KeyG' ); fc.update( 0.1 ); input.endFrame();
		assert.equal( fc.pending, 'wreck' ); assert.equal( fc.pendingOverwrite, true );
		assert.equal( fc.flush(), true );
		assert.equal( st.fieldPhotos.wreck.image, img2, 'retake overwrote saved photo with new capture' );
		assert.match( camGame.messages.at( - 1 ), /已重拍更新/ );

	} finally {

		if ( prevDoc === undefined ) delete globalThis.document;
		else globalThis.document = prevDoc;

	}

	// JSON save export & import with strict validation and rollback
	st.boatId = 'offshore';
	st.spotLighthouseTarget( 'whale' );
	st.buyBait( 'glow' );
	const exported = st.exportSaveJSON();
	const fresh = new GameState( storage );
	const imp = fresh.importSaveJSON( exported );
	assert.equal( imp.ok, true );
	assert.equal( imp.summary.boatChanged, true, 'importing offshore save onto coastal state reports boatChanged' );
	assert.equal( fresh.money, st.money );
	assert.equal( fresh.fieldPhotos.wreck.image, img2 );
	assert.deepEqual( fresh.lighthouseLog.spotted, [ 'whale' ] );
	assert.equal( fresh.baits.stock.glow, 5 );
	assert.equal( fresh.importSaveJSON( '{not valid json' ).ok, false );
	assert.equal( fresh.importSaveJSON( '{}' ).ok, false );
	assert.equal( fresh.money, st.money, 'invalid import never corrupts live progress' );

	// Tabbed HUD & filter rendering
	const classList = { add() {}, remove() {}, toggle() {} };
	const hud = Object.assign( Object.create( GameHUD.prototype ), {
		game: { state: st, hour: 12, landmarks: {}, fishingContext: () => ( { tide: 0.45, rain: true, thunderstorm: false, bait: 'glow' } ) },
		_last: {}, inv: { innerHTML: '', querySelector: () => ( { onclick: null } ), querySelectorAll: () => [] },
		stand: { innerHTML: '', querySelector: () => ( { onclick: null } ), querySelectorAll: () => [] },
		invOpen: true, standOpen: false, vendor: { kind: 'buyer', name: '乔' },
		moneyEl: {}, coolerLabel: {}, coolerKg: {}, coolerBar: { style: {} }, coolerEl: { classList }, purse: { classList }, orderCard: {},
	} );
	hud.renderInventory();
	assert.match( hud.inv.innerHTML, /data-inv-tab="catch"/ );
	assert.match( hud.inv.innerHTML, /data-inv-tab="fish"/ );
	assert.match( hud.inv.innerHTML, /data-inv-tab="backup"/ );
	assert.match( hud.inv.innerHTML, /data-tab-panel="catch" >/ );
	assert.match( hud.inv.innerHTML, /data-tab-panel="backup" hidden>/ );
	assert.match( hud.inv.innerHTML, /大西洋蓝枪鱼/ );
	assert.match( hud.inv.innerHTML, /雨天活跃/ );
	hud.setInventoryTab( 'fish' );
	assert.match( hud.inv.innerHTML, /data-tab-panel="fish" >/ );
	assert.match( hud.inv.innerHTML, /data-tab-panel="catch" hidden>/ );
	hud.fishFilter = 'legendary';
	hud.renderInventory();
	assert.match( hud.inv.innerHTML, /深海剑鱼/ );
	assert.doesNotMatch( hud.inv.innerHTML, /images\/fish-realistic\/grunt\.png/, 'legendary filter hides non-legendary fish' );

}

// ============================================================================
// 3. Lighthouse spyglass + keeper stories, 3 legendary fish, 3 new radio events
// ============================================================================
{

	// Legendary 3D procedural geometry & fight balance
	assert.equal( LEGENDARY_FISH_IDS.length, 3 );
	assert.equal( ALL_FISH_IDS.length, FISH_IDS.length + 3 );
	for ( const id of LEGENDARY_FISH_IDS ) {

		assert.ok( Object.hasOwn( SPECIES, id ) && Object.hasOwn( SKIN, id ) && Object.hasOwn( PATTERN, id ) );
		const geom = fishGeometry( SPECIES[ id ], { lod: 0 } );
		assert.ok( geom.attributes.position.array.every( Number.isFinite ), id + ': finite procedural geometry' );
		assert.ok( geom.index.count > 300, id + ': detailed billfish mesh' );
		const lo = fishLengthCm( id, FISH[ id ].kg[ 0 ] ), hi = fishLengthCm( id, FISH[ id ].kg[ 1 ] );
		assert.ok( lo > 120 && hi > lo && hi < 300, id + ': realistic billfish size' );

	}
	// Legendary catches appear in offshore deep water when triggered
	const deep = habitatAt( { depth: 45, reefDist: 300, pierDist: 400 } );
	const seenLegend = new Set();
	for ( const hour of [ 12, 18.5, 22 ] ) {

		for ( let i = 0; i < 600; i ++ ) {

			const sp = pickSpecies( deep, hour, rng, { tide: 0.5, rain: true, thunderstorm: hour === 22, bait: hour === 22 ? 'glow' : 'lure', allowLegendary: true, hotspot: 'legend' } );
			if ( FISH[ sp ]?.legendary ) seenLegend.add( sp );

		}

	}
	assert.deepEqual( [ ...seenLegend ].sort(), [ ...LEGENDARY_FISH_IDS ].sort(), 'all 3 offshore legendaries bite under matching conditions' );

	// Fight balance: starter line loses to 35 kg blueMarlin, 80 lb line + drum reel lands it with careful tension
	const runFight = ( kg, lineKg, reelSpeed ) => {

		const g = new CatchMinigame( { species: 'blueMarlin', kg, lineKg, reelSpeed, distance: 20, rng } );
		let st = 'fighting';
		for ( let i = 0; i < 60 * 180 && st === 'fighting'; i ++ ) st = g.update( 1 / 60, g.tension < 0.68 && g.surge < 0.6 );
		return st;

	};
	assert.notEqual( runFight( 35, 7, 1.1 ), 'caught', 'starter line cannot land a 35 kg blue marlin' );
	assert.equal( runFight( 35, 78, 2.2 ), 'caught', '80 lb fluorocarbon line + drum reel lands a 35 kg blue marlin' );

	// Lighthouse spyglass & keeper stories
	const terrain = new TerrainData(), colliders = new Colliders();
	const camera = new PerspectiveCamera( 62, 16 / 9, 0.05, 2000 );
	const input = Object.assign( Object.create( Input.prototype ), { enabled: true, focused: true, interrupted: false, keys: new Set(), pressed: new Set(), wheel: 0 } );
	const player = { mode: 'walk', position: new Vector3(), busy: false, climbing: false };
	const app = { scene: new Scene(), terrainData: terrain, camera, colliders, input, player, localLights: { add() {} } };
	const world = new ExplorationWorld( app );
	assert.ok( world.spyglass && Number.isFinite( world.spyglass.y ), 'lighthouse gallery has brass spyglass mount' );
	const mem = new Map(), storage = { getItem: ( k ) => mem.get( k ) ?? null, setItem: ( k, v ) => mem.set( k, v ) };
	const state = new GameState( storage );
	let spyglassView = null;
	const game = { app, state, rod: { equipped: false }, secrets: { available: () => true, point: () => new Vector3(), hint: () => '' }, hud: { setSpyglass( v ) { spyglassView = v; } }, messages: [], toast( m ) { this.messages.push( m ); } };
	const ctl = game.landmarks = new LandmarksController( game, world );

	// Stand beside the brass spyglass and enter overlook mode
	player.position.copy( world.spyglass ).add( new Vector3( 0, - 1.38, - 1.1 ) );
	camera.position.copy( player.position ).add( new Vector3( 0, 1.62, 0 ) );
	camera.lookAt( world.spyglass ); camera.updateMatrixWorld();
	input.pressed.add( 'KeyG' ); ctl.update(); input.endFrame();
	assert.equal( ctl.spyglassActive, true );
	assert.equal( camera.fov, 18, 'spyglass zooms camera FOV to 18 degrees' );

	// Spot all 4 offshore targets and verify map integration & Keeper epilogue
	for ( const id of SPYGLASS_TARGET_IDS ) {

		const pt = ctl.spyglassTargetPoint( id );
		camera.lookAt( pt ); camera.updateMatrixWorld();
		input.pressed.add( 'KeyG' ); ctl.update(); input.endFrame();
		assert.ok( state.lighthouseLog.spotted.includes( id ), 'spyglass marked ' + id );

	}
	assert.equal( spyglassView?.active, true );
	assert.equal( ctl.spottedLocations().length, 4 );
	assert.ok( mapLocations( game ).some( ( e ) => e.id === 'spyglass-shoal' ), 'spotted shoal appears on world map' );
	assert.equal( isLighthouseKeeperComplete( state ), false, 'epilogue also requires lighting the lighthouse' );
	state.repairLighthouse();
	assert.equal( isLighthouseKeeperComplete( state ), true, 'lighting lighthouse + 4 sightings completes keeper story' );
	// Exit spyglass restores original FOV
	input.pressed.add( 'Escape' ); ctl.update(); input.endFrame();
	assert.equal( ctl.spyglassActive, false );
	assert.equal( camera.fov, 62, 'exiting spyglass restores original camera FOV' );

	// New dynamic offshore radio encounters
	const vState = new GameState( storage );
	vState.orderIndex = 4; // deep unlocked
	const boat = { group: new Group(), visualScale: new Vector3( 1.35, 1, 1.6 ) };
	const vPlayer = { mode: 'boat', position: new Vector3( 50, 1, 300 ), busy: false };
	const vApp = { scene: new Scene(), terrainData: terrain, colliders, camera, input, player: vPlayer, boat, gameState: vState, weather: { rain: false, thunderstorm: false }, settings: { timeOfDay: 12 },
		boatCtl: { position: vPlayer.position.clone(), quaternion: new Quaternion(), velocity: new Vector3(), capsized: false }, ui: { ui: {} } };
	const vGame = { app: vApp, state: vState, hour: 12, rod: { equipped: false }, hud: { invOpen: false, standOpen: false, catchOpen: false }, worldMap: { open: false }, guide: { open: false }, toast() {} };
	const vWorld = new VoyageWorld( vApp );
	const vCtl = new VoyageController( vGame, { world: vWorld, random: () => 0.45 } );
	for ( const [ type, reward ] of [ [ 'legendHunt', 40 ], [ 'stormBeacon', 35 ], [ 'pelagicBurst', 25 ] ] ) {

		assert.ok( Object.hasOwn( EVENT_TYPES, type ) );
		vState.voyage.event = null; vState.voyage.cooldown = 0;
		assert.equal( vState.voyageAction( 'offer', { type, site: 3, hour: 12 } ), true );
		assert.equal( vState.voyageAction( 'respond', { serial: vState.voyage.event.serial, hour: 12 } ), true );
		vWorld.update( 0.05, vState.voyage, vState, 12 );
		if ( type === 'stormBeacon' ) assert.equal( vWorld.weatherBuoy.visible, true );
		if ( type === 'legendHunt' ) assert.equal( vWorld.legendFin.visible, true );
		const moneyBefore = vState.money;
		const site = EVENT_SITES[ 3 ];
		vPlayer.position.set( site.x, 1, site.z - 5 );
		vApp.boatCtl.position.copy( vPlayer.position );
		camera.position.copy( vPlayer.position ).add( new Vector3( 0, 1, 0 ) );
		camera.lookAt( site.x, type === 'stormBeacon' ? 0.6 : - 0.8, site.z ); camera.updateMatrixWorld();
		input.pressed.add( 'KeyG' ); vCtl.eventInteraction(); input.endFrame();
		assert.equal( vState.money - moneyBefore, reward, type + ' pays exact encounter reward' );
		assert.equal( vState.voyage.event, null );

	}

}

// ============================================================================
// 4. Shader pipeline progress, Chinese compiling state & graphics profiles
// ============================================================================
{

	GPU.resetPipelineStats();
	const updates = [];
	GPU.onPipelineProgress = ( done, total ) => updates.push( [ done, total ] );
	const fakeDevice = {
		createComputePipelineAsync: async () => ( { ok: true } ),
		createRenderPipelineAsync: async () => ( { ok: true } ),
	};
	const savedDevice = GPU.device;
	GPU.device = fakeDevice;
	try {

		GPU.computePipeline( { label: 'test-c1' } );
		GPU.renderPipeline( { label: 'test-r1' } );
		await GPU.pipelinesReady();
		assert.equal( GPU.pipelineTotal, 2 );
		assert.equal( GPU.pipelineDone, 2 );
		assert.deepEqual( updates.at( - 1 ), [ 2, 2 ], 'pipeline progress callback reaches completion' );

	} finally {

		GPU.device = savedDevice;
		GPU.onPipelineProgress = null;

	}

	// Chinese shader compile status toggles is-compiling and formats detail counters
	const classes = new Set();
	const statusEl = { textContent: '' };
	const loader = {
		classList: { toggle( c, on ) { if ( on ) classes.add( c ); else classes.delete( c ); } },
		querySelector( sel ) { return sel === '.loader-status' ? statusEl : { style: {}, textContent: '' }; },
	};
	const prevDoc = globalThis.document, prevRaf = globalThis.requestAnimationFrame;
	globalThis.document = { getElementById: ( id ) => id === 'loader' ? loader : null };
	globalThis.requestAnimationFrame = () => 1;
	try {

		const ui = Object.create( UI.prototype );
		ui.setLoading( 0.36, '正在编译着色器…', 0.95 );
		assert.equal( classes.has( 'is-compiling' ), true, 'Chinese shader status activates compiling style' );
		ui.setLoadingDetail( 48, 120 );
		assert.equal( statusEl.textContent, '正在编译着色器 · 48 / 120' );

	} finally {

		if ( prevDoc === undefined ) delete globalThis.document;
		else globalThis.document = prevDoc;
		if ( prevRaf === undefined ) delete globalThis.requestAnimationFrame;
		else globalThis.requestAnimationFrame = prevRaf;

	}

	// Extended graphics extra prefs & low-power profile
	assert.deepEqual( normalizeGraphicsExtra( null ), { shadows: true, ssr: true, aa: 8 } );
	assert.deepEqual( normalizeGraphicsExtra( { shadows: false, ssr: false, aa: 99 } ), { shadows: false, ssr: false, aa: 8 } );
	const gStore = new Map(), gStorage = { getItem: ( k ) => gStore.get( k ) ?? null, setItem: ( k, v ) => gStore.set( k, v ) };
	saveGraphicsExtra( { shadows: false, ssr: false, aa: 4 }, gStorage );
	assert.deepEqual( loadGraphicsExtra( gStorage ), { shadows: false, ssr: false, aa: 4 } );
	const appMock = Object.assign( Object.create( App.prototype ), {
		settings: { qualityPreset: 'balanced', targetFPS: 60, renderScale: 1 },
		adaptiveResolution: { reset() {} },
		post: { scale: 1, aaMode: 'taa', taau: { jitterPhaseOverride: 8 }, motionBlur: { shutter: { value: 0.5 } }, setScale( v ) { this.scale = v; } },
		clouds: { resolutionScale: 1 },
		shadows: { enabled: true },
		waterMaterial: { params: { ssr: { value: 1 } } },
	} );
	appMock.applyLowPowerProfile();
	assert.equal( appMock.settings.qualityPreset, 'smooth' );
	assert.equal( appMock.settings.targetFPS, 30 );
	assert.equal( appMock.shadows.enabled, false );
	assert.equal( appMock.waterMaterial.params.ssr.value, 0 );
	assert.equal( appMock.post.taau.jitterPhaseOverride, 4 );
	appMock.resetGraphicsProfile();
	assert.equal( appMock.settings.qualityPreset, 'balanced' );
	assert.equal( appMock.settings.targetFPS, 60 );
	assert.equal( appMock.shadows.enabled, true );
	assert.equal( appMock.waterMaterial.params.ssr.value, 1 );

}

console.log( 'All enhancement checks passed: weather/tide bites, baits, port bounties, tabbed UI, photo retakes, JSON save backup, lighthouse spyglass & keeper stories, 3 offshore legendary billfish, 3 new radio events, shader compile progress and low-power graphics profile.' );
