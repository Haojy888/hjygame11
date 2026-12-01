import { Vector3, Color } from '../engine/index.js';
import { WORLD } from '../world/WorldLayout.js';
import { FISH } from './FishTable.js';
import { habitatAt, habitatName, fishGround, pickSpecies, rollWeight, biteDelay, activeSpeciesAt, fishingConditions } from './Bites.js';
import { BAITS, baitCountLabel } from './Baits.js';
import { EVENT_SITES } from './Voyage.js';
import { SPYGLASS_TARGETS } from './ExplorationLandmarks.js';
import { GROUNDS, CHAPTERS } from './Orders.js';
import { CatchMinigame } from './CatchMinigame.js';
import { GameState } from './GameState.js';
import { BOATS } from './Boats.js';
import { FishingRod } from './FishingRod.js';
import { Vendor } from './Vendor.js';
import { FishStand, STAND } from './FishStand.js';
import { Chandlery, CHANDLERY } from './Chandlery.js';
import { CatchDisplay } from './CatchDisplay.js';
import { UPGRADES, fuelBurn } from './Gear.js';
import { GameHUD } from './GameHUD.js';
import { Minimap } from './Minimap.js';
import { WorldMap } from './WorldMap.js';
import { Guide } from './Guide.js';
import { StoryWorld, STORY_SPOTS } from './StoryWorld.js';
import { storyObjective, storyDialogue } from './Story.js';
import { seaJournalObjective, seaJournalDialogue } from './SeaJournal.js';
import { expeditionObjective, expeditionDialogue, CAVE_SITE } from './Expedition.js';
import { FieldCamera, subjectVisible } from './FieldCamera.js';
import { VoyageController } from './VoyageController.js';
import { SecretsController } from './SecretsController.js';
import { LandmarksController } from './LandmarksController.js';
import { surveyDestination, surveyTitles } from './MarineSurvey.js';
import { DriftBottleWorld } from '../world/DriftBottleWorld.js';
import { DRIFT_BOTTLE_TITLE } from './DriftBottles.js';
import { FishAI } from './FishAI.js';
import { TideSystem, evaluateReefClearance } from './TideSystem.js';
import { TidalForageWorld } from '../world/TidalForageWorld.js';
import { PierBirds } from '../world/PierBirds.js';
import { TrophyWall } from '../world/TrophyWall.js';
import { HarborCampfire, CAMPFIRE_TIME_SLOTS } from '../world/HarborCampfire.js';
import { getMarketReport } from './MarketEconomy.js';
import { waterRipples } from '../ocean/WaterRipples.js';
import { DUSK_BANTER, EVENING_BANTER, pickNpcBark } from './NpcRoutine.js';
import { G } from '../core/Globals.js';

// how long the catch card stays up unless dismissed (ms)
const CATCH_CARD_MS = 9000;

// The fishing game on top of the world:
//   R          take out / put away the rod (on foot, on the pier, on the boat's deck)
//   hold LMB   wind up, release to cast (hold longer = farther)
//   LMB        strike when a fish takes the bobber ("!"); then hold LMB to reel, let go to ease off
//   RMB        reel an empty line back in
//   I / Tab    cooler / hold contents and the fish log
//   E          at the fish stand: sell your catch
export class Game {

	constructor( app ) {

		this.app = app;
		this.state = app.gameState || GameState.load();
		this.rod = new FishingRod( { scene: app.scene, camera: app.camera, query: app.query, terrain: app.terrainData, audio: app.audio } );
		this.rod.onLand = ( where ) => this.onBobberLanded( where );
		this.stand = new FishStand( { scene: app.scene, terrain: app.terrainData, colliders: app.colliders } );
		this.display = new CatchDisplay( { scene: app.scene, stall: this.stand.iceFish() } );
		this.landing = null; // { species, kg } while the caught fish swings in view
		this.chandlery = new Chandlery( { scene: app.scene, terrain: app.terrainData, colliders: app.colliders, material: this.stand.material } );
		const ottoX = 51.6, ottoZ = - 64.8;
		const ottoY = Math.max( app.terrainData?.heightAt?.( ottoX, ottoZ ) ?? 1.59, app.colliders?.groundHeightAt?.( ottoX, ottoZ, 6 ) ?? - Infinity );
		this.harborElder = new Vendor( {
			id: 'otto',
			name: '奥托 · 老船工',
			kind: 'elder',
			position: new Vector3( ottoX, ottoY, ottoZ ),
			yaw: 0.72,
			radius: 3.1,
			greeting: '要出海啦？随时可以来问我潮汐时刻、礁盘赶海和海湾秘闻！',
			material: this.stand.material,
			stall: { x: ottoX, y: ottoY, z: ottoZ, yaw: 0.72, terrain: app.terrainData, colliders: app.colliders },
			character: {
				url: ( ( import.meta.env && import.meta.env.BASE_URL ) || '/' ) + 'models/characters/joe.glb',
				idle: 'idle_look_around_01',
				talk: 'gestic_talk_relaxed_01',
				greet: 'wave_01',
				outfit: [ 0.24, 0.42, 0.62 ], // weathered sea-navy fisherman coat
				hat: true, // bone-tracked yellow oilskin Sou'wester hat
			},
			look: { shirt: 0x264664, trousers: 0x2a323a, apron: 0xd9a830, hat: 0xd9a830, hair: 0xd8d6d0, skin: 0x8f6246 },
		} );
		app.scene.add( this.harborElder.group );
		this.vendors = [ this.stand.vendor, this.chandlery.vendor, this.harborElder ];
		this.storyWorld = new StoryWorld( app );
		this.storyWorld.update( this.state.story, this.hour, 0 );
		// boat upgrades: engine (thrust / top speed) and deck floodlights for night fishing
		const b = app.boatCtl;
		this._engineBase = { maxThrust: b.baseMaxThrust ?? b.maxThrust, pitchSpeed: b.basePitchSpeed ?? b.pitchSpeed };
		this._rollDampingBase = b.rollDampingScale;
		this.floods = [];
		if ( app.localLights ) this.addFloodlights( app.localLights, app.boat );
		this._fuelOut = false;
		this._sonarT = 0;
		this._sonar = null;
		this.rescueHold = 0;
		this.seaObservation = { progress: 0, eligible: false, ready: false };
		this._seaTarget = new Vector3();
		this._seaDirection = new Vector3();
		this.fieldCamera = new FieldCamera( this );
		this.voyage = new VoyageController( this );
		this.tideSystem = new TideSystem( G.seaLevel.value );
		this.secrets = new SecretsController( this );
		this.landmarks = new LandmarksController( this );
		this.driftBottles = new DriftBottleWorld( { scene: app.scene } );
		this.tidalForage = new TidalForageWorld( { scene: app.scene, terrain: app.terrainData } );
		this.pierBirds = new PierBirds( { scene: app.scene } );
		this.trophyWall = new TrophyWall( { scene: app.scene, terrain: app.terrainData, colliders: app.colliders } );
		this.trophyWall.syncFromLog( this.state.log );
		this.campfire = new HarborCampfire( { scene: app.scene, terrain: app.terrainData, colliders: app.colliders, localLights: app.localLights } );
		this.mealBuff = { remaining: 0, fishName: '' };
		this.trophyWall.updateMarketBoard( this.marketReport() );
		this._driftT = 0;
		this._barkTimers = { joe: 6, marta: 10, otto: 8, dusk: 3, evening: 3 };
		this._barkSeq = 0;
		this._banterQueue = null;
		this._reefWarnCd = 0;
		this.catchStreak = 0;
		this._caveVisits = 0;
		if ( app.player ) {

			app.player.onCruiseChange = ( on ) => this.toast( on ? '定速保向巡航已开启 · 轻触 WASD 或再按 C 解除' : ( this.app.boatCtl?.fuelEmpty ? '燃油耗尽 · 无法开启巡航，请到玛尔塔船具店加油' : '巡航已解除' ), 2200 );
			app.player.onAnchorToggle = () => this.toggleAnchor();
			app.player.onAnchorAutoRaise = () => {

				this.app.audio?.anchorSound?.( false );
				this.toast( '推进起航 · 海锚已自动收回', 2000 );

			};
			app.player.onBoatHorn = () => this.soundHorn();

		}
		this.hud = null;
		this.fight = null; // CatchMinigame while a fish is on
		this.bite = null; // { phase: 'wait' | 'nibble' | 'take', t, nibbles, species, kg }
		this._lmb = false;
		this._rmb = false;
		this._hookedSpecies = null;
		this._pier = WORLD.pier;
		this._tmp = new Vector3();
		this.applyGear();
		this.state.onChange( () => {

			this.applyGear();
			this.trophyWall?.syncFromLog?.( this.state.log );

		} );

	}

	applyGear() {

		const g = this.state.stats;
		const castMul = this.mealBuff?.remaining > 0 ? 1.12 : 1.0;
		this.rod.setGear( { castM: g.castM * castMul, reelSpeed: g.reelSpeed } );
		const b = this.app.boatCtl;
		if ( b && this._engineBase ) {

			b.maxThrust = this._engineBase.maxThrust * g.speedMul * g.speedMul;
			b.pitchSpeed = this._engineBase.pitchSpeed * g.speedMul;
			if ( this._rollDampingBase !== undefined ) b.rollDampingScale = this._rollDampingBase * g.rollDampingMul;

		}

		for ( const f of this.floods || [] ) f.scale = g.deckLights ? 1 : 0;
		this.app.boat?.applyCustomization?.( this.hud?.workshop?.isOpen ? this.hud.workshop.draft : this.state.boatCustomization, this.state.upgrades );

	}

	// two floodlights under the back of the wheelhouse roof, lighting the cockpit and the water
	// astern (night only, like every local light; switched by the lights upgrade)
	addFloodlights( lights, boat ) {

		const obj = boat.group;
		for ( const x of [ - 0.8, 0.8 ] ) {

			const local = new Vector3( x, 2.25, - 1.0 );
			if ( boat.visualScale ) local.multiply( boat.visualScale );
			const localDir = new Vector3( x * 0.25, - 0.75, - 0.62 ).normalize();
			const src = {
				position: new Vector3(), color: new Color( 1.0, 0.93, 0.8 ), intensity: 3.2, range: 14, kind: 'boatFlood',
				dir: new Vector3(), cosInner: 0.8, cosOuter: 0.45, scale: 0,
				update() {

					obj.updateWorldMatrix( true, false );
					this.position.copy( local ).applyMatrix4( obj.matrixWorld );
					this.dir.copy( localDir ).transformDirection( obj.matrixWorld );

				},
			};
			src.update();
			this.floods.push( src );
			lights.add( src );

		}

	}

	buy( key ) {

		const r = this.state.buy( key );
		if ( r ) this.toast( `${ UPGRADES[ key ].name }: ${ r.label }` );
		return r;

	}

	buyBait( id ) {

		const r = this.state.buyBait( id );
		if ( r ) this.toast( `已购买 ${ r.spec.name } · ${ baitCountLabel( this.state.baits, id ) }` );
		else this.toast( '余额不足、已达上限或已拥有该拟饵', 2400 );
		return r;

	}

