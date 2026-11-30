import { FISH } from './FishTable.js';

// Species-specific aerial breach / tail-walk & depth profiles.
// Billfish, tarpon, mahi and needlefish launch dramatically above the waves and thrash their heads
// mid-air ("洗鳃"); reef/deep bottom-dwellers mostly bore downward and occasionally roll at the surface.
const BREACH_PROFILES = {
	sailfish: { chance: 0.92, height: 2.6, duration: 1.32, kind: 'tailwalk', cruiseDepth: 0.85, label: '旗鱼跃水尾行' },
	blueMarlin: { chance: 0.88, height: 2.8, duration: 1.38, kind: 'tailwalk', cruiseDepth: 1.25, label: '蓝枪鱼冲天洗鳃' },
	swordfish: { chance: 0.78, height: 2.35, duration: 1.25, kind: 'leap', cruiseDepth: 1.75, label: '深海剑鱼破浪跃空' },
	tarpon: { chance: 0.90, height: 2.25, duration: 1.24, kind: 'tailwalk', cruiseDepth: 0.85, label: '大海鲢银龙洗鳃' },
	mahi: { chance: 0.82, height: 1.75, duration: 1.08, kind: 'leap', cruiseDepth: 0.8, label: '鬼头刀凌空翻跃' },
	barracuda: { chance: 0.65, height: 1.55, duration: 0.98, kind: 'leap', cruiseDepth: 0.9, label: '大魣鱼破水突跃' },
	needlefish: { chance: 0.72, height: 1.15, duration: 0.86, kind: 'tailwalk', cruiseDepth: 0.45, label: '鳄针鱼贴水连跃' },
	tuna: { chance: 0.42, height: 1.2, duration: 0.95, kind: 'leap', cruiseDepth: 1.75, label: '金枪鱼破浪冲跃' },
	jack: { chance: 0.36, height: 0.95, duration: 0.85, kind: 'surface_roll', cruiseDepth: 1.05, label: '大西洋鲹拍尾炸水' },
	yellowtail: { chance: 0.30, height: 0.8, duration: 0.8, kind: 'surface_roll', cruiseDepth: 1.0, label: '黄尾笛鲷水表翻跃' },
	mullet: { chance: 0.45, height: 0.85, duration: 0.78, kind: 'leap', cruiseDepth: 0.55, label: '条纹鲻鱼跃水翻花' },
};
const DEFAULT_BREACH = { chance: 0.16, height: 0.55, duration: 0.72, kind: 'surface_roll', cruiseDepth: 1.35, label: '水表翻身炸水' };

export function breachProfile( species ) {

	return BREACH_PROFILES[ species ] || DEFAULT_BREACH;

}

// Line-tension fight with 3D depth kinematics and aerial breach / head-shake ("跃水洗鳃") mechanics.
// Hold LMB to reel: the line shortens and the tension climbs; release LMB ("松手压竿") to ease off
// during surges and aerial head-shakes ("bowing to the fish"). Cleanly bowing through a breach tires
// the fish substantially on splashdown; mashing reel mid-air spikes tension toward snapping.
//
//   const g = new CatchMinigame( { species, kg, lineKg, reelSpeed, distance, rng } )
//   g.update( dt, reeling ) -> 'fighting' | 'caught' | 'snapped' | 'escaped'
//   g.tension (0..1+, 1 = breaking point), g.distance (m), g.stamina (0..1), g.surge (0..1),
//   g.band = [ lo, hi ], g.breachPhase ('none'|'telegraph'|'airborne'|'splashdown'),
//   g.breachHeight (m above water), g.fishDepth (m below water), g.headShake (0..1), g.event
export class CatchMinigame {

	constructor( { species, kg, lineKg = 7, reelSpeed = 1.1, distance = 15, rng = Math.random } ) {

		const f = FISH[ species ];
		const bp = breachProfile( species );
		this.species = species;
		this.kg = kg;
		this.rng = rng;
		this.reelSpeed = reelSpeed;
		this.breachSpec = bp;
		// pull relative to the line: a fish near the line rating is hard, one far above it is a lottery
		this.power = Math.min( 2.2, ( 0.25 + 0.75 * f.fight ) * Math.pow( kg / Math.max( lineKg * 0.5, 0.2 ), 0.55 ) );
		this.staminaMax = f.stamina * Math.pow( Math.max( kg / f.kg[ 1 ], 0.15 ), 0.35 );
		this.stamina = 1;
		this.distance = distance;
		this.maxDistance = Math.max( 60, distance + 40 ); // spooled: the fish takes all the line
		this.tension = 0.3;
		this.surge = 0;
		this.slack = 0;
		this.time = 0;
		this.band = [ 0.3, 0.85 ];
		this.overload = 0; // seconds above the breaking point: the line snaps only if it's held there
		this._nextSurge = 1.2 + rng() * 2;
		this._surgeT = 0;
		this.state = 'fighting';

		// 3D depth & aerial breach ("跃水洗鳃") state
		this.breachPhase = 'none'; // 'none' | 'telegraph' | 'airborne' | 'splashdown'
		this.breachKind = bp.kind;
		this.breachLabel = bp.label;
		this.breachT = 0;
		this.breachHeight = 0;
		this.breachPeak = 0;
		this.breachCount = 0;
		this.breachSaved = 0;
		this.headShake = 0;
		this.bowing = false;
		this.counterBannerT = 0;
		this.fishDepth = Math.min( 2.6, bp.cruiseDepth * 0.75 );
		this._breachDur = 0;
		this._breachCooldown = 1.8 + rng() * 2.2;
		this._bowTime = 0;
		this._airTime = 0;
		this._runDir = rng() < 0.5 ? - 1 : 1;
		this.fightAngle = 0;
		this.event = { telegraph: false, launch: false, splashdown: false, counterSuccess: false, headshakeRisk: false };

	}

