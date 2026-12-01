import { Group, Mesh, Matrix4, Quaternion, Vector3 } from '../engine/index.js';
import { standard } from '../materials/Materials.js';
import { prepare, mergePrepared, box, roundedBox, cylinder, rod, mat4 } from './boat/GeoKit.js';
import { createPropMaterial, PAT } from '../game/GameMaterials.js';
import { loadStallAssets, KitBuilder, LAYER, place } from '../game/StallKit.js';
import { loadCC0Model, instantiateCC0Model } from './CC0AssetLoader.js';
import { DiegeticSign, paintBrassHeader, paintBrassTrophyPlate, paintMarketChalkboard } from './DiegeticSign.js';
import { FishProps } from './fish/FishProps.js';
import { FISH, ALL_FISH_IDS, fishLengthCm } from '../game/FishTable.js';

// Harbor 3D Fish Trophy Wall ("港口鱼王标本墙"):
// - Sits on the open boardwalk edge across from Joe's Fish Stand at (58.6, -72.6, yaw = -1.65),
//   verified >= 2.1 m clear of all village posts, boardwalk rails, rocks & driftwood logs.
// - Weathered timber pavilion + dark cedar backboard + overhanging copper-patina eaves + brass header
//   + 2 night-glowing brass gallery lamps + 6 oval mahogany trophy plaques.
// - Dynamically mounts the player's top 6 record / legendary catches from `state.log` using real 3D
//   FishProps 'live' flared-fin geometry (one GPU instanced batch!).

export const TROPHY_WALL = { x: 58.6, z: - 72.6, yaw: - 1.65 };

// Six plaque centers in TrophyWall local space (+Z faces the boardwalk toward Joe's stand).
export const TROPHY_PLAQUES = [
	{ x: - 0.94, y: 1.88, z: 0.11 },
	{ x: 0.00, y: 1.88, z: 0.11 },
	{ x: 0.94, y: 1.88, z: 0.11 },
	{ x: - 0.94, y: 1.14, z: 0.11 },
	{ x: 0.00, y: 1.14, z: 0.11 },
	{ x: 0.94, y: 1.14, z: 0.11 },
];

const PARK = new Vector3( 0, - 2000, 0 );
// Model frame (nose +z, dorsal +y, left flank +x) -> wall plaque local frame:
// nose right (+X), dorsal up (+Y), right flank facing out toward viewer (+Z).
const TROPHY_POSE = new Matrix4().makeBasis(
	new Vector3( 0, 0, - 1 ),
	new Vector3( 0, 1, 0 ),
	new Vector3( 1, 0, 0 ),
);

const _m = new Matrix4();
const _local = new Matrix4();
const _world = new Matrix4();
const _p = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();

// Structural timber shell & awning roof (replaced cleanly by photoscanned StallKit once loaded -> zero Z-fighting!)
function buildPavilionShellGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const POST = { color: 0x6f5841, rough: 0.88, pattern: PAT.wood };
	const CEDAR = { color: 0x4b3423, rough: 0.84, pattern: PAT.woodX };
	const COPPER = { color: 0x456b62, rough: 0.52, metal: 0.55, pattern: PAT.rusty };

	// Two main side timber posts (top at y=2.60 cleanly below corrugated awning) + roof rafters
	for ( const s of [ - 1, 1 ] ) {

		add( box( 0.14, 2.40, 0.14 ), { ...POST, matrix: mat4( s * 1.56, 1.40, 0.02 ) } );
		add( box( 0.10, 0.10, 0.78 ), { ...POST, matrix: mat4( s * 1.56, 2.54, 0.20, 0.22 ) } );
		add( rod( new Vector3( s * 1.56, 2.18, 0.04 ), new Vector3( s * 1.56, 2.46, 0.44 ), 0.036, 0.036, 6 ), POST );

	}
	// Horizontal dark cedar backboard planks
	for ( let i = 0; i < 11; i ++ ) {

		const py = 0.74 + i * 0.155;
		const shade = i % 2 === 0 ? 0x4b3423 : 0x432e1f;
		add( box( 3.04, 0.144, 0.07 ), { ...CEDAR, color: shade, matrix: mat4( 0, py, 0.02 ) } );

	}
	// Pitched weathered copper-patina awning roof overhanging front (+Z)
	add( box( 3.56, 0.07, 1.02 ), { ...COPPER, matrix: mat4( 0, 2.66, 0.20, 0.22 ) } );
	return mergePrepared( P );

}

