import { Group, Mesh, Vector3 } from '../engine/index.js';
import { Material } from '../engine/render/Material.js';
import { Texture } from '../engine/gpu/Texture.js';
import { generateMipmaps } from '../engine/gpu/Mipmaps.js';
import { parseGLB } from './debris/GLB.js';
import { prepare, mergePrepared, sphere, cylinder, roundedBox, rod, mat4 } from './boat/GeoKit.js';
import { TIDAL_FORAGE_SITES } from '../game/TideSystem.js';

const SHELL_BASE = ( ( import.meta.env && import.meta.env.BASE_URL ) || '/' ) + 'models/debris/';

// Physical low-tide coastal foraging clusters ("赶海" reef flats & sandbars).
// Combines wet basalt tidepool shelves, spiky purple sea urchins, pearlescent abalone shells,
// animated scuttling shore crabs (visible only when exposed at low tide), and asynchronously
// mounted CC0 photoscanned lambis_shell.glb conch shells (reusing existing public/models/debris).
function buildForageClusterGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const V = ( x, y, z ) => new Vector3( x, y, z );
	// Layered wet basalt / limestone tidepool rock shelves
	add( roundedBox( 0.72, 0.16, 0.58, 0.06, 1 ), { color: 0x525e58, rough: 0.58, matrix: mat4( 0, 0.06, 0, 0.04, 0.3, - 0.03 ) } );
	add( roundedBox( 0.44, 0.14, 0.38, 0.05, 1 ), { color: 0x626c64, rough: 0.62, matrix: mat4( 0.38, 0.05, 0.22, - 0.06, 1.1, 0.03 ) } );
	// Iridescent abalone & ribbed clamshells perched on damp stone
	add( sphere( 0.095, 7, 5 ), { color: 0xdccaa4, rough: 0.24, matrix: mat4( - 0.18, 0.15, 0.16, 0.15, 0.4, 0, 1.25, 0.45, 0.95 ) } );
	add( sphere( 0.075, 7, 5 ), { color: 0xeab690, rough: 0.22, matrix: mat4( 0.08, 0.16, - 0.14, - 0.1, 1.2, 0.1, 1.15, 0.48, 0.85 ) } );
	// Spiky deep-purple coastal sea urchin (body + radiating spines)
	const ux = - 0.26, uy = 0.145, uz = - 0.18;
	add( sphere( 0.068, 7, 5 ), { color: 0x36183e, rough: 0.45, matrix: mat4( ux, uy, uz, 0, 0, 0, 1.0, 0.72, 1.0 ) } );
	for ( let k = 0; k < 6; k ++ ) {

		const a = k / 6 * Math.PI * 2;
		add( rod( V( ux, uy + 0.01, uz ), V( ux + Math.cos( a ) * 0.11, uy + 0.065, uz + Math.sin( a ) * 0.11 ), 0.006, 3, 0.002 ), { color: 0x261030, rough: 0.4 } );

	}
	// 5-arm coral starfish resting beside the wet stone
	for ( let k = 0; k < 5; k ++ ) {

		const a = k / 5 * Math.PI * 2;
		add( cylinder( 0.008, 0.024, 0.14, 4 ), { color: 0xd96834, rough: 0.52, matrix: mat4( 0.12 + Math.cos( a ) * 0.06, 0.145, 0.28 + Math.sin( a ) * 0.06, Math.PI / 2, 0, a - Math.PI / 2 ) } );

	}
	return mergePrepared( P );

}

// Animated low-tide fiddler / shore crab (compact carapace, raised pincers, 6 sidestepping legs)
function buildShoreCrabGeometry() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const V = ( x, y, z ) => new Vector3( x, y, z );
	const SHELL = { color: 0xb84428, rough: 0.36 };
	const CLAW = { color: 0xd86832, rough: 0.32 };
	// Oval domed carapace
	add( sphere( 0.055, 7, 5 ), { ...SHELL, matrix: mat4( 0, 0.04, 0, 0, 0, 0, 1.25, 0.55, 0.92 ) } );
	// Eye stalks
	for ( const s of [ - 1, 1 ] ) add( cylinder( 0.006, 0.006, 0.024, 4 ), { color: 0x161414, rough: 0.2, matrix: mat4( s * 0.022, 0.068, 0.036 ) } );
	// Front pincers (one slightly larger fiddler claw)
	add( rod( V( 0.045, 0.038, 0.03 ), V( 0.088, 0.052, 0.072 ), 0.014, 4, 0.009 ), CLAW );
	add( rod( V( - 0.045, 0.038, 0.03 ), V( - 0.075, 0.046, 0.062 ), 0.010, 4, 0.007 ), CLAW );
	// 3 legs per side
	for ( const s of [ - 1, 1 ] ) {

		for ( let k = - 1; k <= 1; k ++ ) {

			add( rod( V( s * 0.05, 0.036, k * 0.022 ), V( s * 0.098, 0.006, k * 0.034 ), 0.0055, 3, 0.003 ), SHELL );

		}

	}
	return mergePrepared( P );

}

function buildShimmerGeometry() {

	const P = [];
	// Subtle mother-of-pearl glint bead hovering above gatherable low-tide finds
	P.push( prepare( sphere( 0.052, 7, 5 ), { color: 0x8ef2d6, rough: 0.2, matrix: mat4( 0, 0.36, 0 ) } ) );
	return mergePrepared( P );

}

