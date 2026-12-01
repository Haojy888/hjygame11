import { Group, Mesh, Vector3, Matrix4, Quaternion } from '../engine/index.js';
import { SkinnedModel } from '../engine/render/Skinning.js';
import { loadGLB } from '../engine/loaders/GLTF.js';
import { prepare, mergePrepared, cylinder, sphere, roundedBox, box, rod, mat4 } from '../world/boat/GeoKit.js';
import { createPropMaterial, PAT } from './GameMaterials.js';
import { NPC_NAV_NODES, nearestNavNode, findNavPath, getNpcRoutine, getNpcDialogue } from './NpcRoutine.js';

const _X = new Vector3( 1, 0, 0 );
const _Y = new Vector3( 0, 1, 0 );
const _Z = new Vector3( 0, 0, 1 );
const _mRot = new Matrix4();
const _qInv = new Quaternion();
const _qTmp = new Quaternion();
const _qAdd = new Quaternion();

function wrapAngle( a ) {

	return Math.atan2( Math.sin( a ), Math.cos( a ) );

}

function wrapHourDiff( a, b ) {

	const d = ( ( a - b ) % 24 + 24 ) % 24;
	return d > 12 ? d - 24 : d;

}

// Synthesize Rocketbox bipedal locomotion & activity clips directly from the model's
// evaluated relaxed idle pose (`idle_neutral_01` at t=0), matching PlayerAvatar.js's
// local bone-axis math so skinning, shadows, and cross-fade blending stay seamless.
export function addNpcClips( model ) {

	if ( ! model?.local || ! model?.world || ! model?.gltf?.nodes || ! model?.clips ) return model;
	const base = model.local.map( ( node ) => ( { t: [ ...node.t ], r: [ ...node.r ], s: [ ...node.s ] } ) );
	const axesX = [];
	const axesY = [];
	const axesZ = [];
	for ( let i = 0; i < model.gltf.nodes.length; i ++ ) {

		_mRot.extractRotation( _mRot.fromArray( model.world, i * 16 ) );
		_qInv.setFromRotationMatrix( _mRot ).invert();
		axesX.push( _X.clone().applyQuaternion( _qInv ) );
		axesY.push( _Y.clone().applyQuaternion( _qInv ) );
		axesZ.push( _Z.clone().applyQuaternion( _qInv ) );

	}

	const make = ( name, duration, frames, eulerFn ) => {

		const times = Float32Array.from( { length: frames }, ( _, frame ) => frame * duration / ( frames - 1 ) );
		const channels = [];
		for ( let i = 0; i < base.length; i ++ ) {

			const node = model.gltf.nodes[ i ], pose = base[ i ];
			for ( const [ path, value ] of [ [ 'translation', pose.t ], [ 'scale', pose.s ] ] ) {

				channels.push( { node: i, path, times: new Float32Array( [ 0 ] ), values: Float32Array.from( value ) } );

			}
			const values = new Float32Array( frames * 4 );
			for ( let frame = 0; frame < frames; frame ++ ) {

				const phase = frame / ( frames - 1 ) * Math.PI * 2;
				const ang = eulerFn( node.name || '', phase );
				_qTmp.fromArray( pose.r );
				if ( typeof ang === 'number' ) {

					if ( ang !== 0 ) _qTmp.multiply( _qAdd.setFromAxisAngle( axesX[ i ], ang ) );

				} else if ( ang ) {

					if ( ang.x ) _qTmp.multiply( _qAdd.setFromAxisAngle( axesX[ i ], ang.x ) );
					if ( ang.y ) _qTmp.multiply( _qAdd.setFromAxisAngle( axesY[ i ], ang.y ) );
					if ( ang.z ) _qTmp.multiply( _qAdd.setFromAxisAngle( axesZ[ i ], ang.z ) );

				}
				_qTmp.normalize().toArray( values, frame * 4 );

			}
			channels.push( { node: i, path: 'rotation', times, values } );

		}
		model.clips.set( name, { name, duration, channels } );

	};

	// Relaxed pedestrian walk cycle
	make( 'npc_walk', 0.95, 17, ( name, phase ) => {

		const swing = Math.sin( phase + ( name.includes( ' R ' ) ? Math.PI : 0 ) );
		if ( name.endsWith( ' Thigh' ) ) return swing * 0.40;
		if ( name.endsWith( ' Calf' ) ) return Math.max( 0, - swing ) * 0.62;
		if ( name.endsWith( ' UpperArm' ) ) return - swing * 0.26;
		if ( name.endsWith( ' Forearm' ) ) return - 0.12 - Math.max( 0, swing ) * 0.12;
		if ( name === 'Bip01 Spine1' ) return { x: 0.04, y: Math.sin( phase ) * 0.05 };
		return 0;

	} );

	// Brisk walk when hurrying back to shelter in rain / storm
	make( 'npc_brisk', 0.68, 17, ( name, phase ) => {

		const swing = Math.sin( phase + ( name.includes( ' R ' ) ? Math.PI : 0 ) );
		if ( name.endsWith( ' Thigh' ) ) return swing * 0.50;
		if ( name.endsWith( ' Calf' ) ) return Math.max( 0, - swing ) * 0.72;
		if ( name.endsWith( ' UpperArm' ) ) return - swing * 0.36;
		if ( name.endsWith( ' Forearm' ) ) return - 0.28 - Math.max( 0, swing ) * 0.14;
		if ( name === 'Bip01 Spine1' ) return { x: 0.11, y: Math.sin( phase ) * 0.06 };
		return 0;

	} );

	// Inspecting pier moorings, ice chest, or tackle shelves
	make( 'npc_inspect', 2.8, 13, ( name, phase ) => {

		const s = Math.sin( phase );
		const s2 = Math.sin( phase * 0.5 );
		if ( name === 'Bip01 Spine1' ) return { x: 0.14 + s * 0.03, y: s * 0.06 };
		if ( name === 'Bip01 Head' ) return { x: 0.12, y: s * 0.24 };
		if ( name === 'Bip01 R UpperArm' ) return { x: - 0.32 - s2 * 0.10, z: 0.06 };
		if ( name === 'Bip01 R Forearm' ) return { x: - 0.42 + s * 0.08 };
		if ( name === 'Bip01 L UpperArm' ) return { x: - 0.14 };
		if ( name === 'Bip01 L Forearm' ) return { x: - 0.22 };
		return 0;

	} );

	// Dockside / beach sunset rest & slow look out to sea
	make( 'npc_smoke_rest', 3.6, 13, ( name, phase ) => {

		const s = Math.sin( phase );
		const lift = Math.max( 0, s ) ** 2;
		if ( name === 'Bip01 Spine1' ) return { x: - 0.03 + s * 0.02, y: Math.cos( phase ) * 0.05 };
		if ( name === 'Bip01 Head' ) return { x: - 0.04, y: Math.sin( phase ) * 0.18 };
		if ( name === 'Bip01 R UpperArm' ) return { x: - 0.18 - lift * 0.42, z: - 0.06 * lift };
		if ( name === 'Bip01 R Forearm' ) return { x: - 0.24 - lift * 0.78 };
		if ( name === 'Bip01 L UpperArm' ) return { x: - 0.08, z: - 0.05 };
		if ( name === 'Bip01 L Forearm' ) return { x: - 0.14 };
		return 0;

	} );

	return model;

}

