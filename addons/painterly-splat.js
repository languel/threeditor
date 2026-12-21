// Independent WebGL implementation inspired by https://github.com/glaseagle/painterly-splat.
// Keep the host's projection, sorting, visibility, SH color and alpha blending.
// Meshes and strokes share the brush atlas, world paper and wet ink passes.

// Half-width, tip taper, paper grain, bristle separation, edge pooling.
const brushes = {
	Gouache:     [ .79, .22, .18, .24, 0 ],
	Watercolor:  [ .95, .53, .12, .03, .5 ],
	Wash:        [ .98, .4, .06, .02, .28 ],
	Flat:        [ .7, .05, .08, .13, 0 ],
	Bristle:     [ .66, .24, .16, .85, 0 ],
	'Dry brush': [ .58, .32, .56, .77, 0 ],
	Scumble:     [ .94, .39, .89, .24, .1 ],
	Filbert:     [ .72, .58, .13, .35, 0 ],
	Pastel:      [ .65, .18, .64, .16, 0 ],
	Chalk:       [ .48, .21, .85, .25, 0 ],
	Charcoal:    [ .43, .41, .72, .42, 0 ],
	Graphite:    [ .22, .35, .49, .28, 0 ],
	Ink:         [ .33, .9, .07, .08, 0 ],
	Nib:         [ .19, .12, .09, .03, 0 ],
	Marker:      [ .52, .06, .06, .05, .29 ],
	Hatching:    [ .83, .15, .22, 1, 0 ],
	Stipple:     [ .93, .5, 1, 0, 0 ],
	Round:       [ .95, .5, .04, .01, 0 ]
};
const names = Object.keys( brushes );

// One single-channel atlas shared by all views. Eight repeatable stamps per tool.
export function makeAtlas( THREE ) {

	const tile = 64, width = tile * 8, height = tile * names.length;
	const pixels = new Uint8Array( width * height );
	let seed = 719;
	const random = () => ( seed = Math.imul( seed, 1664525 ) + 1013904223 >>> 0 ) / 4294967296;
	for ( let row = 0; row < names.length; row ++ ) {

		const name = names[ row ];
		const [ radius, taper, grain, split, pool ] = brushes[ name ];
		for ( let column = 0; column < 8; column ++ ) {

			const bend = ( random() - .5 ) * .28, slant = ( random() - .5 ) * .22;
			const hairs = Array.from( { length: 80 }, random );
			for ( let j = 0; j < tile; j ++ ) for ( let i = 0; i < tile; i ++ ) {

				const x = ( i - 31.5 ) / 30, y = ( j - 31.5 ) / 30 - bend * ( .5 - x * x ) - slant * x;
				const strand = Math.floor( 40 + 30 * y );
				const hair = name === 'Hatching' ? Number( strand % 6 < 2 ) : hairs[ strand ];
				const u = x / ( .85 + .14 * hair );
				if ( Math.abs( u ) >= 1 ) continue;
				const edge = Math.abs( y ) / ( radius * Math.pow( 1 - u * u, taper ) );
				const coverage = Math.min( 1, ( 1 - edge ) * ( pool ? 6 : 14 ), ( 1 - Math.abs( u ) ) * 14 );
				if ( coverage <= 0 ) continue;
				const tooth = 1 - grain * random() ** 2 * 1.65;
				const ink = name === 'Stipple' ? Number( random() > .83 ) : tooth * ( 1 - split * ( 1 - hair ) );
				const pigment = ink * ( 1 - pool + pool * edge ** 4 ) * coverage;
				pixels[ ( row * tile + j ) * width + column * tile + i ] = Math.round( 255 * Math.max( 0, pigment ) );

			}

		}

	}
	const atlas = new THREE.DataTexture( pixels, width, height, THREE.RedFormat );
	atlas.magFilter = THREE.LinearFilter;
	atlas.minFilter = THREE.LinearMipmapLinearFilter;
	atlas.generateMipmaps = true;
	atlas.needsUpdate = true;
	return atlas;

}

const vertex = `
	// Use source indices, never draw order, so sorting cannot reshuffle the marks.
	uint bits = hashU32(splatIndex + 1u);
	float variant = float(bits & 7u);
	float jitter = float((bits >> 3u) & 1023u) / 1023.0;
	float keep = float(bits >> 13u) / 524288.0;
	float luma = dot(rgba.rgb, vec3(.299, .587, .114));
	float detail = clamp(.38 * (1.0 - scale2 / scale1) + .25 * (1.0 - alpha)
		+ .22 * (1.0 - smoothstep(1.0, 10.0, scale2)) + .15 * (1.0 - luma), 0.0, .999);
	float tool = paintStyle.w;
	if (tool < 0.0) {
		float rank = clamp(detail + (variant - 3.5) * .023, 0.0, .999);
		if (tool == -2.0) tool = floor(rank * 8.0);
		else if (tool == -3.0) tool = 8.0 + floor(rank * 9.0);
		else tool = rank < .08 ? 17.0 : floor((rank - .08) * 17.0 / .92);
	}
	float coc = clamp(abs(1.0 - paintLens.x / max(.001, -viewCenter.z)) - paintLens.y, 0.0, 2.0);
	float bloom = coc * paintLens.z;
	float disc = paintLens.w * smoothstep(.3, 1.2, bloom) * smoothstep(.72, 1.0, luma);
	// Restrain very large, low-confidence footprints close to the lens.
	float limit = .035 * min(scaledRenderSize.x, scaledRenderSize.y);
	float compression = clamp(limit / scale1, .35, 1.0);
	float size = clamp(compression * paintStyle.x * exp2((jitter - .5) * 2.0 * paintStyle.y) * (1.0 + bloom), .05, 8.0);
	vec2 brush = size * mix(vec2(1.22, .91), vec2(1.0, min(8.0, scale1 / scale2)), disc);
	bool mark = paintLayers.y > 0.0 && keep < paintStyle.z;
	bool base = paintLayers.x > 0.0 || paintLayers.z > 0.0;
	if (!mark && !base) return;
	vec2 extent = mark ? brush : vec2(0.0);
	if (base) extent = max(vec2(1.0), extent);
	vPaintUV = position.xy * extent / brush;
	vPaintTile = vec4(variant, tool, mark ? paintLayers.y : 0.0, disc);
	vSplatUv *= extent;
	scale1 *= extent.x;
	scale2 *= extent.y;
	vec3 ink = (rgba.rgb * exp2(paintTone.x) - .5) * paintTone.y + .5;
	rgba.rgb = max(vec3(0.0), mix(vec3(dot(ink, vec3(.299,.587,.114))), ink, paintTone.z)
		+ paintTone.w * vec3(.14, .025, -.14));
`;

