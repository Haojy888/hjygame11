// Pure-Node generator for the 3 offshore legendary billfish realistic skinned GLBs
// (public/models/fish-realistic/{blueMarlin,swordfish,sailfish}.glb) and their studio-lit
// WebGPU guide portraits (public/images/fish-realistic/{blueMarlin,swordfish,sailfish}.png).
//
// Zero external dependencies: builds anatomical meshes from FishGeometry, computes clean
// multi-region UVs, synthesizes high-detail PBR albedo/normal/ORM textures, rigs a 6-bone
// spine with a smooth idle swim clip, packs valid glTF 2.0 binary GLBs, and renders real
// studio PNG portraits through the engine's WebGPU FishPortrait pipeline.

import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import { SPECIES, SKIN } from '../src/world/fish/FishSpecies.js';
import { fishGeometry, PART } from '../src/world/fish/FishGeometry.js';
import { LEGENDARY_FISH_IDS } from '../src/game/FishTable.js';

const clamp = ( v, lo, hi ) => Math.max( lo, Math.min( hi, v ) );
const lerp = ( a, b, t ) => a + ( b - a ) * t;
const smooth = ( e0, e1, x ) => {

	const t = clamp( ( x - e0 ) / ( e1 - e0 ), 0, 1 );
	return t * t * ( 3 - 2 * t );

};
const hexRGB = ( hex ) => [ ( ( hex >> 16 ) & 255 ) / 255, ( ( hex >> 8 ) & 255 ) / 255, ( hex & 255 ) / 255 ];
const mix3 = ( a, b, t ) => [ lerp( a[ 0 ], b[ 0 ], t ), lerp( a[ 1 ], b[ 1 ], t ), lerp( a[ 2 ], b[ 2 ], t ) ];

// ---- Pure-Node RGBA PNG encoder (CRC32 + zlib.deflateSync)
const CRC_TABLE = new Uint32Array( 256 );
for ( let n = 0; n < 256; n ++ ) {

	let c = n;
	for ( let k = 0; k < 8; k ++ ) c = ( c & 1 ) ? ( 0xedb88320 ^ ( c >>> 1 ) ) : ( c >>> 1 );
	CRC_TABLE[ n ] = c >>> 0;

}
function crc32( buf ) {

	let c = 0xffffffff;
	for ( let i = 0; i < buf.length; i ++ ) c = CRC_TABLE[ ( c ^ buf[ i ] ) & 0xff ] ^ ( c >>> 8 );
	return ( c ^ 0xffffffff ) >>> 0;

}
function pngChunk( type, data ) {

	const len = Buffer.alloc( 4 );
	len.writeUInt32BE( data.length, 0 );
	const tag = Buffer.from( type, 'ascii' );
	const body = Buffer.concat( [ tag, data ] );
	const crc = Buffer.alloc( 4 );
	crc.writeUInt32BE( crc32( body ), 0 );
	return Buffer.concat( [ len, body, crc ] );

}
function encodePNG( width, height, rgba ) {

	const stride = width * 4;
	const raw = Buffer.alloc( ( stride + 1 ) * height );
	for ( let y = 0; y < height; y ++ ) {

		raw[ y * ( stride + 1 ) ] = 0; // filter type 0
		Buffer.from( rgba.buffer, rgba.byteOffset + y * stride, stride ).copy( raw, y * ( stride + 1 ) + 1 );

	}
	const ihdr = Buffer.alloc( 13 );
	ihdr.writeUInt32BE( width, 0 );
	ihdr.writeUInt32BE( height, 4 );
	ihdr[ 8 ] = 8; // bit depth
	ihdr[ 9 ] = 6; // RGBA
	ihdr[ 10 ] = 0; ihdr[ 11 ] = 0; ihdr[ 12 ] = 0;
	const idat = deflateSync( raw, { level: 9 } );
	return Buffer.concat( [
		Buffer.from( [ 137, 80, 78, 71, 13, 10, 26, 10 ] ),
		pngChunk( 'IHDR', ihdr ),
		pngChunk( 'IDAT', idat ),
		pngChunk( 'IEND', Buffer.alloc( 0 ) ),
	] );

}