// A trader the player talks to (E within `radius`). Supports GTA-style multi-location daily
// routines: walks along verified village/pier/beach waypoints using synthesized Rocketbox
// skeletal walk/brisk/inspect/rest clips + all 7 baked clips, pauses to chat when talking,
// snaps cleanly on clock-slider jumps, and rotates non-repeating dialogue pools.
export class Vendor {

	constructor( { id = null, name, kind = 'buyer', position, yaw = 0, radius = 2.6, greeting = '', idle = '', material = null, look = {}, character = null, stall = null } ) {

		this.id = id;
		this.name = name;
		this.kind = kind; // 'buyer' (fish stand) | 'shop' (upgrades)
		this.greeting = greeting;
		this.idle = idle;
		this.radius = radius;
		this.position = position.clone();
		this.homePosition = position.clone();
		this.yaw = yaw;
		this.baseYaw = yaw;
		this.stall = stall;
		this._targetPos = position.clone();
		this._targetYaw = yaw;
		this.routine = null;
		this.path = []; // array of Vector3 world waypoints when walking between landmarks
		this.walking = false;
		this.atStall = true;
		this._lastHour = null;
		this._stepAcc = 0;
		this._dialogueSeed = 0;
		this.group = new Group();
		this.group.name = 'Vendor:' + name;
		this.group.position.copy( position );
		this.group.rotation.y = yaw;
		this.model = new Group();
		this.group.add( this.model );
		this.material = material || createPropMaterial( 'vendor' );
		this.figure = new Mesh( buildFigure( look ), this.material );
		this.figure.castShadow = true;
		this.model.add( this.figure );
		this._t = Math.random() * 10;
		this._yawOff = 0;
		this._animTimer = 6 + Math.random() * 6;
		this._activeIdle = null;
		this._activeTalk = null;
		this._greetCooldown = 0;
		this.character = null;
		this._headProp = null;
		this._headVec = new Vector3();
		this.talking = false;
		this._near = false;
		this._collider = stall?.colliders?.addCylinder
			? stall.colliders.addCylinder( position.x, position.z, 0.32, position.y, position.y + 1.8, { solid: kind === 'elder', occludes: false, tag: 'npc' } )
			: null;
		if ( character ) {

			// Hide blocky procedural stand-in while real Rocketbox GLB loads; reveal only if all retries fail.
			this.figure.visible = false;
			this.ready = this._loadCharacterWithRetry( character.url, character );

		}

	}

