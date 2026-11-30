import { FISH, FISH_IDS, ALL_FISH_IDS } from './FishTable.js';
import { BAITS, baitSpeciesMultiplier } from './Baits.js';

// Where the bobber is and what lives there.
//   depth     water depth under the bobber (m)
//   reefDist  horizontal distance to the reef edge (m, < 0 inside it)
//   pierDist  horizontal distance to the pier (piles / head) (m)
// Returns weights per water type (they overlap: a spot can be both pier and bay).
export function habitatAt( { depth, reefDist, pierDist } ) {

	const h = { shallows: 0, reef: 0, pier: 0, bay: 0, deep: 0 };
	if ( depth < 0.25 ) return h; // on the sand
	h.shallows = smooth( 3.5, 1.0, depth );
	h.reef = smooth( 12, - 6, reefDist ) * smooth( 0.8, 2.5, depth );
	h.pier = smooth( 9, 2, pierDist ) * smooth( 0.6, 2, depth );
	h.bay = smooth( 1.5, 4, depth ) * ( 1 - smooth( 18, 30, depth ) );
	h.deep = smooth( 16, 28, depth );
	return h;

}

// Keep the pier accessible even where its water overlaps the reef or offshore shelf.
export function fishGround( habitat ) {

	if ( habitat.pier > 0.1 ) return 'coast';
	if ( habitat.reef > 0.1 ) return 'reef';
	if ( habitat.deep > 0 ) return 'deep';
	return 'coast';

}

export function habitatName( habitat ) {

	if ( ! habitat ) return '未知水域';
	if ( habitat.pier > 0.35 ) return '码头水域';
	if ( habitat.reef > 0.35 ) return '珊瑚礁';
	if ( habitat.deep > 0.25 ) return '远海深水';
	if ( habitat.shallows > 0.45 ) return '近岸浅滩';
	if ( habitat.bay > 0.2 ) return '海湾开阔水';
	return '浅水边缘';

}

// 1 at the species' favourite time, less at others; hour 0..24
export function activity( pref, hour ) {

	const dawn = Math.exp( - ( ( hour - 6.5 ) ** 2 ) / 2.5 ), dusk = Math.exp( - ( ( hour - 18.5 ) ** 2 ) / 2.5 );
	const night = hour < 5.5 || hour > 19.5 ? 1 : 0;
	const day = hour > 7 && hour < 18 ? 1 : 0.35;
	switch ( pref ) {

		case 'day': return 0.25 + 0.75 * day * ( 1 - night );
		case 'dawnDusk': return 0.3 + 0.7 * Math.max( dawn, dusk ) + 0.1 * day;
		case 'night': return 0.15 + 0.85 * Math.max( night, dusk * 0.8 );
		default: return 0.8 + 0.2 * Math.max( dawn, dusk );

	}

}

