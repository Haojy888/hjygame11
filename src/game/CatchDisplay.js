import { Euler, Matrix4, Quaternion, Vector3 } from '../engine/index.js';
import { FishProps } from '../world/fish/FishProps.js';
import { SPECIES } from '../world/fish/FishSpecies.js';
import { FISH, ALL_FISH_IDS, fishLengthCm } from './FishTable.js';

// Real fish (the world's fish models and wet skin, world/fish/FishProps) for the game:
//  - the live hooked fish fighting underwater, tail-walking and breaching above the waves
//  - the fish you just landed, swinging out of the sea on the end of the line
//  - fish on ice at the buyer's stall (static)
// One props batch built at startup (one pipeline compile): a live flared-fin slot per catchable
// species, parked far below the world until it is shown, plus the stall's fish.
const PARK = new Vector3( 0, - 2000, 0 );
// model frame (nose +z, back +y, left flank +x) -> hanging from a hook through the gills: nose up,
// left flank toward +z, back toward +x (FishProps' 'gill' pose)
const GILL = new Matrix4().makeBasis( new Vector3( 0, 0, 1 ), new Vector3( 1, 0, 0 ), new Vector3( 0, 1, 0 ) );
// swimming / leaping combat frame: identity (nose +z, dorsal +y, left flank +x)
const SWIM = new Matrix4();
// lying on its side, nose toward +x ('side')
const SIDE = new Matrix4().makeBasis( new Vector3( 0, 1, 0 ), new Vector3( 0, 0, 1 ), new Vector3( 1, 0, 0 ) );
const _m = new Matrix4(), _f = new Matrix4(), _q = new Quaternion(), _e = new Euler( 0, 0, 0, 'YXZ' );
const _p = new Vector3(), _s = new Vector3(), _a = new Vector3();

const BILLFISH = new Set( [ 'blueMarlin', 'swordfish', 'sailfish' ] );
function mouthAnchor( species ) {

	// Hook sits in the corner of the mouth: behind the spear tip on billfish, at the lips on other fish.
	return BILLFISH.has( species ) ? [ 0, - 0.02, 0.34 ] : [ 0, - 0.01, 0.45 ];

}

// body length (m) for a weight: the species' length-weight relation (FishTable.fishLengthCm), so the
// fish on the line is the size the catch card reports
export function fishLength( species, kg ) {

	return fishLengthCm( species, kg ) / 100;

}

export class CatchDisplay {

	constructor( { scene, stall = [] } ) {

		const fp = this.props = new FishProps();
		this.slot = {};
		let i = 0;
		_f.makeTranslation( PARK.x, PARK.y, PARK.z );
		for ( const id of ALL_FISH_IDS ) {

			const model = FISH[ id ].model;
			fp.add( 'live', model, _f, 'gill', 0.3, { anchor: FishProps.gillAnchor( model ), cloudy: 0.04, wet: 1 } );
			this.slot[ id ] = i ++;

		}

		// stall fish: { species, frame (Matrix4, world), L, pose ('side' | 'sideFlip') }
		for ( const s of stall ) fp.add( 'whole', FISH[ s.species ].model, s.frame, s.pose || 'side', s.L, { cloudy: 0.5, wet: 0.7 } );
		for ( const s of stall.filter( ( x ) => x.ice ) ) fp.add( 'ice', null, s.ice, 'flat', 0.5, { seed: 0.3, flags: 0 } );
		this.mesh = fp.build();
		this.mesh.name = 'GameFish';
		scene.add( this.mesh );
		this.shown = null;
		this.mode = null; // 'fighting' | 'landing'
		this.t = 0;
		this.lastWorldPos = new Vector3();

	}

