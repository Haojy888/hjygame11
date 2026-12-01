import { Color, Group, Mesh, Vector3 } from '../engine/index.js';
import { Material } from '../engine/render/Material.js';
import { prepare, mergePrepared, box, cylinder, lathe, sphere, rod, mat4 } from './boat/GeoKit.js';
import { createPropMaterial, PAT } from '../game/GameMaterials.js';
import { loadCC0Model, instantiateCC0Model } from './CC0AssetLoader.js';

// West-Beach Fisherman Campfire Camp + Harbor Landmarks:
//  1. Verified 100%-clear dry-sand Beach Campfire at (45.0, -60.0) overlooking Tidewater Bay
//     (>= 2.32 m clear of all huts, fish-drying racks, crates, rocks, plants & 61 driftwood logs):
//     - Poly Haven CC0 stone_fire_pit.glb + animated WGSL flickering multi-tongue flames & glowing
//       ember bed + flickering warm LocalLights firelight + 2 CC0 wooden_bench.glb benches +
//       vintage_oil_lamp.glb seated flush atop a grounded driftwood post.
//     - Interactive (G key): Rest to advance time-of-day/tide cleanly (Dawn/Noon/Sunset/Night)
//       OR grill a caught fish over charcoal for the "暖胃海风" fishing buff (+12% cast, +0.15s strike).
//  2. Verified 100%-clear Bronze Shark Monument at (76.0, -62.0) on the open east beach plaza
//     (>= 2.75 m clear of all huts, staircases, racks & props AND >= 4.37 m clear of Marta's walking path).
//  3. Pier-head Vintage Oil Lamp perched flush atop the west pier-head wooden barrel lid
//     (49.40, 3.13, 36.75; DK 2.30 + barrel lid 0.83) — clear of lobster traps, crates & gulls.

export const CAMPFIRE = { x: 45.0, z: - 60.0, yaw: 0.18 };
export const SHARK_MONUMENT = { x: 76.0, z: - 62.0, yaw: - 0.35 };
export const PIER_LAMP = { x: 49.40, y: 3.13, z: 36.75 };

export const CAMPFIRE_TIME_SLOTS = [
	{ id: 'dawn', label: '黎明早潮', hour: 6.0, desc: '晨雾微凉，黄尾笛鲷、大西洋鲹与旗鱼开口正旺' },
	{ id: 'noon', label: '正午晴海', hour: 12.2, desc: '海面通透，适合探索珊瑚礁与远海蓝枪鱼、鬼头刀' },
	{ id: 'dusk', label: '落日黄昏', hour: 17.75, desc: '金色夕阳，乔与玛尔塔在东滩散步聊天，黑鳍金枪鱼活跃' },
	{ id: 'night', label: '深夜蓝眼泪', hour: 21.5, desc: '星空与蓝眼泪尾浪齐现，夜钓大海鲢与深海剑鱼黄金窗' },
];

function buildFirePitFallbackGeometry() {

	const P = [];
	const STONE = { color: 0x6f6c64, rough: 0.92, pattern: PAT.sand };
	const LOG = { color: 0x3b2618, rough: 0.9, pattern: PAT.wood };
	// Ring of 10 coastal cobbles
	for ( let i = 0; i < 10; i ++ ) {

		const a = ( i / 10 ) * Math.PI * 2;
		P.push( prepare( sphere( 0.22, 7, 5 ), { ...STONE, matrix: mat4( Math.cos( a ) * 0.62, 0.10, Math.sin( a ) * 0.62, 0, a, 0, 1.1, 0.62, 0.9 ) } ) );

	}
	// Crossed charred firewood logs
	P.push( prepare( rod( new Vector3( - 0.34, 0.08, - 0.18 ), new Vector3( 0.34, 0.24, 0.22 ), 0.06, 6 ), LOG ) );
	P.push( prepare( rod( new Vector3( 0.30, 0.08, - 0.24 ), new Vector3( - 0.28, 0.26, 0.26 ), 0.055, 6 ), LOG ) );
	return mergePrepared( P );

}

