import * as THREE from '../engine/index.js';
import { WORLD } from '../world/WorldLayout.js';
import { HOUSE } from '../world/boat/Wheelhouse.js';

const HOUSE_HELM = { x: HOUSE.helmX, z: HOUSE.seatZ };

const EYE = 1.62;
const SWIM_EYE = EYE * 0.1; // eyes above the body's float point while swimming
const RADIUS = 0.3;
const HEIGHT = 1.75;
// water depth (mean level over the feet) where you start swimming / find your feet again
const SWIM_DEPTH = 1.35;
const STAND_DEPTH = 1.1;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler( 0, 0, 0, 'YXZ' );
const _yAxis = new THREE.Vector3( 0, 1, 0 );
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion();
const _wish = new THREE.Vector3();
// walking on the boat
const DECK_RADIUS = 0.24;
const DECK_STEP = 0.36; // highest ledge you step up onto
const HELM_REACH = 0.75; // m from the helm seat to take the wheel

// First-person walker / swimmer / boat captain.
//   walk : capsule on terrain + walkable colliders, wading slows you down
//   swim : floats with the head at the surface; look down + W (or C) to dive, Space to rise
//   deck : aboard, walking in the boat's frame (it moves and rocks under you); E at the helm
//          takes the wheel, E near a pier / the beach steps ashore
//   boat : at the helm, driving; V toggles helm (1st person) / chase (3rd person) camera, E stands up
export class Player {

	constructor( { camera, input, terrain, colliders, query, boat, reef = null, audio = null } ) {

		this.camera = camera;
		this.input = input;
		this.terrain = terrain;
		this.colliders = colliders;
		this.query = query;
		this.boat = boat;
		this.reef = reef;
		this.audio = audio;

		this.mode = 'walk';
		this.camMode = 'third';
		const start = WORLD.start || WORLD.spawn;
		this.position = new THREE.Vector3().copy( start.position );
		// standing on whatever is there (the boardwalk planks), not in it
		this.position.y = Math.max( terrain.heightAt( this.position.x, this.position.z ), colliders ? colliders.groundHeightAt( this.position.x, this.position.z, 50 ) : - Infinity );
		this.velocity = new THREE.Vector3();
		this.yaw = start.yaw;
		this.pitch = - 0.05;
		this.grounded = false;
		this.bob = 0;
		this.stepDist = 0;
		this.waterH = 0;
		this.waterMean = null; // water level low-passed over the passing waves (mode decisions)
		this.wade = 0;
		// eye height easing between modes (critically damped offset from the mode's eye height)
		this.camOff = 0;
		this.camOffV = 0;
		this._camY = null;
		this.floating = true; // swimming at the surface (riding the waves) vs. free under water
		this.climbing = null;
		this.slot = query.allocate( 'player', 1 );
		this.prompt = null;
		this.surface = 'sand';

		// boat cameras
		this.orbitYaw = 0;
		this.orbitPitch = 0.22;
		this.orbitDist = boat?.model.chaseDistance ?? 13;
		this.orbitLookIdle = 0;
		this.helmYaw = 0;
		this.helmPitch = - 0.05;
		this.camPos = new THREE.Vector3();
		this.camTarget = new THREE.Vector3();
		this.camOrbitYaw = 0;
		this.camOrbitPitch = 0;
		this.camOrbitDist = this.orbitDist;
		this.camInit = false;
		this.wasUnder = false;

		// on deck: position and heading in the boat frame (+Z forward, yaw 0 looks forward)
		this.deckPos = new THREE.Vector3();
		this.deckVel = new THREE.Vector3();
		this.deckYaw = 0;
		this.deckGrounded = true;
		this._ashore = null; // cached step-ashore target
		this._ashoreT = 0;
		// set by the fishing game: while a line is out the helm / step ashore prompts give way
		this.busy = false;

	}

	// view direction in world space (for casting); works in every mode
	getViewDir( out ) {

		return out.set( 0, 0, - 1 ).applyQuaternion( this.camera.quaternion );

	}

	// ------------------------------------------------------------------ helpers

	waterHeight() {

		const q = this.query;
		if ( ! q.cpuValid ) return 0;
		if ( this._waterAfterExit ) {

			const k = this.slot * 4;
			const distance = Math.hypot( q.resultInputs[ k ] - this.position.x, q.resultInputs[ k + 1 ] - this.position.z );
			if ( ! Number.isFinite( distance ) || distance > 1 ) return this.waterH;
			this._waterAfterExit = false;

		}
		const h = q.cpu[ this.slot * 4 ];
		return Number.isFinite( h ) ? h : this.waterH || 0;

	}

	groundAt( x, z, maxY ) {

		let g = this.terrain.heightAt( x, z );
		const c = this.colliders.groundHeightAt( x, z, maxY );
		if ( c > g ) g = c;
		if ( this.reef && this.reef.floorHeightAt ) g = Math.max( g, this.reef.floorHeightAt( x, z ) );
		return g;

	}

	canStandAt( point, stepHeight = 0 ) {

		const clear = point.clone();
		this.colliders.resolveCapsule( clear, RADIUS, HEIGHT, stepHeight );
		return clear.distanceToSquared( point ) < 1e-8;

	}

	nearBoat() {

		if ( ! this.boat || this.boat.capsized ) return false;
		const bp = this.boat.toWorld( this.boat.model.boardPoint, _v );
		const d = Math.hypot( bp.x - this.position.x, bp.z - this.position.z );
		const dy = Math.abs( bp.y - this.position.y );
		if ( d >= 4.2 || dy >= 3.2 ) return false;
		const eye = this.position.clone(); eye.y += this.mode === 'swim' ? SWIM_EYE : EYE;
		bp.y += EYE; bp.sub( eye );
		const distance = bp.length();
		return distance < 0.00001 || this.colliders.raycast( eye, bp.divideScalar( distance ), distance ) >= distance - 0.01;

	}