const fragment = `
	float original = z2 <= uintBitsToFloat(vSplat.w) ? max(0.0, alpha) : 0.0;
	vec2 stamp = (vPaintTile.xy + .5 + .47 * vPaintUV) / vec2(8.0, ${ names.length }.0);
	float mask = vPaintTile.z > 0.0 ? texture(paintAtlas, stamp).r : 0.0;
	if (any(greaterThan(abs(vPaintUV), vec2(1.0)))) mask = 0.0;
	mask = mix(mask, 1.0 - smoothstep(.84, .98, length(vPaintUV)), vPaintTile.w);
	float peak = uintBitsToFloat(vSplat.z);
	float pigment = vPaintTile.z * mask * min(1.0, 1.6 * peak * sqrt(peak));
	original = mix(original, min(1.0, 4.0 * original), min(1.0, paintLayers.w));
	alpha = mix(pigment, 1.0, original * paintLayers.x);
	float line = 0.0;
	if (paintLayers.z > 0.0) {
		vec2 uv = (gl_FragCoord.xy - paintViewport.xy) / paintViewport.zw;
		vec2 delta = paintEdge.x / vec2(textureSize(paintSource, 0));
		vec4 dx = texture(paintSource, uv + vec2(delta.x, 0)) - texture(paintSource, uv - vec2(delta.x, 0));
		vec4 dy = texture(paintSource, uv + vec2(0, delta.y)) - texture(paintSource, uv - vec2(0, delta.y));
		vec4 lum = vec4(.299,.587,.114,-1.0);
		float edge = length(vec2(dot(lum, dx), dot(lum, dy)));
		line = paintLayers.z * smoothstep(paintEdge.y, paintEdge.y + .16, edge);
		alpha = max(alpha, line * original);
	}
`;

// Anchor to the bundled gaussian-splat-lite shader. Refuse incompatible versions
// before changing the material, leaving the original Gaussian path available.
export function paintShaders( material ) {

	const replace = ( source, anchor, code ) => {

		if ( ! source.includes( anchor ) ) throw new Error( 'Unsupported splat shader' );
		return source.replace( anchor, code );

	};
	const shared = 'uniform vec4 paintLayers;\n';
	const vs = replace( material.vertexShader, 'void main() {', shared + `
		uniform vec4 paintStyle, paintLens, paintTone;
		out vec2 vPaintUV;
		flat out vec4 vPaintTile;
		void main() {` );
	const fs = replace( material.fragmentShader, 'void main() {', shared + `
		uniform sampler2D paintAtlas, paintSource;
		uniform bool encodeLinear;
		uniform vec4 paintViewport;
		uniform vec2 paintEdge;
		in vec2 vPaintUV;
		flat in vec4 vPaintTile;
		void main() {` );
	const color = 'vec4 rgba = vec4(unpackHalf2x16(vSplat.x), blueKernelPower.x, alpha);';
	const unclipped = replace( fs, 'if (z2 > uintBitsToFloat(vSplat.w))', 'if (vPaintTile.z == 0.0 && z2 > uintBitsToFloat(vSplat.w))' );
	const painted = replace( unclipped, 'if (alpha < minAlpha)', fragment + 'if (alpha < minAlpha)' );
	return {
		vertexShader: replace( vs, 'if (encodeLinear)', vertex + 'if (encodeLinear)' ),
		fragmentShader: replace( painted, color, color + `
			if (paintLayers.w == 2.0) {
				vec2 uv = (gl_FragCoord.xy - paintViewport.xy) / paintViewport.zw;
				vec3 image = texture(paintSource, uv).rgb;
				rgba.rgb = encodeLinear ? sRGBTransferEOTF(vec4(image,1.0)).rgb : image;
			} else {
				vec3 paper = mix(rgba.rgb, vec3(.97,.95,.89), paintLayers.w);
				rgba.rgb = mix(paper, vec3(.018, .014, .012), line);
			}` )
	};

}

const paperFunctions = `
	float grain(vec2 cell) {
		vec3 p = fract(cell.xyx * vec3(.1031,.1030,.0973));
		p += dot(p, p.yzx + 33.33);
		return fract((p.x + p.y) * p.z);
	}
	float noise(vec2 p) {
		vec2 cell = floor(p), f = smoothstep(0.0, 1.0, fract(p));
		return mix(mix(grain(cell), grain(cell + vec2(1,0)), f.x),
			mix(grain(cell + vec2(0,1)), grain(cell + 1.0), f.x), f.y);
	}

	float stripe(float phase) {
		float aa = min(.5, fwidth(phase));
		float dist = abs(fract(phase) - .5);
		return mix(1.0 - smoothstep(.01,.17 + aa * .25,dist), .20, smoothstep(.3,.5,aa));
	}
`;
const paperBody = `
	// Oblique axes give floors and both wall directions texture.
	vec3 pos = worldMark * paperScale;
	vec2 p = pos.xy + pos.z * vec2(.67,-.73);
	float tooth = noise(p);
	float fiber = noise(p * vec2(.09,.65));
	float cloud = noise(p * .043);
	float rub = noise(vec2(dot(p,vec2(.86,.51)),dot(p,vec2(-.51,.86))) * vec2(.033,.52));
	vec2 detail;
	if (pen) {
		float wobble = .48 * noise(p * .021);
		detail = vec2(stripe(dot(p,vec2(.107,.157)) + wobble + tooth * .13),
			stripe(dot(p,vec2(-.16,.08)) + wobble + fiber * .13));
	} else {
		detail = vec2(noise(p * .014 + 2.0 * (cloud - .5)), noise(p * .037 + 19.0));
	}
	paperData = vec4(tooth,fiber,cloud,1.0) * alpha;
	markData = vec4(detail,rub,1.0) * alpha;
`;

// Lift each projected ellipse back onto its Gaussian using the conditional
// mean of the 3D distribution. Evaluate the paper BEFORE alpha compositing:
// averaging world positions first would stretch noise across depth breaks.
function worldCapture( original ) {

	const vertexShader = original.vertexShader
		.replace( 'void main() {', 'out vec3 worldMark;\nvoid main() {' )
		.replace( 'vec2 ndcOffset =', `
			vec2 uvWeight = mat2(d,-b,-b,a) * pixelOffset / det;
			// The perspective projection Jacobian uses signed view Z.
			vec3 offset = RS * (p0 * uvWeight.x + p1 * uvWeight.y);
			vec3 local = viewCenter + (isOrthographic ? offset : -offset);
			worldMark = cameraPosition + transpose(mat3(viewMatrix)) * local;
			vec2 ndcOffset =` );
	const fragmentShader = original.fragmentShader
		.replace( 'out vec4 fragColor;', `
			layout(location=0) out vec4 fragColor;
			layout(location=1) out vec4 paperData;
			layout(location=2) out vec4 markData;
			in vec3 worldMark;
			uniform float paperScale;
			uniform bool pen;
${ paperFunctions }` )
		.replace( '#include <logdepthbuf_fragment>', `
${ paperBody }
			#include <logdepthbuf_fragment>` );
	return { vertexShader, fragmentShader };

}

