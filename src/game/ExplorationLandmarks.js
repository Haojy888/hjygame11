export const LIGHTHOUSE = { x: - 190, z: 238, baseY: 4.2, deckY: 2.4, steps: 60, rise: 0.22, stairRadius: 2.35 };
export const COASTAL_SITES = {
	dolphin: { x: 96, z: 128, name: '海豚巡游水域', icon: '≈', hint: '慢速航行观察海豚伴游；潜水后 P 取景、G 拍摄' },
	moray: { x: - 124, z: 119, name: '海鳗礁洞', icon: '◉', hint: '沿礁底寻找圆形洞口，L 开灯观察；P 取景、G 拍摄' },
	seahorse: { x: - 53, z: 139, name: '海马草庭', icon: '◉', hint: '海草间有三只海马，靠近到约 3 米拍摄' },
	whalebones: { x: 160, z: 325, name: '鲸落骨廊', icon: '⌒', hint: '下潜沿肋骨拱廊穿行，L 开灯、P 取景、G 拍摄' },
};

// Spyglass overlook targets visible from the lighthouse top gallery.
export const SPYGLASS_TARGETS = {
	whale: {
		id: 'whale',
		name: '远海鲸影航道',
		icon: '鲸',
		color: '#88d8f0',
		fallback: { x: - 95, y: 1.5, z: 420 },
		hint: '望远镜标记 · 座头鲸常在这片远海浮出水面与跃水，可减速观鲸',
		storyTitle: '守塔人手记 · 其一：秋潮里的白尾',
		storyText: '“每年季风转轻的时候，那头背上有浅痕的座头鲸都会顺着深水沟游过。我从灯室的铜镜里看它跃起三次，就知道海湾这季的鱼群不会少。”',
	},
	shoal: {
		id: 'shoal',
		name: '远海活跃鱼群',
		icon: '鱼',
		color: '#ffd284',
		fallback: { x: - 55, y: 0.5, z: 430 },
		hint: '望远镜标记 · 海面泛起银色沸水，附近垂钓咬钩更快且更容易遇到远海传奇巨物',
		storyTitle: '守塔人手记 · 其二：深水涌浪与枪鱼',
		storyText: '“白浪线再往外两百米，海底猛然跌下去。晴天大潮或是起雨之前，常能看见蓝枪鱼和旗鱼追着饵球劈开水面——老船长管那里叫‘银背航道’。”',
	},
	drifter: {
		id: 'drifter',
		name: '外海漂流信标木',
		icon: '漂',
		color: '#d8c095',
		fallback: { x: - 115, y: 0.4, z: 325 },
		hint: '望远镜标记 · 外海流带聚集的旧航道浮木与漂流物，标示着退潮时的离岸流向',
		storyTitle: '守塔人手记 · 其三：被海流送回的木牌',
		storyText: '“风浪过后，西礁外侧的回流总会把漂流木拢成一线。有回我捡到半块被盐霜啃白的船舷木，送回港口时，乔一眼就认出那是三十年前修码头剩下的料。”',
	},
	beaconLine: {
		id: 'beaconLine',
		name: '航道叠标线',
		icon: '标',
		color: '#a7e6c2',
		fallback: { x: - 155, y: 1.5, z: 185 },
		hint: '望远镜标记 · 一号与二号红浮标连成归航引导线，夜里顺着灯光即可避开礁盘',
		storyTitle: '守塔人手记 · 其四：留在铁箱里的备用电池',
		storyText: '“等我腿脚不再利索，也许就没法每天爬这六十级旋梯了。我把备用蓄电池和接线图留在顶层控制箱里——愿下一位登塔的人，帮海湾重新亮起这盏灯。”',
	},
};

export const SPYGLASS_TARGET_IDS = Object.keys( SPYGLASS_TARGETS );
export const KEEPER_EPILOGUE = {
	title: '守塔人手记 · 终章：守望海湾的人',
	text: '灯塔的备用电源重新接通，四处海面坐标也再次写进了值班簿。每当暮色漫过礁石，这束旋转的暖光总会先一步照亮归航者的船首。获得纪念称号「守望灯塔人」。',
};

export const freshLandmarks = () => ( { lighthouseLit: false } );
export const normalizeLandmarks = value => ( { lighthouseLit: value?.lighthouseLit === true } );

export const freshLighthouseLog = () => ( { spotted: [], noteRead: false } );
export function normalizeLighthouseLog( value ) {

	const raw = value && typeof value === 'object' ? value : {};
	const spotted = SPYGLASS_TARGET_IDS.filter( ( id ) => Array.isArray( raw.spotted ) && raw.spotted.includes( id ) );
	return { spotted, noteRead: raw.noteRead === true };

}

export function isLighthouseKeeperComplete( state ) {

	return !! state?.landmarks?.lighthouseLit && ( state?.lighthouseLog?.spotted?.length || 0 ) >= SPYGLASS_TARGET_IDS.length;

}