// ---- High-detail procedural PBR textures for each legendary billfish (512x512 atlas)
// Atlas layout:
//   v 0.00..0.52 : Body flank (u = snout->tail, v = dorsal 0.02 .. ventral 0.50)
//   v 0.55..0.98, u 0.02..0.48 : Dorsal / Sail & Anal fins (u = fin span, v = base->edge)
//   v 0.55..0.98, u 0.52..0.80 : Caudal / Pectoral / Pelvic fins
//   v 0.55..0.98, u 0.83..0.98 : Eye & mouth cavity
function paintBillfishTextures( speciesId, size = 512 ) {

	const S = SPECIES[ speciesId ];
	const K = SKIN[ speciesId ];
	const back = hexRGB( K.back );
	const flank = hexRGB( K.flank );
	const belly = hexRGB( K.belly );
	const finCol = hexRGB( K.fin );
	const edgeCol = hexRGB( K.edge );
	const irisCol = hexRGB( S.iris );

	const albedo = new Uint8Array( size * size * 4 );
	const normal = new Uint8Array( size * size * 4 );
	const orm = new Uint8Array( size * size * 4 );

	const hash = ( x, y ) => {

		const s = Math.sin( x * 127.1 + y * 311.7 ) * 43758.5453;
		return s - Math.floor( s );

	};
	const vnoise = ( x, y ) => {

		const ix = Math.floor( x ), iy = Math.floor( y );
		const fx = x - ix, fy = y - iy;
		const ux = fx * fx * ( 3 - 2 * fx ), uy = fy * fy * ( 3 - 2 * fy );
		const a = hash( ix, iy ), b = hash( ix + 1, iy ), c = hash( ix, iy + 1 ), d = hash( ix + 1, iy + 1 );
		return lerp( lerp( a, b, ux ), lerp( c, d, ux ), uy );

	};

	for ( let py = 0; py < size; py ++ ) {

		const v = ( py + 0.5 ) / size;
		for ( let px = 0; px < size; px ++ ) {

			const u = ( px + 0.5 ) / size;
			let rgb = [ 0.4, 0.5, 0.6 ];
			let rough = K.rough ?? 0.28;
			let metal = 0.28;
			let nx = 0, ny = 0;

			if ( v < 0.53 ) {

				// ---- Body skin region (u: 0 snout .. 1 peduncle; h: +1 back .. -1 belly)
				const h = 1 - clamp( ( v - 0.02 ) / 0.48, 0, 1 ) * 2;
				const topW = smooth( 0.05, 0.65, h );
				const bellyW = smooth( - 0.08, - 0.72, h );
				rgb = mix3( flank, back, topW );
				rgb = mix3( rgb, belly, bellyW );

				// Subtle pelagic iridescence shimmer along upper flank
				const n1 = vnoise( u * 18, h * 9 );
				const n2 = vnoise( u * 55, h * 26 );

				// Spear / sword bill darkening toward tip
				const billEnd = speciesId === 'swordfish' ? 0.26 : 0.19;
				if ( u < billEnd ) {

					const billDark = smooth( billEnd, 0.04, u );
					rgb = mix3( rgb, [ back[ 0 ] * 0.55, back[ 1 ] * 0.6, back[ 2 ] * 0.68 ], billDark * 0.75 );
					rough = lerp( rough, 0.22, billDark );

				}

				// Species-distinctive flank markings!
				if ( speciesId === 'blueMarlin' ) {

					// 14 electric cobalt-cyan vertical bars along upper-mid flank
					const barZone = smooth( 0.30, 0.40, u ) * smooth( 0.90, 0.78, u ) * smooth( - 0.22, 0.12, h ) * smooth( 0.85, 0.45, h );
					const stripe = Math.pow( Math.max( 0, Math.sin( ( u - 0.32 ) * 14 * Math.PI * 2 + n1 * 0.5 ) ), 3.2 );
					rgb = mix3( rgb, [ 0.36, 0.72, 0.98 ], stripe * barZone * 0.72 );
					metal = lerp( 0.38, 0.55, smooth( - 0.3, 0.3, h ) );

				} else if ( speciesId === 'swordfish' ) {

					// Sleek dark bronze-indigo upper mantle & bright silver-steel flank
					const mantle = smooth( 0.02, 0.38, h );
					rgb = mix3( [ 0.72, 0.77, 0.83 ], [ 0.10, 0.14, 0.24 ], mantle );
					rgb = mix3( rgb, [ 0.86, 0.89, 0.92 ], smooth( - 0.15, - 0.65, h ) );
					// Subtle warm bronze dorsal sheen
					const sheen = smooth( 0.15, 0.5, h ) * smooth( 0.85, 0.45, h ) * ( 0.6 + 0.4 * n1 );
					rgb = mix3( rgb, [ 0.30, 0.34, 0.46 ], sheen * 0.35 );
					metal = lerp( 0.48, 0.62, smooth( - 0.4, 0.2, h ) );
					rough = 0.22;

				} else if ( speciesId === 'sailfish' ) {

					// ~18 rows of glowing pale-blue bead bars along cobalt-silver flank
					const barZone = smooth( 0.30, 0.38, u ) * smooth( 0.88, 0.76, u ) * smooth( - 0.25, 0.12, h ) * smooth( 0.78, 0.35, h );
					const barX = Math.pow( Math.max( 0, Math.sin( ( u - 0.30 ) * 18 * Math.PI * 2 ) ), 4 );
					const dotY = 0.55 + 0.45 * Math.sin( h * 18 * Math.PI );
					rgb = mix3( rgb, [ 0.52, 0.84, 1.0 ], barX * dotY * barZone * 0.78 );
					metal = 0.42;

				}

				// Lateral line & subtle gill opercle edge crease
				const latY = ( S.lateral || 0.25 ) + ( S.arch || 0.1 ) * Math.exp( - ( ( ( u - 0.38 ) / 0.12 ) ** 2 ) );
				const latDist = Math.abs( h - latY );
				if ( latDist < 0.035 && u > 0.30 && u < 0.94 ) {

					const lw = 1 - latDist / 0.035;
					rgb = mix3( rgb, [ rgb[ 0 ] * 0.75, rgb[ 1 ] * 0.82, rgb[ 2 ] * 0.9 ], lw * 0.45 );
					ny += ( h > latY ? 0.35 : - 0.35 ) * lw;

				}
				const opU = S.opercle || 0.36;
				const opCurve = opU - 0.035 * Math.cos( clamp( h, - 0.8, 0.8 ) * Math.PI * 0.6 );
				const opDist = Math.abs( u - opCurve );
				if ( opDist < 0.014 && h > - 0.65 && h < 0.58 ) {

					const ow = 1 - opDist / 0.014;
					rgb = mix3( rgb, [ 0.05, 0.08, 0.12 ], ow * 0.62 );
					nx += ( u > opCurve ? 0.55 : - 0.55 ) * ow;

				}

				// Micro skin grain + wet gloss
				const grain = ( n2 - 0.5 ) * 0.06;
				rgb = [ clamp( rgb[ 0 ] + grain, 0, 1 ), clamp( rgb[ 1 ] + grain, 0, 1 ), clamp( rgb[ 2 ] + grain, 0, 1 ) ];
				nx += ( vnoise( u * 90 + 1.2, h * 45 ) - 0.5 ) * 0.14;
				ny += ( vnoise( u * 90, h * 45 + 1.2 ) - 0.5 ) * 0.14;

			} else if ( u < 0.50 ) {

				// ---- Dorsal / Sail & Anal fin region
				const fu = clamp( ( u - 0.02 ) / 0.46, 0, 1 );
				const fv = clamp( ( v - 0.55 ) / 0.43, 0, 1 ); // 0 base -> 1 tip
				rgb = mix3( finCol, edgeCol, smooth( 0.25, 0.95, fv ) );
				// Pronounced fin ray ridges
				const rayFreq = speciesId === 'sailfish' ? 42 : 28;
				const rayWave = Math.sin( fu * rayFreq * Math.PI * 2 );
				const ray = smooth( 0.2, 0.95, rayWave );
				rgb = mix3( rgb, [ Math.min( 1, finCol[ 0 ] * 1.45 + 0.08 ), Math.min( 1, finCol[ 1 ] * 1.45 + 0.12 ), Math.min( 1, finCol[ 2 ] * 1.55 + 0.18 ) ], ray * 0.42 );
				nx = Math.cos( fu * rayFreq * Math.PI * 2 ) * 0.45;

				// Iconic spotted sailfish dorsal fin!
				if ( speciesId === 'sailfish' ) {

					// Electric sapphire sheen + dark navy leopard spots scattered across the towering sail
					const sailSheen = smooth( 0.15, 0.85, fv ) * ( 0.7 + 0.3 * vnoise( fu * 12, fv * 8 ) );
					rgb = mix3( rgb, [ 0.12, 0.32, 0.78 ], sailSheen * 0.55 );
					const cellX = fu * 16, cellY = fv * 8;
					const ix = Math.floor( cellX ), iy = Math.floor( cellY );
					const fx = ( cellX - ix ) - ( 0.28 + 0.44 * hash( ix, iy ) );
					const fy = ( cellY - iy ) - ( 0.28 + 0.44 * hash( ix + 19, iy + 7 ) );
					const dist = Math.hypot( fx, fy );
					const spot = smooth( 0.26, 0.12, dist ) * smooth( 0.10, 0.25, fv ) * smooth( 0.96, 0.82, fv );
					rgb = mix3( rgb, [ 0.03, 0.05, 0.14 ], spot * 0.92 );

				}
				rough = 0.34;
				metal = 0.20;

			} else if ( u < 0.82 ) {

				// ---- Caudal / Pectoral / Pelvic fins
				const fu = clamp( ( u - 0.52 ) / 0.28, 0, 1 );
				const fv = clamp( ( v - 0.55 ) / 0.43, 0, 1 );
				rgb = mix3( finCol, edgeCol, smooth( 0.15, 0.92, fv ) );
				const rayWave = Math.sin( fu * 22 * Math.PI * 2 );
				rgb = mix3( rgb, [ Math.min( 1, finCol[ 0 ] * 1.3 + 0.1 ), Math.min( 1, finCol[ 1 ] * 1.35 + 0.12 ), Math.min( 1, finCol[ 2 ] * 1.45 + 0.15 ) ], smooth( 0.3, 0.95, rayWave ) * 0.35 );
				nx = Math.cos( fu * 22 * Math.PI * 2 ) * 0.35;
				rough = 0.30;
				metal = 0.26;

			} else {

				// ---- Eye (top half of tile) & mouth cavity (bottom strip)
				const eu = ( ( u - 0.83 ) / 0.15 ) * 2 - 1;
				const ev = ( ( v - 0.56 ) / 0.32 ) * 2 - 1;
				if ( v < 0.89 ) {

					const r = Math.hypot( eu, ev );
					const ang = Math.atan2( ev, eu );
					if ( r < 0.44 ) {

						// Deep glossy black pupil with crisp corneal glint
						rgb = [ 0.02, 0.03, 0.05 ];
						const glint = smooth( 0.16, 0.03, Math.hypot( eu + 0.16, ev + 0.16 ) );
						rgb = mix3( rgb, [ 0.95, 0.98, 1.0 ], glint * 0.85 );

					} else if ( r < 0.88 ) {

						// Metallic iris with radial striations
						const streak = 0.82 + 0.18 * Math.sin( ang * 24 + vnoise( eu * 6, ev * 6 ) * 4 );
						const ring = smooth( 0.88, 0.65, r );
						rgb = [ clamp( irisCol[ 0 ] * streak * ring, 0, 1 ), clamp( irisCol[ 1 ] * streak * ring, 0, 1 ), clamp( irisCol[ 2 ] * streak * ring, 0, 1 ) ];

					} else {

						rgb = [ back[ 0 ] * 0.5, back[ 1 ] * 0.55, back[ 2 ] * 0.6 ];

					}
					rough = 0.08;
					metal = 0.18;

				} else {

					// Mouth interior
					rgb = [ 0.18, 0.10, 0.12 ];
					rough = 0.55;
					metal = 0.0;

				}

			}

			const o = ( py * size + px ) * 4;
			albedo[ o ] = Math.round( clamp( rgb[ 0 ], 0, 1 ) * 255 );
			albedo[ o + 1 ] = Math.round( clamp( rgb[ 1 ], 0, 1 ) * 255 );
			albedo[ o + 2 ] = Math.round( clamp( rgb[ 2 ], 0, 1 ) * 255 );
			albedo[ o + 3 ] = 255;

			const nz = Math.sqrt( Math.max( 0.1, 1 - nx * nx - ny * ny ) );
			normal[ o ] = Math.round( clamp( nx * 0.5 + 0.5, 0, 1 ) * 255 );
			normal[ o + 1 ] = Math.round( clamp( ny * 0.5 + 0.5, 0, 1 ) * 255 );
			normal[ o + 2 ] = Math.round( clamp( nz * 0.5 + 0.5, 0, 1 ) * 255 );
			normal[ o + 3 ] = 255;

			// glTF ORM: R = AO, G = Roughness, B = Metallic
			orm[ o ] = 255;
			orm[ o + 1 ] = Math.round( clamp( rough, 0.05, 0.95 ) * 255 );
			orm[ o + 2 ] = Math.round( clamp( metal, 0, 0.9 ) * 255 );
			orm[ o + 3 ] = 255;

		}

	}

	return {
		albedo: encodePNG( size, size, albedo ),
		normal: encodePNG( size, size, normal ),
		orm: encodePNG( size, size, orm ),
	};

}