// Ink Wash adapts SketchCam's wetness, pigment exchange and Beer-Lambert
// display model (InkWashShaders.metal, © 2026 Liubomir Borissov, MIT).
// Re-seed from each camera view. No temporal trails or dependence on frame rate.
const drawingShader = `
	varying vec2 coord;
	uniform sampler2D field;
	uniform vec4 medium; // technique, strength, grain, hatching
	uniform vec4 settings; // line width, detail, water, bleed
	uniform int stepIndex;

	uniform sampler2D paperField, markField;
	vec3 readField(sampler2D map) {
		vec4 sampleValue = texture2D(map, coord);
		return sampleValue.rgb / max(sampleValue.a, .01) - .5;
	}
	float value(vec2 uv) {
		vec4 c = texture2D(field, uv);
		float luma = dot(c.rgb, vec3(.299,.587,.114)) / max(.03, c.a);
		return mix(1.0, sqrt(clamp(luma, 0.0, 1.0)), smoothstep(.04, .8, c.a));
	}
	vec3 adjacent(vec2 uv, vec2 d) {
		return .25 * (texture2D(field, uv + vec2(d.x,0)).rgb + texture2D(field, uv - vec2(d.x,0)).rgb
			+ texture2D(field, uv + vec2(0,d.y)).rgb + texture2D(field, uv - vec2(0,d.y)).rgb);
	}
	void main() {
		vec2 texel = 1.0 / vec2(textureSize(field, 0));
		vec3 textureData = readField(paperField);
		vec3 marks = readField(markField);
		float tooth = textureData.x, fibers = textureData.y, cloud = textureData.z;
		vec3 paper = vec3(.98,.969,.932) + .038 * (tooth + fibers + .4 * cloud);

		if (stepIndex > 0) {
			// R moves with water, G stays fixed, B controls mobility.
			vec3 state = texture2D(field, coord).rgb;
			if (stepIndex == 6) {
				float density = state.r + state.g;
				vec2 delta = adjacent(coord, texel * 2.0).rg - state.rg;
				float pool = abs(delta.r + delta.g);
				float grainLoad = 1.0 + medium.z * (.38 * tooth + .24 * fibers + .32 * cloud);
				float load = medium.y * (3.35 * density + 3.0 * pool) * grainLoad;
				vec3 wash = exp(-load * vec3(1.09,1.0,.93));
				gl_FragColor = vec4(paper * wash * mix(vec3(1), vec3(.84,.85,.89), state.b), 1);
				return;
			}
			float mobile = smoothstep(.02,.45,state.b);
			vec2 flow = (mat3(viewMatrix) * vec3(cloud, marks.y, fibers)).xy;
			vec2 back = coord - texel * flow * 4.0 * mobile * settings.w;
			vec3 advected = texture2D(field, back).rgb;
			vec3 nearby = adjacent(back, texel * (1.0 + settings.w * 2.6));
			float wet = mix(advected.b, nearby.b, .36) * (.9 + .05 * fibers);
			float load = mix(state.r, mix(advected.r, nearby.r, .78 * settings.w), mobile);
			float settled = load * mix(.36,.07,wet);
			gl_FragColor = vec4(load - settled, state.g + settled, wet, 1);
			return;
		}

		vec2 q = coord + texel * (mat3(viewMatrix) * vec3(cloud + tooth, fibers, marks.z)).xy * .68;
		vec2 radius = texel * settings.x;
		float c = value(q);
		float l = value(q - vec2(radius.x,0)), r = value(q + vec2(radius.x,0));
		float b = value(q - vec2(0,radius.y)), t = value(q + vec2(0,radius.y));
		float avg = .25 * (l + r + b + t);
		float gradient = length(vec2(r - l, t - b));
		float threshold = mix(.23,.014,settings.y);
		float edge = smoothstep(threshold, threshold + .12, gradient + 2.0 * max(0.0, avg - c));
		float shade = clamp(1.0 - mix(c, avg, .35), 0.0, 1.0);

		if (medium.x == 3.0) {
			// Broad pools of dilute ink, with a little dry detail at contours.
			float wet = settings.z * smoothstep(.02,.6,shade + .25 * cloud + edge);
			float tide = marks.x;
			float stain = smoothstep(.08,1.0,shade + .12 * cloud + .19 * tide) * .42;
			float pigment = stain + edge * .24;
			gl_FragColor = vec4(pigment * wet, pigment * (1.0 - wet) + edge * .07, wet, 1);
			return;
		}
		float dust = .68 * tooth + .32 * fibers + .55 * marks.z;
		float intensity;
		if (medium.x == 1.0) {
			float rub = smoothstep(.03, .97, shade + medium.z * (.54 * dust + .18 * cloud));
			intensity = rub * (.83 + .25 * shade) + .5 * edge;
			paper = vec3(.941,.93,.907) + .065 * (tooth + fibers);
		} else {
			float strokes = (marks.x + .5) * smoothstep(.15,.85,shade + .26 * cloud + tooth * .28);
			strokes += (marks.y + .5) * smoothstep(.15,.85,shade * 1.75 - .76 + fibers * .28);
			intensity = edge * (.9 + .26 * dust) + medium.w * strokes * (.36 + .38 * shade);
		}
		gl_FragColor = vec4(mix(paper, vec3(.078,.071,.066), clamp(intensity * medium.y, 0.0, 1.0)), 1);
	}
`;

