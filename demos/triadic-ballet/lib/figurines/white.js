// Rose 1, the Dancer in White: a flower. The forms and colours are those of Schlemmer's coloured plan of 1926 (Harvard Art
// Museums, BR50.428): petals in red, yellow, orange and cream that open at the breast, close at the waist and lie over the
// pleats; the same petals as a crown; ochre slippers. How the disc stands and how she wears it is taken from the film.

import { CircleGeometry, Color, Float32BufferAttribute, Group, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, Vector2, Vector3 } from 'three';
import { person, ramp } from '../dancer.js';
import { profile, sheet, tubeAlong } from '../kit.js';
import { materials as M, surface } from '../materials.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const RED = '#c23424', YELLOW = '#e0bd25', ORANGE = '#e0803a', CREAM = '#efe3c6', IVORY = '#e4eae0';
const smoothMax = ( a, b, k ) => { const h = Math.max( k - Math.abs( a - b ), 0 ) / k; return Math.max( a, b ) + h * h * k / 4; };

// Stuffed silk: a soft sheen, a fine weave, no plastic highlight.
const silk = () => surface( { vertexColors: true, roughness: .62, sheen: .7, sheenRoughness: .45, sheenColor: new Color( '#8a7464' ) }, { grain: [ .0009, .004, .0009 ], bump: .00005, waves: .0002, wave: .03, stain: .12, wear: .1, pencil: .6 } );

// A colour as thin watercolour over paper: more water, more paper.
const washed = ( colour, water ) => new Color( colour ).lerp( new Color( '#efe3c8' ), water );

// Gives a geometry colours: ink( point index ) => [ colour, light ].
function tint( geometry, ink ) {

	const { count } = geometry.attributes.position, out = new Float32Array( count * 3 ), c = new Color();
	for ( let i = 0; i < count; i ++ ) { const [ colour, light ] = ink( i ); c.set( colour ).multiplyScalar( light ).toArray( out, i * 3 ); }
	geometry.setAttribute( 'color', new Float32BufferAttribute( out, 3 ) );
	return geometry;

}

// How far a corset draws the body in at a height.
const laced = y => 1 - .17 * Math.exp( - (( ( y - 1.085 ) / .085 ) ** 2) ) * ramp( .99, 1.06, y );

// One petal, a thin quilted leaf that follows the body: turn is its place round the trunk (0 the front, towards the
// dancer's left). The leaves stand close at the waist and open like a fan above it.
const LEAF = { around: 36, along: 84 };
function petal( body, plate, turn, step ) {

	const front = Math.cos( turn ), back = ramp( .2, - .6, front );
	const top = 1.425 - .105 * ramp( 1, .05, front ) + .02 * back, low = .895 + .085 * ramp( 1, .3, front ) + .045 * back, long = top - low;
	const { reach, middle } = body.girth;
	const at = ( u, s ) => {

		// Rows crowd together at both ends, so that these are truly round.
		const v = .5 - .5 * Math.cos( Math.PI * s ), y = top - long * v, a = u * TAU, cap = ( d, r ) => Math.sqrt( Math.max( 0, 1 - Math.max( 0, 1 - d * long / r ) ** 2 ) );
		const open = ramp( .50, 0, v ), foot = ramp( .72, .98, v ), waist = Math.exp( - (( ( y - 1.075 ) / .10 ) ** 2) );
		const wide = step * ( .47 + .05 * waist + .035 * open - .03 * foot ) * Math.min( cap( v, .034 ), cap( 1 - v, .026 ) ), fan = turn * ( 1 - .13 * waist * ( 1 - back ) + .05 * open * ( 1 - back ) );
		const side = Math.cos( a ), out = Math.sin( a ), t = Math.PI / 2 - ( fan + side * wide ), r = reach( y < 1.3 ? y : 1.3 + .05 * Math.tanh( ( y - 1.3 ) / .05 ), t ) * laced( y ), away = .003 + .042 * open ** 2.2 + .012 * foot;
		// Hardly thicker than a finger, with a rolled edge and a faint keel down the middle.
		const puff = ( .0045 + .0035 * open + .002 * foot ) * Math.min( 1, wide / step * 4 ), high = out > 0 ? puff * ( out ** .7 + .22 * Math.exp( - (( side / .16 ) ** 2) ) ) : out * .002;
		const radius = r + away + high, p = new Vector3( Math.cos( t ) * radius, y, middle( y ) + Math.sin( t ) * radius );
		// Below the waist it lies on the pleats.
		if ( front > 0 && y < 1.12 ) p.z = smoothMax( p.z, plate( p.x, y ) + .021 + high, .03 );
		return p.toArray();

	};
	return sheet( at, LEAF.around, LEAF.along );

}