async function loadLambisShellAsset() {

	const readBytes = async ( url ) => {

		if ( globalThis.__debrisFile ) return globalThis.__debrisFile( url );
		const r = await fetch( url );
		if ( ! r.ok ) throw new Error( 'shell glb ' + r.status );
		return r.arrayBuffer();

	};
	const readPixels = async ( url ) => {

		if ( globalThis.__debrisImage ) return globalThis.__debrisImage( url );
		const r = await fetch( url );
		if ( ! r.ok ) throw new Error( 'shell tex ' + r.status );
		const bmp = await createImageBitmap( await r.blob() );
		const cv = new OffscreenCanvas( bmp.width, bmp.height );
		const ctx = cv.getContext( '2d', { willReadFrequently: true } );
		ctx.drawImage( bmp, 0, 0 );
		const px = ctx.getImageData( 0, 0, bmp.width, bmp.height ).data;
		return { data: new Uint8Array( px.buffer, px.byteOffset, px.byteLength ), width: bmp.width, height: bmp.height };

	};
	if ( ! globalThis.__debrisFile && ( typeof fetch !== 'function' || typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined' ) ) return null;
	const [ glbBuf, img ] = await Promise.all( [
		readBytes( SHELL_BASE + 'lambis_shell.glb' ),
		readPixels( SHELL_BASE + 'lambis_shell_albedo.jpg' ),
	] );
	const parsed = parseGLB( glbBuf );
	const found = parsed.meshes?.find( ( m ) => m.name?.startsWith( 'LOD0' ) ) || parsed.meshes?.[ 0 ];
	const geo = found?.geometry;
	if ( ! geo?.attributes?.position ) return null;

	const tex = new Texture( {
		label: 'tidalForageShellAlbedo',
		width: img.width,
		height: img.height,
		format: 'rgba8unorm-srgb',
		mips: true,
		usage: [ 'sample', 'copyDst' ],
		data: img.data,
	} );
	tex.getGPU();
	generateMipmaps( tex );

	const mat = new Material( {
		name: 'tidalForageScannedShell',
		textures: { shellAlb: tex },
		roughness: 0.32,
		metalness: 0.05,
		underwaterLighting: 'lite',
		surface: 's.albedo *= textureSample( shellAlb, smpAnisoClamp, in.uv ).rgb;',
	} );
	return { geo, mat };

}

export class TidalForageWorld {

	constructor( { scene, terrain } ) {

		this.group = new Group();
		this.group.name = 'TidalForageWorld';
		const geo = buildForageClusterGeometry();
		const crabGeo = buildShoreCrabGeometry();
		const shimmerGeo = buildShimmerGeometry();
		const mat = new Material( {
			name: 'tidalForage',
			vertexColors: true,
			roughness: 0.40,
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
			const crab = new Mesh( crabGeo, mat );
			crab.name = 'TidalCrab:' + site.id;
			crab.castShadow = true;
			crab.position.set( 0.48, 0.01, - 0.25 );
			const shimmer = new Mesh( shimmerGeo, shimmerMat );
			shimmer.castShadow = false;
			cluster.add( mesh, crab, shimmer );
			this.group.add( cluster );
			return {
				site,
				groundY,
				position: new Vector3( site.x, groundY, site.z ),
				cluster,
				mesh,
				crab,
				shimmer,
				phase: idx * 1.7,
				exposed: false,
			};

		} );
		if ( scene ) scene.add( this.group );

		// Asynchronously mount real CC0 photoscanned lambis_shell.glb conch shells onto each exposed rock
		this.scannedShellsReady = loadLambisShellAsset().then( ( asset ) => {

			if ( ! asset ) return false;
			for ( const e of this.entries ) {

				for ( const [ sx, sy, sz, ry, sc ] of [ [ 0.26, 0.145, 0.16, 0.8, 1.35 ], [ - 0.08, 0.142, 0.22, - 1.4, 1.05 ] ] ) {

					const shell = new Mesh( asset.geo, asset.mat );
					shell.position.set( sx, sy, sz );
					shell.rotation.set( 0.08, ry, - 0.05 );
					shell.scale.setScalar( sc );
					shell.castShadow = true;
					e.cluster.add( shell );

				}

			}
			return true;

		} ).catch( () => false );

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
			e.crab.visible = exposed;
			if ( exposed ) {

				// Sidestepping coastal crab: brief scuttles around the wet tidepool rock with pauses
				const cyc = ( t * 0.55 + e.phase ) % 4.0;
				const moving = cyc < 1.6;
				const ang = e.phase + Math.floor( ( t * 0.55 + e.phase ) / 4.0 ) * 1.15 + ( moving ? cyc * 0.72 : 1.15 );
				const r = 0.52 + 0.12 * Math.sin( ang * 2 );
				e.crab.position.set( Math.cos( ang ) * r, 0.01 + ( moving ? Math.abs( Math.sin( t * 18 ) ) * 0.008 : 0 ), Math.sin( ang ) * r );
				e.crab.rotation.y = ang + Math.PI * 0.5;

			}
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