	equipBait( id ) {

		if ( ! this.state.equipBait( id ) ) return false;
		this.toast( `已切换鱼饵：${ BAITS[ id ].name }（${ baitCountLabel( this.state.baits, id ) }）`, 2200 );
		return true;

	}

	cycleBait() {

		const before = this.state.equippedBait;
		const next = this.state.cycleBait();
		if ( next === before ) {

			this.toast( '当前仅有通用虾饵 · 可到玛尔塔船具店购买更多鱼饵与拟饵', 2800 );
			return next;

		}
		this.toast( `切换鱼饵：${ BAITS[ next ].name }（${ baitCountLabel( this.state.baits, next ) }）`, 2200 );
		return next;

	}

	acceptBounty( id ) {

		if ( ! this.state.acceptBounty( id ) ) return false;
		const b = this.state.activeBounty;
		this.toast( `已接取港口悬赏：${ b.title } · 交付后奖 $${ b.reward }`, 4200 );
		return true;

	}

	abandonBounty() {

		if ( ! this.state.abandonBounty() ) return false;
		this.toast( '已放弃当前悬赏 · 可重新接取其他委托', 2600 );
		return true;

	}

	refreshBounties() {

		if ( ! this.state.refreshBounties() ) return false;
		this.toast( '港口悬赏板已轮换新委托', 2400 );
		return true;

	}

	importSave( raw ) {

		const res = this.state.importSaveJSON( raw );
		if ( ! res.ok ) {

			this.toast( '导入失败：' + res.error, 4500 );
			return res;

		}
		const s = res.summary;
		const boatNote = s.boatChanged ? ' · 船型已变更，请刷新页面以切换船体模型' : '';
		this.toast( `存档已导入 · 金币 $${ s.money } · 图鉴 ${ s.fishSpecies } 种 · 照片 ${ s.photos } 张${ boatNote }`, 5500 );
		return res;

	}

	toggleAnchor() {

		const app = this.app, b = app?.boatCtl;
		if ( ! b?.toggleAnchor ) return null;
		const depth = Math.max( 0, - ( app.terrainData?.heightAt?.( b.position.x, b.position.z ) ?? - 10 ) );
		const res = b.toggleAnchor( depth );
		if ( res.reason === 'tooDeep' ) {

			this.toast( `当前水深 ${ depth.toFixed( 0 ) } 米，锚链够不到海底（70 米以内可抛锚）`, 2800 );
			return res;

		}
		if ( res.reason === 'capsized' ) return res;
		app.audio?.anchorSound?.( res.anchored );
		this.toast( res.anchored ? `已抛锚定船（水深 ${ depth.toFixed( 1 ) } m） · 推油门或再按 K 起锚` : '已起锚 · 船只恢复自由航行', 2600 );
		return res;

	}

	soundHorn() {

		const app = this.app, b = app?.boatCtl;
		const played = app?.audio?.boatHorn?.();
		if ( played === false ) return false;
		const pos = b?.position || app?.player?.position;
		const aiReplied = pos ? !! app?.harborTraffic?.onPlayerHorn?.( pos ) : false;
		const whale = app?.whale;
		if ( pos && whale?.ready && whale.brain?.position ) {

			const wp = whale.brain.position;
			if ( Math.hypot( wp.x - pos.x, wp.z - pos.z ) <= 240 ) {

				app.audio?.hornEcho?.( { whalePos: wp } );
				setTimeout( () => this.toast( '远海传来一声悠长的座头鲸回鸣…', 3400 ), 1550 );
				return 'whale';

			}

		}
		if ( aiReplied ) return 'traffic';
		if ( pos && app?.terrainData?.coastDistance ) {

			const coast = Math.abs( app.terrainData.coastDistance( pos.x, pos.z ).d );
			if ( coast < 160 ) {

				this.pierBirds?.spookAll?.();
				app.audio?.hornEcho?.( { nearShore: true } );
				return 'gull';

			}

		}
		return true;

	}

	collectDriftBottle( id ) {

		const res = this.state.collectDriftBottle?.( id );
		if ( ! res ) return null;
		this.app.audio?.chime?.( 'bottle' );
		const b = res.bottle;
		const doneNote = res.completed ? ` · 全收集达成「${ DRIFT_BOTTLE_TITLE }」，额外奖励 $${ res.bonus }！` : '';
		this.toast( `拾得漂流瓶「${ b.title }」（${ res.totalFound }/${ res.total }） · 打捞奖 $${ res.reward }${ doneNote } · 按 I 阅读信笺`, 6000 );
		return res;

	}

	updateDriftBottles( dt ) {

		if ( ! this.driftBottles ) return;
		this._driftT = ( this._driftT || 0 ) + dt;
		const app = this.app, p = app.player, inp = app.input, ui = app.ui?.ui;
		const seaLevel = this.tideSystem?.tide ?? this.secrets?.tide ?? 0;
		const radius = p.mode === 'boat' ? 9.5 : 7.5;
		const near = this.driftBottles.update( dt, this._driftT, seaLevel, this.state?.driftBottles?.found, p.position, radius );
		if ( ! near ) return;
		if ( app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| inp.enabled === false || inp.focused === false || inp.interrupted ) return;
		if ( ! p.prompt ) p.prompt = { key: 'G', text: `拾取漂流瓶 · ${ near.zone }` };
		if ( inp.hit( 'KeyG' ) ) this.collectDriftBottle( near.id );

	}

	collectTidalForage( siteId ) {

		const cycleId = this.tideSystem?.state?.cycleId ?? 0;
		const res = this.state.collectTidalForage?.( siteId, cycleId );
		if ( ! res ) return null;
		this.app.audio?.chime?.( 'bottle' );
		const baitNote = res.baitAwarded ? ` · 附得 ${ res.baitAwarded.name } ×${ res.baitAwarded.count }` : '';
		this.toast( `退潮赶海「${ res.site.name }」拾得 ${ res.findName } · +$${ res.reward }${ baitNote }`, 4600 );
		return res;

	}

	updateTidalForage( dt ) {

		if ( ! this.tidalForage ) return;
		const app = this.app, p = app.player, inp = app.input, ui = app.ui?.ui;
		const ts = this.tideSystem?.state;
		const seaLevel = ts?.tide ?? this.secrets?.tide ?? 0;
		const cycleId = ts?.cycleId ?? 0;
		const tf = this.state?.tidalForage;
		const collected = tf?.lastCycle === cycleId ? tf.collectedInCycle : [];
		const near = this.tidalForage.update( this._driftT || 0, seaLevel, collected, p.position, 3.6 );
		if ( ! near ) return;
		if ( app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| inp.enabled === false || inp.focused === false || inp.interrupted ) return;
		if ( near.gathered ) {

			if ( ! p.prompt && p.mode === 'walk' ) p.prompt = { key: '已拾', text: `${ near.name }本轮退潮已采完 · 下一轮退潮刷新` };
			return;

		}
		if ( ! near.exposed ) {

			if ( ! p.prompt ) p.prompt = { key: '涨潮', text: `${ near.name }淹没在水下 · 下次枯潮约 ${ ts?.nextExtreme?.clock || '18:00' } 露出可赶海` };
			return;

		}
		if ( p.mode !== 'walk' || this.rod?.equipped ) {

			if ( ! p.prompt && p.mode === 'walk' ) p.prompt = { key: 'R', text: `先收起鱼竿，再在${ near.name }按 G 赶海` };
			return;

		}
		if ( ! p.prompt ) p.prompt = { key: 'G', text: `低潮赶海 · ${ near.name }（收集贝类与活饵）` };
		if ( inp.hit( 'KeyG' ) ) this.collectTidalForage( near.id );

	}

	updateTrophyWall() {

		if ( ! this.trophyWall ) return;
		const app = this.app, p = app.player, inp = app.input, ui = app.ui?.ui;
		const inRange = p.mode === 'walk' && this.trophyWall.inRange( p.position );
		if ( this.hud?.standOpen && this.hud.vendor?.kind === 'trophy' ) {

			if ( ! inRange || inp.hit( 'KeyG' ) || inp.hit( 'KeyE' ) ) this.hud.closeStand();
			return;

		}
		if ( ! inRange ) return;
		if ( app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| inp.enabled === false || inp.focused === false || inp.interrupted ) return;
		const count = this.trophyWall.mounted?.length || 0;
		if ( ! p.prompt ) p.prompt = { key: 'G', text: `查看港口鱼王标本墙（已展出 ${ count } / 6 尊）` };
		if ( inp.hit( 'KeyG' ) ) {

			if ( this.hud?.openTrophyWall ) this.hud.openTrophyWall();
			else this.toast( count > 0 ? `港口鱼王标本墙当前展出 ${ count } 尊纪录鱼王标本` : '标本墙尚待开张 · 钓获大鱼后会自动制成 3D 标本上墙', 3200 );

		}

	}

	restAtCampfire( targetHour, label = '下一时段' ) {

		const s = this.app?.settings;
		if ( ! s || ! Number.isFinite( targetHour ) ) return false;
		const prev = s.timeOfDay ?? 12;
		if ( targetHour <= prev + 0.1 ) s.day = ( s.day || 0 ) + 1;
		s.timeOfDay = ( ( targetHour % 24 ) + 24 ) % 24;
		if ( this.tideSystem ) {

			this.tideSystem.update( s.timeOfDay, s.day || 0, this.app?.weather );
			G.seaLevel.value = this.tideSystem.tide;

		}
		this.app?.updateSun?.();
		this.secrets?.prepare?.( 0 );
		this.trophyWall?.updateMarketBoard?.( this.marketReport() );
		this.app?.ui?.ui?.refresh?.();
		this.hud?.closeStand?.();
		const ts = this.tideSystem?.state;
		const tideNote = ts ? ` · 当前潮位 ${ ts.tide >= 0 ? '+' : '' }${ ts.tide.toFixed( 2 ) }m（${ ts.phaseLabel }）` : '';
		this.toast( `围炉小憩至「${ label }」${ tideNote }`, 3600 );
		return true;

	}

	cookFishAtCampfire( fishId ) {

		const f = this.state.inventory.find( ( x ) => x.id === fishId );
		if ( ! f ) return false;
		const name = FISH[ f.species ]?.name || '海鱼';
		this.state.release( fishId );
		this.mealBuff = { remaining: 900, fishName: name };
		this.applyGear();
		this.app.audio?.chime?.( 'bottle' );
		this.toast( `炭火烤制「${ name }」香气四溢！获得「暖胃海风」增益：抛竿距离 +12% · 精准刺鱼窗 +0.15s（持续 15 分钟）`, 4800 );
		if ( this.hud?.standOpen && this.hud.vendor?.kind === 'campfire' ) this.hud.renderCampfire();
		return true;

	}