	// ------------------------------------------------------------------ update

	update( dt ) {

		const inp = this.input;
		this.query.setPoint( this.slot, this.position.x, this.position.z );
		this.waterH = this.waterHeight();
		this.waterMean = this.waterMean === null ? this.waterH : this.waterMean + ( this.waterH - this.waterMean ) * ( 1 - Math.exp( - dt / 4 ) );
		this.prompt = null;
		if ( this.boat?.capsized && ( this.mode === 'boat' || this.mode === 'deck' ) ) this.exitBoat( null, 1 );

		if ( this.mode === 'boat' ) {

			this.updateBoat( dt );
			return;

		}

		if ( this.mode === 'deck' ) {

			this.updateDeck( dt );
			return;

		}

		const look = inp.consumeLook( dt, 0.0022 );
		this.yaw -= look.x * 0.0022;
		this.pitch = THREE.MathUtils.clamp( this.pitch - look.y * 0.0022, - 1.5, 1.5 );

		// (not with a line out or a fish in hand: E belongs to the fishing then)
		if ( this.nearBoat() && ! this.busy ) {

			this.prompt = { key: 'E', text: '登船' };
			if ( inp.hit( 'KeyE' ) ) {

				this.boardBoat();
				return;

			}

		}

		const prevMode = this.mode;
		if ( this.climbing ) this.updateLadder( dt );
		else if ( this.mode === 'walk' ) this.updateWalk( dt );
		else this.updateSwim( dt );
		if ( this.mode === 'deck' ) {

			this.updateDeckCamera();
			return;

		}

		// camera. Wading out of your depth, finding your feet again or climbing out on a ladder
		// changes the eye height: ease the view there (critically damped) instead of jumping
		const eye = this.position.clone();
		if ( this.mode === 'walk' ) eye.y += EYE + Math.sin( this.bob ) * 0.035 * ( 1 - 0.6 * this.wade );
		else eye.y += SWIM_EYE;
		if ( this._camY === null || this.camera.position.y !== this._camY ) {

			// something else drove the camera since our last frame (free camera, boat): start fresh
			this.camOff = 0;
			this.camOffV = 0;

		} else if ( this.mode !== prevMode ) {

			this.camOff = this._camY - eye.y;

		}

		const w = 6, e = Math.exp( - w * dt ), j = ( this.camOffV + w * this.camOff ) * dt;
		this.camOff = ( this.camOff + j ) * e;
		this.camOffV = ( this.camOffV - w * j ) * e;
		eye.y += this.camOff;
		this.camera.position.copy( eye );
		this._camY = this.camera.position.y;
		this.camera.quaternion.setFromEuler( _e.set( this.pitch, this.yaw, 0 ) );

	}

	updateWalk( dt ) {

		const inp = this.input;
		_fwd.set( - Math.sin( this.yaw ), 0, - Math.cos( this.yaw ) );
		_right.set( - _fwd.z, 0, _fwd.x );
		const wish = new THREE.Vector3();
		if ( inp.down( 'KeyW' ) ) wish.add( _fwd );
		if ( inp.down( 'KeyS' ) ) wish.sub( _fwd );
		if ( inp.down( 'KeyD' ) ) wish.add( _right );
		if ( inp.down( 'KeyA' ) ) wish.sub( _right );
		if ( wish.lengthSq() > 0 ) wish.normalize();

		const depth = this.waterH - this.position.y; // water depth at the feet
		const wade = THREE.MathUtils.clamp( depth / 1.2, 0, 1 );
		this.wade = wade;
		const sprint = inp.down( 'ShiftLeft' ) || inp.down( 'ShiftRight' );
		const speed = ( sprint ? 6.2 : 3.0 ) * THREE.MathUtils.lerp( 1, 0.42, wade );
		const accel = this.grounded ? 14 : 2.5;
		const k = 1 - Math.exp( - accel * dt );
		this.velocity.x += ( wish.x * speed - this.velocity.x ) * k;
		this.velocity.z += ( wish.z * speed - this.velocity.z ) * k;

		if ( this.grounded && inp.hit( 'Space' ) && depth < 0.9 ) {

			this.velocity.y = 4.6;
			this.grounded = false;

		}

		this.velocity.y -= 9.81 * dt;
		// water drag while wading
		if ( depth > 0 ) this.velocity.multiplyScalar( Math.exp( - dt * depth * 0.8 ) );

		const p = this.position;
		const old = p.clone();
		this.colliders.moveCapsule( p, this.velocity.clone().multiplyScalar( dt ), RADIUS, HEIGHT, 0.4 );
		if ( this.velocity.y > 0 && p.y < old.y + this.velocity.y * dt - 0.00001 ) this.velocity.y = 0;
		let g = this.groundAt( p.x, p.z, p.y + 0.45 );
		if ( g > p.y + 0.00001 && ! this.canStandAt( p.clone().setY( g ), 0.4 ) ) {

			// Treat this riser as a wall while retaining movement along its face.
			p.copy( old ); this.colliders.moveCapsule( p, this.velocity.clone().multiplyScalar( dt ), RADIUS, HEIGHT, 0 );
			g = this.groundAt( p.x, p.z, p.y + 0.00001 );

		}
		if ( p.y <= g ) {

			p.y = g;
			if ( this.velocity.y < 0 ) this.velocity.y = 0;
			this.grounded = true;

		} else {

			this.grounded = p.y - g < 0.06;

		}

		if ( this.landOnBoat( old ) ) return;

		// head bob + footsteps
		const moved = Math.hypot( p.x - old.x, p.z - old.z );
		if ( this.grounded ) {

			this.bob += moved * 2.4;
			this.stepDist += moved;
			const stride = sprint ? 0.9 : 0.62;
			if ( this.stepDist > stride ) {

				this.stepDist = 0;
				this.surface = this.surfaceType( depth );
				if ( this.audio ) this.audio.footstep( this.surface );

			}

		}

		// out of your depth -> swim. Wading in, the body lifts into the floating position at the
		// surface and the view eases down to it (update()); falling in off the pier plunges under
		// and floats back up.
		if ( this.waterMean - p.y > SWIM_DEPTH ) {

			const wadedIn = this.grounded;
			this.mode = 'swim';
			if ( wadedIn ) {

				this.colliders.moveCapsule( p, _v.set( 0, Math.max( 0, this.waterH - SWIM_EYE + 0.1 - p.y ), 0 ), RADIUS, 1.0, 0 );
				this.floating = true;

			}
			this.velocity.y = wadedIn ? 0 : Math.max( this.velocity.y * 0.3, - 2.5 );
			if ( this.audio ) this.audio.splash( wadedIn ? 0.2 : 0.5, p );

		}

	}

