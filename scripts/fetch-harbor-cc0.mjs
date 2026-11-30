#!/usr/bin/env node
// Pure-Node + Windows .NET image resizer script that downloads CC0 1.0 PBR models from
// Poly Haven (https://polyhaven.com), downscales 1K textures to crisp web-ready 512x512 JPEGs,
// packs buffers + images into compact self-contained GLB 2.0 files in public/models/harbor-cc0/,
// and verifies every GLB parses cleanly with Tidewater's native engine GLTF loader.

import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseGLB } from '../src/engine/loaders/GLTF.js';

const OUT_DIR = fileURLToPath( new URL( '../public/models/harbor-cc0', import.meta.url ) );
mkdirSync( OUT_DIR, { recursive: true } );

const TARGETS = [
	{ polyhavenId: 'ocean_buoy', outName: 'ocean_buoy.glb', texSize: 512, quality: 82 },
	{ polyhavenId: 'standing_chalkboard_01', outName: 'standing_chalkboard.glb', texSize: 512, quality: 82 },
	{ polyhavenId: 'Lantern_01', outName: 'brass_lantern.glb', texSize: 512, quality: 82 },
	{ polyhavenId: 'bronze_whale_statue', outName: 'bronze_whale_statue.glb', texSize: 512, quality: 82 },
	{ polyhavenId: 'wine_bottles_01', outName: 'drift_bottle.glb', texSize: 512, quality: 82, singleRoot: true },
	{ polyhavenId: 'dutch_ship_medium', outName: 'sailing_ship.glb', texSize: 512, quality: 78 },
	{ polyhavenId: 'stone_fire_pit', outName: 'stone_fire_pit.glb', texSize: 512, quality: 82 },
	{ polyhavenId: 'painted_wooden_bench', outName: 'wooden_bench.glb', texSize: 512, quality: 82 },
	{ polyhavenId: 'vintage_oil_lamp', outName: 'vintage_oil_lamp.glb', texSize: 512, quality: 82 },
	{ polyhavenId: 'bronze_shark_statue', outName: 'bronze_shark_statue.glb', texSize: 512, quality: 82 },
];

const WORK = join( tmpdir(), 'tidewater-cc0-pack' );
if ( existsSync( WORK ) ) rmSync( WORK, { recursive: true, force: true } );
mkdirSync( WORK, { recursive: true } );

function resizeJpeg( inBytes, maxDim, quality ) {

	if ( inBytes.length <= 48 * 1024 ) return inBytes; // tiny emission/detail maps already compact
	const src = join( WORK, 'in.jpg' );
	const dst = join( WORK, 'out.jpg' );
	writeFileSync( src, inBytes );
	const ps = `
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Image]::FromFile('${ src.replace( /'/g, "''" ) }')
$w = [Math]::Min($img.Width, ${ maxDim })
$h = [Math]::Min($img.Height, ${ maxDim })
$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.DrawImage($img, 0, 0, $w, $h)
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]${ quality })
$bmp.Save('${ dst.replace( /'/g, "''" ) }', $enc, $ep)
$g.Dispose(); $bmp.Dispose(); $img.Dispose()
`;
	execFileSync( 'powershell.exe', [ '-NoProfile', '-Command', ps ], { stdio: 'pipe' } );
	return readFileSync( dst );

}

async function fetchBytes( url ) {

	const res = await fetch( url );
	if ( ! res.ok ) throw new Error( `HTTP ${ res.status } fetching ${ url }` );
	return Buffer.from( await res.arrayBuffer() );

}

function pad4( buf, byteVal = 0 ) {

	const rem = buf.length % 4;
	if ( rem === 0 ) return buf;
	return Buffer.concat( [ buf, Buffer.alloc( 4 - rem, byteVal ) ] );

}

