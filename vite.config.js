import { defineConfig } from 'vite';

function manualChunks( id ) {

	const p = id.replace( /\\/g, '/' );
	if ( ! p.includes( '/src/' ) ) return undefined;
	if ( p.endsWith( '/src/core/Bench.js' ) ) return undefined;
	if ( p.endsWith( '/src/main.js' ) || p.endsWith( '/src/ui/UI.js' ) || p.endsWith( '/src/ui/ui.css' ) || p.endsWith( '/src/core/BenchSeed.js' ) ) return undefined;
	if ( p.includes( '/src/engine/' ) || p.includes( '/src/core/' ) || p.includes( '/src/util/' ) ) return 'engine';
	if ( p.includes( '/src/ocean/' ) || p.includes( '/src/sky/' ) || p.includes( '/src/post/' ) || p.includes( '/src/fx/' ) || p.includes( '/src/materials/' ) ) return 'ocean-sky';
	if ( p.includes( '/src/world/village/' ) || p.includes( '/src/world/vegetation/' ) || p.includes( '/src/world/debris/' ) || p.includes( '/src/world/props/' )
		|| /\/src\/world\/(Terrain|Village|Vegetation|Rocks|Debris|Props|Colliders|WorldLayout|ShoreField)/.test( p ) ) return 'world-island';
	if ( p.includes( '/src/world/' ) ) return 'world-marine';
	if ( p.includes( '/src/game/' ) || p.includes( '/src/player/' ) || p.includes( '/src/audio/' ) ) return 'game';
	return undefined;

}

export default defineConfig( {
	// relative asset paths: the build runs from any sub-path (GitHub Pages serves it under /tidewater/)
	base: './',
	build: {
		target: 'esnext',
		chunkSizeWarningLimit: 1200,
		rollupOptions: { output: { manualChunks } },
	},
	server: { port: 5188, strictPort: true, host: '127.0.0.1' },
} );