	updateCampfire( dt ) {

		if ( this.mealBuff?.remaining > 0 ) {

			const wasOn = this.mealBuff.remaining > 0;
			this.mealBuff.remaining = Math.max( 0, this.mealBuff.remaining - dt );
			if ( wasOn && this.mealBuff.remaining <= 0 ) {

				this.applyGear();
				this.toast( '「暖胃海风」烤鱼增益已结束 · 可回西滩篝火营地再烤一尾', 2800 );

			}

		}
		if ( ! this.campfire ) return;
		const app = this.app, p = app.player, inp = app.input, ui = app.ui?.ui;
		const inRange = p.mode === 'walk' && this.campfire.inRange( p.position );
		if ( this.hud?.standOpen && this.hud.vendor?.kind === 'campfire' ) {

			if ( ! inRange || inp.hit( 'KeyG' ) || inp.hit( 'KeyE' ) ) this.hud.closeStand();
			return;

		}
		if ( ! inRange ) return;
		if ( app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| inp.enabled === false || inp.focused === false || inp.interrupted ) return;
		if ( ! p.prompt ) p.prompt = { key: 'G', text: '围炉歇息推进时光 / 炭火烤鱼增益' };
		if ( inp.hit( 'KeyG' ) ) {

			if ( this.hud?.openCampfire ) this.hud.openCampfire();
			else this.restAtCampfire( CAMPFIRE_TIME_SLOTS[ 0 ].hour, CAMPFIRE_TIME_SLOTS[ 0 ].label );

		}

	}

	updateNpcBarks( dt, p, env ) {

		if ( ! this.hud?.showBark || ! this.vendors?.length ) return;
		const app = this.app, ui = app.ui?.ui;
		const quiet = app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start
			|| this.hud.invOpen || this.hud.standOpen || this.hud.catchOpen || this.fight || this.landing;
		if ( quiet ) this.hud.hideBark?.();

		// Deliver queued second line of two-NPC dusk banter
		if ( this._banterQueue ) {

			this._banterQueue.delay -= dt;
			if ( this._banterQueue.delay <= 0 ) {

				const q = this._banterQueue;
				this._banterQueue = null;
				if ( ! quiet ) this.hud.showBark( q.speaker, q.line, 4400 );

			}

		}

		const timers = this._barkTimers || ( this._barkTimers = { joe: 6, marta: 10, otto: 8, dusk: 3, evening: 3 } );
		for ( const k in timers ) if ( timers[ k ] > 0 ) timers[ k ] = Math.max( 0, timers[ k ] - dt );
		if ( quiet || p.mode !== 'walk' ) return;

		// Two-NPC dusk sunset beach banter (Joe & Marta)
		const joe = this.stand?.vendor, marta = this.chandlery?.vendor, otto = this.harborElder;
		if ( joe && marta && joe.routine?.phase === 'dusk' && marta.routine?.phase === 'dusk' && ! joe.walking && ! marta.walking && timers.dusk <= 0 ) {

			const mx = ( joe.position.x + marta.position.x ) * 0.5;
			const mz = ( joe.position.z + marta.position.z ) * 0.5;
			if ( Math.hypot( p.position.x - mx, p.position.z - mz ) < 11 ) {

				const pair = DUSK_BANTER[ ( this._barkSeq ++ ) % DUSK_BANTER.length ];
				this.hud.showBark( pair[ 0 ].speaker, pair[ 0 ].line, 4000 );
				this._banterQueue = { speaker: pair[ 1 ].speaker, line: pair[ 1 ].line, delay: 3.8 };
				timers.dusk = 48;
				timers.joe = 30;
				timers.marta = 30;
				return;

			}

		}

		// Two-NPC evening village plaza banter under lanterns (Joe & Otto)
		if ( joe && otto && joe.routine?.phase === 'evening' && otto.routine?.phase === 'evening' && ! joe.walking && ! otto.walking && ( timers.evening ?? 0 ) <= 0 ) {

			const mx = ( joe.position.x + otto.position.x ) * 0.5;
			const mz = ( joe.position.z + otto.position.z ) * 0.5;
			if ( Math.hypot( p.position.x - mx, p.position.z - mz ) < 11 ) {

				const pair = EVENING_BANTER[ ( this._barkSeq ++ ) % EVENING_BANTER.length ];
				this.hud.showBark( pair[ 0 ].speaker, pair[ 0 ].line, 4000 );
				this._banterQueue = { speaker: pair[ 1 ].speaker, line: pair[ 1 ].line, delay: 3.8 };
				timers.evening = 48;
				timers.joe = 30;
				timers.otto = 30;
				return;

			}

		}

		// Solo proximity ambient barks as you pass Joe or Marta on the pier / beach / village
		for ( const v of this.vendors ) {

			if ( ! v.id || timers[ v.id ] > 0 ) continue;
			const d = Math.hypot( p.position.x - v.position.x, p.position.z - v.position.z );
			if ( d < 9.5 && Math.abs( p.position.y - v.position.y ) < 3 ) {

				const bark = pickNpcBark( v.id, env, this._barkSeq ++ );
				if ( bark ) this.hud.showBark( bark.speaker, bark.line, 4000 );
				timers[ v.id ] = 28;
				break;

			}

		}

	}

	refuel() {

		const l = this.state.refuel();
		if ( l > 0 ) {

			this._fuelOut = false;
			if ( this.app?.boatCtl ) this.app.boatCtl.fuelEmpty = false;
			this.toast( `已加油 · ${ l.toFixed( 0 ) } 升` );

		}

		return l;

	}

	navigateSurvey( id ) {

		if ( ! surveyDestination( this.state, id ) || ! this.worldMap?.toggle( true ) ) return false;
		return this.worldMap.selectDestination( 'survey-route-' + id );

	}

	claimSurvey( id ) {

		const app = this.app, ui = app.ui?.ui, vendor = this.hud?.vendor;
		if ( ! this.hud?.standOpen || vendor !== this.chandlery?.vendor || vendor?.kind !== 'shop'
			|| app.player.mode !== 'walk' || ! vendor.inRange( app.player.position ) || this.hud.boatView || this.hud.workshop?.isOpen
			|| app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud.invOpen || this.hud.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| app.input.enabled === false || app.input.focused === false || app.input.interrupted ) return false;
		if ( ! this.state.claimSurvey( id ) ) { this.toast( '尚未完成调查，或进度暂时无法保存', 3500 ); return false; }
		const titles = surveyTitles( this.state );
		this.toast( `生态调查已归档 · 酬金已到账，照片仍保留在图鉴中${ titles.length ? ' · 纪念称号：' + titles.join( '、' ) : '' }`, 5500 );
		return true;

	}

	talkRestoration( action ) {

		const app = this.app, ui = app.ui?.ui, vendor = this.hud?.vendor;
		if ( ! [ 'restore-start', 'restore-report' ].includes( action ) || ! this.hud?.standOpen || vendor !== this.chandlery?.vendor || vendor?.kind !== 'shop'
			|| app.player.mode !== 'walk' || ! vendor.inRange( app.player.position ) || this.hud.boatView || this.hud.workshop?.isOpen
			|| app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud.invOpen || this.hud.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| app.input.enabled === false || app.input.focused === false || app.input.interrupted ) return false;
		if ( ! this.state.voyageAction( action, { hour: this.hour } ) ) { this.toast( '行动条件尚未满足，或进度暂时无法保存', 3500 ); return false; }
		this.toast( action === 'restore-start' ? '回收袋和苗架已备好 · 按 M 找 ♧ 潜点，先回收旧网与废弃物' : '玛尔塔：“港口日志里会记着你。” · $80 谢礼与「海湾守护者」称号已领取', 6000 );
		return true;

	}

	selectBoat( id ) {

		const app = this.app, vendor = this.hud?.vendor, ui = app.ui?.ui;
		if ( typeof id !== 'string' || ! Object.hasOwn( BOATS, id ) || id === this.state.boatId || this._changingBoat
			|| ! this.hud?.standOpen || vendor !== this.chandlery?.vendor || vendor?.kind !== 'shop'
			|| app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud.invOpen || this.hud.catchOpen || this.fight || this.landing
			|| app.input.enabled === false || app.input.focused === false
			|| app.player.mode !== 'walk' || ! vendor.inRange( app.player.position ) ) return false;

		const previous = this.state.boatId;
		this.state.boatId = id;
		if ( ! this.state.save() ) {

			this.state.boatId = previous;
			this.toast( '无法保存进度，暂未换船。请允许此网站存储数据后重试；当前游戏可继续。', 6500 );
			return false;

		}
		// Rebuild the hull, water simulation and their GPU bindings together on the next load.
		this._changingBoat = true;
		try {

			this.cancelLine( true );
			this.endLanding();
			app.input.clear();
			window.location.reload();
			return true;

		} catch ( e ) {

			this.state.boatId = previous;
			this.state.save();
			this._changingBoat = false;
			this.toast( '重新载入失败，当前船只已保留，请稍后重试换船。', 5500 );
			return false;

		}

	}

	canCustomizeBoat() {

		const app = this.app, vendor = this.hud?.vendor, ui = app.ui?.ui;
		return !! ( this.hud?.standOpen && vendor === this.chandlery?.vendor && vendor?.kind === 'shop'
			&& ! this._changingBoat && ! app.freeCam && ! this.worldMap?.open && ! this.guide?.open
			&& ! ui?.helpOpen && ! ui?.panelOpen && ! ui?._photo && ! ui?._start
			&& ! this.hud.invOpen && ! this.hud.catchOpen && ! this.fight && ! this.landing
			&& app.input.enabled !== false && app.input.focused !== false
			&& app.player.mode === 'walk' && vendor.inRange( app.player.position ) );

	}

	saveBoatCustomization( config ) {

		if ( ! this.canCustomizeBoat() ) return false;
		if ( ! this.state.customizeBoat( config ) ) {

			this.toast( '外观暂未保存，请允许网站存储数据后重试。', 5000 );
			return false;

		}
		this.toast( '涂装与外观部件已保存 · 登船即可使用' );
		return true;

	}

	toast( text, ms = 2600 ) {

		if ( this.hud ) this.hud.toast( text, ms );
		else console.log( '[game]', text );

	}

	get canFish() {

		const app = this.app, p = app.player;
		return ! app.freeCam && ! p.climbing && ! this.landmarks?.spyglassActive && ( p.mode === 'walk' || p.mode === 'deck' ) && ! ( app.ui && app.ui.ui && app.ui.ui._photo );

	}

	rescueToHarbor() {

		const app = this.app;
		this.cancelLine( true );
		this.endLanding();
		this.rod.equip( false );
		this.hud?.toggleInventory( false );
		this.hud?.closeStand();
		this.worldMap?.toggle( false );
		if ( app.freeCam ) app.setFreeCam( false );
		app.boatCtl.reset();
		app.input.clear();
		app.player.rescueToHarbor();
		this._caveVisits = 0;
		this.rescueHold = 0;
		if ( this.voyage ) this.voyage.haul = this.voyage.world.haul = 0;
		this.seaObservation = { progress: 0, eligible: false, ready: false };
		this._lmb = this._rmb = this._wasDriven = false;
		this._sonar = null;
		this._sonarT = 0;
		this.state.save();
		this.toast( '救援完成 · 船已扶正并拖回泊位，你已返回码头；渔获和进度已保留', 5000 );

	}

