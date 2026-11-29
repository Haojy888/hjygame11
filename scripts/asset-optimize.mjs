#!/usr/bin/env node
// Pure-Node asset optimizer tailored for Tidewater's custom WebGPU engine & GLB loaders.
// Preserves 100% of GLB geometry, skinning, animations, custom attributes, zero glTF extensions,
// and 8-bit non-interlaced PNG format (required by src/engine/loaders/GLTF.js, WhaleTextures.js & tests).
//
// Usage:
//   node scripts/asset-optimize.mjs               # dry-run: report exact byte savings without modifying files
//   node scripts/asset-optimize.mjs --apply       # optimize in-place with round-trip GLB/PNG validation

import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync, deflateSync } from 'node:zlib';
import { parseGLB } from '../src/engine/loaders/GLTF.js';

const ROOT = fileURLToPath( new URL( '../public', import.meta.url ) );
const APPLY = process.argv.includes( '--apply' );

// ------------------------------------------------------------------ CRC32 + PNG codec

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

function paeth( a, b, c ) {

	const p = a + b - c;
	const pa = Math.abs( p - a ), pb = Math.abs( p - b ), pc = Math.abs( p - c );
	return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;

}

function decodePNG( buf ) {

	if ( buf.length < 29 || buf.subarray( 0, 8 ).toString( 'hex' ) !== '89504e470d0a1a0a' ) return null;
	const width = buf.readUInt32BE( 16 );
	const height = buf.readUInt32BE( 20 );
	const bitDepth = buf[ 24 ];
	const colorType = buf[ 25 ];
	const interlace = buf[ 28 ];
	if ( bitDepth !== 8 || interlace !== 0 || ! [ 0, 2, 4, 6 ].includes( colorType ) ) return null;
	const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[ colorType ];
	const idats = [];
	let off = 8;
	while ( off + 12 <= buf.length ) {

		const len = buf.readUInt32BE( off );
		const type = buf.toString( 'ascii', off + 4, off + 8 );
		if ( type === 'IDAT' ) idats.push( buf.subarray( off + 8, off + 8 + len ) );
		off += len + 12;
		if ( type === 'IEND' ) break;

	}
	const raw = inflateSync( Buffer.concat( idats ) );
	const stride = width * channels;
	const data = new Uint8Array( height * stride );
	for ( let y = 0; y < height; y ++ ) {

		const f = raw[ y * ( stride + 1 ) ];
		const src = y * ( stride + 1 ) + 1, dst = y * stride, prev = dst - stride;
		if ( f === 0 ) {

			data.set( raw.subarray( src, src + stride ), dst );

		} else {

			for ( let x = 0; x < stride; x ++ ) {

				const a = x >= channels ? data[ dst + x - channels ] : 0;
				const b = y > 0 ? data[ prev + x ] : 0;
				const c = y > 0 && x >= channels ? data[ prev + x - channels ] : 0;
				let v = raw[ src + x ];
				if ( f === 1 ) v += a;
				else if ( f === 2 ) v += b;
				else if ( f === 3 ) v += ( a + b ) >> 1;
				else if ( f === 4 ) v += paeth( a, b, c );
				data[ dst + x ] = v & 255;

			}

		}

	}
	return { width, height, colorType, channels, data };

}

function pngChunk( type, payload ) {

	const out = Buffer.alloc( 12 + payload.length );
	out.writeUInt32BE( payload.length, 0 );
	out.write( type, 4, 4, 'ascii' );
	payload.copy( out, 8 );
	out.writeUInt32BE( crc32( out.subarray( 4, 8 + payload.length ) ), 8 + payload.length );
	return out;

}

