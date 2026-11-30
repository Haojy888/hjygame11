import {
	BufferGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, Mesh, Vector3, Vector4,
} from '../engine/index.js';
import { GPU } from '../engine/gpu/GPU.js';
import { StorageBuffer } from '../engine/gpu/Texture.js';
import { UniformBlock } from '../engine/gpu/Uniforms.js';
import { ComputeKernel } from '../engine/gpu/Compute.js';
import { standard } from '../materials/Materials.js';
import { Material } from '../engine/render/Material.js';
import { waterRipples } from '../ocean/WaterRipples.js';

// WebGPU Compute Shader Sardine Storm ("沙丁鱼风暴饵球"):
// - 2,048 metallic silver sardines simulated 100% on the GPU via ping-pong StorageBuffers and
//   workgroup-shared-memory tiled Boids (256 peers evaluated per fish per sub-step, 2 sub-steps
//   inside one compute pass -> zero CPU per-fish loop, zero bind-group churn on render!).
// - Forms a living, spinning toroidal baitball that parts dramatically around the player's boat
//   hull, swimming diver, cast bobber/lure, and two autonomous pelagic predator strike lanes.
// - 14 instanced seabirds orbit high above the migrating baitball and periodically fold wings to
//   plunge arrow-straight into the boiling water (spotting landmark visible 250+ m across the bay).

export const SARDINE_COUNT = 2048;
export const PLUNGE_BIRD_COUNT = 14;
export const BAITBALL_HOME = { x: 38, z: 128, rx: 26, rz: 24 };
const ACTIVE_RANGE = 420; // m from camera: skip compute & draw when far away
const WORKGROUP_X = 64;
const TILE_COUNT = SARDINE_COUNT / WORKGROUP_X; // 32 tiles of 64 fish

