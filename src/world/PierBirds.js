import { Group, Mesh, Vector3 } from '../engine/index.js';
import { Material } from '../engine/render/Material.js';
import { prepare, mergePrepared, sphere, cylinder, box, mat4 } from './boat/GeoKit.js';
import { WORLD } from './WorldLayout.js';

// Sculpted coastal seagulls perched cleanly atop the pier timber handrails (verified against
// exact built village_wood handrail heights, clear of all walkway lamp posts & buoy strings).
// Gently look around while perched; burst into flapping harbor circles when a player rushes
// close or blasts the boat's marine foghorn, then glide smoothly back to their perches.
const PERCHES = [
	{ x: 53.53, y: WORLD.pier.deckHeight + 0.990, z: - 15.20, yaw: 1.3 },
	{ x: 56.47, y: WORLD.pier.deckHeight + 1.004, z: 2.97, yaw: - 1.4 },
	{ x: 53.53, y: WORLD.pier.deckHeight + 0.995, z: 15.08, yaw: 0.9 },
	{ x: 48.30, y: WORLD.pier.deckHeight + 0.995, z: 36.50, yaw: - 0.5 },
];

function buildGullBodyGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const WHITE = { color: 0xf0eee8, rough: 0.58 };
	const MANTLE = { color: 0x8f9aa4, rough: 0.55 };
	const BILL = { color: 0xe6ad2c, rough: 0.4 };
	const DARK = { color: 0x1b1e22, rough: 0.35 };
	// Plump streamlined body + grey back mantle + fanned tail
	add( sphere( 0.11, 8, 6 ), { ...WHITE, matrix: mat4( 0, 0.12, 0, - 0.15, 0, 0, 0.85, 0.85, 1.55 ) } );
	add( sphere( 0.095, 8, 5 ), { ...MANTLE, matrix: mat4( 0, 0.155, - 0.02, - 0.15, 0, 0, 0.82, 0.55, 1.35 ) } );
	add( box( 0.10, 0.015, 0.14 ), { ...WHITE, matrix: mat4( 0, 0.12, - 0.21, - 0.12, 0, 0 ) } );
	// Neck, head, dark eyes, hooked yellow marine bill
	add( sphere( 0.058, 8, 6 ), { ...WHITE, matrix: mat4( 0, 0.235, 0.145 ) } );
	add( cylinder( 0.008, 0.020, 0.085, 6 ), { ...BILL, matrix: mat4( 0, 0.228, 0.225, Math.PI * 0.52, 0, 0 ) } );
	for ( const s of [ - 1, 1 ] ) {

		add( sphere( 0.009, 5, 4 ), { ...DARK, matrix: mat4( s * 0.044, 0.246, 0.172 ) } );
		// Slender webbed legs
		add( cylinder( 0.007, 0.007, 0.10, 5 ), { ...BILL, matrix: mat4( s * 0.032, 0.045, 0.01 ) } );

	}
	return mergePrepared( P );

}

function buildGullWingGeometry( side ) {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const MANTLE = { color: 0x8a96a0, rough: 0.55 };
	const TIP = { color: 0x1e2228, rough: 0.5 };
	// Inner wing + black-tipped outer primary extending along +X (side=1) or -X (side=-1)
	add( box( 0.24, 0.018, 0.13 ), { ...MANTLE, matrix: mat4( side * 0.12, 0, - 0.01, 0, - side * 0.1, 0 ) } );
	add( box( 0.20, 0.014, 0.095 ), { ...TIP, matrix: mat4( side * 0.31, - 0.008, - 0.045, 0, - side * 0.24, 0 ) } );
	return mergePrepared( P );

}

export class PierBirds {

	constructor( { scene } ) {

		this.group = new Group();
		this.group.name = 'PierBirds';
		const bodyGeo = buildGullBodyGeometry();
		const wingLGeo = buildGullWingGeometry( - 1 );
		const wingRGeo = buildGullWingGeometry( 1 );
		const mat = new Material( {
			name: 'pierGulls',
			vertexColors: true,
			roughness: 0.55,
			underwaterLighting: 'none',
		} );
		this.birds = PERCHES.map( ( p, i ) => {

			const root = new Group();
			root.name = 'PierGull:' + i;
			root.position.set( p.x, p.y, p.z );
			root.rotation.y = p.yaw;
			const body = new Mesh( bodyGeo, mat );
			body.castShadow = true;
			const wingL = new Mesh( wingLGeo, mat );
			wingL.position.set( - 0.075, 0.14, 0.02 );
			const wingR = new Mesh( wingRGeo, mat );
			wingR.position.set( 0.075, 0.14, 0.02 );
			root.add( body, wingL, wingR );
			this.group.add( root );
			return {
				root,
				wingL,
				wingR,
				home: new Vector3( p.x, p.y, p.z ),
				homeYaw: p.yaw,
				state: 'perched', // 'perched' | 'flying'
				flightT: 0,
				flightDur: 7.5 + i * 1.1,
				orbitDir: i % 2 ? 1 : - 1,
				orbitR: 8.5 + i * 2.2,
				phase: i * 1.9,
			};

		} );
		if ( scene ) scene.add( this.group );

	}

	spookAll() {

		let flushed = 0;
		for ( const b of this.birds ) {

			if ( b.state === 'perched' ) {

				b.state = 'flying';
				b.flightT = 0;
				flushed ++;

			}

		}
		return flushed;

	}

	update( dt, t, playerPos = null ) {

		const step = Number.isFinite( dt ) ? Math.max( 0, Math.min( 0.1, dt ) ) : 0;
		for ( const b of this.birds ) {

			if ( b.state === 'perched' ) {

				if ( playerPos && Math.hypot( playerPos.x - b.home.x, playerPos.z - b.home.z ) < 3.6 && Math.abs( playerPos.y - b.home.y ) < 3 ) {

					b.state = 'flying';
					b.flightT = 0;
					continue;

				}
				// Fold wings sleekly backward along sides & gently look around (wingL=-X, wingR=+X -> sweep toward -Z)
				b.root.position.copy( b.home );
				b.root.rotation.set( 0, b.homeYaw + Math.sin( t * 0.8 + b.phase ) * 0.35, 0 );
				b.wingL.rotation.set( 0.08, - 1.28, 0.28 );
				b.wingR.rotation.set( 0.08, 1.28, - 0.28 );

			} else {

				b.flightT += step;
				const p = Math.min( 1, b.flightT / b.flightDur );
				if ( p >= 1 ) {

					b.state = 'perched';
					b.flightT = 0;
					continue;

				}
				// Graceful harbor loop: take off, wheel over water, glide back to the piling
				const env = Math.sin( p * Math.PI );
				const ang = p * Math.PI * 2 * b.orbitDir;
				const r = b.orbitR * env;
				const cx = b.home.x + Math.sin( ang ) * r;
				const cz = b.home.z + ( 1 - Math.cos( ang ) ) * r * 0.65;
				const cy = b.home.y + Math.pow( env, 0.7 ) * ( 5.2 + b.orbitR * 0.25 );
				const dx = cx - b.root.position.x, dz = cz - b.root.position.z;
				b.root.position.set( cx, cy, cz );
				if ( dx * dx + dz * dz > 1e-6 ) b.root.rotation.y = Math.atan2( dx, dz );
				b.root.rotation.z = - b.orbitDir * 0.28 * env;
				const flap = Math.sin( b.flightT * 11 + b.phase ) * ( 0.42 + 0.32 * ( 1 - env ) );
				b.wingL.rotation.set( 0, 0, flap );
				b.wingR.rotation.set( 0, 0, - flap );

			}

		}

	}

}