	surfaceType( depth ) {

		const p = this.position;
		if ( depth > 0.12 ) return 'water';
		const onWood = this.colliders.groundHeightAt( p.x, p.z, p.y + 0.1 ) > this.terrain.heightAt( p.x, p.z ) + 0.05;
		if ( onWood ) return 'wood';
		const h = this.terrain.heightAt( p.x, p.z );
		if ( h < 0.6 ) return 'wetsand';
		if ( h > 3.6 ) return 'grass';
		return 'sand';

	}

	updateSwim( dt ) {

		const inp = this.input;
		const p = this.position;
		const surfaceY = this.waterH;
		// look-relative movement (diving follows the view)
		_fwd.set( 0, 0, - 1 ).applyEuler( _e.set( this.pitch, this.yaw, 0 ) );
		_right.set( - Math.cos( this.yaw ), 0, Math.sin( this.yaw ) ).negate();
		const wish = new THREE.Vector3();
		if ( inp.down( 'KeyW' ) ) wish.add( _fwd );
		if ( inp.down( 'KeyS' ) ) wish.sub( _fwd );
		if ( inp.down( 'KeyD' ) ) wish.add( _right );
		if ( inp.down( 'KeyA' ) ) wish.sub( _right );
		if ( inp.down( 'Space' ) ) wish.y += 1;
		if ( inp.down( 'KeyC' ) || inp.down( 'ControlLeft' ) ) wish.y -= 1;
		if ( wish.lengthSq() > 0 ) wish.normalize();

		const atSurface = this.floating && p.y > surfaceY - 0.45;
		// at the surface W along a level view keeps you on top; looking down dives
		if ( atSurface && wish.y > - 0.25 && ! inp.down( 'KeyC' ) ) wish.y = Math.max( wish.y, 0 );

		const sprint = inp.down( 'ShiftLeft' ) || inp.down( 'ShiftRight' );
		const speed = sprint ? 2.5 : 1.5;
		const k = 1 - Math.exp( - dt * 3.0 );
		this.velocity.lerp( wish.multiplyScalar( speed ), k );

		// A swimmer at the surface floats with the head riding the waves; one who dives stays where
		// they swim to (neutral buoyancy, nothing pulls them back up) until they swim up to the
		// surface again.
		const eyeTarget = surfaceY - SWIM_EYE + 0.1; // eyes ~10 cm above the water; waves still wash over
		const diving = inp.down( 'KeyC' ) || ( inp.down( 'KeyW' ) && this.pitch < - 0.35 ) || wish.y < - 0.1;
		if ( diving ) this.floating = false;
		else if ( p.y > eyeTarget - 0.15 ) this.floating = true;
		let floatRise = 0;
		if ( this.floating ) {

			floatRise = ( eyeTarget - p.y ) * ( 1 - Math.exp( - dt * 5 ) );
			if ( this.velocity.y > 0 ) this.velocity.y *= 0.5;

		}

		const oldY = p.y;
		const movement = this.velocity.clone().multiplyScalar( dt ); movement.y += floatRise;
		movement.y = Math.min( movement.y, Math.max( 0, surfaceY + 0.05 - p.y ) );
		this.colliders.moveCapsule( p, movement, RADIUS, 1.0, 0 );
		if ( this.velocity.y > 0 && p.y < oldY + this.velocity.y * dt - 0.00001 ) this.velocity.y = 0;
		const g = this.groundAt( p.x, p.z, p.y + 0.3 );
		if ( p.y < g + 0.25 ) this.colliders.moveCapsule( p, _v.set( 0, g + 0.25 - p.y, 0 ), RADIUS, 1.0, 0 );

		// strokes / bubbles
		this.stepDist += this.velocity.length() * dt;
		if ( this.stepDist > 1.3 ) {

			this.stepDist = 0;
			if ( this.audio ) this.audio.swimStroke();

		}

		const under = this.camera.position.y < surfaceY - 0.05;
		if ( under !== this.wasUnder && this.audio ) {

			if ( under ) this.audio.submerge();
			else this.audio.emerge();

		}

		this.wasUnder = under;

		// shallow enough to stand -> walk (update() eases the view up to standing height). The mean
		// level decides, so a passing wave doesn't flip you between swimming and standing.
		if ( this.waterMean - g < STAND_DEPTH && this.canStandAt( p.clone().setY( g ) ) ) {

			this.mode = 'walk';
			p.y = g;
			this.velocity.set( this.velocity.x, 0, this.velocity.z );

		}

		// Each ladder owns its landing; the climb persists above the water's float clamp.
		if ( ! this.busy ) for ( const b of this.colliders.boxes || [] ) {

			if ( b.tag !== 'ladder' || ! b.climbTo || p.y < b.bottom - 0.4 || p.y > b.climbTo.y + 0.2 ) continue;
			if ( Math.hypot( b.center.x - p.x, b.center.z - p.z ) >= 0.85 ) continue;
			this.prompt = { key: 'W / 空格', text: '爬上梯子' };
			if ( inp.down( 'Space' ) || inp.down( 'KeyW' ) ) { this.climbing = b; this.updateLadder( dt ); }
			break;

		}

	}