	updateRescue( dt ) {

		const app = this.app, inp = app.input, ui = app.ui?.ui;
		const blocked = app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen
			|| inp.enabled === false || inp.focused === false || inp.interrupted;
		if ( ! blocked && inp.down?.( 'KeyX' ) ) {

			this.rescueHold = ( this.rescueHold || 0 ) + Math.min( Math.max( dt, 0 ), 0.1 );
			if ( this.rescueHold >= 2 ) this.rescueToHarbor();

		} else this.rescueHold = 0;

	}

	get voyageTarget() { return this.state.voyage?.station === 4 ? this.stand?.vendor.position : this.voyage?.target; }

	returnStation() {

		const app = this.app, ui = app.ui?.ui, vendor = this.hud?.vendor;
		if ( ! this.hud?.standOpen || vendor !== this.stand?.vendor || vendor?.kind !== 'buyer' || app.player.mode !== 'walk' || ! vendor.inRange( app.player.position )
			|| app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open || this.hud.invOpen || this.hud.catchOpen
			|| this.fight || this.landing || this.rescueHold > 0 || app.input.enabled === false || app.input.focused === false || app.input.interrupted ) return false;
		if ( ! this.state.voyageAction( 'return', { hour: this.hour } ) ) return false;
		this.toast( '乔：“下封信，我会告诉他们，海湾七号的灯又亮了。” · B 查看完整电台日志', 6500 ); return true;

	}

	get storyTarget() {

		if ( ! this.state.story || ( this.state.story.stage === 0 && this.state.orderIndex < 1 ) ) return null;
		const location = storyObjective( this.state ).location;
		if ( location === 'joe' ) return this.stand?.vendor.position || STAND;
		if ( location === 'marta' ) return this.chandlery?.vendor.position || CHANDLERY;
		return this.storyWorld?.[ location ]?.position || STORY_SPOTS[ location ] || null;

	}

	talkStory( choice ) {

		const app = this.app, vendor = this.hud?.vendor, ui = app.ui?.ui;
		if ( ! this.hud?.standOpen || ! vendor || app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?._photo || this.guide?.open
			|| app.input.focused === false || app.player.mode !== 'walk' || ! vendor.inRange( app.player.position ) || this.fight ) return false;
		const dialogue = storyDialogue( this.state, vendor.kind );
		if ( ! dialogue?.choices.some( ( option ) => option.id === choice ) ) return false;
		if ( ! this.state.storyEvent( choice ) ) return false;
		this.toast( '剧情已更新 · 按 I 查看「最后一盏归航灯」日志', 3500 );
		return true;

	}

	updateStory( dt ) {

		if ( ! this.storyWorld ) return;
		const app = this.app, p = app.player, input = app.input, ui = app.ui?.ui;
		this.storyWorld.update( this.state.story, this.hour, dt );
		if ( app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen
			|| input.enabled === false || input.focused === false || input.interrupted || this._cardDismissed ) return;
		const stage = this.state.story.stage, location = storyObjective( this.state ).location;
		if ( ! [ 1, 3, 5 ].includes( stage ) ) return;
		const target = this.storyTarget;
		const afloat = location === 'reef';
		if ( afloat ? ! [ 'boat', 'deck' ].includes( p.mode ) : p.mode !== 'walk' ) return;
		const pos = afloat ? app.boatCtl.position : p.position;
		if ( Math.hypot( pos.x - target.x, pos.z - target.z ) > ( afloat ? 12 : 3 ) ) return;
		if ( ! afloat && Math.abs( p.position.y - target.y ) > 2.5 ) return;
		const busy = p.busy || this.rod.equipped || this.fight;
		const stopped = ! afloat || ( ! app.boatCtl.capsized && app.boatCtl.speed < 1.2 );
		const hour = this.hour;
		const timeOK = stage === 1 || ( stage === 5 ? hour >= 18 || hour < 6 : afloat ? hour >= 17 && hour < 20 : hour >= 6 && hour < 18 );
		const action = stage === 1 ? '拾取瓶中信' : stage === 5 ? '点亮归航灯' : '核对旧航线';
		p.prompt = { key: 'G', text: busy ? '先收起鱼竿，再调查线索' : ! stopped ? '先减速停稳，再观察礁线'
			: ! timeOK ? `等待${ stage === 5 ? '夜间 18:00–06:00' : afloat ? '暮色 17:00–20:00' : '白天 06:00–18:00' } · H 可调整时刻` : action };
		if ( ! busy && stopped && timeOK && input.hit( 'KeyG' ) ) {

			if ( this.state.storyEvent( stage === 1 ? 'bottle' : stage === 3 ? 'survey' : 'light', { hour } ) ) {

				this.storyWorld.update( this.state.story, hour, 0 );
				this.toast( stage === 5 ? '归航灯亮了 · 渔港谢礼 $150 · 按 I 阅读结局' : '已记录新线索 · 按 I 查看剧情日志', 5000 );

			}

		}

	}

	get seaJournalTarget() {

		if ( ! this.state.seaJournal ) return null;
		const location = seaJournalObjective( this.state ).location;
		if ( location === 'joe' ) return this.stand?.vendor.position || STAND;
		const target = this._seaTarget ||= new Vector3();
		if ( location === 'abyss' ) {

			const gate = this.app.abyssScene?.gateways?.[ 0 ];
			const x = WORLD.abyss.center.x + ( gate?.x ?? 0 ), z = WORLD.abyss.center.z + ( gate?.z ?? - 34 );
			return target.set( x, ( gate?.floor ?? this.app.terrainData?.heightAt( x, z ) ?? - 22 ) + 2.5, z );

		}
		if ( location === 'elder' && this.app.deepBeast?.creaturePosition ) return target.copy( this.app.deepBeast.creaturePosition ).add( { x: 0, y: 6, z: 0 } );
		return null;

	}

	talkSeaJournal( choice ) {

		const app = this.app, vendor = this.hud?.vendor, ui = app.ui?.ui;
		if ( ! this.hud?.standOpen || ! vendor || vendor !== this.stand?.vendor
			|| app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud.invOpen || this.hud.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| app.input.enabled === false || app.input.focused === false || app.input.interrupted
			|| app.player.mode !== 'walk' || ! vendor.inRange( app.player.position ) ) return false;
		const dialogue = seaJournalDialogue( this.state, vendor.kind );
		if ( ! dialogue?.choices.some( ( option ) => option.id === choice ) || ! this.state.seaJournalEvent( choice ) ) return false;
		this.toast( this.state.seaJournal.stage === 4 ? '深海见证者 · 这一程已写入航海手记，按 I 阅读' : '已记下深海传闻 · 按 M 查看 ◎ 见闻目标，按 I 查看手记', 5000 );
		return true;

	}

	updateSeaJournal( dt ) {

		const observation = this.seaObservation ||= { progress: 0, eligible: false, ready: false };
		const reset = () => { observation.progress = 0; observation.eligible = observation.ready = false; };
		const app = this.app, p = app.player, input = app.input, ui = app.ui?.ui;
		const stage = this.state?.seaJournal?.stage;
		if ( ! [ 1, 2 ].includes( stage ) || app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen || this._cardDismissed
			|| input.enabled === false || input.focused === false || input.interrupted
			|| this.rescueHold > 0 || input.down?.( 'KeyX' ) || app.boatCtl?.capsized
			|| p.mode !== 'swim' || p.position.y >= - 4 || p.busy || this.rod.equipped || this.fight || this.landing ) { reset(); return; }
		const target = this.seaJournalTarget;
		const camera = app.camera;
		if ( ! target || ! camera || camera.position.y >= - 2
			|| ! [ target, p.position, camera.position ].every( ( point ) => [ point.x, point.y, point.z ].every( Number.isFinite ) ) ) { reset(); return; }
		const distance = p.position.distanceTo( target );
		if ( stage === 1 ) {

			reset();
			if ( distance > 9 || Math.abs( p.position.y - target.y ) > 5.5 ) return;
			p.prompt = { key: 'G', text: '记录沉没门廊 · 深海的回声' };
			if ( input.hit( 'KeyG' ) && this.state.seaJournalEvent( 'ruins' ) ) this.toast( '门廊仍在海底 · 按 M 查看巨章位置，按 L 开灯慢慢靠近', 5000 );
			return;

		}
		if ( distance > 32 ) { reset(); return; }
		const direction = this._seaDirection ||= new Vector3();
		const toward = this._tmp ||= new Vector3();
		toward.copy( target ).sub( camera.position );
		camera.getWorldDirection( direction );
		const facing = toward.lengthSq() > 0.01 && direction.dot( toward.normalize() ) >= Math.cos( Math.PI / 6 );
		const still = ( p.velocity?.length() ?? Infinity ) < 1.3;
		// Terrain can hide the elder even at short range. A free camera or a surface visit never counts.
		const inkBlocked = !! app.deepBeast?.inkOccludes?.( camera.position, target );
		let visible = ! inkBlocked;
		if ( distance <= 18 && facing && app.terrainData ) for ( let i = 1; i < 5; i ++ ) {

			const t = i / 5, from = camera.position;
			const ground = app.terrainData.heightAt( from.x + ( target.x - from.x ) * t, from.z + ( target.z - from.z ) * t );
			if ( ! Number.isFinite( ground ) || ground + 0.3 > from.y + ( target.y - from.y ) * t ) { visible = false; break; }

		}
		observation.eligible = distance <= 18 && facing && still && visible;
		if ( observation.eligible ) observation.progress = Math.min( 1, observation.progress + ( Number.isFinite( dt ) ? Math.min( Math.max( dt, 0 ), 0.1 ) : 0 ) / 6 );
		else observation.progress = 0;
		observation.ready = observation.progress >= 1 - 1e-8;
		p.prompt = { key: observation.ready ? 'G' : distance > 18 || ! facing ? 'L' : '观察', text: observation.ready ? '记录巨章见闻 · 不必带走任何东西'
			: distance > 18 ? '按 L 开灯，再靠近巨章一些 · 保持距离即可观察'
				: inkBlocked ? '墨雾遮住了视线 · 退开一些，等待墨雾散去'
				: ! facing || ! visible ? '按 L 开灯，面向巨章观察 · ◎ 为巨章当前位置'
					: ! still ? '松开移动键，停下来安静观察巨章'
						: `安静观察 ${ Math.min( 6, Math.floor( observation.progress * 6 + 1e-8 ) ) } / 6 秒 · 保持注视` };
		if ( observation.ready && input.hit( 'KeyG' ) && this.state.seaJournalEvent( 'witness' ) ) {

			reset();
			this.toast( '深海见闻已记下 · 平安回港，把故事讲给乔听；按 I 阅读手记', 6000 );

		}

	}

	get expeditionTarget() {

		if ( ! this.state?.expedition || ! this.state.isGroundUnlocked( 'reef' ) ) return null;
		const location = expeditionObjective( this.state ).location;
		if ( location === 'joe' ) return this.stand?.vendor.position || STAND;
		if ( location === 'compass' && this._caveVisits !== 3 && this.app.wreckScene ) {

			const z = CAVE_SITE.z + ( this._caveVisits & 1 ? 9 : - 9 );
			return new Vector3( CAVE_SITE.x, this.app.terrainData.heightAt( CAVE_SITE.x, z ) + 2.5, z );

		}
		return this.app.wreckScene?.targets[ location ] || null;

	}