const BOIDS_WGSL = /* wgsl */`
var<workgroup> tileP: array<vec4f, WG_X>;
var<workgroup> tileV: array<vec4f, WG_X>;

fn hash11( n: f32 ) -> f32 {
	return fract( sin( n * 127.1 + 311.7 ) * 43758.5453 );
}

@compute @workgroup_size( WG_X, 1, 1 )
fn main(
	@builtin( global_invocation_id ) gid: vec3u,
	@builtin( local_invocation_id ) lid: vec3u
) {
	let idx = gid.x;
	let lidx = lid.x;
	let count = u32( sim.info.x );
	let valid = idx < count;

	var pos = vec3f( 0.0 );
	var phase = 0.0;
	var vel = vec3f( 0.0, 0.0, 2.0 );
	var panic = 0.0;
	if ( valid ) {
		let r0 = src[ idx * 2u ];
		let r1 = src[ idx * 2u + 1u ];
		pos = r0.xyz;
		phase = r0.w;
		vel = r1.xyz;
		panic = r1.w;
	}

	let dt = sim.info.y;
	let stepId = u32( sim.info.z );
	let center = sim.center.xyz;
	let ballR = sim.center.w;
	let seaY = sim.bounds.x;
	let floorY = sim.bounds.y;

	// Workgroup-shared tiled Boids: evaluate 4 rotating tiles (256 peers) from fast on-chip SRAM.
	var sep = vec3f( 0.0 );
	var ali = vec3f( 0.0 );
	var coh = vec3f( 0.0 );
	var nSep = 0.0;
	var nAli = 0.0;
	var nCoh = 0.0;

	let baseTile = ( ( idx / WG_X ) + stepId * 5u ) % ${ TILE_COUNT }u;
	for ( var t = 0u; t < 4u; t = t + 1u ) {
		let tileIdx = ( baseTile + t * 7u ) % ${ TILE_COUNT }u;
		let loadIdx = tileIdx * WG_X + lidx;
		if ( loadIdx < count ) {
			tileP[ lidx ] = src[ loadIdx * 2u ];
			tileV[ lidx ] = src[ loadIdx * 2u + 1u ];
		} else {
			tileP[ lidx ] = vec4f( center, 0.0 );
			tileV[ lidx ] = vec4f( 0.0, 0.0, 1.0, 0.0 );
		}
		workgroupBarrier();

		if ( valid ) {
			for ( var j = 0u; j < WG_X; j = j + 1u ) {
				let otherP = tileP[ j ].xyz;
				let d = pos - otherP;
				let d2 = dot( d, d );
				if ( d2 > 0.0004 && d2 < 10.24 ) {
					let dist = sqrt( d2 );
					if ( dist < 0.78 ) {
						sep += ( d / dist ) * ( 0.78 - dist ) / 0.78;
						nSep += 1.0;
					}
					if ( dist < 2.2 ) {
						ali += tileV[ j ].xyz;
						nAli += 1.0;
					}
					if ( dist < 3.2 ) {
						coh += otherP;
						nCoh += 1.0;
					}
				}
			}
		}
		workgroupBarrier();
	}

	if ( ! valid ) { return; }

	var accel = vec3f( 0.0 );
	if ( nSep > 0.0 ) { accel += ( sep / nSep ) * 16.0; }
	if ( nAli > 0.0 ) {
		let avgV = ali / nAli;
		accel += ( avgV - vel ) * 2.4;
	}
	if ( nCoh > 0.0 ) {
		let avgP = coh / nCoh;
		accel += ( avgP - pos ) * 1.15;
	}

	// Living toroidal baitball vortex: sardines swirl tightly around the migrating center,
	// forming a shimmering hollow-core silver vortex that contracts slightly when startled.
	let rel = pos - center;
	let horiz = vec2f( rel.x, rel.z );
	let hDist = max( length( horiz ), 0.001 );
	let swirlDir = vec3f( - rel.z / hDist, 0.0, rel.x / hDist );
	let targetShell = ballR * ( 0.72 - 0.14 * panic );
	// Radial confinement into a shimmering baitball shell + vertical ellipsoid squeeze
	let radialErr = length( vec3f( rel.x, rel.y * 1.55, rel.z ) );
	if ( radialErr > 0.05 ) {
		let inward = - normalize( vec3f( rel.x, rel.y * 1.8, rel.z ) );
		let pull = ( radialErr - targetShell ) * 1.85 + max( 0.0, radialErr - ballR * 1.35 ) * 4.5;
		accel += inward * pull;
	}
	// Rotational vortex + gentle corkscrew boiling lift
	let corkscrewY = sin( phase * 0.35 + hDist * 0.9 ) * 1.15;
	accel += swirlDir * ( 4.6 + 2.2 * panic ) + vec3f( 0.0, corkscrewY, 0.0 );

	// 5 interactive 3D repulsors: boat hull, swimming diver, fishing bobber/lure, and 2 pelagic predators.
	var startle = 0.0;
	for ( var r = 0; r < 5; r = r + 1 ) {
		let rep = sim.repulsors[ r ];
		let rad = rep.w;
		if ( rad > 0.05 ) {
			let diff = pos - rep.xyz;
			let dist = length( diff );
			if ( dist < rad ) {
				let k = 1.0 - dist / rad;
				let pushDir = select( vec3f( 0.0, -1.0, 0.0 ), diff / max( dist, 0.001 ), dist > 0.01 );
				// Split sideways and swirl around the intruder cleanly
				let tang = vec3f( - pushDir.z, pushDir.y * 0.4, pushDir.x );
				accel += ( pushDir * 24.0 + tang * 8.0 ) * ( k * k + k * 0.45 );
				startle = max( startle, k );
			}
		}
	}

	// Sea surface ceiling (rare panicked surface flashes) & seabed floor clearance
	let topLimit = seaY - 0.18 + panic * 0.18;
	if ( pos.y > topLimit ) {
		accel.y -= ( pos.y - topLimit ) * 36.0 + max( 0.0, vel.y ) * 6.0;
	}
	let botLimit = floorY + 0.95;
	if ( pos.y < botLimit ) {
		accel.y += ( botLimit - pos.y ) * 28.0 + max( 0.0, - vel.y ) * 5.0;
	}

	// Slight per-fish organic jitter so the flock never freezes into a rigid lattice
	let jitterPhase = sim.info.w * 2.1 + f32( idx ) * 0.37;
	accel += vec3f( sin( jitterPhase ), cos( jitterPhase * 1.3 ) * 0.5, cos( jitterPhase * 0.87 ) ) * 0.9;

	vel += accel * dt;
	let maxSpd = 5.4 + 4.8 * max( panic, startle );
	let minSpd = 2.3 + 1.4 * panic;
	let spd = length( vel );
	if ( spd > maxSpd ) {
		vel = vel * ( maxSpd / spd );
	} else if ( spd < minSpd ) {
		vel = select( swirlDir * minSpd, vel * ( minSpd / max( spd, 0.001 ) ), spd > 0.01 );
	}

	pos += vel * dt;
	pos.y = clamp( pos.y, floorY + 0.45, seaY + 0.14 );

	// Rescue any NaN or straggler back onto the edge of the baitball
	let toC = pos - center;
	if ( length( toC ) > ballR * 3.4 ) {
		pos = center + normalize( toC ) * ( ballR * 1.4 );
	}

	let newPanic = clamp( max( panic * exp( - dt * 1.35 ), startle * 1.15 ), 0.0, 1.0 );
	let newPhase = phase + dt * ( 11.0 + length( vel ) * 2.4 + newPanic * 12.0 );
	dst[ idx * 2u ] = vec4f( pos, newPhase );
	dst[ idx * 2u + 1u ] = vec4f( vel, newPanic );
}
`;