	updateLadder( dt ) {

		const b = this.climbing, inp = this.input, p = this.position;
		if ( ! b?.climbTo || this.busy || inp.down( 'KeyS' ) || inp.down( 'KeyC' ) || inp.down( 'ControlLeft' ) ) {

			this.climbing = null; this.velocity.set( 0, 0, 0 ); this.floating = p.y >= this.waterH - 0.45;
			if ( p.y > this.waterH + 0.4 ) this.mode = 'walk';
			return;

		}
		this.velocity.set( 0, 0, 0 );
		if ( ! inp.down( 'KeyW' ) && ! inp.down( 'Space' ) ) {

			this.prompt = { key: 'W / 空格', text: '停在梯上 · 按住继续 · S / Ctrl 松开' }; return;

		}
		const k = 1 - Math.exp( - dt * 8 );
		const next = p.clone().set( p.x + ( b.center.x - p.x ) * k, Math.min( b.climbTo.y, p.y + dt * 1.6 ), p.z + ( b.center.z - p.z ) * k );
		this.colliders.moveCapsule( p, next.clone().sub( p ), RADIUS, HEIGHT, 0 );
		if ( p.distanceTo( next ) > 0.001 ) { this.prompt = { key: 'S / Ctrl', text: '梯道受阻 · 松开后重新靠近' }; return; }
		const progress = Math.round( THREE.MathUtils.clamp( ( p.y - b.bottom ) / Math.max( 0.01, b.climbTo.y - b.bottom ), 0, 1 ) * 100 );
		this.prompt = { key: 'W / 空格', text: `攀爬梯子 · ${ progress }% · S / Ctrl 松开` };
		if ( p.y < b.climbTo.y ) return;
		const landing = b.climbTo.clone();
		const approach = p.clone(); this.colliders.moveCapsule( approach, landing.clone().sub( p ), RADIUS, HEIGHT, 0 );
		if ( ! this.canStandAt( landing ) || approach.distanceTo( landing ) > 0.001 || Math.abs( this.groundAt( landing.x, landing.z, landing.y + 0.1 ) - landing.y ) > 0.1 ) {

			this.prompt = { key: 'S / Ctrl', text: '梯口受阻 · 松开后换个位置' }; return;

		}
		p.copy( landing ); this.mode = 'walk'; this.climbing = null; this.grounded = true; this.floating = false;

	}

	// ------------------------------------------------------------------ boat

	// Sweep descending feet in the moving hull's frame; a nearby hull alone is not a landing.
	landOnBoat( old ) {

		const b = this.boat;
		if ( ! b || b.capsized || _v.set( 0, 1, 0 ).applyQuaternion( b.quaternion ).y < 0.65 ) return false;
		const from = old.clone().sub( b.previousPosition || b.position ).applyQuaternion( _qa.copy( b.previousQuaternion || b.quaternion ).invert() );
		const to = this.position.clone().sub( b.position ).applyQuaternion( _qb.copy( b.quaternion ).invert() );
		const drop = from.y - to.y;
		if ( drop <= 0.000001 ) return false;

		const L = b.model.lines;
		let first = Infinity, landing = null;
		for ( const c of b.model.colliders ) {

			if ( ! c.walkable ) continue;
			const top = c.center.y + c.half.y;
			if ( from.y < top - 0.0001 || to.y > top ) continue;
			const t = THREE.MathUtils.clamp( ( from.y - top ) / drop, 0, 1 );
			if ( t >= first ) continue;
			const hit = from.clone().lerp( to, t ).setY( top );
			if ( Math.abs( hit.x - c.center.x ) > c.half.x || Math.abs( hit.z - c.center.z ) > c.half.z ) continue;
			// Foredeck boxes are rectangular; reject their corners outside the curved bow.
			if ( hit.z < L.zAft + L.shell || hit.z > ( b.model.deckForwardLimit ?? 4.0 ) ) continue;
			const half = L.halfBreadth( L.tAtSheerZ( hit.z ), Math.max( top, L.deckY ) ) - L.shell;
			if ( Math.abs( hit.x ) > half ) continue;
			first = t;
			landing = hit;

		}
		if ( ! landing ) return false;
		this.boardBoat( landing );
		return true;

	}

	// step aboard from the pier / beach / water: onto the cockpit sole at the boarding point
	boardBoat( landing = this.boat.model.boardPoint ) {

		const b = this.boat;
		if ( b.capsized ) return;
		this.climbing = null;
		this.mode = 'deck';
		this.deckPos.copy( landing );
		this.deckVel.set( 0, 0, 0 );
		// keep looking where you looked (relative to the boat)
		this.deckYaw = this.yaw - ( b.getYaw() + Math.PI );
		this.deckGrounded = true;
		this._ashore = null;
		this.grounded = true;
		this.wade = 0;
		this.surface = 'wood';
		this.prompt = null;
		this._ashoreT = 0;
		this.velocity.set( 0, 0, 0 );
		this._camY = null;
		this.deckToWorld();

	}

