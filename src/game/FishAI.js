import { FISH } from './FishTable.js';
import { pickSpecies, rollWeight, fishingConditions } from './Bites.js';

// GTA-style 3-layer Fish Behavior AI:
//   1. Perception  — smoothly integrates bait/habitat/time/weather/tide attractiveness and boat/line disturbance
//   2. Decision    — state machine with hysteresis thresholds, per-edge cooldowns, and 0.3–0.8 s reaction latency
//   3. Action      — outputs pure `intent` (approach, orbit, nibbleForce, bobberDip/Shift, ripple, fleeSpeed)
//                    consumed by FishingRod, FishSchools (3D swimming fish), audio, and HUD cues.
export const FISH_AI_STATES = [ 'patrol', 'curious', 'inspect', 'nibble', 'bite', 'fight', 'flee' ];

export const FISH_AI_LABELS = {
	patrol: '鱼群巡游中',
	curious: '鱼影靠近试探',
	inspect: '绕饵观察中',
	nibble: '轻口试探',
	bite: '黑漂咬钩！',
	fight: '上钩搏斗中',
	flee: '受惊逃离',
};

const clamp = ( v, lo, hi ) => Math.max( lo, Math.min( hi, v ) );

export function computeAttractiveness( { habitat = null, hour = 12, context = null, depth = 3 } = {} ) {

	let rich = 0;
	if ( habitat ) for ( const k in habitat ) rich += habitat[ k ] || 0;
	if ( rich < 0.05 ) return 0;

	const cond = fishingConditions( context ? { ...context, hour, habitat } : null );
	const light = hour > 5.5 && hour < 19.5 ? 1.0 : 0.86;
	const tideBoost = context?.tideTrend === 'rising' ? 1.12
		: cond.tideState === 'high' ? 1.08
			: cond.tideState === 'low' ? 1.04 : 1.0;
	// Faster delayMul from specialized bait / weather / hotspot => stronger attraction
	const baitWeatherBoost = clamp( 1 / Math.max( 0.5, cond.delayMul || 1 ), 0.72, 1.85 );
	const depthFit = depth >= 0.45 ? 1.0 : clamp( depth / 0.45, 0.25, 1.0 );
	const base = clamp( Math.min( rich, 1.6 ) / 1.15, 0.38, 1.35 );
	return clamp( base * light * tideBoost * baitWeatherBoost * depthFit, 0.08, 1.8 );

}

export class FishAI {

	constructor( { habitat, hour = 12, context = null, depth = 3, rng = Math.random } = {} ) {

		this.rng = rng;
		this.habitat = habitat;
		this.hour = hour;
		this.context = context;
		this.depth = depth;

		this.aiState = 'patrol';
		this.stateTime = 0;
		this.totalTime = 0;

		// Layer 1: Perception
		this.awareness = 0;
		this.suspicion = 0;
		this.attractiveness = computeAttractiveness( { habitat, hour, context, depth } );
		this.settleTimer = 0.45 + rng() * 0.45; // initial splash settling delay

		// Layer 2: Decision (hysteresis + reaction latency + edge cooldowns)
		this.transitionCooldown = 0.35;
		this.pending = null; // { to, remaining, total }
		this.species = null;
		this.kg = 0;
		this.wariness = 0.35; // 0..1 (bigger / rarer / legendary fish hesitate longer)
		this.approachDist = 5.5; // virtual fish distance to bobber (m)
		this.orbitAngle = rng() * Math.PI * 2;
		this.orbitDir = rng() < 0.5 ? 1 : - 1;
		this.targetNibbles = 2;
		this.nibblesDone = 0;
		this.nibbleDuration = 0.55;
		this.inspectHold = 0.9;
		this.takeWindow = 2.0;
		this.takeElapsed = 0;
		this.fleeDuration = 2.4;

		// Layer 3: Action / Intent output
		this.intent = {
			state: 'patrol',
			approach: 0,
			orbitAngle: this.orbitAngle,
			orbitRadius: 5.5,
			nibbleForce: 0,
			fleeSpeed: 0,
			bobberDip: 0,
			bobberShiftX: 0,
			bobberShiftZ: 0,
			ripple: 0,
			alertLevel: 0,
			label: FISH_AI_LABELS.patrol,
		};

	}

	// Compatibility phase mapping for HUD / Game.js legacy checks
	get phase() {

		if ( this.aiState === 'bite' ) return 'take';
		if ( this.aiState === 'nibble' ) return 'nibble';
		if ( this.aiState === 'flee' ) return 'flee';
		if ( this.aiState === 'fight' ) return 'fight';
		return 'wait';

	}