// Permanent non-overlapping trim: stone footing, cabinet frame, brass header, lamp arms, 6 oval mahogany plaques.
function buildPavilionTrimGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const TRIM = { color: 0x3b281b, rough: 0.80, pattern: PAT.woodX };
	const MAHOGANY = { color: 0x5c2416, rough: 0.42, pattern: PAT.woodX };
	const BRASS = { color: 0xcba14a, rough: 0.28, metal: 0.86 };
	const STONE = { color: 0x7b786e, rough: 0.92, pattern: PAT.sand };

	// Solid stone-and-timber plinth footing (sinks 0.25m into terrain to absorb local slope)
	add( box( 3.45, 0.42, 0.72 ), { ...STONE, matrix: mat4( 0, 0.02, 0.0 ) } );
	add( box( 3.24, 0.12, 0.54 ), { ...TRIM, matrix: mat4( 0, 0.26, 0.0 ) } );

	// Perimeter cabinet moulding frame & front eave fascia (pushed cleanly clear of scanned backboard)
	add( box( 3.16, 0.10, 0.13 ), { ...TRIM, matrix: mat4( 0, 2.40, 0.055 ) } );
	add( box( 3.16, 0.10, 0.13 ), { ...TRIM, matrix: mat4( 0, 0.64, 0.055 ) } );
	add( box( 0.09, 1.82, 0.13 ), { ...TRIM, matrix: mat4( - 1.54, 1.52, 0.055 ) } );
	add( box( 0.09, 1.82, 0.13 ), { ...TRIM, matrix: mat4( 1.54, 1.52, 0.055 ) } );
	add( box( 3.62, 0.08, 0.06 ), { ...TRIM, matrix: mat4( 0, 2.55, 0.70 ) } );

	// Engraved brass trophy wall header plaque
	add( roundedBox( 1.56, 0.22, 0.04, 0.015, 1 ), { ...MAHOGANY, matrix: mat4( 0, 2.42, 0.125 ) } );
	add( box( 1.44, 0.14, 0.025 ), { ...BRASS, matrix: mat4( 0, 2.42, 0.145 ) } );

	// Two brass gallery lamp arms mounted under the front eave
	for ( const lx of [ - 0.88, 0.88 ] ) {

		add( rod( new Vector3( lx, 2.52, 0.06 ), new Vector3( lx, 2.50, 0.50 ), 0.018, 0.016, 6 ), BRASS );
		add( cylinder( 0.08, 0.13, 0.07, 10 ), { ...BRASS, matrix: mat4( lx, 2.46, 0.50 ) } );

	}

	// Six carved mahogany oval plaques with brass rim trim & lower brass species plates
	for ( const pl of TROPHY_PLAQUES ) {

		add( cylinder( 0.34, 0.35, 0.045, 16 ), { ...MAHOGANY, matrix: mat4( pl.x, pl.y, pl.z - 0.02, Math.PI / 2, 0, 0, 1.24, 1.0, 0.72 ) } );
		add( cylinder( 0.365, 0.365, 0.025, 16 ), { ...BRASS, matrix: mat4( pl.x, pl.y, pl.z - 0.036, Math.PI / 2, 0, 0, 1.24, 1.0, 0.72 ) } );
		add( cylinder( 0.035, 0.035, 0.022, 10 ), { ...BRASS, matrix: mat4( pl.x, pl.y, pl.z + 0.005, Math.PI / 2 ) } );
		add( box( 0.36, 0.062, 0.022 ), { ...BRASS, matrix: mat4( pl.x, pl.y - 0.285, pl.z - 0.01 ) } );

	}

	return mergePrepared( P );

}

function buildLanternBulbsGeometry() {

	const P = [];
	const WARM = { color: 0xffd584, rough: 0.2 };
	for ( const lx of [ - 0.88, 0.88 ] ) {

		P.push( prepare( cylinder( 0.046, 0.038, 0.09, 8 ), { ...WARM, matrix: mat4( lx, 2.40, 0.50 ) } ) );

	}
	return mergePrepared( P );

}