	talkExpedition( choice ) {

		const app = this.app, ui = app.ui?.ui, vendor = this.hud?.vendor;
		if ( ! this.hud?.standOpen || vendor !== this.stand?.vendor || ! vendor || app.player.mode !== 'walk' || ! vendor.inRange( app.player.position )
			|| app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud.invOpen || this.hud.catchOpen || this.fight || this.landing || this.rescueHold > 0
			|| app.input.enabled === false || app.input.focused === false || app.input.interrupted ) return false;
		const dialogue = expeditionDialogue( this.state, vendor.kind );
		if ( ! dialogue?.choices.some( ( c ) => c.id === choice ) || ! this.state.expeditionEvent( choice ) ) return false;
		this.toast( this.state.expedition.stage === 5 ? '归潮号的故事已回港 · 按 I 阅读探索日志' : '已记下归潮号位置 · 按 M 跟随 ⚓，按 I 查看日志', 5000 );
		return true;

	}

	updateExpedition() {

		const app = this.app, p = app.player, input = app.input, ui = app.ui?.ui, stage = this.state?.expedition?.stage;
		if ( ! [ 1, 2, 3 ].includes( stage ) ) { this._caveVisits = 0; return; }
		if ( ! app.wreckScene || app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?.panelOpen || ui?._photo || ui?._start || this.guide?.open
			|| this.hud?.invOpen || this.hud?.standOpen || this.hud?.catchOpen || this._cardDismissed
			|| input.enabled === false || input.focused === false || input.interrupted || this.rescueHold > 0 || input.down?.( 'KeyX' ) || app.boatCtl?.capsized
			|| p.mode !== 'swim' || p.position.y >= - 3 || p.busy || this.rod.equipped || this.fight || this.landing ) return;
		if ( stage === 3 && Math.abs( p.position.x - CAVE_SITE.x ) < 2.0 ) for ( const [ bit, offset ] of [ [ 1, - 9 ], [ 2, 9 ] ] ) {

			const z = CAVE_SITE.z + offset, floor = app.terrainData.heightAt( CAVE_SITE.x, z );
			if ( Math.abs( p.position.z - z ) < 2.5 && p.position.y > floor + 0.5 && p.position.y < floor + 4 ) this._caveVisits = ( this._caveVisits || 0 ) | bit;

		}
		if ( stage === 3 && this._caveVisits !== 3 ) {

			if ( p.position.distanceTo( app.wreckScene.cavePosition ) < 22 ) p.prompt = { key: '探索', text: '沿岩洞中央通道游向另一端 · 按 M 查看当前目标' };
			return;

		}
		const target = this.expeditionTarget;
		if ( ! target || ! subjectVisible( app, target, stage === 1 ? 6 : 3.5, 0.65 ) || p.position.distanceTo( target ) > ( stage === 1 ? 7 : 4 ) ) return;
		p.prompt = { key: 'G', text: stage === 1 ? '辨认归潮号船首' : stage === 2 ? '阅读货舱里的旧航海日志' : '记录岩洞出口的旧罗盘' };
		if ( input.hit( 'KeyG' ) && this.state.expeditionEvent( stage === 1 ? 'bow' : stage === 2 ? 'log' : 'compass' ) ) {

			this.toast( stage === 1 ? '归潮号找到了 · 从中部破口或上方进入货舱' : stage === 2 ? '日志记下了潮光岩洞的方向 · 按 M 跟随 ⚓' : '旧罗盘的航线已记下 · 平安回港，把故事讲给乔听', 5500 );

		}

	}

	// ---- per frame (after the player / camera update)
	update( dt ) {

		const app = this.app, p = app.player, inp = app.input, rod = this.rod;
		const ui = app.ui?.ui;
		this._cardDismissed = false;
		if ( ! this.hud && app.ui && app.ui.ui && typeof document !== 'undefined' && document.head ) {

			const ui = app.ui.ui;
			this.hud = new GameHUD( ui, this );
			// the minimap (lower right) and the first-play guide (intro, one-time tips; replay from F1)
			this.minimap = new Minimap( ui.hud || ui.root, this );
			this.worldMap = new WorldMap( ui, this, this.minimap );
			this.guide = new Guide( ui, this, this.minimap );
			ui.onReplayGuide = () => this.guide.replay();

		}

		this.updateRescue( dt );
		const modalBlocked = !! ( this.worldMap?.open || ui?._start || ui?.helpOpen || ui?._photo || this.guide?.open || this.hud?.workshop?.isOpen );
		const can = this.canFish;
		if ( inp.hit( 'KeyR' ) && can && ! this.fight && ! modalBlocked && ! this.hud?.invOpen && ! this.hud?.standOpen ) {

			rod.equip( ! rod.equipped );
			if ( ! rod.equipped ) this.cancelLine();
			this.toast( rod.equipped ? '已取出鱼竿 · 按住鼠标左键蓄力抛竿' : '已收起鱼竿', 1600 );

		}

		if ( ! can && rod.equipped ) {

			// swimming, driving, free camera: the line comes in and the rod goes away
			this.cancelLine( true );
			rod.equip( false );

		}

		if ( this.hud && ( inp.hit( 'KeyI' ) || inp.hit( 'Tab' ) ) && ( this.hud.invOpen || ! modalBlocked ) ) this.hud.toggleInventory();
		if ( this.hud && inp.hit( 'Escape' ) ) {

			this.hud.toggleInventory( false );
			this.hud.closeStand();

		}
		if ( inp.hit( 'KeyB' ) ) this.voyage?.openRadio();

		const panelOpen = this.worldMap?.open || this.hud && ( this.hud.invOpen || this.hud.standOpen );
		const fishingPaused = !! ( panelOpen || ui?.helpOpen || inp.focused === false || inp.interrupted );
		if ( fishingPaused ) {

			if ( rod.state === 'windup' ) {

				rod.setState( 'idle' );
				rod.power = 0;

			}
			rod.crankRate = 0;
			this._lmb = this._rmb = false;

		} else if ( this._fishingPaused ) {

			// Require a fresh click after closing a menu or returning to the tab.
			inp.mouseDown = inp.rightDown = false;
			this._lmb = this._rmb = false;

		}
		this._fishingPaused = fishingPaused;
		this._fishingPauseHint = inp.focused === false || inp.interrupted ? '钓鱼已暂停 · 返回游戏窗口后继续' : '钓鱼已暂停 · 关闭当前界面后继续';
		// mouse edges (the left button also looks around while the pointer isn't captured)
		const lmb = ! fishingPaused && inp.mouseDown && inp.enabled, rmb = ! fishingPaused && inp.rightDown && inp.enabled;
		const lDown = lmb && ! this._lmb, lUp = ! lmb && this._lmb, rDown = rmb && ! this._rmb;
		this._lmb = lmb;
		this._rmb = rmb;

		if ( rod.equipped && ! fishingPaused ) {

			if ( rod.state === 'idle' && inp.hit( 'KeyQ' ) ) this.cycleBait();
			if ( rod.state === 'idle' && lDown ) rod.startWindup();
			else if ( rod.state === 'windup' && lUp ) rod.release();
			else if ( rod.state === 'floating' ) {

				if ( lDown ) this.strike();
				else if ( rDown ) {

					rod.retrieve();
					this.bite = null;

				}

			} else if ( rod.state === 'flying' && rDown ) rod.retrieve();

		}

		// bites and the fight
		if ( ! fishingPaused && rod.state === 'floating' ) this.updateBite( dt );
		else if ( ! this.fight ) {

			rod.dip = Math.max( 0, rod.dip - ( fishingPaused ? 0 : dt ) * 4 );
			if ( rod.bobberShiftX ) rod.bobberShiftX *= Math.exp( - ( fishingPaused ? 0 : dt ) * 8 );
			if ( rod.bobberShiftZ ) rod.bobberShiftZ *= Math.exp( - ( fishingPaused ? 0 : dt ) * 8 );

		}
		if ( this.fight && ! fishingPaused ) this.updateFight( dt, lmb, rmb );

		const wind = this.tideSystem ? { x: this.tideSystem.windX, z: this.tideSystem.windZ, speed: this.tideSystem.windSpeed } : null;
		rod.update( fishingPaused ? 0 : dt, { visible: can, fight: this.fight, wind } );
		// Live 3D hooked fish fighting underwater, tail-walking & breaching above the waves
		if ( this.fight && rod.state === 'fighting' && can && rod.fishMouth ) {

			this.display?.showFighting?.( this.fight.species, this.fight.kg, {
				mouth: rod.fishMouth,
				heading: rod.fishHeading,
				fight: this.fight,
				waterY: rod.waterY,
				bank: rod.fishBank,
			}, fishingPaused ? 0 : dt );
			// Surface churn & tail-walk spray trails
			if ( ! fishingPaused && this.app.spray && dt > 0 ) {

				const nearSurf = Math.abs( rod.fishMouth.y - rod.waterY ) < 0.42;
				const tailwalk = this.fight.breachPhase === 'airborne' && this.fight.breachKind === 'tailwalk' && ( this.fight.breachHeight || 0 ) < 1.1;
				const rate = tailwalk ? 24 : ( nearSurf ? 8 + this.fight.surge * 14 : 0 );
				if ( rate > 0 && Math.random() < dt * rate ) this.emitFightSplash( rod.fishMouth, 'churn', this.fight.kg );

			}

		} else if ( ! this.landing && this.display?.mode === 'fighting' ) {

			this.display.hide?.();

		}
		// Feed live bobber & FishAI state to nearby 3D swimming fish schools
		if ( app.reef?.setBaitLure ) {

			if ( rod.state === 'floating' && this.bite?.aiState && this.bite.aiState !== 'patrol' ) {

				app.reef.setBaitLure( {
					x: rod.bobber.x,
					y: rod.bobber.y,
					z: rod.bobber.z,
					state: this.bite.aiState,
					orbitAngle: this.bite.intent?.orbitAngle ?? 0,
					orbitRadius: this.bite.intent?.orbitRadius ?? 1.2,
				} );

			} else app.reef.setBaitLure( null );

		}
		// the landed fish hangs on the end of the line, turned to face you, then goes in the cooler. With
		// the HUD the catch card comes up once the fish has swung in, and the fish stays (slowly turning)
		// until the card is dismissed (click, E, Esc) or times out.
		const L = this.landing;
		if ( L && rod.state === 'landing' && can ) {

			const c = app.camera.position, m = rod.bobber;
			let yaw = Math.atan2( c.x - m.x, c.z - m.z );
			if ( L.card ) {

				if ( ! L.shown && rod.t > 0.3 ) {

					L.shown = true;
					this.hud.showCatch( L.card, CATCH_CARD_MS );

				}

				if ( L.shown ) {

					// a slow turn so both flanks show
					if ( ! this.hud.portrait?.loading ) L.cardT += dt;
					yaw += Math.sin( L.cardT * 0.7 ) * 0.55;
					if ( lDown || inp.hit( 'KeyE' ) || inp.hit( 'Escape' ) || L.cardT > CATCH_CARD_MS / 1000 ) {

						this._cardDismissed = true; // this frame's E / click belong to the card
						this.endLanding();

					}

				}

			}

			if ( this.landing ) {

				// Swing the glistening 3D fish up out of the sea before the full-screen catch card opens,
				// then hand off cleanly to the studio FishPortrait so nothing overlaps; headless keeps hanging.
				if ( ! L.card || ! L.shown ) {

					this.display.show?.( L.species, L.kg, m, yaw, dt );
					if ( ! L.shown && this.app.spray && Math.random() < dt * 18 ) this.emitFightSplash( m, 'drip', L.kg );

				} else if ( this.display.shown ) this.display.hide();
				if ( ! L.card && rod.t > 2.8 ) this.endLanding();

			}

		} else if ( this.landing || ( this.display.shown && this.display.mode !== 'fighting' ) ) this.endLanding();

		p.busy = rod.lineInWater || rod.state === 'windup';

		this.updateBoat( dt );

		// the traders (GTA-style multi-location daily routines driven by clock & weather)
		const npcEnv = this._npcEnv || ( this._npcEnv = { hour: 12, rain: 0, thunderstorm: false } );
		npcEnv.hour = this.hour;
		npcEnv.rain = app.weather?.rainIntensity ?? app.weather?.rainAmount ?? 0;
		npcEnv.thunderstorm = !! app.weather?.thunderstorm;
		for ( const v of this.vendors ) v.update( dt, p.mode === 'walk' ? p.position : null, npcEnv, app.audio );
		this.updateVendors( inp, p );
		this.updateNpcBarks( dt, p, npcEnv );
		this.updateStory( dt );
		this.updateSeaJournal( dt );
		this.updateExpedition();
		this.fieldCamera?.update( dt );
		this.voyage?.update( dt );
		this.secrets?.update();
		this.landmarks?.update();
		this.updateDriftBottles( dt );
		this.updateTidalForage( dt );
		this.updateTrophyWall();
		this.updateCampfire( dt );
		this.trophyWall?.updateMarketBoard?.( this.marketReport() );
		this.pierBirds?.update( dt, this._driftT || 0, p.mode === 'walk' ? p.position : null );

		// prompts when the player has nothing to say
		if ( fishingPaused && can && rod.equipped ) p.prompt = this.prompt();
		else if ( ! p.prompt && can ) p.prompt = this.prompt();

		const aboard = p.mode === 'boat' || p.mode === 'deck';
		const capsized = !! app.boatCtl?.capsized;
		if ( capsized || this.rescueHold > 0 ) p.prompt = { key: 'X', text: '长按 2 秒救援回港 · 保留已获渔获和进度' };
		// the catch card's live fish portrait (or one queued thumbnail)
		if ( this.hud && this.hud.portrait ) this.hud.portrait.update( dt );
		const baitId = this.state?.equippedBait || 'standard';
		const bCtl = app.boatCtl;
		let clearance = null;
		if ( aboard && bCtl && app.terrainData ) {

			const seaLevel = this.tideSystem?.tide ?? this.secrets?.tide ?? 0;
			const groundY = app.terrainData.heightAt( bCtl.position.x, bCtl.position.z );
			clearance = evaluateReefClearance( groundY, seaLevel, this.state?.boatId );
			if ( this._reefWarnCd > 0 ) this._reefWarnCd = Math.max( 0, this._reefWarnCd - dt );
			if ( bCtl.driven && ! bCtl.moored && clearance.status === 'grounding' && this._reefWarnCd <= 0 ) {

				this._reefWarnCd = 12;
				this.toast( `浅礁吃水警告（水深 ${ clearance.waterDepth.toFixed( 1 ) }m）· 当前潮位偏低，注意绕开暗礁或减速！`, 3200 );

			}

		}
		const helm = aboard && bCtl ? {
			knots: ( bCtl.speed || 0 ) * 1.94384,
			heading: ( ( Math.round( ( Math.atan2( Math.sin( bCtl.getYaw?.() || 0 ), - Math.cos( bCtl.getYaw?.() || 0 ) ) * 180 / Math.PI ) ) % 360 ) + 360 ) % 360,
			cruise: !! bCtl.cruiseActive,
			anchored: !! bCtl.anchored,
			driven: !! bCtl.driven,
			clearance,
		} : null;
		const fishAI = rod.state === 'floating' && this.bite?.aiState ? {
			state: this.bite.aiState,
			label: this.bite.intent?.label || '',
			awareness: this.bite.awareness || 0,
			suspicion: this.bite.suspicion || 0,
		} : null;
		if ( this.hud ) this.hud.update( {
			rescue: capsized || this.rescueHold > 0 ? { capsized, hold: Math.min( 1, this.rescueHold / 2 ) } : null,
			fuel: aboard ? { litres: this.state.fuelL, tank: this.state.stats.fuelL } : null,
			sonar: aboard && this.state.stats.finder ? this._sonar : null,
			helm,
			tide: this.tideSystem?.state || null,
			fishAI,
			streak: this.catchStreak || 0,
			bait: rod.equipped ? { id: baitId, name: BAITS[ baitId ].name, count: baitCountLabel( this.state?.baits, baitId ) } : null,
			fight: this.fight,
			casting: rod.state === 'windup',
			power: rod.power,
			bite: this.bite && this.bite.phase === 'take',
			aiming: rod.equipped,
		} );
		if ( this.minimap ) this.minimap.update( dt );
		if ( this.worldMap ) this.worldMap.update( dt );
		if ( this.guide ) this.guide.update( dt );

	}

