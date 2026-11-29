#!/usr/bin/env node
// Pure-Node asset auditor tailored for Tidewater's native WebGPU engine & custom GLB loaders.
// Usage:
//   node scripts/asset-audit.mjs              # print summary & top optimization targets
//   node scripts/asset-audit.mjs --json       # emit machine-readable JSON report

import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath( new URL( '../public', import.meta.url ) );
const JSON_OUT = process.argv.includes( '--json' );

// Categories by actual load phase in src/App.js & src/game/
const BOOT_CRITICAL_PREFIXES = [
	'clouds/',
	'textures/smaa/',
	'ui/keyart',
	'models/debris/',
	'models/props/',
	'models/characters/',
];

function walk( dir, out = [] ) {

	for ( const ent of readdirSync( dir, { withFileTypes: true } ) ) {

		const full = join( dir, ent.name );
		if ( ent.isDirectory() ) walk( full, out );
		else if ( ent.isFile() ) out.push( full );

	}
	return out;

}

function inspectPNG( buf ) {

	if ( buf.length < 29 || buf.subarray( 0, 8 ).toString( 'hex' ) !== '89504e470d0a1a0a' ) return null;
	const width = buf.readUInt32BE( 16 );
	const height = buf.readUInt32BE( 20 );
	const bitDepth = buf[ 24 ];
	const colorType = buf[ 25 ];
	const interlace = buf[ 28 ];
	const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ colorType ] || 0;
	const rawBytes = width * height * channels * ( bitDepth / 8 );
	let idatBytes = 0, metaBytes = 0;
	let off = 8;
	while ( off + 12 <= buf.length ) {

		const len = buf.readUInt32BE( off );
		const type = buf.toString( 'ascii', off + 4, off + 8 );
		if ( type === 'IDAT' ) idatBytes += len;
		else if ( type !== 'IHDR' && type !== 'IEND' && type !== 'PLTE' && type !== 'tRNS' ) metaBytes += len + 12;
		off += len + 12;
		if ( type === 'IEND' ) break;

	}
	return { width, height, bitDepth, colorType, channels, interlace, rawBytes, idatBytes, metaBytes, bytes: buf.length };

}

function inspectJPEG( buf ) {

	let off = 2;
	while ( off + 9 < buf.length ) {

		if ( buf[ off ] !== 0xff ) break;
		const marker = buf[ off + 1 ];
		const len = buf.readUInt16BE( off + 2 );
		if ( marker >= 0xc0 && marker <= 0xc3 ) {

			return { height: buf.readUInt16BE( off + 5 ), width: buf.readUInt16BE( off + 7 ), bytes: buf.length };

		}
		off += 2 + len;

	}
	return { width: 0, height: 0, bytes: buf.length };

}

function inspectGLB( buf ) {

	if ( buf.length < 20 || buf.readUInt32LE( 0 ) !== 0x46546c67 ) return null;
	const totalLen = buf.readUInt32LE( 8 );
	let json = null, bin = null;
	for ( let o = 12; o < totalLen; ) {

		const len = buf.readUInt32LE( o );
		const type = buf.readUInt32LE( o + 4 );
		if ( type === 0x4e4f534a ) json = JSON.parse( buf.subarray( o + 8, o + 8 + len ).toString( 'utf8' ) );
		else if ( type === 0x004e4942 ) bin = buf.subarray( o + 8, o + 8 + len );
		o += 8 + len;

	}
	if ( ! json ) return null;
	let imageBytes = 0;
	const images = [];
	const usedViews = new Set();
	for ( const im of json.images || [] ) {

		if ( im.bufferView === undefined || ! bin ) continue;
		usedViews.add( im.bufferView );
		const bv = json.bufferViews[ im.bufferView ];
		const slice = bin.subarray( bv.byteOffset || 0, ( bv.byteOffset || 0 ) + bv.byteLength );
		imageBytes += bv.byteLength;
		const png = im.mimeType === 'image/png' ? inspectPNG( slice ) : null;
		const jpg = im.mimeType === 'image/jpeg' ? inspectJPEG( slice ) : null;
		images.push( {
			mime: im.mimeType,
			bytes: bv.byteLength,
			width: png?.width ?? jpg?.width ?? 0,
			height: png?.height ?? jpg?.height ?? 0,
			colorType: png?.colorType ?? null,
			bitDepth: png?.bitDepth ?? null,
			metaBytes: png?.metaBytes ?? 0,
		} );

	}
	let triangles = 0;
	for ( const mesh of json.meshes || [] ) {

		for ( const prim of mesh.primitives || [] ) {

			if ( prim.indices !== undefined ) triangles += ( json.accessors[ prim.indices ]?.count || 0 ) / 3;
			else if ( prim.attributes?.POSITION !== undefined ) triangles += ( json.accessors[ prim.attributes.POSITION ]?.count || 0 ) / 3;

		}

	}
	const geoBytes = Math.max( 0, ( bin?.length || 0 ) - imageBytes );
	return {
		bytes: buf.length,
		geoBytes,
		imageBytes,
		imageRatio: buf.length ? imageBytes / buf.length : 0,
		triangles: Math.round( triangles ),
		animations: ( json.animations || [] ).length,
		extensionsRequired: json.extensionsRequired || [],
		images,
	};

}