	async _loadCharacterWithRetry( url, opts, maxAttempts = 3 ) {

		for ( let attempt = 1; attempt <= maxAttempts; attempt ++ ) {

			try {

				await this.loadCharacter( url, opts );
				return true;

			} catch ( e ) {

				if ( attempt < maxAttempts ) {

					await new Promise( ( r ) => setTimeout( r, attempt === 1 ? 1200 : 3000 ) );

				} else {

					console.warn( 'Vendor: character failed to load after retries', e );
					if ( this.figure ) this.figure.visible = true;
					return false;

				}

			}

		}

	}

	// clips: { idle, talk, greet } clip names in the GLB; optional outfit tint & bone-tracked fisherman hat
	async loadCharacter( url, { idle = 'idle_neutral_01', talk = 'gestic_talk_relaxed_01', greet = 'wave_01', listen = null, outfit = null, hat = false } = {} ) {

		const matOpts = outfit ? {
			materials: () => ( {
				// Shift clothing/hair palette for distinct islanders while keeping warm skin tones natural
				surface: /* wgsl */`
	{
		let skinMask = smoothstep( 0.08, 0.22, s.albedo.r - s.albedo.b ) * smoothstep( 0.12, 0.45, s.albedo.r );
		let clothTint = vec3f( ${ outfit[ 0 ].toFixed( 3 ) }, ${ outfit[ 1 ].toFixed( 3 ) }, ${ outfit[ 2 ].toFixed( 3 ) } );
		let luma = dot( s.albedo, vec3f( 0.299, 0.587, 0.114 ) );
		let recolored = mix( clothTint * ( 0.45 + luma * 1.15 ), s.albedo * vec3f( 0.96, 0.94, 0.92 ), skinMask );
		s.albedo = mix( s.albedo, recolored, 0.85 );
	}
`,
			} ),
		} : {};
		const model = await SkinnedModel.create( await loadGLB( url ), matOpts );
		// on land, never under water: no caustics / wave lookups in their shaders
		for ( const m of model.materials ) m.underwaterLighting = 'lite';
		this.clips = { idle, talk, greet, listen };
		this._activeIdle = idle;
		this._activeTalk = talk;
		model.play( idle, { fade: 0.01, from: 0 } );
		// pose right away at t=0 so synthesized locomotion/activity clips derive from the exact idle pose
		model.update( 0 );
		addNpcClips( model );
		// restart at a random idle phase so islanders don't breathe in lockstep
		model.play( idle, { fade: 0.01, from: Math.random() * model.clipDuration( idle ) } );
		model.update( 0 );
		// one-shot clips (the wave) hand back to the active walk / idle / talk loop
		model.onClipEnd = () => {

			const next = this.walking
				? ( this.routine?.walkClip || 'npc_walk' )
				: this.talking ? ( this._activeTalk || talk ) : ( this._activeIdle || idle );
			model.play( model.clipDuration( next ) > 0 ? next : idle, { fade: 0.45 } );

		};
		if ( hat ) {

			const hatMesh = new Mesh( buildCaptainHat(), this.material );
			hatMesh.name = 'VendorHat:' + ( this.id || this.name );
			hatMesh.castShadow = true;
			model.group.add( hatMesh );
			this._headProp = hatMesh;
			this._syncHeadProp( model );

		}
		this.character = model;
		this.setModel( model.group );

	}

