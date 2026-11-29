// Fishing baits and lures sold by Marta and equippable on the rod.
// 'standard' is always free and unlimited; consumables spend 1 unit on hook strike;
// permanent lures unlock once and never run out.

export const BAITS = {
	standard: {
		id: 'standard',
		name: '通用虾饵',
		kind: 'infinite',
		cost: 0,
		pack: 0,
		delayMul: 1,
		weightPowerDelta: 0,
		legendaryMul: 0.4,
		summary: '免费且不限量，适合日常垂钓与新手练习。',
		targets: [],
		boost: 1,
		penalty: 1,
	},
	reefPaste: {
		id: 'reefPaste',
		name: '礁蟹诱饵',
		kind: 'consumable',
		cost: 14,
		pack: 5,
		delayMul: 0.9,
		weightPowerDelta: - 0.12,
		legendaryMul: 0.6,
		summary: '混合碎蟹与海藻，显著提高珊瑚礁与底栖高价鱼咬钩率（5 份/组）。',
		targets: [ 'yellowtail', 'wrasse', 'parrot', 'angel', 'redSnapper', 'grouper', 'grunt' ],
		boost: 2.25,
		penalty: 0.8,
	},
	live: {
		id: 'live',
		name: '鲜活饵鱼',
		kind: 'consumable',
		cost: 18,
		pack: 5,
		delayMul: 0.85,
		weightPowerDelta: - 0.25,
		legendaryMul: 2.4,
		summary: '吸引大型掠食鱼与远海传奇巨物，并提高大个体重量概率（5 份/组）。',
		targets: [ 'jack', 'barracuda', 'grouper', 'tuna', 'mahi', 'tarpon', 'blueMarlin', 'swordfish', 'sailfish' ],
		boost: 2.35,
		penalty: 0.55,
	},
	lure: {
		id: 'lure',
		name: '金属路亚拟饵',
		kind: 'permanent',
		cost: 120,
		pack: 1,
		delayMul: 0.94,
		weightPowerDelta: - 0.18,
		legendaryMul: 2.1,
		summary: '一次购买永久使用；专攻中上层快泳掠食鱼与蓝枪鱼、旗鱼。',
		targets: [ 'mahi', 'tuna', 'barracuda', 'jack', 'needlefish', 'blueMarlin', 'sailfish' ],
		boost: 2.15,
		penalty: 0.45,
	},
	glow: {
		id: 'glow',
		name: '深海夜光饵',
		kind: 'consumable',
		cost: 28,
		pack: 5,
		delayMul: 0.88,
		weightPowerDelta: - 0.22,
		legendaryMul: 2.8,
		nightOrDeepDelayMul: 0.78,
		summary: '夜间与深水散发幽蓝微光，强力吸引大海鲢、红笛鲷与深海剑鱼（5 份/组）。',
		targets: [ 'tarpon', 'redSnapper', 'grouper', 'tuna', 'swordfish', 'blueMarlin' ],
		boost: 2.55,
		penalty: 0.65,
	},
};

export const BAIT_IDS = Object.keys( BAITS );
export const MAX_BAIT_STOCK = 99;

export function freshBaits() {

	return { equipped: 'standard', stock: {} };

}

export function normalizeBaits( value ) {

	const raw = value && typeof value === 'object' ? value : {};
	const stock = {};
	for ( const id of BAIT_IDS ) {

		const bait = BAITS[ id ];
		if ( bait.kind === 'infinite' ) continue;
		const n = raw.stock?.[ id ];
		if ( bait.kind === 'permanent' ) {

			if ( n === true || ( Number.isSafeInteger( n ) && n > 0 ) ) stock[ id ] = 1;

		} else if ( Number.isSafeInteger( n ) && n > 0 ) {

			stock[ id ] = Math.min( MAX_BAIT_STOCK, n );

		}

	}

	const eq = typeof raw.equipped === 'string' && Object.hasOwn( BAITS, raw.equipped ) ? raw.equipped : 'standard';
	const equipped = hasBait( { stock }, eq ) ? eq : 'standard';
	return { equipped, stock };

}

export function hasBait( baits, id ) {

	if ( ! Object.hasOwn( BAITS, id ) ) return false;
	const spec = BAITS[ id ];
	if ( spec.kind === 'infinite' ) return true;
	return ( baits?.stock?.[ id ] | 0 ) > 0;

}

export function baitCountLabel( baits, id ) {

	const spec = BAITS[ id ];
	if ( ! spec ) return '';
	if ( spec.kind === 'infinite' ) return '无限';
	if ( spec.kind === 'permanent' ) return hasBait( baits, id ) ? '永久' : '未拥有';
	return `${ baits?.stock?.[ id ] | 0 } 份`;

}

export function baitSpeciesMultiplier( baitId, speciesId, { hour = 12, habitat = null } = {} ) {

	const spec = Object.hasOwn( BAITS, baitId ) ? BAITS[ baitId ] : BAITS.standard;
	if ( spec.id === 'standard' ) return 1;
	const hit = spec.targets.includes( speciesId );
	let mul = hit ? spec.boost : spec.penalty;
	if ( spec.id === 'glow' && hit ) {

		const isNight = hour < 5.5 || hour > 19.5;
		const isDeep = ( habitat?.deep || 0 ) > 0.2;
		if ( isNight || isDeep ) mul *= 1.25;

	}
	return mul;

}