function encodePNG( width, height, colorType, data ) {

	const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[ colorType ];
	const stride = width * channels;
	const filtered = Buffer.alloc( height * ( stride + 1 ) );
	const cand = [ Buffer.alloc( stride ), Buffer.alloc( stride ), Buffer.alloc( stride ), Buffer.alloc( stride ), Buffer.alloc( stride ) ];

	for ( let y = 0; y < height; y ++ ) {

		const row = y * stride, prev = row - stride;
		let bestF = 0, bestScore = Infinity;
		for ( let f = 0; f < 5; f ++ ) {

			const dst = cand[ f ];
			let score = 0;
			for ( let x = 0; x < stride; x ++ ) {

				const v = data[ row + x ];
				let pred = 0;
				if ( f === 1 ) pred = x >= channels ? data[ row + x - channels ] : 0;
				else if ( f === 2 ) pred = y > 0 ? data[ prev + x ] : 0;
				else if ( f === 3 ) pred = ( ( x >= channels ? data[ row + x - channels ] : 0 ) + ( y > 0 ? data[ prev + x ] : 0 ) ) >> 1;
				else if ( f === 4 ) pred = paeth(
					x >= channels ? data[ row + x - channels ] : 0,
					y > 0 ? data[ prev + x ] : 0,
					y > 0 && x >= channels ? data[ prev + x - channels ] : 0,
				);
				const d = ( v - pred ) & 255;
				dst[ x ] = d;
				score += d < 128 ? d : 256 - d;

			}
			if ( score < bestScore ) { bestScore = score; bestF = f; }

		}
		const outOff = y * ( stride + 1 );
		filtered[ outOff ] = bestF;
		cand[ bestF ].copy( filtered, outOff + 1 );

	}

	const ihdr = Buffer.alloc( 13 );
	ihdr.writeUInt32BE( width, 0 );
	ihdr.writeUInt32BE( height, 4 );
	ihdr[ 8 ] = 8; // bit depth
	ihdr[ 9 ] = colorType;
	ihdr[ 10 ] = 0; // compression
	ihdr[ 11 ] = 0; // filter
	ihdr[ 12 ] = 0; // non-interlaced

	const idat = deflateSync( filtered, { level: 9 } );
	return Buffer.concat( [
		Buffer.from( [ 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a ] ),
		pngChunk( 'IHDR', ihdr ),
		pngChunk( 'IDAT', idat ),
		pngChunk( 'IEND', Buffer.alloc( 0 ) ),
	] );

}

// Box-filter downscaler (exact area averaging for integer ratios like 2x, clean bilinear for arbitrary ratios)
function resizeImage( src, sw, sh, channels, dw, dh ) {

	if ( sw === dw && sh === dh ) return src;
	const dst = new Uint8Array( dw * dh * channels );
	const sx = sw / dw, sy = sh / dh;
	for ( let y = 0; y < dh; y ++ ) {

		const y0 = y * sy, y1 = Math.min( sh, ( y + 1 ) * sy );
		const iy0 = Math.floor( y0 ), iy1 = Math.min( sh - 1, Math.ceil( y1 ) - 1 );
		for ( let x = 0; x < dw; x ++ ) {

			const x0 = x * sx, x1 = Math.min( sw, ( x + 1 ) * sx );
			const ix0 = Math.floor( x0 ), ix1 = Math.min( sw - 1, Math.ceil( x1 ) - 1 );
			const o = ( y * dw + x ) * channels;
			let wSum = 0;
			const acc = [ 0, 0, 0, 0 ];
			for ( let py = iy0; py <= iy1; py ++ ) {

				const wy = Math.min( py + 1, y1 ) - Math.max( py, y0 );
				if ( wy <= 0 ) continue;
				for ( let px = ix0; px <= ix1; px ++ ) {

					const wx = Math.min( px + 1, x1 ) - Math.max( px, x0 );
					if ( wx <= 0 ) continue;
					const w = wx * wy;
					wSum += w;
					const si = ( py * sw + px ) * channels;
					for ( let c = 0; c < channels; c ++ ) acc[ c ] += src[ si + c ] * w;

				}

			}
			const inv = wSum > 0 ? 1 / wSum : 1;
			for ( let c = 0; c < channels; c ++ ) dst[ o + c ] = Math.max( 0, Math.min( 255, Math.round( acc[ c ] * inv ) ) );

		}

	}
	return dst;

}

// True 16-bit R/G heightmap downscaler (avoids R/G carry artifacts on Whale.js relief maps)
function resizeHeightRG16( src, sw, sh, dw, dh ) {

	const dst = new Uint8Array( dw * dh * 4 );
	const sx = sw / dw, sy = sh / dh;
	for ( let y = 0; y < dh; y ++ ) {

		const y0 = Math.floor( y * sy ), y1 = Math.min( sh, Math.ceil( ( y + 1 ) * sy ) );
		for ( let x = 0; x < dw; x ++ ) {

			const x0 = Math.floor( x * sx ), x1 = Math.min( sw, Math.ceil( ( x + 1 ) * sx ) );
			let sum = 0, cnt = 0;
			for ( let py = y0; py < y1; py ++ ) {

				for ( let px = x0; px < x1; px ++ ) {

					const i = ( py * sw + px ) * 4;
					sum += src[ i ] * 256 + src[ i + 1 ];
					cnt ++;

				}

			}
			const h16 = Math.max( 0, Math.min( 65535, Math.round( sum / Math.max( 1, cnt ) ) ) );
			const o = ( y * dw + x ) * 4;
			dst[ o ] = h16 >> 8;
			dst[ o + 1 ] = h16 & 255;
			dst[ o + 2 ] = 0; // unused by Whale.js
			dst[ o + 3 ] = 255;

		}

	}
	return dst;

}