function drawingPass( THREE ) {

	const targets = [ 0, 1 ].map( () => new THREE.WebGLRenderTarget( 1, 1, { depthBuffer: false } ) );
	const uniforms = {
		paperField: { value: null }, markField: { value: null },
		field: { value: null }, stepIndex: { value: 0 },
		medium: { value: new THREE.Vector4() }, settings: { value: new THREE.Vector4() }
	};
	const material = new THREE.ShaderMaterial( {
		uniforms, depthTest: false, depthWrite: false,
		vertexShader: 'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
		fragmentShader: drawingShader
	} );
	const quad = new THREE.Mesh( new THREE.PlaneGeometry( 2, 2 ), material );
	quad.frustumCulled = false;
	quad.layers.enableAll();
	return {
		draw( renderer, camera, input, s ) {

			uniforms.paperField.value = input.textures[ 1 ];
			uniforms.markField.value = input.textures[ 2 ];
			const technique = drawings.indexOf( s.mode ) + 1;
			uniforms.medium.value.set( technique, s.strength, s.grain, s.hatching );
			uniforms.settings.value.set( s.width, s.detail, s.water, s.bleed );
			let current = input;
			for ( let i = 0; i <= ( technique === 3 ? 6 : 0 ); i ++ ) {

				const out = targets[ i % 2 ];
				out.setSize( input.width, input.height );
				uniforms.field.value = current.texture;
				uniforms.stepIndex.value = i;
				renderer.setRenderTarget( out );
				renderer.render( quad, camera );
				current = out;

			}
			return current.texture;

		},
		dispose() { quad.geometry.dispose(); material.dispose(); targets.forEach( target => target.dispose() ); }
	};

}

// Capture only the splats for ink and drawing passes.
// Reuse the already sorted geometry and per-camera uniforms, without a second
// splat renderer, CPU readback, or any meshes in the authored scene.
function splatCapture( THREE, material, original, geometry, textured ) {

	const target = new THREE.WebGLRenderTarget( 1, 1, { depthBuffer: false, count: textured ? 3 : 1 } );
	const source = new THREE.ShaderMaterial( {
		...( textured ? worldCapture( original ) : { vertexShader: original.vertexShader, fragmentShader: original.fragmentShader } ),
		uniforms: { ...original.uniforms, paperScale: { value: 0 }, pen: { value: false }, encodeLinear: { value: false } }, defines: { ...material.defines, GSL_STOCHASTIC: 0 },
		glslVersion: material.glslVersion, transparent: true, premultipliedAlpha: true,
		depthTest: false, depthWrite: false
	} );
	const mesh = new THREE.Mesh( geometry, source );
	mesh.frustumCulled = false;
	const clear = new THREE.Color();
	let drawing;
	return {
		textured,
		draw( renderer, camera, geometry, viewport, style ) {

			if ( style ) {

				source.uniforms.paperScale.value = 100 / Math.max( .01, style.paperSize );
				source.uniforms.pen.value = style.mode === 'Line Drawing';

			}

			const scale = Math.min( 1, ( style ? 1440 : 768 ) / Math.max( 1, viewport.z, viewport.w ) );
			target.setSize( Math.max( 1, Math.round( viewport.z * scale ) ), Math.max( 1, Math.round( viewport.w * scale ) ) );
			mesh.geometry = geometry;
			mesh.layers.mask = camera.layers.mask;
			const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
			const alpha = renderer.getClearAlpha();
			renderer.getClearColor( clear );
			try {

				renderer.setRenderTarget( target );
				renderer.setClearColor( 0, 0 );
				renderer.clear( true, false, false );
				renderer.render( mesh, camera );
				if ( ! style ) return target.texture;
				drawing ??= drawingPass( THREE );
				return drawing.draw( renderer, camera, target, style );

			} finally {

				renderer.setRenderTarget( previous, face, mip );
				renderer.setClearColor( clear, alpha );

			}

		},
		dispose() { drawing?.dispose(); source.dispose(); target.dispose(); }
	};

}

const looks = {
	Original: [ 0, 1, 1, 0 ], Vivid: [ .1, 1.2, 1.45, 0 ], Ochre: [ .15, 1.1, .84, .55 ],
	Cool: [ .05, 1.08, .92, -.45 ], Graphite: [ 0, 1.25, 0, 0 ]
};
const tools = { Auto: -1, Paint: -2, Drawing: -3, ...Object.fromEntries( names.map( ( name, index ) => [ name, index ] ) ) };
const drawings = [ 'Charcoal', 'Line Drawing', 'Ink Wash' ];
const mode = scene => scene.userData.painterly?.mode ?? 'Brush';
const painting = scene => [ 'Brush', 'Hybrid' ].includes( mode( scene ) );
const drawing = scene => drawings.includes( mode( scene ) );
const wash = scene => mode( scene ) === 'Ink Wash';
const inked = scene => drawing( scene ) || mode( scene ) === 'Lines' || ( painting( scene ) && scene.userData.painterly?.lines > 0 );
const choice = ( key, label, options, value = options[ 0 ], visible ) => ( { path: 'painterly.' + key, label, options, default: value, visible } );
const slider = ( key, label, value, max = 1, min = 0, visible ) => ( {
	path: 'painterly.' + key, label, default: value, min, max, step: .01, slider: true, visible
} );
const panels = {
	'Painterly Splat': [
		choice( 'mode', 'Mode', { Splats: 'Original', Hybrid: 'Hybrid', Brush: 'Brush', Lines: 'Lines', ...Object.fromEntries( drawings.map( name => [ name, name ] ) ) }, 'Brush' ),
		choice( 'tool', 'Brush', Object.keys( tools ), 'Auto', painting ),
		slider( 'size', 'Stroke size', 1.12, 4, .15, painting ),
		slider( 'variation', 'Variation', .4, 1, 0, painting ),
		slider( 'density', 'Density', .85, 1, 0, painting ),
		slider( 'opacity', 'Pigment', 1, 1, 0, painting ),
		slider( 'base', 'Original', .8, 1, 0, scene => mode( scene ) === 'Hybrid' ),
		slider( 'lines', 'Line art', 0, 1, 0, painting ),
		slider( 'ink', 'Ink', 1, 1, 0, scene => mode( scene ) === 'Lines' ),
		slider( 'paperSize', 'Paper scale', 1, 10, .05, drawing ),
		slider( 'strength', 'Strength', 1, 2, 0, drawing ),
		slider( 'grain', 'Grain', .85, 1.5, 0, scene => wash( scene ) || mode( scene ) === 'Charcoal' ),
		slider( 'hatching', 'Hatching', .68, 1, 0, scene => mode( scene ) === 'Line Drawing' ),
		slider( 'water', 'Water', .85, 1, 0, wash ),
		slider( 'bleed', 'Bleed', .72, 1, 0, wash ),
		slider( 'width', 'Line width', 1, 3, .25, inked ),
		slider( 'detail', 'Edge detail', .6, 1, 0, inked )
	],
	'Brush Color': [
		choice( 'look', 'Look', Object.keys( looks ) ),
		slider( 'exposure', 'Exposure', 0, 2, -2 ), slider( 'contrast', 'Contrast', 1, 2 ),
		slider( 'saturation', 'Saturation', 1, 2 ), slider( 'warmth', 'Warmth', 0, 1, -1 )
	],
	'Brush Focus': [
		slider( 'bloom', 'Depth bloom', 0, 2 ), slider( 'range', 'Focus range', .1 ),
		slider( 'bokeh', 'Bokeh', .65 )
	]
};
const defaults = Object.fromEntries( Object.values( panels ).flat().map( f => [ f.path.split( '.' )[ 1 ], f.default ] ) );