function fmtMB( bytes ) { return ( bytes / 1048576 ).toFixed( 2 ) + ' MB'; }
function fmtKB( bytes ) { return ( bytes / 1024 ).toFixed( 1 ) + ' KB'; }

const files = walk( ROOT );
const items = [];
const byFolder = new Map();
const byExt = new Map();
let totalBytes = 0, bootBytes = 0, lazyBytes = 0;

for ( const full of files ) {

	const rel = relative( ROOT, full ).replace( /\\/g, '/' );
	const ext = extname( rel ).toLowerCase() || '(none)';
	const bytes = statSync( full ).size;
	const parts = rel.split( '/' );
	const folder = parts.length > 2 ? parts.slice( 0, 2 ).join( '/' ) : parts[ 0 ];
	const isBoot = BOOT_CRITICAL_PREFIXES.some( ( p ) => rel.startsWith( p ) );

	totalBytes += bytes;
	if ( isBoot ) bootBytes += bytes;
	else lazyBytes += bytes;

	const fEntry = byFolder.get( folder ) || { folder, count: 0, bytes: 0, imageBytes: 0, geoBytes: 0 };
	fEntry.count ++;
	fEntry.bytes += bytes;

	const eEntry = byExt.get( ext ) || { ext, count: 0, bytes: 0 };
	eEntry.count ++;
	eEntry.bytes += bytes;
	byExt.set( ext, eEntry );

	let detail = null;
	if ( ext === '.glb' ) {

		detail = inspectGLB( readFileSync( full ) );
		if ( detail ) {

			fEntry.imageBytes += detail.imageBytes;
			fEntry.geoBytes += detail.geoBytes;

		}

	} else if ( ext === '.png' ) {

		detail = inspectPNG( readFileSync( full ) );
		if ( detail ) fEntry.imageBytes += bytes;

	} else if ( ext === '.jpg' || ext === '.jpeg' ) {

		detail = inspectJPEG( readFileSync( full ) );
		if ( detail ) fEntry.imageBytes += bytes;

	}
	byFolder.set( folder, fEntry );
	items.push( { rel, folder, ext, bytes, isBoot, detail } );

}

// Identify safe optimization opportunities respecting GLTF.js & test constraints
const findings = [];
for ( const it of items ) {

	if ( it.ext === '.glb' && it.detail ) {

		const d = it.detail;
		if ( d.extensionsRequired.length ) findings.push( { severity: 'error', file: it.rel, reason: `Unsupported extensionsRequired: ${ d.extensionsRequired.join( ', ' ) }` } );
		const maxDim = Math.max( 0, ...d.images.map( ( i ) => Math.max( i.width, i.height ) ) );
		if ( maxDim > 1024 && it.bytes > 2 * 1024 * 1024 ) {

			findings.push( { severity: 'high', file: it.rel, bytes: it.bytes, imageBytes: d.imageBytes, maxDim, reason: `GLB 含 ${ maxDim }px 内嵌 PNG（贴图占 ${ Math.round( d.imageRatio * 100 ) }%，${ fmtMB( d.imageBytes ) }）` } );

		} else if ( d.imageRatio > 0.7 && it.bytes > 1.5 * 1024 * 1024 ) {

			findings.push( { severity: 'medium', file: it.rel, bytes: it.bytes, imageBytes: d.imageBytes, maxDim, reason: `GLB 贴图占比 ${ Math.round( d.imageRatio * 100 ) }%（${ fmtMB( d.imageBytes ) }，最高 ${ maxDim }px）` } );

		}

	} else if ( it.ext === '.png' && it.detail ) {

		const d = it.detail;
		if ( it.bytes > 1 * 1024 * 1024 ) {

			findings.push( { severity: 'high', file: it.rel, bytes: it.bytes, maxDim: Math.max( d.width, d.height ), reason: `独立 PNG ${ d.width }x${ d.height }（colorType=${ d.colorType }, ${ d.bitDepth }bit, ${ fmtMB( it.bytes ) }）` } );

		}

	}

}