function stripAlpha( rgba, w, h ) {

	const rgb = new Uint8Array( w * h * 3 );
	for ( let i = 0, j = 0; i < rgba.length; i += 4, j += 3 ) {

		rgb[ j ] = rgba[ i ];
		rgb[ j + 1 ] = rgba[ i + 1 ];
		rgb[ j + 2 ] = rgba[ i + 2 ];

	}
	return rgb;

}

// ------------------------------------------------------------------ GLB optimizer

function optimizeGLB( buf, { maxDim = 1024 } ) {

	const totalLen = buf.readUInt32LE( 8 );
	let json = null, bin = null;
	for ( let o = 12; o < totalLen; ) {

		const len = buf.readUInt32LE( o );
		const type = buf.readUInt32LE( o + 4 );
		if ( type === 0x4e4f534a ) json = JSON.parse( buf.subarray( o + 8, o + 8 + len ).toString( 'utf8' ) );
		else if ( type === 0x004e4942 ) bin = buf.subarray( o + 8, o + 8 + len );
		o += 8 + len;

	}
	if ( ! json || ! bin || ! json.images?.length ) return null;

	// Determine which image indices are referenced by MASK/BLEND materials (preserve alpha on those!)
	const alphaNeeded = new Set();
	for ( const mat of json.materials || [] ) {

		if ( mat.alphaMode === 'MASK' || mat.alphaMode === 'BLEND' ) {

			const texIdx = mat.pbrMetallicRoughness?.baseColorTexture?.index;
			if ( texIdx !== undefined && json.textures?.[ texIdx ]?.source !== undefined ) {

				alphaNeeded.add( json.textures[ texIdx ].source );

			}

		}

	}

	// Map bufferView index -> replacement bytes for embedded PNG images
	const viewRepl = new Map();
	for ( let idx = 0; idx < json.images.length; idx ++ ) {

		const im = json.images[ idx ];
		if ( im.mimeType !== 'image/png' || im.bufferView === undefined ) continue;
		const bv = json.bufferViews[ im.bufferView ];
		if ( bv.buffer !== 0 ) continue;
		const orig = bin.subarray( bv.byteOffset || 0, ( bv.byteOffset || 0 ) + bv.byteLength );
		const img = decodePNG( orig );
		if ( ! img ) continue;

		let { width, height, colorType, channels, data } = img;
		const longest = Math.max( width, height );
		let tw = width, th = height;
		if ( longest > maxDim ) {

			const scale = maxDim / longest;
			tw = Math.max( 1, Math.round( width * scale ) );
			th = Math.max( 1, Math.round( height * scale ) );

		}
		if ( tw !== width || th !== height ) {

			data = resizeImage( data, width, height, channels, tw, th );
			width = tw;
			height = th;

		}
		if ( colorType === 6 && ! alphaNeeded.has( idx ) ) {

			data = stripAlpha( data, width, height );
			colorType = 2;
			channels = 3;

		}
		const encoded = encodePNG( width, height, colorType, data );
		if ( encoded.length < orig.length ) viewRepl.set( im.bufferView, encoded );

	}

	if ( ! viewRepl.size ) return null;

	// Rebuild BIN buffer preserving all non-image bufferViews bit-for-bit, 4-byte aligned
	const chunks = [];
	const newViews = [];
	let offset = 0;
	for ( let i = 0; i < ( json.bufferViews || [] ).length; i ++ ) {

		const bv = { ...json.bufferViews[ i ] };
		const slice = viewRepl.has( i )
			? viewRepl.get( i )
			: bin.subarray( bv.byteOffset || 0, ( bv.byteOffset || 0 ) + bv.byteLength );
		bv.byteOffset = offset;
		bv.byteLength = slice.length;
		newViews.push( bv );
		chunks.push( slice );
		const pad = ( 4 - ( slice.length % 4 ) ) % 4;
		if ( pad ) chunks.push( Buffer.alloc( pad ) );
		offset += slice.length + pad;

	}
	const newBin = Buffer.concat( chunks );
	const newJson = { ...json, bufferViews: newViews, buffers: [ { ...json.buffers[ 0 ], byteLength: newBin.length } ] };
	let jsonBuf = Buffer.from( JSON.stringify( newJson ), 'utf8' );
	const jPad = ( 4 - ( jsonBuf.length % 4 ) ) % 4;
	if ( jPad ) jsonBuf = Buffer.concat( [ jsonBuf, Buffer.alloc( jPad, 0x20 ) ] );

	const total = 12 + 8 + jsonBuf.length + 8 + newBin.length;
	const out = Buffer.alloc( total );
	out.writeUInt32LE( 0x46546c67, 0 );
	out.writeUInt32LE( 2, 4 );
	out.writeUInt32LE( total, 8 );
	out.writeUInt32LE( jsonBuf.length, 12 );
	out.writeUInt32LE( 0x4e4f534a, 16 );
	jsonBuf.copy( out, 20 );
	out.writeUInt32LE( newBin.length, 20 + jsonBuf.length );
	out.writeUInt32LE( 0x004e4942, 24 + jsonBuf.length );
	newBin.copy( out, 28 + jsonBuf.length );

	// Round-trip sanity check with engine's actual parseGLB
	const parsed = parseGLB( out.buffer.slice( out.byteOffset, out.byteOffset + out.byteLength ) );
	for ( const im of parsed.images ) {

		if ( im.mimeType === 'image/png' ) {

			const b = Buffer.from( im.bytes.buffer, im.bytes.byteOffset, im.bytes.byteLength );
			if ( b[ 24 ] !== 8 || b[ 28 ] !== 0 || ! [ 0, 2, 6 ].includes( b[ 25 ] ) ) {

				throw new Error( 'Round-trip PNG header validation failed' );

			}

		}

	}
	return out;

}