	_syncHeadProp( model ) {

		if ( ! this._headProp || ! model?.nodeWorld ) return;
		const head = model.nodeWorld( 'Bip01 Head', this._headVec );
		if ( head ) {

			this._headProp.position.set( head.x, head.y + 0.145, head.z + 0.01 );

		}

	}

	setModel( obj ) {

		this.model.clear();
		this.model.add( obj );
		this.figure = obj;

	}

	inRange( p ) {

		const nearPos = Math.hypot( p.x - this.position.x, p.z - this.position.z ) < this.radius && Math.abs( p.y - this.position.y ) < 2.5;
		if ( nearPos || ! this.homePosition || this.atStall === false ) return nearPos;
		return Math.hypot( p.x - this.homePosition.x, p.z - this.homePosition.z ) < this.radius && Math.abs( p.y - this.homePosition.y ) < 2.5;

	}

	nearEmptyStall( p ) {

		if ( this.atStall !== false || ! this.homePosition ) return false;
		return Math.hypot( p.x - this.homePosition.x, p.z - this.homePosition.z ) < this.radius + 0.6 && Math.abs( p.y - this.homePosition.y ) < 2.5;

	}

	_groundY( x, z ) {

		const terrain = this.stall?.terrain;
		const colliders = this.stall?.colliders;
		const ty = terrain ? terrain.heightAt( x, z ) : ( this.homePosition?.y ?? 0 );
		const cy = colliders?.groundHeightAt ? colliders.groundHeightAt( x, z, Math.max( ty, 0 ) + 4 ) : - Infinity;
		return Number.isFinite( cy ) && cy > ty ? cy : ty;

	}

	_nodeWorldPos( nodeId, routine = null ) {

		const node = NPC_NAV_NODES[ nodeId ];
		if ( node?.atStall && this.stall ) {

			const [ lx, ly, lz ] = routine?.localOffset || [ 0, 0, 0 ];
			const c = Math.cos( this.stall.yaw ), sn = Math.sin( this.stall.yaw );
			const wx = this.stall.x + lx * c + lz * sn;
			const wz = this.stall.z - lx * sn + lz * c;
			const wy = this.stall.fixedY !== undefined
				? this.stall.fixedY
				: this._groundY( wx, wz ) + ly;
			return new Vector3( wx, wy, wz );

		}
		if ( node ) {

			const [ ox, oz ] = routine?.standOffset || [ 0, 0 ];
			const wx = node.x + ox, wz = node.z + oz;
			return new Vector3( wx, this._groundY( wx, wz ), wz );

		}
		return this.homePosition ? this.homePosition.clone() : this.position.clone();

	}

	_targetYawFor( r ) {

		if ( r.atStall && this.stall ) return this.stall.yaw + ( r.yawDelta || 0 );
		return Number.isFinite( r.yaw ) ? r.yaw : this.baseYaw;

	}