const report = {
	summary: {
		totalFiles: items.length,
		totalBytes,
		bootBytes,
		lazyBytes,
		byExt: [ ...byExt.values() ].sort( ( a, b ) => b.bytes - a.bytes ),
		byFolder: [ ...byFolder.values() ].sort( ( a, b ) => b.bytes - a.bytes ),
	},
	topFindings: findings.sort( ( a, b ) => ( b.bytes || 0 ) - ( a.bytes || 0 ) ),
};

if ( JSON_OUT ) {

	console.log( JSON.stringify( report, null, 2 ) );

} else {

	console.log( `=== Tidewater 资产审计报告 (public/) ===` );
	console.log( `总文件数: ${ items.length }  总体积: ${ fmtMB( totalBytes ) }` );
	console.log( `首屏相关: ${ fmtMB( bootBytes ) }  按需/后台流式加载: ${ fmtMB( lazyBytes ) }\n` );

	console.log( '--- 按扩展名汇总 ---' );
	for ( const e of report.summary.byExt ) console.log( `  ${ e.ext.padEnd( 8 ) } ${ String( e.count ).padStart( 4 ) } 个   ${ fmtMB( e.bytes ).padStart( 10 ) }` );

	console.log( '\n--- 按目录汇总（Top 15）---' );
	for ( const f of report.summary.byFolder.slice( 0, 15 ) ) {

		const extra = f.imageBytes && f.geoBytes ? ` (贴图 ${ fmtMB( f.imageBytes ) } / 几何 ${ fmtMB( f.geoBytes ) })` : '';
		console.log( `  ${ f.folder.padEnd( 24 ) } ${ String( f.count ).padStart( 3 ) } 个  ${ fmtMB( f.bytes ).padStart( 10 ) }${ extra }` );

	}

	console.log( `\n--- 可安全优化的高体积目标（共 ${ report.topFindings.length } 项）---` );
	for ( const f of report.topFindings.slice( 0, 25 ) ) {

		console.log( `  [${ f.severity.toUpperCase() }] ${ f.file.padEnd( 42 ) } ${ fmtMB( f.bytes || 0 ).padStart( 9 ) }  ${ f.reason }` );

	}

	const glbFish = items.filter( ( i ) => i.folder === 'models/fish-realistic' );
	if ( glbFish.length ) {

		const sample = glbFish[ 0 ];
		console.log( `\n--- 样本解剖: ${ sample.rel } ---` );
		console.log( `  总计 ${ fmtMB( sample.bytes ) } = 几何 ${ fmtKB( sample.detail.geoBytes ) } + 贴图 ${ fmtMB( sample.detail.imageBytes ) } (${ sample.detail.triangles } 三角面)` );
		for ( const im of sample.detail.images ) console.log( `    ${ im.mime } ${ im.width }x${ im.height } colorType=${ im.colorType } bit=${ im.bitDepth } ${ fmtKB( im.bytes ) }` );

	}

	const glbSchools = items.filter( ( i ) => i.folder === 'models/fish-schools' );
	if ( glbSchools.length ) {

		const sample = glbSchools[ 0 ];
		console.log( `\n--- 样本解剖: ${ sample.rel } ---` );
		console.log( `  总计 ${ fmtMB( sample.bytes ) } = 几何 ${ fmtKB( sample.detail.geoBytes ) } + 贴图 ${ fmtMB( sample.detail.imageBytes ) } (${ sample.detail.triangles } 三角面)` );
		for ( const im of sample.detail.images ) console.log( `    ${ im.mime } ${ im.width }x${ im.height } colorType=${ im.colorType } bit=${ im.bitDepth } ${ fmtKB( im.bytes ) }` );

	}

}
