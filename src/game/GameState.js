import { FISH, fishValue, fishLengthCm } from './FishTable.js';
import { defaultUpgrades, gearStats, nextLevel, UPGRADES, FUEL_PRICE } from './Gear.js';
import { ORDERS, CHAPTERS, GROUNDS, matchesOrder } from './Orders.js';
import { fishGround } from './Bites.js';
import { freshStory, normalizeStory } from './Story.js';
import { freshSeaJournal, normalizeSeaJournal } from './SeaJournal.js';
import { freshExpedition, normalizeExpedition, normalizeFieldPhotos, FIELD_SUBJECTS } from './Expedition.js';
import { normalizeSurveyClaims, surveyProgress } from './MarineSurvey.js';
import { freshVoyage, normalizeVoyage, EVENT_TYPES, EVENT_SITES, SALVAGE, RESTORATION_SITES, restorationReady } from './Voyage.js';
import { DEFAULT_BOAT_ID, getBoatProfile } from './Boats.js';
import { normalizeBoatCustomization, normalizeBoatCustomizations } from './BoatCustomization.js';
import { NIGHT_TRAIL, freshSecrets, normalizeSecrets } from './Secrets.js';
import { freshLandmarks, normalizeLandmarks, freshLighthouseLog, normalizeLighthouseLog, SPYGLASS_TARGETS } from './ExplorationLandmarks.js';
import { BAITS, BAIT_IDS, MAX_BAIT_STOCK, freshBaits, normalizeBaits, hasBait } from './Baits.js';
import { BOUNTY_MAP, freshBounties, normalizeBounties, rotatingBounties, matchesBounty } from './Bounties.js';
import { DRIFT_BOTTLE_MAP, DRIFT_BOTTLE_IDS, DRIFT_BOTTLE_BONUS, freshDriftBottles, normalizeDriftBottles } from './DriftBottles.js';
import { TIDAL_FORAGE_MAP, freshTidalForage, normalizeTidalForage } from './TideSystem.js';

const SAVE_KEY = 'tidewater.save.v1';

// Everything the player owns: wallet, the fish in the cooler / hold, the fish log and the gear
// levels. Saved to localStorage (per browser) after every change; storage can be missing or throw
// (private windows, blocked site data), so every access is guarded and the game runs without it.
export class GameState {

	constructor( storage = safeStorage() ) {

		this.storage = storage;
		this.money = 0;
		this.inventory = []; // { id, species, kg, cm, value, caughtAt (game hours), record }
		this.log = {}; // species -> { count, bestKg, bestCm }
		// the last addFish: { species, kg, cm, value, newSpecies, record, prevBestKg, prevBestCm, kept } (the catch card)
		this.lastCatch = null;
		this.upgrades = defaultUpgrades();
		this.fuel = null; // litres left (null = full tank)
		this.boatId = DEFAULT_BOAT_ID;
		this.boatCustomizations = normalizeBoatCustomizations();
		this.orderIndex = 0;
		this._nextId = 1;
		this.orderDelivered = 0;
		this.legacyAccess = false;
		this.story = freshStory();
		this.seaJournal = freshSeaJournal();
		this.expedition = freshExpedition();
		this.fieldPhotos = {};
		this.surveyClaims = [];
		this.voyage = freshVoyage();
		this.secrets = freshSecrets();
		this.landmarks = freshLandmarks();
		this.lighthouseLog = freshLighthouseLog();
		this.baits = freshBaits();
		this.bounties = freshBounties();
		this.driftBottles = freshDriftBottles();
		this.tidalForage = freshTidalForage();
		this.listeners = new Set();

	}

	static load( storage = safeStorage() ) {

		const state = new GameState( storage );
		state.load();
		return state;

	}

	get stats() {

		return gearStats( this.upgrades );

	}

	get boatCustomization() {

		return this.boatCustomizations[ this.boatId ];

	}

	customizeBoat( input ) {

		const previous = this.boatCustomization;
		this.boatCustomizations[ this.boatId ] = normalizeBoatCustomization( input, this.boatId );
		if ( ! this.save() ) { this.boatCustomizations[ this.boatId ] = previous; return false; }
		this.emit();
		return true;

	}

	get currentOrder() {

		return ORDERS[ this.orderIndex ] || null;

	}

	get campaignComplete() {

		return this.orderIndex >= ORDERS.length;

	}

	get currentChapter() {

		return CHAPTERS[ this.currentOrder?.chapter ?? CHAPTERS.length - 1 ];

	}