	_syncCollider() {

		if ( ! this._collider || ! this.stall?.colliders?.updateCylinder ) return;
		this._collider.solid = ! this.atStall || this.kind === 'elder';
		this.stall.colliders.updateCylinder( this._collider, this.position.x, this.position.z, this.position.y, this.position.y + 1.8 );

	}

	applyRoutine( env, forceSnap = false ) {

		if ( ! this.id ) return null;
		const r = getNpcRoutine( this.id, env );
		if ( ! r ) return null;
		const hour = Number.isFinite( env?.hour ) ? env.hour : null;
		const first = this.routine === null;
		const jumped = hour !== null && this._lastHour !== null && Math.abs( wrapHourDiff( hour, this._lastHour ) ) > 0.75;
		if ( hour !== null ) this._lastHour = hour;
		const changed = first || this.routine.phase !== r.phase;
		this.routine = r;
		if ( ! changed && ! forceSnap ) return r;

		const dest = this._nodeWorldPos( r.node, r );
		const destYaw = this._targetYawFor( r );
		this._targetPos.copy( dest );
		this._targetYaw = destYaw;
		this._animTimer = 0;

		const shouldSnap = forceSnap || jumped || ( first && ! r.atStall );
		if ( shouldSnap ) {

			this.position.copy( dest );
			this.group.position.copy( dest );
			this.yaw = destYaw;
			this.group.rotation.y = destYaw;
			this.path = [];
			this.walking = false;
			this.atStall = !! r.atStall;
			this._syncCollider();
			return r;

		}

		// Transition smoothly: stall-to-stall glides locally; cross-island routes walk node-by-node
		const dist = Math.hypot( dest.x - this.position.x, dest.z - this.position.z );
		if ( dist <= 2.5 ) {

			this.path = [];
			this.walking = false;
			this.atStall = !! r.atStall;
			this._syncCollider();
			return r;

		}

		const fromNode = nearestNavNode( this.position.x, this.position.z, this.id );
		const ids = findNavPath( fromNode, r.node, this.id );
		const waypoints = [];
		for ( let i = 0; i < ids.length; i ++ ) {

			const wp = i === ids.length - 1 ? dest.clone() : this._nodeWorldPos( ids[ i ], null );
			if ( i === 0 && Math.hypot( wp.x - this.position.x, wp.z - this.position.z ) < 1.2 && ids.length > 1 ) continue;
			waypoints.push( wp );

		}
		this.path = waypoints;
		this.walking = waypoints.length > 0;
		this.atStall = false;
		return r;

	}

	getDialogue( ctx = {} ) {

		if ( ! this.id ) return null;
		const seed = ctx.seed !== undefined ? ctx.seed : ( this._dialogueSeed ++ );
		return getNpcDialogue( this.id, { walking: this.walking, ...ctx, seed } );

	}

	_pickClip( pool, fallback, current ) {

		const c = this.character;
		if ( ! c ) return fallback;
		const valid = Array.isArray( pool ) ? pool.filter( ( name ) => c.clipDuration( name ) > 0 ) : [];
		if ( ! valid.length ) return fallback;
		if ( valid.length === 1 ) return valid[ 0 ];
		const others = valid.filter( ( name ) => name !== current );
		const list = others.length ? others : valid;
		return list[ Math.floor( Math.random() * list.length ) ];

	}