	// Remaining seconds in bite window (or nominal countdown) for inspection
	get t() {

		if ( this.aiState === 'bite' ) return Math.max( 0, this.takeWindow - this.takeElapsed );
		if ( this.aiState === 'nibble' ) return Math.max( 0, this.nibbleDuration - this.stateTime );
		return Math.max( 0, this.pending?.remaining ?? 1 );

	}

	_latency( min = 0.32, max = 0.78 ) {

		return min + ( max - min ) * ( 0.35 + 0.65 * this.rng() );

	}

	_queueTransition( to, latency = null ) {

		if ( this.aiState === to || this.transitionCooldown > 0 ) return;
		if ( this.pending && this.pending.to === to ) return;
		const d = latency ?? this._latency( 0.30, 0.78 );
		this.pending = { to, remaining: d, total: d };

	}

	_enterState( next, events = null ) {

		const prev = this.aiState;
		this.aiState = next;
		this.stateTime = 0;
		this.pending = null;
		this.transitionCooldown = next === 'flee' ? 0.5 : 0.32 + this.rng() * 0.25;

		if ( next === 'patrol' ) {

			this.species = null;
			this.kg = 0;
			this.approachDist = 5.0 + this.rng() * 2.5;
			this.nibblesDone = 0;
			this.takeElapsed = 0;

		} else if ( next === 'curious' ) {

			if ( ! this.species ) {

				const sp = pickSpecies( this.habitat, this.hour, this.rng, this.context );
				if ( ! sp ) {

					this.aiState = 'patrol';
					return;

				}
				this.species = sp;
				this.kg = rollWeight( sp, this.rng, this.context );
				const spec = FISH[ sp ];
				this.wariness = clamp( ( spec.fight || 0.4 ) * 0.65 + ( spec.legendary ? 0.3 : ( 1 - ( spec.rarity || 0.5 ) ) * 0.25 ), 0.15, 0.95 );
				this.targetNibbles = 1 + Math.floor( this.rng() * ( spec.legendary ? 3 : 2.6 ) + this.wariness * 0.8 );
				this.targetNibbles = clamp( this.targetNibbles, 1, 4 );
				this.nibblesDone = 0;

			}
			this.approachDist = Math.max( 2.8, Math.min( 5.5, this.approachDist ) );
			if ( events ) events.approached = true;

		} else if ( next === 'inspect' ) {

			this.inspectHold = ( prev === 'nibble' ? 0.50 : 0.68 ) + this.wariness * 0.75 + this.rng() * 0.45;
			this.approachDist = Math.min( this.approachDist, 1.35 );

		} else if ( next === 'nibble' ) {

			this.nibbleDuration = 0.42 + this.rng() * 0.34;
			this.nibblesDone ++;
			this.approachDist = 0.25;
			if ( events ) events.nibble = true;

		} else if ( next === 'bite' ) {

			const spec = FISH[ this.species ] || { fight: 0.4 };
			this.takeWindow = Math.max( 1.35, 2.45 - spec.fight * 0.5 );
			this.takeElapsed = 0;
			this.approachDist = 0;
			if ( events ) events.bite = true;

		} else if ( next === 'flee' ) {

			this.fleeDuration = 1.9 + this.rng() * 1.4;
			this.awareness = 0;
			this.nibblesDone = 0;
			if ( events ) events.fled = true;

		} else if ( next === 'fight' ) {

			this.transitionCooldown = 0;

		}

	}

	// Layer 1: Perception — smooth attention & suspicion integration
	perceive( dt, env = {} ) {

		if ( env.habitat ) this.habitat = env.habitat;
		if ( Number.isFinite( env.hour ) ) this.hour = env.hour;
		if ( env.context ) this.context = env.context;
		if ( Number.isFinite( env.depth ) ) this.depth = env.depth;

		this.attractiveness = computeAttractiveness( {
			habitat: this.habitat,
			hour: this.hour,
			context: this.context,
			depth: this.depth,
		} );

		if ( this.settleTimer > 0 ) this.settleTimer = Math.max( 0, this.settleTimer - dt );

		const boatNoise = clamp( env.boatNoise || 0, 0, 1 );
		const windChop = clamp( ( env.windSpeed || 7 ) / 25, 0, 1 );
		const disturbance = clamp( boatNoise * 0.85 + windChop * 0.08, 0, 1 );

		// Awareness builds smoothly at a rate scaled by attractiveness (faster in rich / baited spots, slower when noisy)
		if ( this.aiState === 'flee' ) {

			this.awareness = Math.max( 0, this.awareness - dt * 1.2 );

		} else if ( this.settleTimer <= 0 ) {

			const target = this.attractiveness <= 0 ? 0 : clamp( this.attractiveness * 0.85 * ( 1 - 0.65 * disturbance ), 0, 1 );
			const riseRate = 0.16 + this.attractiveness * 0.14;
			const fallRate = 0.28 + disturbance * 0.5;
			const k = target >= this.awareness ? riseRate : fallRate;
			this.awareness = clamp( this.awareness + ( target - this.awareness ) * ( 1 - Math.exp( - dt * k ) ), 0, 1 );

		}

		// Suspicion rises with nearby engine roar / disturbance and decays smoothly in quiet water
		if ( disturbance > 0.25 ) {

			this.suspicion = clamp( this.suspicion + ( disturbance - 0.22 ) * dt * ( 0.45 + this.wariness * 0.45 ), 0, 1 );

		} else {

			this.suspicion = Math.max( 0, this.suspicion - dt * ( this.aiState === 'flee' ? 0.42 : 0.16 ) );

		}

	}

