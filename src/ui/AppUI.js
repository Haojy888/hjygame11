import * as THREE from '../engine/index.js';
import { UI } from './UI.js';
import { G } from '../core/Globals.js';
import { GroundBounce } from '../materials/GroundBounce.js';
import { QUALITY_PRESETS } from '../core/RenderQuality.js';

// Binds the Tidewater UI (panel + HUD) to the running app.
const SEA = {
	Calm: { wind: 3.5, fetch: 40, chop: 0.75, swell: 0.28, surf: 0.18, period: 11, whitecaps: 0.2 },
	Breezy: { wind: 7, fetch: 120, chop: 0.9, swell: 0.48, surf: 0.34, period: 9, whitecaps: 0.5 },
	Choppy: { wind: 12, fetch: 300, chop: 1.05, swell: 0.68, surf: 0.56, period: 8.5, whitecaps: 0.75 },
	Storm: { wind: 20, fetch: 900, chop: 1.2, swell: 1.0, surf: 0.9, period: 12, whitecaps: 1 },
};
const SEA_LABELS = { Calm: '平静', Breezy: '微风', Choppy: '浪急', Storm: '风暴' };

export class AppUI {

	constructor( app, ui = new UI() ) {

		this.app = app;
		this.ui = ui;
		this._boatFwd = new THREE.Vector3();
		const fft = app.fft;
		const shore = app.shore;

		// ---- plain values the controls bind to; onChange pushes them into the simulation
		const s = this.s = {
			wind: fft.local.windSpeed,
			windDir: fft.local.windDirection,
			fetch: fft.local.fetch,
			chop: fft.choppiness.value,
			swell: fft.swell.scale,
			whitecaps: 0.5,
			clarity: 1,
			surf: shore.amplitude.value,
			period: shore.period.value,
			gamma: shore.gamma.value,
			curl: shore.curl.value,
			caustics: app.caustics ? app.caustics.strength.value : 1,
			time: app.settings.timeOfDay,
			advance: app.settings.timeSpeed !== 0,
			timeSpeed: app.settings.timeSpeed || 0.05,
			clouds: app.clouds ? app.clouds.coverage.value : 0.45,
			cirrus: app.clouds && app.clouds.cirrus ? app.clouds.cirrus.value : 0.5,
			exposure: 0,
			fov: app.camera.fov,
			sensitivity: 1,
			ao: app.post.params.aoStrength.value,
			bloom: app.post.params.bloom.value,
			flare: app.post.flare ? app.post.flare.strength.value : 1,
			vignette: app.post.params.vignette.value,
			saturation: app.post.params.saturation.value,
			contrast: app.post.params.contrast.value,
			grain: app.post.params.grain.value,
			renderScale: app.settings.renderScale,
			qualityPreset: app.settings.qualityPreset || 'balanced',
			targetFPS: app.settings.targetFPS || 60,
			shadows: app.shadows?.enabled !== false,
		};

		const spectrum = () => {

			fft.local.windSpeed = s.wind;
			fft.local.windDirection = s.windDir;
			fft.local.fetch = s.fetch;
			fft.swell.scale = s.swell;
			fft.updateSpectrumUniforms();
			const a = THREE.MathUtils.degToRad( s.windDir );
			G.windDir.value.set( Math.cos( a ), Math.sin( a ) );
			G.windSpeed.value = s.wind;

		};

		const whitecaps = () => {

			// more whitecaps: foam starts at less compression (and more of it in fresh wind), lasts longer.
			// Only crests near breaking (strong compression) foam: a laxer threshold paints every crest line
			// with a white streak, which real open water at these wind speeds doesn't have.
			fft.foamBias.value = 0.5 + 0.16 * s.whitecaps + 0.01 * THREE.MathUtils.clamp( s.wind - 7, - 5, 12 );
			fft.foamDecay.value = 0.6 - 0.35 * s.whitecaps;

		};

		const clarity = () => {

			// scale absorption/scattering around the tropical defaults
			const k = 1 / Math.max( 0.2, s.clarity );
			G.waterAbsorption.value.set( 0.42, 0.075, 0.035 ).multiplyScalar( 0.6 + 0.4 * k );
			G.waterScattering.value.set( 0.012, 0.018, 0.024 ).multiplyScalar( k * k );

		};

		// ---------------------------------------------------------------- Ocean
		const ocean = ui.addTab( 'ocean', '海洋', 'ocean' );
		const sea = ocean.addFolder( '海况', { icon: 'wind' } );
		sea.addPresets( {
			label: '预设海况', active: 'Breezy',
			presets: Object.keys( SEA ).map( ( k ) => ( {
				id: k, label: SEA_LABELS[ k ], icon: k.toLowerCase(),
				apply: () => {

					const p = SEA[ k ];
					Object.assign( s, p );
					spectrum();
					whitecaps();
					fft.choppiness.value = s.chop;
					shore.amplitude.value = s.surf;
					shore.period.value = s.period;

				},
			} ) ),
		} );
		sea.addSlider( { label: '风速', object: s, key: 'wind', min: 0.5, max: 30, step: 0.1, unit: '米/秒', tooltip: '海面上方 10 米处的风速，影响风浪、白浪和浪花。', onChange: () => {

			spectrum();
			whitecaps();

		} } );
		sea.addSlider( { label: '风向', object: s, key: 'windDir', min: 0, max: 360, step: 1, unit: '°', onChange: spectrum } );
		sea.addSlider( { label: '风区长度', object: s, key: 'fetch', min: 5, max: 2000, log: true, unit: '千米', tooltip: '风在开阔海面上吹过的距离。距离越长，浪越高、波长越长。', onChange: spectrum } );
		sea.addSlider( { label: '波浪陡峭度', object: s, key: 'chop', min: 0, max: 1.6, step: 0.01, tooltip: '控制波浪的水平位移，数值越高，浪尖越尖、浪谷越宽。', onChange: ( v ) => { fft.choppiness.value = v; } } );
		sea.addSlider( { label: '涌浪', object: s, key: 'swell', min: 0, max: 2, step: 0.01, onChange: spectrum } );
		sea.addSlider( { label: '白浪', object: s, key: 'whitecaps', min: 0, max: 1, step: 0.01, onChange: whitecaps } );
		const water = ocean.addFolder( '海水', { icon: 'droplet' } );
		water.addSlider( { label: '清澈度', object: s, key: 'clarity', min: 0.3, max: 2, step: 0.01, tooltip: '数值越低，悬浮泥沙和浮游生物越多，海水越绿、越浑浊。', onChange: clarity } );

		// ---------------------------------------------------------------- Shore
		const shoreTab = ui.addTab( 'shore', '海岸', 'shore' );
		const surf = shoreTab.addFolder( '碎浪', { icon: 'wave' } );
		surf.addSlider( { label: '浪高', object: s, key: 'surf', min: 0, max: 1.4, step: 0.01, unit: '米', format: ( v ) => `${ ( v * 2 ).toFixed( 2 ) } 米`, onChange: ( v ) => { shore.amplitude.value = v; } } );
		surf.addSlider( { label: '波浪周期', object: s, key: 'period', min: 5, max: 16, step: 0.1, unit: '秒', onChange: ( v ) => { shore.period.value = v; } } );
		surf.addSlider( { label: '破浪水深比', object: s, key: 'gamma', min: 0.5, max: 1.1, step: 0.01, tooltip: '浪高超过水深的这一比例时，波浪会破碎。', onChange: ( v ) => { shore.gamma.value = v; } } );
		surf.addSlider( { label: '卷浪程度', object: s, key: 'curl', min: 0, max: 1.5, step: 0.01, onChange: ( v ) => { shore.curl.value = v; } } );
		if ( app.breakers ) {

			s.spray = app.breakers.params.spray.value;
			s.lip = app.breakers.params.sheet.value;
			surf.addSlider( { label: '浪花飞沫', object: s, key: 'spray', min: 0, max: 2, step: 0.01, tooltip: '浪尖破碎时溅起的水滴和水雾。', onChange: ( v ) => { app.breakers.params.spray.value = v; } } );
			surf.addSlider( { label: '卷浪水幕', object: s, key: 'lip', min: 0, max: 1.5, step: 0.01, tooltip: '卷浪向前抛出的薄薄一层海水。', onChange: ( v ) => { app.breakers.params.sheet.value = v; } } );

		}

		if ( app.wake ) {

			const boat = shoreTab.addFolder( '船尾浪', { icon: 'wave', open: false } );
			s.wakeHeight = app.wake.amplitude.value;
			s.wakeFoam = app.wake.foamGain.value;
			boat.addSlider( { label: '尾浪高度', object: s, key: 'wakeHeight', min: 0, max: 2, step: 0.01, onChange: ( v ) => { app.wake.amplitude.value = v; } } );
			boat.addSlider( { label: '尾浪泡沫', object: s, key: 'wakeFoam', min: 0, max: 1.5, step: 0.01, onChange: ( v ) => { app.wake.foamGain.value = v; } } );
			if ( app.waterMaterial?.params?.bioluminescence ) {

				s.bioluminescence = app.waterMaterial.params.bioluminescence.value;
				boat.addSlider( { label: '夜间蓝眼泪', object: s, key: 'bioluminescence', min: 0, max: 2, step: 0.05,
					tooltip: '夜幕降临后，船尾浪、海滩碎浪与鲸鱼拍水处激发的幽蓝海洋荧光强度。设为 0 关闭。',
					onChange: ( v ) => { app.waterMaterial.params.bioluminescence.value = v; } } );

			}

		}
		if ( app.caustics ) {

			const light = shoreTab.addFolder( '水下焦散', { icon: 'sun', open: false } );
			light.addSlider( { label: '强度', object: s, key: 'caustics', min: 0, max: 2, step: 0.01, onChange: ( v ) => { app.caustics.strength.value = v; } } );

		}

		// ---------------------------------------------------------------- Sky
		const sky = ui.addTab( 'sky', '天空', 'sky' );
		if ( app.weather ) {

			const weather = sky.addFolder( '天气', { icon: 'cloud' } );
			weather.addToggle( { label: '下雨', object: app.weather, key: 'rain',
				tooltip: '开启海面雨幕、雨点涟漪和雨声；关闭时同时停止雷暴。', onChange: ( v ) => {

					app.weather.setRain( v );
					if ( v ) app.audio?.resume();
					ui.refresh();

				} } );
			weather.addToggle( { label: '雷暴', object: app.weather, key: 'thunderstorm',
				tooltip: '自动开启大雨与乌云，海上出现闪电，雷声按距离延迟传来。', onChange: ( v ) => {

					app.weather.setThunderstorm( v );
					if ( v ) app.audio?.resume();
					ui.refresh();

				} } );
			weather.addInfo( { label: '当前天气', get: () => app.weather.thunderstorm ? '雷暴 · 大雨'
				: app.weather.rain ? '下雨' : '无降雨' } );
			weather.addInfo( { label: '体验风浪', get: () => '海洋 → 海况 → 风暴' } );
			weather.addInfo( { label: '潮汐', get: () => {

				const ts = app.game?.tideSystem?.state;
				if ( ! ts ) return `${ ( app.game?.secrets?.tide || 0 ).toFixed( 2 ) } 米 · 低潮约在 6 时、18 时`;
				const sign = ts.tide >= 0 ? '+' : '';
				const arrow = ts.trend === 'rising' ? '↑' : ts.trend === 'falling' ? '↓' : '·';
				return `${ sign }${ ts.tide.toFixed( 2 ) }m ${ arrow }${ ts.phaseLabel }（${ ts.springLabel }）· 下次${ ts.nextExtreme.label } ${ ts.nextExtreme.clock }${ ts.exposedFlats ? ' · 礁盘可赶海' : '' }`;

			} } );

		}
		const sun = sky.addFolder( '太阳', { icon: 'clock' } );
		sun.addTimeOfDay( { object: app.settings, key: 'timeOfDay' } );
		sun.addSlider( { label: '月相天数', object: app.settings, key: 'day', min: 0, max: 29, step: 1, format: ( v ) => `第 ${ Math.round( v ) + 1 } 天`, tooltip: '12 小时 25 分月球潮汐周期随日期顺延，并呈现大潮/小潮潮差变化。' } );
		sun.addSlider( { label: '太阳方位角', object: app.settings, key: 'sunAzimuth', min: - 180, max: 180, step: 1, format: ( v ) => `${ Math.round( v ) }°`, tooltip: '调整太阳绕岛运行的方向。0° 为实际轨迹：东升西落。' } );
		let speed = null;
		sun.addToggle( { label: '时间流逝', object: s, key: 'advance', onChange: ( v ) => {

			app.settings.timeSpeed = v ? s.timeSpeed : 0;
			speed.setVisible( v );

		} } );
		speed = sun.addSlider( { label: '时间速度', object: s, key: 'timeSpeed', min: 0.002, max: 1, log: true, unit: '小时/秒', onChange: ( v ) => { if ( s.advance ) app.settings.timeSpeed = v; } } ).setVisible( s.advance );
		const atmo = sky.addFolder( '大气', { icon: 'cloud' } );
		if ( app.clouds ) atmo.addSlider( { label: '云量', object: s, key: 'clouds', min: 0, max: 1, step: 0.01, format: ( v ) => `${ Math.round( v * 100 ) }%`, onChange: ( v ) => { if ( app.weather ) app.weather.setCloudCoverage( v ); else app.clouds.coverage.value = v; } } );
		if ( app.clouds && app.clouds.cirrus ) atmo.addSlider( { label: '卷云', object: s, key: 'cirrus', min: 0, max: 1, step: 0.01, format: ( v ) => `${ Math.round( v * 100 ) }%`, onChange: ( v ) => { app.clouds.cirrus.value = v; } } );
		if ( app.haze ) {

			s.haze = app.haze.density.value;
			s.shafts = app.haze.shafts.value;
			atmo.addSlider( { label: '海雾', object: s, key: 'haze', min: 0, max: 4, step: 0.05, tooltip: '控制远景雾效和海雾密度。1 约等于海平面能见度 20 千米；0 为晴朗无雾。', onChange: ( v ) => { if ( app.weather ) app.weather.setHaze( v ); else app.haze.density.value = v; } } );
			atmo.addSlider( { label: '阳光光束', object: s, key: 'shafts', min: 0, max: 3, step: 0.05, tooltip: '雾中穿过棕榈树、码头、山丘和云层的光束。设为 0 可关闭。', onChange: ( v ) => { app.haze.shafts.value = v; } } );

		}
		if ( app.airMotes ) {

			s.air = app.airMotes.intensity.value;
			atmo.addSlider( { label: '空气微粒', object: s, key: 'air', min: 0, max: 2, step: 0.01, tooltip: '阳光逆光下可见的灰尘、花粉、盐雾和飘絮。设为 0 可关闭。', onChange: ( v ) => { app.airMotes.intensity.value = v; } } );

		}

		atmo.addSlider( { label: '曝光', object: s, key: 'exposure', min: - 3, max: 3, step: 0.1, unit: 'EV', onChange: ( v ) => { app.settings.exposure = 0.55 * Math.pow( 2, v ); } } );

		// ---------------------------------------------------------------- Camera
		const cam = ui.addTab( 'camera', '镜头', 'camera' );
		const view = cam.addFolder( '视角', { icon: 'camera' } );
		this.drivingView = view.addSelect( {
			label: '船只驾驶视角', object: app.player, key: 'camMode',
			tooltip: '仅掌舵时可以切换。登船后走到船舵处按 E 掌舵；岸上、游泳和甲板钓鱼使用第一人称。',
			options: [ { label: '第一人称', value: 'first' }, { label: '第三人称', value: 'third' } ],
			onChange: ( v ) => app.player.setCameraMode( v ),
		} ).setEnabled( app.player.mode === 'boat' && ! app.freeCam );
		view.addInfo( { label: '当前状态', get: () => app.freeCam ? '自由镜头中 · 按 F 返回'
			: app.player.mode === 'boat' ? '掌舵中 · 按 V 切换'
				: app.player.mode === 'deck' ? '走到船舵处按 E 掌舵'
					: app.player.mode === 'swim' ? '游泳时使用第一人称' : '岸上与钓鱼使用第一人称' } );
		view.addSlider( { label: '视野范围', object: s, key: 'fov', min: 35, max: 100, step: 1, unit: '°', onChange: ( v ) => {

			app.camera.fov = v;
			app.camera.updateProjectionMatrix();

		} } );
		view.addButton( { label: '自由镜头 (F)', icon: 'camera', onClick: () => app.setFreeCam( ! app.freeCam ) } );
		const mouse = cam.addFolder( '鼠标', { icon: 'camera' } );
		mouse.addSlider( { label: '视角灵敏度', object: s, key: 'sensitivity', min: 0.1, max: 3, step: 0.05, unit: '×',
			tooltip: '同时调整步行、游泳、船上与自由镜头的转动速度。数值越低越慢；双击标题恢复 1 倍，刷新后保留设置。',
			onChange: ( v ) => { app.input.setSensitivity( v ); s.sensitivity = app.input.sensitivity; } } );
		// Capture the factory default for Reset before showing the saved preference.
		s.sensitivity = app.input.sensitivity;
		const rescue = cam.addFolder( '脱困与救援', { icon: 'boat' } );
		rescue.addInfo( { label: '适用情况', get: () => '翻船、搁浅或卡住' } );
		rescue.addInfo( { label: '快捷操作', get: () => '长按 X 2 秒' } );
		rescue.addInfo( { label: '免费救援', get: () => '保留渔获、金币与任务' } );
		rescue.addInfo( { label: '返回港口', get: () => '取消当前鱼线 · 燃油不变' } );
		rescue.addButton( { label: '救援回港', icon: 'boat', tooltip: '将船扶正并返回港口安全水域，保留已获得的渔获、金币、燃油和任务进度；取消当前鱼线。', onClick: () => app.game.rescueToHarbor() } );

		// ---------------------------------------------------------------- Effects
		const fx = ui.addTab( 'effects', '画面效果', 'effects' );
		const post = fx.addFolder( '后期处理', { icon: 'sparkles' } );
		const P = app.post.params;
		post.addSlider( { label: '环境光遮蔽', object: s, key: 'ao', min: 0, max: 1.5, step: 0.01, onChange: ( v ) => { P.aoStrength.value = v; } } );
		s.bounce = GroundBounce.strength.value;
		post.addSlider( { label: '反射补光', object: s, key: 'bounce', min: 0, max: 2, step: 0.01, tooltip: '沙滩反射的阳光照亮码头、屋檐、船体和树干的阴影面。设为 0 可关闭。', onChange: ( v ) => { GroundBounce.strength.value = v; } } );
		s.sharpen = P.sharpen.value;
		post.addSlider( { label: '锐化', object: s, key: 'sharpen', min: 0, max: 1, step: 0.01, tooltip: '在时间抗锯齿之后增强画面清晰度。', onChange: ( v ) => { P.sharpen.value = v; } } );
		if ( app.post.motionBlur ) {

			const mb = app.post.motionBlur.shutter;
			s.motionBlur = mb.value;
			post.addSlider( { label: '动态模糊', object: s, key: 'motionBlur', min: 0, max: 1, step: 0.05, format: ( v ) => v > 0 ? `${ Math.round( v * 360 ) }°` : '关闭', tooltip: '镜头和物体移动时的模糊效果，以快门角度表示；180° 接近电影效果，0 为关闭。', onChange: ( v ) => { mb.value = v; } } );

		}

		post.addSlider( { label: '辉光', object: s, key: 'bloom', min: 0, max: 0.3, step: 0.005, onChange: ( v ) => { P.bloom.value = v; } } );
		if ( app.post.flare ) post.addSlider( { label: '镜头光晕', object: s, key: 'flare', min: 0, max: 2, step: 0.05, onChange: ( v ) => { app.post.flare.strength.value = v; } } );
		post.addSlider( { label: '饱和度', object: s, key: 'saturation', min: 0.5, max: 1.5, step: 0.01, onChange: ( v ) => { P.saturation.value = v; } } );
		post.addSlider( { label: '对比度', object: s, key: 'contrast', min: 0.8, max: 1.3, step: 0.01, onChange: ( v ) => { P.contrast.value = v; } } );
		post.addSlider( { label: '暗角', object: s, key: 'vignette', min: 0, max: 1, step: 0.01, onChange: ( v ) => { P.vignette.value = v; } } );
		post.addSlider( { label: '胶片颗粒', object: s, key: 'grain', min: 0, max: 0.06, step: 0.001, onChange: ( v ) => { P.grain.value = v; } } );

		// ---------------------------------------------------------------- Performance
		const perf = ui.addTab( 'performance', '性能', 'performance' );
		const live = perf.addFolder( '实时数据', { icon: 'gauge' } );
		live.addInfo( { label: '帧率', get: () => `${ ( app.fps || 0 ).toFixed( 0 ) } 帧/秒` } );
		live.addInfo( { label: '每帧 CPU 耗时', get: () => `${ ( app.cpuMs || 0 ).toFixed( 2 ) } 毫秒` } );
		live.addInfo( { label: '渲染尺寸', get: () => `${ app.sceneRenderer.width } × ${ app.sceneRenderer.height }` } );
		const quality = perf.addFolder( '画质', { icon: 'layers' } );
		quality.addSelect( { label: '画质模式', object: s, key: 'qualityPreset', options: Object.entries( QUALITY_PRESETS ).map( ( [ value, preset ] ) => ( { value, label: preset.label } ) ), tooltip: '自动平衡逐步适应当前设备；优先流畅减少渲染负担；原生清晰使用完整分辨率。拍照时临时恢复原生清晰度。', onChange: ( value ) => { app.setQualityPreset( value ); s.renderScale = app.settings.renderScale; ui.refresh(); } } );
		this.targetFPS = quality.addSelect( { label: '自动调节目标', object: s, key: 'targetFPS', options: [ { label: '60 帧/秒', value: 60 }, { label: '30 帧/秒', value: 30 } ], tooltip: '用于自动画质调节。较弱设备可选择 30；目标不会锁定或保证实际帧率。', onChange: ( value ) => app.setTargetFPS( Number( value ) ) } );
		quality.addInfo( { label: '当前画质', get: () => `${ QUALITY_PRESETS[ app.settings.qualityPreset ]?.label || '手动' } · ${ Math.round( app.settings.renderScale * 100 ) }%${ ui._photo ? ' · 拍照清晰度' : '' }` } );
		quality.addSlider( { label: '渲染比例', object: s, key: 'renderScale', min: 0.5, max: 1, step: 0.05, format: ( v ) => `${ Math.round( v * 100 ) }%`, tooltip: '拖动后切换到手动画质。时间升采样保留完整输出尺寸，选择和比例会在刷新后保留。', onChange: ( v ) => { app.setRenderScale( v, true ); s.qualityPreset = 'manual'; ui.refresh(); } } );
		// anti-aliasing: the TAA with 2..16 jitter positions averaged per pixel, or none
		s.aa = app.post.aaMode === 'none' ? 0 : app.post.taau.jitterPhaseOverride;
		quality.addSelect( { label: '抗锯齿', object: s, key: 'aa', tooltip: '时间抗锯齿会跨帧采集更多子像素样本，以平滑边缘和阴影噪点。采样越多，画面稳定所需的帧数越多。', options: [ { label: '关闭', value: 0 }, { label: '2 倍', value: 2 }, { label: '4 倍', value: 4 }, { label: '8 倍', value: 8 }, { label: '16 倍', value: 16 } ], onChange: ( v ) => {

			const n = Number( v );
			app.post.aaMode = n > 0 ? 'taa' : 'none';
			if ( n > 0 ) app.post.taau.jitterPhaseOverride = n;
			app.persistGraphicsExtra?.();

		} } );
		quality.addToggle( { label: '阴影', object: s, key: 'shadows', onChange: ( v ) => { app.shadows.enabled = v; app.persistGraphicsExtra?.(); } } );
		s.ssr = ( app.waterMaterial?.params?.ssr?.value ?? 1 ) > 0.5;
		quality.addToggle( { label: '水面倒影', object: s, key: 'ssr', tooltip: '显示码头、船只和山丘在水面的屏幕空间倒影。', onChange: ( v ) => { app.waterMaterial.params.ssr.value = v ? 1 : 0; app.persistGraphicsExtra?.(); } } );
		quality.addButton( { label: '低配流畅一键优化', icon: 'gauge', tooltip: '切至优先流畅、30 帧自动调节，并关闭阴影、水面倒影与动态模糊以大幅降低显卡压力。', onClick: () => {

			app.applyLowPowerProfile?.();
			Object.assign( s, { qualityPreset: app.settings.qualityPreset, targetFPS: app.settings.targetFPS, renderScale: app.settings.renderScale, shadows: false, ssr: false, aa: 4, motionBlur: 0 } );
			ui.refresh();
			ui.toast( '已应用低配流畅优化方案' );

		} } );
		quality.addButton( { label: '恢复默认画质', icon: 'reset', tooltip: '恢复自动平衡、60 帧目标、阴影、水面倒影与 8 倍抗锯齿。', onClick: () => {

			app.resetGraphicsProfile?.();
			Object.assign( s, { qualityPreset: app.settings.qualityPreset, targetFPS: app.settings.targetFPS, renderScale: app.settings.renderScale, shadows: true, ssr: true, aa: 8 } );
			ui.refresh();
			ui.toast( '已恢复默认平衡画质' );

		} } );

		this._t = 0;

	}