	prompt() {

		const rod = this.rod, p = this.app.player;
		if ( this._fishingPaused && rod.equipped ) return { key: '…', text: this._fishingPauseHint };
		if ( ! rod.equipped ) {

			// by the water (boat deck, pier, the wet beach, wading): suggest the rod
			const byWater = p.mode === 'deck' || ( p.mode === 'walk' && [ 'wood', 'wetsand', 'water' ].includes( p.surface ) );
			return byWater ? { key: 'R', text: '取出鱼竿' } : null;

		}

		const b = this.bite;
		switch ( rod.state ) {

			case 'idle': {

				const baitId = this.state?.equippedBait || 'standard';
				return { key: '左键', text: `按住蓄力，松开抛竿 · 鱼饵：${ BAITS[ baitId ].name }（Q 切换） · R 收竿` };

			}
			case 'windup': return { key: '左键', text: '松开抛竿（蓄力越久，抛得越远）' };
			case 'flying': return null;
			case 'floating':
				if ( b && b.phase === 'take' ) return { key: '左键', text: '快提竿！精准刺鱼窗口！' };
				if ( b && b.aiState === 'nibble' ) return { key: '…', text: '鱼在轻口试探 · 浮漂微颤，等彻底沉水再提竿' };
				if ( b && b.aiState === 'inspect' ) return { key: '…', text: '鱼正绕饵观察 · 稳住鱼竿，切勿提前抽线' };
				if ( b && b.aiState === 'curious' ) return { key: '…', text: '水下有鱼影靠近试探… · 保持静止' };
				if ( b && b.aiState === 'flee' ) return { key: '右键', text: '鱼受惊游远了 · 等待下一群鱼或右键重抛' };
				if ( b && b.phase === 'nibble' ) return { key: '…', text: '鱼在试探鱼饵 · 等浮漂被拉入水中再提竿' };
				return { key: '右键', text: '等待鱼群靠近 · 点击鼠标右键收线' };
			case 'retrieving': return { key: '右键', text: '正在收线' };
			case 'fighting': {

				const f = this.fight;
				if ( f?.breachPhase === 'airborne' ) {

					return f.bowing
						? { key: '压竿', text: '正压竿泄力中 · 等鱼落水后再继续收线！' }
						: { key: '松手', text: '⚡ 鱼正在空中洗鳃！快松开左键（或按右键）压竿泄力！' };

				}
				if ( f?.breachPhase === 'telegraph' ) return { key: '准备', text: '↑ 鱼正冲向水面准备跃水洗鳃 · 准备松手压竿！' };
				if ( f && f.tension > f.band[ 1 ] ) return { key: '左键', text: '鱼线张力过大 · 快松手！' };
				if ( f && f.distance < 3.0 ) return { key: '左键', text: '鱼已到船边 · 稳住按住收线抄网起鱼！' };
				return { key: '左键', text: '按住收线 · 张力变红或鱼跃水时松手' };

			}
			case 'landing': return null;
			default: return null;

		}

	}

	// fuel burn at the helm (the engine stops when the tank is dry) and the fish finder
	updateBoat( dt ) {

		const app = this.app, b = app.boatCtl, p = app.player, s = this.state;
		const stats = s.stats;
		if ( b ) b.fuelEmpty = s.fuelL <= 0;
		if ( b.driven ) {

			const left = s.burn( fuelBurn( b.rpm ) * stats.fuelBurnMul * dt );
			if ( left <= 0 ) {

				b.fuelEmpty = true;
				b.throttle = 0;
				b.cruiseActive = false;
				if ( ! this._fuelOut ) this.toast( '燃油耗尽 · 请到船屋旁的船具店购买柴油', 4000 );
				this._fuelOut = true;

			}

		} else if ( this._wasDriven ) s.save();
		this._wasDriven = b.driven;

		if ( ( p.mode === 'boat' || p.mode === 'deck' ) && stats.finder ) {

			this._sonarT -= dt;
			if ( this._sonarT <= 0 ) {

				this._sonarT = 0.5;
				const x = b.position.x, z = b.position.z;
				const seaLevel = this.tideSystem?.tide ?? this.secrets?.tide ?? 0;
				const depth = Math.max( 0, seaLevel - app.terrainData.heightAt( x, z ) );
				const h = this.habitatAtPoint( x, z, Math.max( 0, - app.terrainData.heightAt( x, z ) ) );
				const unlocked = s.canFishAt( h );
				let rich = 0;
				if ( unlocked ) for ( const k in h ) rich += h[ k ];
				const ctx = this.fishingContext( { x, z } );
				const cond = fishingConditions( { ...ctx, hour: this.hour, habitat: h } );
				const species = unlocked ? activeSpeciesAt( h, this.hour, ctx, 3 ).map( ( item ) => item.name ) : [];
				this._sonar = {
					depth,
					fish: Math.min( 1, rich / 1.4 ),
					zone: unlocked ? habitatName( h ) : '未开放水域',
					species,
					condTag: unlocked && cond.tags.length ? cond.tags[ 0 ] : '',
				};

			}

		}

	}