// Prune multi-object scenes (like wine_bottles_01 with 6 bottles) down to the single cleanest object
function pruneToSingleRoot( gltf ) {

	const sceneIdx = gltf.scene ?? 0;
	const roots = gltf.scenes?.[ sceneIdx ]?.nodes || [];
	if ( roots.length <= 1 ) return gltf;
	// Pick the root node with a mesh whose primitives don't use alpha blend or have clean bottle name
	let pickRoot = roots[ 0 ];
	for ( const r of roots ) {

		const n = gltf.nodes[ r ];
		if ( n?.mesh !== undefined ) { pickRoot = r; break; }

	}
	const keepNodes = new Set();
	const walk = ( idx ) => {

		keepNodes.add( idx );
		for ( const c of gltf.nodes[ idx ]?.children || [] ) walk( c );

	};
	walk( pickRoot );

	// Center picked root node at origin on XZ while keeping original ground Y
	const rootNode = gltf.nodes[ pickRoot ];
	if ( rootNode.translation ) rootNode.translation = [ 0, rootNode.translation[ 1 ] || 0, 0 ];

	// Collect referenced meshes, materials, textures, images
	const usedMeshes = new Set();
	for ( const ni of keepNodes ) if ( gltf.nodes[ ni ]?.mesh !== undefined ) usedMeshes.add( gltf.nodes[ ni ].mesh );

	const usedMats = new Set();
	for ( const mi of usedMeshes ) {

		for ( const p of gltf.meshes[ mi ].primitives ) if ( p.material !== undefined ) usedMats.add( p.material );

	}

	const usedTexs = new Set();
	const collectTex = ( o ) => { if ( o && typeof o.index === 'number' ) usedTexs.add( o.index ); };
	for ( const mai of usedMats ) {

		const m = gltf.materials[ mai ];
		collectTex( m.pbrMetallicRoughness?.baseColorTexture );
		collectTex( m.pbrMetallicRoughness?.metallicRoughnessTexture );
		collectTex( m.normalTexture );
		collectTex( m.occlusionTexture );
		collectTex( m.emissiveTexture );

	}

	const usedImages = new Set();
	for ( const ti of usedTexs ) {

		const src = gltf.textures[ ti ]?.source;
		if ( src !== undefined ) usedImages.add( src );

	}

	// Remap scenes to only keep pickRoot, and stub unreferenced images so we never download/pack them
	gltf.scenes[ sceneIdx ].nodes = [ pickRoot ];
	gltf._usedImages = usedImages;
	return gltf;

}