function paintUniforms( THREE, atlas ) {

	const vector = () => ( { value: new THREE.Vector4() } );
	return {
		paintAtlas: { value: atlas }, paintSource: { value: null }, paintLayers: vector(),
		paintViewport: vector(), paintStyle: vector(), paintTone: vector(), paintLens: vector(), paintEdge: { value: new THREE.Vector2() }
	};

}

function configure( THREE, paint, scene, camera ) {

	const point = new THREE.Vector3();
	const s = { ...defaults, ...scene.userData.painterly };
	const lines = s.mode === 'Lines';
	const [ exposure, contrast, saturation, warmth ] = Object.hasOwn( looks, s.look ) ? looks[ s.look ] : looks.Original;
	paint.paintTone.value.set( exposure + s.exposure, contrast * s.contrast, saturation * s.saturation, warmth + s.warmth );
	paint.paintStyle.value.set( s.size, s.variation, s.density, Object.hasOwn( tools, s.tool ) ? tools[ s.tool ] : tools.Auto );
	point.fromArray( s.focus ?? [ 0, 0, 0 ] ).applyMatrix4( camera.matrixWorldInverse );
	paint.paintLens.value.set( Math.max( .001, -point.z ), s.range, s.bloom, s.bokeh );
	const base = s.mode === 'Hybrid' ? s.base : 0;
	const onPaper = drawings.includes( s.mode );
	const ink = lines ? s.ink : s.lines;
	if ( onPaper ) paint.paintLayers.value.set( 1, 0, 0, 2 );
	else paint.paintLayers.value.set( lines ? 1 : base, lines ? 0 : s.opacity * ( 1 - .8 * base ), ink, Number( lines ) );
	paint.paintEdge.value.set( s.width, .34 * ( 1 - s.detail ) + .015 );
	return s;

}

// The closest override owns the whole style. Shared source materials remain
// editable and can be drawn several times with different settings.
function ownerOf( object, scene ) {

	while ( object && object !== scene && ! object.userData.painterly ) object = object.parent;
	return object || scene;

}

const surfacePaint = `
	uniform sampler2D paintAtlas, paintSource;
	uniform vec4 paintStyle, paintTone, paintLayers, paintViewport, paintLens;
	uniform vec2 paintEdge;
	float dab(vec2 p, float seed, float bloom, float luma) {
		vec2 cell = floor(p);
		float n = grain(cell + seed);
		vec2 uv = fract(p) * 2.0 - 1.0;
		float angle = (n - .5) * 1.8 * paintStyle.y + seed;
		float c = cos(angle), s = sin(angle);
		uv = mat2(c,s,-s,c) * uv * vec2(.84,1.26) * exp2((n - .5) * paintStyle.y);
		float tool = paintStyle.w;
		if (tool < 0.) {
			float rank = min(.999, .7*n + .3*clamp(1.-luma,0.,1.));
			tool = tool == -2. ? floor(rank*8.) : tool == -3. ? 8.+floor(rank*9.) : floor(rank*18.);
		}
		vec2 tile = vec2(floor(grain(cell-7.1)*8.),tool);
		vec2 scale = 1.0 / vec2(8.,18.);
		float mask = textureGrad(paintAtlas,(tile+.5+.47*clamp(uv,-1.,1.))*scale,
			dFdx(p)*scale,dFdy(p)*scale).r;
		mask = mix(mask,1.-smoothstep(.7,1.,length(uv)),paintLens.w*smoothstep(.3,1.2,bloom)*smoothstep(.72,1.,luma));
		return grain(cell+4.6) < paintStyle.z ? mask*(1.-smoothstep(.91,1.,max(abs(uv.x),abs(uv.y)))) : 0.;
	}
	float coverage(vec2 p, float bloom, float luma) {
		float a = dab(p,.2,bloom,luma), b = dab(p+vec2(.49,.53),-.24,bloom,luma);
		return a+b-a*b;
	}
	vec3 paintedSurface(vec3 color) {
		vec2 uv = (gl_FragCoord.xy - paintViewport.xy) / paintViewport.zw;
		if (paintLayers.w == 2.) return texture2D(paintSource,uv).rgb;
		vec3 pigment = (color * exp2(paintTone.x) - .5) * paintTone.y + .5;
		vec3 lum = vec3(.299,.587,.114);
		pigment = mix(vec3(dot(pigment,lum)),pigment,paintTone.z) + paintTone.w * vec3(.14,.025,-.14);
		float depth = -(viewMatrix * vec4(worldMark,1.)).z;
		float bloom = clamp(abs(1.-paintLens.x/max(.001,depth))-paintLens.y,0.,2.) * paintLens.z;
		// Blend world projections by the geometric normal, including deformed
		// and instanced surfaces. Points and thin lines fall back to oblique UVs.
		vec3 pos = worldMark * 8. / (paintStyle.x*(1.+bloom));
		vec2 p = pos.xy + pos.z * vec2(.67,-.73);
		float luma = dot(pigment,lum);
		vec3 n = cross(dFdx(worldMark),dFdy(worldMark));
		vec3 w = n*n;
		float total = w.x+w.y+w.z;
		float marks = total > 1e-24 ? dot(w/total,vec3(coverage(pos.yz,bloom,luma),
			coverage(pos.zx,bloom,luma),coverage(pos.xy,bloom,luma))) : coverage(p,bloom,luma);
		vec3 paper = vec3(.97,.95,.89);
		vec3 brush = mix(paper, pigment * (.86+.26*noise(p*1.7)), min(1.,1.6*marks)*paintLayers.y);
		vec3 result = mix(brush,pigment,paintLayers.x);
		if (paintLayers.w == 1.) result = paper;
		if (paintLayers.z > 0.) {
			vec2 d = paintEdge.x / vec2(textureSize(paintSource,0));
			vec4 dx = texture2D(paintSource,uv+vec2(d.x,0))-texture2D(paintSource,uv-vec2(d.x,0));
			vec4 dy = texture2D(paintSource,uv+vec2(0,d.y))-texture2D(paintSource,uv-vec2(0,d.y));
			float edge = max(length(dx),length(dy));
			result = mix(result,vec3(.06),paintLayers.z*smoothstep(paintEdge.y,paintEdge.y+.16,edge));
		}
		return max(result,vec3(0.));
	}
`;