	isGroundUnlocked( id ) {

		return !! GROUNDS[ id ] && ( this.legacyAccess || this.orderIndex >= GROUNDS[ id ].unlockAfter );

	}

	canFishAt( habitat ) {

		return this.isGroundUnlocked( fishGround( habitat ) );

	}

	awardChapter( chapter ) {

		for ( const [ key, level ] of Object.entries( chapter.gear ) ) this.upgrades[ key ] = Math.max( this.upgrades[ key ], level );

	}

	// World interactions validate distance and movement mode before asking to advance.
	storyEvent( event, payload = {} ) {

		const s = this.story, hour = payload?.hour;
		const validHour = Number.isFinite( hour ) && hour >= 0 && hour < 24;
		if ( s.stage === 0 && event === 'accept' && this.orderIndex >= 1 ) s.stage = 1;
		else if ( s.stage === 1 && event === 'bottle' ) s.stage = 2;
		else if ( s.stage === 2 && [ 'chart', 'shore' ].includes( event ) && this.orderIndex >= 2 ) {

			s.route = event;
			s.stage = 3;

		} else if ( s.stage === 3 && event === 'survey' && validHour && ( s.route === 'chart' ? hour >= 17 && hour < 20 : hour >= 6 && hour < 18 ) ) s.stage = 4;
		else if ( s.stage === 4 && [ 'names', 'home' ].includes( event ) ) {

			s.ending = event;
			s.stage = 5;

		} else if ( s.stage === 5 && event === 'light' && validHour && ( hour >= 18 || hour < 6 ) ) {

			s.stage = 6;
			this.money += 150;

		} else return false;
		this.save();
		this.emit();
		return true;

	}

	// Proximity, sight and observation time are validated by the world interaction.
	seaJournalEvent( event ) {

		const s = this.seaJournal;
		if ( s.stage === 0 && event === 'accept' && this.isGroundUnlocked( 'deep' ) ) s.stage = 1;
		else if ( s.stage === 1 && event === 'ruins' ) s.stage = 2;
		else if ( s.stage === 2 && event === 'witness' ) s.stage = 3;
		else if ( s.stage === 3 && [ 'wonder', 'peace' ].includes( event ) ) {

			s.ending = event;
			s.stage = 4;

		} else return false;
		this.save();
		this.emit();
		return true;

	}

	expeditionEvent( event ) {

		const next = [ 'accept', 'bow', 'log', 'compass', 'return' ];
		if ( typeof event !== 'string' || this.expedition.stage >= next.length || event !== next[ this.expedition.stage ] || ! this.isGroundUnlocked( 'reef' ) ) return false;
		this.expedition.stage ++; this.save(); this.emit(); return true;

	}

	recordFieldPhoto( id, photo, { overwrite = false } = {} ) {

		if ( ! Object.hasOwn( FIELD_SUBJECTS, id ) ) return false;
		const previous = this.fieldPhotos[ id ];
		if ( previous && ! overwrite ) return false;
		const validated = normalizeFieldPhotos( { [ id ]: photo } );
		if ( ! validated[ id ] ) return false;
		this.fieldPhotos[ id ] = validated[ id ];
		if ( ! this.save() ) {

			if ( previous ) this.fieldPhotos[ id ] = previous;
			else delete this.fieldPhotos[ id ];
			return false;

		}
		this.emit(); return true;

	}

	claimSurvey( id ) {

		const progress = surveyProgress( this, id );
		if ( ! progress?.ready ) return false;
		const money = this.money, claims = this.surveyClaims;
		this.money += progress.survey.reward; this.surveyClaims = [ ...claims, id ];
		if ( ! this.save() ) { this.money = money; this.surveyClaims = claims; return false; }
		this.emit(); return true;

	}