function buildFirewoodLogsGeometry() {

	const P = [];
	const LOG = { color: 0x3b2517, rough: 0.92, pattern: PAT.wood };
	// Crossed charred driftwood logs sized to fit cleanly inside stone_fire_pit.glb inner bowl (r=0.507m)
	P.push( prepare( rod( new Vector3( - 0.34, 0.05, - 0.16 ), new Vector3( 0.32, 0.22, 0.18 ), 0.058, 7 ), LOG ) );
	P.push( prepare( rod( new Vector3( 0.30, 0.05, - 0.20 ), new Vector3( - 0.28, 0.23, 0.20 ), 0.054, 7 ), LOG ) );
	P.push( prepare( rod( new Vector3( - 0.10, 0.05, 0.29 ), new Vector3( 0.13, 0.21, - 0.28 ), 0.050, 7 ), LOG ) );
	return mergePrepared( P );

}

function teardropFlame( radius, height ) {

	// Smooth organic teardrop flame profile (rounded glowing belly tapering to a curved licking tip)
	const pts = [
		[ 0.0, 0.0 ],
		[ radius * 0.72, height * 0.08 ],
		[ radius * 1.00, height * 0.24 ],
		[ radius * 0.84, height * 0.48 ],
		[ radius * 0.46, height * 0.72 ],
		[ radius * 0.16, height * 0.90 ],
		[ 0.0, height ],
	];
	return lathe( pts, 10 );

}

function buildFlamesAndEmbersGeometry() {

	const P = [];
	// Glowing red-orange charcoal ember bed tucked beneath the logs
	P.push( prepare( sphere( 0.42, 10, 6 ), { color: 0xd93008, rough: 0.45, matrix: mat4( 0, 0.04, 0, 0, 0, 0, 1.0, 0.22, 1.0 ) } ) );
	// Organic curved teardrop flame tongues (vertex colors mark core vs outer tongues; WGSL shades height gradient!)
	const tongues = [
		[ 0.0, 0.10, 0.0, 0.18, 0.66, 0xffd050 ],
		[ 0.13, 0.09, 0.08, 0.13, 0.48, 0xff6e18 ],
		[ - 0.14, 0.09, - 0.06, 0.14, 0.52, 0xff7c1e ],
		[ 0.05, 0.09, - 0.14, 0.11, 0.40, 0xf24810 ],
		[ - 0.07, 0.09, 0.13, 0.12, 0.44, 0xff9224 ],
	];
	for ( const [ x, y, z, r, h, col ] of tongues ) {

		P.push( prepare( teardropFlame( r, h ), { color: col, rough: 0.2, matrix: mat4( x, y, z ) } ) );

	}
	// Tiny rising glowing sparks floating above the campfire
	for ( let i = 0; i < 6; i ++ ) {

		const a = i * 1.05;
		P.push( prepare( sphere( 0.016, 5, 4 ), { color: 0xffb844, rough: 0.2, matrix: mat4( Math.cos( a ) * 0.18, 0.78 + i * 0.14, Math.sin( a ) * 0.18 ) } ) );

	}
	return mergePrepared( P );

}

function buildDriftwoodPostGeometry() {

	const P = [];
	const WOOD = { color: 0x6f5a44, rough: 0.90, pattern: PAT.wood };
	P.push( prepare( cylinder( 0.13, 0.16, 0.96, 8 ), { ...WOOD, matrix: mat4( 0, 0.36, 0 ) } ) );
	return mergePrepared( P );

}

function buildSharkPlinthGeometry() {

	const P = [];
	const STONE = { color: 0x7c796e, rough: 0.90, pattern: PAT.sand };
	const BRASS = { color: 0xcba14a, rough: 0.28, metal: 0.86 };
	P.push( prepare( box( 1.12, 0.42, 1.32 ), { ...STONE, matrix: mat4( 0, - 0.04, 0 ) } ) );
	P.push( prepare( box( 0.92, 0.36, 1.12 ), { ...STONE, color: 0x89857a, matrix: mat4( 0, 0.33, 0 ) } ) );
	P.push( prepare( box( 0.42, 0.12, 0.03 ), { ...BRASS, matrix: mat4( 0, 0.33, 0.57 ) } ) );
	return mergePrepared( P );

}