// ------------------------------------------------------------------ Target selection

function walk( dir, out = [] ) {

	for ( const ent of readdirSync( dir, { withFileTypes: true } ) ) {

		const full = join( dir, ent.name );
		if ( ent.isDirectory() ) walk( full, out );
		else if ( ent.isFile() ) out.push( full );

	}
	return out;

}

function fmtMB( bytes ) { return ( bytes / 1048576 ).toFixed( 2 ) + ' MB'; }

const TARGET_RULES = [
	{ prefix: 'models/fish-realistic/', ext: '.glb', maxDim: 1024 },
	{ prefix: 'models/fish-schools/', ext: '.glb', maxDim: 512 },
	{ prefix: 'models/voyage/', ext: '.glb', maxDim: 1024 },
	{ prefix: 'models/creatures/', ext: '.glb', maxDim: 1024 },
	{ prefix: 'models/expedition/', ext: '.glb', maxDim: 1024 },
	{ prefix: 'models/abyss/', ext: '.glb', maxDim: 1024 },
	{ prefix: 'models/coastal-life/', ext: '.glb', maxDim: 1024 },
	{ prefix: 'models/landmarks/', ext: '.glb', maxDim: 1024 },
];

const files = walk( ROOT );
let totalBefore = 0, totalAfter = 0, optimizedCount = 0;
const folderStats = new Map();

function record( folder, before, after ) {

	const e = folderStats.get( folder ) || { folder, count: 0, before: 0, after: 0 };
	e.count ++;
	e.before += before;
	e.after += after;
	folderStats.set( folder, e );

}

console.log( APPLY ? '=== 执行安全资产优化 (--apply) ===' : '=== 资产优化预演 (--dry-run，不修改文件) ===' );