	voyageAction( action, payload = {} ) {

		if ( ! payload || typeof payload !== 'object' ) return false;
		const previous = structuredClone( this.voyage ), money = this.money, fuel = this.fuel, v = this.voyage;
		const sequence = [ 'accept', 'buoy', 'record', 'repair', 'return' ];
		let log = null;
		if ( sequence.includes( action ) ) {

			if ( sequence[ v.station ] !== action || ! this.isGroundUnlocked( 'reef' ) ) return false;
			v.station ++; log = action;

		} else if ( [ 'restore-start', 'restore-site', 'restore-report' ].includes( action ) ) {

			if ( ! this.isGroundUnlocked( 'reef' ) ) return false;
			const r = v.restoration;
			if ( action === 'restore-start' ) { if ( r.active ) return false; r.active = true; log = action; }
			if ( action === 'restore-site' ) {

				if ( ! restorationReady( r, payload.id ) ) return false;
				r.done.push( payload.id ); this.money += 20; log = 'restore-' + payload.id;

			}
			if ( action === 'restore-report' ) {

				if ( ! r.active || r.reported || r.done.length !== RESTORATION_SITES.length ) return false;
				r.reported = true; this.money += 80; log = action;

			}

		} else if ( action === 'offer' ) {

			if ( v.event || v.cooldown > 0 || ! Object.hasOwn( EVENT_TYPES, payload.type ) || ! Number.isInteger( payload.site ) || ! EVENT_SITES[ payload.site ] || ! this.isGroundUnlocked( 'reef' ) ) return false;
			v.serial = ( v.serial + 1 ) % 1000000000;
			v.event = { type: payload.type, site: payload.site, serial: v.serial, remaining: 600, accepted: false }; log = payload.type;

		} else if ( [ 'respond', 'decline', 'expire', 'finish' ].includes( action ) ) {

			const event = v.event;
			if ( ! event || event.serial !== payload.serial ) return false;
			if ( action === 'expire' && event.remaining > 0 ) return false;
			if ( action === 'respond' ) { if ( event.accepted || event.remaining <= 0 ) return false; event.accepted = true; }
			else {

				if ( action === 'finish' ) {

					if ( ! event.accepted || event.remaining <= 0 ) return false;
					if ( event.type === 'supply' ) { if ( this.fuelL < 10 ) return false; this.fuel = this.fuelL - 5; this.money += 30; }
					if ( event.type === 'drift' ) this.money += 15;
					if ( event.type === 'legendHunt' ) this.money += 40;
					if ( event.type === 'stormBeacon' ) this.money += 35;
					if ( event.type === 'pelagicBurst' ) this.money += 25;
					log = event.type + '-done';

				} else log = action === 'decline' ? 'declined' : 'expired';
				v.event = null; v.cooldown = 210;

			}

		} else if ( action === 'hook' || action === 'haul' ) {

			if ( ! SALVAGE.some( ( s ) => s.id === payload.id ) || v.salvaged.includes( payload.id ) || ! this.isGroundUnlocked( 'reef' ) ) return false;
			if ( action === 'hook' ) { if ( v.hooked ) return false; v.hooked = payload.id; }
			else {

				if ( v.hooked !== payload.id || this.boatId !== 'offshore' ) return false;
				v.salvaged.push( payload.id ); v.hooked = null; v.display = payload.id; log = 'salvage-' + payload.id;

			}

		} else if ( action === 'display' ) {

			if ( payload.id !== 'none' && ! v.salvaged.includes( payload.id ) ) return false; v.display = payload.id;

		} else if ( action === 'photo' ) {

			if ( payload.id !== 'none' && ( ! Object.hasOwn( FIELD_SUBJECTS, payload.id ) || ! this.fieldPhotos[ payload.id ] ) ) return false; v.photo = payload.id;

		} else if ( action === 'notice' && [ 'weather', 'whale' ].includes( payload.kind ) ) log = payload.kind;
		else return false;
		if ( log ) v.log = [ ...v.log, { kind: log, hour: Number.isFinite( payload.hour ) ? ( payload.hour % 24 + 24 ) % 24 : 12 } ].slice( - 24 );
		if ( ! this.save() ) { this.voyage = previous; this.money = money; this.fuel = fuel; return false; }
		this.emit(); return true;

	}

	get holdKg() {

		let kg = 0;
		for ( const f of this.inventory ) kg += f.kg;
		return kg;

	}

	get holdValue() {

		let v = 0;
		for ( const f of this.inventory ) v += f.value;
		return v;

	}

	// room in the cooler / hold for a fish of `kg`?
	fits( kg ) {

		return this.holdKg + kg <= this.stats.holdKg + 1e-6;

	}