	// Layer 2: Decision — hysteresis + reaction latency + probabilistic probe/commit loop
	decide( dt, events ) {

		this.stateTime += dt;
		if ( this.transitionCooldown > 0 ) this.transitionCooldown = Math.max( 0, this.transitionCooldown - dt );

		// Advance pending reaction-latency transition
		if ( this.pending ) {

			this.pending.remaining -= dt;
			if ( this.pending.remaining <= 0 ) {

				const next = this.pending.to;
				this.pending = null;
				this._enterState( next, events );
				return;

			}

		}

		switch ( this.aiState ) {

			case 'patrol': {

				if ( this.settleTimer > 0 || this.attractiveness <= 0 ) break;
				// Hysteresis entry threshold into curious
				if ( this.awareness >= 0.26 && this.suspicion < 0.55 ) {

					this._queueTransition( 'curious', this._latency( 0.32, 0.72 ) );

				}
				break;

			}
			case 'curious': {

				const speed = ( 0.95 + this.attractiveness * 0.45 ) * ( 1 - this.suspicion * 0.45 );
				this.approachDist = Math.max( 1.25, this.approachDist - speed * dt );
				if ( this.suspicion >= 0.72 ) {

					this._enterState( 'flee', events );
					break;

				}
				// Hysteresis exit threshold is lower (0.14 < 0.26) to prevent chatter
				if ( this.awareness < 0.14 ) {

					this._queueTransition( 'patrol', this._latency( 0.35, 0.65 ) );
					break;

				}
				if ( this.approachDist <= 1.65 && this.awareness >= 0.44 ) {

					this._queueTransition( 'inspect', this._latency( 0.32, 0.75 ) );

				}
				break;

			}
			case 'inspect': {

				this.orbitAngle += this.orbitDir * dt * ( 1.05 + ( 1 - this.wariness ) * 0.5 );
				this.approachDist += ( ( 0.85 + this.wariness * 0.45 ) - this.approachDist ) * ( 1 - Math.exp( - dt * 2.5 ) );
				if ( this.suspicion >= 0.68 ) {

					this._enterState( 'flee', events );
					break;

				}
				if ( this.awareness < 0.22 && this.stateTime > 1.5 ) {

					this._queueTransition( 'curious', this._latency( 0.35, 0.6 ) );
					break;

				}
				if ( this.stateTime >= this.inspectHold && this.awareness >= 0.52 ) {

					// Either probe (nibble) or commit to full bite once enough probes completed
					if ( this.nibblesDone >= this.targetNibbles ) {

						this._queueTransition( 'bite', this._latency( 0.30, 0.55 ) );

					} else {

						this._queueTransition( 'nibble', this._latency( 0.30, 0.62 ) );

					}

				}
				break;

			}
			case 'nibble': {

				this.orbitAngle += this.orbitDir * dt * 2.2;
				if ( this.suspicion >= 0.78 ) {

					this._enterState( 'flee', events );
					break;

				}
				if ( this.stateTime >= this.nibbleDuration ) {

					if ( this.nibblesDone >= this.targetNibbles && this.rng() < ( 0.72 - this.wariness * 0.22 ) ) {

						this._queueTransition( 'bite', this._latency( 0.28, 0.52 ) );

					} else {

						// Real hesitation: step back to inspect between nibbles
						this._enterState( 'inspect', events );

					}

				}
				break;

			}
			case 'bite': {

				this.takeElapsed += dt;
				if ( this.takeElapsed >= this.takeWindow ) {

					events.escaped = true;
					this._enterState( 'flee', events );

				}
				break;

			}
			case 'flee': {

				this.approachDist += 4.2 * dt;
				if ( this.stateTime >= this.fleeDuration ) {

					this._enterState( 'patrol', events );

				}
				break;

			}
			case 'fight':
				break;

		}

	}

