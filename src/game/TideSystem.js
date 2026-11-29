// Unified World Environment State: Time + Lunar M2 Tide (12h 25m) + Weather + Wind.
// One shared state drives sea level (G.seaLevel), wave amplitude modulation, cast wind drift,
// shallows fish migration, boat reef-clearance warnings, coastal surf audio, and low-tide foraging.

export const LUNAR_TIDE_PERIOD_H = 12 + 25 / 60; // 12h 25m (12.4167 h) real M2 semidiurnal lunar cycle
export const LUNAR_MONTH_DAYS = 29.53;
export const TIDE_SLEW_RATE = 0.04; // m/s max seaLevel rate (safe for rigid-body boats)

// 5 verified real intertidal reef flats / sandbars on TerrainData (ground height -0.25..-0.04 m):
// submerged underwater at high tide (+0.65 m), physically exposed on foot at low tide (<= -0.28 m).
export const TIDAL_FORAGE_SITES = [
	{
		id: 'west_tidepool',
		name: '西滩潮池',
		zone: '码头西侧退潮坪',
		x: 26, z: - 38,
		reward: 16,
		baitId: 'live',
		baitCount: 2,
		finds: [ '紫壳海胆', '鲜花蛤', '肥活沙蚕' ],
	},
	{
		id: 'east_reef_flat',
		name: '东岸礁盘',
		zone: '船具店南侧礁坪',
		x: 92, z: - 44,
		reward: 22,
		baitId: 'crab',
		baitCount: 2,
		finds: [ '九孔珍珠鲍', '礁石寄居蟹', '彩斑海螺' ],
	},
	{
		id: 'west_bay_shelf',
		name: '西湾退潮坪',
		zone: '西海湾浅滩礁带',
		x: - 52, z: - 38,
		reward: 20,
		baitId: 'live',
		baitCount: 2,
		finds: [ '野生青口贝', '绯红海星', '海藻玉螺' ],
	},
	{
		id: 'far_west_ledge',
		name: '远西礁台',
		zone: '西岸外沿低潮礁架',
		x: - 154, z: - 38,
		reward: 28,
		baitId: 'crab',
		baitCount: 2,
		finds: [ '深紫马粪胆', '银纹珍珠贝', '厚壳礁蟹' ],
	},
	{
		id: 'east_cape_bar',
		name: '东岬沙洲',
		zone: '东岬角退潮沙洲',
		x: 146, z: - 50,
		reward: 26,
		baitId: 'glow',
		baitCount: 2,
		finds: [ '夜光潮汐贝', '琥珀海螺', '银鳞沙蚕' ],
	},
];

export const TIDAL_FORAGE_MAP = Object.fromEntries( TIDAL_FORAGE_SITES.map( ( s ) => [ s.id, s ] ) );
export const TIDAL_FORAGE_IDS = TIDAL_FORAGE_SITES.map( ( s ) => s.id );

export const freshTidalForage = () => ( { total: 0, lastCycle: - 1, collectedInCycle: [], finds: {} } );

export function normalizeTidalForage( raw ) {

	const r = raw && typeof raw === 'object' ? raw : {};
	const total = Number.isSafeInteger( r.total ) && r.total >= 0 ? r.total : 0;
	const lastCycle = Number.isSafeInteger( r.lastCycle ) ? r.lastCycle : - 1;
	const collectedInCycle = Array.isArray( r.collectedInCycle )
		? [ ...new Set( r.collectedInCycle.filter( ( id ) => Object.hasOwn( TIDAL_FORAGE_MAP, id ) ) ) ]
		: [];
	const finds = {};
	if ( r.finds && typeof r.finds === 'object' ) {

		for ( const [ k, v ] of Object.entries( r.finds ) ) {

			if ( typeof k === 'string' && k.length <= 24 && Number.isSafeInteger( v ) && v > 0 ) finds[ k ] = v;

		}

	}
	return { total, lastCycle, collectedInCycle, finds };

}

export function lunarTideAmplitude( lunarDay = 0 ) {

	const d = Number.isFinite( lunarDay ) ? lunarDay : 0;
	// Spring-neap modulation (every ~14.77 days): 0.52 m neap .. 0.68 m spring
	return 0.60 + 0.08 * Math.cos( ( d / ( LUNAR_MONTH_DAYS * 0.5 ) ) * Math.PI * 2 );

}

export function formatClockHour( hour ) {

	const h = ( ( hour % 24 ) + 24 ) % 24;
	const hh = Math.floor( h );
	const mm = Math.floor( ( h - hh ) * 60 );
	return `${ String( hh ).padStart( 2, '0' ) }:${ String( mm ).padStart( 2, '0' ) }`;

}