	// sit down at the helm and drive (the old "enter boat")
	takeHelm() {

		if ( this.boat.capsized ) return;
		this.mode = 'boat';
		this.boat.driven = true;
		this.boat.moored = false;
		this.helmYaw = 0;
		this.helmPitch = - 0.05;
		this.orbitYaw = this.boat.getYaw() + Math.PI;
		this.orbitLookIdle = 0;
		this.camInit = false;
		if ( this.audio ) this.audio.engineStart();

	}

	// get up from the helm: stand beside the seat, looking forward
	leaveHelm() {

		const b = this.boat;
		b.driven = false;
		b.cruiseActive = false;
		b.throttle = 0;
		this.mode = 'deck';
		if ( b.model.helmExit ) this.deckPos.copy( b.model.helmExit );
		else this.deckPos.set( HOUSE_HELM.x + 0.45, b.model.lines.deckY, HOUSE_HELM.z - 0.1 );
		this.deckVel.set( 0, 0, 0 );
		this.deckYaw = this.helmYaw;
		this.pitch = this.helmPitch;
		this.deckGrounded = true;
		this._camY = null;
		if ( this.audio ) this.audio.engineStop();
		this.deckToWorld();

	}

	// enterBoat() kept for callers: straight to the helm
	enterBoat() {

		this.boardBoat();
		this.takeHelm();

	}

	// target: a cached exit hint, refreshed in the current hull pose before landing.
	// side: +1 / -1 jumps overboard on the starboard / port side.
	exitBoat( target = null, side = 0 ) {

		const b = this.boat;
		this.climbing = null;
		if ( b.capsized ) side = 1;
		const wasDriving = b.driven || this.mode === 'boat';
		b.driven = false;
		b.cruiseActive = false;
		b.throttle = 0;
		// the exit point closest to something walkable (pier deck / sand)
		const best = side ? null : this.ashoreTarget( target?.ep );

		const dock = ( b.dock || b.model.dock || WORLD.boatDock ).position;
		if ( ! b.capsized && b.position.distanceTo( dock ) < 14 && b.speed < 1.5 ) {

			b.moored = true;
			b.mooring.anchor.set( b.position.x, 0, b.position.z );
			b.mooring.heading = b.getYaw();

		}

		if ( best ) {

			this.position.set( best.out.x, best.g, best.out.z );
			this.mode = 'walk';

		} else {

			// Use a level offset even when the hull is upside down; leave the person at the surface.
			const yaw = b.getYaw();
			const reach = 2.8 * ( b.model.visualScale?.x ?? 1 ) * ( side || Math.sign( target?.ep?.x || 0 ) || 1 );
			const w = new THREE.Vector3( b.position.x + Math.cos( yaw ) * reach, 0, b.position.z - Math.sin( yaw ) * reach );
			// (the boat floats at the water line: the walker's water height is stale while aboard)
			this.waterH = this.waterMean = b.sampleWaterAt( w );
			this.position.set( w.x, this.waterH - 0.2, w.z );
			this.colliders.resolveCapsule( this.position, RADIUS, HEIGHT, 0 );
			this.mode = 'swim';
			this.floating = true;
			this._waterAfterExit = true;
			if ( this.audio ) this.audio.splash( 0.8, this.position );

		}

		this.velocity.set( 0, 0, 0 );
		this.yaw = b.getYaw() + Math.PI;
		this._camY = null;
		if ( this.audio && wasDriving ) this.audio.engineStop();

	}

	rescueToHarbor() {

		const pier = WORLD.pier;
		this.climbing = null;
		this.mode = 'walk';
		const dock = this.boat?.dock || this.boat?.model.dock || WORLD.boatDock;
		this.position.set( pier.x + pier.headWidth / 2 - 1, pier.deckHeight, dock.position.z );
		this.velocity.set( 0, 0, 0 );
		this.deckVel.set( 0, 0, 0 );
		this.deckPos.set( 0, 0, 0 );
		this.yaw = - Math.PI / 2;
		this.pitch = - 0.05;
		this.grounded = this.deckGrounded = this.floating = true;
		this.waterH = 0;
		this.waterMean = null;
		this.wade = this.bob = this.stepDist = this.camOff = this.camOffV = 0;
		this.camInit = false;
		this.wasUnder = false;
		this._camY = this._ashore = null;
		this._ashoreT = 0;
		this._waterAfterExit = true;
		this.busy = false;
		this.prompt = null;
		this.surface = 'wood';
		this.query.setPoint( this.slot, this.position.x, this.position.z );
		this.camera.position.copy( this.position ).add( _v.set( 0, EYE, 0 ) );
		this.camera.quaternion.setFromEuler( _e.set( this.pitch, this.yaw, 0 ) );
		if ( this.audio ) this.audio.engineStop();

	}

