// GTA-style multi-location daily routines, pedestrian waypoint graph, ambient barks,
// two-NPC dusk banter, and rich time/weather/location dialogue pools for Joe & Marta.

export const ROUTINE_PHASES = {
	morning: { label: '清晨', hours: [ 5, 9 ] },
	setup: { label: '早市', hours: [ 9, 11 ] },
	day: { label: '白昼', hours: [ 11, 17.5 ] },
	dusk: { label: '黄昏', hours: [ 17.5, 20 ] },
	evening: { label: '夜初', hours: [ 20, 22.5 ] },
	night: { label: '深夜', hours: [ 22.5, 5 ] },
	storm: { label: '雨潮', hours: null },
};

// Verified collision-free pedestrian nodes across the village, boardwalk, pier and beach.
// Stall home nodes (`joe_stall`, `marta_stall`) use exact stall-floor positions; all exterior
// nodes are grounded at runtime via terrainData + colliders.groundHeightAt (e.g. 2.30 m pier deck).
export const NPC_NAV_NODES = {
	joe_stall: { x: 50.04, z: - 74.78, place: '鱼摊', atStall: 'joe' },
	joe_exit: { x: 52.8, z: - 74.0, place: '鱼摊外' },
	bw_72: { x: 54.6, z: - 72.0, place: '木栈道' },
	bw_66: { x: 55.0, z: - 66.0, place: '栈桥口' },
	pier_entry: { x: 55.0, z: - 60.0, place: '码头入口' },
	pier_mid: { x: 55.0, z: - 10.0, place: '码头栈桥' },
	pier_head_n: { x: 54.6, z: 34.0, place: '码头栈桥' },
	pier_head_w: { x: 50.5, z: 36.5, place: '码头西头' },
	pier_head_e: { x: 59.5, z: 36.5, place: '码头泊位' },
	bw_82: { x: 52.4, z: - 82.0, place: '渔村栈道' },
	bw_92: { x: 48.4, z: - 92.0, place: '渔村坡道' },
	bw_100: { x: 44.8, z: - 100.5, place: '村口栈道' },
	plaza_s: { x: 43.2, z: - 107.0, place: '渔村广场' },
	plaza_c: { x: 42.0, z: - 110.0, place: '渔村广场' },
	dusk_joe: { x: 59.0, z: - 56.0, place: '东滩落日处' },
	dusk_marta: { x: 61.5, z: - 56.0, place: '东滩落日处' },
	pier_east_sand: { x: 60.5, z: - 59.4, place: '码头东滩' },
	beach_east: { x: 74.0, z: - 55.0, place: '东岸沙滩' },
	marta_front: { x: 82.0, z: - 59.5, place: '船具店外' },
	marta_stall: { x: 86.21, z: - 60.26, place: '船具店', atStall: 'marta' },
};

const RAW_EDGES = [
	[ 'joe_stall', 'joe_exit' ],
	[ 'joe_exit', 'bw_72' ],
	[ 'bw_72', 'bw_66' ],
	[ 'bw_66', 'pier_entry' ],
	[ 'pier_entry', 'pier_mid' ],
	[ 'pier_mid', 'pier_head_n' ],
	[ 'pier_head_n', 'pier_head_w' ],
	[ 'pier_head_n', 'pier_head_e' ],
	[ 'bw_72', 'bw_82' ],
	[ 'bw_82', 'bw_92' ],
	[ 'bw_92', 'bw_100' ],
	[ 'bw_100', 'plaza_s' ],
	[ 'plaza_s', 'plaza_c' ],
	[ 'pier_entry', 'dusk_joe' ],
	[ 'dusk_joe', 'dusk_marta' ],
	[ 'dusk_marta', 'pier_east_sand' ],
	[ 'pier_entry', 'pier_east_sand' ],
	[ 'pier_east_sand', 'beach_east' ],
	[ 'beach_east', 'marta_front' ],
	[ 'marta_front', 'marta_stall' ],
];

export const NPC_NAV_GRAPH = {};
for ( const id of Object.keys( NPC_NAV_NODES ) ) NPC_NAV_GRAPH[ id ] = [];
for ( const [ a, b ] of RAW_EDGES ) {

	NPC_NAV_GRAPH[ a ].push( b );
	NPC_NAV_GRAPH[ b ].push( a );

}