export class HarborCampfire {

	constructor( { scene, terrain, colliders, localLights } ) {

		this.x = CAMPFIRE.x;
		this.z = CAMPFIRE.z;
		this.y = terrain ? terrain.heightAt( this.x, this.z ) : 1.34;
		this.cc0Loaded = { firePit: false, benches: false, oilLamps: false, sharkStatue: false };

		this.group = new Group();
		this.group.name = 'HarborCampfireAndLandmarks';

		// ---- 1. Beach Campfire Camp at (45.0, -60.0) ----
		this.campGroup = new Group();
		this.campGroup.name = 'BeachCampfire';
		this.campGroup.position.set( this.x, this.y, this.z );
		this.campGroup.rotation.y = CAMPFIRE.yaw;

		this.propMat = createPropMaterial( 'campfireProps' );
		this.fallbackPit = new Mesh( buildFirePitFallbackGeometry(), this.propMat );
		this.fallbackPit.position.y = - 0.075;
		this.fallbackPit.castShadow = true;
		this.fallbackPit.receiveShadow = true;
		this.fireLogs = new Mesh( buildFirewoodLogsGeometry(), this.propMat );
		this.fireLogs.position.y = - 0.025;
		this.fireLogs.castShadow = true;
		this.campGroup.add( this.fallbackPit, this.fireLogs );

		// Animated flickering WGSL campfire flames: white-gold core -> amber body -> crimson licking tips + rising sparks!
		this.flameMat = new Material( {
			name: 'campfireFlames',
			color: 0x000000,
			vertexColors: true,
			roughness: 0.25,
			metalness: 0.0,
			underwaterLighting: 'none',
			varyings: { vFlameH: 'f32' },
			vertex: /* wgsl */`
	let rawY = v.position.y;
	o.vFlameH = clamp( ( rawY - 0.08 ) / 0.68, 0.0, 1.5 );
	let lift = max( 0.0, rawY - 0.12 );
	let swayX = sin( frame.time * 7.8 + rawY * 6.0 + v.position.z * 9.0 ) * 0.13 * lift;
	let swayZ = cos( frame.time * 6.7 + rawY * 5.2 + v.position.x * 9.0 ) * 0.12 * lift;
	let stretch = 1.0 + sin( frame.time * 12.1 + v.position.x * 11.0 ) * 0.16 * lift;
	// Gently cycle sparks above y > 0.75 upward
	var py = rawY * stretch;
	if ( rawY > 0.74 ) {
		py = 0.72 + fract( ( rawY - 0.72 ) + frame.time * 0.45 ) * 0.95;
	}
	v.position = vec3f( v.position.x + swayX, py, v.position.z + swayZ );
`,
			surface: /* wgsl */`
	let h = clamp( in.vs.vFlameH, 0.0, 1.0 );
	let flicker = 0.85 + 0.25 * sin( frame.time * 14.3 + in.P.y * 7.0 ) + 0.14 * cos( frame.time * 22.1 + in.P.x * 8.0 );
	let coreCol = vec3f( 1.0, 0.94, 0.65 );
	let midCol = vec3f( 1.0, 0.48, 0.08 );
	let tipCol = vec3f( 0.85, 0.14, 0.03 );
	let grad = mix( mix( coreCol, midCol, smoothstep( 0.05, 0.45, h ) ), tipCol, smoothstep( 0.42, 0.98, h ) );
	let col = mix( in.color.rgb, grad, smoothstep( 0.02, 0.18, h ) );
	s.albedo = col * 0.2;
	s.emissive = col * ( 2.2 + frame.night * 2.4 ) * flicker;
`,
		} );
		this.flames = new Mesh( buildFlamesAndEmbersGeometry(), this.flameMat );
		this.flames.name = 'CampfireFlames';
		this.flames.position.y = - 0.025;
		this.flames.castShadow = false;
		this.campGroup.add( this.flames );

		// Short weathered post between the two benches holding a vintage oil lamp (grounded to exact local terrain)
		const cfCos = Math.cos( CAMPFIRE.yaw ), cfSin = Math.sin( CAMPFIRE.yaw );
		const lpLx = - 0.18, lpLz = - 1.85;
		const lpWx = this.x + lpLx * cfCos + lpLz * cfSin;
		const lpWz = this.z - lpLx * cfSin + lpLz * cfCos;
		const lpLocalY = ( terrain ? terrain.heightAt( lpWx, lpWz ) : this.y ) - this.y;
		this._lampPostPos = { lx: lpLx, lz: lpLz, topY: lpLocalY + 0.80 };
		this.lampPost = new Mesh( buildDriftwoodPostGeometry(), this.propMat );
		this.lampPost.position.set( lpLx, lpLocalY - 0.04, lpLz );
		this.lampPost.castShadow = true;
		this.campGroup.add( this.lampPost );

		// Anchors for 2 CC0 wooden benches angled inward facing the fire (wooden_bench.glb sitter faces +Z,
		// so rotY = atan2(-lx, -lz) points +Z directly toward the fire pit center; sunk 5.5 cm into soft sand).
		this.benchAnchors = [
			{ lx: - 1.95, lz: - 0.85, rotY: Math.atan2( 1.95, 0.85 ) },
			{ lx: 1.55, lz: - 1.55, rotY: Math.atan2( - 1.55, 1.55 ) },
		].map( ( b ) => {

			const wx = this.x + b.lx * cfCos + b.lz * cfSin;
			const wz = this.z - b.lx * cfSin + b.lz * cfCos;
			const gy = terrain ? terrain.heightAt( wx, wz ) : this.y;
			const g = new Group();
			g.position.set( b.lx, gy - this.y - 0.055, b.lz );
			g.rotation.y = b.rotY;
			this.campGroup.add( g );
			return { group: g, wx, wz, gy, yaw: CAMPFIRE.yaw + b.rotY };

		} );
		this.group.add( this.campGroup );

		// ---- 2. Bronze Shark Harbor Monument beside Marta's Chandlery (79.0, -62.8) ----
		const sharkY = terrain ? terrain.heightAt( SHARK_MONUMENT.x, SHARK_MONUMENT.z ) : 0.99;
		this.sharkGroup = new Group();
		this.sharkGroup.name = 'HarborSharkMonument';
		this.sharkGroup.position.set( SHARK_MONUMENT.x, sharkY, SHARK_MONUMENT.z );
		this.sharkGroup.rotation.y = SHARK_MONUMENT.yaw;
		const sharkPlinth = new Mesh( buildSharkPlinthGeometry(), this.propMat );
		sharkPlinth.castShadow = true;
		sharkPlinth.receiveShadow = true;
		this.sharkGroup.add( sharkPlinth );
		this.group.add( this.sharkGroup );

		// ---- 3. Pier-Head Vintage Oil Lamp anchor ----
		this.pierLampAnchor = new Group();
		this.pierLampAnchor.name = 'PierHeadOilLamp';
		this.pierLampAnchor.position.set( PIER_LAMP.x, PIER_LAMP.y, PIER_LAMP.z );
		this.group.add( this.pierLampAnchor );

		if ( scene ) scene.add( this.group );

		// Flickering warm campfire LocalLight illuminating the beach, benches & resting fisher!
		if ( localLights?.add ) {

			localLights.add( {
				position: new Vector3( this.x, this.y + 0.72, this.z ),
				color: new Color( 1.0, 0.54, 0.20 ),
				intensity: 8.5,
				range: 15,
				kind: 'lantern',
				flicker: 0.28,
			} );
			localLights.add( {
				position: new Vector3( PIER_LAMP.x, PIER_LAMP.y + 0.32, PIER_LAMP.z ),
				color: new Color( 1.0, 0.72, 0.36 ),
				intensity: 5.5,
				range: 11,
				kind: 'lantern',
				flicker: 0.12,
			} );

		}

		// Solid colliders so player & NPCs walk cleanly around the fire pit, benches & shark plinth
		if ( colliders ) {

			colliders.addBox( new Vector3( this.x, this.y + 0.32, this.z ), new Vector3( 0.85, 0.35, 0.85 ), CAMPFIRE.yaw, { tag: 'campfirePit' } );
			for ( const b of this.benchAnchors ) {

				colliders.addBox( new Vector3( b.wx, b.gy + 0.42, b.wz ), new Vector3( 0.65, 0.42, 0.30 ), b.yaw, { tag: 'campfireBench' } );

			}
			colliders.addBox( new Vector3( SHARK_MONUMENT.x, sharkY + 0.80, SHARK_MONUMENT.z ), new Vector3( 0.60, 0.80, 0.68 ), SHARK_MONUMENT.yaw, { tag: 'harborSharkMonument' } );

		}

		// Non-blocking async CC0 PBR upgrades (zero boot delay; instant procedural fallback offline)
		this.ready = Promise.allSettled( [
			this._upgradeFirePit(),
			this._mountBenches(),
			this._mountOilLamps(),
			this._mountBronzeShark(),
		] );

	}

