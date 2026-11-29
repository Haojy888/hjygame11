// Collectible floating drift bottles scattered across the bay, reefs and offshore lanes.
// Each bottle holds a short coastal letter + small salvage reward + practical hint about Tidewater's world.

export const DRIFT_BOTTLE_BONUS = 120;
export const DRIFT_BOTTLE_TITLE = '潮声拾信人';

export const DRIFT_BOTTLES = [
	{
		id: 'bay-dawn',
		x: 12,
		z: - 16,
		zone: '港湾西浅滩',
		title: '第一封潮汐便签',
		author: '乔 · 多年前',
		reward: 15,
		hint: '低潮（约 6 时与 18 时）时，西岬岩壁下会露出平时被淹没的石窟入口。',
		letter: '如果你在港湾里捡到这只瓶子，说明今天的流向正好往沙滩送。退潮的时候记得往西边石壁走走，浪退下去以后，石头会替人说出藏了好些年的旧话。',
	},
	{
		id: 'pier-drift',
		x: 92,
		z: 12,
		zone: '码头东侧漂流带',
		title: '关于夜钓与蓝眼泪',
		author: '气象站实习生',
		reward: 20,
		hint: '20 时后驾船劈开海浪，船尾浪、岸边碎浪与鲸鱼拍水处会泛起幽蓝的「蓝眼泪」荧光。',
		letter: '记录员不信我昨晚看见整条船尾浪都在发蓝光。其实是夜光藻受浪花扰动放出的冷光——夜里八点以后，把船开出码头，回头看看螺旋桨划出的尾巴，整片海像流淌着银河。',
	},
	{
		id: 'reef-edge',
		x: - 48,
		z: 34,
		zone: '珊瑚礁东缘',
		title: '老船匠给玛尔塔的草图',
		author: '老船匠霍克',
		reward: 20,
		hint: '停在礁区钓鱼怕被浪推走？在船舵或甲板按 K 就能放下海锚定船。',
		letter: '丫头，船壳我给你留足了干舷和压浪肋骨。以后来的钓手若是嫌浪涌把船推离礁边，叫他们记着顺手丢下海锚——链子留几米余量，船随浪点头，线却稳如岸上。',
	},
	{
		id: 'west-cove',
		x: - 138,
		z: 18,
		zone: '西岬外湾',
		title: '退潮后的石刻拓本',
		author: '测绘船水手',
		reward: 25,
		hint: '使用专用鱼饵（礁石蟹膏 / 活体小沙丁 / 夜光软饵 / 金属米诺）可显著提高目标鱼咬钩率，持竿按 Q 切换。',
		letter: '我们在西湾停了三天等风停。老渔夫教了我个窍门：别拿同一种虾饵钓遍整片海。礁区挂蟹膏，外海抛金属米诺，夜里换夜光软饵，鱼自己会挑认识的客人。',
	},
	{
		id: 'east-lantern',
		x: 158,
		z: 42,
		zone: '东岸灯影海面',
		title: '夜航归港歌谣',
		author: '不知名老渔民',
		reward: 25,
		hint: '晴朗的夜晚仰望星空，偶尔能看见流星划过；在船舵按 C 还可开启定速保向巡航。',
		letter: '“灯塔转一圈，流星落东湾；锁好航向舵，听浪把家还。” 夜航最舒服的时刻不是冲刺，是把航向定稳，让船自己劈开蓝眼泪，你只管抬头数星星。',
	},
	{
		id: 'deep-billfish',
		x: 28,
		z: 205,
		zone: '远海蓝枪鱼航道',
		title: '追寻蓝枪鱼的旧笔记',
		author: '远海猎手阿伦',
		reward: 30,
		hint: '解锁深海并换上高磅线后，在远海配合活饵、路亚或夜光饵有机会钓获蓝枪鱼、大剑鱼与太平洋旗鱼。',
		letter: '蓝枪鱼爱日光和金属闪光，大剑鱼偏偏等夜深才上浮觅食，旗鱼则在雷雨和活饵的骚动里现身。若你的浮漂猛地扎下去，半秒内果断提竿，能先挫掉它一大截气力。',
	},
	{
		id: 'whale-route',
		x: 138,
		z: 255,
		zone: '座头鲸巡游带',
		title: '守塔人的雾笛约定',
		author: '旧灯塔守望者',
		reward: 30,
		hint: '在船舵按 空格 鸣放雾笛，若附近有座头鲸或海鸥，它们会回声呼应你。',
		letter: '那头座头鲸每年秋天都绕着外海转。后来我发现，只要在它游近时拉响一声低沉的雾笛，过上一两秒，海面那头就会传来一声悠长的回响——它一直记得港口的礼节。',
	},
	{
		id: 'abyss-rim',
		x: - 52,
		z: 345,
		zone: '深渊海脊边缘',
		title: '写给下一位潮汐船长',
		author: '潮汐海岸纪念瓶',
		reward: 35,
		hint: '集齐全部 8 只漂流瓶已解锁「潮声拾信人」称号与纪念赏金！',
		letter: '能把船开到深渊边缘还能拾起这最后一只瓶子的人，早已把这座岛的潮汐、灯塔、风暴和星光都装进了心里。愿你的油箱常满，钓线不断，每次出港都有好风相送。',
	},
];

export const DRIFT_BOTTLE_IDS = DRIFT_BOTTLES.map( ( b ) => b.id );
export const DRIFT_BOTTLE_MAP = Object.fromEntries( DRIFT_BOTTLES.map( ( b ) => [ b.id, b ] ) );

export function freshDriftBottles() {

	return { found: [], rewarded: false };

}

export function normalizeDriftBottles( value ) {

	const src = value && typeof value === 'object' ? value : {};
	const raw = Array.isArray( src.found ) ? src.found : [];
	const found = DRIFT_BOTTLE_IDS.filter( ( id ) => raw.includes( id ) );
	return {
		found,
		rewarded: src.rewarded === true && found.length === DRIFT_BOTTLE_IDS.length,
	};

}