	// per-frame HUD
	update( dt ) {

		const app = this.app;
		const ui = this.ui;
		ui.setStats( { fps: app.fps, frameMs: ( app._renderStarted ? app.engine.frameDelta ?? dt : dt ) * 1000 } );
		this.s.renderScale = app.post.scale;
		this.s.qualityPreset = app.settings.qualityPreset || 'balanced';
		this.s.targetFPS = app.settings.targetFPS || 60;
		const adaptive = !! QUALITY_PRESETS[ this.s.qualityPreset ].adaptive;
		if ( this.targetFPS.enabled !== adaptive ) this.targetFPS.setEnabled( adaptive );

		const p = app.player;
		const canSwitchView = p.mode === 'boat' && ! app.freeCam;
		if ( this.drivingView.enabled !== canSwitchView ) this.drivingView.setEnabled( canSwitchView );
		if ( app.freeCam ) {

			ui.setMode( '自由镜头' );
			ui.setPrompt( 'F', '返回步行' );
			ui.setBoatGauges( { visible: false } );
			ui.setDepth( { visible: false } );
			return;

		}

		const mode = p.climbing ? '攀爬梯子' : p.mode === 'boat' ? `驾船 · ${ p.camMode === 'first' ? '第一人称' : '第三人称' }`
			: p.mode === 'deck' ? '站在甲板上'
			: p.mode === 'swim' ? ( app.camera.position.y < ( app.cameraWaterHeight ?? 0 ) - 0.3 ? '潜水' : '游泳' ) : '步行';
		ui.setMode( mode );
		if ( p.prompt ) ui.setPrompt( p.prompt.key, p.prompt.text );
		else ui.setPrompt( null );

		const b = app.boatCtl;
		if ( p.mode === 'boat' ) {

			const f = b.forward( this._boatFwd );
			ui.setBoatGauges( {
				visible: true,
				throttle: b.throttle,
				rpm: b.rpm,
				speedKnots: b.speed * 1.94384,
				heading: ( THREE.MathUtils.radToDeg( Math.atan2( f.x, - f.z ) ) + 360 ) % 360,
				windSpeed: G.windSpeed.value, windVector: G.windDir.value,
				rain: app.weather?.rain, thunderstorm: app.weather?.thunderstorm,
				navigation: app.game?.worldMap?.navigation,
			} );

		} else ui.setBoatGauges( { visible: false } );

		const depth = ( app.cameraWaterHeight ?? 0 ) - app.camera.position.y;
		ui.setDepth( { visible: p.mode === 'swim' && depth > 0.3, meters: depth } );

	}

}