// Build a sleek 28-triangle metallic silver sardine (~24 cm long, nose +Z, back +Y).
function buildSardineGeometry() {

	const pos = [], col = [], along = [], idx = [];
	const BACK = [ 0.08, 0.24, 0.34 ]; // deep blue-teal dorsal stripe
	const FLANK = [ 0.78, 0.86, 0.92 ]; // bright metallic silver sides
	const BELLY = [ 0.92, 0.95, 0.98 ]; // pearlescent belly
	const FIN = [ 0.45, 0.56, 0.64 ];
	const v = ( x, y, z, c, a ) => {

		pos.push( x, y, z );
		col.push( ...c );
		along.push( a );
		return pos.length / 3 - 1;

	};

	// Fusiform cross-sections along +Z (nose = +0.13, tail fork = -0.14)
	const nose = v( 0, 0.002, 0.13, BACK, 0.0 );
	const shTop = v( 0, 0.025, 0.055, BACK, 0.28 );
	const shBot = v( 0, - 0.024, 0.055, BELLY, 0.28 );
	const shL = v( 0.015, 0.0, 0.055, FLANK, 0.28 );
	const shR = v( - 0.015, 0.0, 0.055, FLANK, 0.28 );

	const midTop = v( 0, 0.023, - 0.015, BACK, 0.55 );
	const midBot = v( 0, - 0.020, - 0.015, BELLY, 0.55 );
	const midL = v( 0.013, 0.0, - 0.015, FLANK, 0.55 );
	const midR = v( - 0.013, 0.0, - 0.015, FLANK, 0.55 );

	const ped = v( 0, 0.0, - 0.095, FLANK, 0.84 );
	const tailU = v( 0, 0.032, - 0.145, FIN, 1.0 );
	const tailM = v( 0, 0.0, - 0.122, FIN, 0.93 );
	const tailD = v( 0, - 0.030, - 0.145, FIN, 1.0 );

	// Dorsal fin triangle
	const dF = v( 0, 0.023, 0.015, FIN, 0.42 );
	const dT = v( 0, 0.044, - 0.018, FIN, 0.56 );
	const dB = v( 0, 0.018, - 0.035, FIN, 0.62 );

	// Nose cone
	idx.push( nose, shL, shTop, nose, shTop, shR, nose, shBot, shL, nose, shR, shBot );
	// Mid-body quads
	const quad = ( a, b, c, d ) => idx.push( a, b, c, a, c, d );
	quad( shTop, shL, midL, midTop );
	quad( shR, shTop, midTop, midR );
	quad( shL, shBot, midBot, midL );
	quad( shBot, shR, midR, midBot );
	// Taper to caudal peduncle
	idx.push( midTop, midL, ped, midR, midTop, ped, midL, midBot, ped, midBot, midR, ped );
	// Forked caudal fin (double-sided via opposing tris)
	idx.push( ped, tailM, tailU, ped, tailU, tailM, ped, tailD, tailM, ped, tailM, tailD );
	// Dorsal fin (double-sided)
	idx.push( dF, dB, dT, dF, dT, dB );

	const g = new BufferGeometry();
	g.setIndex( idx );
	g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'color', new Float32BufferAttribute( col, 3 ) );
	g.setAttribute( 'aAlong', new Float32BufferAttribute( along, 1 ) );
	g.computeVertexNormals();
	g.instanceCount = SARDINE_COUNT;
	return g;

}