	// Pedestrian update: schedule transitions, waypoint walking, skeletal animation blending,
	// player-facing head/body turn, and subtle nearby footsteps.
	update( dt, lookAt = null, env = null, audio = null ) {

		this._t += dt;
		if ( this._greetCooldown > 0 ) this._greetCooldown = Math.max( 0, this._greetCooldown - dt );
		if ( env && this.id ) this.applyRoutine( env );

		if ( this.path.length && ! this.talking ) {

			// Walking along verified world waypoints
			const wp = this.path[ 0 ];
			const dx = wp.x - this.position.x, dz = wp.z - this.position.z;
			const dist = Math.hypot( dx, dz );
			const speed = this.routine?.walkSpeed || 1.3;
			if ( dist <= 0.35 ) {

				this.position.copy( wp );
				this.path.shift();
				if ( this.path.length === 0 ) {

					this.walking = false;
					this.atStall = !! this.routine?.atStall;

				}

			} else {

				const step = Math.min( dist, speed * dt );
				this.position.x += ( dx / dist ) * step;
				this.position.z += ( dz / dist ) * step;
				this.position.y = this.atStall && this.stall?.fixedY !== undefined
					? this.stall.fixedY
					: this._groundY( this.position.x, this.position.z );
				const moveYaw = Math.atan2( dx, dz );
				this.yaw += wrapAngle( moveYaw - this.yaw ) * ( 1 - Math.exp( - dt * 6.5 ) );
				this.walking = true;
				this._stepAcc += step;
				if ( this._stepAcc >= 0.72 ) {

					this._stepAcc = 0;
					if ( audio?.footstep && lookAt && Math.hypot( lookAt.x - this.position.x, lookAt.z - this.position.z ) < 12 ) {

						audio.footstep( this.position.y > 1.7 ? 'wood' : 'sand', 0.25 );

					}

				}

			}
			this.group.position.copy( this.position );
			this.group.rotation.y = this.yaw;
			this._syncCollider();

		} else if ( this._targetPos && this.position && ! this.path.length ) {

			// Smoothly settle into local stall / landmark pose
			const kPos = 1 - Math.exp( - dt * 2.4 );
			this.position.lerp( this._targetPos, kPos );
			this.group.position.copy( this.position );
			this.yaw += wrapAngle( this._targetYaw - this.yaw ) * kPos;
			this.group.rotation.y = this.yaw;
			this._syncCollider();

		}

		let want = 0;
		if ( lookAt && ( ! this.walking || this.talking ) ) {

			const dx = lookAt.x - this.position.x, dz = lookAt.z - this.position.z;
			if ( dx * dx + dz * dz < 64 ) {

				want = wrapAngle( Math.atan2( dx, dz ) - this.yaw );
				want = Math.max( - 1.15, Math.min( 1.15, want ) );

			}

		}

		this._yawOff += ( want - this._yawOff ) * ( 1 - Math.exp( - dt * 3.0 ) );
		const f = this.figure;
		if ( this.character ) {

			const c = this.character, K = this.clips;
			const d2 = lookAt ? ( lookAt.x - this.position.x ) ** 2 + ( lookAt.z - this.position.z ) ** 2 : Infinity;
			// animate only when within visible range (60 m when stationary, 90 m while walking across village/pier)
			const maxD2 = this.walking ? 8100 : 3600;
			if ( d2 > maxD2 ) {

				c.hold();
				return;

			}

			const near = d2 < ( this.radius + 3 ) ** 2;
			if ( near && ! this._near && K.greet && ! this.talking && ! this.walking && this._greetCooldown <= 0 ) {

				c.play( K.greet, { fade: 0.35, loop: false } );
				this._greetCooldown = 25;

			}
			this._near = near;
			const busy = c.current === K.greet && ! this.walking;
			if ( ! busy ) {

				this._animTimer -= dt;
				if ( this.walking && ! this.talking ) {

					const walkClip = this.routine?.walkClip && c.clipDuration( this.routine.walkClip ) > 0
						? this.routine.walkClip
						: ( c.clipDuration( 'npc_walk' ) > 0 ? 'npc_walk' : K.idle );
					if ( c.current !== walkClip ) c.play( walkClip, { fade: 0.28 } );
					const active = c.layers?.find?.( ( l ) => l.target === 1 );
					if ( active ) active.speed = Math.max( 0.75, Math.min( 1.45, ( this.routine?.walkSpeed || 1.3 ) / 1.3 ) );

				} else if ( this.talking ) {

					if ( ! this._activeTalk || this._animTimer <= 0 || c.current === this._activeIdle || c.current === 'npc_walk' || c.current === 'npc_brisk' ) {

						this._activeTalk = this._pickClip( this.routine?.talkClips, K.talk, this._activeTalk );
						this._animTimer = 5 + Math.random() * 4;

					}
					if ( c.current !== this._activeTalk ) c.play( this._activeTalk, { fade: 0.45 } );
					const active = c.layers?.find?.( ( l ) => l.target === 1 );
					if ( active ) active.speed = 1;

				} else {

					if ( ! this._activeIdle || this._animTimer <= 0 || c.current === this._activeTalk || c.current === 'npc_walk' || c.current === 'npc_brisk' ) {

						this._activeIdle = this._pickClip( this.routine?.idleClips, K.idle, this._activeIdle );
						this._animTimer = 7 + Math.random() * 7;

					}
					if ( c.current !== this._activeIdle ) c.play( this._activeIdle, { fade: 0.65 } );
					const active = c.layers?.find?.( ( l ) => l.target === 1 );
					if ( active ) active.speed = 1;

				}

			}

			f.rotation.y = this._yawOff;
			c.update( dt );
			this._syncHeadProp( c );
			return;

		}

		// Stand-in procedural figure sway (bob slightly faster while walking)
		const walkBob = this.walking ? Math.abs( Math.sin( this._t * 6.5 ) ) * 0.04 : 0;
		f.position.y = walkBob;
		f.rotation.y = this._yawOff + Math.sin( this._t * 0.37 ) * 0.05;
		f.rotation.z = this.walking ? Math.sin( this._t * 6.5 ) * 0.04 : Math.sin( this._t * 0.23 ) * 0.02;
		f.scale.y = 1 + Math.sin( this._t * 1.6 ) * 0.006;

	}

}

