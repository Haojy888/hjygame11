import { Vector3 } from '../engine/index.js';
import { ExplorationWorld } from '../world/ExplorationWorld.js';
import { LIGHTHOUSE, COASTAL_SITES, SPYGLASS_TARGETS, SPYGLASS_TARGET_IDS, isLighthouseKeeperComplete } from './ExplorationLandmarks.js';
import { subjectVisible } from './FieldCamera.js';

const _dir = new Vector3(), _to = new Vector3();

export class LandmarksController {

	constructor( game, world = null ) {

		this.game = game; this.world = world || new ExplorationWorld( game.app );
		game.app.explorationWorld = this.world;
		this.spyglassActive = false;
		this._savedFov = null;
		this.spyglassFov = 18;

	}

	prepare( dt ) { this.world.update( dt, this.game.state.landmarks.lighthouseLit ); }

	spyglassTargetPoint( id ) {

		const spec = SPYGLASS_TARGETS[ id ];
		if ( ! spec ) return null;
		if ( id === 'whale' ) {

			const wp = this.game.app?.whale?.brain?.position;
			if ( wp && [ wp.x, wp.y, wp.z ].every( Number.isFinite ) ) return new Vector3( wp.x, Math.max( 0.5, wp.y ), wp.z );

		}
		if ( id === 'beaconLine' && this.world.buoys?.[ 0 ] ) {

			const b = this.world.buoys[ 0 ];
			return new Vector3( b.x, 1.5, b.z );

		}
		const fb = spec.fallback;
		return new Vector3( fb.x, fb.y, fb.z );

	}

	aimedSpyglassTarget() {

		const cam = this.game.app?.camera;
		if ( ! cam ) return null;
		cam.getWorldDirection( _dir );
		let bestId = null, bestDot = 0.975; // ~12.8 deg cone across open ocean
		for ( const id of SPYGLASS_TARGET_IDS ) {

			const pt = this.spyglassTargetPoint( id );
			if ( ! pt ) continue;
			_to.subVectors( pt, cam.position );
			if ( _to.lengthSq() < 1 ) continue;
			const d = _dir.dot( _to.normalize() );
			if ( d > bestDot ) { bestDot = d; bestId = id; }

		}
		return bestId;

	}

	enterSpyglass() {

		const a = this.game.app;
		if ( this.spyglassActive || ! a?.camera ) return false;
		this._savedFov = Number.isFinite( a.camera.fov ) ? a.camera.fov : 62;
		this.spyglassFov = 18;
		this.spyglassActive = true;
		a.camera.fov = this.spyglassFov;
		a.camera.updateProjectionMatrix?.();
		return true;

	}

	exitSpyglass() {

		if ( ! this.spyglassActive ) return false;
		const a = this.game.app;
		this.spyglassActive = false;
		if ( a?.camera && Number.isFinite( this._savedFov ) ) {

			a.camera.fov = this._savedFov;
			a.camera.updateProjectionMatrix?.();

		}
		this._savedFov = null;
		this.game.hud?.setSpyglass?.( { active: false } );
		return true;

	}