// Streamlined diving seabird geometry (reuses the slim M-wing silhouette for crisp sky readability).
function buildPlungeBirdGeometry() {

	const pos = [], col = [], side = [], span = [], idx = [];
	const white = [ 0.94, 0.94, 0.92 ], grey = [ 0.48, 0.53, 0.58 ], black = [ 0.07, 0.08, 0.10 ], bill = [ 0.88, 0.68, 0.18 ];
	const v = ( x, y, z, c, s, sp ) => {

		pos.push( x, y, z );
		col.push( ...c );
		side.push( s );
		span.push( sp );
		return pos.length / 3 - 1;

	};
	const nose = v( 0, 0.01, 0.30, bill, 0, 0 ), tail = v( 0, 0.0, - 0.26, white, 0, 0 );
	const lt = v( - 0.048, 0.032, 0.02, white, 0, 0 ), rt = v( 0.048, 0.032, 0.02, white, 0, 0 );
	const lb = v( - 0.042, - 0.032, 0.02, white, 0, 0 ), rb = v( 0.042, - 0.032, 0.02, white, 0, 0 );
	idx.push( nose, rt, lt, nose, lb, rb, nose, lt, lb, nose, rb, rt, tail, lt, rt, tail, rb, lb, tail, lb, lt, tail, rt, rb );
	for ( const s of [ - 1, 1 ] ) {

		const ls = v( s * 0.045, 0.02, 0.08, grey, s, 0 ), ts = v( s * 0.045, 0.02, - 0.08, grey, s, 0 );
		const le = v( s * 0.36, 0.05, 0.06, grey, s, 0.5 ), te = v( s * 0.36, 0.05, - 0.09, grey, s, 0.5 );
		const tip = v( s * 0.74, 0.0, - 0.07, black, s, 1 ), tt = v( s * 0.60, 0.01, - 0.12, black, s, 0.85 );
		if ( s > 0 ) idx.push( ls, le, ts, ts, le, te, le, tip, te, te, tip, tt );
		else idx.push( ls, ts, le, ts, te, le, le, te, tip, te, tt, tip );

	}
	const g = new BufferGeometry();
	g.setIndex( idx );
	g.setAttribute( 'position', new Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'color', new Float32BufferAttribute( col, 3 ) );
	g.setAttribute( 'bSide', new Float32BufferAttribute( side, 1 ) );
	g.setAttribute( 'bSpan', new Float32BufferAttribute( span, 1 ) );
	g.computeVertexNormals();
	g.instanceCount = PLUNGE_BIRD_COUNT;
	return g;

}