	// Layer 3: Action / Intent — pure motion/physics intentions for bobber, fish school, and HUD
	computeIntent( dt ) {

		const I = this.intent;
		I.state = this.aiState;
		I.label = FISH_AI_LABELS[ this.aiState ] || '';
		I.orbitAngle = this.orbitAngle;
		I.orbitRadius = this.approachDist;
		I.approach = clamp( 1 - this.approachDist / 5.5, 0, 1 );
		I.alertLevel = clamp( this.aiState === 'flee' ? 1 : Math.max( this.awareness, this.suspicion ), 0, 1 );
		I.nibbleForce = 0;
		I.fleeSpeed = 0;
		I.ripple = 0;

		let dipT = 0, shiftX = 0, shiftZ = 0;
		if ( this.aiState === 'inspect' ) {

			// Subtle water draw & tiny lateral float sway as the fish circles beneath
			dipT = 0.04 + 0.04 * Math.sin( this.stateTime * 4.5 );
			shiftX = Math.cos( this.orbitAngle ) * 0.03;
			shiftZ = Math.sin( this.orbitAngle ) * 0.03;
			I.ripple = 0.22;

		} else if ( this.aiState === 'nibble' ) {

			const p = clamp( this.stateTime / Math.max( 0.1, this.nibbleDuration ), 0, 1 );
			const env = Math.sin( p * Math.PI );
			const doubleTap = 0.72 + 0.28 * Math.sin( p * Math.PI * 3 );
			I.nibbleForce = clamp( env * doubleTap, 0, 1 );
			dipT = 0.46 * I.nibbleForce;
			shiftX = Math.cos( this.orbitAngle ) * 0.08 * I.nibbleForce;
			shiftZ = Math.sin( this.orbitAngle ) * 0.08 * I.nibbleForce;
			I.ripple = 0.55 * env;

		} else if ( this.aiState === 'bite' ) {

			dipT = 1.4;
			shiftX = Math.cos( this.orbitAngle ) * 0.16;
			shiftZ = Math.sin( this.orbitAngle ) * 0.16;
			I.nibbleForce = 1;
			I.ripple = 1;

		} else if ( this.aiState === 'flee' ) {

			const fade = Math.max( 0, 1 - this.stateTime / 0.8 );
			I.fleeSpeed = fade;
			dipT = 0.15 * fade;
			I.ripple = 0.7 * fade;

		}

		const k = 1 - Math.exp( - dt * 14 );
		I.bobberDip += ( dipT - I.bobberDip ) * k;
		I.bobberShiftX += ( shiftX - I.bobberShiftX ) * k;
		I.bobberShiftZ += ( shiftZ - I.bobberShiftZ ) * k;
		return I;

	}

	update( dt, env = {} ) {

		const step = Number.isFinite( dt ) ? clamp( dt, 0, 0.1 ) : 0;
		this.totalTime += step;
		const events = { approached: false, nibble: false, bite: false, fled: false, escaped: false };
		if ( step > 0 ) {

			this.perceive( step, env );
			this.decide( step, events );
			this.computeIntent( step );

		}
		return events;

	}

	// Player clicked LMB too early before the full bite
	onEarlyStrike() {

		if ( this.aiState === 'bite' || this.aiState === 'fight' ) return { outcome: 'valid', message: null };
		if ( this.aiState === 'patrol' || this.aiState === 'flee' ) return { outcome: 'none', message: null };

		this.pending = null;
		if ( this.aiState === 'nibble' ) {

			this.suspicion = clamp( this.suspicion + 0.44, 0, 1 );
			if ( this.suspicion >= 0.78 ) {

				this._enterState( 'flee' );
				return { outcome: 'fled', message: '提竿太早！受惊的鱼甩尾逃走了' };

			}
			this._enterState( 'inspect' );
			return { outcome: 'spooked', message: '还没黑漂 · 鱼受惊退后了半步，耐心等浮漂彻底沉下！' };

		}

		// curious or inspect
		this.suspicion = clamp( this.suspicion + 0.58, 0, 1 );
		if ( this.suspicion >= 0.68 ) {

			this._enterState( 'flee' );
			return { outcome: 'fled', message: '惊动了正在试探鱼饵的鱼，它迅速游远了' };

		}
		return { outcome: 'spooked', message: '鱼还在观望试探，先稳住鱼竿别急着抽线' };

	}

	commitFight() {

		if ( this.aiState !== 'bite' ) return false;
		this._enterState( 'fight' );
		return true;

	}

}