function surfaceMaterial( THREE, source, uniforms, capture ) {

	// Inherit maps, flags and version live, with independent GL cache and disposal.
	const variant = Object.create( source, {
		id: { value: new THREE.Material().id }, uuid: { value: THREE.MathUtils.generateUUID() },
		_listeners: { value: undefined, writable: true }
	} );
	variant.customProgramCacheKey = () => source.customProgramCacheKey() + ':painterly:' + capture;
	variant.onBeforeCompile = ( shader, renderer ) => {

		source.onBeforeCompile( shader, renderer );
		const anchor = '#include <colorspace_fragment>';
		const project = '#include <logdepthbuf_vertex>';
		if ( ! shader.vertexShader.includes( project ) || ! shader.fragmentShader.includes( anchor ) ) return;
		Object.assign( shader.uniforms, uniforms );
		shader.vertexShader = 'varying vec3 worldMark;\n' + shader.vertexShader.replace( project, `
			worldMark = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
			${ project }` );
		const header = capture ? `
			layout(location=1) out vec4 paperData;
			layout(location=2) out vec4 markData;
			uniform float paperScale;
			uniform vec4 paintTone;
			uniform bool pen;
		` : surfacePaint;
		const body = capture ? `
			vec3 color = sRGBTransferOETF(gl_FragColor).rgb;
			vec3 pigment = (color * exp2(paintTone.x) - .5) * paintTone.y + .5;
			pigment = mix(vec3(dot(pigment,vec3(.299,.587,.114))),pigment,paintTone.z) + paintTone.w * vec3(.14,.025,-.14);
			gl_FragColor.rgb = sRGBTransferEOTF(vec4(max(pigment,vec3(0.)),1.)).rgb;
			float alpha = 1.0;
			${ paperBody }
			paperData.a = markData.a = gl_FragColor.a;
			#ifdef PREMULTIPLIED_ALPHA
				paperData.rgb *= gl_FragColor.a;
				markData.rgb *= gl_FragColor.a;
			#endif
		` : `
			vec3 image = paintedSurface(sRGBTransferOETF(gl_FragColor).rgb);
			gl_FragColor.rgb = sRGBTransferEOTF(vec4(image,1.)).rgb;
		`;
		shader.fragmentShader = 'varying vec3 worldMark;\n' + paperFunctions + header +
			shader.fragmentShader.replace( anchor, '{' + body + '}\n' + anchor );

	};
	return variant;

}

const supportedSurface = m => /^(Mesh(Basic|Lambert|Phong|Toon|Standard|Physical|Matcap)|Line(Basic|Dashed)|Sprite|Points)Material$/.test( m?.type );

function surfaces( THREE, scene, atlas ) {

	const before = scene.onBeforeRender, after = scene.onAfterRender;
	const groups = new Map(), saved = new Map();
	const clear = new THREE.Color();
	let capturing = false;
	function restore() {

		for ( const [ object, material ] of saved ) object.material = material;
		saved.clear();

	}
	function groupFor( owner ) {

		if ( groups.has( owner ) ) return groups.get( owner );
		const variants = new Map(), objects = [], used = new Set();
		const uniforms = paintUniforms( THREE, atlas() );
		uniforms.paperScale = { value: 1 };
		uniforms.pen = { value: false };
		let target, drawing;
		function variant( source, capture ) {

			if ( ! supportedSurface( source ) ) return source;
			used.add( source );
			let pair = variants.get( source );
			if ( ! pair ) {

				pair = { release() {

					source.removeEventListener( 'dispose', pair.release );
					pair.true?.dispose();
					pair.false?.dispose();
					variants.delete( source );

				} };
				variants.set( source, pair );
				source.addEventListener( 'dispose', pair.release );

			}
			return pair[ capture ] ??= surfaceMaterial( THREE, source, uniforms, capture );

		}
		function apply( capture ) {

			for ( const object of objects ) {

				const source = saved.get( object );
				object.material = Array.isArray( source ) ? source.map( m => variant( m, capture ) ) : variant( source, capture );

			}
			if ( ! capture ) {

				for ( const [ source, pair ] of variants ) if ( ! used.has( source ) ) pair.release();
				used.clear();

			}

		}
		const group = {
			objects,
			draw( renderer, camera ) {

				const s = configure( THREE, uniforms, owner, camera );
				const viewport = renderer.getCurrentViewport( uniforms.paintViewport.value );
				if ( ! inked( owner ) ) {

					if ( target ) {

						target.dispose();
						drawing?.dispose();
						target = drawing = undefined;
						uniforms.paintSource.value = null;

					}
					return;

				}
				uniforms.paperScale.value = 100 / Math.max( .01, s.paperSize );
				uniforms.pen.value = s.mode === 'Line Drawing';
				target ??= new THREE.WebGLRenderTarget( 1, 1, { count: 3 } );
				const scale = Math.min( 1, 1440 / Math.max( 1, viewport.z, viewport.w ) );
				target.setSize( Math.max( 1, Math.round( viewport.z * scale ) ), Math.max( 1, Math.round( viewport.w * scale ) ) );
				const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
				const alpha = renderer.getClearAlpha(), background = scene.background;
				const masks = new Map(), members = new Set( objects );
				renderer.getClearColor( clear );
				try {

					capturing = true;
					scene.background = null;
					scene.traverseVisible( o => {

						if ( ! o.material || members.has( o ) ) return;
						masks.set( o, o.layers.mask );
						o.layers.mask = 0;

					} );
					apply( true );
					renderer.setRenderTarget( target );
					renderer.setClearColor( 0, 0 );
					renderer.clear();
					renderer.render( scene, camera );
					if ( drawings.includes( s.mode ) ) {

						drawing ??= drawingPass( THREE );
						uniforms.paintSource.value = drawing.draw( renderer, camera, target, s );

					} else uniforms.paintSource.value = target.texture;

				} finally {

					for ( const [ o, mask ] of masks ) o.layers.mask = mask;
					scene.background = background;
					renderer.setRenderTarget( previous, face, mip );
					renderer.setClearColor( clear, alpha );
					capturing = false;

				}

			},
			apply,
			dispose() {

				for ( const pair of variants.values() ) pair.release();
				target?.dispose();
				drawing?.dispose();

			}
		};
		groups.set( owner, group );
		return group;

	}
	scene.onBeforeRender = function ( renderer, root, camera, ...rest ) {

		if ( capturing ) return;
		before.call( this, renderer, root, camera, ...rest );
		if ( ! renderer.isWebGLRenderer || scene.overrideMaterial || camera.isArrayCamera ) return;
		restore();
		for ( const group of groups.values() ) group.objects.length = 0;
		scene.traverseVisible( object => {

			if ( ! object.material || ! object.layers.test( camera.layers ) ) return;
			const materials = Array.isArray( object.material ) ? object.material : [ object.material ];
			if ( ! materials.some( supportedSurface ) ) return;
			const owner = ownerOf( object, scene );
			if ( mode( owner ) === 'Splats' ) return;
			saved.set( object, object.material );
			groupFor( owner ).objects.push( object );

		} );
		try {

			for ( const [ owner, group ] of groups ) {

				if ( group.objects.length ) group.draw( renderer, camera );
				else { group.dispose(); groups.delete( owner ); }

			}
			for ( const group of groups.values() ) group.apply( false );

		} catch ( error ) {

			restore();
			throw error;

		}

	};
	scene.onAfterRender = function ( ...args ) {

		if ( capturing ) return;
		restore();
		after.apply( this, args );

	};
	return () => {

		restore();
		scene.onBeforeRender = before;
		scene.onAfterRender = after;
		for ( const group of groups.values() ) group.dispose();

	};

}