function buildWhalePlinthGeometry() {

	const P = [];
	const STONE = { color: 0x7a776d, rough: 0.90, pattern: PAT.sand };
	const BRASS = { color: 0xcba14a, rough: 0.28, metal: 0.86 };
	// Two-tier carved coastal stone pedestal (extends 0.25m below y=0 to seat into sandy slope)
	P.push( prepare( box( 1.24, 0.42, 1.48 ), { ...STONE, matrix: mat4( 0, - 0.04, 0 ) } ) );
	P.push( prepare( box( 1.06, 0.38, 1.30 ), { ...STONE, color: 0x888479, matrix: mat4( 0, 0.34, 0 ) } ) );
	P.push( prepare( box( 0.48, 0.14, 0.03 ), { ...BRASS, matrix: mat4( 0, 0.34, 0.66 ) } ) );
	return mergePrepared( P );

}

// Upgrade the pavilion shell using Poly Haven scanned StallKit weathered wood & rusty corrugated iron
// while keeping the mahogany oval plaques & brass trim sharp on top.
function buildScannedShell( assets ) {

	const K = new KitBuilder( assets );
	const WALL = LAYER.WALL, DECK = LAYER.DECK, TIN = LAYER.TIN;
	// Posts & crossbeams tucked cleanly underneath the corrugated awning roof (+0.22 pitch)
	for ( const s of [ - 1, 1 ] ) {

		K.box( 0.15, 2.40, 0.15, place( s * 1.56, 1.40, 0.02 ), { layer: DECK, color: [ 0.85, 0.80, 0.74 ] } );
		K.box( 0.10, 0.10, 0.78, place( s * 1.56, 2.54, 0.20, 0, 0.22 ), { layer: DECK, color: [ 0.82, 0.78, 0.72 ], along: 'z' } );

	}
	// Photoscanned dark weathered cedar backboard behind the plaques
	K.box( 3.06, 1.72, 0.08, place( 0, 1.52, 0.015 ), { layer: WALL, color: [ 0.62, 0.56, 0.50 ], along: 'x' } );
	// Photoscanned corrugated weathered tin awning roof
	K.box( 3.60, 0.06, 1.04, place( 0, 2.68, 0.20, 0, 0.22 ), { layer: TIN, color: [ 0.76, 0.86, 0.82 ], along: 'z' } );
	return K.build();

}

// Display length scaled cleanly onto an ~0.82 m wide oval trophy plaque while preserving visual size hierarchy.
export function trophyDisplayLength( species, kg ) {

	const rawL = fishLengthCm( species, Math.max( 0.01, kg ) ) / 100;
	return Math.min( 0.76, Math.max( 0.34, 0.34 + Math.log1p( rawL * 1.4 ) * 0.24 ) );

}

export class TrophyWall {

