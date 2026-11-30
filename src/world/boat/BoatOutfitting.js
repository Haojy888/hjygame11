import { CircleGeometry, Matrix4, Mesh, PlaneGeometry, Vector3 } from '../../engine/index.js';
import { GeoKit, box, cylinder, lathe, mat4, rod, roundedBox, torus } from './GeoKit.js';
import { HOUSE, roofTopY } from './Wheelhouse.js';

const V = ( x, y, z ) => new Vector3( x, y, z );
const STEEL = { color: 0xc6d4d9, rough: 0.24, metal: 1 };
const BRASS = { color: 0xd6a846, rough: 0.22, metal: 0.96 };
const DARK_HOUSING = { color: 0x1a1e24, rough: 0.5, metal: 0.1 };

// All attachments are built once in the unscaled boat root's metre frame. Hidden parts are
// precompiled with the boat; installing an option only changes visibility, never buoyancy geometry.
export class BoatOutfitting {

	constructor( boat ) {

		this.boat = boat;
		this.parts = {};
		const L = boat.lines, aft = L.zAft - 0.12, width = L.sheerX( 0 ) * 0.82;
		const sx = boat.visualScale.x, sz = boat.visualScale.z;
		const add = ( name, build, { material = boat.materials.fittings, visible = false, shadow = true } = {} ) => {

			const kit = new GeoKit();
			build( ( geometry, options = STEEL ) => kit.add( 'part', geometry, options ) );
			const mesh = new Mesh( kit.merged( 'part' ), material );
			mesh.name = 'boat-refit-' + name;
			mesh.castShadow = shadow;
			mesh.receiveShadow = shadow;
			mesh.visible = visible;
			boat.group.add( mesh );
			boat.meshes[ 'refit-' + name ] = mesh;
			this.parts[ name ] = mesh;

		};
		add( 'rodRack', put => {

			put( rod( V( - width, 1.17, aft ), V( width, 1.17, aft ), 0.025, 8 ) );
			for ( const side of [ - 1, 1 ] ) {

				put( rod( V( side * width, 0.92, aft ), V( side * width, 1.40, aft ), 0.024, 8 ) );
				for ( const fraction of [ 0.45, 0.82 ] ) {

					const x = side * width * fraction, base = V( x, 1.05, aft ), tip = V( x + side * 0.20, 3.1, aft - 0.8 );
					put( rod( base, base.clone().lerp( tip, 0.22 ), 0.045, 10 ) );
					put( rod( base.clone().lerp( tip, 0.1 ), tip, 0.009, 6 ), { color: 0x203c4c, rough: 0.36 } );
					put( torus( 0.045, 0.008, 6, 10 ).translate( x, 1.65, aft - 0.22 ) );

				}

			}

		} );
		add( 'fenders', put => {

			for ( const side of [ - 1, 1 ] ) for ( const fraction of [ 0.31, 0.48 ] ) {

				const z = L.zAft + L.length * fraction, t = L.tAtSheerZ( z );
				const x = side * ( L.sheerX( t ) + 0.16 ), y = L.sheerY( t ) - 0.32;
				put( cylinder( 0.115, 0.10, 0.62, 12 ).translate( x, y, z ), { color: 0xe4e8e3, rough: 0.52 } );
				for ( const offset of [ - 0.24, 0.24 ] ) put( torus( 0.107, 0.017, 6, 12 ).rotateX( Math.PI / 2 ).translate( x, y + offset, z ), { color: 0x1b4d67, rough: 0.5 } );
				put( rod( V( x, y + 0.34, z ), V( x - side * 0.19, L.sheerY( t ) + 0.09, z ), 0.009, 6 ), { color: 0xc2b08d, rough: 0.9 } );

			}

		} );
		add( 'stability', put => {

			const z = - 1.25 * sz;
			for ( const side of [ - 1, 1 ] ) put( box( 0.38, 0.035, 1.6 * sz )
				.rotateZ( side * - 0.25 ).translate( side * ( L.hullXAt( z, - 0.25 ) + 0.10 ), - 0.26, z ), { color: 0x344c5a, rough: 0.42, metal: 0.65 } );

		} );
		add( 'propeller', put => {

			const p = boat.propeller;
			put( torus( 0.255, 0.035, 10, 32 ).scale( sx, 1, 1 ).translate( p.x, p.y, p.z ), STEEL );

		} );

		// Permanent nautical brass fittings: roof twin-trumpet foghorn + overhead brass tide clock & barometer.
		add( 'brassHorn', put => {

			const hx = - 0.76 * sx, hz = 0.80 * sz, hy = roofTopY( 0.76 );
			put( cylinder( 0.048, 0.056, 0.018, 12 ).translate( hx, hy + 0.009, hz ), BRASS );
			put( rod( V( hx, hy + 0.015, hz ), V( hx, hy + 0.095, hz ), 0.014, 8 ), BRASS );
			put( roundedBox( 0.11, 0.036, 0.055, 0.008, 1 ).translate( hx, hy + 0.105, hz ), BRASS );
			for ( const [ dx, len, flare ] of [ [ - 0.042, 0.27, 0.054 ], [ 0.042, 0.21, 0.044 ] ] ) {

				const prof = [ [ 0, 0 ], [ 0.017, 0 ], [ 0.014, len * 0.48 ], [ 0.025, len * 0.78 ], [ flare, len ], [ flare - 0.004, len + 0.003 ], [ 0, len - 0.02 ] ];
				put( lathe( prof, 14 ).applyMatrix4( mat4( hx + dx, hy + 0.112, hz - 0.01, Math.PI / 2, 0, 0 ) ), BRASS );
				put( rod( V( hx + dx, hy + 0.012, hz + len * 0.45 ), V( hx + dx, hy + 0.102, hz + len * 0.45 ), 0.007, 6 ), BRASS );

			}
			// Overhead brass tide clock & barometer pair angled toward the captain's eye.
			const cx = - 0.74 * sx, cy = HOUSE.roofUnderY - 0.075, cz = 1.00 * sz;
			const browM = mat4( cx, cy, cz, - 0.22, 0, 0 );
			put( roundedBox( 0.24, 0.105, 0.036, 0.009, 1 ).applyMatrix4( browM ), { color: 0x3b2415, rough: 0.45 } );
			for ( const dx of [ - 0.058, 0.058 ] ) {

				const casing = cylinder( 0.044, 0.047, 0.024, 16 ).applyMatrix4( mat4( dx, 0, - 0.022, Math.PI / 2, 0, 0 ) ).applyMatrix4( browM );
				put( casing, BRASS );
				const dial = new CircleGeometry( 0.037, 16 );
				dial.applyMatrix4( new Matrix4().makeRotationY( Math.PI ) );
				dial.applyMatrix4( mat4( dx, 0, - 0.0355 ) ).applyMatrix4( browM );
				put( dial, { color: 0xf0ead6, rough: 0.4 } );
				const hand = box( 0.0045, 0.025, 0.003 ).applyMatrix4( mat4( dx, 0.005, - 0.038, 0, 0, dx < 0 ? 0.55 : - 0.85 ) ).applyMatrix4( browM );
				put( hand, { color: 0x181c22, rough: 0.3 } );

			}

		}, { visible: true } );

		// Fish-finder upgrade: compact helm sonar console (between compass and radar) + stern transducer pod.
		const sonarX = - 0.355 * sx, sonarY = HOUSE.dash.yTop + 0.115, sonarZ = 1.27 * sz;
		const sonarM = mat4( sonarX, sonarY, sonarZ, 0.26, 0, 0 );
		add( 'fishFinder', put => {

			put( cylinder( 0.028, 0.038, 0.055, 10 ).translate( sonarX, HOUSE.dash.yTop + 0.035, sonarZ + 0.01 ), DARK_HOUSING );
			put( roundedBox( 0.17, 0.135, 0.048, 0.011, 1 ).applyMatrix4( sonarM ), DARK_HOUSING );
			// Sun hood overhang & right-side tactile knobs.
			put( box( 0.168, 0.01, 0.036 ).applyMatrix4( mat4( 0, 0.064, - 0.034 ) ).applyMatrix4( sonarM ), DARK_HOUSING );
			for ( const dy of [ - 0.028, 0, 0.028 ] ) {

				put( cylinder( 0.007, 0.007, 0.01, 8 ).applyMatrix4( mat4( 0.066, dy, - 0.027, Math.PI / 2, 0, 0 ) ).applyMatrix4( sonarM ), STEEL );

			}
			// Transom sonar hydro-transducer mounted cleanly below the starboard stern waterline.
			const tx = - 0.52 * sx, tz = L.zAft - 0.035;
			put( rod( V( tx, 0.36, tz + 0.02 ), V( tx, - 0.06, tz ), 0.011, 8 ), STEEL );
			put( roundedBox( 0.058, 0.042, 0.145, 0.012, 1 ).translate( tx, - 0.072, tz - 0.03 ), { color: 0x1c2833, rough: 0.4, metal: 0.2 } );

		} );
		add( 'fishFinderGlow', put => {

			const screen = new PlaneGeometry( 0.112, 0.092 );
			screen.applyMatrix4( new Matrix4().makeRotationY( Math.PI ) );
			screen.applyMatrix4( mat4( - 0.014, 0.002, - 0.0265 ) ).applyMatrix4( sonarM );
			put( screen, { color: 0x2df2d2, rough: 0.15, pattern: 6 } );
			const led = new CircleGeometry( 0.0055, 8 );
			led.applyMatrix4( new Matrix4().makeRotationY( Math.PI ) );
			led.applyMatrix4( mat4( 0.066, 0.048, - 0.0265 ) ).applyMatrix4( sonarM );
			put( led, { color: 0x4bff88, rough: 0.2, pattern: 6 } );

		}, { material: boat.materials.glow, shadow: false } );

		// Night-fishing deck work lights upgrade: twin roof-aft marine LED floodlights.
		const floodZ = HOUSE.roofZ0 * sz + 0.06, floodY = roofTopY( 0.84 );
		add( 'deckLights', put => {

			for ( const side of [ - 1, 1 ] ) {

				const fx = side * 0.84 * sx;
				const podM = mat4( fx, floodY + 0.088, floodZ, - 0.45, 0, 0 );
				put( box( 0.08, 0.012, 0.055 ).translate( fx, floodY + 0.006, floodZ ), STEEL );
				for ( const dx of [ - 0.055, 0.055 ] ) put( rod( V( fx + dx, floodY + 0.008, floodZ ), V( fx + dx, floodY + 0.088, floodZ ), 0.008, 6 ), STEEL );
				put( roundedBox( 0.145, 0.072, 0.062, 0.011, 1 ).applyMatrix4( podM ), DARK_HOUSING );

			}

		} );
		add( 'deckLightsGlow', put => {

			for ( const side of [ - 1, 1 ] ) {

				const fx = side * 0.84 * sx;
				const podM = mat4( fx, floodY + 0.088, floodZ, - 0.45, 0, 0 );
				const lens = new PlaneGeometry( 0.12, 0.05 );
				lens.applyMatrix4( new Matrix4().makeRotationY( Math.PI ) );
				lens.applyMatrix4( mat4( 0, 0, - 0.033 ) ).applyMatrix4( podM );
				put( lens, { color: 0xfff3d4, rough: 0.18, pattern: 4 } );

			}

		}, { material: boat.materials.glow, shadow: false } );

		// Fish-hold cooler upgrade: compact 65-qt marine ice chest in the open port cockpit bay
		// (clear of aft yellow trap and forward blue bait barrel by >= 8.8 cm on Coastal / 28 cm on Offshore,
		// and completely across the deck from the starboard bait tote & coiled pot warp).
		add( 'fishHold', put => {

			const x = 0.74 * sx, y = L.deckY, z = - 1.395 * sz;
			put( roundedBox( 0.40, 0.36, 0.44, 0.024, 1 ).translate( x, y + 0.19, z ), { color: 0xf1f3f2, rough: 0.38 } );
			put( roundedBox( 0.42, 0.064, 0.46, 0.018, 1 ).translate( x, y + 0.392, z ), { color: 0x1b4d67, rough: 0.42 } );
			put( roundedBox( 0.36, 0.026, 0.40, 0.010, 1 ).translate( x, y + 0.434, z ), { color: 0xdce4e6, rough: 0.72 } );
			// Inboard (-X) stainless lid latches and fore/aft compact side rope carry handles.
			for ( const dz of [ - 0.12, 0.12 ] ) put( box( 0.018, 0.052, 0.030 ).translate( x - 0.21, y + 0.362, z + dz ), STEEL );
			for ( const dz of [ - 0.225, 0.225 ] ) put( torus( 0.022, 0.007, 6, 12 ).rotateY( Math.PI / 2 ).translate( x, y + 0.29, z + dz ), { color: 0x252b30, rough: 0.75 } );

		} );

	}

	apply( config, upgrades = {} ) {

		this.boat.materials.applyCustomization( config );
		this.parts.rodRack.visible = config.rodRack;
		this.parts.fenders.visible = config.fenders;
		this.parts.stability.visible = ( upgrades.stability | 0 ) > 0;
		this.parts.propeller.visible = ( upgrades.propeller | 0 ) > 0;
		const hasFinder = ( upgrades.fishFinder | 0 ) > 0;
		this.parts.fishFinder.visible = hasFinder;
		this.parts.fishFinderGlow.visible = hasFinder;
		const hasLights = ( upgrades.lights | 0 ) > 0;
		this.parts.deckLights.visible = hasLights;
		this.parts.deckLightsGlow.visible = hasLights;
		this.parts.fishHold.visible = ( upgrades.hold | 0 ) > 0;

	}

}