	// best walkable spot next to the boat (pier deck / sand / shallows), or null. Looks straight out
	// from the rail at each exit point (square to the hull, a few reaches: the boat swings on its
	// mooring) for ground from a little below the rail up to a pier deck a climb above it.
	ashoreTarget( exitPoint = null ) {

		const b = this.boat;
		const water = this.query.cpuValid ? this.query.cpu[ 0 ] : 0;
		// the boat's starboard (local +x) direction in the world, level
		const sx = _v2.set( 1, 0, 0 ).applyQuaternion( b.quaternion ).setY( 0 ).normalize();
		const rx = sx.x, rz = sx.z;
		let best = null, bestScore = Infinity;
		for ( const ep of b.model.exitPoints ) {

			if ( exitPoint && ep !== exitPoint ) continue;
			const w = b.toWorld( ep, new THREE.Vector3() );
			const sgn = Math.sign( ep.x ) || 1;
			for ( const reach of [ 0.9, 1.4, 2.0 ] ) {

				const out = new THREE.Vector3( w.x + rx * sgn * reach, w.y, w.z + rz * sgn * reach );
				const g = this.groundAt( out.x, out.z, w.y + 2.5 );
				const up = g - w.y;
				if ( up > 1.7 || up < - 1.2 || g < water - 0.3 ) continue;
				// Different hulls reach different parts of the quay; exclude rails and mooring posts.
				const landing = out.clone().setY( g );
				if ( ! this.canStandAt( landing ) ) continue;
				const score = Math.abs( up ) + reach * 0.2;
				if ( score < bestScore ) { bestScore = score; best = { out, g, ep }; }

			}

		}

		return best;

	}

	// ------------------------------------------------------------------ deck

	// camera base orientation on the boat: its heading, with roll and pitch half stabilised
	deckBase( out ) {

		const b = this.boat;
		_qa.setFromAxisAngle( _yAxis, b.getYaw() + Math.PI );
		_qb.copy( b.quaternion ).multiply( _qc.setFromAxisAngle( _yAxis, Math.PI ) );
		return out.slerpQuaternions( _qb, _qa, 0.55 );

	}

	// world position / heading of the player from the deck state (feet)
	deckToWorld() {

		const b = this.boat;
		b.toWorld( this.deckPos, this.position );
		this.yaw = b.getYaw() + Math.PI + this.deckYaw;

	}

	// highest walkable box top under the point (boat frame), not above maxY; the sole otherwise
	deckGroundAt( x, z, maxY ) {

		const L = this.boat.model.lines;
		let g = L.deckY;
		for ( const c of this.boat.model.colliders ) {

			if ( ! c.walkable ) continue;
			if ( Math.abs( x - c.center.x ) > c.half.x || Math.abs( z - c.center.z ) > c.half.z ) continue;
			const top = c.center.y + c.half.y;
			if ( top <= maxY && top > g ) g = top;

		}

		return g;

	}