export function nearestNavNode( x, z, allowStall = null ) {

	let best = 'bw_72', bestD = Infinity;
	for ( const [ id, n ] of Object.entries( NPC_NAV_NODES ) ) {

		if ( n.atStall && n.atStall !== allowStall ) continue;
		const d = Math.hypot( n.x - x, n.z - z );
		if ( d < bestD ) { bestD = d; best = id; }

	}
	return best;

}

// Shortest waypoint path between two nodes in NPC_NAV_NODES (returns array of node IDs, inclusive)
export function findNavPath( fromId, toId, allowStall = null ) {

	if ( ! NPC_NAV_NODES[ fromId ] || ! NPC_NAV_NODES[ toId ] ) return toId && NPC_NAV_NODES[ toId ] ? [ toId ] : [];
	if ( fromId === toId ) return [ toId ];
	const queue = [ fromId ];
	const prev = new Map( [ [ fromId, null ] ] );
	while ( queue.length ) {

		const cur = queue.shift();
		for ( const next of NPC_NAV_GRAPH[ cur ] || [] ) {

			if ( prev.has( next ) ) continue;
			const node = NPC_NAV_NODES[ next ];
			if ( node?.atStall && node.atStall !== allowStall && next !== toId && next !== fromId ) continue;
			prev.set( next, cur );
			if ( next === toId ) {

				const path = [];
				for ( let k = toId; k !== null; k = prev.get( k ) ) path.push( k );
				return path.reverse();

			}
			queue.push( next );

		}

	}
	return [ toId ];

}

