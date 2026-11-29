import { FISH } from './FishTable.js';

// Post-campaign rotating harbour bounties posted at Joe's fish stand once all 8 main orders are done.
// Players explicitly accept one contract at a time so completing the main campaign never loops automatically.

export const BOUNTY_POOL = [
	{ id: 'b-grunt-feast', tier: 'coast', title: '渔港早市补货', species: 'grunt', minKg: 0.7, count: 3, reward: 120, hint: '码头与浅礁全天活跃；搭配礁蟹诱饵效率更高。' },
	{ id: 'b-jack-rush', tier: 'coast', title: '暮色鲹鱼追击', species: 'jack', minKg: 4.5, count: 2, reward: 185, hint: '黎明与黄昏在码头或海湾活跃；路亚拟饵或鲜活饵鱼效果佳。' },
	{ id: 'b-tarpon-night', tier: 'coast', title: '月夜银鳞巨影', species: 'tarpon', minKg: 18, count: 1, reward: 290, hint: '夜间 20:00 后在海湾与码头出没；使用深海夜光饵或鲜活饵鱼，备好 60 磅线。' },
	{ id: 'b-wrasse-chef', tier: 'reef', title: '主厨的礁区鲜货', species: 'wrasse', minKg: 2.0, count: 2, reward: 220, hint: '白天在珊瑚礁垂钓猪齿鱼；礁蟹诱饵可大幅提高咬钩率。' },
	{ id: 'b-angel-photo', tier: 'reef', title: '礁湖金辉皇后', species: 'angel', minKg: 0.9, count: 2, reward: 195, hint: '白天在珊瑚礁寻找皇后神仙鱼；低潮窗口更容易出大个体。' },
	{ id: 'b-grouper-heavy', tier: 'reef', title: '老礁石斑悬赏', species: 'grouper', minKg: 7.5, count: 1, reward: 260, hint: '珊瑚礁外坡或远海深水出没；鲜活饵鱼或礁蟹诱饵更易钓获重鱼。' },
	{ id: 'b-snapper-crate', tier: 'deep', title: '远海红鲷急单', species: 'redSnapper', minKg: 4.5, count: 2, reward: 270, hint: '远海深水全天可钓；深海夜光饵与雨天都会提升咬钩率。' },
	{ id: 'b-tuna-sprint', tier: 'deep', title: '破晓黑鳍金枪', species: 'tuna', minKg: 8.5, count: 1, reward: 320, hint: '深水区黎明与黄昏活跃；金属路亚拟饵与涨潮窗口非常适合挑战。' },
	{ id: 'b-mahi-gold', tier: 'deep', title: '碧海鬼头刀纪录', species: 'mahi', minKg: 10.5, count: 1, reward: 340, hint: '白天在远海深水出没；使用路亚拟饵或鲜活饵鱼。' },
	{ id: 'b-barracuda-blade', tier: 'deep', title: '深蓝利齿大魣', species: 'barracuda', minKg: 9.0, count: 1, reward: 280, hint: '海湾外缘与深水皆有分布；路亚拟饵对其极具吸引力。' },
	{ id: 'b-marlin-legend', tier: 'legend', title: '传奇悬赏 · 蓝枪破浪', species: 'blueMarlin', minKg: 24, count: 1, reward: 520, hint: '远海深水白天，使用路亚或鲜活饵鱼（雨天、大潮或灯塔望远镜标记鱼群附近机会更高）。' },
	{ id: 'b-swordfish-legend', tier: 'legend', title: '传奇悬赏 · 暗夜剑锋', species: 'swordfish', minKg: 22, count: 1, reward: 560, hint: '远海深水夜间或雷暴窗口，搭配深海夜光饵或鲜活饵鱼；建议使用 60–80 磅编织线。' },
	{ id: 'b-sailfish-legend', tier: 'legend', title: '传奇悬赏 · 紫帆疾影', species: 'sailfish', minKg: 18, count: 1, reward: 490, hint: '远海深水黎明与黄昏，使用金属路亚拟饵或鲜活饵鱼挑战大西洋旗鱼。' },
];

export const BOUNTY_MAP = Object.fromEntries( BOUNTY_POOL.map( ( b ) => [ b.id, b ] ) );

export function currentDaySeed( now = new Date() ) {

	const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
	return y * 10000 + m * 100 + d;

}

export function freshBounties() {

	return { active: null, delivered: 0, completed: 0, cycle: 0, history: [] };

}

export function normalizeBounties( value ) {

	const raw = value && typeof value === 'object' ? value : {};
	const active = typeof raw.active === 'string' && Object.hasOwn( BOUNTY_MAP, raw.active ) ? raw.active : null;
	const spec = active ? BOUNTY_MAP[ active ] : null;
	const delivered = spec && Number.isSafeInteger( raw.delivered ) && raw.delivered >= 0
		? Math.min( spec.count - 1, raw.delivered ) : 0;
	const completed = Number.isSafeInteger( raw.completed ) && raw.completed >= 0 ? Math.min( 999999, raw.completed ) : 0;
	const cycle = Number.isSafeInteger( raw.cycle ) && raw.cycle >= 0 ? Math.min( 999999, raw.cycle ) : 0;
	const history = Array.isArray( raw.history )
		? raw.history.filter( ( id ) => typeof id === 'string' && Object.hasOwn( BOUNTY_MAP, id ) ).slice( - 12 )
		: [];
	return { active, delivered, completed, cycle, history };

}

function seededPick( list, seed ) {

	if ( ! list.length ) return null;
	const h = Math.abs( Math.imul( seed | 0, 2654435761 ) >>> 0 );
	return list[ h % list.length ];

}

// Returns 3 rotating contracts (1 coast/reef, 1 deep, 1 legendary) based on calendar day + player rotation cycle.
export function rotatingBounties( bounties, daySeed = currentDaySeed() ) {

	const cycle = bounties?.cycle | 0;
	const seed = ( daySeed | 0 ) + cycle * 97 + ( bounties?.completed | 0 ) * 31;
	const coastal = BOUNTY_POOL.filter( ( b ) => b.tier === 'coast' || b.tier === 'reef' );
	const deep = BOUNTY_POOL.filter( ( b ) => b.tier === 'deep' );
	const legend = BOUNTY_POOL.filter( ( b ) => b.tier === 'legend' );
	const picks = [
		seededPick( coastal, seed + 11 ),
		seededPick( deep, seed + 29 ),
		seededPick( legend, seed + 53 ),
	].filter( Boolean );
	return picks;

}

export function matchesBounty( bounty, fish ) {

	if ( ! bounty || ! fish || ! Object.hasOwn( FISH, bounty.species ) ) return false;
	return fish.species === bounty.species && Number.isFinite( fish.kg ) && fish.kg >= bounty.minKg;

}

export function bountyRankTitle( completed ) {

	const n = completed | 0;
	if ( n >= 10 ) return '黄金远海猎手';
	if ( n >= 5 ) return '资深悬赏船长';
	if ( n >= 1 ) return '港口特约钓手';
	return null;

}
