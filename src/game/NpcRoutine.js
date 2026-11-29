// Time-of-day and weather-aware daily routines for Tidewater's port NPCs (Joe & Marta).
// Each slot defines a safe stall-local stance (clear of all stall colliders), ambient & talking
// animation pools (using all 7 Rocketbox clips baked in joe.glb / marta.glb), and contextual
// greeting / idle dialogue lines.

export const ROUTINE_PHASES = {
	morning: { label: '清晨', hours: [ 5, 9 ] },
	day: { label: '白昼', hours: [ 9, 17 ] },
	dusk: { label: '黄昏', hours: [ 17, 20.5 ] },
	night: { label: '夜间', hours: [ 20.5, 5 ] },
	storm: { label: '雨潮', hours: null },
};

export const NPC_ROUTINES = {
	joe: {
		morning: {
			activity: '整理冰槽 · 清点早潮鲜鱼',
			localOffset: [ - 0.38, 0.06, 0.16 ],
			yawDelta: - 0.22,
			idleClips: [ 'idle_look_around_01', 'idle_breathe_01', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'早安！碎冰刚铺好，清晨第一网鲜鱼价钱最漂亮。',
				'起得真早，这会儿海风正顺，让我看看早潮收获吧。',
			],
			idles: [
				'早潮刚涨起来，码头水色清得很，先甩几竿试手气？',
				'我刚把秤挂稳，等你钓到头几条蓝纹石鲈就开张。',
			],
		},
		day: {
			activity: '看摊收鱼 · 现款结算',
			localOffset: [ 0.20, 0.06, 0.12 ],
			yawDelta: 0,
			idleClips: [ 'idle_neutral_01', 'idle_look_around_01', 'idle_breathe_01', 'gestic_shrug_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01', 'gestic_shrug_01' ],
			greetings: [
				'让我看看你钓到了什么。价格公道，现款结算。',
				'日头正好，鱼舱里装满了吗？放上秤来瞧瞧。',
			],
			idles: [
				'没鱼可卖？码头附近的蓝纹石鲈正咬钩呢。',
				'中午浅滩暖和，去礁石区或外海碰碰大货也不错。',
			],
		},
		dusk: {
			activity: '眺望码头 · 等晚归渔船',
			localOffset: [ 0.60, 0.06, 0.18 ],
			yawDelta: 0.38,
			idleClips: [ 'idle_look_around_01', 'idle_breathe_01', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'夕阳真好，晚潮鱼群最肯开口——满载而归了吧？',
				'刚在栈桥边数归航的帆影，快把渔获拿过来称重吧。',
			],
			idles: [
				'黄昏这一个钟头最容易中大鱼，趁天没黑透再下几竿？',
				'晚霞落下来了，待会儿我把摊顶油灯点上，夜里也收鱼。',
			],
		},
		night: {
			activity: '油灯守摊 · 夜钓照常收鱼',
			localOffset: [ - 0.52, 0.06, 0.04 ],
			yawDelta: 0.18,
			idleClips: [ 'idle_breathe_01', 'idle_neutral_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'夜钓辛苦了，摊顶油灯一直亮着，快把鲜货拿来称吧。',
				'夜里深水大物多，凑到灯下来，让我看看你钓上了什么好东西。',
			],
			idles: [
				'晚上风凉，挂上夜光软饵去礁区或深水，常有惊喜。',
				'港口的灯一盏都没熄，你什么时候回港我都在。',
			],
		},
		storm: {
			activity: '檐下避雨 · 趁潮收货',
			localOffset: [ - 0.15, 0.06, - 0.08 ],
			yawDelta: 0.05,
			idleClips: [ 'gestic_shrug_01', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_shrug_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'这雨下得可真密！不过雨潮里大鱼最活跃，让我看看战果。',
				'快到屋檐下躲会儿雨，鱼获交给我称重就行。',
			],
			idles: [
				'雨天海面闷，鱼反而爱贴边觅食；出海的话记得多留心风浪。',
				'我把篷布压严实了，等雨小点或者现在去近岸试试都行。',
			],
		},
	},
	marta: {
		morning: {
			activity: '清点竿架 · 检查早航补给',
			localOffset: [ - 0.58, 0, - 0.82 ],
			yawDelta: 0.25,
			idleClips: [ 'idle_look_around_01', 'idle_breathe_01', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'早安，船长。出海前把油箱加满、顺手带几份专用鱼饵吧。',
				'清晨海况稳，正好检一遍钓线与渔轮——需要补点什么？',
			],
			idles: [
				'清晨出海最省油，鱼线、渔轮、活饵我都理好了。',
			],
		},
		day: {
			activity: '看店营业 · 船具与燃油补给',
			localOffset: [ 0, 0, - 0.75 ],
			yawDelta: 0,
			idleClips: [ 'idle_neutral_01', 'idle_look_around_01', 'idle_breathe_01', 'gestic_shrug_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_talk_relaxed_01', 'gestic_shrug_01' ],
			greetings: [
				'鱼线、渔轮、大鱼舱，还有柴油。你需要什么？',
				'船坞工具都齐着呢，想升级装备还是给船换身新涂装？',
			],
			idles: [
				'鱼线、渔轮、大鱼舱，还有柴油。你需要什么？',
			],
		},
		dusk: {
			activity: '核对柴油桶 · 准备夜航灯具',
			localOffset: [ 0.56, 0, - 0.78 ],
			yawDelta: - 0.28,
			idleClips: [ 'idle_look_around_01', 'idle_breathe_01', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'天快擦黑了，准备夜航的话别忘了甲板照明、柴油和夜光软饵。',
				'刚点完这一批柴油桶。趁黄昏顺手修整下船具吧？',
			],
			idles: [
				'傍晚风向容易变，出远海前记得留够返航柴油。',
			],
		},
		night: {
			activity: '灯下值班 · 夜航随时补给',
			localOffset: [ - 0.48, 0, - 0.90 ],
			yawDelta: 0.20,
			idleClips: [ 'idle_breathe_01', 'idle_neutral_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'夜航船长，欢迎回港。油桶和工具都在灯下，随时可以补给。',
				'夜深了，要是打算去深海蹲夜行鱼，夜光软饵最趁手。',
			],
			idles: [
				'夜间灯塔和港口灯都亮着，缺柴油或鱼线尽管开口。',
			],
		},
		storm: {
			activity: '护货防潮 · 雨航整备',
			localOffset: [ 0.22, 0, - 0.86 ],
			yawDelta: - 0.10,
			idleClips: [ 'gestic_shrug_01', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_shrug_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'风浪起来了！想顶雨出远海，建议把引擎和重磅碳氟线都备齐。',
				'刚把绳索和工具箱盖好防潮——需要加固装备还是加满油？',
			],
			idles: [
				'雷雨天海面颠簸，强效鱼线与好引擎能让你稳妥不少。',
			],
		},
	},
};

