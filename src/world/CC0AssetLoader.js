import { BufferAttribute, BufferGeometry, Color, Group, Matrix3, Matrix4, Mesh, Quaternion, Vector3 } from '../engine/index.js';
import { Texture } from '../engine/gpu/Texture.js';
import { generateMipmaps } from '../engine/gpu/Mipmaps.js';
import { loadGLB, decodeImage } from '../engine/loaders/GLTF.js';
import { Material } from '../engine/render/Material.js';

// Shared loader & material builder for Poly Haven CC0 1.0 PBR .glb assets stored in
// public/models/harbor-cc0/. Supports multi-node hierarchies, multi-material meshes, embedded
// albedo / ORM (AO-Roughness-Metalness) / normal / emissive maps, automatic axis & scale
// normalization, and zero-copy instanced cloning across multiple placements (e.g. 8 bottles,
// 2 brass lanterns, 2 channel buoys).

export const HARBOR_CC0_BASE = ( ( import.meta.env && import.meta.env.BASE_URL ) || '/' ) + 'models/harbor-cc0/';

const _cache = new Map();

function canLoadAssets() {

	if ( globalThis.__assetFile ) return true;
	return typeof fetch === 'function' && typeof createImageBitmap === 'function' && typeof OffscreenCanvas !== 'undefined';

}

function buildPrimitiveGeometry( prim, worldMatrix ) {

	const A = prim.attributes;
	if ( ! A?.POSITION?.array ) return null;
	const pos = new Float32Array( A.POSITION.array );
	const count = pos.length / 3;
	const normal = A.NORMAL?.array ? new Float32Array( A.NORMAL.array ) : null;
	const uv = A.TEXCOORD_0?.array ? new Float32Array( A.TEXCOORD_0.array ) : new Float32Array( count * 2 );

	const geo = new BufferGeometry();
	geo.setAttribute( 'position', new BufferAttribute( pos, 3 ) );
	if ( normal ) geo.setAttribute( 'normal', new BufferAttribute( normal, 3 ) );
	geo.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
	if ( prim.indices ) geo.setIndex( new BufferAttribute( prim.indices.slice(), 1 ) );

	// Bake node world transform into vertices so clones need only one flat Group transform
	if ( worldMatrix ) {

		geo.applyMatrix4( worldMatrix );
		if ( ! normal ) geo.computeVertexNormals();

	} else if ( ! normal ) {

		geo.computeVertexNormals();

	}
	return geo;

}

async function decodeEmbeddedTexture( gltf, texInfo, srgb, label ) {

	if ( ! texInfo || texInfo.index === undefined ) return null;
	const texDef = gltf.textures?.[ texInfo.index ];
	const img = texDef ? gltf.images?.[ texDef.source ] : null;
	if ( ! img?.bytes ) return null;
	const px = await decodeImage( img.bytes, img.mimeType );
	const tex = new Texture( {
		label,
		width: px.width,
		height: px.height,
		format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm',
		data: px.data,
		mips: true,
		sampler: 'anisoRepeat',
	} );
	tex.getGPU();
	generateMipmaps( tex );
	return tex;

}