// ---- Build a 6-bone skinned GLB 2.0 binary matching RealFish.js & test/real-fish.mjs
function buildLegendaryGLB( speciesId ) {

	const spec = SPECIES[ speciesId ];
	const geo = fishGeometry( spec, { lod: 0, pose: 'swim' } );
	const posAttr = geo.attributes.position;
	const norAttr = geo.attributes.normal;
	const datAttr = geo.attributes.aData;
	const idxAttr = geo.index;

	const vCount = posAttr.count;
	const positions = new Float32Array( vCount * 3 );
	const normals = new Float32Array( vCount * 3 );
	const uvs = new Float32Array( vCount * 2 );
	const joints = new Uint16Array( vCount * 4 );
	const weights = new Float32Array( vCount * 4 );

	// 6-bone spine from head (+0.32) to tail tip (-0.48) along Z (model length = 1, nose +0.5, tail -0.5)
	const BONE_Z = [ 0.30, 0.12, - 0.05, - 0.21, - 0.35, - 0.47 ];
	const BONE_COUNT = BONE_Z.length;

	let minX = Infinity, minY = Infinity, minZ = Infinity;
	let maxX = - Infinity, maxY = - Infinity, maxZ = - Infinity;

	for ( let i = 0; i < vCount; i ++ ) {

		const x = posAttr.getX( i ), y = posAttr.getY( i ), z = posAttr.getZ( i );
		positions[ i * 3 ] = x;
		positions[ i * 3 + 1 ] = y;
		positions[ i * 3 + 2 ] = z;
		if ( x < minX ) minX = x; if ( x > maxX ) maxX = x;
		if ( y < minY ) minY = y; if ( y > maxY ) maxY = y;
		if ( z < minZ ) minZ = z; if ( z > maxZ ) maxZ = z;

		const nx = norAttr.getX( i ), ny = norAttr.getY( i ), nz = norAttr.getZ( i );
		const nl = Math.hypot( nx, ny, nz ) || 1;
		normals[ i * 3 ] = nx / nl;
		normals[ i * 3 + 1 ] = ny / nl;
		normals[ i * 3 + 2 ] = nz / nl;

		// Multi-region UV mapping from aData (uAlong, partId, zCoord, wCoord)
		const uAlong = clamp( datAttr.getX( i ), 0, 1 );
		const part = Math.floor( datAttr.getY( i ) + 0.01 );
		const d2 = datAttr.getZ( i );
		const d3 = datAttr.getW( i );

		let uvX = 0.5, uvY = 0.25;
		if ( part === PART.BODY ) {

			uvX = clamp( uAlong, 0.005, 0.995 );
			uvY = clamp( 0.26 - clamp( d3, - 1, 1 ) * 0.23, 0.02, 0.50 );

		} else if ( part === PART.DORSAL1 || part === PART.DORSAL2 || part === PART.ANAL ) {

			// d2 = ray frac 0..1 (base -> edge), d3 = ray index
			const span = clamp( ( uAlong - 0.30 ) / 0.62, 0, 1 );
			uvX = 0.03 + span * 0.44;
			uvY = 0.56 + clamp( d2, 0, 1 ) * 0.41;

		} else if ( part === PART.CAUDAL || part === PART.PECTORAL || part === PART.PELVIC || part === PART.FINLET ) {

			const span = clamp( ( ( d3 % 16 ) + 16 ) % 16 / 16, 0, 1 );
			uvX = 0.53 + span * 0.26;
			uvY = 0.56 + clamp( d2, 0, 1 ) * 0.41;

		} else if ( part === PART.EYE ) {

			uvX = 0.83 + ( clamp( d2, - 1, 1 ) * 0.5 + 0.5 ) * 0.15;
			uvY = 0.56 + ( clamp( d3, - 1, 1 ) * 0.5 + 0.5 ) * 0.32;

		} else {

			// Mouth cavity
			uvX = 0.90;
			uvY = 0.94;

		}
		uvs[ i * 2 ] = uvX;
		uvs[ i * 2 + 1 ] = uvY;

		// Smooth linear-blend weights between the two nearest spine bones along Z
		let b0 = 0, b1 = 0, w0 = 1, w1 = 0;
		if ( z >= BONE_Z[ 0 ] ) {

			b0 = 0; w0 = 1;

		} else if ( z <= BONE_Z[ BONE_COUNT - 1 ] ) {

			b0 = BONE_COUNT - 1; w0 = 1;

		} else {

			for ( let b = 0; b < BONE_COUNT - 1; b ++ ) {

				if ( z <= BONE_Z[ b ] && z >= BONE_Z[ b + 1 ] ) {

					b0 = b;
					b1 = b + 1;
					const t = ( BONE_Z[ b ] - z ) / ( BONE_Z[ b ] - BONE_Z[ b + 1 ] );
					const s = t * t * ( 3 - 2 * t );
					w0 = 1 - s;
					w1 = s;
					break;

				}

			}

		}
		joints[ i * 4 ] = b0;
		joints[ i * 4 + 1 ] = b1;
		weights[ i * 4 ] = w0;
		weights[ i * 4 + 1 ] = w1;

	}

	const indices = vCount > 65535
		? new Uint32Array( idxAttr.array )
		: new Uint16Array( idxAttr.array );

	// Inverse bind matrices for the 6 spine joints (each bone translated to (0, 0, BONE_Z[b]))
	const invBind = new Float32Array( BONE_COUNT * 16 );
	for ( let b = 0; b < BONE_COUNT; b ++ ) {

		const o = b * 16;
		invBind[ o ] = 1; invBind[ o + 5 ] = 1; invBind[ o + 10 ] = 1; invBind[ o + 15 ] = 1;
		invBind[ o + 14 ] = - BONE_Z[ b ];

	}

	// Smooth 2.4s travelling swimming wave animation ('idle')
	const FRAMES = 25;
	const DURATION = 2.4;
	const animTimes = Float32Array.from( { length: FRAMES }, ( _, k ) => k * DURATION / ( FRAMES - 1 ) );
	const boneAmps = [ 0.015, 0.025, 0.055, 0.095, 0.145, 0.19 ];
	const bonePhases = [ 0.0, 0.65, 1.35, 2.1, 2.85, 3.6 ];
	const boneRotTracks = [];
	for ( let b = 0; b < BONE_COUNT; b ++ ) {

		const qArr = new Float32Array( FRAMES * 4 );
		for ( let k = 0; k < FRAMES; k ++ ) {

			const phase = ( k / ( FRAMES - 1 ) ) * Math.PI * 2;
			const yaw = Math.sin( phase - bonePhases[ b ] ) * boneAmps[ b ];
			qArr[ k * 4 ] = 0;
			qArr[ k * 4 + 1 ] = Math.sin( yaw * 0.5 );
			qArr[ k * 4 + 2 ] = 0;
			qArr[ k * 4 + 3 ] = Math.cos( yaw * 0.5 );

		}
		boneRotTracks.push( qArr );

	}

	// Synthesize PBR textures
	const texPNGs = paintBillfishTextures( speciesId, 512 );

	// Pack glTF binary buffer
	const chunks = [];
	const bufferViews = [];
	const accessors = [];
	let offset = 0;
	const addView = ( typedOrBuf, target = undefined ) => {

		const buf = Buffer.isBuffer( typedOrBuf )
			? typedOrBuf
			: Buffer.from( typedOrBuf.buffer, typedOrBuf.byteOffset, typedOrBuf.byteLength );
		const pad = ( 4 - ( buf.length % 4 ) ) % 4;
		const idx = bufferViews.length;
		const view = { buffer: 0, byteOffset: offset, byteLength: buf.length };
		if ( target !== undefined ) view.target = target;
		bufferViews.push( view );
		chunks.push( buf );
		if ( pad ) chunks.push( Buffer.alloc( pad ) );
		offset += buf.length + pad;
		return idx;

	};
	const addAcc = ( arr, type, componentType, count, min = undefined, max = undefined, target = undefined ) => {

		const a = { bufferView: addView( arr, target ), componentType, count, type };
		if ( min ) a.min = min;
		if ( max ) a.max = max;
		accessors.push( a );
		return accessors.length - 1;

	};

	const accPos = addAcc( positions, 'VEC3', 5126, vCount, [ minX, minY, minZ ], [ maxX, maxY, maxZ ], 34962 );
	const accNor = addAcc( normals, 'VEC3', 5126, vCount, undefined, undefined, 34962 );
	const accUV = addAcc( uvs, 'VEC2', 5126, vCount, undefined, undefined, 34962 );
	const accJnt = addAcc( joints, 'VEC4', 5123, vCount, undefined, undefined, 34962 );
	const accWgt = addAcc( weights, 'VEC4', 5126, vCount, undefined, undefined, 34962 );
	const accIdx = addAcc( indices, 'SCALAR', vCount > 65535 ? 5125 : 5123, indices.length, undefined, undefined, 34963 );
	const accIBM = addAcc( invBind, 'MAT4', 5126, BONE_COUNT );
	const accTime = addAcc( animTimes, 'SCALAR', 5126, FRAMES, [ 0 ], [ DURATION ] );
	const accRots = boneRotTracks.map( ( tr ) => addAcc( tr, 'VEC4', 5126, FRAMES ) );

	const imgViews = [ texPNGs.albedo, texPNGs.normal, texPNGs.orm ].map( ( png ) => addView( png ) );
	const bin = Buffer.concat( chunks );

	// Node hierarchy: 0..5 = spine bone chain (0 root -> 1 -> 2 -> 3 -> 4 -> 5), 6 = skinned mesh
	const nodes = [];
	for ( let b = 0; b < BONE_COUNT; b ++ ) {

		const dz = b === 0 ? BONE_Z[ 0 ] : ( BONE_Z[ b ] - BONE_Z[ b - 1 ] );
		const node = { name: 'spine_' + b, translation: [ 0, 0, dz ] };
		if ( b < BONE_COUNT - 1 ) node.children = [ b + 1 ];
		nodes.push( node );

	}
	nodes.push( { name: speciesId, mesh: 0, skin: 0 } );

	const json = {
		asset: { version: '2.0', generator: 'Tidewater Legendary Billfish Builder' },
		scene: 0,
		scenes: [ { nodes: [ 0, BONE_COUNT ] } ],
		nodes,
		meshes: [ {
			name: speciesId,
			primitives: [ {
				mode: 4,
				indices: accIdx,
				material: 0,
				attributes: {
					POSITION: accPos,
					NORMAL: accNor,
					TEXCOORD_0: accUV,
					JOINTS_0: accJnt,
					WEIGHTS_0: accWgt,
				},
			} ],
		} ],
		skins: [ {
			name: speciesId + '_skin',
			inverseBindMatrices: accIBM,
			joints: [ 0, 1, 2, 3, 4, 5 ],
		} ],
		animations: [ {
			name: 'idle',
			samplers: accRots.map( ( out ) => ( { input: accTime, output: out, interpolation: 'LINEAR' } ) ),
			channels: accRots.map( ( _, b ) => ( { sampler: b, target: { node: b, path: 'rotation' } } ) ),
		} ],
		images: imgViews.map( ( bv ) => ( { bufferView: bv, mimeType: 'image/png' } ) ),
		textures: [ { source: 0 }, { source: 1 }, { source: 2 } ],
		materials: [ {
			name: speciesId + '_mat',
			pbrMetallicRoughness: {
				baseColorTexture: { index: 0 },
				baseColorFactor: [ 1, 1, 1, 1 ],
				metallicRoughnessTexture: { index: 2 },
				metallicFactor: 1.0,
				roughnessFactor: 1.0,
			},
			normalTexture: { index: 1, scale: 0.7 },
			doubleSided: true,
			alphaMode: 'OPAQUE',
		} ],
		buffers: [ { byteLength: bin.length } ],
		bufferViews,
		accessors,
	};

	let jsonBuf = Buffer.from( JSON.stringify( json ), 'utf8' );
	const jPad = ( 4 - ( jsonBuf.length % 4 ) ) % 4;
	if ( jPad ) jsonBuf = Buffer.concat( [ jsonBuf, Buffer.alloc( jPad, 0x20 ) ] );

	const totalLen = 12 + 8 + jsonBuf.length + 8 + bin.length;
	const glb = Buffer.alloc( totalLen );
	glb.writeUInt32LE( 0x46546c67, 0 ); // 'glTF'
	glb.writeUInt32LE( 2, 4 );
	glb.writeUInt32LE( totalLen, 8 );
	glb.writeUInt32LE( jsonBuf.length, 12 );
	glb.writeUInt32LE( 0x4e4f534a, 16 ); // 'JSON'
	jsonBuf.copy( glb, 20 );
	glb.writeUInt32LE( bin.length, 20 + jsonBuf.length );
	glb.writeUInt32LE( 0x004e4942, 24 + jsonBuf.length ); // 'BIN\0'
	bin.copy( glb, 28 + jsonBuf.length );

	return { glb, tris: indices.length / 3, verts: vCount };

}