	// store a caught fish; returns the entry, or null when the hold is full (it is logged either way).
	// A record beats an earlier catch of the species; the first one of a species is a new species.
	addFish( species, kg, timeOfDay = 12 ) {

		kg = Math.round( kg * 100 ) / 100;
		const cm = Math.round( fishLengthCm( species, kg ) );
		const logEntry = this.log[ species ] || ( this.log[ species ] = { count: 0, bestKg: 0 } );
		const newSpecies = logEntry.count === 0;
		const prevBestKg = logEntry.bestKg, prevBestCm = logEntry.bestCm ?? ( prevBestKg > 0 ? Math.round( fishLengthCm( species, prevBestKg ) ) : 0 );
		const record = ! newSpecies && kg > prevBestKg;
		logEntry.count ++;
		if ( kg > prevBestKg ) {

			logEntry.bestKg = kg;
			logEntry.bestCm = cm;

		}

		const value = fishValue( species, kg );
		const kept = this.fits( kg );
		this.lastCatch = { species, kg, cm, value, newSpecies, record, prevBestKg, prevBestCm, kept };
		if ( ! kept ) {

			this.save();
			this.emit();
			return null;

		}

		const f = { id: this._nextId ++, species, kg, cm, value, caughtAt: timeOfDay, record };
		this.inventory.push( f );
		this.save();
		this.emit();
		return f;

	}

	// sell the given fish ids (all when omitted); optional priceMultipliers applies live harbor
	// market demand without changing base value when omitted. Returns the money made.
	sell( ids = null, priceMultipliers = null ) {

		const keep = [], sold = [];
		for ( const f of this.inventory ) ( ids === null || ids.includes( f.id ) ? sold : keep ).push( f );
		let baseTotal = 0, total = 0;
		for ( const f of sold ) {

			baseTotal += f.value;
			const mul = priceMultipliers && Number.isFinite( priceMultipliers[ f.species ] ) ? priceMultipliers[ f.species ] : 1;
			total += mul === 1 ? f.value : Math.max( 1, Math.round( f.value * mul ) );

		}
		const marketDelta = total - baseTotal;
		let bonus = 0, bountyBonus = 0;
		const completedOrders = [], completedChapters = [], used = new Set();
		let completedBounty = null;
		while ( this.currentOrder && used.size < sold.length ) {

			const order = this.currentOrder;
			const match = sold.findIndex( ( fish, i ) => ! used.has( i ) && matchesOrder( order, fish ) );
			if ( match < 0 ) break;
			used.add( match );
			this.orderDelivered ++;
			if ( this.orderDelivered < order.count ) continue;
			completedOrders.push( order );
			bonus += order.reward;
			this.orderIndex ++;
			this.orderDelivered = 0;
			const chapter = CHAPTERS[ order.chapter ];
			if ( this.orderIndex === chapter.end ) {

				this.awardChapter( chapter );
				completedChapters.push( chapter );

			}

		}
		if ( this.campaignComplete && this.activeBounty && used.size < sold.length ) {

			const bounty = this.activeBounty;
			for ( let i = 0; i < sold.length && this.bounties.active === bounty.id; i ++ ) {

				if ( used.has( i ) || ! matchesBounty( bounty, sold[ i ] ) ) continue;
				used.add( i );
				this.bounties.delivered ++;
				if ( this.bounties.delivered >= bounty.count ) {

					completedBounty = bounty;
					bountyBonus += bounty.reward;
					this.bounties.active = null;
					this.bounties.delivered = 0;
					this.bounties.completed ++;
					this.bounties.cycle ++;
					this.bounties.history = [ ...this.bounties.history, bounty.id ].slice( - 12 );

				}

			}

		}
		this.inventory = keep;
		this.money += total + bonus + bountyBonus;
		this.save();
		this.emit();
		return { total, baseTotal, marketDelta, count: sold.length, bonus, bountyBonus, completedOrders, completedChapters, completedBounty };

	}

	release( id ) {

		this.inventory = this.inventory.filter( ( f ) => f.id !== id );
		this.save();
		this.emit();

	}

	// spend money (upgrade shop); false when it can't be afforded
	spend( amount ) {

		if ( amount > this.money ) return false;
		this.money -= amount;
		this.save();
		this.emit();
		return true;

	}

	// buy the next level of an upgrade track; returns the new level entry or null
	buy( key ) {

		if ( ! Object.hasOwn( UPGRADES, key ) ) return null;
		const next = nextLevel( this.upgrades, key );
		if ( ! next || next.cost > this.money ) return null;
		this.money -= next.cost;
		this.upgrades[ key ] = next.index;
		if ( key === 'fuel' ) this.fuel = null; // a new tank comes full
		this.save();
		this.emit();
		return next;

	}

	get fuelL() {

		return this.fuel === null ? this.stats.fuelL : Math.min( this.fuel, this.stats.fuelL );

	}

	// burn litres (no save: that happens when the boat stops or at the next sale / purchase)
	burn( litres ) {

		this.fuel = Math.max( 0, this.fuelL - litres );
		return this.fuel;

	}