	updateVendors( inp, p ) {

		const hud = this.hud;
		const app = this.app, ui = app.ui?.ui;
		let near = null;
		if ( p.mode === 'walk' ) for ( const v of this.vendors ) if ( v.inRange( p.position ) ) near = v;
		for ( const v of this.vendors ) v.talking = !! ( hud && hud.standOpen && hud.vendor === v );
		if ( hud && hud.standOpen && hud.vendor?.kind !== 'trophy' && hud.vendor?.kind !== 'campfire' && ( ! near || near !== hud.vendor ) ) hud.closeStand();
		if ( app.freeCam || this.worldMap?.open || ui?.helpOpen || ui?._photo || ui?._start || this.guide?.open
			|| hud?.invOpen || this.rescueHold > 0 || inp.enabled === false || inp.focused === false || inp.interrupted ) return;
		if ( ! near ) {

			if ( p.mode === 'walk' && ! p.prompt && ! this.fight && ! this._cardDismissed && ! ( hud && hud.catchOpen ) ) {

				for ( const v of this.vendors ) {

					if ( v.nearEmptyStall?.( p.position ) ) {

						const shortName = v.name.split( ' ·' )[ 0 ];
						const place = v.routine?.placeLabel || '岛上他处';
						const act = v.routine?.activity || '外出中';
						p.prompt = { key: 'M', text: `${ shortName }目前在${ place }（${ act }）· 按 M 查看实时位置` };
						break;

					}

				}

			}
			return;

		}
		if ( this.fight || this._cardDismissed || ( hud && hud.catchOpen ) ) return;
		if ( ! p.prompt ) p.prompt = { key: 'E', text: hud && hud.standOpen ? '离开' : `与${ near.name.split( ' ·' )[ 0 ] }交谈` };
		if ( inp.hit( 'KeyE' ) ) {

			if ( ! hud ) {

				if ( near.kind === 'buyer' ) this.sellAll(); // headless: straight sale

			} else if ( hud.standOpen ) hud.closeStand();
			else hud.openStand( near );

		}

	}

	marketReport() {

		return getMarketReport( {
			day: this.tideSystem?.day ?? this.app?.settings?.day ?? 0,
			hour: this.hour,
			rain: !! this.app?.weather?.rain,
			thunderstorm: !! this.app?.weather?.thunderstorm,
			tidePhase: this.tideSystem?.state?.phase || 'mid',
		} );

	}

	sellAll() {

		return this.sell();

	}

	sell( ids ) {

		const report = this.marketReport();
		const r = this.state.sell( ids, report.multipliers );
		if ( r.count ) {

			const extra = [
				r.marketDelta > 0 ? `行情溢价 +$${ r.marketDelta }` : r.marketDelta < 0 ? `行情折价 -$${ Math.abs( r.marketDelta ) }` : '',
				r.bonus ? `任务奖金 $${ r.bonus }（完成 ${ r.completedOrders.length } 项）` : '',
				r.bountyBonus ? `悬赏奖金 $${ r.bountyBonus }（${ r.completedBounty?.title || '港口悬赏' }）` : '',
			].filter( Boolean ).join( ' · ' );
			this.toast( `卖出 ${ r.count } 条鱼，鱼款 $${ r.total }${ extra ? ' · ' + extra : '' }` );
			if ( this.app.audio?.coin ) this.app.audio.coin();
			for ( const chapter of r.completedChapters ) this.toast( `${ chapter.name }完成！${ chapter.rewardText }`, 6500 );

		}
		return r;

	}

	fishingContext( point = null ) {

		const s = this.state;
		const p = point || this.rod?.bobber || this.app?.player?.position || null;
		let hotspot = null;
		if ( p ) {

			const ev = s.voyage?.event;
			if ( ev?.accepted && EVENT_SITES[ ev.site ] ) {

				const site = EVENT_SITES[ ev.site ];
				if ( Math.hypot( p.x - site.x, p.z - site.z ) <= 55 ) {

					if ( ev.type === 'legendHunt' ) hotspot = 'legend';
					else if ( ev.type === 'pelagicBurst' || ev.type === 'shoal' ) hotspot = 'shoal';

				}

			}
			if ( ! hotspot && s.lighthouseLog?.spotted?.includes( 'shoal' ) ) {

				const sh = SPYGLASS_TARGETS.shoal.fallback;
				if ( Math.hypot( p.x - sh.x, p.z - sh.z ) <= 65 ) hotspot = 'shoal';

			}
			if ( ! hotspot && this.app?.sardineStorm?.isHotspotAt?.( p ) ) hotspot = 'baitball';

		}
		const ts = this.tideSystem?.state;
		return {
			tide: ts?.tide ?? this.secrets?.tide ?? 0,
			tideTrend: ts?.trend || 'slack',
			rain: !! this.app?.weather?.rain,
			thunderstorm: !! this.app?.weather?.thunderstorm,
			bait: s?.equippedBait || 'standard',
			allowLegendary: !! s?.isGroundUnlocked?.( 'deep' ),
			hotspot,
		};

	}

	// ---- bites
	habitat() {

		const { x, z } = this.rod.bobber;
		// Use the same seabed as the map and sonar; wave crests must not change fishing access.
		return this.habitatAtPoint( x, z, Math.max( 0, - this.app.terrainData.heightAt( x, z ) ) );

	}

	habitatAtPoint( x, z, depth ) {

		const b = { x, z };
		const reef = WORLD.reef;
		const reefDist = Math.hypot( b.x - reef.center.x, b.z - reef.center.z ) - reef.radius;
		const P = this._pier;
		const rect = ( x0, x1, z0, z1 ) => Math.hypot( Math.max( x0 - b.x, 0, b.x - x1 ), Math.max( z0 - b.z, 0, b.z - z1 ) );
		const walk = rect( P.x - P.width / 2, P.x + P.width / 2, P.zStart, P.zEnd );
		const head = rect( P.x - P.headWidth / 2, P.x + P.headWidth / 2, P.zEnd - P.headDepth, P.zEnd );
		return habitatAt( { depth, reefDist, pierDist: Math.min( walk, head ) } );

	}

	get hour() {

		return this.app.settings.timeOfDay;

	}

	checkFishingAccess( habitat ) {

		if ( this.state.canFishAt( habitat ) ) return true;
		const ground = GROUNDS[ fishGround( habitat ) ];
		const chapter = CHAPTERS.find( ( c ) => c.end === ground.unlockAfter );
		this.bite = null;
		this.rod.retrieve();
		this.toast( `${ ground.name }尚未开放垂钓 · 完成「${ chapter.name }」后解锁，按I查看航程`, 4500 );
		return false;

	}

	onBobberLanded( where ) {

		if ( where !== 'water' ) {

			this.toast( '鱼饵落在沙地上了', 1400 );
			return;

		}

		const habitat = this.habitat();
		if ( ! this.checkFishingAccess( habitat ) ) return;
		if ( this.rod?.bobber ) {

			waterRipples.emit( this.rod.bobber.x, this.rod.bobber.z, { strength: 0.68, speed: 2.1, life: 1.9, k: 4.8, foam: 0.16 } );

		}
		if ( this.app?.sardineStorm?.isHotspotAt?.( this.rod.bobber ) ) {

			this.toast( '★ 抛入沙丁鱼风暴饵球！掠食鱼群狂躁聚集，咬钩与大鱼概率大幅提升！', 2800 );

		}
		const seaLevel = this.tideSystem?.tide ?? this.secrets?.tide ?? 0;
		const groundY = this.app?.terrainData?.heightAt?.( this.rod.bobber.x, this.rod.bobber.z ) ?? - 3;
		this.bite = new FishAI( {
			habitat,
			hour: this.hour,
			context: this.fishingContext( this.rod.bobber ),
			depth: Math.max( 0.3, seaLevel - groundY ),
			rng: Math.random,
		} );

	}

	updateBite( dt ) {

		const rod = this.rod;
		const b = this.bite;
		if ( ! b ) return;
		if ( ! this.checkFishingAccess( this.habitat() ) ) return;

		// Full 3-layer GTA FishAI state machine
		if ( typeof b.update === 'function' ) {

			const seaLevel = this.tideSystem?.tide ?? this.secrets?.tide ?? 0;
			const groundY = this.app?.terrainData?.heightAt?.( rod.bobber.x, rod.bobber.z ) ?? - 3;
			let boatNoise = 0;
			const bc = this.app?.boatCtl;
			if ( bc?.position && bc.rpm > 0.15 ) {

				const dist = Math.hypot( bc.position.x - rod.bobber.x, bc.position.z - rod.bobber.z );
				if ( dist < 18 ) boatNoise = Math.max( 0, Math.min( 1, bc.rpm * ( 1 - dist / 18 ) ) );

			}
			const ev = b.update( dt, {
				habitat: this.habitat(),
				hour: this.hour,
				context: this.fishingContext( rod.bobber ),
				depth: Math.max( 0.3, seaLevel - groundY ),
				boatNoise,
				windSpeed: this.tideSystem?.windSpeed ?? 7,
			} );
			rod.dip = b.intent.bobberDip;
			rod.bobberShiftX = b.intent.bobberShiftX;
			rod.bobberShiftZ = b.intent.bobberShiftZ;
			if ( ev.nibble ) {

				if ( this.app.audio?.plop ) this.app.audio.plop( rod.bobber );
				waterRipples.emit( rod.bobber.x, rod.bobber.z, { strength: 0.40, speed: 1.8, life: 1.35, k: 5.6, foam: 0.08 } );

			}
			if ( ev.bite ) {

				if ( this.app.audio?.fishSplash ) this.app.audio.fishSplash( rod.bobber, 0.35 );
				waterRipples.emit( rod.bobber.x, rod.bobber.z, { strength: 0.88, speed: 2.7, life: 2.1, k: 4.2, foam: 0.28 } );

			}
			if ( ev.escaped ) this.toast( '鱼咬钩后逃走了', 1800 );
			return;

		}

		// Legacy plain-object fallback (used by isolated unit-test stubs)
		b.t -= dt;
		if ( b.phase === 'take' ) b.takeElapsed = ( b.takeElapsed || 0 ) + dt;
		// bobber motion for the cues
		if ( b.phase === 'nibble' ) rod.dip = Math.max( 0, Math.sin( Math.min( 1, ( b.pulse || 0 ) ) * Math.PI ) * 0.45 );
		else if ( b.phase === 'take' ) rod.dip += ( 1.4 - rod.dip ) * ( 1 - Math.exp( - dt * 14 ) );
		else rod.dip = Math.max( 0, rod.dip - dt * 3 );
		if ( b.phase === 'nibble' ) b.pulse = ( b.pulse || 0 ) + dt * 3.2;

		if ( b.t > 0 ) return;
		if ( b.phase === 'wait' ) {

			const h = this.habitat();
			const ctx = this.fishingContext( this.rod.bobber );
			const species = pickSpecies( h, this.hour, Math.random, ctx );
			if ( ! species ) {

				b.t = 8;
				return;

			}

			b.species = species;
			b.kg = rollWeight( species, Math.random, ctx );
			b.phase = 'nibble';
			b.nibbles = 1 + Math.floor( Math.random() * 3 );
			b.t = 0.7 + Math.random() * 0.8;
			b.pulse = 0;

		} else if ( b.phase === 'nibble' ) {

			b.nibbles --;
			b.pulse = 0;
			if ( b.nibbles > 0 ) b.t = 0.6 + Math.random() * 1.0;
			else {

				b.phase = 'take';
				// big, strong fish give a (slightly) shorter window
				b.t = 2.4 - FISH[ b.species ].fight * 0.5;
				b.takeElapsed = 0;
				if ( this.app.audio && this.app.audio.fishSplash ) this.app.audio.fishSplash( rod.bobber, 0.35 );

			}

		} else if ( b.phase === 'take' ) {

			this.toast( '鱼咬钩后逃走了', 1800 );
			this.bite = { phase: 'wait', t: biteDelay( this.habitat(), this.hour, Math.random, this.fishingContext( this.rod.bobber ) ) };

		}

	}