// A bud of the crown: a drop on a stem, turned on the lathe.
const bud = ( long, wide ) => new LatheGeometry( Array.from( { length: 65 }, ( _, i ) => { const t = .5 - .5 * Math.cos( Math.PI * i / 64 ); return new Vector2( wide * ( .16 * ( 1 - t ) ** .5 + .985 * Math.sin( Math.PI * t ** 1.75 ) ** .8 ) * ( i === 64 ? 0 : 1 ), long * t ); } ), 56 );

// Cloth pleated from the middle to the rim, each fold a sharp ridge and a soft valley, with its shade in it.
function pleats( radius, inner, count, high, colour ) {

	const per = 10, geometry = sheet( ( u, v ) => {

		const a = u * TAU, k = ( u * count ) % 1, fold = k < .5 ? k * 2 : 2 - k * 2, r = inner + ( radius - inner ) * v, spread = ( .30 + .70 * v );
		// Between two ridges the rim draws in a little, as folded paper does.
		const pull = 1 - .012 * v * v * ( 1 - fold );
		return [ Math.sin( a ) * r * pull, ( fold ** .85 * 2 - 1 ) * high * spread, Math.cos( a ) * r * pull ];

	}, count * per, 20 );
	const { uv } = geometry.attributes;
	return tint( geometry, i => { const k = ( uv.getX( i ) * count ) % 1, fold = k < .5 ? k * 2 : 2 - k * 2, v = uv.getY( i ); return [ colour, ( .60 + .40 * ramp( 0, .75, fold ) ) * ( .74 + .26 * ramp( 0, .35, v ) ) * ( v > .975 ? .8 : 1 ) ]; } );

}

const body = person( 'woman' );