// Evaluate true 12h 25m (M2) lunar semidiurnal tide at continuous world time.
export function lunarTideAt( hour = 12, day = 0 ) {

	const h = Number.isFinite( hour ) ? ( ( hour % 24 ) + 24 ) % 24 : 12;
	const d = Number.isFinite( day ) ? Math.max( 0, day ) : 0;
	const totalHours = d * 24 + h;
	const omega = ( Math.PI * 2 ) / LUNAR_TIDE_PERIOD_H;
	const amp = lunarTideAmplitude( d + h / 24 );
	const theta = totalHours * omega;
	const level = amp * Math.cos( theta );
	const rateMPerHr = - amp * omega * Math.sin( theta ); // m/hr (+ rising, - falling)

	let trend = 'slack';
	if ( rateMPerHr > 0.06 ) trend = 'rising';
	else if ( rateMPerHr < - 0.06 ) trend = 'falling';

	let phase = 'mid';
	let phaseLabel = '平潮';
	if ( level >= 0.35 ) { phase = 'high'; phaseLabel = '满潮'; }
	else if ( level <= - 0.35 ) { phase = 'low'; phaseLabel = '枯潮'; }
	else if ( trend === 'rising' ) { phase = 'rising'; phaseLabel = '涨潮'; }
	else if ( trend === 'falling' ) { phase = 'falling'; phaseLabel = '落潮'; }

	// Time until next high or low extreme (half-cycle ticks at k * PI)
	const halfCycles = totalHours / ( LUNAR_TIDE_PERIOD_H * 0.5 );
	const nextHalf = Math.floor( halfCycles ) + 1;
	const inHours = ( nextHalf - halfCycles ) * ( LUNAR_TIDE_PERIOD_H * 0.5 );
	const nextKind = nextHalf % 2 === 0 ? 'high' : 'low';
	const nextClock = ( h + inHours ) % 24;

	const cycleId = Math.floor( ( totalHours + LUNAR_TIDE_PERIOD_H * 0.5 ) / LUNAR_TIDE_PERIOD_H );
	const springFactor = ( amp - 0.52 ) / 0.16; // 0 neap .. 1 spring

	return {
		hour: h,
		day: d,
		totalHours,
		amplitude: amp,
		level,
		rateMPerHr,
		trend,
		phase,
		phaseLabel,
		springFactor,
		springLabel: springFactor >= 0.65 ? '大潮' : springFactor <= 0.35 ? '小潮' : '中潮',
		exposedFlats: level <= - 0.20,
		cycleId,
		nextExtreme: {
			kind: nextKind,
			label: nextKind === 'high' ? '满潮' : '枯潮',
			inHours,
			clock: formatClockHour( nextClock ),
		},
	};

}

export function keelDraft( boatId = 'coastal' ) {

	return boatId === 'offshore' ? 1.15 : 0.65;

}

export function evaluateReefClearance( terrainY, seaLevel = 0, boatId = 'coastal' ) {

	const waterDepth = Math.max( 0, seaLevel - terrainY );
	const draft = keelDraft( boatId );
	const clearance = waterDepth - draft;
	let status = 'safe';
	if ( clearance <= 0.15 ) status = 'grounding';
	else if ( clearance < 0.75 ) status = 'shallow';
	return { waterDepth, draft, clearance, status };

}

export class TideSystem {

	constructor( initialLevel = 0 ) {

		this.tide = Number.isFinite( initialLevel ) ? initialLevel : 0;
		this.day = 0;
		this.hour = 16.2;
		this.snapshot = lunarTideAt( this.hour, this.day );
		this.windSpeed = 7;
		this.windX = Math.cos( 25 * Math.PI / 180 );
		this.windZ = Math.sin( 25 * Math.PI / 180 );
		this.weatherState = 'clear';
		this.waveAmpMul = 1;
		this.surfAmpMul = 1;

	}

	step( dt, env = {} ) {

		const h = Number.isFinite( env.hour ) ? env.hour : this.hour;
		const d = Number.isFinite( env.day ) ? env.day : this.day;
		this.hour = h;
		this.day = d;
		const snap = lunarTideAt( h, d );
		this.snapshot = snap;

		const s = Number.isFinite( dt ) ? Math.max( 0, Math.min( 0.1, dt ) ) : 0;
		const maxDelta = TIDE_SLEW_RATE * s;
		const diff = snap.level - this.tide;
		this.tide += Math.max( - maxDelta, Math.min( maxDelta, diff ) );

		// Unified wind & weather coupling
		if ( Number.isFinite( env.windSpeed ) ) this.windSpeed = env.windSpeed;
		if ( env.windDir && Number.isFinite( env.windDir.x ) && Number.isFinite( env.windDir.y ) ) {

			this.windX = env.windDir.x;
			this.windZ = env.windDir.y;

		}
		this.weatherState = env.thunderstorm ? 'storm' : env.rain ? 'rain' : 'clear';
		const rainIntensity = Number.isFinite( env.rainIntensity ) ? env.rainIntensity : ( env.thunderstorm ? 1 : env.rain ? 0.58 : 0 );

		// Live sea level & tidal current speed modulate ocean wave amplitude & shoreline surf
		// Rising spring tide + weather energy => livelier waves (+0..22%); slack low tide => calmer (-6%)
		const flowEnergy = Math.min( 1, Math.abs( snap.rateMPerHr ) / 0.35 );
		const highPush = Math.max( 0, this.tide / 0.68 );
		const targetWaveMul = 0.94 + flowEnergy * 0.08 + highPush * 0.06 + rainIntensity * 0.12;
		const targetSurfMul = 0.92 + flowEnergy * 0.12 + highPush * 0.10 + rainIntensity * 0.15;
		const blend = 1 - Math.exp( - s * 2.0 );
		this.waveAmpMul += ( targetWaveMul - this.waveAmpMul ) * blend;
		this.surfAmpMul += ( targetSurfMul - this.surfAmpMul ) * blend;

		return this.state;

	}

	get state() {

		const s = this.snapshot;
		return {
			day: this.day,
			hour: this.hour,
			tide: this.tide,
			targetTide: s.level,
			rateMPerHr: s.rateMPerHr,
			trend: s.trend,
			phase: s.phase,
			phaseLabel: s.phaseLabel,
			springFactor: s.springFactor,
			springLabel: s.springLabel,
			exposedFlats: this.tide <= - 0.20,
			cycleId: s.cycleId,
			nextExtreme: s.nextExtreme,
			windSpeed: this.windSpeed,
			windX: this.windX,
			windZ: this.windZ,
			weatherState: this.weatherState,
			waveAmpMul: this.waveAmpMul,
			surfAmpMul: this.surfAmpMul,
		};

	}

}