// Real-time weather, tide, bait and offshore hotspot modifiers.
export function fishingConditions( options = null ) {

	if ( ! options || typeof options !== 'object' ) {

		return {
			tideState: 'mid',
			weatherState: 'clear',
			rareMul: 1,
			predatorMul: 1,
			bottomMul: 1,
			delayMul: 1,
			weightExp: 2.2,
			legendaryMul: 0,
			tags: [],
		};

	}
	const tide = Number.isFinite( options.tide ) ? options.tide : 0;
	const tideTrend = options.tideTrend || 'slack';
	const rain = !! options.rain;
	const thunderstorm = !! options.thunderstorm;
	const baitId = typeof options.bait === 'string' && Object.hasOwn( BAITS, options.bait ) ? options.bait : 'standard';
	const bait = BAITS[ baitId ];
	const hotspot = options.hotspot || null; // 'shoal' | 'legend' | null

	let tideState = 'mid';
	let rareMul = 1, predatorMul = 1, bottomMul = 1, shallowsPelagicMul = 1, delayMul = 1, weightExp = 2.2, legendaryMul = 1;
	const tags = [];

	// Tide window (12h25m lunar semidiurnal tide -0.68 .. +0.68 m)
	if ( tide >= 0.35 ) {

		tideState = 'high';
		rareMul *= 1.35;
		predatorMul *= 1.2;
		shallowsPelagicMul *= 1.45;
		delayMul *= 0.9;
		weightExp -= 0.15;
		legendaryMul *= 1.4;
		tags.push( '高潮窗口' );

	} else if ( tide <= - 0.35 ) {

		tideState = 'low';
		rareMul *= 1.25;
		bottomMul *= 1.25;
		delayMul *= 0.93;
		weightExp -= 0.1;
		tags.push( '低潮觅食' );

	}
	if ( tideTrend === 'rising' && tide > - 0.25 ) {

		shallowsPelagicMul *= 1.25;
		delayMul *= 0.95;
		if ( ! tags.includes( '高潮窗口' ) ) tags.push( '涨潮鱼群入湾' );

	}

	// Weather linkage (Weather.js rain & thunderstorm)
	let weatherState = 'clear';
	if ( thunderstorm ) {

		weatherState = 'storm';
		rareMul *= 1.85;
		predatorMul *= 1.4;
		delayMul *= 0.75;
		weightExp -= 0.45;
		legendaryMul *= 2.1;
		tags.push( '雷暴狂咬' );

	} else if ( rain ) {

		weatherState = 'rain';
		rareMul *= 1.45;
		predatorMul *= 1.15;
		delayMul *= 0.82;
		weightExp -= 0.25;
		legendaryMul *= 1.5;
		tags.push( '雨天活跃' );

	}

	// Bait / lure effect
	delayMul *= bait.delayMul;
	weightExp += bait.weightPowerDelta;
	legendaryMul *= bait.legendaryMul;
	if ( bait.id === 'glow' && bait.nightOrDeepDelayMul ) {

		const hour = Number.isFinite( options.hour ) ? options.hour : 12;
		if ( hour < 5.5 || hour > 19.5 || ( options.habitat?.deep || 0 ) > 0.2 ) {

			delayMul *= bait.nightOrDeepDelayMul / bait.delayMul;

		}

	}

	// Offshore event / lighthouse-spotted pelagic hotspot
	if ( hotspot === 'legend' ) {

		rareMul *= 1.35;
		delayMul *= 0.8;
		weightExp -= 0.15;
		legendaryMul *= 3.2;
		tags.push( '巨影海域' );

	} else if ( hotspot === 'baitball' ) {

		rareMul *= 1.45;
		predatorMul *= 1.85;
		delayMul *= 0.68;
		weightExp -= 0.2;
		legendaryMul *= 2.0;
		tags.push( '沙丁鱼风暴' );

	} else if ( hotspot === 'shoal' ) {

		rareMul *= 1.2;
		delayMul *= 0.78;
		legendaryMul *= 1.8;
		tags.push( '活跃鱼群' );

	}

	return {
		tideState,
		tideTrend,
		weatherState,
		baitId,
		rareMul,
		predatorMul,
		bottomMul,
		shallowsPelagicMul,
		delayMul: Math.max( 0.5, Math.min( 1.4, delayMul ) ),
		weightExp: Math.max( 1.25, Math.min( 2.4, weightExp ) ),
		legendaryMul: options.allowLegendary ? legendaryMul : 0,
		tags,
	};

}

function speciesWeight( id, habitat, hour, options, cond ) {

	const f = FISH[ id ];
	let hw = 0;
	for ( const k in f.habitat ) hw += f.habitat[ k ] * ( habitat[ k ] || 0 );
	if ( hw <= 0 ) return 0;

	if ( f.legendary ) {

		if ( ! cond.legendaryMul || ( habitat.deep || 0 ) < 0.25 ) return 0;
		// Legendaries require at least one favourable trigger (specialized bait, weather/tide window, or offshore hotspot)
		const triggered = cond.baitId !== 'standard' || cond.weatherState !== 'clear' || cond.tideState !== 'mid' || !! options?.hotspot;
		if ( ! triggered ) return 0;
		return hw * f.rarity * activity( f.time, hour ) * cond.legendaryMul * baitSpeciesMultiplier( cond.baitId, id, { hour, habitat } );

	}

	let x = hw * f.rarity * activity( f.time, hour );
	if ( ! options ) return x;
	if ( f.rarity <= 0.45 ) x *= cond.rareMul;
	if ( f.fight >= 0.7 ) x *= cond.predatorMul;
	if ( f.habitat.reef || f.habitat.shallows ) x *= cond.bottomMul;
	// Rising/high tide pushes bay/pier predators & mid-water schools into shallow water
	if ( ( habitat.shallows > 0.25 || habitat.pier > 0.25 ) && ( f.habitat.bay || f.habitat.pier || f.habitat.reef ) ) {

		x *= cond.shallowsPelagicMul || 1;

	}
	x *= baitSpeciesMultiplier( cond.baitId, id, { hour, habitat } );
	return x;

}

