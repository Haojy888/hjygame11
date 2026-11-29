import { Group, Mesh, Vector3 } from '../engine/index.js';
import { Material } from '../engine/render/Material.js';
import { prepare, mergePrepared, sphere, cylinder, roundedBox, mat4 } from './boat/GeoKit.js';
import { TIDAL_FORAGE_SITES } from '../game/TideSystem.js';

// Physical low-tide coastal foraging clusters ("赶海" reef flats & sandbars).
// Each cluster sits on real intertidal terrain (-0.25..-0.04 m): submerged underwater at high
// tide, physically uncovered at low tide so players can walk out and gather shellfish & bait.
function buildForageClusterGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	// Wet tidepool limestone base rocks
	add( roundedBox( 0.68, 0.16, 0.56, 0.06, 1 ), { color: 0x5c665e, rough: 0.72, matrix: mat4( 0, 0.06, 0, 0.05, 0.3, - 0.04 ) } );
	add( roundedBox( 0.42, 0.14, 0.36, 0.05, 1 ), { color: 0x677068, rough: 0.68, matrix: mat4( 0.38, 0.05, 0.22, - 0.06, 1.1, 0.03 ) } );
	// Pearlescent abalone / clamshells on the damp stone
	add( sphere( 0.095, 7, 5 ), { color: 0xd8c8a4, rough: 0.28, matrix: mat4( - 0.18, 0.15, 0.16, 0.15, 0.4, 0, 1.25, 0.48, 0.95 ) } );
	add( sphere( 0.075, 7, 5 ), { color: 0xe8b692, rough: 0.26, matrix: mat4( 0.08, 0.16, - 0.14, - 0.1, 1.2, 0.1, 1.15, 0.52, 0.85 ) } );
	// Spiral conch shell
	add( cylinder( 0.014, 0.068, 0.17, 7 ), { color: 0xe6a87c, rough: 0.32, matrix: mat4( 0.32, 0.14, 0.18, 0.25, 0.5, 1.25 ) } );
	// Deep-purple coastal sea urchin
	add( sphere( 0.072, 7, 5 ), { color: 0x3b1e42, rough: 0.48, matrix: mat4( - 0.26, 0.14, - 0.18, 0, 0, 0, 1.0, 0.72, 1.0 ) } );
	// Coral starfish beside the rock
	for ( let k = 0; k < 5; k ++ ) {

		const a = k / 5 * Math.PI * 2;
		add( cylinder( 0.008, 0.024, 0.14, 5 ), { color: 0xd96b38, rough: 0.55, matrix: mat4( 0.12 + Math.cos( a ) * 0.06, 0.145, 0.28 + Math.sin( a ) * 0.06, Math.PI / 2, 0, a - Math.PI / 2 ) } );

	}
	return mergePrepared( P );

}

function buildShimmerGeometry() {

	const P = [];
	// Small mother-of-pearl glint bead hovering subtly above gatherable tidepool finds
	P.push( prepare( sphere( 0.055, 8, 6 ), { color: 0x8ef2d6, rough: 0.2, matrix: mat4( 0, 0.34, 0 ) } ) );
	return mergePrepared( P );

}

export class TidalForageWorld {

	constructor( { scene, terrain } ) {

		this.group = new Group();
		this.group.name = 'TidalForageWorld';
		const geo = buildForageClusterGeometry();
		const shimmerGeo = buildShimmerGeometry();
		const mat = new Material( {
			name: 'tidalForage',
			vertexColors: true,
			roughness: 0.42,
			metalness: 0.08,
			underwaterLighting: 'lite',
		} );
		const shimmerMat = new Material( {
			name: 'tidalForageShimmer',
			lit: false,
			color: 0x8ef2d6,
			emissive: 0x2ca894,
			underwaterLighting: 'none',
		} );
		this.entries = TIDAL_FORAGE_SITES.map( ( site, idx ) => {

			const groundY = terrain ? terrain.heightAt( site.x, site.z ) : - 0.15;
			const cluster = new Group();
			cluster.name = 'TidalForage:' + site.id;
			cluster.position.set( site.x, groundY, site.z );
			cluster.rotation.y = idx * 1.25;
			const mesh = new Mesh( geo, mat );
			mesh.castShadow = true;
			const shimmer = new Mesh( shimmerGeo, shimmerMat );
			shimmer.castShadow = false;
			cluster.add( mesh, shimmer );
			this.group.add( cluster );
			return {
				site,
				groundY,
				position: new Vector3( site.x, groundY, site.z ),
				cluster,
				mesh,
				shimmer,
				exposed: false,
			};

		} );
		if ( scene ) scene.add( this.group );

	}

	// Returns nearest gatherable or submerged site info near playerPos.
	update( t, seaLevel = 0, collectedIds = [], playerPos = null, radius = 3.4 ) {

		const done = new Set( collectedIds || [] );
		let nearest = null;
		let bestD = radius;
		for ( const e of this.entries ) {

			// Physically exposed when sea level drops near or below the intertidal shelf
			const exposed = seaLevel <= e.groundY + 0.10;
			const gathered = done.has( e.site.id );
			e.exposed = exposed;
			e.shimmer.visible = exposed && ! gathered;
			if ( e.shimmer.visible ) {

				e.shimmer.position.y = Math.sin( t * 2.6 + e.site.x ) * 0.045;
				const sc = 0.85 + 0.25 * Math.sin( t * 3.4 + e.site.z );
				e.shimmer.scale.setScalar( sc );

			}
			if ( playerPos ) {

				const d = Math.hypot( playerPos.x - e.site.x, playerPos.z - e.site.z );
				if ( d < bestD ) {

					bestD = d;
					nearest = { ...e.site, groundY: e.groundY, exposed, gathered };

				}

			}

		}
		return nearest;

	}

}