// ---- Main: write all 3 legendary GLBs, then render real WebGPU studio PNG portraits!
const modelDir = resolve( 'public/models/fish-realistic' );
const imgDir = resolve( 'public/images/fish-realistic' );
mkdirSync( modelDir, { recursive: true } );
mkdirSync( imgDir, { recursive: true } );

for ( const id of LEGENDARY_FISH_IDS ) {

	const out = buildLegendaryGLB( id );
	const path = resolve( modelDir, id + '.glb' );
	writeFileSync( path, out.glb );
	console.log( `Built ${ id }.glb: ${ out.tris } tris, ${ out.verts } verts, ${ ( out.glb.length / 1024 ).toFixed( 1 ) } KB` );

}

// Render real WebGPU studio PNG portraits (360x170 RGBA) using FishPortrait's exact STUDIO_LIGHTING pipeline
await import( '../test/headless.mjs' );
const { GPU, Texture } = await import( '../src/engine/webgpu.js' );
const { readTexture } = await import( '../src/engine/gpu/Readback.js' );
const { setShadowMap } = await import( '../src/engine/render/wgsl/lighting.js' );
const { FishPortrait } = await import( '../src/game/FishPortrait.js' );
const { FISH } = await import( '../src/game/FishTable.js' );

await GPU.init( { headless: true } );
setShadowMap( new Texture( { width: 1, height: 1, depth: 1, dimension: '2d-array', format: 'depth32float', usage: [ 'sample', 'render' ] } ) );
const portrait = new FishPortrait();
const W = 360, H = 170;
const target = portrait._target( 'legendaryThumb', W * 2, H * 2 );
const rgbaTex = new Texture( { width: W, height: H, format: 'rgba8unorm', usage: [ 'render', 'copySrc' ] } );
const pass = portrait._pass( 'rgba8unorm', () => target.hdr );

