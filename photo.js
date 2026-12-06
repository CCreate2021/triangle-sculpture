// Ray-traced "photo render" of the configured sculpture.
// Loaded on demand; uses its own copy of three.js (r185) and three-gpu-pathtracer.
import * as T from 'three';
import { WebGLPathTracer } from './lib/pt/core/WebGLPathTracer.js';
import { ShapedAreaLight } from './lib/pt/objects/ShapedAreaLight.js';
import { GradientEquirectTexture } from './lib/pt/textures/GradientEquirectTexture.js';

const ENV = {
	gallery: { top: '#2c2c33', bottom: '#060607', floor: '#1d1d21', bg: '#0e0e11', amb: 2.2, key: '#ffffff', keyI: 14 },
	living: { top: '#6a5038', bottom: '#1e150d', floor: '#4a2f1c', bg: '#33251a', amb: 2.2, key: '#ffc98a', keyI: 14 },
	night: { top: '#0b0b0d', bottom: '#020202', floor: '#0d0d0f', bg: '#040405', amb: 0.15, key: '#ffffff', keyI: 0 },
};

const P = ( o ) => new T.MeshPhysicalMaterial( o );

function geometry( p ) {

	const g = new T.BufferGeometry();
	g.setAttribute( 'position', new T.BufferAttribute( p.pos, 3 ) );
	if ( p.normal ) g.setAttribute( 'normal', new T.BufferAttribute( p.normal, 3 ) );
	else g.computeVertexNormals();
	if ( p.uv ) g.setAttribute( 'uv', new T.BufferAttribute( p.uv, 2 ) );
	return g;

}