	updateDeck( dt ) {

		const inp = this.input;
		const b = this.boat;
		const L = b.model.lines;
		const look = inp.consumeLook( dt, 0.0022 );
		this.deckYaw -= look.x * 0.0022;
		this.pitch = THREE.MathUtils.clamp( this.pitch - look.y * 0.0022, - 1.5, 1.5 );

		// movement in the boat frame (camera base looks along +Z at deckYaw 0)
		const sy = Math.sin( this.deckYaw ), cy = Math.cos( this.deckYaw );
		_fwd.set( sy, 0, cy );
		_right.set( - cy, 0, sy );
		_wish.set( 0, 0, 0 );
		if ( inp.down( 'KeyW' ) ) _wish.add( _fwd );
		if ( inp.down( 'KeyS' ) ) _wish.sub( _fwd );
		if ( inp.down( 'KeyD' ) ) _wish.add( _right );
		if ( inp.down( 'KeyA' ) ) _wish.sub( _right );
		if ( _wish.lengthSq() > 0 ) _wish.normalize();
		const speed = ( inp.down( 'ShiftLeft' ) ? 2.6 : 1.6 );
		const k = 1 - Math.exp( - 12 * dt );
		const v = this.deckVel;
		v.x += ( _wish.x * speed - v.x ) * k;
		v.z += ( _wish.z * speed - v.z ) * k;
		if ( this.deckGrounded && inp.hit( 'Space' ) ) {

			v.y = 3.2;
			this.deckGrounded = false;

		}

		v.y -= 9.81 * dt;
		const p = this.deckPos;
		const oldX = p.x, oldZ = p.z;
		const steps = Math.max( 1, Math.ceil( v.length() * dt / ( DECK_RADIUS * 0.5 ) ) );
		for ( let step = 0; step < steps; step ++ ) {

			const prevY = p.y;
			p.addScaledVector( v, dt / steps );
			// Stop the head at the cabin / canopy ceiling instead of pushing the player through a wall.
			if ( v.y > 0 ) for ( const c of b.model.colliders ) {

				const bottom = c.center.y - c.half.y;
				if ( ! c.solid || prevY + HEIGHT > bottom + 0.00001 || p.y + HEIGHT <= bottom ) continue;
				if ( Math.abs( p.x - c.center.x ) >= c.half.x + DECK_RADIUS || Math.abs( p.z - c.center.z ) >= c.half.z + DECK_RADIUS ) continue;
				p.y = bottom - HEIGHT; v.y = 0;

			}

			// walls: push out of the solid boxes you can't step onto (boat frame, axis aligned)
			for ( let iter = 0; iter < 2; iter ++ ) for ( const c of b.model.colliders ) {

				if ( ! c.solid ) continue;
				const top = c.center.y + c.half.y, bot = c.center.y - c.half.y;
				if ( top <= p.y + DECK_STEP || bot >= p.y + HEIGHT - 0.00001 ) continue;
				const ex = c.half.x + DECK_RADIUS, ez = c.half.z + DECK_RADIUS;
				const dx = p.x - c.center.x, dz = p.z - c.center.z;
				if ( Math.abs( dx ) >= ex || Math.abs( dz ) >= ez ) continue;
				const px = ex - Math.abs( dx ), pz = ez - Math.abs( dz );
				if ( px < pz ) { p.x += Math.sign( dx || ( oldX - c.center.x ) || 1 ) * px; v.x = 0; }
				else { p.z += Math.sign( dz || ( oldZ - c.center.z ) || 1 ) * pz; v.z = 0; }

			}

			// stay inside the hull (the bulwarks, plus a margin fore and aft)
			p.z = THREE.MathUtils.clamp( p.z, L.zAft + L.shell + DECK_RADIUS, b.model.deckForwardLimit ?? 4.0 );
			const halfIn = Math.max( 0.15, L.halfBreadth( L.tAtSheerZ( p.z ), Math.max( p.y, L.deckY ) ) - L.shell - DECK_RADIUS );
			p.x = THREE.MathUtils.clamp( p.x, - halfIn, halfIn );

			const g = this.deckGroundAt( p.x, p.z, Math.max( prevY, p.y ) + DECK_STEP );
			if ( p.y <= g ) {

				p.y = g;
				if ( v.y < 0 ) v.y = 0;
				this.deckGrounded = true;

			} else this.deckGrounded = p.y - g < 0.04;

		}

		// footsteps on the deck
		const moved = Math.hypot( p.x - oldX, p.z - oldZ );
		if ( this.deckGrounded ) {

			this.bob += moved * 2.4;
			this.stepDist += moved;
			if ( this.stepDist > 0.6 ) {

				this.stepDist = 0;
				if ( this.audio ) this.audio.footstep( 'wood' );

			}

		}

		this.deckToWorld();

		// prompts: take the helm, or step ashore
		const helm = b.model.helmSeat || HOUSE_HELM;
		const hx = helm.x, hz = helm.z;
		const nearHelm = Math.hypot( p.x - hx, p.z - hz ) < HELM_REACH && ! this.busy;
		this._ashoreT -= dt;
		if ( this._ashoreT <= 0 ) {

			this._ashoreT = 0.25;
			this._ashore = b.speed < 2.5 ? this.ashoreTarget() : null;

		}

		if ( inp.hit( 'KeyK' ) && ! this.busy ) this.onAnchorToggle?.();
		if ( nearHelm ) {

			this.prompt = { key: 'E', text: '掌舵' };
			if ( inp.hit( 'KeyE' ) ) {

				this.takeHelm();
				return;

			}

		} else if ( ! this.busy ) {

			// at the rail: step ashore where there is ground on that side, else jump into the sea
			const ep = this._ashore && this._ashore.ep;
			const atRail = b.model.exitPoints.some( ( e ) => Math.hypot( p.x - e.x, p.z - e.z ) < 1.3 );
			if ( ep && Math.hypot( p.x - ep.x, p.z - ep.z ) < 1.3 ) {

				this.prompt = { key: 'E', text: '上岸' };
				if ( inp.hit( 'KeyE' ) ) {

					this.exitBoat( this._ashore );
					return;

				}

			} else if ( atRail ) {

				this.prompt = { key: 'E', text: '跳下船' };
				if ( inp.hit( 'KeyE' ) ) {

					this.exitBoat( null, Math.sign( p.x ) || 1 );
					return;

				}

			}

		}

		this.updateDeckCamera();

	}

	updateDeckCamera() {

		const b = this.boat, p = this.deckPos;
		// camera: eye above the feet, following the boat's motion
		const eyeL = _v.set( p.x, p.y + EYE + Math.sin( this.bob ) * 0.02, p.z );
		b.toWorld( eyeL, this.camera.position );
		this._camY = this.camera.position.y;
		this.deckBase( _q );
		this.camera.quaternion.copy( _q ).multiply( _qa.setFromEuler( _e.set( this.pitch, this.deckYaw, 0 ) ) );

	}

	setCameraMode( mode ) {

		if ( mode !== 'first' && mode !== 'third' ) return false;
		this.camMode = mode;
		// Controls write their binding before calling this method; always reset the chase position.
		this.camInit = false;
		this.orbitLookIdle = 0;
		return true;

	}