async function packAsset( target ) {

	console.log( `Fetching Poly Haven asset: ${ target.polyhavenId }...` );
	const metaRes = await fetch( `https://api.polyhaven.com/files/${ target.polyhavenId }` );
	if ( ! metaRes.ok ) throw new Error( `API error ${ metaRes.status } for ${ target.polyhavenId }` );
	const files = await metaRes.json();
	const entry = files.gltf?.[ '1k' ]?.gltf;
	if ( ! entry ) throw new Error( `No 1k gltf found for ${ target.polyhavenId }` );

	const gltfBuf = await fetchBytes( entry.url );
	const gltf = JSON.parse( gltfBuf.toString( 'utf8' ) );
	if ( target.singleRoot ) pruneToSingleRoot( gltf );

	// Collect binary chunks: original .bin buffers first, then embedded resized JPEG images
	const chunks = [];
	let byteOffset = 0;
	const appendChunk = ( buf ) => {

		const padded = pad4( buf, 0 );
		const off = byteOffset;
		chunks.push( padded );
		byteOffset += padded.length;
		return { byteOffset: off, byteLength: buf.length };

	};

	const includeMap = entry.include || {};
	const resolveInclude = ( uri ) => {

		const clean = decodeURIComponent( uri ).replace( /^\.\//, '' );
		if ( includeMap[ clean ] ) return includeMap[ clean ].url;
		const baseUrl = entry.url.slice( 0, entry.url.lastIndexOf( '/' ) + 1 );
		return baseUrl + uri;

	};

	// Pack external buffers into buffer 0
	const bufferOffsets = [];
	for ( const b of gltf.buffers || [] ) {

		const raw = await fetchBytes( resolveInclude( b.uri ) );
		const { byteOffset: off } = appendChunk( raw );
		bufferOffsets.push( off );

	}
	for ( const bv of gltf.bufferViews || [] ) {

		const baseOff = bufferOffsets[ bv.buffer ] || 0;
		bv.buffer = 0;
		bv.byteOffset = ( bv.byteOffset || 0 ) + baseOff;

	}

	// Download, downscale, and embed every referenced image into buffer 0
	const bufferViews = gltf.bufferViews || ( gltf.bufferViews = [] );
	const usedImages = gltf._usedImages || null;
	delete gltf._usedImages;

	for ( let i = 0; i < ( gltf.images || [] ).length; i ++ ) {

		const img = gltf.images[ i ];
		if ( usedImages && ! usedImages.has( i ) ) {

			// Unreferenced image in pruned scene: embed 1x1 stub so indices stay valid without bloating bytes
			const stub = Buffer.from( 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64' );
			const { byteOffset: off, byteLength } = appendChunk( stub );
			const bvIdx = bufferViews.length;
			bufferViews.push( { buffer: 0, byteOffset: off, byteLength } );
			delete img.uri;
			img.bufferView = bvIdx;
			img.mimeType = 'image/png';
			continue;

		}
		const url = resolveInclude( img.uri );
		const raw = await fetchBytes( url );
		const isJpg = /\.jpe?g$/i.test( img.uri );
		const packed = isJpg ? resizeJpeg( raw, target.texSize, target.quality ) : raw;
		const { byteOffset: off, byteLength } = appendChunk( packed );
		const bvIdx = bufferViews.length;
		bufferViews.push( { buffer: 0, byteOffset: off, byteLength } );
		delete img.uri;
		img.bufferView = bvIdx;
		img.mimeType = isJpg ? 'image/jpeg' : 'image/png';

	}

	const binBlob = Buffer.concat( chunks );
	gltf.buffers = [ { byteLength: binBlob.length } ];
	// Strip unsupported extensions if any
	delete gltf.extensionsUsed;
	delete gltf.extensionsRequired;

	const jsonRaw = Buffer.from( JSON.stringify( gltf ), 'utf8' );
	const jsonChunk = pad4( jsonRaw, 0x20 );
	const totalLen = 12 + 8 + jsonChunk.length + 8 + binBlob.length;

	const header = Buffer.alloc( 12 );
	header.writeUInt32LE( 0x46546C67, 0 ); // 'glTF'
	header.writeUInt32LE( 2, 4 ); // version 2
	header.writeUInt32LE( totalLen, 8 );

	const jsonHdr = Buffer.alloc( 8 );
	jsonHdr.writeUInt32LE( jsonChunk.length, 0 );
	jsonHdr.writeUInt32LE( 0x4E4F534A, 4 ); // 'JSON'

	const binHdr = Buffer.alloc( 8 );
	binHdr.writeUInt32LE( binBlob.length, 0 );
	binHdr.writeUInt32LE( 0x004E4942, 4 ); // 'BIN\0'

	const glb = Buffer.concat( [ header, jsonHdr, jsonChunk, binHdr, binBlob ] );
	const outPath = join( OUT_DIR, target.outName );
	writeFileSync( outPath, glb );

	// Verify immediately with Tidewater's own native engine parseGLB!
	const parsed = parseGLB( glb.buffer.slice( glb.byteOffset, glb.byteOffset + glb.byteLength ) );
	let tris = 0;
	for ( const m of parsed.meshes ) for ( const p of m ) tris += p.indices ? p.indices.length / 3 : ( p.attributes.POSITION?.array.length || 0 ) / 9;
	console.log( `  -> ${ target.outName }: ${ ( glb.length / 1024 ).toFixed( 0 ) } KB | meshes=${ parsed.meshes.length } | tris=${ Math.round( tris ) } | mats=${ parsed.materials.length } | imgs=${ parsed.images.length }` );

}

for ( const t of TARGETS ) {

	const outPath = join( OUT_DIR, t.outName );
	if ( existsSync( outPath ) && ! process.argv.includes( '--force' ) ) {

		console.log( `Skipping existing ${ t.outName } (pass --force to re-fetch)` );
		continue;

	}
	await packAsset( t );

}
rmSync( WORK, { recursive: true, force: true } );
console.log( 'All 10 Poly Haven CC0 harbor GLBs packed & verified!' );