// Each schedule slot has:
//   node: destination node ID in NPC_NAV_NODES
//   yaw: world facing angle (rad, +Z is 0, +X is +PI/2)
//   atStall: whether this slot is behind their home stall
//   walkSpeed: movement speed (m/s) when transitioning into this slot
//   walkClip: 'npc_walk' | 'npc_brisk'
//   activity: concise status label shown in HUD & map
//   placeLabel: concise world spot label
//   idleClips / talkClips: animation pools (using baked Rocketbox + synthesized NPC clips)
//   greetings / idles / barks: rich multi-line pools
export const NPC_ROUTINES = {
	joe: {
		morning: {
			node: 'pier_head_w',
			yaw: - 0.35, // looking out over the open morning bay & reef
			atStall: false,
			walkSpeed: 1.3,
			walkClip: 'npc_walk',
			placeLabel: '码头西头',
			activity: '码头看早潮 · 观察近岸鱼情',
			idleClips: [ 'npc_inspect', 'idle_look_around_01', 'idle_breathe_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'早安！我在码头边看早潮呢——你鱼舱里有货的话，我这儿一样能现款收！',
				'清晨的海面最诚实，刚看见栈桥底下掠过好几群蓝纹石鲈。让我看看你的收获？',
				'起得真早，趁风还没起来正适合出港，鱼获直接交给我就行。',
			],
			idles: [
				'早潮刚涌上来，码头桩边就有一群贪嘴的蓝纹石鲈，先甩几竿试手气？',
				'我每天早上都来栈桥头透透气，等九点再回摊位铺碎冰。',
				'你看海面那层晨光，这种时候去浅滩或礁区准不会空手。',
			],
			barks: [
				'早潮的水色真清，码头底下正闹鱼呢。',
				'清晨海风顺得很，今天适合出远海！',
				'再吹会儿海风，待会儿就回摊位铺碎冰去。',
			],
		},
		setup: {
			node: 'joe_stall',
			localOffset: [ - 0.32, 0.06, 0.14 ],
			yawDelta: - 0.18,
			atStall: true,
			walkSpeed: 1.35,
			walkClip: 'npc_walk',
			placeLabel: '鱼摊',
			activity: '铺设碎冰 · 早市开档备货',
			idleClips: [ 'npc_inspect', 'idle_look_around_01', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'碎冰刚铺平，你正好赶上早市头一单！让我看看钓了什么鲜货。',
				'刚从码头走回来把秤挂稳，今早的新鲜鱼我给好价钱。',
				'早市开张啦！鱼舱里的货全拿上台来称吧。',
			],
			idles: [
				'刚把冰槽收拾利索，等你钓来早市第一筐鲜鱼呢。',
				'上午浅滩暖得快，条纹鲻鱼和笛鲷都肯咬钩。',
			],
			barks: [
				'碎冰铺匀了，今天肯定有大鱼上秤。',
				'早市刚开张，欢迎随时拿鱼来称！',
			],
		},
		day: {
			node: 'joe_stall',
			localOffset: [ 0.20, 0.06, 0.12 ],
			yawDelta: 0,
			atStall: true,
			walkSpeed: 1.3,
			walkClip: 'npc_walk',
			placeLabel: '鱼摊',
			activity: '看摊收鱼 · 现款结算',
			idleClips: [ 'idle_neutral_01', 'idle_look_around_01', 'idle_breathe_01', 'gestic_shrug_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01', 'gestic_shrug_01' ],
			greetings: [
				'让我看看你钓到了什么。价格公道，现款结算。',
				'日头正好，鱼舱装满了吗？放上秤来瞧瞧！',
				'外海风浪还稳吧？鲜鱼趁凉快交给我，当场结账。',
				'每次见你提着鱼舱回来，我的吊秤都要忙活一阵。',
			],
			idles: [
				'没鱼可卖？码头附近的蓝纹石鲈正咬钩呢。',
				'大白天去珊瑚礁或外海深水碰碰大货，运气好还能遇见传奇鱼。',
				'记得接几份港口悬赏或者看看鱼情，对症下饵效率翻倍。',
			],
			barks: [
				'鲜鱼现款结算，越重价钱越漂亮！',
				'日头高了，大鱼这会儿多半躲在深水或礁影里。',
			],
		},
		dusk: {
			node: 'dusk_joe',
			yaw: 1.25, // facing east-southeast toward Marta at dusk_marta & the golden sea
			atStall: false,
			walkSpeed: 1.2,
			walkClip: 'npc_walk',
			placeLabel: '东滩落日处',
			activity: '海滩吹晚风 · 与玛尔塔聊鱼情',
			idleClips: [ 'npc_smoke_rest', 'gestic_talk_relaxed_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01', 'gestic_shrug_01' ],
			greetings: [
				'夕阳真漂亮，我出来透透气——不过有鱼一样照收，不用等我回摊位！',
				'刚跟玛尔塔聊起今天的归港渔船，快让我看看晚潮钓到了什么大货！',
				'黄昏这一个钟头鱼最疯，满载而归了吧？',
			],
			idles: [
				'每天忙完白天，我就爱在东滩看会儿落日、跟玛尔塔唠两句。',
				'趁天还没黑透，黄昏的礁区最容易中黄尾笛鲷和黑鳍金枪鱼。',
			],
			barks: [
				'夕阳把整片海都染成橘红色了，真舍不得收摊。',
				'晚潮起了，待会儿八点以后海面上说不定还有蓝眼泪。',
			],
		},
		evening: {
			node: 'plaza_c',
			yaw: 0.4,
			atStall: false,
			walkSpeed: 1.2,
			walkClip: 'npc_walk',
			placeLabel: '渔村广场',
			activity: '渔村暖灯下纳凉 · 晚市闲聊',
			idleClips: [ 'npc_smoke_rest', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'在村口广场歇会儿脚，你夜钓回来了？我随身带着账本，一样收鱼！',
				'晚上渔村的灯一亮起来，吹着海风可真舒服——让我看看夜潮收获吧。',
				'刚上来喝口热茶，你要出货直接跟我说就行！',
			],
			idles: [
				'天黑以后去码头或者深海挂夜光软饵，大海鲢和大剑鱼最爱这口。',
				'我在渔村灯下坐会儿，十点半我就回摊位守夜班。',
			],
			barks: [
				'夜风带点咸味，村里的灯火真暖和。',
				'听说今晚外海的蓝眼泪亮得很，出海别忘了看船尾浪！',
			],
		},
		night: {
			node: 'joe_stall',
			localOffset: [ - 0.50, 0.06, 0.04 ],
			yawDelta: 0.18,
			atStall: true,
			walkSpeed: 1.2,
			walkClip: 'npc_walk',
			placeLabel: '鱼摊',
			activity: '油灯守摊 · 夜钓照常收鱼',
			idleClips: [ 'idle_breathe_01', 'npc_smoke_rest', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'夜钓辛苦了，摊顶油灯一直亮着，快把鲜货拿来称吧。',
				'夜里深水大物多，凑到油灯下来让我瞧瞧你的战利品。',
				'不管多晚回港，我的油灯和冰槽都替你留着。',
			],
			idles: [
				'夜深了风凉，挂上夜光软饵去码头或深水常有惊喜。',
				'港口的灯一盏都没熄，你什么时候回港我都在。',
			],
			barks: [
				'油灯暖烘烘的，专等夜钓的船长回港。',
				'夜里听着海浪声守摊，倒也不觉得困。',
			],
		},
		storm: {
			node: 'joe_stall',
			localOffset: [ - 0.15, 0.06, - 0.08 ],
			yawDelta: 0.05,
			atStall: true,
			walkSpeed: 1.9,
			walkClip: 'npc_brisk',
			placeLabel: '鱼摊檐下',
			activity: '疾步避雨 · 檐下照常收鱼',
			idleClips: [ 'gestic_shrug_01', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_shrug_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'这雨下得可真密！不过雨潮里大鱼最肯开口，让我看看战果。',
				'快到铁皮檐下躲会儿雨，鱼获交给我称重就行！',
				'刚才急匆匆跑回摊位压篷布，好在没淋湿碎冰——你收获怎么样？',
			],
			idles: [
				'雨天海面闷，鱼反而爱贴边觅食；出海的话记得多留心风浪和抛锚。',
				'我把篷布压严实了，等雨小点或者现在去近岸试试都行。',
			],
			barks: [
				'好大的雨！幸好铁皮棚顶挡得住。',
				'雨天鱼口旺，可出海一定得系稳了！',
			],
		},
	},
	marta: {
		morning: {
			node: 'pier_head_e',
			yaw: 1.45, // looking toward the moored fishing boat beside the east pier head
			atStall: false,
			walkSpeed: 1.3,
			walkClip: 'npc_walk',
			placeLabel: '码头泊位',
			activity: '巡检码头泊位 · 查看缆绳与船况',
			idleClips: [ 'npc_inspect', 'idle_look_around_01', 'idle_breathe_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'早安，船长！我来码头看看系缆和船况——需要加油、买饵或升级装备随时开口！',
				'清晨海况稳，我顺手检查了下泊位，你的船状态很好。今天打算升级哪件家伙？',
				'趁着早潮风轻，先把油箱和专用鱼饵备齐再出海吧。',
			],
			idles: [
				'我每天早起都会来码头转一圈，看看系缆紧不紧、油桶够不够用。',
			],
			barks: [
				'缆绳系得挺牢，今天海况适合跑一趟远海。',
				'早安船长！出海前记得查查油表和鱼饵库存。',
			],
		},
		setup: {
			node: 'marta_stall',
			localOffset: [ - 0.55, 0, - 0.80 ],
			yawDelta: 0.25,
			atStall: true,
			walkSpeed: 1.35,
			walkClip: 'npc_walk',
			placeLabel: '船具店',
			activity: '整理竿架 · 清点早班补给',
			idleClips: [ 'npc_inspect', 'idle_look_around_01', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'刚从码头巡检回来，鱼竿、碳氟线和各色鱼饵都摆整齐了，挑挑看？',
				'早班补给刚点完，柴油桶也满着呢。你需要什么？',
			],
			idles: [
				'早上的鱼饵最新鲜，挑几份活饵或礁蟹膏带上船吧。',
			],
			barks: [
				'工具箱、钓线和柴油都齐了，随时开张！',
			],
		},
		day: {
			node: 'marta_stall',
			localOffset: [ 0, 0, - 0.75 ],
			yawDelta: 0,
			atStall: true,
			walkSpeed: 1.3,
			walkClip: 'npc_walk',
			placeLabel: '船具店',
			activity: '看店营业 · 船具与燃油补给',
			idleClips: [ 'idle_neutral_01', 'idle_look_around_01', 'idle_breathe_01', 'gestic_shrug_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_talk_relaxed_01', 'gestic_shrug_01' ],
			greetings: [
				'鱼线、渔轮、大鱼舱，还有柴油。你需要什么？',
				'船坞工具都齐着呢，想升级装备还是给船换身新涂装？',
				'打算挑战远海传奇鱼的话，80 磅深海碳氟线和好渔轮少不了。',
				'油箱见底前记得回来找我补柴油，别漂在半路啦。',
			],
			idles: [
				'鱼线、渔轮、大鱼舱，还有柴油。你需要什么？',
			],
			barks: [
				'想换船型、改涂装或者补柴油，随时来我这儿！',
				'金属米诺永久可用，跑远海带上特别省心。',
			],
		},
		dusk: {
			node: 'dusk_marta',
			yaw: - 1.35, // facing west-southwest toward Joe at dusk_joe & sunset
			atStall: false,
			walkSpeed: 1.25,
			walkClip: 'npc_walk',
			placeLabel: '东滩落日处',
			activity: '海滩串门 · 与乔共赏落日',
			idleClips: [ 'gestic_talk_neutral_01', 'npc_smoke_rest', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'趁傍晚凉快，过来跟乔聊聊今天的渔获——你要补装备或加油，我现在也能给你办！',
				'天快擦黑了，准备夜航的话别忘了甲板照明、柴油和夜光软饵。',
				'傍晚的海风最惬意，顺便聊聊你的船需要加点什么配置？',
			],
			idles: [
				'傍晚风向容易变，出远海前记得留够返航柴油。',
			],
			barks: [
				'傍晚出来走走真舒服，这片湾的晚霞怎么看都看不腻。',
				'天黑前把甲板灯和夜光软饵备好，夜钓特别过瘾。',
			],
		},
		evening: {
			node: 'marta_stall',
			localOffset: [ 0.45, 0, - 0.78 ],
			yawDelta: - 0.22,
			atStall: true,
			walkSpeed: 1.25,
			walkClip: 'npc_walk',
			placeLabel: '船具店',
			activity: '核对柴油桶 · 准备夜航补给',
			idleClips: [ 'npc_inspect', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'刚回船具店点完柴油桶。准备夜航看蓝眼泪的话，油和夜光饵我都备好了。',
				'夜幕刚落，外海静得很，需要加满柴油或升级甲板灯吗？',
			],
			idles: [
				'刚把夜航灯和油桶核对了一遍，随时可以出发。',
			],
			barks: [
				'柴油桶清点完毕，今晚出夜海的船不用愁油料。',
			],
		},
		night: {
			node: 'marta_stall',
			localOffset: [ - 0.48, 0, - 0.90 ],
			yawDelta: 0.20,
			atStall: true,
			walkSpeed: 1.2,
			walkClip: 'npc_walk',
			placeLabel: '船具店',
			activity: '灯下值班 · 夜航随时补给',
			idleClips: [ 'idle_breathe_01', 'npc_smoke_rest', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'夜航船长，欢迎回港。油桶和工具都在灯下，随时可以补给。',
				'夜深了，要是打算去深海蹲大剑鱼，夜光软饵和重磅线最趁手。',
				'港口灯一直亮着，不管几点回来都能加油换装备。',
			],
			idles: [
				'夜间灯塔和港口灯都亮着，缺柴油或鱼线尽管开口。',
			],
			barks: [
				'夜航记得按 C 开启定速巡航，省力又稳当。',
				'灯下清点完最后几盒鱼饵，随时欢迎夜归的船长。',
			],
		},
		storm: {
			node: 'marta_stall',
			localOffset: [ 0.22, 0, - 0.86 ],
			yawDelta: - 0.10,
			atStall: true,
			walkSpeed: 1.9,
			walkClip: 'npc_brisk',
			placeLabel: '船具店',
			activity: '疾步护货 · 雨航整备',
			idleClips: [ 'gestic_shrug_01', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_shrug_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'风浪起来了！想顶雨出远海，建议把引擎、海锚技巧和重磅碳氟线都备齐。',
				'刚小跑回来把绳索和工具箱盖好防潮——需要加固装备还是加满油？',
				'雨势这么急，大船稳航改装和足额燃油最能保平安。',
			],
			idles: [
				'雷雨天海面颠簸，强效鱼线与好引擎能让你稳妥不少。',
			],
			barks: [
				'这阵雨来得真急，赶紧把钓线和工具箱护好！',
				'风浪里钓鱼别忘了按 K 抛锚稳住船身。',
			],
		},
	},
	otto: {
		morning: {
			node: 'beach_east',
			yaw: 0.2,
			atStall: false,
			walkSpeed: 1.15,
			walkClip: 'npc_walk',
			placeLabel: '东岸沙滩',
			activity: '巡查东岸潮坪 · 观察早潮礁盘',
			idleClips: [ 'npc_inspect', 'idle_look_around_01', 'idle_breathe_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01', 'gestic_shrug_01' ],
			greetings: [
				'早安，年轻船长！我刚沿着东滩走了一圈，低潮时礁盘上满是海胆和花蛤，退潮别错过赶海。',
				'月亮牵着潮水走，每过十二小时二十五分转一轮——早起看水痕最准不过。',
				'我年轻时在西边灯塔值过十年班，清晨的海雾散得快，正适合开船去礁区。',
			],
			idles: [
				'看潮水退下来的速度，今天是大潮还是小潮一眼就分得出来。',
			],
			barks: [
				'退潮后的礁盘底下藏着不少活沙蚕和珍珠鲍呢。',
				'早安！听这浪声，今天外海的涌浪挺规整。',
			],
		},
		setup: {
			node: 'plaza_s',
			yaw: 0.5,
			atStall: false,
			walkSpeed: 1.15,
			walkClip: 'npc_walk',
			placeLabel: '渔村广场',
			activity: '村口修补渔网 · 整理旧海图',
			idleClips: [ 'npc_inspect', 'idle_neutral_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'趁太阳还没毒，在村口补补网。想打听潮汐时刻、礁盘赶海还是远海传奇鱼，尽管问我！',
				'我这老骨头不出远海喽，不过整片海湾的暗礁吃水深浅我都记在脑子里。',
			],
			idles: [
				'好绳子得泡过盐水晒透才结实，开船前别忘了查查油表和鱼饵。',
			],
			barks: [
				'这几股旧尼龙绳晒干还能再捆两排浮标。',
				'上午风轻，正适合顺着潮水出港试竿。',
			],
		},
		day: {
			node: 'pier_entry',
			standOffset: [ - 3.4, - 4.8 ], // stand on open sand beside pier steps (51.6, -64.8), never blocking walkway
			yaw: 0.72,
			atStall: false,
			walkSpeed: 1.15,
			walkClip: 'npc_walk',
			placeLabel: '码头入口旁',
			activity: '栈桥口值守 · 播报潮汐与海况',
			idleClips: [ 'idle_look_around_01', 'npc_smoke_rest', 'idle_neutral_01', 'gestic_shrug_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01', 'gestic_shrug_01' ],
			greetings: [
				'要出海啦？站这儿吹海风正好给你报一遍潮位和风向——涨潮鱼往浅滩挤，低潮船过暗礁当心吃水！',
				'听见码头木桩响了吗？涨潮时蓝纹石鲈和黄尾笛鲷最爱围着桩脚打转。',
				'远海深水里偶有蓝枪鱼、大剑鱼和旗鱼出没，挑准高潮或雨天、挂对路亚或活饵再出击。',
			],
			idles: [
				'我每天白天都在栈桥口转转，看船进进出出比在屋里坐着痛快。',
			],
			barks: [
				'海湾风向稳得很，顺风抛竿能多甩出好几米！',
				'开远海大船过浅礁时可得盯着水深，低潮容易擦底。',
			],
		},
		dusk: {
			node: 'pier_head_w',
			yaw: - 0.65,
			atStall: false,
			walkSpeed: 1.1,
			walkClip: 'npc_walk',
			placeLabel: '码头西头',
			activity: '码头西头眺望灯塔 · 听晚潮',
			idleClips: [ 'npc_smoke_rest', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'每天黄昏我都爱走到码头西头，看看西边孤岛上的归航灯塔有没有按时亮起。',
				'夕阳快落海了——灯塔顶上那架老黄铜望远镜还能扫见远海鲸影和活跃鱼群呢。',
				'黄昏这会儿海水刚凉下来，岸边漂流瓶和夜光鱼情都快苏醒了。',
			],
			idles: [
				'当年我爬那六十级旋梯上灯塔给煤油灯添油，一晃三十年过去喽。',
			],
			barks: [
				'西边灯塔的影子拉得老长了，快入夜咯。',
				'晚潮退下去时，西滩潮池的贝壳全都亮闪闪的。',
			],
		},
		evening: {
			node: 'plaza_s',
			yaw: - 0.35,
			atStall: false,
			walkSpeed: 1.1,
			walkClip: 'npc_walk',
			placeLabel: '渔村广场',
			activity: '渔村暖灯下与乔话家常',
			idleClips: [ 'gestic_talk_relaxed_01', 'npc_smoke_rest', 'idle_breathe_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'刚跟乔在村口暖灯下聊起今早的鱼情呢！夜里海面要是亮起蓝眼泪，开船出去转一圈准值回票价。',
				'天黑以后深水大剑鱼和大海鲢最肯开口，挂上夜光软饵别忘了开甲板灯。',
			],
			idles: [
				'渔村晚上亮起灯，听着海浪聊天最解乏。',
			],
			barks: [
				'乔，今天鱼摊的冰够用吧？我看归港的船不少！',
				'今晚星空透亮，说不定还能瞧见流星划过海面。',
			],
		},
		night: {
			node: 'bw_72',
			standOffset: [ - 2.6, 2.0 ], // stand on open sand beside boardwalk (52.0, -70.0), never blocking path
			yaw: 0.95,
			atStall: false,
			walkSpeed: 1.05,
			walkClip: 'npc_walk',
			placeLabel: '木栈道灯下',
			activity: '栈道暖灯下听夜潮 · 守望归船',
			idleClips: [ 'idle_breathe_01', 'npc_smoke_rest', 'idle_neutral_01' ],
			talkClips: [ 'gestic_talk_relaxed_01', 'gestic_talk_neutral_01' ],
			greetings: [
				'夜深啦，船长！我在木栈道灯下再坐一会儿，有需要查潮位或听听老故事随时找我。',
				'夜航记住 C 键定速巡航、K 键抛锚，拉响空格雾笛说不定还能听见座头鲸回鸣。',
			],
			idles: [
				'夜里的海最诚实，听潮声就能听出明天起不起风。',
			],
			barks: [
				'港湾夜灯亮堂堂的，夜钓归港一眼就能认准方向。',
				'听这潮声，下一轮涨潮就快推上沙滩了。',
			],
		},
		storm: {
			node: 'plaza_s',
			yaw: 0.3,
			atStall: false,
			walkSpeed: 1.85,
			walkClip: 'npc_brisk',
			placeLabel: '渔村屋檐下',
			activity: '疾步回村避雨 · 关注风暴海况',
			idleClips: [ 'gestic_shrug_01', 'idle_breathe_01', 'idle_look_around_01' ],
			talkClips: [ 'gestic_talk_neutral_01', 'gestic_shrug_01', 'gestic_talk_relaxed_01' ],
			greetings: [
				'哎哟，这阵风暴雨来得真猛！雨天大鱼虽然狂咬，可出海一定系稳了——翻船搁浅别慌，长按 X 两秒能免费救援回港！',
				'我这件老油布雨衣扛过几十场飓风，不过雷暴天还是建议等风头小点再潜深海。',
			],
			idles: [
				'听雷声和闪电隔了几秒，就能估出雷暴云离海湾多远。',
			],
			barks: [
				'雨点砸得木栈道啪啪响，快进屋檐躲躲！',
				'风暴过后海里常有奇遇，等雨停记得去沉船那边瞧瞧！',
			],
		},
	},
};