	refuelCost() {

		return Math.ceil( ( this.stats.fuelL - this.fuelL ) * FUEL_PRICE );

	}

	// fill up as far as the money goes; returns litres bought
	refuel() {

		const missing = this.stats.fuelL - this.fuelL;
		const litres = Math.min( missing, Math.floor( this.money / FUEL_PRICE ) );
		if ( litres <= 0 ) return 0;
		this.money -= Math.ceil( litres * FUEL_PRICE );
		this.fuel = this.fuelL + litres;
		if ( this.fuel >= this.stats.fuelL - 1e-3 ) this.fuel = null;
		this.save();
		this.emit();
		return litres;

	}

	onChange( fn ) {

		this.listeners.add( fn );
		return () => this.listeners.delete( fn );

	}

	emit() {

		for ( const fn of this.listeners ) fn( this );

	}

	secretEvent( event, payload = {} ) {

		const s = this.secrets, before = structuredClone( s );
		const environment = [ 'storm-start', 'storm-seen', 'storm-clear' ].includes( event );
		if ( event === 'storm-start' && s.stormCleared ) s.stormCleared = false;
		else if ( event === 'storm-seen' && ! s.stormSeen ) s.stormSeen = true;
		else if ( event === 'storm-clear' && s.stormSeen && ! s.stormCleared ) s.stormCleared = true;
		else if ( event === 'trail' && payload?.index === s.nightStep && s.nightStep < NIGHT_TRAIL.length && ! s.found.includes( 'night' ) ) {

			s.nightStep ++;
			if ( s.nightStep === NIGHT_TRAIL.length ) s.found.push( 'night' );

		} else if ( event === 'record' && [ 'tide', 'storm' ].includes( payload?.id ) && ! s.found.includes( payload.id ) && ( payload.id !== 'storm' || s.stormCleared ) ) s.found.push( payload.id );
		else return false;
		// Weather still changes when storage is unavailable; collected discoveries
		// and trail steps stay atomic so a failed save can be retried.
		if ( ! this.save() && ! environment ) { this.secrets = before; return false; }
		this.emit(); return true;

	}

	repairLighthouse() {

		if ( this.landmarks.lighthouseLit ) return false;
		this.landmarks.lighthouseLit = true;
		if ( ! this.save() ) { this.landmarks.lighthouseLit = false; return false; }
		this.emit(); return true;

	}

	// ---- lighthouse spyglass sightings & keeper stories
	spotLighthouseTarget( id ) {

		if ( ! Object.hasOwn( SPYGLASS_TARGETS, id ) ) return false;
		if ( this.lighthouseLog.spotted.includes( id ) ) return false;
		const previous = structuredClone( this.lighthouseLog );
		this.lighthouseLog.spotted.push( id );
		if ( ! this.save() ) { this.lighthouseLog = previous; return false; }
		this.emit();
		return true;

	}

	readKeeperNote() {

		if ( this.lighthouseLog.noteRead ) return false;
		this.lighthouseLog.noteRead = true;
		if ( ! this.save() ) { this.lighthouseLog.noteRead = false; return false; }
		this.emit();
		return true;

	}

	// ---- floating drift bottles
	collectDriftBottle( id ) {

		if ( ! Object.hasOwn( DRIFT_BOTTLE_MAP, id ) ) return null;
		if ( this.driftBottles.found.includes( id ) ) return null;
		const bottle = DRIFT_BOTTLE_MAP[ id ];
		const prevMoney = this.money, prev = structuredClone( this.driftBottles );
		this.driftBottles.found.push( id );
		let bonus = 0, completed = false;
		this.money += bottle.reward;
		if ( this.driftBottles.found.length === DRIFT_BOTTLE_IDS.length && ! this.driftBottles.rewarded ) {

			this.driftBottles.rewarded = true;
			bonus = DRIFT_BOTTLE_BONUS;
			completed = true;
			this.money += bonus;

		}
		if ( ! this.save() ) {

			this.money = prevMoney;
			this.driftBottles = prev;
			return null;

		}
		this.emit();
		return {
			bottle,
			reward: bottle.reward,
			bonus,
			completed,
			totalFound: this.driftBottles.found.length,
			total: DRIFT_BOTTLE_IDS.length,
		};

	}

	// ---- baits & lures
	get equippedBait() {

		return hasBait( this.baits, this.baits?.equipped ) ? this.baits.equipped : 'standard';

	}