async function buildPbrMaterial( gltf, matIndex, labelPrefix, opts ) {

	const gm = gltf.materials?.[ matIndex ] || {};
	const pbr = gm.pbrMetallicRoughness || {};
	const baseCol = pbr.baseColorFactor || [ 1, 1, 1, 1 ];
	const baseRough = pbr.roughnessFactor ?? 1.0;
	const baseMetal = pbr.metallicFactor ?? 1.0;

	const textures = {};
	const albedo = await decodeEmbeddedTexture( gltf, pbr.baseColorTexture, true, labelPrefix + ':albedo' );
	const orm = await decodeEmbeddedTexture( gltf, pbr.metallicRoughnessTexture, false, labelPrefix + ':orm' );
	const normal = await decodeEmbeddedTexture( gltf, gm.normalTexture, false, labelPrefix + ':normal' );
	const emissive = await decodeEmbeddedTexture( gltf, gm.emissiveTexture, true, labelPrefix + ':emissive' );

	if ( albedo ) textures.pbrAlbedo = albedo;
	if ( orm ) textures.pbrOrm = orm;
	if ( normal ) textures.pbrNormal = normal;
	if ( emissive ) textures.pbrEmissive = emissive;

	const rScale = opts.roughnessScale ?? 1.0;
	const mScale = opts.metalnessScale ?? 1.0;
	const nightEmissive = opts.nightEmissive ?? 0;
	const emissiveBoost = opts.emissiveBoost ?? 1.0;
	const emCol = opts.emissiveColor || null;
	const isGlass = /glass|flame/i.test( gm.name || '' );
	const doubleSide = !! gm.doubleSided || !! opts.doubleSided;

	let emSnippet = '';
	if ( emissive ) {

		const pulse = opts.beaconPulse ? ' * ( 0.35 + 0.65 * pow( max( 0.0, sin( frame.time * 2.4 + in.P.x * 0.13 ) ), 4.0 ) )' : '';
		const nightFactor = nightEmissive > 0 ? `( ${ emissiveBoost.toFixed( 2 ) } + smoothstep( 0.05, 0.7, frame.night ) * ${ nightEmissive.toFixed( 2 ) } )` : `${ emissiveBoost.toFixed( 2 ) }`;
		emSnippet = `s.emissive += textureSample( pbrEmissive, smpAnisoRepeat, in.uv ).rgb * ${ nightFactor }${ pulse };`;

	} else if ( isGlass && opts.glassNightGlow ) {

		const gc = opts.glassNightGlow;
		emSnippet = `s.emissive += vec3f( ${ gc[ 0 ].toFixed( 3 ) }, ${ gc[ 1 ].toFixed( 3 ) }, ${ gc[ 2 ].toFixed( 3 ) } ) * ( 0.42 + smoothstep( 0.05, 0.72, frame.night ) * 3.8 );`;

	} else if ( emCol && nightEmissive > 0 ) {

		const pulse = opts.beaconPulse ? ' * ( 0.6 + 0.4 * sin( frame.time * 2.6 + in.P.x * 0.17 + in.P.z * 0.13 ) )' : '';
		emSnippet = `s.emissive += vec3f( ${ emCol[ 0 ].toFixed( 3 ) }, ${ emCol[ 1 ].toFixed( 3 ) }, ${ emCol[ 2 ].toFixed( 3 ) } ) * ( ${ emissiveBoost.toFixed( 2 ) } + smoothstep( 0.05, 0.75, frame.night ) * ${ nightEmissive.toFixed( 2 ) } )${ pulse };`;

	}

	const surface = /* wgsl */`
	${ albedo ? 'let texCol = textureSample( pbrAlbedo, smpAnisoRepeat, in.uv ); s.albedo *= texCol.rgb;' : '' }
	${ orm ? `let orm = textureSample( pbrOrm, smpAnisoRepeat, in.uv );
	s.ao *= mix( 1.0, orm.r, 0.65 );
	s.roughness = clamp( orm.g * ${ ( baseRough * rScale ).toFixed( 3 ) }, 0.08, 0.98 );
	s.metalness = clamp( orm.b * ${ ( baseMetal * mScale ).toFixed( 3 ) }, 0.0, 1.0 );` : '' }
	${ normal ? 's.normal = perturbNormalByMap( in.P, in.N, in.uv, textureSample( pbrNormal, smpAnisoRepeat, in.uv ).xyz * 2.0 - 1.0 );' : '' }
	${ emSnippet }
	s.alpha = 1.0;
	`;

	const mat = new Material( {
		name: `${ labelPrefix }:${ gm.name || matIndex }`,
		color: new Color( baseCol[ 0 ], baseCol[ 1 ], baseCol[ 2 ] ),
		roughness: Math.max( 0.08, Math.min( 0.98, baseRough * rScale ) ),
		metalness: Math.max( 0.0, Math.min( 1.0, baseMetal * mScale ) ),
		side: doubleSide ? 'double' : 'front',
		underwaterLighting: opts.underwaterLighting ?? 'lite',
		textures,
		surface,
	} );
	return mat;

}

