import { BufferGeometry, Float32BufferAttribute, Mesh, Color } from '../engine/index.js';
import { GPU } from '../engine/gpu/GPU.js';
import { Texture } from '../engine/gpu/Texture.js';
import { Material } from '../engine/render/Material.js';

// Real diegetic 3D signage rendered via HTML5 Canvas -> live WebGPU Texture:
//  - Engraved brushed-brass header & 6 individual trophy species nameplates on TrophyWall
//  - Live chalk-handwritten harbor fish market price ticker on Joe's standing_chalkboard.glb
// Works seamlessly in browsers (OffscreenCanvas or document.createElement('canvas')) and degrades
// cleanly to a solid brushed-brass / slate quad in headless Node tests.

function makeCanvas( w, h ) {

	if ( typeof OffscreenCanvas !== 'undefined' ) {

		const c = new OffscreenCanvas( w, h );
		return { canvas: c, ctx: c.getContext( '2d', { willReadFrequently: true } ) };

	}
	if ( typeof document !== 'undefined' && document.createElement ) {

		const c = document.createElement( 'canvas' );
		c.width = w;
		c.height = h;
		return { canvas: c, ctx: c.getContext( '2d', { willReadFrequently: true } ) };

	}
	return null;

}

function quadGeometry( width, height ) {

	const hw = width * 0.5, hh = height * 0.5;
	const g = new BufferGeometry();
	g.setAttribute( 'position', new Float32BufferAttribute( [
		- hw, - hh, 0,
		hw, - hh, 0,
		hw, hh, 0,
		- hw, hh, 0,
	], 3 ) );
	g.setAttribute( 'normal', new Float32BufferAttribute( [
		0, 0, 1,
		0, 0, 1,
		0, 0, 1,
		0, 0, 1,
	], 3 ) );
	g.setAttribute( 'uv', new Float32BufferAttribute( [
		0, 1,
		1, 1,
		1, 0,
		0, 0,
	], 2 ) );
	g.setIndex( [ 0, 1, 2, 0, 2, 3 ] );
	g.computeBoundingBox();
	g.computeBoundingSphere();
	return g;

}

export class DiegeticSign {

	constructor( { width, height, canvasW = 512, canvasH = 128, name = 'DiegeticSign', fallbackColor = 0xcba14a, roughness = 0.45, metalness = 0.65, emissiveBoost = 0 } ) {

		this.canvasW = canvasW;
		this.canvasH = canvasH;
		this.lastKey = null;
		this._surface = makeCanvas( canvasW, canvasH );

		const initialData = new Uint8Array( canvasW * canvasH * 4 );
		const c = new Color( fallbackColor );
		const r = Math.round( c.r * 255 ), g = Math.round( c.g * 255 ), b = Math.round( c.b * 255 );
		for ( let i = 0; i < initialData.length; i += 4 ) {

			initialData[ i ] = r; initialData[ i + 1 ] = g; initialData[ i + 2 ] = b; initialData[ i + 3 ] = 255;

		}

		this.texture = new Texture( {
			label: name + ':tex',
			width: canvasW,
			height: canvasH,
			format: 'rgba8unorm-srgb',
			data: initialData,
			mips: false,
			usage: [ 'sample', 'copyDst' ],
			sampler: 'linearClamp',
		} );

		const emLine = emissiveBoost > 0
			? `s.emissive = tex.rgb * ${ emissiveBoost.toFixed( 3 ) } * ( 0.35 + frame.night * 0.85 );`
			: '';

		this.material = new Material( {
			name,
			roughness,
			metalness,
			underwaterLighting: 'none',
			textures: { signTex: this.texture },
			surface: /* wgsl */`
	let tex = textureSample( signTex, smpLinearClamp, in.uv );
	s.albedo = tex.rgb;
	${ emLine }
	s.alpha = 1.0;
`,
		} );

		this.mesh = new Mesh( quadGeometry( width, height ), this.material );
		this.mesh.name = name;
		this.mesh.castShadow = false;
		this.mesh.receiveShadow = true;

	}

	redraw( key, drawFn ) {

		if ( key !== null && key === this.lastKey ) return false;
		this.lastKey = key;
		if ( ! this._surface?.ctx ) return false;
		const ctx = this._surface.ctx;
		drawFn( ctx, this.canvasW, this.canvasH );
		const img = ctx.getImageData( 0, 0, this.canvasW, this.canvasH );
		const rgba = new Uint8Array( img.data.buffer, img.data.byteOffset, img.data.byteLength );
		this.texture.data = rgba;
		if ( GPU.device && GPU.queue ) {

			const gpuTex = this.texture.getGPU();
			GPU.queue.writeTexture(
				{ texture: gpuTex },
				rgba,
				{ bytesPerRow: this.canvasW * 4, rowsPerImage: this.canvasH },
				{ width: this.canvasW, height: this.canvasH, depthOrArrayLayers: 1 },
			);

		}
		return true;

	}

}