// Two-person dusk banter exchanged when Joe & Marta meet up on the east beach (17:30-20:00)
export const DUSK_BANTER = [
	[
		{ speaker: '玛尔塔', line: '今天柴油走得真快，跑去珊瑚礁和外海的船比往常多。' },
		{ speaker: '乔', line: '那是好事啊，待会儿归港我就得再多备两桶碎冰了。' },
	],
	[
		{ speaker: '乔', line: '你刚才在码头看见那头座头鲸的尾迹了吗？离湾口比上礼拜更近了。' },
		{ speaker: '玛尔塔', line: '看见了，听说拉响雾笛它还会回声打招呼呢。' },
	],
	[
		{ speaker: '玛尔塔', line: '西边灯塔亮起来的时候，整条沙滩看起来都踏实多了。' },
		{ speaker: '乔', line: '可不是嘛，晚上归港的船远远就能认出家门。' },
	],
];

// Two-person evening banter when Joe & Otto meet under the village plaza lanterns (20:00-22:30)
export const EVENING_BANTER = [
	[
		{ speaker: '奥托', line: '乔，我看今晚这潮水落得干脆，明天一早东岸礁盘准能捡着大鲍鱼。' },
		{ speaker: '乔', line: '你这老海狗的眼睛比潮汐表还准，明早我也早点去码头瞅瞅鱼群！' },
	],
	[
		{ speaker: '乔', line: '听说年轻船长连远海深水都闯进去了，说不定哪天真能拖条蓝枪鱼回来。' },
		{ speaker: '奥托', line: '哈哈，要是真钓上来，我得把当年灯塔日志里画的那张旗鱼图翻出来比比！' },
	],
	[
		{ speaker: '奥托', line: '夜里海面泛起蓝眼泪的时候，船尾划出来的浪花就像银河一样。' },
		{ speaker: '乔', line: '可不是，吹着村口晚风看海，一天的累劲全散了。' },
	],
];