function mulberry32( seed ) {

	let a = seed >>> 0;
	return () => {

		a = ( a + 0x6D2B79F5 ) >>> 0;
		let t = Math.imul( a ^ ( a >>> 15 ), a | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

export class SardineStorm {

	constructor( { scene, terrain = null, spray = null, whaleWater = null, audio = null, seed = 2048 } = {} ) {

		this.terrain = terrain;
		this.spray = spray;
		this.whaleWater = whaleWater;
		this.audio = audio;
		this.fishCount = SARDINE_COUNT;
		this.birdCount = PLUNGE_BIRD_COUNT;
		this.ballRadius = 5.4;
		this.t = 0;
		this.stepCount = 0;
		this.active = true;
		this.center = new Vector3( BAITBALL_HOME.x, - 2.6, BAITBALL_HOME.z );
		this.predators = [ new Vector4(), new Vector4() ];
		this._boilTimer = 0;
		this._foamTimer = 0;
		this._tmp = new Vector3();
		this._vel = new Vector3();

		// Deterministic initial vortex distribution of 2,048 sardines (8 floats / fish)
		const rand = mulberry32( seed );
		const init = this.initialData = new Float32Array( SARDINE_COUNT * 8 );
		for ( let i = 0; i < SARDINE_COUNT; i ++ ) {

			const ang = rand() * Math.PI * 2;
			const r = 1.6 + Math.pow( rand(), 0.65 ) * ( this.ballRadius - 1.2 );
			const elev = ( rand() - 0.5 ) * 2.0 * ( this.ballRadius * 0.45 );
			const x = this.center.x + Math.cos( ang ) * r;
			const y = Math.min( - 0.35, this.center.y + elev );
			const z = this.center.z + Math.sin( ang ) * r;
			const spd = 2.8 + rand() * 1.8;
			const o = i * 8;
			init[ o ] = x;
			init[ o + 1 ] = y;
			init[ o + 2 ] = z;
			init[ o + 3 ] = rand() * Math.PI * 2;
			init[ o + 4 ] = - Math.sin( ang ) * spd;
			init[ o + 5 ] = ( rand() - 0.5 ) * 0.6;
			init[ o + 6 ] = Math.cos( ang ) * spd;
			init[ o + 7 ] = 0;

		}

		// Uniform block shared by the compute passes
		this.uniforms = new UniformBlock( 'SardineParams', {
			info: [ 'vec4f', new Vector4( SARDINE_COUNT, 1 / 120, 0, 0 ) ], // count, dt, stepId, time
			center: [ 'vec4f', new Vector4( this.center.x, this.center.y, this.center.z, this.ballRadius ) ],
			bounds: [ 'vec4f', new Vector4( 0, - 14, 0, 0 ) ], // seaLevel, floorY, 0, 0
			repulsors: [ 'vec4f[5]', Array.from( { length: 5 }, () => new Vector4( 0, - 999, 0, 0 ) ) ],
		}, { label: 'sardineParams' } );

		this.bufA = new StorageBuffer( { label: 'sardineStateA', count: SARDINE_COUNT * 2, type: 'vec4f', data: init } );
		this.bufB = new StorageBuffer( { label: 'sardineStateB', count: SARDINE_COUNT * 2, type: 'vec4f', data: init } );
		this.stepAB = null;
		this.stepBA = null;

		// Build instanced sardine mesh (1 draw call for all 2,048 fish)
		const sardineGeo = buildSardineGeometry();
		this.sardineMat = standard( {
			name: 'SardineStorm',
			roughness: 0.16,
			metalness: 0.72,
			vertexColors: true,
			underwaterLighting: 'lite',
			storage: { sardineState: this.bufA },
			attributes: { aAlong: 'f32' },
			varyings: { vPanic: 'f32', vAlong: 'f32' },
			vertex: /* wgsl */`
	let r0 = sardineState[ v.instance * 2u ];
	let r1 = sardineState[ v.instance * 2u + 1u ];
	let pos = r0.xyz;
	let phase = r0.w;
	let vel = r1.xyz;
	let panic = r1.w;
	let spd = length( vel );
	let fwd = select( vec3f( 0.0, 0.0, 1.0 ), vel / max( spd, 0.001 ), spd > 0.01 );
	let worldUp = vec3f( 0.0, 1.0, 0.0 );
	let rightRaw = cross( worldUp, fwd );
	let right = select( vec3f( 1.0, 0.0, 0.0 ), normalize( rightRaw ), dot( rightRaw, rightRaw ) > 1e-4 );
	let up = cross( fwd, right );

	// Travelling sinusoidal tail propulsion wave + panicked lateral flank roll
	var lp = v.position;
	let a = v.aAlong;
	let wag = sin( phase - a * 5.2 ) * ( 0.026 + 0.024 * panic ) * a * a;
	lp.x += wag;
	let bank = sin( phase * 0.45 ) * ( 0.15 + 0.45 * panic );
	let cb = cos( bank ); let sb = sin( bank );
	let rolled = vec3f( lp.x * cb - lp.y * sb, lp.x * sb + lp.y * cb, lp.z );
	let rn = vec3f( v.normal.x * cb - v.normal.y * sb, v.normal.x * sb + v.normal.y * cb, v.normal.z );

	let wPos = pos + right * rolled.x + up * rolled.y + fwd * rolled.z;
	let wNor = normalize( right * rn.x + up * rn.y + fwd * rn.z );
	v.useWorld = true;
	v.worldPos = wPos;
	v.prevWorldPos = wPos - vel * frame.dt;
	v.worldNormal = wNor;
	o.vPanic = panic;
	o.vAlong = a;
`,
			surface: /* wgsl */`
	let p = clamp( in.vs.vPanic, 0.0, 1.0 );
	// Mirror-silver flash as panicked sardines roll their flanks across sunlight
	let sunFlash = pow( abs( dot( normalize( in.N ), normalize( frame.sunDir ) ) ), 4.0 );
	let glint = sunFlash * ( 0.35 + 1.35 * p ) * ( 1.0 - frame.night * 0.85 );
	s.albedo = mix( s.albedo, vec3f( 0.94, 0.98, 1.0 ), p * 0.32 );
	// Daytime metallic glint + nighttime bioluminescent turquoise agitation shimmer
	let bio = vec3f( 0.06, 0.72, 0.92 ) * p * frame.night * 0.85;
	s.emissive = vec3f( 0.72, 0.84, 0.94 ) * glint + bio;
`,
		} );
		this.sardineMesh = new Mesh( sardineGeo, this.sardineMat );
		this.sardineMesh.name = 'SardineStormMesh';
		this.sardineMesh.frustumCulled = false;
		this.sardineMesh.castShadow = false;
		this.sardineMesh.receiveShadow = true;

		// Build 14 circling & plunging feeding seabirds above the baitball (1 draw call)
		const birdGeo = buildPlungeBirdGeometry();
		const bA = new Float32Array( PLUNGE_BIRD_COUNT * 4 );
		const bB = new Float32Array( PLUNGE_BIRD_COUNT * 4 );
		this._birdsMeta = [];
		for ( let i = 0; i < PLUNGE_BIRD_COUNT; i ++ ) {

			const radius = 6.5 + rand() * 19.0;
			const height = 8.5 + rand() * 13.5;
			const phase = rand() * Math.PI * 2;
			const speed = 9.0 + rand() * 4.5;
			const divePeriod = 9.0 + rand() * 6.0;
			const diveOffset = rand() * divePeriod;
			const dir = i % 2 ? 1 : - 1;
			bA.set( [ radius, height, phase, speed ], i * 4 );
			bB.set( [ divePeriod, diveOffset, dir, rand() * 10 ], i * 4 );
			this._birdsMeta.push( { divePeriod, diveOffset, lastCycle: - 1 } );

		}
		birdGeo.setAttribute( 'bA', new InstancedBufferAttribute( bA, 4 ) );
		birdGeo.setAttribute( 'bB', new InstancedBufferAttribute( bB, 4 ) );

		this.birdMat = new Material( {
			name: 'SardinePlungeBirds',
			roughness: 0.72,
			metalness: 0,
			vertexColors: true,
			underwaterLighting: 'none',
			uniforms: {
				flockCenter: [ 'vec4f', new Vector4( this.center.x, 0, this.center.z, 0 ) ], // x, seaY, z, time
			},
			attributes: { bA: 'vec4f', bB: 'vec4f', bSide: 'f32', bSpan: 'f32' },
			vertex: /* wgsl */`
	let a = v.bA; let b = v.bB;
	let t = mat.flockCenter.w;
	let cx = mat.flockCenter.x; let seaY = mat.flockCenter.y; let cz = mat.flockCenter.z;
	let R = a.x; let H = a.y; let phase = a.z; let spd = a.w;
	let period = b.x; let off = b.y; let dir = b.z; let seed = b.w;

	let cyc = fract( ( t + off ) / period );
	// Dive window: cyc in [0.0, 0.24] — steeply plunges straight into the boiling baitball then pulls up!
	let diveU = clamp( cyc / 0.24, 0.0, 1.0 );
	let diving = step( cyc, 0.24 );
	let diveEnv = sin( diveU * 3.14159265 ) * diving;
	let plunge = pow( diveEnv, 1.35 );

	let th = phase + t * ( spd / max( R, 1.0 ) ) * dir;
	let curR = mix( R, 1.8 + fract( seed ) * 2.8, plunge );
	let hoverY = seaY + H + sin( th * 2.0 + seed ) * 2.2;
	let curY = mix( hoverY, seaY + 0.25, plunge );
	let stP = vec3f( cx + cos( th ) * curR, curY, cz + sin( th ) * curR );

	// Flight direction pitches steeply nose-down on entry and pulls skyward on exit
	let diveSlope = cos( diveU * 3.14159265 ) * diving * -1.35;
	let fwd = normalize( vec3f( - sin( th ) * dir, diveSlope, cos( th ) * dir ) );
	let bank = dir * -0.45 * ( 1.0 - plunge );

	// Fold wings sleekly backward during the vertical plunge; flap briskly on climb-out
	let beat = sin( t * 18.0 + seed * 7.0 );
	let lift = mix( beat * 0.45 + 0.06, -0.55, plunge );
	var p = v.position;
	let ang = lift * ( v.bSpan * 0.6 + 0.4 );
	let ax = abs( p.x );
	let wy = p.y + ax * sin( ang );
	let wx = p.x * cos( ang ) * mix( 1.0, 0.48, plunge );
	let wz = p.z - ax * 0.42 * plunge;
	p = vec3f( select( p.x, wx, v.bSide != 0.0 ), select( p.y, wy, v.bSide != 0.0 ), select( p.z, wz, v.bSide != 0.0 ) );

	let cb = cos( bank ); let sb = sin( bank );
	let rolled = vec3f( p.x * cb - p.y * sb, p.x * sb + p.y * cb, p.z );
	let rightRaw = cross( vec3f( 0.0, 1.0, 0.0 ), fwd );
	let r = select( vec3f( 1.0, 0.0, 0.0 ), normalize( rightRaw ), dot( rightRaw, rightRaw ) > 1e-4 );
	let u = cross( fwd, r );
	v.useWorld = true;
	v.worldPos = stP + r * rolled.x + u * rolled.y + fwd * rolled.z;
	v.prevWorldPos = v.worldPos;
	v.worldNormal = normalize( u );
`,
		} );
		this.birdsMesh = new Mesh( birdGeo, this.birdMat );
		this.birdsMesh.name = 'SardinePlungeBirds';
		this.birdsMesh.frustumCulled = false;
		this.birdsMesh.castShadow = false;

		this.group = new Group();
		this.group.name = 'SardineStorm';
		this.group.add( this.sardineMesh, this.birdsMesh );
		if ( scene ) scene.add( this.group );

	}

	_ensureKernels() {

		if ( this.stepAB || ! GPU.device ) return;
		this.stepAB = new ComputeKernel( {
			label: 'sardineStorm.stepAB',
			workgroupSize: [ WORKGROUP_X, 1, 1 ],
			bindings: {
				sim: { uniform: this.uniforms },
				src: { storage: this.bufA, access: 'read' },
				dst: { storage: this.bufB, access: 'read_write' },
			},
			code: BOIDS_WGSL,
		} );
		this.stepBA = new ComputeKernel( {
			label: 'sardineStorm.stepBA',
			workgroupSize: [ WORKGROUP_X, 1, 1 ],
			bindings: {
				sim: { uniform: this.uniforms },
				src: { storage: this.bufB, access: 'read' },
				dst: { storage: this.bufA, access: 'read_write' },
			},
			code: BOIDS_WGSL,
		} );

	}

	// Horizontal distance from any world point (e.g. bobber or boat) to the live baitball center
	distanceTo( point ) {

		if ( ! point ) return Infinity;
		return Math.hypot( point.x - this.center.x, point.z - this.center.z );

	}

	// Returns true when a bobber/point lies inside the active feeding hotspot radius
	isHotspotAt( point, radius = 22 ) {

		return this.distanceTo( point ) <= radius;

	}

	// Per-frame update: migrates baitball & autonomous predator streaks, runs GPU Compute Boids
	// when within range of the camera, and emits boiling splashes / diving bird plunges.
	update( dt, { camera = null, seaLevel = 0, boatPos = null, diverPos = null, lurePos = null, audio = null } = {} ) {

		if ( audio ) this.audio = audio;

		const step = Number.isFinite( dt ) ? Math.max( 0, Math.min( 0.05, dt ) ) : 0;
		this.t += step;

		// Slow natural figure-8 migration through the 11-17 m open bay basin
		const cx = BAITBALL_HOME.x + Math.sin( this.t * 0.011 ) * BAITBALL_HOME.rx;
		const cz = BAITBALL_HOME.z + Math.sin( this.t * 0.022 ) * BAITBALL_HOME.rz;
		const floorY = this.terrain?.heightAt ? this.terrain.heightAt( cx, cz ) : - 13.0;
		const depth = Math.max( 4.0, seaLevel - floorY );
		const cy = seaLevel - Math.min( 3.1, Math.max( 2.1, depth * 0.28 ) );
		this.center.set( cx, cy, cz );

		// Two autonomous pelagic predators orbiting and periodically slashing straight through the sphere
		for ( let k = 0; k < 2; k ++ ) {

			const period = k === 0 ? 7.2 : 9.4;
			const ph = ( ( this.t + k * 3.7 ) % period ) / period;
			const ang = this.t * ( k === 0 ? 0.42 : - 0.34 ) + k * 2.1;
			let r = this.ballRadius * 1.65;
			let py = cy + Math.sin( this.t * 0.8 + k * 2 ) * 1.1;
			let strengthR = 3.2;
			if ( ph < 0.22 ) {

				// High-speed hunting pass straight through the center of the sardine storm!
				const u = ph / 0.22; // 0..1 across diameter
				r = ( 1.0 - 2.0 * u ) * ( this.ballRadius * 1.45 );
				py = cy + Math.sin( u * Math.PI ) * 1.3;
				strengthR = 3.8;

			}
			this.predators[ k ].set( cx + Math.cos( ang ) * r, py, cz + Math.sin( ang ) * r, strengthR );

		}

		// Update bird flock center uniform
		this.birdMat.uniforms.flockCenter.value.set( cx, seaLevel, cz, this.t );

		// Distance culling: pause GPU compute & draw only when very far away (> 420 m)
		const camDist = camera?.position ? Math.hypot( camera.position.x - cx, camera.position.z - cz ) : 0;
		this.active = camDist <= ACTIVE_RANGE;
		this.sardineMesh.visible = this.active;
		this.birdsMesh.visible = this.active;
		if ( ! this.active || step <= 0 ) return;

		// Pack interactive repulsors into uniform block
		const reps = this.uniforms.fields.repulsors.value;
		if ( boatPos ) reps[ 0 ].set( boatPos.x, seaLevel - 0.8, boatPos.z, 7.2 );
		else reps[ 0 ].set( 0, - 999, 0, 0 );
		if ( diverPos && diverPos.y < seaLevel + 0.6 ) reps[ 1 ].set( diverPos.x, diverPos.y, diverPos.z, 4.2 );
		else reps[ 1 ].set( 0, - 999, 0, 0 );
		if ( lurePos ) reps[ 2 ].set( lurePos.x, lurePos.y, lurePos.z, 3.4 );
		else reps[ 2 ].set( 0, - 999, 0, 0 );
		reps[ 3 ].copy( this.predators[ 0 ] );
		reps[ 4 ].copy( this.predators[ 1 ] );

		this.uniforms.fields.center.value.set( cx, cy, cz, this.ballRadius );
		this.uniforms.fields.bounds.value.set( seaLevel, floorY, 0, 0 );

		// Dispatch double sub-step ping-pong WebGPU compute pass (bufA -> bufB -> bufA)
		if ( GPU.device ) {

			this._ensureKernels();
			const halfDt = step * 0.5;
			const groups = this.stepAB.groups( SARDINE_COUNT );
			this.stepCount ++;
			this.uniforms.fields.info.value.set( SARDINE_COUNT, halfDt, this.stepCount * 2, this.t );
			this.uniforms.upload();
			GPU.computePass( 'sardineStorm', ( pass ) => {

				this.stepAB.dispatch( groups, { pass } );
				this.stepBA.dispatch( groups, { pass } );

			} );

		}

		// Surface boiling splashes, bird plunge impacts & subtle whitewater foam when within 170 m
		if ( camDist < 170 && this.spray?.emit ) {

			this._boilTimer -= step;
			if ( this._boilTimer <= 0 ) {

				this._boilTimer = 0.24 + Math.random() * 0.26;
				const a = Math.random() * Math.PI * 2, r = Math.random() * this.ballRadius * 0.88;
				this._tmp.set( cx + Math.cos( a ) * r, seaLevel + 0.05, cz + Math.sin( a ) * r );
				this._vel.set( ( Math.random() - 0.5 ) * 1.4, 1.1 + Math.random() * 1.2, ( Math.random() - 0.5 ) * 1.4 );
				this.spray.emit( this._tmp, this._vel, 5, 0.035, 0, { spread: 0.9, jitter: 0.35, life: 0.7 } );

			}

			// Emit crisp splash plumes right when each plunging seabird strikes the sea (diveU ~= 0.5)
			for ( let i = 0; i < this._birdsMeta.length; i ++ ) {

				const bm = this._birdsMeta[ i ];
				const raw = ( this.t + bm.diveOffset ) / bm.divePeriod;
				const cycIdx = Math.floor( raw );
				const cycFrac = raw - cycIdx;
				if ( cycFrac >= 0.11 && cycFrac <= 0.16 && bm.lastCycle !== cycIdx ) {

					bm.lastCycle = cycIdx;
					const a = i * 2.39996 + cycIdx;
					const r = 1.6 + ( i % 3 ) * 1.2;
					this._tmp.set( cx + Math.cos( a ) * r, seaLevel + 0.08, cz + Math.sin( a ) * r );
					this._vel.set( 0, 2.8 + Math.random() * 1.2, 0 );
					this.spray.emit( this._tmp, this._vel, 10, 0.045, 0, { spread: 1.1, jitter: 0.35, life: 0.95 } );
					waterRipples.emit( this._tmp.x, this._tmp.z, { strength: 0.72, speed: 3.1, life: 2.3, k: 3.6, foam: 0.35 } );
					if ( camDist < 85 && this.audio?.fishSplash ) this.audio.fishSplash( this._tmp, 0.26 );

				}

			}

			this._foamTimer -= step;
			if ( this._foamTimer <= 0 && this.whaleWater?.push ) {

				this._foamTimer = 2.6;
				this.whaleWater.push( { x: cx, z: cz, r: this.ballRadius * 0.95, age: 0, life: 5.5, kind: 'foam', peak: 0.52 } );

			}

		}

	}

	dispose() {

		this.bufA?.destroy?.();
		this.bufB?.destroy?.();
		this.sardineMesh?.geometry?.dispose?.();
		this.birdsMesh?.geometry?.dispose?.();
		this.sardineMat?.dispose?.();
		this.birdMat?.dispose?.();

	}

}
