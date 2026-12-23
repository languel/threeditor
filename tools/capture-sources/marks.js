// --- Marks on the paper --------------------------------------------------------

const geometry = new THREE.BufferGeometry();
/** @type {Record<string, Float32Array>} */
const data = {}; // the typed arrays behind the geometry, by attribute
for ( const [ name, size ] of [ [ 'position', 3 ], [ 'heading', 3 ], [ 'edge', 2 ], [ 'tint', 4 ], [ 'grain', 3 ] ] ) {

	data[ name ] = new Float32Array( MAX * 2 * size );
	geometry.setAttribute( name, new THREE.BufferAttribute( data[ name ], size ).setUsage( THREE.DynamicDrawUsage ) );

}
const index = new Uint16Array( MAX * 6 );
geometry.setIndex( new THREE.BufferAttribute( index, 1 ).setUsage( THREE.DynamicDrawUsage ) );
const material = new THREE.ShaderMaterial( {
	transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
	uniforms: { wind: { value: new THREE.Vector2() }, haze: { value: 0 } }, // sway and its time; how fast distance fades a line
	vertexShader: `
		uniform vec2 wind; uniform float haze;
		attribute vec3 heading; attribute vec2 edge; attribute vec4 tint; attribute vec3 grain;
		varying vec4 vTint; varying vec3 vGrain; varying float vSide;
		void main() {
			vec3 q = position;
			q.x += wind.x * q.y * sin( wind.y + q.x * .6 + q.z * .9 );
			vec4 p = modelViewMatrix * vec4( q, 1. );
			vec2 d = ( modelViewMatrix * vec4( heading, 0. ) ).xy;
			d = length( d ) > 1e-6 ? normalize( d ) : vec2( 1., 0. );
			// A line thinner than a pixel would flicker, so it stays that wide and gets fainter.
			float width = max( edge.y, - p.z * .0009 );
			p.xy += vec2( - d.y, d.x ) * edge.x * width;
			vTint = tint;
			vTint.a *= max( .3, edge.y / width ) * exp( p.z * haze ); vGrain = grain; vSide = edge.x;
			gl_Position = projectionMatrix * p;
		}`,
	fragmentShader: `
		varying vec4 vTint; varying vec3 vGrain; varying float vSide;
		float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
		float noise( vec2 p ) {
			vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
			return mix( mix( hash( i ), hash( i + vec2( 1., 0. ) ), f.x ), mix( hash( i + vec2( 0., 1. ) ), hash( i + 1. ), f.x ), f.y );
		}
		void main() {
			// grain: distance along the stroke, its seed, and how dry the brush is
			float dry = vGrain.z, across = vSide;
			float bristle = noise( vec2( vGrain.x * 1.6, across * ( 3. + 11. * dry ) + vGrain.y ) );
			float tooth = noise( gl_FragCoord.xy * .55 );
			float rim = 1. - smoothstep( .62, 1., abs( across ) + ( bristle - .5 ) * .55 );
			float body = mix( 1., smoothstep( .28, .62, bristle * .75 + tooth * .35 ), dry );
			float a = vTint.a * rim * body * mix( .86 + .14 * tooth, 1., dry );
			if ( a < .01 ) discard;
			gl_FragColor = vec4( vTint.rgb, a );
			#include <colorspace_fragment>
		}`
} );
const sheet = new THREE.Mesh( geometry, material );
sheet.name = 'Drawing';
sheet.frustumCulled = false;
sheet.raycast = () => {};
let used = 0, joined = 0;

// points: [ x, y, z, width, alpha, … ] in world space
function lay( points, color, alpha, dry, seed ) {

	const total = Math.min( points.length / 5, MAX - used );
	let along = 0;
	for ( let i = 0; i < total; i ++ ) {

		const o = i * 5, before = Math.max( 0, i - 1 ) * 5, after = Math.min( total - 1, i + 1 ) * 5;
		const dx = points[ after ] - points[ before ], dy = points[ after + 1 ] - points[ before + 1 ], dz = points[ after + 2 ] - points[ before + 2 ];
		along += Math.hypot( dx, dy, dz ) / 2;
		// Written one by one: a phone would spend its time collecting short-lived arrays.
		const { position, heading, edge, tint, grain } = data;
		for ( let side = 0; side < 2; side ++ ) {

			const v = ( used + i ) * 2 + side, v3 = v * 3, v4 = v * 4;
			position[ v3 ] = points[ o ]; position[ v3 + 1 ] = points[ o + 1 ]; position[ v3 + 2 ] = points[ o + 2 ];
			heading[ v3 ] = dx; heading[ v3 + 1 ] = dy; heading[ v3 + 2 ] = dz;
			edge[ v * 2 ] = side * 2 - 1; edge[ v * 2 + 1 ] = points[ o + 3 ];
			tint[ v4 ] = color.r; tint[ v4 + 1 ] = color.g; tint[ v4 + 2 ] = color.b; tint[ v4 + 3 ] = alpha * points[ o + 4 ];
			grain[ v3 ] = along * 6; grain[ v3 + 1 ] = seed; grain[ v3 + 2 ] = dry;

		}
		if ( i ) {

			const v = ( used + i ) * 2;
			index[ joined ++ ] = v - 2; index[ joined ++ ] = v - 1; index[ joined ++ ] = v;
			index[ joined ++ ] = v; index[ joined ++ ] = v - 1; index[ joined ++ ] = v + 1;

		}

	}
	used += total;

}

function wipe() { used = joined = 0; }

function show() {

	geometry.setDrawRange( 0, joined );
	geometry.index.needsUpdate = true;
	for ( const name in data ) geometry.attributes[ name ].needsUpdate = true;

}

const hash = n => { const s = Math.sin( n * 127.1 ) * 43758.5453; return s - Math.floor( s ); };
function wave( t, seed ) { // smooth noise, -1..1

	const i = Math.floor( t ), f = t - i, u = f * f * ( 3 - 2 * f );
	return ( hash( i + seed * 57.3 ) * ( 1 - u ) + hash( i + 1 + seed * 57.3 ) * u ) * 2 - 1;

}
const clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) );