export function paintBrassHeader( ctx, w, h ) {

	const grad = ctx.createLinearGradient( 0, 0, 0, h );
	grad.addColorStop( 0, '#e3be68' );
	grad.addColorStop( 0.5, '#c79a42' );
	grad.addColorStop( 1, '#9d7428' );
	ctx.fillStyle = grad;
	ctx.fillRect( 0, 0, w, h );

	// Subtle brushed horizontal grain
	ctx.fillStyle = 'rgba(255,244,200,0.08)';
	for ( let y = 2; y < h; y += 4 ) ctx.fillRect( 0, y, w, 1 );

	// Engraved dark-bronze inner border & rivets
	ctx.strokeStyle = '#3b240b';
	ctx.lineWidth = 4;
	ctx.strokeRect( 8, 8, w - 16, h - 16 );
	ctx.fillStyle = '#4e3212';
	for ( const [ rx, ry ] of [ [ 20, 20 ], [ w - 20, 20 ], [ 20, h - 20 ], [ w - 20, h - 20 ] ] ) {

		ctx.beginPath(); ctx.arc( rx, ry, 5, 0, Math.PI * 2 ); ctx.fill();

	}

	ctx.fillStyle = '#241406';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.font = '700 42px "Microsoft YaHei", "PingFang SC", sans-serif';
	ctx.fillText( '港口鱼王荣誉墙 · TIDEWATER', w * 0.5, h * 0.52 );

}

export function paintBrassTrophyPlate( ctx, w, h, trophy ) {

	const grad = ctx.createLinearGradient( 0, 0, 0, h );
	if ( trophy?.legendary ) {

		grad.addColorStop( 0, '#f3d479' );
		grad.addColorStop( 0.5, '#d9ab43' );
		grad.addColorStop( 1, '#a67b22' );

	} else {

		grad.addColorStop( 0, '#d8b464' );
		grad.addColorStop( 0.5, '#bc923f' );
		grad.addColorStop( 1, '#8d6824' );

	}
	ctx.fillStyle = grad;
	ctx.fillRect( 0, 0, w, h );

	ctx.strokeStyle = '#3c250c';
	ctx.lineWidth = 4;
	ctx.strokeRect( 6, 6, w - 12, h - 12 );

	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	if ( trophy ) {

		ctx.fillStyle = '#211205';
		ctx.font = '700 32px "Microsoft YaHei", "PingFang SC", sans-serif';
		const prefix = trophy.legendary ? '★ ' : '';
		ctx.fillText( `${ prefix }${ trophy.name }`, w * 0.5, h * 0.36 );
		ctx.font = '600 24px "Consolas", "Microsoft YaHei", monospace';
		ctx.fillStyle = '#3b240b';
		ctx.fillText( `${ trophy.bestKg.toFixed( 1 ) } kg · ${ trophy.bestCm } cm`, w * 0.5, h * 0.72 );

	} else {

		ctx.fillStyle = 'rgba(42,26,10,0.65)';
		ctx.font = '600 28px "Microsoft YaHei", "PingFang SC", sans-serif';
		ctx.fillText( '虚 位 以 待', w * 0.5, h * 0.52 );

	}

}

export function paintMarketChalkboard( ctx, w, h, report ) {

	// Dusty slate blackboard background
	const grad = ctx.createLinearGradient( 0, 0, 0, h );
	grad.addColorStop( 0, '#222b29' );
	grad.addColorStop( 1, '#18201e' );
	ctx.fillStyle = grad;
	ctx.fillRect( 0, 0, w, h );

	// Subtle chalk dust smudge
	ctx.fillStyle = 'rgba(235,240,235,0.04)';
	ctx.fillRect( 24, 30, w - 48, h - 60 );

	// Chalk double border
	ctx.strokeStyle = 'rgba(240,235,215,0.72)';
	ctx.lineWidth = 5;
	ctx.strokeRect( 18, 18, w - 36, h - 36 );

	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	ctx.fillStyle = '#f5ecd0';
	ctx.font = '700 44px "Microsoft YaHei", "PingFang SC", sans-serif';
	ctx.fillText( '今日鱼市行情', w * 0.5, 74 );

	ctx.fillStyle = '#9fdcc9';
	ctx.font = '600 26px "Microsoft YaHei", "PingFang SC", sans-serif';
	ctx.fillText( report?.periodLabel || '港口鲜货报价', w * 0.5, 122 );

	// Divider line
	ctx.strokeStyle = 'rgba(240,235,215,0.45)';
	ctx.lineWidth = 3;
	ctx.beginPath(); ctx.moveTo( 44, 152 ); ctx.lineTo( w - 44, 152 ); ctx.stroke();

	const hot = ( report?.hot || [] ).slice( 0, 3 );
	let y = 212;
	for ( const item of hot ) {

		ctx.textAlign = 'left';
		ctx.fillStyle = '#fff5dc';
		ctx.font = '700 32px "Microsoft YaHei", "PingFang SC", sans-serif';
		ctx.fillText( `★ ${ item.name }`, 46, y );

		ctx.textAlign = 'right';
		ctx.fillStyle = '#ffd068';
		ctx.font = '700 34px "Consolas", sans-serif';
		ctx.fillText( `+${ item.pct }%`, w - 46, y );
		y += 74;

	}

	if ( report?.surplus ) {

		ctx.strokeStyle = 'rgba(240,235,215,0.28)';
		ctx.beginPath(); ctx.moveTo( 44, y - 16 ); ctx.lineTo( w - 44, y - 16 ); ctx.stroke();
		ctx.textAlign = 'center';
		ctx.fillStyle = '#a8b8b4';
		ctx.font = '500 24px "Microsoft YaHei", "PingFang SC", sans-serif';
		ctx.fillText( `到港充足：${ report.surplus.name } (${ report.surplus.pct }%)`, w * 0.5, y + 26 );

	}

	ctx.textAlign = 'center';
	ctx.fillStyle = 'rgba(245,236,208,0.68)';
	ctx.font = '500 22px "Microsoft YaHei", "PingFang SC", sans-serif';
	ctx.fillText( '—— 乔记海鲜摊 · 现款结算 ——', w * 0.5, h - 52 );

}
