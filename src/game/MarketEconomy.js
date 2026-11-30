import { FISH, FISH_IDS, LEGENDARY_FISH_IDS } from './FishTable.js';

// Harbor Dynamic Fish Market Economy:
// - Shifts 4 times per game day (早市 / 午市 / 晚市 / 夜市) and reacts dynamically to weather
//   (rain / thunderstorm) and lunar tide phase (high / low / rising / falling).
// - Highlights 2-4 hot-demand species (+25%..+55%) and 1 abundant surplus species (-10%) so
//   watching the daily ticker and timing your harbor sales genuinely pays off.

const PERIODS = [
	{ id: 'night', label: '夜市急单' },
	{ id: 'morning', label: '码头早市' },
	{ id: 'midday', label: '午间渔市' },
	{ id: 'evening', label: '傍晚归港市' },
];

const DAILY_REASONS = [
	'老酒馆今日招牌急收',
	'商船补给高价收购',
	'海鲜集市供不应求',
	'港主宴客指定鲜货',
];

function marketHash( seed ) {

	let x = ( seed | 0 ) ^ 0x9e3779b9;
	x = Math.imul( x ^ ( x >>> 16 ), 0x85ebca6b );
	x = Math.imul( x ^ ( x >>> 13 ), 0xc2b2ae35 );
	return ( ( x ^ ( x >>> 16 ) ) >>> 0 );

}

export function getMarketReport( { day = 0, hour = 12, rain = false, thunderstorm = false, tidePhase = 'mid' } = {} ) {

	const safeDay = Math.max( 0, Math.floor( Number.isFinite( day ) ? day : 0 ) );
	const safeHour = ( ( Number.isFinite( hour ) ? hour : 12 ) % 24 + 24 ) % 24;
	const periodIndex = Math.floor( safeHour / 6 ) % 4;
	const period = PERIODS[ periodIndex ];
	const seed = safeDay * 17 + periodIndex * 31 + 7;

	const multipliers = {};
	const hotMap = new Map();
	const setHot = ( id, mul, reason ) => {

		if ( ! FISH[ id ] ) return;
		const prev = hotMap.get( id );
		if ( ! prev || mul > prev.mul ) {

			hotMap.set( id, {
				id,
				name: FISH[ id ].name,
				mul,
				pct: Math.round( ( mul - 1 ) * 100 ),
				reason,
				legendary: !! FISH[ id ].legendary,
			} );
			multipliers[ id ] = mul;

		}

	};

	// 1. Two deterministic rotating harbor favorites for this day + period
	const pool = FISH_IDS.filter( ( id ) => id !== 'silverside' && id !== 'chromis' );
	const h1 = marketHash( seed );
	const h2 = marketHash( seed + 101 );
	const favA = pool[ h1 % pool.length ];
	let favB = pool[ h2 % pool.length ];
	if ( favB === favA ) favB = pool[ ( ( h2 % pool.length ) + 3 ) % pool.length ];

	setHot( favA, 1.40, DAILY_REASONS[ h1 % DAILY_REASONS.length ] );
	setHot( favB, 1.30, DAILY_REASONS[ ( h2 + 1 ) % DAILY_REASONS.length ] );

	// 2. Weather & tide reactive surge prices
	let headline = `${period.label} · 港口鲜货收购平稳`;
	if ( thunderstorm ) {

		setHot( 'tuna', 1.55, '雷暴封航 · 远海红肉鱼断货' );
		setHot( 'swordfish', 1.35, '暴风藏家加价收珍品' );
		headline = `${period.label} · 雷暴停船，远海大鱼收购价飙升`;

	} else if ( rain ) {

		setHot( 'redSnapper', 1.50, '雨天出船少 · 红笛鲷急缺' );
		setHot( 'grouper', 1.35, '雨夜酒馆热锅急收' );
		headline = `${period.label} · 阴雨航船稀少，深礁鲜鱼溢价热收`;

	} else if ( tidePhase === 'high' ) {

		setHot( 'mahi', 1.45, '大潮满位 · 远海鱼商现款抢收' );
		setHot( LEGENDARY_FISH_IDS[ safeDay % LEGENDARY_FISH_IDS.length ], 1.25, '大潮珍品买家驻港' );
		headline = `${period.label} · 涨潮满位，外海洄游鱼种走俏`;

	} else if ( tidePhase === 'low' ) {

		setHot( 'grouper', 1.40, '低潮难近礁 · 石斑紧俏' );
		setHot( 'parrot', 1.30, '退潮集市热销礁鱼' );
		headline = `${period.label} · 退潮露礁，礁区鲜货报价看涨`;

	} else if ( periodIndex === 0 ) {

		setHot( 'tarpon', 1.45, '夜市码头巨物悬价收货' );
		headline = `${period.label} · 夜市灯火正旺，夜行大鱼加价收购`;

	} else if ( periodIndex === 1 ) {

		setHot( 'yellowtail', 1.35, '早市鲜脍摊位抢购' );
		headline = `${period.label} · 晨光开市，近海笛鲷与礁鱼畅销`;

	}

	// 3. One abundant regular species trades at a mild -10% discount
	const h3 = marketHash( seed + 307 );
	let surplusId = null;
	for ( let step = 0; step < pool.length; step ++ ) {

		const candidate = pool[ ( ( h3 % pool.length ) + step ) % pool.length ];
		if ( ! hotMap.has( candidate ) ) {

			surplusId = candidate;
			break;

		}

	}

	let surplus = null;
	if ( surplusId ) {

		multipliers[ surplusId ] = 0.90;
		surplus = {
			id: surplusId,
			name: FISH[ surplusId ].name,
			mul: 0.90,
			pct: - 10,
			reason: '今日到港量充足',
		};

	}

	const hot = Array.from( hotMap.values() ).sort( ( a, b ) => b.mul - a.mul );
	const key = `${safeDay}:${periodIndex}:${thunderstorm ? 'T' : rain ? 'R' : 'C'}:${tidePhase}`;

	return {
		key,
		day: safeDay,
		periodId: period.id,
		periodLabel: period.label,
		headline,
		multipliers,
		hot,
		surplus,
	};

}

export function marketPriceFor( species, baseValue, report ) {

	const mul = report?.multipliers?.[ species ];
	if ( ! Number.isFinite( mul ) || mul === 1 ) return Math.max( 1, Math.round( baseValue ) );
	return Math.max( 1, Math.round( baseValue * mul ) );

}

export function marketBadgeText( species, report ) {

	const mul = report?.multipliers?.[ species ];
	if ( ! Number.isFinite( mul ) || mul === 1 ) return '';
	const pct = Math.round( ( mul - 1 ) * 100 );
	return pct > 0 ? `🔥 +${pct}%` : `↓ ${pct}%`;

}