export function routinePhase( hour = 12, { rain = 0, thunderstorm = false } = {} ) {

	if ( thunderstorm || rain >= 0.35 ) return 'storm';
	const h = Number.isFinite( hour ) ? ( ( hour % 24 ) + 24 ) % 24 : 12;
	if ( h >= 5 && h < 9 ) return 'morning';
	if ( h >= 9 && h < 11 ) return 'setup';
	if ( h >= 11 && h < 17.5 ) return 'day';
	if ( h >= 17.5 && h < 20 ) return 'dusk';
	if ( h >= 20 && h < 22.5 ) return 'evening';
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
	const { hasCatch = false, hasLegendary = false, fuelLow = false, seed = 0, walking = false } = ctx;
	const pick = ( arr ) => arr[ Math.abs( Math.floor( seed ) ) % arr.length ];

	if ( walking ) {

		return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			placeLabel: routine.placeLabel,
			activity: `正前往${ routine.placeLabel } · ${ routine.activity }`,
			line: npcId === 'joe'
				? `正往${ routine.placeLabel }走呢，不过咱边走边聊——有鱼我随时照收！`
				: npcId === 'otto'
					? `正溜达去${ routine.placeLabel }呢，边走边给你说说眼下的潮汐和海况吧！`
					: `我正赶去${ routine.placeLabel }，刚好遇上你，需要补给或改装现在就能办！`,
		};

	}

	if ( npcId === 'joe' ) {

		if ( hasLegendary ) return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			placeLabel: routine.placeLabel,
			activity: routine.activity,
			line: '天哪——这是远海传奇巨物！快抬上冰台，整个港口都要沸腾了！',
		};
		return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			placeLabel: routine.placeLabel,
			activity: routine.activity,
			line: hasCatch ? pick( routine.greetings ) : pick( routine.idles ),
		};

	}

	if ( npcId === 'marta' ) {

		if ( fuelLow ) return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			placeLabel: routine.placeLabel,
			activity: routine.activity,
			line: '你的油表见底啦，先把柴油加满再考虑跑远海吧。',
		};
		return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			placeLabel: routine.placeLabel,
			activity: routine.activity,
			line: pick( routine.greetings ),
		};

	}

	if ( npcId === 'otto' ) {

		if ( Number.isFinite( ctx.tide ) && ctx.tide <= - 0.20 ) return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			placeLabel: routine.placeLabel,
			activity: routine.activity,
			line: '眼下正逢退潮低位！西滩潮池和东岸礁盘都露出来了，快按 M 找「贝」标记步行去赶海，顺手能捡活饵和金币！',
		};
		return {
			phase: routine.phase,
			phaseLabel: routine.phaseLabel,
			placeLabel: routine.placeLabel,
			activity: routine.activity,
			line: pick( routine.greetings ),
		};

	}

	return {
		phase: routine.phase,
		phaseLabel: routine.phaseLabel,
		placeLabel: routine.placeLabel,
		activity: routine.activity,
		line: pick( routine.greetings ),
	};

}

const NPC_SPEAKERS = { joe: '乔', marta: '玛尔塔', otto: '奥托' };

export function pickNpcBark( npcId, env = {}, seed = 0 ) {

	const routine = getNpcRoutine( npcId, env );
	if ( ! routine?.barks?.length ) return null;
	const line = routine.barks[ Math.abs( Math.floor( seed ) ) % routine.barks.length ];
	return { speaker: NPC_SPEAKERS[ npcId ] || npcId, line, phase: routine.phase, placeLabel: routine.placeLabel };

}