	update() {

		const g = this.game, a = g.app, p = a.player;
		const avail = !! g.secrets?.available();

		if ( this.spyglassActive ) {

			const nearSpyglass = this.world.spyglass && p.mode === 'walk' && p.position.distanceTo( this.world.spyglass ) <= 3.5;
			if ( ! avail || g.rod?.equipped || p.busy || p.climbing || ! nearSpyglass || a.input.hit( 'Escape' ) ) {

				this.exitSpyglass();
				return;

			}
			const wheel = Number.isFinite( a.input.wheel ) ? a.input.wheel : 0;
			if ( wheel !== 0 ) {

				this.spyglassFov = Math.max( 12, Math.min( 28, this.spyglassFov + Math.sign( wheel ) * 2 ) );

			}
			if ( a.camera && Math.abs( a.camera.fov - this.spyglassFov ) > 0.05 ) {

				a.camera.fov += ( this.spyglassFov - a.camera.fov ) * 0.25;
				a.camera.updateProjectionMatrix?.();

			}
			a.camera?.getWorldDirection( _dir );
			const bearing = ( Math.atan2( _dir.x, - _dir.z ) * 180 / Math.PI + 360 ) % 360;
			const zoom = ( this._savedFov || 62 ) / Math.max( 10, a.camera?.fov || 18 );
			const aimed = this.aimedSpyglassTarget();
			const spotted = g.state.lighthouseLog?.spotted || [];
			const alreadySpotted = !! ( aimed && spotted.includes( aimed ) );
			g.hud?.setSpyglass?.( {
				active: true,
				bearing,
				zoom,
				spottedCount: spotted.length,
				target: aimed ? SPYGLASS_TARGETS[ aimed ] : null,
				targetSpotted: alreadySpotted,
			} );
			p.prompt = aimed && ! alreadySpotted
				? { key: 'G', text: `标记${ SPYGLASS_TARGETS[ aimed ].name } · 写入地图并解锁守塔人手记` }
				: { key: 'G / Esc', text: '退出灯塔望远镜 · 滚轮变焦' };
			if ( a.input.hit( 'KeyG' ) ) {

				if ( aimed && ! alreadySpotted ) {

					const saved = g.state.spotLighthouseTarget?.( aimed );
					if ( saved ) {

						const t = SPYGLASS_TARGETS[ aimed ];
						const titleBonus = isLighthouseKeeperComplete( g.state ) ? ' · 获得纪念称号「守望灯塔人」！' : '';
						g.toast( `望远镜标记：${ t.name } · 已写入地图并解锁「${ t.storyTitle }」${ titleBonus }`, 6000 );

					} else g.toast( '标记未能保存 · 请检查站点存储空间后重试', 4000 );

				} else {

					this.exitSpyglass();

				}

			}
			return;

		}

		if ( ! avail || g.rod.equipped || p.busy || p.climbing || p.mode !== 'walk' ) return;
		if ( subjectVisible( a, this.world.panel, 2.6, 0.4, p.position ) ) {

			const repaired = g.state.landmarks.lighthouseLit;
			p.prompt = { key: repaired ? '已接通' : 'G', text: repaired ? '归航灯塔 · 入夜后灯光扫过海面' : '接通灯塔备用电源 · 修复夜间航标' };
			if ( ! repaired && a.input.hit( 'KeyG' ) ) {

				const saved = g.state.repairLighthouse();
				const keeperNote = saved && isLighthouseKeeperComplete( g.state ) ? ' · 获得「守望灯塔人」纪念称号！' : '';
				g.toast( saved ? `归航灯塔重新亮起 · 夜间旋转照向海湾，进度已保存${ keeperNote }` : '修复进度未能保存 · 请检查站点存储空间后重试', 5500 );

			}
			return;

		}
		if ( this.world.spyglass && subjectVisible( a, this.world.spyglass, 2.6, 0.4, p.position ) ) {

			const count = g.state.lighthouseLog?.spotted?.length || 0;
			p.prompt = { key: 'G', text: `使用灯塔望远镜远眺（已标记 ${ count } / ${ SPYGLASS_TARGET_IDS.length }）` };
			if ( a.input.hit( 'KeyG' ) ) this.enterSpyglass();

		}

	}

	locations() {

		const w = this.world, repaired = this.game.state.landmarks.lighthouseLit;
		return [ { id: 'lighthouse', icon: '灯', label: '归航灯塔' + ( repaired ? ' · 电源已修复' : ' · 可登塔' ),
			x: LIGHTHOUSE.x, y: 0, z: LIGHTHOUSE.z + 19.1, underwater: false, color: '#f3d297', hint: '从小岛南侧码头登梯，沿外阶和塔内旋梯登顶，面向控制箱按 G 修复；顶层西南侧有黄铜望远镜可远眺海面' },
			...Object.entries( COASTAL_SITES ).map( ( [ id, site ] ) => ( { id: 'coastal-' + id, icon: site.icon, label: site.name,
				...( id === 'dolphin' ? w.life.dolphins[ 0 ].pos : id === 'moray' ? w.life.morayPoint : id === 'seahorse' ? w.life.seahorsePoint : w.targets.get( id ) ),
				underwater: id !== 'dolphin', hint: site.hint, color: '#a7d6c8' } ) ) ];

	}

	spottedLocations() {

		const spotted = this.game.state.lighthouseLog?.spotted || [];
		return spotted.map( ( id ) => {

			const spec = SPYGLASS_TARGETS[ id ], pt = this.spyglassTargetPoint( id );
			if ( ! spec || ! pt ) return null;
			return {
				id: 'spyglass-' + id,
				icon: spec.icon,
				label: spec.name,
				x: pt.x,
				y: pt.y,
				z: pt.z,
				underwater: false,
				color: spec.color,
				hint: spec.hint,
			};

		} ).filter( Boolean );

	}

}