	strike() {

		const b = this.bite;
		if ( ! b ) return;
		if ( b.phase !== 'take' ) {

			if ( typeof b.onEarlyStrike === 'function' ) {

				const res = b.onEarlyStrike();
				if ( res?.message ) this.toast( res.message, 1900 );
				if ( res?.outcome === 'fled' && this.app.audio?.fishSplash ) this.app.audio.fishSplash( this.rod.bobber, 0.22 );
				return;

			}
			// legacy fallback: too early
			if ( b.phase === 'nibble' ) this.toast( '还没到时候 · 等浮漂被拉入水中', 1500 );
			return;

		}

		if ( ! this.checkFishingAccess( this.habitat() ) ) return;
		b.commitFight?.();
		const g = this.state.stats;
		const used = this.state.consumeBait?.();
		const strikeWin = this.mealBuff?.remaining > 0 ? 0.70 : 0.55;
		const perfect = Number.isFinite( b.takeElapsed ) && b.takeElapsed <= strikeWin;
		this.fight = new CatchMinigame( { species: b.species, kg: b.kg, lineKg: g.lineKg, reelSpeed: g.reelSpeed, distance: Math.max( 3, this.rod.lineOut ) } );
		if ( perfect ) {

			this.fight.stamina = Math.max( 0.45, this.fight.stamina * 0.85 );
			this.fight.tension = ( this.fight.band[ 0 ] + this.fight.band[ 1 ] ) * 0.5;
			this.fight.perfectStrike = true;
			this.app.audio?.chime?.( 'strike' );

		}
		this.hud?.prepareCatch?.( b.species );
		this.bite = null;
		this.rod.hook();
		if ( FISH[ b.species ]?.legendary ) this.toast( perfect ? '★ 精准刺鱼！远海传奇巨物上钩，体力立减 15%！' : '★ 远海传奇巨物上钩了！控制张力稳住鱼线！', 2800 );
		else this.toast( perfect ? '★ 精准刺鱼！抢占先机！' : '鱼上钩了！', 1600 );
		if ( used?.depleted ) this.toast( `${ BAITS[ used.id ].name }已用完 · 已自动切回通用虾饵`, 3000 );

	}

	// Emit live ocean spray droplets & whitewater surface foam around a thrashing / breaching hooked fish.
	emitFightSplash( pos, kind = 'churn', kg = 3 ) {

		const spray = this.app?.spray;
		const waterY = this.rod?.waterY ?? 0;
		const sizeK = Math.min( 2.2, 0.55 + Math.pow( Math.max( 0.5, kg ), 0.36 ) * 0.45 );
		const p = this._tmp;
		if ( spray?.emit ) {

			if ( kind === 'launch' ) {

				p.set( pos.x, waterY + 0.08, pos.z );
				const n = Math.round( 18 * sizeK );
				for ( let i = 0; i < 3; i ++ ) {

					const ang = ( i / 3 ) * Math.PI * 2 + Math.random();
					spray.emit( p, new Vector3( Math.cos( ang ) * 1.4 * sizeK, 2.8 + 1.8 * sizeK, Math.sin( ang ) * 1.4 * sizeK ), Math.ceil( n / 3 ), 0.06, 0, { spread: 1.5, jitter: 0.45, life: 1.0 } );

				}

			} else if ( kind === 'splashdown' ) {

				p.set( pos.x, waterY + 0.06, pos.z );
				const n = Math.round( 28 * sizeK );
				for ( let i = 0; i < 4; i ++ ) {

					const ang = ( i / 4 ) * Math.PI * 2 + Math.random() * 0.5;
					spray.emit( p, new Vector3( Math.cos( ang ) * 2.4 * sizeK, 2.2 + 1.9 * sizeK, Math.sin( ang ) * 2.4 * sizeK ), Math.ceil( n / 4 ), 0.07, 0, { spread: 1.8, jitter: 0.5, life: 1.25 } );

				}

			} else if ( kind === 'drip' ) {

				p.set( pos.x, pos.y - 0.06, pos.z );
				spray.emit( p, new Vector3( ( Math.random() - 0.5 ) * 0.6, - 0.4, ( Math.random() - 0.5 ) * 0.6 ), 3, 0.025, 0, { spread: 0.4, jitter: 0.2, life: 0.55 } );

			} else {

				p.set( pos.x, waterY + 0.05, pos.z );
				spray.emit( p, new Vector3( ( Math.random() - 0.5 ) * 1.6, 1.3 + 0.9 * sizeK, ( Math.random() - 0.5 ) * 1.6 ), Math.max( 4, Math.round( 7 * sizeK ) ), 0.04, 0, { spread: 1.1, jitter: 0.35, life: 0.8 } );

			}

		}
		// Emit real-time expanding water ripples on the ocean shader (normal + glint + foam ring)
		if ( pos && kind !== 'drip' ) {

			if ( kind === 'splashdown' ) waterRipples.emit( pos.x, pos.z, { strength: Math.min( 1.45, 0.88 * sizeK ), speed: 3.6, life: 2.8, k: 3.2, foam: 0.52 } );
			else if ( kind === 'launch' ) waterRipples.emit( pos.x, pos.z, { strength: Math.min( 1.2, 0.72 * sizeK ), speed: 3.1, life: 2.4, k: 3.6, foam: 0.40 } );
			else waterRipples.emit( pos.x, pos.z, { strength: Math.min( 0.65, 0.42 * sizeK ), speed: 2.4, life: 1.7, k: 4.6, foam: 0.20 } );

		}
		// Leave a spreading churned whitewater patch in WaterMaterial (shared WhaleWater marks)
		const ww = this.app?.whale?.water;
		if ( ww?.push && ( kind === 'launch' || kind === 'splashdown' ) ) {

			ww.push( {
				x: pos.x,
				z: pos.z,
				r: ( kind === 'splashdown' ? 2.6 : 1.8 ) * sizeK,
				age: 0,
				life: kind === 'splashdown' ? 9 : 6,
				kind: 'foam',
				peak: kind === 'splashdown' ? 0.95 : 0.72,
			} );

		}

	}

	updateFight( dt, reeling, bowing = false ) {

		const f = this.fight;
		const st = f.update( dt, reeling, { bowing } );
		const au = this.app.audio;
		const pos = this.rod.fishMouth?.lengthSq?.() > 1e-4 ? this.rod.fishMouth : this.rod.bobber;
		const ev = f.event;
		if ( ev?.telegraph ) {

			this.emitFightSplash( pos, 'churn', f.kg );
			if ( f.kg >= 8 || FISH[ f.species ]?.legendary ) this.toast( `↑ ${ f.breachLabel || '大鱼准备跃水洗鳃' } · 准备松手压竿！`, 1500 );

		}
		if ( ev?.launch ) {

			this.emitFightSplash( pos, 'launch', f.kg );
			if ( au?.fishSplash ) au.fishSplash( pos, 0.52 + 0.48 * Math.min( 1, f.kg / 12 ) );

		}
		if ( ev?.splashdown ) {

			this.emitFightSplash( pos, 'splashdown', f.kg );
			if ( au?.fishSplash ) au.fishSplash( pos, 0.65 + 0.45 * Math.min( 1, f.kg / 10 ) );

		}
		if ( ev?.counterSuccess ) {

			au?.chime?.( 'counter' );
			this.toast( `★ 压竿泄力成功！${ FISH[ f.species ].name }重摔入水，体力大幅消耗！`, 2000 );

		}
		// the fish thrashes at the surface as each regular run starts
		if ( f.surge > 0.6 && ! f._splashed && f.breachPhase === 'none' ) {

			if ( au?.fishSplash ) au.fishSplash( pos, 0.3 + 0.5 * Math.min( 1, f.kg / 8 ) );
			this.emitFightSplash( pos, 'churn', f.kg );

		}
		f._splashed = f.surge > 0.6 ? true : f.surge < 0.3 ? false : f._splashed;
		if ( st === 'fighting' ) return;
		this.fight = null;
		this.rod.dip = 0;
		const name = FISH[ f.species ].name;
		if ( st === 'caught' ) {

			this.catchStreak = ( this.catchStreak || 0 ) + 1;
			const entry = this.state.addFish( f.species, f.kg, this.hour );
			const info = this.state.lastCatch;
			if ( this.catchStreak >= 3 && entry ) {

				const bonusPct = this.catchStreak >= 5 ? 0.15 : 0.08;
				const tip = Math.max( 1, Math.round( entry.value * bonusPct ) );
				entry.value += tip;
				entry.streak = this.catchStreak;
				if ( info ) info.value = entry.value;
				this.state.save?.();

			}
			if ( info ) {

				info.streak = this.catchStreak;
				info.perfectStrike = !! f.perfectStrike;
				info.breachSaved = f.breachSaved || 0;

			}
			this.emitFightSplash( pos, 'launch', f.kg );
			if ( au && au.fishSplash ) au.fishSplash( pos, 0.8 );
			if ( au && au.fishFlop ) au.fishFlop();
			// the catch card (with a HUD) while the fish hangs on the line; a toast otherwise
			if ( this.hud ) this.landing = { species: f.species, kg: f.kg, card: info, cardT: 0 };
			else {

				if ( entry ) this.toast( `${ info.record ? '刷新纪录！' : '' }${ name } · ${ entry.kg.toFixed( 2 ) } kg · $${ entry.value }`, 3600 );
				else this.toast( `${ name } · ${ f.kg.toFixed( 1 ) } 公斤 · ${ this.state.upgrades.hold > 0 ? '鱼舱' : '保温箱' }已满，已放生`, 3600 );
				this.landing = { species: f.species, kg: f.kg };

			}

			this.rod.land();

		} else if ( st === 'snapped' ) {

			this.catchStreak = 0;
			this.display?.hide?.();
			this.toast( '啪！鱼线断了', 2400 );
			if ( au && au.lineSnap ) au.lineSnap();
			this.rod.setState( 'idle' );

		} else {

			this.catchStreak = 0;
			this.display?.hide?.();
			this.toast( '鱼脱钩了', 2000 );
			this.rod.endFight();

		}

	}

	// the landed fish goes in the cooler: card, fish and line away
	endLanding() {

		this.landing = null;
		this.display.hide();
		if ( this.hud && this.hud.catchOpen ) this.hud.hideCatch();
		if ( this.rod.state === 'landing' ) this.rod.setState( 'idle' );

	}

	// line in at once (mode change)
	cancelLine( silent = false ) {

		if ( this.fight && ! silent ) this.toast( '鱼跑了', 1400 );
		this.fight = null;
		this.bite = null;
		this.display?.hide?.();
		if ( this.rod.state !== 'stowed' ) this.rod.setState( this.rod.equipped ? 'idle' : 'stowed' );

	}

}