for ( const full of files ) {

	const rel = relative( ROOT, full ).replace( /\\/g, '/' );
	const ext = extname( rel ).toLowerCase();
	const folder = rel.split( '/' ).slice( 0, 2 ).join( '/' );

	// 1. Whale baked maps (must remain 8-bit RGBA colorType=6 for WhaleTextures.js)
	if ( rel === 'models/whale/humpback_height.png' ) {

		const orig = readFileSync( full );
		const img = decodePNG( orig );
		const dw = Math.min( img.width, 2048 ), dh = Math.min( img.height, 1024 );
		const resized = resizeHeightRG16( img.data, img.width, img.height, dw, dh );
		const out = encodePNG( dw, dh, 6, resized );
		const saved = orig.length - out.length;
		totalBefore += orig.length;
		totalAfter += saved > 0 ? out.length : orig.length;
		record( folder, orig.length, saved > 0 ? out.length : orig.length );
		if ( saved > 0 ) {

			optimizedCount ++;
			console.log( `  [PNG-16RG] ${ rel.padEnd( 40 ) } ${ fmtMB( orig.length ) } -> ${ fmtMB( out.length ) } (-${ ( saved / orig.length * 100 ).toFixed( 1 ) }%)` );
			if ( APPLY ) {

				writeFileSync( full, out );
				const jsonPath = join( ROOT, 'models/whale/humpback.json' );
				const manifest = JSON.parse( readFileSync( jsonPath, 'utf8' ) );
				if ( manifest.textures ) manifest.textures.size = [ dw, dh ];
				writeFileSync( jsonPath, JSON.stringify( manifest ) );

			}

		}
		continue;

	}

	if ( rel === 'models/whale/humpback_albedo.png' ) {

		const orig = readFileSync( full );
		const img = decodePNG( orig );
		const dw = Math.min( img.width, 2048 ), dh = Math.min( img.height, 1024 );
		const resized = resizeImage( img.data, img.width, img.height, 4, dw, dh );
		const out = encodePNG( dw, dh, 6, resized );
		const saved = orig.length - out.length;
		totalBefore += orig.length;
		totalAfter += saved > 0 ? out.length : orig.length;
		record( folder, orig.length, saved > 0 ? out.length : orig.length );
		if ( saved > 0 ) {

			optimizedCount ++;
			console.log( `  [PNG-RGBA] ${ rel.padEnd( 40 ) } ${ fmtMB( orig.length ) } -> ${ fmtMB( out.length ) } (-${ ( saved / orig.length * 100 ).toFixed( 1 ) }%)` );
			if ( APPLY ) writeFileSync( full, out );

		}
		continue;

	}

	if ( rel === 'ui/keyart-zh.png' ) {

		const orig = readFileSync( full );
		const img = decodePNG( orig );
		if ( img ) {

			const out = encodePNG( img.width, img.height, img.colorType, img.data );
			const saved = orig.length - out.length;
			totalBefore += orig.length;
			totalAfter += saved > 0 ? out.length : orig.length;
			record( folder, orig.length, saved > 0 ? out.length : orig.length );
			if ( saved > 0 ) {

				optimizedCount ++;
				console.log( `  [PNG-LOSSLESS] ${ rel.padEnd( 36 ) } ${ fmtMB( orig.length ) } -> ${ fmtMB( out.length ) } (-${ ( saved / orig.length * 100 ).toFixed( 1 ) }%)` );
				if ( APPLY ) writeFileSync( full, out );

			}

		}
		continue;

	}

	// 2. GLB embedded PNG rules
	const rule = TARGET_RULES.find( ( r ) => ext === r.ext && rel.startsWith( r.prefix ) );
	if ( ! rule ) continue;
	const orig = readFileSync( full );
	const out = optimizeGLB( orig, rule );
	const after = out && out.length < orig.length ? out.length : orig.length;
	totalBefore += orig.length;
	totalAfter += after;
	record( folder, orig.length, after );
	if ( out && out.length < orig.length ) {

		optimizedCount ++;
		const pct = ( ( orig.length - out.length ) / orig.length * 100 ).toFixed( 1 );
		console.log( `  [GLB-${ rule.maxDim }] ${ rel.padEnd( 40 ) } ${ fmtMB( orig.length ) } -> ${ fmtMB( out.length ) } (-${ pct }%)` );
		if ( APPLY ) writeFileSync( full, out );

	}

}

console.log( '\n--- 分目录优化汇总 ---' );
for ( const e of [ ...folderStats.values() ].sort( ( a, b ) => ( b.before - b.after ) - ( a.before - a.after ) ) ) {

	const diff = e.before - e.after;
	const pct = e.before ? ( diff / e.before * 100 ).toFixed( 1 ) : '0.0';
	console.log( `  ${ e.folder.padEnd( 24 ) } ${ fmtMB( e.before ).padStart( 9 ) } -> ${ fmtMB( e.after ).padStart( 9 ) }  (-${ fmtMB( diff ) }, -${ pct }%)` );

}
const savedTotal = totalBefore - totalAfter;
console.log( `\n总计优化 ${ optimizedCount } 个文件: ${ fmtMB( totalBefore ) } -> ${ fmtMB( totalAfter ) }（净省 ${ fmtMB( savedTotal ) }，-${ ( savedTotal / Math.max( 1, totalBefore ) * 100 ).toFixed( 1 ) }%）` );
if ( ! APPLY ) console.log( '提示：这是预演模式，加上 --apply 参数可正式写入优化后的文件。' );