// WebGL splat batches start on 2048-texel row boundaries. Index the active
// accumulator after sorting, so overlapping scans still blend in depth order.
function batchStyles( THREE, sr, owners, shaders, paints, uniforms ) {

	const count = owners.length;
	const rows = 2048;
	const lookup = new THREE.DataTexture( new Uint32Array( rows ), rows, 1, THREE.RedIntegerFormat, THREE.UnsignedIntType );
	uniforms.paintOwners = { value: lookup };
	const index = `
		uniform highp usampler2D paintOwners;
		int ownerIndex(uint id) {
			uint row = id >> 11u;
			return int(texelFetch(paintOwners,ivec2(row % 2048u,row / 2048u),0).r);
		}
	`;
	const vertexStart = 'void main() {';
	const anchor = 'ivec3 texCoord = splatTexCoord(int(splatIndex));';
	const images = owners.filter( inked );
	const fetch = images.map( ( owner, i ) => `if (styleID == ${ owners.indexOf( owner ) }) return texture(paintImages[${ i }],uv);` ).join( '\n' );
	const sizes = images.map( ( owner, i ) => `if (styleID == ${ owners.indexOf( owner ) }) return textureSize(paintImages[${ i }],0);` ).join( '\n' );
	uniforms.paintImages = { value: images.map( () => null ) };
	shaders.vertexShader = shaders.vertexShader.replace( vertexStart, index + 'flat out int styleID;\n' + vertexStart )
		.replace( anchor, anchor + '\n styleID = ownerIndex(splatIndex);' );
	shaders.fragmentShader = shaders.fragmentShader
		.replace( 'uniform sampler2D paintAtlas, paintSource;', `
			flat in int styleID;
			uniform sampler2D paintAtlas, paintImages[${ Math.max( 1, images.length ) }];
			ivec2 paintSize() { ${ sizes } return ivec2(1); }
			vec4 paintRead(vec2 uv) { ${ fetch } return vec4(0.); }
		` )
		.replaceAll( 'texture(paintSource,', 'paintRead(' )
		.replace( 'textureSize(paintSource, 0)', 'paintSize()' );
	for ( const key of [ 'paintLayers', 'paintStyle', 'paintLens', 'paintTone', 'paintEdge' ] ) {

		const name = key + 'Array';
		uniforms[ name ] = { value: paints.map( p => p[ key ].value ) };
		for ( const stage of [ 'vertexShader', 'fragmentShader' ] ) {

			const [ declarations, main ] = shaders[ stage ].split( vertexStart );
			shaders[ stage ] = declarations.replace( key, name + '[' + count + ']' ) +
				vertexStart + main.replaceAll( key, name + '[styleID]' );

		}

	}
	return {
		images,
		filter( source, i ) {

			return { ...source, vertexShader: source.vertexShader.replace( vertexStart, index + vertexStart )
				.replace( anchor, anchor + '\n if (ownerIndex(splatIndex) != ' + i + ') return;' ) };

		},
		update( scene ) {

			const mapping = sr.display.mapping;
			const height = Math.max( 1, Math.ceil( sr.display.numSplats / ( rows * 2048 ) ) );
			if ( lookup.image.height !== height ) {

				lookup.dispose();
				lookup.image = { data: new Uint32Array( rows * height ), width: rows, height };

			}
			for ( const { node, base, count } of mapping ) {

				const i = owners.indexOf( ownerOf( node, scene ) );
				lookup.image.data.fill( Math.max( 0, i ), base / 2048, Math.ceil( ( base + count ) / 2048 ) );

			}
			lookup.needsUpdate = true;

		},
		dispose() { lookup.dispose(); }
	};

}

// paintLayers holds Gaussian coverage, brush opacity, outline strength and
// paper mode (0 for paint, 1 for outlines, 2 for a full drawing).
function styleMaterial( THREE, sr, owners, shaders, atlas, release ) {

	const material = sr.material;

	const { vertexShader, fragmentShader, uniforms, onBeforeRender } = material;
	const original = { vertexShader, fragmentShader, uniforms, onBeforeRender };
	const paints = owners.map( () => paintUniforms( THREE, atlas ) );
	const paint = { ...paints[ 0 ] };
	const batches = owners.length > 1 ? batchStyles( THREE, sr, owners, shaders, paints, paint ) : null;
	const captures = [];
	// Three caches this dictionary by reference across program switches.
	Object.assign( uniforms, paint );
	Object.assign( material, shaders, { needsUpdate: true } );
	material.onBeforeRender = function ( renderer, scene, camera, geometry, ...rest ) {

		onBeforeRender.call( this, renderer, scene, camera, geometry, ...rest );
		batches?.update( scene );
		owners.forEach( ( owner, i ) => {

			const p = paints[ i ];
			const s = configure( THREE, p, owner, camera );
			if ( s.mode === 'Splats' ) {

				p.paintLayers.value.set( 1, 0, 0, 0 );
				p.paintTone.value.set( 0, 1, 1, 0 );
				return;

			}
			const onPaper = drawings.includes( s.mode );
			if ( ! onPaper && ! p.paintLayers.value.z ) return;
			const viewport = renderer.getCurrentViewport( paint.paintViewport.value );
			if ( captures[ i ]?.textured !== onPaper ) {

				captures[ i ]?.dispose();
				const source = batches ? batches.filter( original, i ) : original;
				captures[ i ] = splatCapture( THREE, material, source, geometry, onPaper );

			}
			p.paintSource.value = captures[ i ].draw( renderer, camera, geometry, viewport, onPaper ? s : null );
			if ( batches ) paint.paintImages.value[ batches.images.indexOf( owner ) ] = p.paintSource.value;

		} );

	};
	function restore() {

		material.removeEventListener( 'dispose', restore );
		for ( const key of Object.keys( paint ) ) delete uniforms[ key ];
		Object.assign( material, original, { needsUpdate: true } );
		captures.forEach( capture => capture.dispose() );
		batches?.dispose();
		release();

	}
	material.addEventListener( 'dispose', restore );
	return restore;

}

