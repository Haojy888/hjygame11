import { Vector4 } from '../engine/index.js';
import { UniformBlock, ShaderModule } from '../engine/webgpu.js';

// Real-time propagating concentric water surface ripples (bobber plops, breaching fish crashes,
// plunging seabirds, AI boat bows). Evaluated analytically in WaterMaterial before reflection &
// refraction so every ripple bends sun glints, sky reflections, and refracted seabed caustics!
//
// WGSL (`waterRipplesModule`): fn waterRipples( xz: vec2f ) -> vec3f   ( dNx, dNz, foam )
export const MAX_RIPPLES = 16;

const block = new UniformBlock( 'WaterRippleParams', {
	ringA: [ `vec4f[${ MAX_RIPPLES }]`, Array.from( { length: MAX_RIPPLES }, () => new Vector4( 0, 0, 0, 0 ) ) ], // x, z, radius, amplitude
	ringB: [ `vec4f[${ MAX_RIPPLES }]`, Array.from( { length: MAX_RIPPLES }, () => new Vector4( 1, 1, 0, 0 ) ) ], // k (2pi/lambda), invWidth, phase, foam
}, { label: 'waterRipples' } );

export const waterRipplesModule = new ShaderModule( {
	name: 'waterRipples',
	uniforms: block,
	uniformName: 'rippleParams',
	code: /* wgsl */`
fn waterRipples( xz: vec2f ) -> vec3f {
	var slope = vec2f( 0.0 );
	var foam = 0.0;
	for ( var i = 0; i < ${ MAX_RIPPLES }; i = i + 1 ) {
		let a = rippleParams.ringA[ i ];
		let amp = a.w;
		if ( amp <= 0.001 ) { continue; }
		let dvec = xz - a.xy;
		let dist = length( dvec );
		let rad = a.z;
		let b = rippleParams.ringB[ i ];
		let dr = dist - rad;
		let u = dr * b.y; // normalized distance from wave packet crest
		if ( abs( u ) > 2.6 ) { continue; }
		let env = exp( - u * u );
		let arg = dr * b.x - b.z;
		// Radial surface slope (derivative of wave packet) tilts water normal cleanly
		let ds = ( cos( arg ) * b.x * 0.16 - sin( arg ) * ( 2.0 * u * b.y * 0.08 ) ) * env * amp;
		let dir = select( vec2f( 1.0, 0.0 ), dvec / max( dist, 1e-4 ), dist > 1e-3 );
		slope += dir * ds;
		let crest = max( 0.0, sin( arg ) ) * env * b.w * amp;
		foam = max( foam, crest );
	}
	return vec3f( clamp( slope.x, -0.45, 0.45 ), clamp( slope.y, -0.45, 0.45 ), clamp( foam, 0.0, 0.85 ) );
}
`,
} );

export class WaterRipples {

	constructor() {

		this.slots = Array.from( { length: MAX_RIPPLES }, () => ( {
			active: false, x: 0, z: 0, radius: 0, age: 0, life: 1,
			speed: 2.5, amp: 0, k: 8, width: 1, foam: 0,
		} ) );
		this.activeCount = 0;

	}

	emit( x, z, { amp, strength, speed = 2.6, wavelength = 0.85, k, width = 1.15, life = 3.6, foam = 0.35, startRadius = 0.15 } = {} ) {

		if ( ! Number.isFinite( x ) || ! Number.isFinite( z ) ) return false;
		// Reuse first inactive slot, otherwise overwrite the oldest / faintest active ring
		let pick = this.slots[ 0 ];
		let bestScore = Infinity;
		for ( const s of this.slots ) {

			if ( ! s.active ) { pick = s; break; }
			const rem = ( 1 - s.age / Math.max( 0.1, s.life ) ) * s.amp;
			if ( rem < bestScore ) { bestScore = rem; pick = s; }

		}
		const resolvedAmp = Number.isFinite( amp ) ? amp : ( Number.isFinite( strength ) ? strength * 0.42 : 0.28 );
		const resolvedK = Number.isFinite( k ) ? Math.max( 1.2, k ) : ( Math.PI * 2 ) / Math.max( 0.25, wavelength );
		pick.active = true;
		pick.x = x;
		pick.z = z;
		pick.radius = startRadius;
		pick.age = 0;
		pick.life = Math.max( 0.4, life );
		pick.speed = Math.max( 0.4, speed );
		pick.amp = Math.max( 0.02, Math.min( 1.2, resolvedAmp ) );
		pick.k = resolvedK;
		pick.width = Math.max( 0.3, width );
		pick.foam = Math.max( 0, Math.min( 1, foam ) );
		return true;

	}

	clear() {

		for ( let i = 0; i < MAX_RIPPLES; i ++ ) {

			this.slots[ i ].active = false;
			block.fields.ringA.value[ i ].set( 0, 0, 0, 0 );
			block.fields.ringB.value[ i ].set( 1, 1, 0, 0 );

		}
		this.activeCount = 0;

	}

	update( dt ) {

		const step = Number.isFinite( dt ) ? Math.max( 0, Math.min( 0.1, dt ) ) : 0;
		const A = block.fields.ringA.value;
		const B = block.fields.ringB.value;
		let count = 0;
		for ( let i = 0; i < MAX_RIPPLES; i ++ ) {

			const s = this.slots[ i ];
			if ( ! s.active ) {

				A[ i ].set( 0, 0, 0, 0 );
				continue;

			}
			s.age += step;
			if ( s.age >= s.life ) {

				s.active = false;
				A[ i ].set( 0, 0, 0, 0 );
				continue;

			}
			s.radius += s.speed * step;
			const p = s.age / s.life;
			const fadeIn = Math.min( 1, s.age / 0.14 );
			const fadeOut = Math.pow( Math.max( 0, 1 - p ), 1.45 );
			// Cylindrical 2D wave energy conservation: amplitude decays with 1/sqrt(1 + r)
			const liveAmp = s.amp * fadeIn * fadeOut / Math.sqrt( 1 + s.radius * 0.35 );
			const curWidth = s.width * ( 1 + p * 0.85 );
			A[ i ].set( s.x, s.z, s.radius, liveAmp );
			B[ i ].set( s.k, 1 / curWidth, s.age * 4.5, s.foam * ( 1 - p * 0.7 ) );
			count ++;

		}
		this.activeCount = count;

	}

}

export const waterRipples = new WaterRipples();