export const white = {
	title: 'Dancer in White', dance: 'Rose 1', performer: 'woman',
	measure: { disc: .485, high: .1, tilt: 63, roll: - 11, pleats: 54, fold: .0105, petals: 16 },
	figure: m => ( {
		proportions: { ...body.proportions, height: 1.7 }, pointe: true, bodied: true, hipShare: .85,
		// A hand is wider than a line: it keeps clear of the folds.
		probes: [ [ 'wrist', 'fingers', 1.05, .03 ], [ 'wrist', 'fingers', .5, .045 ], [ 'wrist', 'fingers', 0, .036 ], [ 'elbow', 'wrist', .5, .044 ], [ 'elbow', 'wrist', 0, .05 ] ],
		limits: { bend: [ - 10, 14 ], lean: [ - 10, 10 ] },
		// The skirt is one stiff plate that stands up behind her: the arms stay before it.
		colliders: [ { joint: 'hips', tilt: [ m.tilt, m.roll ], at: m.high, outline: [ [ 0, .02 ], [ m.disc, .02 ], [ m.disc, - .6 ], [ 0, - .6 ] ] }, { joint: 'chest', outline: [ [ 0, .17 ], [ .12, .165 ], [ .165, .08 ], [ .15, - .02 ], [ .115, - .14 ], [ 0, - .16 ] ] },
			{ joint: 'head', outline: [ [ 0, .32 ], [ .055, .305 ], [ .07, .24 ], [ .045, .16 ], [ 0, .14 ] ] } ]
	} ),
	build( c, m ) {

		const eye = body.marks.eye.centre[ 1 ], hair = profile( [ [ - .06, - .112 ], [ - .03, - .1 ], [ - .012, - .06 ], [ .004, .016 ], [ .03, .028 ], [ .06, .046 ], [ .12, .07 ] ] ), throat = profile( [ [ - .06, .066 ], [ - .02, .046 ], [ .035, .029 ], [ .075, .034 ], [ .105, .046 ], [ .125, .07 ] ] );
		const dancer = c.dancer( { who: 'woman', skin: '#e3cfbd', paint: {}, hide: p => ! p.head && p.arm < .3 && p.y > 1.0 && p.y < 1.27, garments: [
			{ cover: p => p.leg + p.arm * - 2 > - .5 && p.arm < .5 ? ( p.y - 1.0 ) : .2, colour: '#e8dccd', rough: .82 },
			{ cover: p => p.foot > .02 ? p.y - throat( p.sole ) : .2, colour: '#c1813a', rough: .5, thick: .0016 },
			{ cover: p => p.head > .4 ? ( hair( p.z ) - ( p.y - eye ) ) * .8 : .2, colour: '#efeadf', rough: .68, thick: .0012 }
		] } );

		// The corset under the petals, dark in the gaps between them.
		const { reach, middle } = body.girth, sheath = sheet( ( u, v ) => { const y = 1.325 - .36 * v, t = u * TAU, r = reach( y, t ) * laced( y ) + .001 + .005 * ramp( 1.03, .98, y ); return [ Math.cos( t ) * r, y, middle( y ) + Math.sin( t ) * r ]; }, 72, 40 );
		tint( sheath, i => [ '#c9a878', 1 - .5 * ramp( 1.0, 1.1, sheath.attributes.position.getY( i ) ) * ramp( 1.3, 1.2, sheath.attributes.position.getY( i ) ) ] );

		// The petals.
		const k = c.figure.size.height / body.height, hips = c.figure.size.pelvis / k;
		// Where the disc lies in front of a place on the body, with its slant to one side.
		const across = tilt => new Vector3( - Math.sin( m.roll * RAD ) * Math.cos( tilt * RAD ), Math.cos( m.roll * RAD ) * Math.cos( tilt * RAD ), Math.sin( tilt * RAD ) ), lay = across( m.tilt );
		const plateOf = lay => ( x, y ) => body.joints.left_leg.z + .06 / k + ( ( hips + m.high / k - y ) * lay.y - x * lay.x ) / lay.z, plate = plateOf( lay ), LIFT = 16, lifted = plateOf( across( m.tilt - LIFT ) ), leaves = [];
		const step = TAU / m.petals, colours = [ RED, YELLOW, ORANGE, CREAM ], stuff = silk();
		sheath.setAttribute( 'grain', sheath.attributes.position );
		dancer.wear( sheath, stuff ).name = 'Corset';
		for ( let i = 0; i < m.petals; i ++ ) {

			// The disc comes through at the sides: no petal stands there.
			const from = Math.min( i, m.petals - i );
			if ( from * 4 === m.petals ) continue;
			const geometry = petal( body, plate, ( i > m.petals / 2 ? i - m.petals : i ) * step, step ), { uv } = geometry.attributes, colour = colours[ from % 4 ];
			// Watercolour: deeper in the furrows and at the waist, thinner on the crown of the cushion.
			tint( geometry, n => { const a = uv.getX( n ) * TAU, v = uv.getY( n ), out = Math.sin( a ); return [ washed( colour, out > 0 ? out ** 2 * ( .10 + .22 * ramp( .5, 0, v ) ) : 0 ), ( out > 0 ? .50 + .50 * out ** .5 : .4 ) * ( 1 - .20 * Math.exp( - (( ( v - .72 ) / .13 ) ** 2) ) ) ]; } );
			geometry.setAttribute( 'grain', geometry.attributes.position );
			// Its lower end rises with the disc, so it knows its shape for a lifted one too.
			if ( from < 4 ) { const other = petal( body, lifted, ( i > m.petals / 2 ? i - m.petals : i ) * step, step ).attributes.position; for ( let n = 0; n < other.array.length; n ++ ) other.array[ n ] -= geometry.attributes.position.array[ n ]; geometry.morphAttributes.position = [ other ]; geometry.morphTargetsRelative = true; }
			const leaf = dancer.wear( geometry, stuff );
			leaf.name = 'Petal ' + i;
			if ( from < 4 ) leaves.push( leaf );

		}

		// The disc.
		const skirt = new Group(), organdy = surface( { vertexColors: true, roughness: .78, sheen: .35, sheenRoughness: .5, sheenColor: new Color( '#7d776c' ), side: 2 }, { grain: [ .0011, .0011, .0011 ], bump: .00005, stain: .05, waves: .0002, pencil: .25 } );
		skirt.add( new Mesh( pleats( m.disc, .06, m.pleats, m.fold, IVORY ), organdy ) );
		// So many folds would throw a restless shadow: a plain disc behind them throws it instead.
		const shade = new Mesh( new CircleGeometry( m.disc, 72 ).rotateX( - Math.PI / 2 ), new MeshBasicMaterial( { colorWrite: false, depthWrite: false, side: 2 } ) );
		shade.position.y = - m.fold * 1.6;
		skirt.add( shade );
		skirt.rotation.set( m.tilt * RAD, 0, m.roll * RAD, 'ZXY' );
		skirt.name = 'Pleated disc';
		c.on( 'hips', skirt, 0, m.high, .06 );
		skirt.children[ 0 ].castShadow = false;
		// A leg that comes forward lifts the disc before it, as it would lift a stiff petticoat.
		const inverse = new Matrix4(), from = new Vector3(), to = new Vector3(), at = new Vector3();
		c.moving.push( () => {

			const j = c.figure.joints;
			inverse.compose( j.hips.position, j.hips.quaternion, at.setScalar( 1 ) ).invert();
			let lift = 0;
			for ( const side of [ 'L', 'R' ] ) for ( const [ a, b, thick, thin ] of [ [ 'hip', 'knee', .078, .058 ], [ 'knee', 'ankle', .058, .042 ] ] ) {

				from.copy( j[ side + a ].position ).applyMatrix4( inverse ); to.copy( j[ side + b ].position ).applyMatrix4( inverse );
				for ( let n = 0; n <= 12; n ++ ) {

					at.lerpVectors( from, to, n / 12 ).sub( skirt.position );
					const deep = at.dot( lay ) + thick + ( thin - thick ) * n / 12 + m.fold, out = Math.sqrt( Math.max( 0, at.lengthSq() - at.dot( lay ) ** 2 ) );
					// Only what lies under the front half counts, and it counts less towards the rim, where it slips out.
					if ( out > .12 && out < m.disc + .05 && at.y < 0 ) lift = Math.max( lift, Math.atan2( deep, out ) * ramp( m.disc + .05, m.disc - .03, out ) );

				}

			}
			lift = Math.min( lift, 32 * RAD );
			skirt.rotation.x = m.tilt * RAD - lift;
			for ( const leaf of leaves ) leaf.morphTargetInfluences[ 0 ] = lift / RAD / LIFT;

		} );

		// The crown stands like a halo in one plane, from ear to ear.
		const crown = new Group(), papier = colour => surface( { color: new Color( colour ), roughness: .55, sheen: .3, sheenColor: new Color( '#6b5a4c' ) }, { grain: .004, bump: .00008, waves: .00025, wave: .03, stain: .14, wear: .12, pencil: .8 } );
		const centre = new Vector3( 0, eye + .028 - body.joints.head.y, - .004 ).multiplyScalar( k ), ring = [];
		for ( const [ angle, long, wide, colour, out ] of [ [ 0, .118, .031, RED, .092 ], [ 33, .098, .028, YELLOW, .086 ], [ 66, .082, .0235, ORANGE, .079 ], [ 94, .058, .0165, YELLOW, .078 ] ] ) for ( const side of angle ? [ 1, - 1 ] : [ 1 ] ) {

			const one = new Mesh( bud( long, wide ), papier( colour ) ), a = angle * side * RAD;
			one.position.set( Math.sin( a ) * out * .9, Math.cos( a ) * out, 0 ).add( centre );
			one.rotation.z = - a;
			crown.add( one );
			ring.push( [ a, out ] );

		}
		// Thin scalloped cords from stem to stem hold them.
		ring.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
		const cord = M.cloth( CREAM, { roughness: .75 } ), line = [];
		ring.forEach( ( [ a, out ], i ) => { const next = ring[ i + 1 ]; for ( let n = 0; n < ( next ? 6 : 1 ); n ++ ) { const t = n / 6, b = next ? a + ( next[ 0 ] - a ) * t : a, r = ( next ? out + ( next[ 1 ] - out ) * t : out ) + .034 - .020 * Math.sin( Math.PI * t ) ** .7; line.push( [ centre.x + Math.sin( b ) * r * .92, centre.y + Math.cos( b ) * r, centre.z ] ); } } );
		crown.add( new Mesh( tubeAlong( line, .0022, { segments: 260, sides: 8 } ), cord ) );
		crown.name = 'Crown';
		c.on( 'head', crown );

	}
};