	buyBait( id ) {

		if ( ! Object.hasOwn( BAITS, id ) ) return null;
		const spec = BAITS[ id ];
		if ( spec.kind === 'infinite' || spec.cost > this.money ) return null;
		if ( spec.kind === 'permanent' && hasBait( this.baits, id ) ) return null;
		const current = this.baits.stock[ id ] | 0;
		if ( spec.kind === 'consumable' && current >= MAX_BAIT_STOCK ) return null;
		const prevMoney = this.money, prevBaits = structuredClone( this.baits );
		this.money -= spec.cost;
		this.baits.stock[ id ] = spec.kind === 'permanent' ? 1 : Math.min( MAX_BAIT_STOCK, current + spec.pack );
		if ( this.baits.equipped === 'standard' ) this.baits.equipped = id;
		if ( ! this.save() ) { this.money = prevMoney; this.baits = prevBaits; return null; }
		this.emit();
		return { id, spec, count: this.baits.stock[ id ] };

	}

	equipBait( id ) {

		if ( ! hasBait( this.baits, id ) ) return false;
		if ( this.baits.equipped === id ) return true;
		const prev = this.baits.equipped;
		this.baits.equipped = id;
		if ( ! this.save() ) { this.baits.equipped = prev; return false; }
		this.emit();
		return true;

	}

	cycleBait() {

		const owned = BAIT_IDS.filter( ( id ) => hasBait( this.baits, id ) );
		if ( owned.length <= 1 ) return this.equippedBait;
		const i = owned.indexOf( this.equippedBait );
		const next = owned[ ( i + 1 ) % owned.length ];
		this.equipBait( next );
		return this.equippedBait;

	}

	consumeBait() {

		const id = this.equippedBait;
		const spec = BAITS[ id ];
		if ( ! spec || spec.kind !== 'consumable' ) return { consumed: false, depleted: false, id };
		const left = Math.max( 0, ( this.baits.stock[ id ] | 0 ) - 1 );
		if ( left > 0 ) this.baits.stock[ id ] = left;
		else {

			delete this.baits.stock[ id ];
			this.baits.equipped = 'standard';

		}
		this.save();
		this.emit();
		return { consumed: true, depleted: left === 0, id, left };

	}

	// ---- post-campaign rotating harbour bounties
	get activeBounty() {

		if ( ! this.campaignComplete || ! this.bounties?.active ) return null;
		return BOUNTY_MAP[ this.bounties.active ] || null;

	}

	availableBounties( daySeed ) {

		return this.campaignComplete ? rotatingBounties( this.bounties, daySeed ) : [];

	}

	acceptBounty( id, daySeed ) {

		if ( ! this.campaignComplete || ! Object.hasOwn( BOUNTY_MAP, id ) ) return false;
		const pool = this.availableBounties( daySeed );
		if ( ! pool.some( ( b ) => b.id === id ) ) return false;
		if ( this.bounties.active === id ) return false;
		const prev = structuredClone( this.bounties );
		this.bounties.active = id;
		this.bounties.delivered = 0;
		if ( ! this.save() ) { this.bounties = prev; return false; }
		this.emit();
		return true;

	}

	abandonBounty() {

		if ( ! this.bounties?.active ) return false;
		const prev = structuredClone( this.bounties );
		this.bounties.active = null;
		this.bounties.delivered = 0;
		if ( ! this.save() ) { this.bounties = prev; return false; }
		this.emit();
		return true;

	}

	refreshBounties() {

		if ( ! this.campaignComplete ) return false;
		const prev = structuredClone( this.bounties );
		this.bounties.cycle ++;
		if ( ! this.save() ) { this.bounties = prev; return false; }
		this.emit();
		return true;

	}

	collectTidalForage( siteId, cycleId = 0, rng = Math.random ) {

		const site = TIDAL_FORAGE_MAP[ siteId ];
		if ( ! site ) return null;
		const prev = structuredClone( this.tidalForage );
		const prevMoney = this.money;
		const prevBaits = structuredClone( this.baits );
		const tf = this.tidalForage;
		if ( tf.lastCycle !== cycleId ) {

			tf.lastCycle = cycleId;
			tf.collectedInCycle = [];

		}
		if ( tf.collectedInCycle.includes( siteId ) ) return null;
		tf.collectedInCycle.push( siteId );
		tf.total ++;
		const findName = site.finds[ Math.floor( rng() * site.finds.length ) % site.finds.length ];
		tf.finds[ findName ] = ( tf.finds[ findName ] || 0 ) + 1;
		this.money += site.reward;
		let baitAwarded = null;
		if ( site.baitId && BAITS[ site.baitId ]?.kind === 'consumable' ) {

			const cur = this.baits.stock[ site.baitId ] | 0;
			const next = Math.min( MAX_BAIT_STOCK, cur + ( site.baitCount || 1 ) );
			const added = next - cur;
			if ( added > 0 ) {

				this.baits.stock[ site.baitId ] = next;
				baitAwarded = { id: site.baitId, name: BAITS[ site.baitId ].name, count: added };

			}

		}
		if ( ! this.save() ) {

			this.tidalForage = prev;
			this.money = prevMoney;
			this.baits = prevBaits;
			return null;

		}
		this.emit();
		return { site, findName, reward: site.reward, baitAwarded, totalForaged: tf.total };

	}