export function startPhoto( d, canvas, { onProgress, maxSamples = 500, ledPower = 1 } = {} ) {

	const renderer = new T.WebGLRenderer( { canvas, preserveDrawingBuffer: true, antialias: false } );
	renderer.setPixelRatio( 1 );
	renderer.setSize( d.w, d.h, false );
	renderer.toneMapping = T.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1;

	const E = ENV[ d.env ] || ENV.gallery;
	const scene = new T.Scene();
	const env = new GradientEquirectTexture( 256 );
	env.topColor.set( E.top );
	env.bottomColor.set( E.bottom );
	env.exponent = 1.5;
	env.update();
	scene.environment = env;
	scene.environmentIntensity = E.amb;
	scene.background = new T.Color( E.bg );

	const rig = new T.Group();
	scene.add( rig );
	if ( d.hang ) {

		rig.rotation.z = Math.PI;
		rig.position.y = 62;

	} else rig.position.y = d.rigY || 0;

	// materials
	const tex = ( img, srgb ) => {

		if ( ! img ) return null;
		const t = new T.CanvasTexture( img );
		t.wrapS = t.wrapT = T.RepeatWrapping;
		t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
		return t;

	};
	const gr = d.grain || {};
	const FRAME = {
		black: P( { color: 0x17171a, metalness: 0.4, roughness: 0.42 } ),
		steel: gr.steel ? P( { color: 0xffffff, map: tex( gr.steel, true ), metalness: 1, roughness: 0.34, roughnessMap: tex( gr.steel, false ) } ) : P( { color: 0x8d939b, metalness: 1, roughness: 0.3 } ),
		oak: gr.oak ? P( { color: 0xffffff, map: tex( gr.oak, true ), roughness: 0.6 } ) : P( { color: 0x7d5a32, roughness: 0.6 } ),
		mahogany: gr.mahogany ? P( { color: 0xffffff, map: tex( gr.mahogany, true ), roughness: 0.5 } ) : P( { color: 0x6e2e1c, roughness: 0.5 } ),
		walnut: gr.walnut ? P( { color: 0xffffff, map: tex( gr.walnut, true ), roughness: 0.55 } ) : P( { color: 0x26160d, roughness: 0.55 } ),
		clearacr: P( { color: 0xffffff, transmission: 1, roughness: 0.02, ior: 1.49, thickness: 1 } ),
		smokeacr: P( { color: 0x6b5a48, transmission: 1, roughness: 0.04, ior: 1.49, thickness: 1 } ),
	};
	const NODE = P( { color: 0x111113, metalness: 0.2, roughness: 0.6 } );
	const HOLDER = P( { color: 0x2b2b30, metalness: 0.5, roughness: 0.5 } );
	const hexTex = new T.CanvasTexture( d.hexImage );
	hexTex.wrapS = hexTex.wrapT = T.RepeatWrapping;
	hexTex.colorSpace = T.NoColorSpace;
	const PANEL = {
		mirror: P( { color: 0xeef1f4, metalness: 1, roughness: 0.03, side: T.DoubleSide } ),
		clear: P( { color: 0xffffff, transmission: 1, roughness: 0.01, ior: 1.5, thickness: 0.2, side: T.DoubleSide } ),
		smoked: P( { color: 0x4a3d32, transmission: 1, roughness: 0.03, ior: 1.5, thickness: 0.2, side: T.DoubleSide } ),
		paper: P( { color: 0xf3eee4, transmission: 0.75, roughness: 1, ior: 1.3, thickness: 0.2, side: T.DoubleSide } ),
		mesh: P( { color: 0x111113, metalness: 0.45, roughness: 0.5, alphaMap: hexTex, alphaTest: 0.5, side: T.DoubleSide } ),
	};
	const BORDER = P( { color: 0x0c0c0e, metalness: 0.3, roughness: 0.55, side: T.DoubleSide } );

	const add = ( p, m ) => {

		const mesh = new T.Mesh( geometry( p ), m );
		rig.add( mesh );
		return mesh;

	};

	for ( const k in d.parts ) {

		if ( k === 'tube' ) add( d.parts[ k ], FRAME[ d.frame ] || FRAME.black );
		else if ( k === 'node' || k === 'spacer' ) add( d.parts[ k ], NODE );
		else if ( k === 'holder' ) add( d.parts[ k ], HOLDER );

	}

	d.panelNames.forEach( ( name, i ) => {

		const v = d.pmat[ i ];
		if ( v === 'none' || ! PANEL[ v ] ) return;
		add( d.parts[ name ], PANEL[ v ] );
		if ( v === 'mesh' && d.borders[ i ] ) add( { pos: d.borders[ i ] }, BORDER );

	} );

	// LED wafers: dark body, glowing top, plus a one-sided disc light on the top face
	const body = P( { color: 0x2a2a2e, metalness: 0.6, roughness: 0.4 } );
	for ( const l of d.leds ) {

		if ( l.bulb ) {

			const col = new T.Color( l.hex );
			const p = new T.Vector3( ...l.p );
			const globe = new T.Mesh( new T.SphereGeometry( 3, 48, 32 ), P( { color: 0xffffff, emissive: col, emissiveIntensity: 4 * ledPower, roughness: 1 } ) );
			globe.position.copy( p );
			globe.scale.set( 1, 1.08, 1 );
			rig.add( globe );
			const neck = new T.Mesh( new T.CylinderGeometry( 1.6, 1.45, 2.4, 28 ), P( { color: 0xe9e6df, roughness: 0.5 } ) );
			neck.position.set( 0, 16.9, 0 );
			const screw = new T.Mesh( new T.CylinderGeometry( 1.35, 1.35, 2.2, 24 ), P( { color: 0xb8b4aa, metalness: 1, roughness: 0.35 } ) );
			screw.position.set( 0, 14.6, 0 );
			const sock = new T.Mesh( new T.CylinderGeometry( 2, 2, 3.4, 28 ), P( { color: 0x151517, roughness: 0.6 } ) );
			sock.position.set( 0, 12.1, 0 );
			rig.add( neck, screw, sock );
			// six outward-facing discs on the globe act as its light, so the scene is sampled directly
			for ( const dir of [ [ 1, 0, 0 ], [ - 1, 0, 0 ], [ 0, 1, 0 ], [ 0, - 1, 0 ], [ 0, 0, 1 ], [ 0, 0, - 1 ] ] ) {

				const n = new T.Vector3( ...dir );
				const light = new ShapedAreaLight( col, 70 * ledPower, 4.2, 4.2 );
				light.isCircular = true;
				light.position.copy( p ).addScaledVector( n, 3.05 );
				light.lookAt( light.position.clone().add( n ) );
				rig.add( light );

			}

			continue;

		}


		const n = new T.Vector3( ...l.n ).normalize();
		const p = new T.Vector3( ...l.p );
		const col = new T.Color( l.hex );
		const top = P( { color: 0xffffff, emissive: col, emissiveIntensity: 6 * ledPower } );
		const q = new T.Quaternion().setFromUnitVectors( new T.Vector3( 0, 1, 0 ), n );
		const wafer = new T.Mesh( new T.CylinderGeometry( 1.15, 1.15, 0.7, 32 ), body );
		wafer.position.copy( p );
		wafer.quaternion.copy( q );
		rig.add( wafer );
		const disc = new T.Mesh( new T.CircleGeometry( 1.05, 32 ), top );
		disc.rotation.x = - Math.PI / 2;
		const holderObj = new T.Object3D();
		holderObj.position.copy( p ).addScaledVector( n, 0.355 );
		holderObj.quaternion.copy( q );
		holderObj.add( disc );
		rig.add( holderObj );

		const light = new ShapedAreaLight( col, 220 * ledPower, 2.1, 2.1 );
		light.isCircular = true;
		light.position.copy( p ).addScaledVector( n, 0.37 );
		light.lookAt( light.position.clone().add( n ) ); // lights face their target
		rig.add( light );

	}

	if ( d.hang ) {

		const cord = new T.Mesh( new T.CylinderGeometry( 0.25, 0.25, 160, 12 ), P( { color: 0x151517, roughness: 0.85 } ) );
		cord.position.set( 0, 14.3 - 80, 0 );
		rig.add( cord );

	}

	if ( E.keyI > 0 ) {

		// large soft studio light above and in front, so the form reads like the live view
		const key = new ShapedAreaLight( new T.Color( E.key ), E.keyI, 90, 90 );
		key.position.set( 70, 130, 90 );
		key.lookAt( 0, 20, 0 );
		scene.add( key );

	}

	const floor = new T.Mesh( new T.PlaneGeometry( 600, 600 ), P( { color: E.floor, roughness: 0.85 } ) );
	floor.rotation.x = - Math.PI / 2;
	floor.position.y = - 1.1;
	scene.add( floor );

	const cam = new T.PerspectiveCamera( d.cam.fov, d.w / d.h, 0.5, 2000 );
	cam.position.fromArray( d.cam.pos );
	cam.lookAt( new T.Vector3().fromArray( d.cam.target ) );
	scene.updateMatrixWorld( true );

	const pt = new WebGLPathTracer( renderer );
	pt.renderDelay = 0;
	pt.fadeDuration = 0;
	pt.minSamples = 1;
	pt.bounces = 8;
	pt.transmissiveBounces = 12;
	pt.filterGlossyFactor = 0.8;
	pt.tiles.set( d.tiles || 2, d.tiles || 2 );
	pt.setScene( scene, cam );

	let stopped = false;
	const loop = () => {

		if ( stopped ) return;
		pt.renderSample();
		const s = pt.samples;
		if ( s >= maxSamples ) {

			stopped = true;
			onProgress && onProgress( s, true );
			return;

		}

		onProgress && onProgress( s, false );
		requestAnimationFrame( loop );

	};

	requestAnimationFrame( loop );

	return {
		get samples() {

			return pt.samples;

		},
		stop() {

			stopped = true;

		},
		dispose() {

			stopped = true;
			pt.dispose();
			renderer.dispose();

		},
	};

}