	constructor( { scene, terrain, colliders } ) {

		this.x = TROPHY_WALL.x;
		this.z = TROPHY_WALL.z;
		this.yaw = TROPHY_WALL.yaw;
		this.y = terrain ? terrain.heightAt( this.x, this.z ) : 1.98;
		this.terrain = terrain;
		this.mounted = [];
		this.cc0Loaded = { shell: false, lanterns: false, whaleStatue: false, chalkboard: false };

		this.group = new Group();
		this.group.name = 'HarborTrophyWall';
		this.group.position.set( this.x, this.y, this.z );
		this.group.rotation.y = this.yaw;

		this.material = createPropMaterial( 'trophyWall' );
		this.shellMesh = new Mesh( buildPavilionShellGeometry(), this.material );
		this.shellMesh.name = 'TrophyPavilionShell';
		this.shellMesh.castShadow = true;
		this.shellMesh.receiveShadow = true;
		this.pavilion = new Mesh( buildPavilionTrimGeometry(), this.material );
		this.pavilion.name = 'TrophyPavilionTrim';
		this.pavilion.castShadow = true;
		this.pavilion.receiveShadow = true;
		this.group.add( this.shellMesh, this.pavilion );

		// Warm brass gallery bulbs illuminated softly from dusk through night (replaced by real CC0 Lantern_01 once loaded)
		this.bulbMaterial = standard( {
			name: 'trophyWallBulbs',
			color: 0x000000,
			vertexColors: true,
			roughness: 0.22,
			metalness: 0.0,
			underwaterLighting: 'none',
			surface: /* wgsl */`
	let glow = 0.28 + smoothstep( 0.08, 0.75, frame.night ) * 2.6;
	s.albedo = in.color.rgb * 0.25;
	s.emissive = in.color.rgb * glow;
`,
		} );
		this.bulbs = new Mesh( buildLanternBulbsGeometry(), this.bulbMaterial );
		this.bulbs.name = 'TrophyWallBulbs';
		this.group.add( this.bulbs );

		// Coastal stone pedestal beside the Trophy Wall ready for the CC0 Bronze Whale Harbor Monument
		const c = Math.cos( this.yaw ), sn = Math.sin( this.yaw );
		const toWorld = ( lx, lz ) => ( { x: this.x + lx * c + lz * sn, z: this.z - lx * sn + lz * c } );
		const whaleW = toWorld( 2.72, 0.15 );
		const whaleGroundY = terrain ? terrain.heightAt( whaleW.x, whaleW.z ) : this.y;
		this.whalePlinthGroup = new Group();
		this.whalePlinthGroup.name = 'HarborWhaleMonument';
		this.whalePlinthGroup.position.set( 2.72, whaleGroundY - this.y, 0.15 );
		this.whalePlinthGroup.rotation.y = 0.22;
		const plinthMesh = new Mesh( buildWhalePlinthGeometry(), this.material );
		plinthMesh.castShadow = true;
		plinthMesh.receiveShadow = true;
		this.whalePlinthGroup.add( plinthMesh );
		this.group.add( this.whalePlinthGroup );

		// Harbor Fish Market Standing Chalkboard anchor on the approach beside Joe's stall
		// (sunk 4.5 cm into soft sand so all four A-frame wooden feet seat cleanly on the beach slope)
		const boardW = toWorld( - 2.18, 0.48 );
		const boardGroundY = terrain ? terrain.heightAt( boardW.x, boardW.z ) : this.y;
		this.chalkboardAnchor = new Group();
		this.chalkboardAnchor.name = 'HarborMarketChalkboard';
		this.chalkboardAnchor.position.set( - 2.18, boardGroundY - this.y - 0.045, 0.48 );
		this.chalkboardAnchor.rotation.y = 0.26;
		this.group.add( this.chalkboardAnchor );

		// Diegetic dynamic 3D signage: engraved brass header + 6 live species plates + live market chalkboard slate!
		this.headerSign = new DiegeticSign( {
			width: 1.42, height: 0.135, canvasW: 512, canvasH: 64,
			name: 'TrophyWallHeaderSign', fallbackColor: 0xcba14a, roughness: 0.30, metalness: 0.82,
		} );
		this.headerSign.mesh.position.set( 0, 2.42, 0.160 );
		this.headerSign.redraw( 'header', paintBrassHeader );
		this.group.add( this.headerSign.mesh );

		this.plateSigns = TROPHY_PLAQUES.map( ( pl, i ) => {

			const sign = new DiegeticSign( {
				width: 0.35, height: 0.058, canvasW: 320, canvasH: 80,
				name: 'TrophyPlateSign:' + i, fallbackColor: 0xcba14a, roughness: 0.32, metalness: 0.80,
			} );
			sign.mesh.position.set( pl.x, pl.y - 0.285, pl.z + 0.004 );
			sign.redraw( 'empty', ( ctx, w, h ) => paintBrassTrophyPlate( ctx, w, h, null ) );
			this.group.add( sign.mesh );
			return sign;

		} );

		this.marketSign = new DiegeticSign( {
			width: 0.62, height: 0.86, canvasW: 448, canvasH: 620,
			name: 'HarborMarketChalkSign', fallbackColor: 0x202a27, roughness: 0.88, metalness: 0.02, emissiveBoost: 0.16,
		} );
		// Centered flush on the front slate panel of standing_chalkboard.glb (apex y=1.34, foot z=+0.337 -> slope 0.246 rad)
		this.marketSign.mesh.position.set( 0, 0.86, 0.145 );
		this.marketSign.mesh.rotation.x = - 0.246;
		this.chalkboardAnchor.add( this.marketSign.mesh );

		if ( scene ) scene.add( this.group );

		if ( colliders ) {

			colliders.addBox(
				new Vector3( this.x, this.y + 1.32, this.z ),
				new Vector3( 1.68, 1.32, 0.42 ),
				this.yaw,
				{ tag: 'trophyWall' },
			);
			colliders.addBox(
				new Vector3( whaleW.x, whaleGroundY + 0.85, whaleW.z ),
				new Vector3( 0.65, 0.85, 0.78 ),
				this.yaw + 0.25,
				{ tag: 'harborWhaleMonument' },
			);
			colliders.addBox(
				new Vector3( boardW.x, boardGroundY + 0.65, boardW.z ),
				new Vector3( 0.48, 0.65, 0.42 ),
				this.yaw + 0.32,
				{ tag: 'harborMarketBoard' },
			);

		}

		// World transform of the wall group
		this.baseMatrix = new Matrix4().makeRotationY( this.yaw ).setPosition( this.x, this.y, this.z );

		// Single FishProps batch holding 1 'live' flared-fin trophy slot per catchable species (21 slots)
		const fp = this.props = new FishProps();
		this.slotBySpecies = {};
		const parkMat = new Matrix4().makeTranslation( PARK.x, PARK.y, PARK.z );
		ALL_FISH_IDS.forEach( ( id, i ) => {

			const model = FISH[ id ].model;
			fp.add( 'live', model, parkMat, 'flat', 0.45, {
				cloudy: 0.02,
				wet: 0.82,
				curl: 0,
				sag: 0,
				jaw: 0.14,
			} );
			this.slotBySpecies[ id ] = i;

		} );
		this.fishMesh = fp.build();
		this.fishMesh.name = 'TrophyWallFish';
		if ( scene ) scene.add( this.fishMesh );

		// Non-blocking async CC0 PBR visual upgrades (zero boot delay; clean procedural fallback if offline)
		this.ready = Promise.allSettled( [
			this._upgradeScannedShell(),
			this._upgradeBrassLanterns(),
			this._mountBronzeWhale(),
			this._mountMarketChalkboard(),
		] );

	}