	updateBoat( dt ) {

		const inp = this.input;
		const b = this.boat;
		if ( ! b.driven ) {

			this.leaveHelm();
			return;

		}
		if ( inp.hit( 'KeyV' ) ) this.setCameraMode( this.camMode === 'first' ? 'third' : 'first' );
		if ( inp.hit( 'KeyC' ) && b.setCruise ) {

			const on = b.setCruise( ! b.cruiseActive );
			this.onCruiseChange?.( on );

		}
		if ( inp.hit( 'KeyK' ) ) this.onAnchorToggle?.();
		if ( inp.hit( 'Space' ) ) this.onBoatHorn?.();
		const look = inp.consumeLook( dt, this.camMode === 'third' ? 0.003 : 0.0022 );
		const wheel = inp.consumeWheel();

		if ( inp.hit( 'KeyE' ) ) {

			this.leaveHelm();
			return;

		}

		let throttle = 0;
		if ( inp.down( 'KeyW' ) ) throttle = inp.down( 'ShiftLeft' ) ? 1 : 0.7;
		if ( inp.down( 'KeyS' ) ) throttle = - 0.6;
		let steer = 0;
		if ( inp.down( 'KeyA' ) ) steer += 1;
		if ( inp.down( 'KeyD' ) ) steer -= 1;
		if ( ( throttle !== 0 || steer !== 0 ) && b.cruiseActive ) {

			b.setCruise( false );
			this.onCruiseChange?.( false );

		}
		if ( throttle !== 0 && b.anchored ) {

			b.anchored = false;
			this.onAnchorAutoRaise?.();

		}
		if ( b.cruiseActive ) {

			throttle = b.cruiseThrottle ?? 0.62;
			const err = Math.atan2( Math.sin( b.cruiseHeading - b.getYaw() ), Math.cos( b.cruiseHeading - b.getYaw() ) );
			steer = THREE.MathUtils.clamp( err * 1.4 - ( b.angular?.y || 0 ) * 0.6, - 0.75, 0.75 );

		}
		b.setInput( throttle, steer, dt );
		const tag = b.cruiseActive ? '巡航中 · ' : b.anchored ? '已抛锚 · ' : '';
		this.prompt = { key: 'E', text: `${ tag }离开船舵 · C 巡航 · K ${ b.anchored ? '起锚' : '抛锚' } · 空格 雾笛 · V 视角` };

		// keep the player attached (for audio / queries)
		b.toWorld( b.model.helmEye, this.position );
		this.position.y -= EYE;

		if ( this.camMode === 'first' ) {

			this.helmYaw = THREE.MathUtils.clamp( this.helmYaw - look.x * 0.0022, - 2.2, 2.2 );
			this.helmPitch = THREE.MathUtils.clamp( this.helmPitch - look.y * 0.0022, - 1.2, 1.0 );
			const eye = b.toWorld( b.model.helmEye, new THREE.Vector3() );
			this.camera.position.copy( eye );
			// head partially stabilises against roll and pitch (feels natural, less nausea)
			const boatQ = b.quaternion;
			const yawOnly = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), b.getYaw() + Math.PI );
			const base = new THREE.Quaternion().slerpQuaternions( boatQ.clone().multiply( new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), Math.PI ) ), yawOnly, 0.55 );
			const local = new THREE.Quaternion().setFromEuler( _e.set( this.helmPitch, this.helmYaw, 0 ) );
			this.camera.quaternion.copy( base ).multiply( local );

		} else {

			this.orbitYaw -= look.x * 0.003;
			this.orbitPitch = THREE.MathUtils.clamp( this.orbitPitch + look.y * 0.003, - 0.05, 1.2 );
			const minDist = Math.max( 6, ( b.model.chaseDistance ?? 13 ) * 0.45 );
			this.orbitDist = THREE.MathUtils.clamp( this.orbitDist * ( 1 + wheel * 0.08 ), minDist, 40 );
			// Give manual looking on either axis time to settle before following the heading.
			this.orbitLookIdle = look.x !== 0 || look.y !== 0 ? 0 : this.orbitLookIdle + dt;
			if ( b.speed > 2 && this.orbitLookIdle > 1.5 ) {

				const behind = b.getYaw() + Math.PI;
				let d = behind - this.orbitYaw;
				d = Math.atan2( Math.sin( d ), Math.cos( d ) );
				this.orbitYaw += d * ( 1 - Math.exp( - dt * 0.8 ) );

			}

			const target = b.toWorld( new THREE.Vector3( 0, 1.4, 0 ), new THREE.Vector3() );
			if ( ! this.camInit ) {

				this.camTarget.copy( target );
				this.camOrbitYaw = this.orbitYaw;
				this.camOrbitPitch = this.orbitPitch;
				this.camOrbitDist = this.orbitDist;
				this.camInit = true;

			}

			// Follow an arc around the boat. A straight position lerp can cut through
			// the target during a fast turn, making lookAt flip as it crosses overhead.
			const k = 1 - Math.exp( - dt * 6 );
			const yawDelta = this.orbitYaw - this.camOrbitYaw;
			const yawStep = Math.atan2( Math.sin( yawDelta ), Math.cos( yawDelta ) ) * k;
			const pitchStep = ( this.orbitPitch - this.camOrbitPitch ) * k;
			// A slow frame must not release a large accumulated camera-follow turn at once.
			const turn = Math.hypot( yawStep, pitchStep ), maxTurn = Math.PI / 9;
			const turnScale = turn > maxTurn ? maxTurn / turn : 1;
			this.camOrbitYaw += yawStep * turnScale;
			this.camOrbitPitch += pitchStep * turnScale;
			this.camOrbitDist += ( this.orbitDist - this.camOrbitDist ) * k;
			this.camTarget.lerp( target, k );
			this.camPos.set(
				Math.sin( this.camOrbitYaw ) * Math.cos( this.camOrbitPitch ),
				Math.sin( this.camOrbitPitch ),
				Math.cos( this.camOrbitYaw ) * Math.cos( this.camOrbitPitch )
			).multiplyScalar( this.camOrbitDist ).add( this.camTarget );
			// Pull the chase camera in before it pierces solid geometry (pier, hull,
			// island cliffs) rather than clipping through; keep a small near-plane margin.
			const toCam = _v.copy( this.camPos ).sub( this.camTarget );
			const camLen = toCam.length();
			if ( camLen > 1e-4 ) {

				toCam.divideScalar( camLen );
				const hit = this.colliders.raycast( this.camTarget, toCam, camLen );
				// hit ~ 0 means the target itself is embedded; keep the orbit instead of collapsing.
				if ( hit > 0.3 && hit < camLen ) this.camPos.copy( this.camTarget ).addScaledVector( toCam, hit - 0.3 );

			}
			this.camPos.y = Math.max( this.camPos.y, this.waterH + 0.7, this.terrain.heightAt( this.camPos.x, this.camPos.z ) + 0.4 );
			this.camera.position.copy( this.camPos );
			this.camera.lookAt( this.camTarget );

		}

	}

}