for ( const id of LEGENDARY_FISH_IDS ) {

	const kg = FISH[ id ].kg[ 0 ] * 0.4 + FISH[ id ].kg[ 1 ] * 0.6;
	GPU.beginFrame();
	const L = portrait._place( id, kg, { yaw: - 0.06, pitch: 0.02, curl: 0.06, jaw: 0 } );
	portrait.light.sweep = 0.45;
	portrait._frame( L, target.w, target.h, 0.84 );
	portrait._draw( target );
	pass.render( { colorViews: [ rgbaTex.view() ], clear: [ 0, 0, 0, 0 ] } );
	GPU.submit();
	await GPU.pipelinesReady();
	await GPU.queue.onSubmittedWorkDone();

	const raw = new Uint8Array( ( await readTexture( rgbaTex ) ).data );
	// Un-premultiply alpha for clean straight-alpha PNG
	for ( let i = 0; i < raw.length; i += 4 ) {

		const a = raw[ i + 3 ];
		if ( a > 0 && a < 255 ) {

			raw[ i ] = Math.min( 255, Math.round( raw[ i ] * 255 / a ) );
			raw[ i + 1 ] = Math.min( 255, Math.round( raw[ i + 1 ] * 255 / a ) );
			raw[ i + 2 ] = Math.min( 255, Math.round( raw[ i + 2 ] * 255 / a ) );

		}

	}
	const png = encodePNG( W, H, raw );
	writeFileSync( resolve( imgDir, id + '.png' ), png );
	console.log( `Rendered studio portrait ${ id }.png (${ W }x${ H }, ${ ( png.length / 1024 ).toFixed( 1 ) } KB)` );

}
process.exit( 0 );
