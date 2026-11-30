import { Group, Mesh, Vector3 } from '../engine/index.js';
import { Material } from '../engine/render/Material.js';
import { GeoKit, lathe, cylinder, torus } from './boat/GeoKit.js';
import { loadCC0Model, instantiateCC0Model } from './CC0AssetLoader.js';
import { DRIFT_BOTTLES } from '../game/DriftBottles.js';

// Floating sea-glass drift bottles that bob with the tide/swell and softly shimmer at dusk/night
// so players can spot and scoop them up with G. Uses a fast procedural bottle immediately and
// upgrades seamlessly to the Poly Haven CC0 glass bottle (drift_bottle.glb) once loaded.
export class DriftBottleWorld {

	constructor( { scene } ) {

		this.group = new Group();
		this.group.name = 'DriftBottles';
		this.cc0Loaded = false;
		const bottleGeo = buildBottleGeometry();
		const haloGeo = buildHaloGeometry();
		// Single shared material across all 8 bottles & beacon rings
		this.material = new Material( {
			name: '漂流瓶',
			vertexColors: true,
			roughness: 0.25,
			metalness: 0.08,
			underwaterLighting: 'lite',
			surface: /* wgsl */`
	let pulse = 0.65 + 0.35 * sin( frame.time * 2.6 + in.P.x * 0.17 + in.P.z * 0.13 );
	let glowMask = smoothstep( 0.62, 0.92, in.color.g );
	let nightBoost = 0.35 + frame.night * 1.45;
	s.emissive = vec3f( 0.16, 0.85, 0.95 ) * glowMask * pulse * nightBoost * 0.55;
	s.roughness = mix( 0.72, 0.18, smoothstep( 0.3, 0.7, in.color.g ) );
`,
		} );
		this.entries = DRIFT_BOTTLES.map( ( b, idx ) => {

			const mesh = new Mesh( haloGeo, this.material );
			mesh.name = 'DriftBottle:' + b.id;
			mesh.castShadow = false;
			mesh.position.set( b.x, 0, b.z );
			const fallbackMesh = new Mesh( bottleGeo, this.material );
			fallbackMesh.castShadow = false;
			mesh.add( fallbackMesh );
			this.group.add( mesh );
			return { spec: b, mesh, fallbackMesh, phase: idx * 1.37 + 0.4, pos: new Vector3( b.x, 0, b.z ) };

		} );
		if ( scene ) scene.add( this.group );
		this.ready = this._upgradeCC0Bottles();

	}

	async _upgradeCC0Bottles() {

		try {

			const asset = await loadCC0Model( 'drift_bottle.glb', {
				name: 'driftBottleCC0',
				normalizeHeight: 0.62,
				groundOrigin: false,
				emissiveColor: [ 0.18, 0.88, 0.96 ],
				emissiveBoost: 0.10,
				nightEmissive: 0.55,
				beaconPulse: true,
				underwaterLighting: 'lite',
			} );
			if ( ! asset ) return false;
			for ( const e of this.entries ) {

				const inst = instantiateCC0Model( asset, { castShadow: false, receiveShadow: true, name: 'CC0DriftBottle' } );
				e.mesh.add( inst );
				e.fallbackMesh.visible = false;

			}
			this.cc0Loaded = true;
			return true;

		} catch {

			return false;

		}

	}

	// Update bobbing motion & hide collected bottles; returns nearest uncollected bottle within pickup range.
	update( dt, time, seaLevel, foundList, playerPos, pickupRadius = 7.5 ) {

		const found = new Set( Array.isArray( foundList ) ? foundList : [] );
		let nearest = null, bestDist = pickupRadius;
		for ( const e of this.entries ) {

			if ( found.has( e.spec.id ) ) {

				e.mesh.visible = false;
				continue;

			}
			e.mesh.visible = true;
			const ph = time * 1.6 + e.phase;
			const bob = Math.sin( ph ) * 0.09 + Math.sin( ph * 0.53 + 1.1 ) * 0.05;
			e.mesh.position.set( e.spec.x, seaLevel + bob, e.spec.z );
			e.mesh.rotation.set( 0.55 + Math.sin( ph * 0.85 ) * 0.22, time * 0.32 + e.phase, Math.cos( ph * 0.72 ) * 0.25 );
			e.pos.copy( e.mesh.position );
			if ( playerPos ) {

				const d = Math.hypot( playerPos.x - e.spec.x, playerPos.z - e.spec.z );
				if ( d < bestDist && Math.abs( playerPos.y - e.pos.y ) < 4.5 ) {

					bestDist = d;
					nearest = { ...e.spec, distance: d, position: e.pos };

				}

			}

		}
		return nearest;

	}

}

function buildBottleGeometry() {

	const kit = new GeoKit();
	// Sea-glass bottle (~0.48 m scaled slightly generous so it reads clearly from a boat deck)
	const profile = [
		[ 0.0, - 0.22 ],
		[ 0.11, - 0.22 ],
		[ 0.13, - 0.16 ],
		[ 0.13, 0.06 ],
		[ 0.06, 0.17 ],
		[ 0.048, 0.28 ],
		[ 0.062, 0.30 ],
		[ 0.045, 0.31 ],
		[ 0.0, 0.31 ],
	];
	kit.add( 'bottle', lathe( profile, 14 ), { color: 0x3ec4a8, rough: 0.2 } );
	// Cork stopper
	kit.add( 'bottle', cylinder( 0.046, 0.04, 0.09, 10 ), { color: 0x9b6e42, rough: 0.85, pos: [ 0, 0.34, 0 ] } );
	return kit.merged( 'bottle' );

}

function buildHaloGeometry() {

	const kit = new GeoKit();
	// Luminous sea-glass neck collar hugging the glass bottle cleanly so it shimmers at night without floating rings
	kit.add( 'halo', torus( 0.058, 0.011, 6, 16 ), { color: 0x98f6ff, rough: 0.2, rot: [ Math.PI / 2, 0, 0 ], pos: [ 0, 0.14, 0 ] } );
	return kit.merged( 'halo' );

}