export function routinePhase( hour = 12, { rain = 0, thunderstorm = false } = {} ) {

	if ( thunderstorm || rain >= 0.35 ) return 'storm';
	const h = Number.isFinite( hour ) ? ( ( hour % 24 ) + 24 ) % 24 : 12;
	if ( h >= 5 && h < 9 ) return 'morning';
	if ( h >= 9 && h < 17 ) return 'day';
	if ( h >= 17 && h < 20.5 ) return 'dusk';
	return 'night';

}

export function getNpcRoutine( npcId, env = {} ) {

	const table = NPC_ROUTINES[ npcId ];
	if ( ! table ) return null;
	const phase = routinePhase( env.hour, env );
	const slot = table[ phase ] || table.day;
	return {
		npcId,
		phase,
		phaseLabel: ROUTINE_PHASES[ phase ]?.label || '全天',
		...slot,
	};

}

export function getNpcDialogue( npcId, ctx = {} ) {

	const routine = getNpcRoutine( npcId, ctx );
	if ( ! routine ) return null;
	const { hasCatch = false, hasLegendary = false, fuelLow = false, seed = 0 } = ctx;
	const pick = ( arr ) => arr[ Math.abs( Math.floor( seed ) ) % arr.length ];

	if ( npcId === 'joe' ) {

		if ( hasLegendary ) return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			activity: routine.activity,
			line: '天哪——这是远海传奇巨物！快抬上冰台，整个港口都要沸腾了！',
		};
		return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			activity: routine.activity,
			line: hasCatch ? pick( routine.greetings ) : pick( routine.idles ),
		};

	}

	if ( npcId === 'marta' ) {

		if ( fuelLow ) return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			activity: routine.activity,
			line: '你的油表见底啦，先把柴油加满再考虑跑远海吧。',
		};
		return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			activity: routine.activity,
			line: pick( routine.greetings ),
		};

	}

	return {
		phase: routine.phase,
		phaseLabel: routine.phaseLabel,
		activity: routine.activity,
		line: pick( routine.greetings ),
	};

}