	async _upgradeScannedShell() {

		try {

			if ( ! globalThis.__assetFile && ( typeof fetch !== 'function' || typeof createImageBitmap !== 'function' ) ) return false;
			const assets = await loadStallAssets();
			if ( ! assets ) return false;
			const scanned = new Mesh( buildScannedShell( assets ), assets.material );
			scanned.name = 'TrophyPavilionScanned';
			scanned.castShadow = true;
			scanned.receiveShadow = true;
			this.group.add( scanned );
			this.shellMesh.visible = false; // cleanly swap out fallback shell so zero Z-fighting occurs!
			this.cc0Loaded.shell = true;
			return true;

		} catch {

			return false;

		}

	}

	async _upgradeBrassLanterns() {

		try {

			const asset = await loadCC0Model( 'brass_lantern.glb', {
				name: 'trophyBrassLantern',
				normalizeHeight: 0.36,
				groundOrigin: true,
				glassNightGlow: [ 1.0, 0.78, 0.36 ],
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			for ( const lx of [ - 0.88, 0.88 ] ) {

				const inst = instantiateCC0Model( asset, { castShadow: false, receiveShadow: true, name: 'CC0BrassLantern' } );
				inst.position.set( lx, 2.12, 0.50 );
				this.group.add( inst );

			}
			this.bulbs.visible = false;
			this.cc0Loaded.lanterns = true;
			return true;

		} catch {

			return false;

		}

	}

	async _mountBronzeWhale() {

		try {

			const asset = await loadCC0Model( 'bronze_whale_statue.glb', {
				name: 'harborBronzeWhale',
				normalizeHeight: 1.24,
				groundOrigin: true,
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			const inst = instantiateCC0Model( asset, { castShadow: true, receiveShadow: true, name: 'CC0BronzeWhale' } );
			inst.position.set( 0, 0.52, 0 );
			this.whalePlinthGroup.add( inst );
			this.cc0Loaded.whaleStatue = true;
			return true;

		} catch {

			return false;

		}

	}

	async _mountMarketChalkboard() {

		try {

			const asset = await loadCC0Model( 'standing_chalkboard.glb', {
				name: 'harborMarketChalkboard',
				normalizeHeight: 1.34,
				groundOrigin: true,
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			const inst = instantiateCC0Model( asset, { castShadow: true, receiveShadow: true, name: 'CC0StandingChalkboard' } );
			this.chalkboardAnchor.add( inst );
			this.cc0Loaded.chalkboard = true;
			return true;

		} catch {

			return false;

		}

	}

	// Synchronize mounted 3D fish trophies from `state.log`: picks top 6 record / legendary species.
	syncFromLog( log = {} ) {

		const ranked = [];
		for ( const id of ALL_FISH_IDS ) {

			const entry = log?.[ id ];
			if ( ! entry || ! ( entry.count > 0 ) || ! ( entry.bestKg > 0 ) ) continue;
			const spec = FISH[ id ];
			const score = ( spec.legendary ? 1000 : 0 ) + entry.bestKg;
			ranked.push( {
				species: id,
				name: spec.name,
				sci: spec.sci,
				legendary: !! spec.legendary,
				bestKg: entry.bestKg,
				bestCm: entry.bestCm ?? Math.round( fishLengthCm( id, entry.bestKg ) ),
				count: entry.count,
				score,
			} );

		}
		ranked.sort( ( a, b ) => b.score - a.score || b.bestKg - a.bestKg );
		const top = ranked.slice( 0, TROPHY_PLAQUES.length );

		// Park every species slot below the world first
		for ( const id of ALL_FISH_IDS ) {

			this._writeSlot( this.slotBySpecies[ id ], PARK, new Quaternion(), 0.4, 0 );

		}

		const mounted = [];
		top.forEach( ( item, slotIndex ) => {

			const plaque = TROPHY_PLAQUES[ slotIndex ];
			const displayL = trophyDisplayLength( item.species, item.bestKg );
			const model = FISH[ item.species ].model;
			const halfThick = FishProps.restHeight( model, displayL );
			const curl = slotIndex % 2 === 0 ? 0.15 : - 0.15;

			// Local plaque transform pushed forward by fish half-thickness so it sits flush on mahogany
			_local.makeTranslation( plaque.x, plaque.y, plaque.z + halfThick + 0.024 );
			_world.multiplyMatrices( this.baseMatrix, _local );
			_m.multiplyMatrices( _world, TROPHY_POSE );
			_m.decompose( _p, _q, _s );

			this._writeSlot( this.slotBySpecies[ item.species ], _p, _q, displayL, curl );
			mounted.push( {
				...item,
				slot: slotIndex,
				displayL,
				worldPos: _p.clone(),
			} );

		} );

		this.mounted = mounted;
		this.props.batch.upload();
		// Dynamically engrave all 6 brass nameplates with the live mounted fish names & record kg!
		for ( let i = 0; i < ( this.plateSigns?.length || 0 ); i ++ ) {

			const m = mounted[ i ] || null;
			const key = m ? `${ m.species }:${ m.bestKg.toFixed( 2 ) }` : 'empty';
			this.plateSigns[ i ].redraw( key, ( ctx, w, h ) => paintBrassTrophyPlate( ctx, w, h, m ) );

		}
		return mounted;

	}

	updateMarketBoard( report ) {

		if ( ! this.marketSign || ! report ) return false;
		return this.marketSign.redraw( report.key, ( ctx, w, h ) => paintMarketChalkboard( ctx, w, h, report ) );

	}

	_writeSlot( index, pos, quat, length, curl ) {

		const fp = this.props;
		const D = fp.batch.data;
		const o = index * 16;
		D[ o ] = pos.x;
		D[ o + 1 ] = pos.y;
		D[ o + 2 ] = pos.z;
		D[ o + 3 ] = length;
		D[ o + 4 ] = quat.x;
		D[ o + 5 ] = quat.y;
		D[ o + 6 ] = quat.z;
		D[ o + 7 ] = quat.w;
		D[ o + 9 ] = curl;
		D[ o + 10 ] = 0;
		D[ o + 11 ] = 0.16;
		fp.pos[ index * 4 ] = pos.x;
		fp.pos[ index * 4 + 1 ] = pos.y;
		fp.pos[ index * 4 + 2 ] = pos.z;
		fp.pos[ index * 4 + 3 ] = length;

	}

	inRange( pos ) {

		if ( ! pos ) return false;
		const dx = pos.x - this.x;
		const dz = pos.z - this.z;
		if ( Number.isFinite( pos.y ) && Math.abs( pos.y - this.y ) > 3.0 ) return false;
		return dx * dx + dz * dz < 3.8 * 3.8;

	}

}