export async function loadCC0Model( filename, opts = {} ) {

	if ( ! canLoadAssets() ) return null;
	const base = opts.base || HARBOR_CC0_BASE;
	const cacheKey = `${ base }${ filename }|${ opts.normalizeHeight || '' }|${ opts.normalizeLength || '' }|${ opts.scale || '' }|${ opts.alignLongestToZ ? 'Z' : '' }|${ opts.rotateY || 0 }|${ opts.preserveY ? 'PY' : '' }|${ opts.groundOrigin !== false }|${ opts.nightEmissive || 0 }|${ opts.glassNightGlow ? 'G' : '' }|${ opts.beaconPulse ? 'P' : '' }`;
	if ( _cache.has( cacheKey ) ) return _cache.get( cacheKey );

	const promise = ( async () => {

		const gltf = await loadGLB( base + filename );
		const rawParts = [];
		const walk = ( nodeIdx, parentMat ) => {

			const n = gltf.nodes[ nodeIdx ];
			if ( ! n ) return;
			const local = new Matrix4().compose(
				new Vector3( ...n.t ),
				new Quaternion( ...n.r ),
				new Vector3( ...n.s ),
			);
			const world = parentMat ? new Matrix4().multiplyMatrices( parentMat, local ) : local;
			if ( n.mesh !== undefined && gltf.meshes[ n.mesh ] ) {

				for ( const prim of gltf.meshes[ n.mesh ] ) {

					const geo = buildPrimitiveGeometry( prim, world );
					if ( geo ) rawParts.push( { geometry: geo, materialIndex: prim.material ?? 0, name: n.name || filename } );

				}

			}
			for ( const c of n.children || [] ) walk( c, world );

		};

		const roots = gltf.roots?.length ? gltf.roots : gltf.nodes.map( ( _, i ) => i ).filter( ( i ) => ! gltf.nodes.some( ( p ) => p.children?.includes( i ) ) );
		for ( const r of roots ) walk( r, null );
		if ( ! rawParts.length ) return null;

		// Compute overall bounding box across all baked meshes
		let minX = Infinity, minY = Infinity, minZ = Infinity;
		let maxX = - Infinity, maxY = - Infinity, maxZ = - Infinity;
		for ( const part of rawParts ) {

			part.geometry.computeBoundingBox();
			const b = part.geometry.boundingBox;
			minX = Math.min( minX, b.min.x ); minY = Math.min( minY, b.min.y ); minZ = Math.min( minZ, b.min.z );
			maxX = Math.max( maxX, b.max.x ); maxY = Math.max( maxY, b.max.y ); maxZ = Math.max( maxZ, b.max.z );

		}
		const sizeX = Math.max( 1e-4, maxX - minX );
		const sizeY = Math.max( 1e-4, maxY - minY );
		const sizeZ = Math.max( 1e-4, maxZ - minZ );
		const cx = ( minX + maxX ) * 0.5;
		const cy = opts.preserveY ? 0 : ( opts.groundOrigin !== false ? minY : ( minY + maxY ) * 0.5 );
		const cz = ( minZ + maxZ ) * 0.5;

		// Optional auto-alignment: rotate longest horizontal axis onto +Z (handy for ships)
		let rotY = opts.rotateY || 0;
		if ( opts.alignLongestToZ && sizeX > sizeZ ) rotY += Math.PI * 0.5;

		const horizMax = Math.max( sizeX, sizeZ );
		let scale = opts.scale || 1.0;
		if ( opts.normalizeHeight > 0 ) scale = opts.normalizeHeight / sizeY;
		else if ( opts.normalizeLength > 0 ) scale = opts.normalizeLength / horizMax;

		const normMat = new Matrix4()
			.makeScale( scale, scale, scale )
			.multiply( new Matrix4().makeRotationY( rotY ) )
			.multiply( new Matrix4().makeTranslation( opts.centerXZ !== false ? - cx : 0, - cy, opts.centerXZ !== false ? - cz : 0 ) );

		// Build unique PBR materials once per materialIndex
		const matCache = new Map();
		const parts = [];
		let fMinX = Infinity, fMinY = Infinity, fMinZ = Infinity;
		let fMaxX = - Infinity, fMaxY = - Infinity, fMaxZ = - Infinity;
		for ( const part of rawParts ) {

			part.geometry.applyMatrix4( normMat );
			part.geometry.computeBoundingBox();
			part.geometry.computeBoundingSphere();
			const b = part.geometry.boundingBox;
			fMinX = Math.min( fMinX, b.min.x ); fMinY = Math.min( fMinY, b.min.y ); fMinZ = Math.min( fMinZ, b.min.z );
			fMaxX = Math.max( fMaxX, b.max.x ); fMaxY = Math.max( fMaxY, b.max.y ); fMaxZ = Math.max( fMaxZ, b.max.z );

			let mat = matCache.get( part.materialIndex );
			if ( ! mat ) {

				mat = await buildPbrMaterial( gltf, part.materialIndex, opts.name || filename, opts );
				matCache.set( part.materialIndex, mat );

			}
			parts.push( { geometry: part.geometry, material: mat, name: part.name } );

		}

		return {
			filename,
			parts,
			size: new Vector3( fMaxX - fMinX, fMaxY - fMinY, fMaxZ - fMinZ ),
			min: new Vector3( fMinX, fMinY, fMinZ ),
			max: new Vector3( fMaxX, fMaxY, fMaxZ ),
		};

	} )().catch( ( err ) => {

		_cache.delete( cacheKey );
		console.warn( `CC0AssetLoader(${ filename }): fallback active —`, err?.message || err );
		return null;

	} );

	_cache.set( cacheKey, promise );
	return promise;

}

// Instantiate a lightweight Group sharing the cached geometries & PBR materials of a loaded CC0 asset.
export function instantiateCC0Model( asset, { castShadow = true, receiveShadow = true, name = '' } = {} ) {

	if ( ! asset?.parts?.length ) return null;
	const group = new Group();
	group.name = name || ( 'CC0:' + asset.filename );
	for ( const p of asset.parts ) {

		const mesh = new Mesh( p.geometry, p.material );
		mesh.name = p.name;
		mesh.castShadow = castShadow;
		mesh.receiveShadow = receiveShadow;
		group.add( mesh );

	}
	return group;

}