// Weighted pick of the species that bites here; null when nothing lives here.
// rng: () => [0, 1). Default call (no options) preserves the exact 18-species baseline table.
export function pickSpecies( habitat, hour, rng = Math.random, options = null ) {

	const ids = options?.allowLegendary ? ALL_FISH_IDS : FISH_IDS;
	const cond = fishingConditions( options ? { ...options, hour, habitat } : null );
	let total = 0;
	const w = [];
	for ( const id of ids ) {

		const x = speciesWeight( id, habitat, hour, options, cond );
		w.push( x );
		total += x;

	}

	if ( total < 1e-4 ) return null;
	let r = rng() * total;
	for ( let i = 0; i < w.length; i ++ ) {

		r -= w[ i ];
		if ( r <= 0 ) return ids[ i ];

	}

	return ids[ ids.length - 1 ];

}

// Top active species at a spot (used by the upgraded fish finder).
export function activeSpeciesAt( habitat, hour, options = null, limit = 3 ) {

	const ids = options?.allowLegendary ? ALL_FISH_IDS : FISH_IDS;
	const cond = fishingConditions( options ? { ...options, hour, habitat } : null );
	const scored = [];
	let total = 0;
	for ( const id of ids ) {

		const weight = speciesWeight( id, habitat, hour, options, cond );
		if ( weight > 1e-4 ) {

			scored.push( { id, name: FISH[ id ].name, legendary: !! FISH[ id ].legendary, weight } );
			total += weight;

		}

	}
	if ( ! scored.length || total <= 0 ) return [];
	scored.sort( ( a, b ) => b.weight - a.weight );
	return scored.slice( 0, limit ).map( ( item ) => ( {
		id: item.id,
		name: item.name,
		legendary: item.legendary,
		share: item.weight / total,
	} ) );

}

// Weight in kg: skewed toward the small end (most fish are small, trophies are rare).
// Weather, tide and specialized baits shift the skew toward heavier specimens.
export function rollWeight( id, rng = Math.random, options = null ) {

	const [ a, b ] = FISH[ id ].kg;
	const exp = options ? fishingConditions( options ).weightExp : 2.2;
	const t = Math.pow( rng(), exp );
	return a + ( b - a ) * t;

}

// Seconds until the next bite at this spot: richer water bites sooner. Infinity when barren.
export function biteDelay( habitat, hour, rng = Math.random, options = null ) {

	let rich = 0;
	for ( const k in habitat ) rich += habitat[ k ];
	if ( rich < 0.05 ) return Infinity;
	// open water between the named habitats still has fish: never much slower than a poor spot
	rich = Math.max( rich, 0.35 );
	const light = hour > 6 && hour < 19 ? 1 : 0.8;
	const cond = options ? fishingConditions( { ...options, hour, habitat } ) : null;
	const mean = ( 8 / ( Math.min( rich, 1.6 ) * light ) ) * ( cond ? cond.delayMul : 1 );
	return Math.max( 1.2, 2 * ( cond ? Math.min( 1, cond.delayMul ) : 1 ) ) + - Math.log( 1 - rng() * 0.98 ) * mean * 0.6;

}

function smooth( e0, e1, x ) {

	const t = Math.min( 1, Math.max( 0, ( x - e0 ) / ( e1 - e0 ) ) );
	return t * t * ( 3 - 2 * t );

}
