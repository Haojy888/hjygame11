import { BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from '../engine/index.js';
import { standard } from '../materials/Materials.js';
import { prepare, mergePrepared, box, roundedBox, cylinder, rod, mat4 } from './boat/GeoKit.js';
import { loadCC0Model, instantiateCC0Model } from './CC0AssetLoader.js';
import { waterRipples } from '../ocean/WaterRipples.js';
import { WORLD } from './WorldLayout.js';
import { LIGHTHOUSE } from '../game/ExplorationLandmarks.js';
import { STATION, BUOY } from '../game/Voyage.js';

// Autonomous AI maritime fishing traffic & CC0 channel beacon buoys cruising Tidewater Bay:
// - 3 sculpted local fishing vessels ("海燕号", "礁影号", "远潮号") + 1 classic CC0 wooden sailing
//   vessel ("信风号", Poly Haven dutch_ship_medium.glb) patrolling verified deep-water circuits
//   with realistic heave/pitch/roll on waves, glowing dusk/night nav lights, bow spray & ripples,
//   COLREGs starboard avoidance around the player's boat, and friendly foghorn salutes / replies.
// - 2 bobbing CC0 marine channel beacon buoys ("东港航道灯浮", "珊瑚礁外沿灯浮", Poly Haven
//   ocean_buoy.glb) marking harbor approaches with rhythmic flashing night lights.

const V = ( x, y, z ) => new Vector3( x, y, z );

export const HARBOR_BUOYS = [
	{ id: 'harbor-channel', name: '东港出海口灯浮', x: 76, z: 56, phase: 0.4 },
	{ id: 'reef-outer', name: '珊瑚礁外沿灯浮', x: - 42, z: 132, phase: 2.1 },
];

// Fixed maritime hazards AI vessels also avoid when evading the player so they can never be herded into structures
const SEA_HAZARDS = [
	{ x: WORLD.pier.x, z: 36.5, r: 20 },
	{ x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 28 },
	{ x: STATION.x, z: STATION.z, r: 22 },
	{ x: BUOY.x, z: BUOY.z, r: 8 },
	...HARBOR_BUOYS.map( ( b ) => ( { x: b.x, z: b.z, r: 8 } ) ),
	...[ [ - 155, 185 ], [ - 182, 218 ], [ 76, 193 ], [ 152, 290 ] ].map( ( [ x, z ] ) => ( { x, z, r: 8 } ) ),
];

// Verified obstacle-free deep-water circuits (every route maintains >= 13.5 m clearance from ALL
// 114 offshore rocks, channel buoys, Lighthouse, Observatory Station, Wreck Site, coastal & diving
// landmarks, pier head & boat dock, and >= 5.15 m water depth even at spring low tide -0.55 m).
export const AI_VESSEL_ROUTES = [
	{
		id: 'petrel',
		name: '海燕号',
		role: '东湾近海拖网艇',
		scale: 1.0,
		speed: 4.4,
		hullColor: 0xf0ebe0,
		stripeColor: 0xc2492c,
		cabinColor: 0xf4f2eb,
		gantry: false,
		waypoints: [
			[ 70, 90 ], [ 62, 166 ], [ 50, 206 ], [ 34, 186 ], [ 42, 126 ], [ 50, 88 ],
		],
	},
	{
		id: 'reefrunner',
		name: '礁影号',
		role: '珊瑚礁外沿钓艇',
		scale: 0.94,
		speed: 4.9,
		hullColor: 0xe9eee8,
		stripeColor: 0x26756d,
		cabinColor: 0xf2f0e8,
		gantry: false,
		waypoints: [
			[ - 88, 152 ], [ - 126, 178 ], [ - 134, 242 ], [ - 96, 266 ], [ - 88, 212 ],
		],
	},
	{
		id: 'deeptrawler',
		name: '远潮号',
		role: '远海深水渔船',
		scale: 1.32,
		speed: 5.5,
		hullColor: 0x214969,
		stripeColor: 0xd99b2a,
		cabinColor: 0xf2efe6,
		gantry: true,
		waypoints: [
			[ 58, 234 ], [ 68, 318 ], [ 46, 376 ], [ - 42, 372 ], [ - 54, 304 ], [ - 12, 238 ],
		],
	},
	{
		id: 'tradewind',
		name: '信风号',
		role: '远海双桅古木帆船',
		scale: 1.0,
		speed: 4.2,
		hullColor: 0x5c3c24,
		stripeColor: 0xcba14a,
		cabinColor: 0xefe7d6,
		gantry: false,
		cc0Model: 'sailing_ship.glb',
		waypoints: [
			[ 118, 395 ], [ 185, 462 ], [ 88, 518 ], [ - 68, 508 ], [ - 132, 438 ], [ - 45, 392 ], [ 45, 390 ],
		],
	},
];

// Build a clean lofted multi-station hull (smooth flared Downeast bow, vertical stem, flat transom).
function buildLoftedHull( stations, zList, { color, rough = 0.36 } ) {

	const pos = [], idx = [];
	const rings = stations.map( ( st, si ) => {

		const z = zList[ si ];
		const ring = [];
		for ( let i = 0; i < st.length; i ++ ) ring.push( [ st[ i ][ 0 ], st[ i ][ 1 ], z ] );
		for ( let i = st.length - 1; i >= 0; i -- ) ring.push( [ - st[ i ][ 0 ], st[ i ][ 1 ], z ] );
		return ring;

	} );
	const stride = rings[ 0 ].length;
	for ( const r of rings ) for ( const p of r ) pos.push( p[ 0 ], p[ 1 ], p[ 2 ] );
	for ( let s = 0; s < rings.length - 1; s ++ ) {

		const a0 = s * stride, b0 = ( s + 1 ) * stride;
		for ( let j = 0; j < stride; j ++ ) {

			const jn = ( j + 1 ) % stride;
			idx.push( a0 + j, b0 + j, b0 + jn, a0 + j, b0 + jn, a0 + jn );

		}

	}
	const cIdx = pos.length / 3;
	pos.push( 0, 0.32, zList[ 0 ] );
	for ( let j = 0; j < stride; j ++ ) idx.push( cIdx, ( j + 1 ) % stride, j );

	const g = new BufferGeometry();
	g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	g.setIndex( idx );
	g.computeVertexNormals();
	return prepare( g, { color, rough } );

}

// Build a clean sculpted Downeast trawler / fishing boat in local boat frame (+Z bow, +Y up).
function buildAiBoatGeometry( { hullColor, stripeColor, cabinColor, gantry } ) {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const HULL = { color: hullColor, rough: 0.36 };
	const STRIPE = { color: stripeColor, rough: 0.38 };
	const BOTTOM = { color: 0x6e2018, rough: 0.65 };
	const CABIN = { color: cabinColor, rough: 0.36 };
	const GLASS = { color: 0x162936, rough: 0.14, metal: 0.35 };
	const WOOD = { color: 0x8d633a, rough: 0.68 };
	const STEEL = { color: 0xc2cfd6, rough: 0.26, metal: 0.9 };
	const ORANGE = { color: 0xe95c1c, rough: 0.55 };

	// Lofted naval hull from flat transom (z=-3.1) through midships to flared bow stem (z=+4.1)
	const zPos = [ - 3.10, - 1.80, 0.20, 2.00, 3.25, 4.10 ];
	const upperStations = [
		[ [ 0.0, 0.02 ], [ 1.08, 0.06 ], [ 1.22, 0.72 ], [ 1.06, 0.72 ] ],
		[ [ 0.0, 0.02 ], [ 1.20, 0.06 ], [ 1.32, 0.76 ], [ 1.15, 0.76 ] ],
		[ [ 0.0, 0.02 ], [ 1.24, 0.06 ], [ 1.36, 0.82 ], [ 1.18, 0.82 ] ],
		[ [ 0.0, 0.02 ], [ 0.96, 0.08 ], [ 1.16, 0.92 ], [ 0.98, 0.92 ] ],
		[ [ 0.0, 0.05 ], [ 0.44, 0.14 ], [ 0.66, 1.04 ], [ 0.52, 1.04 ] ],
		[ [ 0.0, 0.12 ], [ 0.04, 0.24 ], [ 0.06, 1.14 ], [ 0.02, 1.14 ] ],
	];
	const bottomStations = [
		[ [ 0.0, - 0.42 ], [ 0.94, - 0.28 ], [ 1.08, 0.06 ] ],
		[ [ 0.0, - 0.48 ], [ 1.08, - 0.30 ], [ 1.20, 0.06 ] ],
		[ [ 0.0, - 0.50 ], [ 1.12, - 0.30 ], [ 1.24, 0.06 ] ],
		[ [ 0.0, - 0.44 ], [ 0.84, - 0.24 ], [ 0.96, 0.08 ] ],
		[ [ 0.0, - 0.30 ], [ 0.36, - 0.12 ], [ 0.44, 0.14 ] ],
		[ [ 0.0, - 0.10 ], [ 0.03, 0.00 ], [ 0.04, 0.24 ] ],
	];
	P.push( buildLoftedHull( upperStations, zPos, HULL ) );
	P.push( buildLoftedHull( bottomStations, zPos, BOTTOM ) );

	// Crisp sheer stripe band along port & starboard topsides
	for ( const s of [ - 1, 1 ] ) {

		add( rod( V( s * 1.21, 0.64, - 3.05 ), V( s * 1.34, 0.74, 0.20 ), 0.055, 6 ), STRIPE );
		add( rod( V( s * 1.34, 0.74, 0.20 ), V( s * 1.14, 0.84, 2.00 ), 0.055, 6 ), STRIPE );
		add( rod( V( s * 1.14, 0.84, 2.00 ), V( s * 0.08, 1.05, 4.02 ), 0.048, 6 ), STRIPE );

	}
	// Raised foredeck & wooden working aft deck
	add( box( 1.92, 0.08, 1.85 ), { ...CABIN, matrix: mat4( 0, 0.84, 2.15, - 0.08 ) } );
	add( box( 2.24, 0.10, 3.65 ), { ...WOOD, matrix: mat4( 0, 0.48, - 1.18 ) } );
	// Stainless bow safety rail
	for ( const s of [ - 1, 1 ] ) {

		add( rod( V( s * 0.98, 1.18, 1.95 ), V( s * 0.14, 1.38, 3.92 ), 0.022, 6 ), STEEL );
		add( rod( V( s * 0.98, 0.88, 1.95 ), V( s * 0.98, 1.18, 1.95 ), 0.02, 6 ), STEEL );
		add( rod( V( s * 0.56, 0.98, 3.00 ), V( s * 0.56, 1.28, 3.00 ), 0.02, 6 ), STEEL );

	}
	// Forward wheelhouse + brow roof + dark bridge windows
	add( roundedBox( 1.92, 1.22, 2.05, 0.08, 1 ), { ...CABIN, matrix: mat4( 0, 1.28, 0.92 ) } );
	add( roundedBox( 2.14, 0.11, 2.48, 0.04, 1 ), { ...CABIN, matrix: mat4( 0, 1.94, 0.88 ) } );
	add( box( 1.70, 0.44, 0.08 ), { ...GLASS, matrix: mat4( 0, 1.48, 1.94, - 0.08 ) } );
	for ( const s of [ - 1, 1 ] ) {

		add( box( 0.06, 0.42, 1.25 ), { ...GLASS, matrix: mat4( s * 0.96, 1.48, 0.92 ) } );
		// Side orange buoy / fender
		add( cylinder( 0.11, 0.11, 0.46, 8 ), { ...ORANGE, matrix: mat4( s * 1.35, 0.50, - 0.45 ) } );
		add( cylinder( 0.11, 0.11, 0.46, 8 ), { ...ORANGE, matrix: mat4( s * 1.26, 0.50, - 1.95 ) } );

	}
	// Roof mast, crossbar & marine radar dome
	add( rod( V( 0, 1.98, 0.42 ), V( 0, 3.48, 0.35 ), 0.045, 8 ), CABIN );
	add( box( 0.85, 0.04, 0.05 ), { ...CABIN, matrix: mat4( 0, 3.05, 0.37 ) } );
	add( cylinder( 0.24, 0.24, 0.16, 10 ), { ...CABIN, matrix: mat4( 0, 2.12, 1.25 ) } );
	// Aft fish crate & outboard
	add( roundedBox( 0.68, 0.42, 0.52, 0.04, 1 ), { ...STRIPE, matrix: mat4( 0.55, 0.74, - 1.85 ) } );
	add( roundedBox( 0.55, 0.36, 0.46, 0.04, 1 ), { ...ORANGE, matrix: mat4( - 0.58, 0.70, - 2.1 ) } );
	add( box( 0.52, 0.52, 0.48 ), { color: 0x26313a, rough: 0.4, metal: 0.5, matrix: mat4( 0, 0.62, - 3.16 ) } );

	// Offshore trawler A-frame stern gantry & twin outrigger booms
	if ( gantry ) {

		for ( const s of [ - 1, 1 ] ) {

			add( rod( V( s * 1.12, 0.65, - 2.65 ), V( s * 0.75, 2.65, - 2.95 ), 0.05, 8 ), STEEL );
			add( rod( V( s * 1.05, 1.65, 0.45 ), V( s * 2.55, 2.75, - 0.55 ), 0.032, 6 ), STEEL );

		}
		add( rod( V( - 0.75, 2.65, - 2.95 ), V( 0.75, 2.65, - 2.95 ), 0.055, 8 ), STEEL );

	}
	return mergePrepared( P );

}

// Emissive navigation & warm cabin lights (automatically brighten at dusk / night via frame.night)
function buildAiBoatGlowGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	// Port red (+X) and starboard green (-X) sidelights on the mast spreader
	add( box( 0.08, 0.08, 0.10 ), { color: 0xff2618, rough: 0.2, matrix: mat4( 0.46, 3.08, 0.40 ) } );
	add( box( 0.08, 0.08, 0.10 ), { color: 0x18ff66, rough: 0.2, matrix: mat4( - 0.46, 3.08, 0.40 ) } );
	// Masthead white steaming light + stern white light
	add( cylinder( 0.045, 0.045, 0.09, 8 ), { color: 0xfff3d4, rough: 0.2, matrix: mat4( 0, 3.50, 0.35 ) } );
	add( cylinder( 0.035, 0.035, 0.07, 8 ), { color: 0xfff3d4, rough: 0.2, matrix: mat4( 0, 1.02, - 3.05 ) } );
	// Warm amber wheelhouse interior glow strip
	add( box( 1.56, 0.22, 0.05 ), { color: 0xffbe68, rough: 0.3, matrix: mat4( 0, 1.44, 1.99 ) } );
	return mergePrepared( P );

}

function buildBuoyFallbackGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	add( cylinder( 0.52, 0.56, 0.65, 10 ), { color: 0xb83424, rough: 0.45, matrix: mat4( 0, 0.05, 0 ) } );
	add( cylinder( 0.24, 0.36, 1.35, 8 ), { color: 0xd9d5c8, rough: 0.5, matrix: mat4( 0, 1.05, 0 ) } );
	add( cylinder( 0.14, 0.14, 0.22, 8 ), { color: 0xffd26a, rough: 0.2, matrix: mat4( 0, 1.82, 0 ) } );
	return mergePrepared( P );

}

export class HarborTraffic {

	constructor( { scene, spray = null, whaleWater = null, audio = null, onToast = null, colliders = null, terrain = null } = {} ) {

		this.spray = spray;
		this.whaleWater = whaleWater;
		this.audio = audio;
		this.onToast = onToast;
		this.colliders = colliders;
		this.terrain = terrain;
		this.group = new Group();
		this.group.name = 'HarborTraffic';
		this.t = 0;
		this._pendingReply = null;
		this._tmp = new Vector3();
		this._vel = new Vector3();
		this.cc0Loaded = { sailingShip: false, buoys: false };

		this.hullMat = standard( {
			name: 'aiTrafficBoat',
			vertexColors: true,
			roughness: 0.42,
			metalness: 0.08,
			underwaterLighting: 'lite',
		} );
		this.glowMat = standard( {
			name: 'aiTrafficGlow',
			color: 0x000000,
			vertexColors: true,
			roughness: 0.25,
			underwaterLighting: 'none',
			surface: /* wgsl */`
	let glow = frame.night * 5.2 + 0.35;
	s.albedo = in.color.rgb * 0.15;
	s.emissive = in.color.rgb * glow;
`,
		} );
		const glowGeo = buildAiBoatGlowGeometry();

		this.vessels = AI_VESSEL_ROUTES.map( ( spec, idx ) => {

			const root = new Group();
			root.name = 'AiBoat:' + spec.id;
			const hullMesh = new Mesh( buildAiBoatGeometry( spec ), this.hullMat );
			hullMesh.castShadow = true;
			hullMesh.receiveShadow = true;
			const glowMesh = new Mesh( glowGeo, this.glowMat );
			glowMesh.castShadow = false;
			root.add( hullMesh, glowMesh );
			root.scale.setScalar( spec.scale );
			this.group.add( root );

			const wp0 = spec.waypoints[ 0 ];
			const wp1 = spec.waypoints[ 1 ];
			const yaw = Math.atan2( wp1[ 0 ] - wp0[ 0 ], wp1[ 1 ] - wp0[ 1 ] );
			const pos = new Vector3( wp0[ 0 ], 0, wp0[ 1 ] );
			root.position.copy( pos );
			root.rotation.y = yaw;

			// Dynamic oriented box collider synced every frame so player boats and swimmers collide solidly
			const s = spec.scale;
			const colliderHalf = spec.cc0Model
				? new Vector3( 2.55, 3.2, 7.9 )
				: new Vector3( 1.38 * s, 2.2 * s, 3.60 * s );
			const colliderZOff = spec.cc0Model ? 0.35 : 0.50 * s;
			const colliderYOff = spec.cc0Model ? 0.8 : 0.45 * s;
			const fx0 = Math.sin( yaw ), fz0 = Math.cos( yaw );
			const collider = this.colliders
				? this.colliders.addBox(
					new Vector3( pos.x + fx0 * colliderZOff, pos.y + colliderYOff, pos.z + fz0 * colliderZOff ),
					colliderHalf,
					yaw,
					{ tag: 'aiVessel', occludes: false }
				)
				: null;

			return {
				spec,
				root,
				hullMesh,
				glowMesh,
				position: pos,
				yaw,
				speed: spec.speed,
				wpIndex: 1,
				avoiding: false,
				saluteCooldown: 12 + idx * 8,
				wakeTimer: idx * 0.35,
				rippleTimer: idx * 0.25,
				phase: idx * 2.1,
				collider,
				colliderHalf,
				colliderZOff,
				colliderYOff,
			};

		} );

		// 2 bobbing channel beacon buoys (immediate lightweight proxy upgraded to CC0 ocean_buoy.glb)
		const buoyGeo = buildBuoyFallbackGeometry();
		this.buoys = HARBOR_BUOYS.map( ( spec ) => {

			const root = new Group();
			root.name = 'ChannelBuoy:' + spec.id;
			root.position.set( spec.x, 0, spec.z );
			const fallbackMesh = new Mesh( buoyGeo, this.hullMat );
			fallbackMesh.castShadow = true;
			root.add( fallbackMesh );
			this.group.add( root );
			const collider = this.colliders
				? this.colliders.addCylinder( spec.x, spec.z, 0.85, - 2.0, 3.2, { tag: 'channelBuoy', occludes: false } )
				: null;
			return { spec, root, fallbackMesh, collider, rippleTimer: spec.phase * 0.4 };

		} );

		if ( scene ) scene.add( this.group );
		this.ready = Promise.allSettled( [
			this._upgradeSailingShip(),
			this._upgradeChannelBuoys(),
		] );

	}