function install( THREE, scene, notify = console.warn ) {

	const active = new Map();
	const unsupported = new WeakSet();
	let atlas;
	const disposeSurfaces = surfaces( THREE, scene, () => atlas ??= makeAtlas( THREE ) );
	function beforeDraw( { splatRenderer, renderer } ) {

		const material = splatRenderer.material;
		const previous = active.get( splatRenderer );
		const unique = new Set();
		scene.traverseVisible( o => { if ( o.splats ) unique.add( ownerOf( o, scene ) ); } );
		const owners = unique.size ? [ ...unique ] : [ scene ];
		const passes = owners.length > 1 ? owners.map( o => Number( inked( o ) ) ).join( '' ) : '';
		const enabled = owners.some( o => mode( o ) !== 'Splats' );
		if ( enabled && previous?.material === material && previous.passes === passes && previous.owners.length === owners.length &&
			owners.every( ( o, i ) => previous.owners[ i ] === o ) ) return;
		previous?.restore();
		if ( ! enabled || unsupported.has( material ) ) return;
		try {

			if ( ! renderer.isWebGLRenderer ) throw new Error( 'Choose WebGL in Project → Renderer to use Painterly Splat.' );
			const shaders = paintShaders( material );
			atlas ??= makeAtlas( THREE );
			const restore = styleMaterial( THREE, splatRenderer, owners, shaders, atlas, () => active.delete( splatRenderer ) );
			active.set( splatRenderer, { material, owners, passes, restore } );

		} catch ( error ) {

			unsupported.add( material );
			notify( error.message );

		}

	}
	scene.addEventListener( 'beforeSplatRender', beforeDraw );
	return () => {

		scene.removeEventListener( 'beforeSplatRender', beforeDraw );
		for ( const { restore } of active.values() ) restore();
		disposeSurfaces();
		atlas?.dispose();

	};

}

export default {
	id: 'threeditor.painterly-splat',
	name: 'Painterly Splat',
	version: '1.2.0',
	description: 'Render meshes, Pencil strokes, points and splats as paint, charcoal, pen or ink wash in WebGL. Open Painterly in the viewport sidebar (N).',

	editor( ctx ) {

		const { editor, THREE, signals } = ctx;
		const scene = editor.scene;
		const eligible = o => !! o && o !== scene && !! ( o.material || o.isGroup || o.splats || o.children.length );
		const selection = () => eligible( editor.selected ) ? editor.selected : null;
		const target = () => ownerOf( selection(), scene );
		const modifier = {
			label: 'Modifier', options: [ 'Inherit', 'Custom', 'Original' ],
			get: o => ! o.userData.painterly ? 'Inherit' : mode( o ) === 'Splats' ? 'Original' : 'Custom',
			set( object, value ) {

				const data = { ...object.userData };
				if ( value === 'Inherit' ) delete data.painterly;
				else {

					const inherited = ownerOf( object.parent, scene ).userData.painterly;
					const settings = { ...defaults, ...inherited, ...data.painterly };
					if ( value === 'Original' ) {

						settings.previousMode = settings.mode === 'Splats' ? 'Brush' : settings.mode;
						settings.mode = 'Splats';

					} else if ( settings.mode === 'Splats' ) {

						settings.mode = settings.previousMode || 'Brush';
						delete settings.previousMode;

					}
					data.painterly = settings;

				}
				const command = new ctx.commands.SetValueCommand( editor, object, 'userData', data );
				command.updatable = false;
				ctx.execute( command, 'Painterly Modifier · ' + value );

			}
		};
		ctx.addObjectSection( { id: 'modifier', title: 'Painterly Modifier', match: eligible,
			fields: [ modifier, ...Object.values( panels ).flat().map( f => ( { ...f,
				visible: o => modifier.get( o ) === 'Custom' && ( f.visible?.( o ) ?? true )
			} ) ) ] } );
		for ( const [ title, fields ] of Object.entries( panels ) ) {

			ctx.addPanel( { id: title.toLowerCase().replace( ' ', '-' ), tab: 'Painterly', title, open: title === 'Painterly Splat',
				render( element, ui ) {

					if ( title === 'Painterly Splat' ) {

						ui.field( modifier, selection );
						const label = document.createElement( 'div' );
						label.className = 'Label';
						const update = () => {

							const owner = target();
							label.textContent = 'Editing · ' + ( owner === scene ? 'Scene' : owner.name || owner.type );

						};
						element.append( label );
						update();
						for ( const signal of [ signals.objectSelected, signals.objectChanged, signals.sceneGraphChanged ] ) signal.add( update );
						for ( const field of fields ) ui.field( field, target );
						return () => {

							for ( const signal of [ signals.objectSelected, signals.objectChanged, signals.sceneGraphChanged ] ) signal.remove( update );

						};

					}
					for ( const field of fields ) ui.field( field, target );
					if ( title !== 'Brush Focus' ) return;
					const button = document.createElement( 'button' );
					button.textContent = 'Focus at 3D Cursor';
					button.title = 'Store the current cursor position as the focus point and enable depth bloom';
					button.onclick = () => {

						const owner = target();
						const data = owner.userData;
						const painterly = { ...data.painterly, focus: editor.cursor.toArray(), bloom: data.painterly?.bloom || .6 };
						const command = new ctx.commands.SetValueCommand( editor, owner, 'userData', { ...data, painterly } );
						command.updatable = false;
						ctx.execute( command, 'Focus at 3D Cursor' );

					};
					element.append( button );

				}
			} );

		}
		const dispose = install( THREE, scene, ctx.notify );
		signals.viewportOverlaysChanged.dispatch();
		return () => { dispose(); signals.viewportOverlaysChanged.dispatch(); };

	},

	runtime( { THREE, scene } ) { return install( THREE, scene ); }
};