	// ---- portable JSON save backup / restore
	exportSaveJSON() {

		return JSON.stringify( {
			app: 'tidewater',
			format: 1,
			exportedAt: new Date().toISOString(),
			save: this.toJSON(),
		}, null, 2 );

	}

	importSaveJSON( raw ) {

		let parsed = raw;
		if ( typeof raw === 'string' ) {

			if ( ! raw.trim() ) return { ok: false, error: '备份内容为空' };
			try { parsed = JSON.parse( raw ); } catch { return { ok: false, error: 'JSON 格式无效，请检查是否复制完整' }; }

		}
		if ( ! parsed || typeof parsed !== 'object' ) return { ok: false, error: '备份内容不是有效的存档对象' };
		const payload = parsed.save && typeof parsed.save === 'object' ? parsed.save : parsed;
		// Dry-run validation on an isolated instance before mutating live state.
		const probe = new GameState( null );
		if ( ! probe.fromJSON( payload ) ) return { ok: false, error: '不支持的存档版本或缺少有效字段' };
		const prevJSON = this.toJSON(), prevBoat = this.boatId;
		this.fromJSON( payload );
		if ( ! this.save() ) {

			this.fromJSON( prevJSON );
			return { ok: false, error: '浏览器存储空间不足或已禁用站点数据，已保留原存档' };

		}
		this.emit();
		return {
			ok: true,
			summary: {
				money: this.money,
				orderIndex: this.orderIndex,
				fishSpecies: Object.keys( this.log ).filter( ( k ) => Object.hasOwn( FISH, k ) ).length,
				photos: Object.keys( this.fieldPhotos ).length,
				boatId: this.boatId,
				boatChanged: this.boatId !== prevBoat,
			},
		};

	}

	toJSON() {

		return { v: 2, money: this.money, inventory: this.inventory, log: this.log, upgrades: this.upgrades, fuel: this.fuel, boatId: this.boatId, boatCustomizations: this.boatCustomizations, nextId: this._nextId, orderIndex: this.orderIndex, orderDelivered: this.orderDelivered, legacyAccess: this.legacyAccess, story: this.story, seaJournal: this.seaJournal, expedition: this.expedition, fieldPhotos: this.fieldPhotos, surveyClaims: this.surveyClaims, voyage: this.voyage, secrets: this.secrets, landmarks: this.landmarks, lighthouseLog: this.lighthouseLog, baits: this.baits, bounties: this.bounties, driftBottles: this.driftBottles, tidalForage: this.tidalForage };

	}