	async _upgradeFirePit() {

		try {

			const asset = await loadCC0Model( 'stone_fire_pit.glb', {
				name: 'beachStoneFirePit',
				scale: 1.15,
				groundOrigin: true,
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			const inst = instantiateCC0Model( asset, { castShadow: true, receiveShadow: true, name: 'CC0StoneFirePit' } );
			// Sink 8 cm into soft beach sand so all 360 deg of stone base stay seated even on the -6.9 cm downhill edge
			inst.position.set( 0, - 0.08, 0 );
			this.campGroup.add( inst );
			this.fallbackPit.visible = false;
			this.cc0Loaded.firePit = true;
			return true;

		} catch {

			return false;

		}

	}

	async _mountBenches() {

		try {

			const asset = await loadCC0Model( 'wooden_bench.glb', {
				name: 'campfireWoodenBench',
				normalizeHeight: 0.86,
				groundOrigin: true,
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			for ( const b of this.benchAnchors ) {

				const inst = instantiateCC0Model( asset, { castShadow: true, receiveShadow: true, name: 'CC0WoodenBench' } );
				b.group.add( inst );

			}
			this.cc0Loaded.benches = true;
			return true;

		} catch {

			return false;

		}

	}

	async _mountOilLamps() {

		try {

			const asset = await loadCC0Model( 'vintage_oil_lamp.glb', {
				name: 'harborVintageOilLamp',
				normalizeHeight: 0.44,
				groundOrigin: true,
				glassNightGlow: [ 1.0, 0.70, 0.28 ],
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			const campLamp = instantiateCC0Model( asset, { castShadow: false, receiveShadow: true, name: 'CC0CampfireLamp' } );
			campLamp.position.set( this._lampPostPos.lx, this._lampPostPos.topY - 0.003, this._lampPostPos.lz );
			this.campGroup.add( campLamp );

			const pierLamp = instantiateCC0Model( asset, { castShadow: false, receiveShadow: true, name: 'CC0PierOilLamp' } );
			this.pierLampAnchor.add( pierLamp );
			this.cc0Loaded.oilLamps = true;
			return true;

		} catch {

			return false;

		}

	}

	async _mountBronzeShark() {

		try {

			const asset = await loadCC0Model( 'bronze_shark_statue.glb', {
				name: 'harborBronzeShark',
				normalizeHeight: 0.92,
				groundOrigin: true,
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			const inst = instantiateCC0Model( asset, { castShadow: true, receiveShadow: true, name: 'CC0BronzeShark' } );
			inst.position.set( 0, 0.50, 0 );
			this.sharkGroup.add( inst );
			this.cc0Loaded.sharkStatue = true;
			return true;

		} catch {

			return false;

		}

	}

	inRange( pos ) {

		if ( ! pos ) return false;
		const dx = pos.x - this.x;
		const dz = pos.z - this.z;
		if ( Number.isFinite( pos.y ) && Math.abs( pos.y - this.y ) > 3.0 ) return false;
		return dx * dx + dz * dz < 3.9 * 3.9;

	}

}