	// Render the live hooked fish thrashing underwater or breaching skyward at the end of the line.
	// mouth: world position where the fishing line meets the fish's jaw.
	showFighting( species, kg, { mouth, heading = 0, fight = null, waterY = 0, bank = 0 } = {}, dt = 0 ) {

		const i = this.slot[ species ];
		if ( i === undefined || ! mouth ) return;
		if ( this.shown !== species ) this.hide();
		this.shown = species;
		this.mode = 'fighting';
		this.t += Math.max( 0, dt || 0 );
		// Keep tiny fish slightly readable on open waves while keeping trophies true to real length
		const L = Math.max( 0.32, fishLength( species, kg ) );
		const phase = fight?.breachPhase || 'none';
		const bt = fight?.breachT || 0;
		const surge = fight?.surge || 0;
		const headShake = fight?.headShake || 0;
		const kind = fight?.breachKind || 'leap';

		let noseUp = - 0.14 - 0.22 * surge; // normally bores downward into the sea
		let roll = Math.max( - 0.65, Math.min( 0.65, bank ) );
		let curl = Math.sin( this.t * ( 10 + surge * 8 ) ) * ( 0.42 + surge * 0.48 );
		let sag = 0;
		let jaw = 0.28 + 0.38 * surge;

		if ( phase === 'telegraph' ) {

			// Charging straight up toward the surface right before bursting into the air
			noseUp = 0.35 + bt * 0.58;
			curl = Math.sin( this.t * 20 ) * 0.75;
			jaw = 0.55;

		} else if ( phase === 'airborne' ) {

			// Parabolic leap: skyward at launch, arcing over the crest, plunging nose-first back in
			const arcPitch = ( 0.5 - bt ) * 1.95;
			noseUp = kind === 'tailwalk' ? Math.max( - 0.55, 0.65 - bt * 1.15 ) : arcPitch;
			const shakeFreq = kind === 'tailwalk' ? 25 : 21;
			curl = Math.sin( this.t * shakeFreq ) * ( 0.95 + 0.3 * headShake );
			roll = Math.sin( this.t * 12 + bt * 4 ) * ( kind === 'surface_roll' ? 1.15 : 0.72 );
			sag = - 0.16 * Math.sin( bt * Math.PI );
			jaw = 0.85;

		} else if ( phase === 'splashdown' ) {

			// Diving sharply beneath the whitewater foam after crashing down
			noseUp = - 0.78 * ( 1 - bt * 0.55 );
			curl = Math.sin( this.t * 17 ) * 0.85 * ( 1 - bt * 0.4 );
			jaw = 0.45;

		} else if ( fight && fight.distance < 3.5 ) {

			// Tired near the boat: rolling slightly on its flank as it gets brought to the net
			const tired = 1 - ( fight.stamina ?? 0.5 );
			noseUp = 0.12 + 0.18 * tired;
			roll += Math.sin( this.t * 5 ) * 0.38 * tired;

		}

		// Right-handed YXZ: negative X rotation pitches local +Z snout UP toward +Y.
		_e.set( - noseUp, heading, roll, 'YXZ' );
		_q.setFromEuler( _e );
		_f.makeRotationFromQuaternion( _q ).setPosition( mouth );
		this.lastWorldPos.copy( mouth );
		this.place( i, _f, SWIM, L, mouthAnchor( species ), curl, sag, jaw );

	}

	// hang `species` from `mouth` (world point: the end of the line), facing the camera
	show( species, kg, mouth, faceYaw, dt ) {

		const i = this.slot[ species ];
		if ( i === undefined ) return;
		if ( this.shown !== species ) this.hide();
		this.shown = species;
		this.mode = 'landing';
		this.t += dt;
		const model = FISH[ species ].model;
		const L = fishLength( species, kg );
		// struggling: the body curls side to side, the jaw works, the whole fish swings on the line
		const flap = Math.sin( this.t * 11 ) * 0.9 * Math.exp( - this.t * 0.5 );
		const swing = Math.sin( this.t * 2.6 ) * 0.25 * Math.exp( - this.t * 0.4 );
		_q.setFromAxisAngle( _a.set( 0, 1, 0 ), faceYaw + swing );
		_f.makeRotationFromQuaternion( _q ).setPosition( mouth );
		this.lastWorldPos.copy( mouth );
		this.place( i, _f, GILL, L, FishProps.gillAnchor( model ), flap, 0, 0.4 + 0.4 * Math.max( 0, Math.sin( this.t * 7 ) ) );

	}

	hide() {

		if ( this.shown === null ) return;
		_f.makeTranslation( PARK.x, PARK.y, PARK.z );
		this.place( this.slot[ this.shown ], _f, GILL, 0.3, [ 0, 0, 0 ], 0, 0, 0 );
		this.shown = null;
		this.mode = null;
		this.t = 0;

	}

	// write instance i of the props batch (same math as FishProps.add with no bend on the anchor)
	place( i, frame, pose, L, anchor, curl, sag, jaw ) {

		const fp = this.props;
		_m.multiplyMatrices( frame, pose );
		_m.decompose( _p, _q, _s );
		_p.sub( _a.set( anchor[ 0 ], anchor[ 1 ], anchor[ 2 ] ).multiplyScalar( L ).applyQuaternion( _q ) );
		const D = fp.batch.data, o = i * 16;
		D[ o ] = _p.x; D[ o + 1 ] = _p.y; D[ o + 2 ] = _p.z; D[ o + 3 ] = L;
		D[ o + 4 ] = _q.x; D[ o + 5 ] = _q.y; D[ o + 6 ] = _q.z; D[ o + 7 ] = _q.w;
		D[ o + 9 ] = curl; D[ o + 10 ] = sag; D[ o + 11 ] = jaw;
		fp.pos[ i * 4 ] = _p.x; fp.pos[ i * 4 + 1 ] = _p.y; fp.pos[ i * 4 + 2 ] = _p.z; fp.pos[ i * 4 + 3 ] = L;
		fp.batch.upload();

	}

}

export { SPECIES, SIDE, SWIM, mouthAnchor };