	fromJSON( d ) {

		if ( ! d || ! [ 1, 2 ].includes( d.v ) ) return false;
		this.money = Number.isFinite( d.money ) ? Math.max( 0, d.money ) : 0;
		this.inventory = Array.isArray( d.inventory ) ? d.inventory.filter( ( f ) => f && FISH[ f.species ] && Number.isFinite( f.kg ) && f.kg > 0 ) : [];
		// saves from before lengths were recorded; also guard imported/corrupted items missing id or value
		let maxSavedId = Number.isSafeInteger( d.nextId ) && d.nextId > 0 ? d.nextId : 1;
		for ( const f of this.inventory ) {

			if ( Number.isSafeInteger( f.id ) && f.id >= maxSavedId ) maxSavedId = f.id + 1;
			if ( ! Number.isFinite( f.cm ) || f.cm <= 0 ) f.cm = Math.round( fishLengthCm( f.species, f.kg ) );
			if ( ! Number.isFinite( f.value ) || f.value < 0 ) f.value = fishValue( f.species, f.kg );

		}
		for ( const f of this.inventory ) if ( ! Number.isSafeInteger( f.id ) || f.id <= 0 ) f.id = maxSavedId ++;
		this.log = d.log && typeof d.log === 'object' ? d.log : {};
		for ( const [ k, v ] of Object.entries( this.log ) ) if ( FISH[ k ] && v && v.bestKg > 0 && ! Number.isFinite( v.bestCm ) ) v.bestCm = Math.round( fishLengthCm( k, v.bestKg ) );
		this.upgrades = defaultUpgrades();
		for ( const key of Object.keys( UPGRADES ) ) if ( Number.isSafeInteger( d.upgrades?.[ key ] ) ) {

			this.upgrades[ key ] = Math.max( 0, Math.min( UPGRADES[ key ].levels.length - 1, d.upgrades[ key ] ) );

		}
		this.fuel = Number.isFinite( d.fuel ) ? d.fuel : null;
		this.boatId = typeof d.boatId === 'string' ? getBoatProfile( d.boatId ).id : DEFAULT_BOAT_ID;
		this.boatCustomizations = normalizeBoatCustomizations( d.boatCustomizations );
		const savedIndex = Number.isSafeInteger( d.orderIndex ) && d.orderIndex >= 0 ? d.orderIndex : 0;
		// Old requests had six single-fish steps and no locked water. Keep earned access and money.
		this.orderIndex = d.v === 1 ? [ 0, 2, 3, 4, 5, 7, 8 ][ Math.min( 6, savedIndex ) ] : Math.min( ORDERS.length, savedIndex );
		this.orderDelivered = d.v === 2 && Number.isSafeInteger( d.orderDelivered ) && d.orderDelivered >= 0 && this.currentOrder
			? Math.min( this.currentOrder.count - 1, d.orderDelivered ) : 0;
		this.legacyAccess = d.v === 1 || d.legacyAccess === true;
		this.story = normalizeStory( d.story );
		this.seaJournal = normalizeSeaJournal( d.seaJournal );
		this.expedition = normalizeExpedition( d.expedition );
		this.fieldPhotos = normalizeFieldPhotos( d.fieldPhotos );
		this.surveyClaims = normalizeSurveyClaims( d.surveyClaims );
		this.voyage = normalizeVoyage( d.voyage );
		this.secrets = normalizeSecrets( d.secrets );
		this.landmarks = normalizeLandmarks( d.landmarks );
		this.lighthouseLog = normalizeLighthouseLog( d.lighthouseLog );
		this.baits = normalizeBaits( d.baits );
		this.bounties = normalizeBounties( d.bounties );
		this.driftBottles = normalizeDriftBottles( d.driftBottles );
		this.tidalForage = normalizeTidalForage( d.tidalForage );
		if ( ! Object.hasOwn( FIELD_SUBJECTS, this.voyage.photo ) || ! this.fieldPhotos[ this.voyage.photo ] ) this.voyage.photo = 'none';
		for ( const chapter of CHAPTERS ) if ( this.orderIndex >= chapter.end ) this.awardChapter( chapter );
		this._nextId = Math.max( maxSavedId, 1 );
		return true;

	}

	save() {

		if ( ! this.storage ) return false;
		try {

			this.storage.setItem( SAVE_KEY, JSON.stringify( this.toJSON() ) );
			return true;

		} catch ( e ) { return false; /* storage full or blocked: keep playing */ }

	}

	load() {

		if ( ! this.storage ) return false;
		try {

			const raw = this.storage.getItem( SAVE_KEY );
			return raw ? this.fromJSON( JSON.parse( raw ) ) : false;

		} catch ( e ) {

			return false;

		}

	}

	reset() {

		this.money = 0;
		this.inventory = [];
		this.log = {};
		this.upgrades = defaultUpgrades();
		this.fuel = null;
		this.boatId = DEFAULT_BOAT_ID;
		this.boatCustomizations = normalizeBoatCustomizations();
		this.orderIndex = 0;
		this.orderDelivered = 0;
		this.legacyAccess = false;
		this.story = freshStory();
		this.seaJournal = freshSeaJournal();
		this.expedition = freshExpedition();
		this.fieldPhotos = {};
		this.surveyClaims = [];
		this.voyage = freshVoyage();
		this.secrets = freshSecrets();
		this.landmarks = freshLandmarks();
		this.lighthouseLog = freshLighthouseLog();
		this.baits = freshBaits();
		this.bounties = freshBounties();
		this.driftBottles = freshDriftBottles();
		this.tidalForage = freshTidalForage();
		this.save();
		this.emit();

	}

}

function safeStorage() {

	try {

		return typeof localStorage !== 'undefined' ? localStorage : null;

	} catch ( e ) {

		return null;

	}

}