	update( dt, reeling, opts = null ) {

		const ev = this.event;
		ev.telegraph = ev.launch = ev.splashdown = ev.counterSuccess = ev.headshakeRisk = false;
		if ( this.state !== 'fighting' ) return this.state;
		const step = Number.isFinite( dt ) ? Math.max( 0, dt ) : 0;
		this.time += step;
		if ( this.counterBannerT > 0 ) this.counterBannerT = Math.max( 0, this.counterBannerT - step );
		const tired = 1 - this.stamina; // 0 fresh .. 1 exhausted
		const bp = this.breachSpec;
		const explicitBow = !! opts?.bowing;

		// surges: sudden runs, rarer and weaker as the fish tires
		this._nextSurge -= step;
		let startedSurge = false;
		if ( this._nextSurge <= 0 && this._surgeT <= 0 ) {

			this._surgeT = 0.8 + this.rng() * 1.2 * ( 1 - tired * 0.6 );
			this._nextSurge = ( 2 + this.rng() * 3 ) * ( 1 + tired );
			if ( this.rng() < 0.55 ) this._runDir = - this._runDir;
			startedSurge = true;

		}

		// aerial breach trigger: energetic surges at mid/far distance can erupt into a leap / tail-walk
		this._breachCooldown = Math.max( 0, this._breachCooldown - step );
		if ( startedSurge && this.breachPhase === 'none' && this._breachCooldown <= 0
			&& this.distance > 4.2 && this.stamina > 0.16 && this.rng() < bp.chance * ( 1 - tired * 0.45 ) ) {

			this.breachPhase = 'telegraph';
			this.breachT = 0;
			this._breachDur = 0.48;
			this.breachPeak = bp.height * ( 0.78 + 0.32 * this.rng() ) * ( 1 - tired * 0.25 );
			this._bowTime = 0;
			this._airTime = 0;
			ev.telegraph = true;

		}

		// advance breach state machine
		this.bowing = false;
		if ( this.breachPhase === 'telegraph' ) {

			this.breachT = Math.min( 1, this.breachT + step / Math.max( 0.1, this._breachDur ) );
			this.breachHeight = 0;
			this.headShake = 0.15 * this.breachT;
			// rush upward toward the surface right before breaking out
			this.fishDepth += ( 0.05 - this.fishDepth ) * ( 1 - Math.exp( - step * 11 ) );
			if ( this.breachT >= 1 ) {

				this.breachPhase = 'airborne';
				this.breachT = 0;
				this._breachDur = bp.duration * ( 0.9 + 0.22 * this.rng() );
				this.breachCount ++;
				this._surgeT = Math.max( this._surgeT, this._breachDur + 0.15 );
				ev.launch = true;

			}

		} else if ( this.breachPhase === 'airborne' ) {

			this.breachT = Math.min( 1, this.breachT + step / Math.max( 0.2, this._breachDur ) );
			this.fishDepth = 0;
			// tail-walkers hover slightly longer near the crest with a second tail-kick
			const p = this.breachT;
			const baseArc = Math.sin( p * Math.PI );
			const tailKick = bp.kind === 'tailwalk' ? Math.max( 0, Math.sin( p * Math.PI * 3 ) ) * 0.18 * baseArc : 0;
			this.breachHeight = Math.max( 0, this.breachPeak * ( Math.pow( baseArc, 0.88 ) + tailKick ) );
			this.headShake = Math.sin( p * Math.PI ) * ( bp.kind === 'surface_roll' ? 0.55 : 1.0 );
			this._airTime += step;
			const isBowing = ! reeling || explicitBow;
			this.bowing = isBowing;
			if ( isBowing ) this._bowTime += step;
			else if ( this.headShake > 0.45 ) ev.headshakeRisk = true;

			if ( this.breachT >= 1 ) {

				this.breachPhase = 'splashdown';
				this.breachT = 0;
				this._breachDur = 0.42;
				this.breachHeight = 0;
				this.headShake = 0;
				this._breachCooldown = 4.2 + this.rng() * 3.8 + tired * 3.0;
				ev.splashdown = true;
				// Bowing cleanly to a leaping fish rewards the angler on splashdown
				if ( this._airTime > 0.2 && this._bowTime / this._airTime >= 0.6 ) {

					this.breachSaved ++;
					this.counterBannerT = 2.0;
					const drain = bp.kind === 'tailwalk' ? 0.10 : 0.08;
					this.stamina = Math.max( 0, this.stamina - drain );
					this.tension = Math.min( this.tension, ( this.band[ 0 ] + this.band[ 1 ] ) * 0.5 );
					this.overload = Math.max( 0, this.overload - 0.2 );
					ev.counterSuccess = true;

				}

			}

		} else if ( this.breachPhase === 'splashdown' ) {

			this.breachT = Math.min( 1, this.breachT + step / Math.max( 0.15, this._breachDur ) );
			this.breachHeight = 0;
			this.headShake = 0;
			// dive back down beneath the whitewater foam after crashing in
			const diveT = bp.cruiseDepth * ( 0.85 + 0.35 * ( 1 - tired ) );
			this.fishDepth += ( diveT - this.fishDepth ) * ( 1 - Math.exp( - step * 6 ) );
			if ( this.breachT >= 1 ) {

				this.breachPhase = 'none';
				this.breachT = 0;

			}

		} else {

			this.breachHeight = 0;
			this.headShake = 0;
			// normal underwater swimming depth: dives deeper on strong runs, surfaces as it nears the boat
			const nearScale = Math.min( 1, Math.max( 0, ( this.distance - 1.5 ) / 7.5 ) );
			const targetDepth = ( bp.cruiseDepth * ( 0.65 + 0.55 * this.surge ) * ( 1 - 0.35 * tired ) + 0.18 * Math.sin( this.time * 1.4 ) ) * nearScale + 0.16;
			this.fishDepth += ( Math.max( 0.12, targetDepth ) - this.fishDepth ) * ( 1 - Math.exp( - step * 3.2 ) );

		}

		this._surgeT -= step;
		const surgeTarget = this._surgeT > 0 || this.breachPhase === 'airborne' ? 1 : 0;
		this.surge += ( surgeTarget - this.surge ) * ( 1 - Math.exp( - step * 6 ) );
		// sweeping lateral run angle across the water
		const lateralRate = ( 0.28 + 0.85 * this.surge + ( this.breachPhase === 'airborne' ? 0.45 : 0 ) ) * ( 1 - 0.4 * tired );
		this.fightAngle += this._runDir * lateralRate * step;
		if ( Math.abs( this.fightAngle ) > 0.78 ) {

			this.fightAngle = Math.sign( this.fightAngle ) * 0.78;
			this._runDir = - this._runDir;

		}

		// the fish's pull (0..~1.6) and the tension it and the reel make
		const pull = this.power * ( 0.35 + 0.65 * this.surge ) * ( 1 - 0.65 * tired );
		// reeling hard into an airborne head-shake spikes line tension; bowing keeps line safe & controlled
		const airPenalty = this.breachPhase === 'airborne' && reeling && ! explicitBow ? 0.34 * this.headShake : 0;
		const bowRelief = this.breachPhase === 'airborne' && this.bowing ? 0.52 : 1.0;
		const target = reeling && ! explicitBow
			? 0.25 + pull * 0.95 + 0.25 + airPenalty
			: pull * 0.72 * bowRelief;
		const rate = reeling ? 2.2 : 3.0;
		this.tension += ( target - this.tension ) * ( 1 - Math.exp( - step * rate ) );

		// line in / out
		if ( reeling && ! explicitBow ) {

			const airBrake = this.breachPhase === 'airborne' ? 0.25 : 1.0;
			this.distance -= this.reelSpeed * step * ( 1.15 - 0.6 * this.surge * ( 1 - tired ) ) * airBrake;

		} else {

			// while bowing cleanly to a leaping fish, it mostly burns energy going vertical rather than stripping line
			const runMul = this.breachPhase === 'airborne' && this.bowing ? 0.45 : 1.0;
			this.distance += pull * 1.4 * runMul * step;

		}
		this.distance = Math.max( 0, this.distance );

		// tiring: fastest in the band, slowly otherwise
		const inBand = this.tension >= this.band[ 0 ] && this.tension <= this.band[ 1 ];
		this.stamina = Math.max( 0, this.stamina - step / this.staminaMax * ( inBand ? 1 : 0.3 ) );

		// outcomes (no slack-loss penalty while properly bowing to a leaping fish)
		this.overload = this.tension > 1 ? this.overload + step : Math.max( 0, this.overload - step * 2 );
		if ( this.overload > 0.45 ) this.state = 'snapped';
		else {

			const slackSafe = this.breachPhase === 'airborne' && this.bowing;
			this.slack = this.tension < 0.12 && ! slackSafe ? this.slack + step : Math.max( 0, this.slack - step * 2 );
			if ( this.slack > 4 || this.distance > this.maxDistance ) this.state = 'escaped';
			else if ( this.distance < 1.2 && this.breachPhase === 'none' ) this.state = 'caught';

		}

		return this.state;

	}

}