	async _upgradeSailingShip() {

		try {

			const targets = this.vessels.filter( ( v ) => v.spec.cc0Model );
			if ( ! targets.length ) return false;
			const asset = await loadCC0Model( 'sailing_ship.glb', {
				name: 'aiSailingShipCC0',
				scale: 0.72,
				rotateY: - Math.PI / 2, // maps original +X bowsprit onto HarborTraffic +Z bow
				preserveY: true,
				doubleSided: true,
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			const shipLampGeo = prepare( cylinder( 0.14, 0.14, 0.32, 8 ), { color: 0xffcf70, rough: 0.2, matrix: mat4( 0, 4.3, - 6.8 ) } );
			const mergedLamp = mergePrepared( [ shipLampGeo ] );
			for ( const v of targets ) {

				const inst = instantiateCC0Model( asset, { castShadow: true, receiveShadow: true, name: 'CC0SailingShip' } );
				const lamp = new Mesh( mergedLamp, this.glowMat );
				lamp.castShadow = false;
				v.root.add( inst, lamp );
				v.hullMesh.visible = false;
				v.glowMesh.visible = false;

			}
			this.cc0Loaded.sailingShip = true;
			return true;

		} catch {

			return false;

		}

	}

	async _upgradeChannelBuoys() {

		try {

			const asset = await loadCC0Model( 'ocean_buoy.glb', {
				name: 'channelBuoyCC0',
				scale: 1.25,
				preserveY: true,
				emissiveBoost: 0.9,
				nightEmissive: 4.8,
				beaconPulse: true,
				underwaterLighting: 'none',
			} );
			if ( ! asset ) return false;
			for ( const b of this.buoys ) {

				const inst = instantiateCC0Model( asset, { castShadow: true, receiveShadow: true, name: 'CC0OceanBuoy' } );
				b.root.add( inst );
				b.fallbackMesh.visible = false;

			}
			this.cc0Loaded.buoys = true;
			return true;

		} catch {

			return false;

		}

	}

	// Player sounded their boat foghorn: nearby AI vessel replies after ~1.1 s
	onPlayerHorn( playerPos ) {

		if ( ! playerPos ) return null;
		let nearest = null, bestD = 165;
		for ( const v of this.vessels ) {

			const d = Math.hypot( v.position.x - playerPos.x, v.position.z - playerPos.z );
			if ( d < bestD ) { bestD = d; nearest = v; }

		}
		if ( ! nearest ) return null;
		this._pendingReply = { vessel: nearest, timer: 1.05 };
		return nearest.spec.name;

	}

	mapMarkers() {

		return this.vessels.map( ( v ) => ( {
			id: 'traffic-' + v.spec.id,
			icon: '帆',
			label: `${ v.spec.name } · ${ v.spec.role }`,
			x: v.position.x,
			z: v.position.z,
			underwater: false,
			color: '#f7d694',
			hint: `${ v.spec.name }正在海域巡航${ v.avoiding ? '（主动避让中）' : '' } · 靠近或在附近按空格鸣放雾笛可互致笛声`,
		} ) );

	}

	update( dt, { seaLevel = 0, windSpeed = 7, waveAmpMul = 1, playerBoatPos = null, cameraPos = null, audio = null } = {} ) {

		if ( audio ) this.audio = audio;
		const step = Number.isFinite( dt ) ? Math.max( 0, Math.min( 0.1, dt ) ) : 0;
		this.t += step;

		// Handle delayed friendly horn reply from a nearby AI vessel
		if ( this._pendingReply ) {

			this._pendingReply.timer -= step;
			if ( this._pendingReply.timer <= 0 ) {

				const name = this._pendingReply.vessel.spec.name;
				this._pendingReply = null;
				if ( this.audio?.boatHorn ) this.audio.boatHorn();
				if ( this.onToast ) this.onToast( `远处「${ name }」拉响两声雾笛回应了你的问候！`, 2600 );

			}

		}

		const waveScale = Math.min( 1.7, ( 0.65 + windSpeed * 0.045 ) * waveAmpMul );

		for ( const v of this.vessels ) {

			const wps = v.spec.waypoints;
			const tgt = wps[ v.wpIndex ];
			const dx = tgt[ 0 ] - v.position.x;
			const dz = tgt[ 1 ] - v.position.z;
			const distWp = Math.hypot( dx, dz );
			if ( distWp < 12 ) {

				v.wpIndex = ( v.wpIndex + 1 ) % wps.length;

			}

			let desiredYaw = Math.atan2( dx, dz );
			let targetSpeed = v.spec.speed;
			v.avoiding = false;
			if ( v.saluteCooldown > 0 ) v.saluteCooldown = Math.max( 0, v.saluteCooldown - step );

			// Smart COLREGs starboard collision avoidance around the player's boat AND other AI vessels
			const applyAvoid = ( ox, oz, range ) => {

				const px = ox - v.position.x;
				const pz = oz - v.position.z;
				const pd = Math.hypot( px, pz );
				if ( pd >= range || pd < 1e-4 ) return pd;
				v.avoiding = true;
				const awayYaw = Math.atan2( - px, - pz );
				// Turn smoothly to starboard while opening clearance
				const blend = Math.max( 0, Math.min( 1, ( range - pd ) / ( range * 0.65 ) ) );
				let diffA = ( awayYaw - 0.45 ) - desiredYaw;
				while ( diffA > Math.PI ) diffA -= Math.PI * 2;
				while ( diffA < - Math.PI ) diffA += Math.PI * 2;
				desiredYaw += diffA * blend;
				targetSpeed = Math.min( targetSpeed, v.spec.speed * ( pd < range * 0.55 ? 0.45 : 0.72 ) );
				return pd;

			};
			let emergencyBrake = false;
			if ( playerBoatPos ) {

				const avoidRange = v.spec.cc0Model ? 48 : 34;
				const pd = applyAvoid( playerBoatPos.x, playerBoatPos.z, avoidRange );
				// Close-quarters braking so an AI vessel never plows through a moored/anchored player boat
				const fx0 = Math.sin( v.yaw ), fz0 = Math.cos( v.yaw );
				const relX = playerBoatPos.x - ( v.position.x + fx0 * v.colliderZOff );
				const relZ = playerBoatPos.z - ( v.position.z + fz0 * v.colliderZOff );
				const fwdDot = relX * fx0 + relZ * fz0;
				const sideDot = Math.abs( relX * fz0 - relZ * fx0 );
				const safeFwd = v.colliderHalf.z + 5.8;
				const safeSide = v.colliderHalf.x + 3.4;
				if ( fwdDot > - 2.0 && fwdDot < safeFwd + 6.0 && sideDot < safeSide + 2.8 ) {

					v.avoiding = true;
					const closeT = Math.max( 0, Math.min( 1, ( fwdDot - safeFwd ) / 6.0 ) );
					targetSpeed = Math.min( targetSpeed, v.spec.speed * closeT * 0.35 );
					if ( closeT < 0.35 ) emergencyBrake = true;

				}
				// Friendly passing horn salute when sailing near the player
				if ( pd < 44 && pd > 16 && v.saluteCooldown <= 0 ) {

					v.saluteCooldown = 55;
					if ( this.onToast ) this.onToast( `「${ v.spec.name }」从海面驶过，鸣笛向你致意！`, 2400 );

				}

			}
			for ( const other of this.vessels ) {

				if ( other === v ) continue;
				const shipRange = ( v.spec.cc0Model || other.spec.cc0Model ) ? 40 : 26;
				applyAvoid( other.position.x, other.position.z, shipRange );

			}
			// Keep away from fixed maritime structures (pier, lighthouse, observatory, buoys) even while evading the player
			for ( const hz of SEA_HAZARDS ) {

				applyAvoid( hz.x, hz.z, hz.r + ( v.spec.cc0Model ? 12 : 6 ) );

			}
			// Terrain depth guard: steer smoothly back toward deep water so a player can never herd an AI vessel onto the beach or reef
			const minSafeDepth = v.spec.cc0Model ? 5.2 : 3.6;
			let depthSteer = false;
			if ( this.terrain?.heightAt ) {

				const probeD = ( yawA, dist ) => seaLevel - this.terrain.heightAt( v.position.x + Math.sin( yawA ) * dist, v.position.z + Math.cos( yawA ) * dist );
				const look1 = v.spec.cc0Model ? 24 : 16, look2 = v.spec.cc0Model ? 42 : 28;
				const aheadDepth = Math.min( probeD( desiredYaw, look1 ), probeD( desiredYaw, look2 ) );
				if ( aheadDepth < minSafeDepth ) {

					depthSteer = true;
					let bestYaw = desiredYaw, bestDepth = aheadDepth;
					for ( const off of [ 0.55, - 0.55, 1.15, - 1.15, 1.85, - 1.85, Math.PI ] ) {

						const cand = desiredYaw + off;
						const cd = Math.min( probeD( cand, look1 ), probeD( cand, look2 ) );
						if ( cd > bestDepth ) { bestDepth = cd; bestYaw = cand; }

					}
					desiredYaw = bestYaw;
					if ( aheadDepth < 2.6 ) targetSpeed = Math.min( targetSpeed, v.spec.speed * 0.45 );

				}

			}

			// Smooth maritime rudder turn rate & speed inertia
			let dyaw = desiredYaw - v.yaw;
			while ( dyaw > Math.PI ) dyaw -= Math.PI * 2;
			while ( dyaw < - Math.PI ) dyaw += Math.PI * 2;
			const maxTurn = ( emergencyBrake || depthSteer ? 1.15 : 0.52 ) * step;
			v.yaw += Math.max( - maxTurn, Math.min( maxTurn, dyaw ) );
			const speedRate = emergencyBrake ? 8.5 : 2.2;
			v.speed += ( targetSpeed - v.speed ) * ( 1 - Math.exp( - step * speedRate ) );

			const fx = Math.sin( v.yaw ), fz = Math.cos( v.yaw );
			let stepX = fx * v.speed * step;
			let stepZ = fz * v.speed * step;
			// Hard shallow-water barrier: never allow an AI vessel to step into shoals/beach shallower than 2.6 m
			if ( this.terrain?.heightAt && ( stepX !== 0 || stepZ !== 0 ) ) {

				const curDepth = seaLevel - this.terrain.heightAt( v.position.x, v.position.z );
				const nextDepth = seaLevel - this.terrain.heightAt( v.position.x + stepX, v.position.z + stepZ );
				if ( nextDepth < 2.8 && nextDepth < curDepth ) {

					stepX = 0;
					stepZ = 0;

				}

			}
			// Hard hull-envelope guard: never advance deeper into the player's boat hull
			if ( playerBoatPos && ( stepX !== 0 || stepZ !== 0 ) ) {

				const cx = v.position.x + fx * v.colliderZOff;
				const cz = v.position.z + fz * v.colliderZOff;
				const toPx = playerBoatPos.x - cx, toPz = playerBoatPos.z - cz;
				const lx = Math.abs( toPx * fz - toPz * fx );
				const lz = Math.abs( toPx * fx + toPz * fz );
				if ( lx < v.colliderHalf.x + 2.8 && lz < v.colliderHalf.z + 5.2 ) {

					const d2 = toPx * toPx + toPz * toPz;
					if ( d2 > 1e-6 ) {

						const inward = ( stepX * toPx + stepZ * toPz ) / d2;
						if ( inward > 0 ) {

							stepX -= toPx * inward;
							stepZ -= toPz * inward;

						}

					}

				}

			}
			v.position.x += stepX;
			v.position.z += stepZ;

			// Wave-coupled heave, pitch & roll synced with unified TideSystem seaLevel
			const heave = Math.sin( this.t * 1.35 + v.phase ) * 0.14 * waveScale;
			const pitch = Math.cos( this.t * 1.15 + v.phase ) * 0.045 * waveScale;
			const roll = Math.sin( this.t * 1.65 + v.phase * 1.3 ) * 0.07 * waveScale + Math.max( - 0.12, Math.min( 0.12, - dyaw * 0.2 ) );
			v.position.y = seaLevel + heave;
			v.root.position.copy( v.position );
			v.root.rotation.set( pitch, v.yaw, roll, 'YXZ' );
			if ( v.collider && this.colliders ) {

				this.colliders.updateBox(
					v.collider,
					v.position.x + fx * v.colliderZOff,
					v.position.y + v.colliderYOff,
					v.position.z + fz * v.colliderZOff,
					v.yaw
				);

			}

			// Emit subtle bow spray, stern ripples & foam wake when near the camera
			const camD = cameraPos ? Math.hypot( cameraPos.x - v.position.x, cameraPos.z - v.position.z ) : 999;
			if ( camD < 190 && step > 0 ) {

				v.rippleTimer -= step;
				if ( v.rippleTimer <= 0 ) {

					v.rippleTimer = 0.55;
					const bowReach = v.spec.cc0Model ? 8.2 : 2.8 * v.spec.scale;
					const bowX = v.position.x + fx * bowReach;
					const bowZ = v.position.z + fz * bowReach;
					waterRipples.emit( bowX, bowZ, { amp: v.spec.cc0Model ? 0.34 : 0.24, speed: 2.3, wavelength: 1.05, width: 1.4, life: 3.4, foam: 0.28, startRadius: 0.45 } );
					if ( this.spray?.emit && camD < 120 ) {

						this._tmp.set( bowX, seaLevel + 0.15, bowZ );
						this._vel.set( - fz * 1.2 + fx * 0.6, 0.9, fx * 1.2 + fz * 0.6 );
						this.spray.emit( this._tmp, this._vel, 3, 0.035, 0, { spread: 0.8, jitter: 0.3, life: 0.6 } );

					}

				}
				v.wakeTimer -= step;
				if ( v.wakeTimer <= 0 && this.whaleWater?.push ) {

					v.wakeTimer = 1.6;
					const sternReach = v.spec.cc0Model ? 7.4 : 3.4 * v.spec.scale;
					this.whaleWater.push( {
						x: v.position.x - fx * sternReach,
						z: v.position.z - fz * sternReach,
						r: v.spec.cc0Model ? 3.8 : 2.2 * v.spec.scale,
						age: 0,
						life: 5.5,
						kind: 'foam',
						peak: 0.48,
					} );

				}

			}

		}

		// Bobbing marine channel beacon buoys synced with seaLevel & wave swell
		for ( const b of this.buoys ) {

			const ph = this.t * 1.45 + b.spec.phase;
			const heave = Math.sin( ph ) * 0.18 * waveScale;
			const tiltX = Math.cos( ph * 0.92 ) * 0.11 * waveScale;
			const tiltZ = Math.sin( ph * 1.13 ) * 0.12 * waveScale;
			b.root.position.set( b.spec.x, seaLevel + heave, b.spec.z );
			b.root.rotation.set( tiltX, b.spec.phase + Math.sin( this.t * 0.2 + b.spec.phase ) * 0.18, tiltZ );
			if ( b.collider && this.colliders ) {

				this.colliders.updateCylinder( b.collider, b.spec.x, b.spec.z, seaLevel + heave - 2.0, seaLevel + heave + 3.2 );

			}
			const camD = cameraPos ? Math.hypot( cameraPos.x - b.spec.x, cameraPos.z - b.spec.z ) : 999;
			if ( camD < 95 && step > 0 ) {

				b.rippleTimer -= step;
				if ( b.rippleTimer <= 0 ) {

					b.rippleTimer = 1.85;
					waterRipples.emit( b.spec.x, b.spec.z, { amp: 0.16, speed: 1.9, wavelength: 0.95, width: 1.1, life: 2.8, foam: 0.16, startRadius: 0.65 } );

				}

			}

		}

	}

	dispose() {

		for ( const v of this.vessels ) {

			v.root.children[ 0 ]?.geometry?.dispose?.();

		}
		this.vessels[ 0 ]?.root.children[ 1 ]?.geometry?.dispose?.();
		this.hullMat?.dispose?.();
		this.glowMat?.dispose?.();

	}

}