// Stand-in figure (~1.72 m, facing local +Z): a weathered islander in a hat, apron and boots.
// look: { shirt, trousers, apron, hat, hair, skin, beard } colours to tell the traders apart.
function buildFigure( look = {} ) {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const SKIN = { color: look.skin ?? 0x9a6a4a, rough: 0.55, pattern: PAT.skin };
	const SHIRT = { color: look.shirt ?? 0x5d7a8c, rough: 0.9, pattern: PAT.cloth };
	const TROUSERS = { color: look.trousers ?? 0x3f4a3c, rough: 0.9, pattern: PAT.cloth };
	const APRON = { color: look.apron ?? 0xd8b24a, rough: 0.45 };
	const BOOTS = { color: 0xe8e2d0, rough: 0.5 };
	const HAT = { color: look.hat ?? 0xc9a86a, rough: 0.9, pattern: PAT.cloth };
	const HAIR = { color: look.hair ?? 0xb8b2a6, rough: 0.9 };
	const V = ( x, y, z ) => new Vector3( x, y, z );
	// legs and white rubber boots
	for ( const s of [ - 1, 1 ] ) {

		add( cylinder( 0.075, 0.068, 0.36, 10 ), { ...BOOTS, matrix: mat4( s * 0.1, 0.18, 0.01 ) } );
		add( cylinder( 0.068, 0.06, 0.08, 10 ), { ...BOOTS, matrix: mat4( s * 0.1, 0.04, 0.05, 0, 0, 0, 1, 1, 1.5 ) } );
		add( cylinder( 0.085, 0.072, 0.48, 10 ), { ...TROUSERS, matrix: mat4( s * 0.1, 0.6, 0 ) } );

	}

	// torso: a little barrel-chested, a slight stoop
	add( roundedBox( 0.38, 0.52, 0.24, 0.08, 3 ), { ...SHIRT, matrix: mat4( 0, 1.1, - 0.01, 0.06 ) } );
	add( roundedBox( 0.36, 0.14, 0.22, 0.06, 2 ), { ...TROUSERS, matrix: mat4( 0, 0.86, 0 ) } );
	// apron with bib and straps
	add( box( 0.34, 0.62, 0.012 ), { ...APRON, matrix: mat4( 0, 0.86, 0.125, 0.05 ) } );
	add( box( 0.24, 0.24, 0.012 ), { ...APRON, matrix: mat4( 0, 1.2, 0.132, 0.08 ) } );
	for ( const s of [ - 1, 1 ] ) add( rod( V( s * 0.1, 1.3, 0.13 ), V( s * 0.12, 1.36, - 0.1 ), 0.012, 4 ), APRON );
	// arms: sleeves rolled up, forearms resting forward
	for ( const s of [ - 1, 1 ] ) {

		add( rod( V( s * 0.22, 1.3, 0 ), V( s * 0.25, 1.02, 0.05 ), 0.055, 8, 0.05 ), SHIRT );
		add( rod( V( s * 0.25, 1.02, 0.05 ), V( s * 0.2, 0.92, 0.27 ), 0.045, 8, 0.04 ), SKIN );
		add( sphere( 0.045, 8, 6 ), { ...SKIN, matrix: mat4( s * 0.19, 0.9, 0.31 ) } );

	}

	// neck, head, ears, nose, grey hair and beard stubble
	add( cylinder( 0.055, 0.06, 0.1, 10 ), { ...SKIN, matrix: mat4( 0, 1.41, 0.01 ) } );
	add( sphere( 0.108, 14, 10 ), { ...SKIN, matrix: mat4( 0, 1.55, 0.02, 0, 0, 0, 1, 1.12, 1.02 ) } );
	add( sphere( 0.02, 6, 5 ), { ...SKIN, matrix: mat4( 0, 1.54, 0.13, 0, 0, 0, 1, 1.4, 1 ) } );
	for ( const s of [ - 1, 1 ] ) add( sphere( 0.025, 6, 5 ), { ...SKIN, matrix: mat4( s * 0.105, 1.55, 0.0, 0, 0, 0, 0.5, 1, 1 ) } );
	add( sphere( 0.112, 12, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.3 ), { ...HAIR, matrix: mat4( 0, 1.55, 0.03 ) } );
	for ( const s of [ - 1, 1 ] ) add( sphere( 0.012, 6, 4 ), { color: 0x1a1512, rough: 0.2, matrix: mat4( s * 0.04, 1.58, 0.115 ) } );
	// straw hat
	add( cylinder( 0.1, 0.115, 0.1, 16 ), { ...HAT, matrix: mat4( 0, 1.7, 0.01 ) } );
	add( cylinder( 0.26, 0.25, 0.015, 24 ), { ...HAT, matrix: mat4( 0, 1.655, 0.01, - 0.05 ) } );
	add( cylinder( 0.118, 0.118, 0.025, 16 ), { color: 0x6b3a2a, rough: 0.8, matrix: mat4( 0, 1.67, 0.01 ) } );
	return mergePrepared( P );

}

// Weathered yellow oilskin Sou'wester fisherman's hat attached to Otto's Bip01 Head bone.
export function buildCaptainHat() {

	const P = [];
	const add = ( g, o ) => P.push( prepare( g, o ) );
	const OILSKIN = { color: 0xd9a830, rough: 0.52, pattern: PAT.cloth };
	const BAND = { color: 0x1e354a, rough: 0.72, pattern: PAT.cloth };
	// Rounded crown + sloping rear rain brim (classic North Atlantic Sou'wester)
	add( cylinder( 0.095, 0.118, 0.105, 16 ), { ...OILSKIN, matrix: mat4( 0, 0.052, - 0.005 ) } );
	add( sphere( 0.096, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5 ), { ...OILSKIN, matrix: mat4( 0, 0.098, - 0.005, 0, 0, 0, 1, 0.45, 1 ) } );
	add( cylinder( 0.215, 0.228, 0.016, 20 ), { ...OILSKIN, matrix: mat4( 0, 0.008, - 0.028, 0.14, 0, 0, 0.96, 1, 1.18 ) } );
	add( cylinder( 0.121, 0.121, 0.024, 16 ), { ...BAND, matrix: mat4( 0, 0.024, - 0.005 ) } );
	return mergePrepared( P );

}
