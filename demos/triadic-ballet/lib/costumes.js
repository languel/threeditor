// The costumes, after the figurines as they were rebuilt for the television film of about 1968–70 (../DOSSIER.md has the source
// of each part). A costume is a set of named measurements and a way to build it. Its colliders are the outlines the arms cannot
// pass, and its limits what the joints inside it can do: that is where Schlemmer's movements come from.
//
//   { title, dance, performer, measure, figure( m ), build( costume, m ) }

import { BufferAttribute, Color, CylinderGeometry, Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, RingGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { bands, domed, picture, profile, sheet, tubeAlong } from './kit.js';
import { BALL_ARM } from './arms.js';
import { materials as M } from './materials.js';
import { bar, carve, ellipsoid, join, mesh, mirror, smoothMin } from './sdf.js';
import { fanSkirt, patchwork, starburst } from './sewn.js';
import { person, ramp } from './dancer.js';
import { swing } from './figure.js';
import { bodice, dome, pad } from './tailor.js';
import { white } from './figurines/white.js';

const WOMAN = { ...person( 'woman' ).proportions, height: 1.68 }, MAN = { ...person( 'man' ).proportions, height: 1.76 };
// Black tricot is meant to vanish against the dark, so it has next to no edge light.
const LEOTARD = { sheen: .08 }, BLACK = '#0c0809';
const TAU = Math.PI * 2;
const smoothMax = ( a, b, k ) => - smoothMin( - a, - b, k );

// Hands of a padded arm; the pads of the forearm are added by the costume.
const HANDS = [ [ 'wrist', 'fingers', 1, .016 ], [ 'wrist', 'fingers', .45, .026 ], [ 'wrist', 'fingers', 0, .032 ] ];
// Rows of [ place, across, deep, forward ] as the outline of a trunk.
const across = rows => { const lines = [ 1, 2, 3 ].map( k => profile( rows.map( row => [ row[ 0 ], row[ k ] ?? 0 ] ) ) ); return s => lines.map( line => line( s ) ); };

// The Round Skirt's outline from the waist to the edge, [ radius, height ], after its silhouette in the film; with its steps, if asked for.
const STEPS = [ .436, .5515, .632 ];
function bell( { base, skirt, drop }, stepped = false ) {

	const line = profile( [ [ base, - .078 ], [ .24, - .094 ], [ .327, - .128 ], [ .4, - .163 ], [ .472, - .205 ], [ .569, - .270 ], [ .64, - .322 ], [ .675, - .350 ], [ skirt, - drop ] ] ), out = [ [ .11, - .068 ], [ base, - .078 ] ];
	for ( let r = base + .02; r < skirt - .004; r += .02 ) if ( ! stepped || STEPS.every( at => Math.abs( at - r ) > .009 ) ) out.push( [ r, line( r ) ] );
	if ( stepped ) for ( const at of STEPS ) out.push( [ at - .0045, line( at - .0045 ) + .0012, 1 ], [ at + .003, line( at + .003 ) - .0024, 1 ] );
	return [ ...out.sort( ( a, b ) => a[ 0 ] - b[ 0 ] ), [ skirt, - drop, 1 ] ];

}

export const COSTUMES = {

	// ----- Yellow -----------------------------------------------------------

	rundrock: {
		title: 'Round Skirt', dance: 'Yellow 1 and 2', performer: 'woman',
		// Read from the close view at 1:43–1:50 of the film, taking 62 mm between the pupils; the skirt's outline from 0:37.
		// base is the bodice's lower edge.
		measure: { height: 1.75, skirt: .69, drop: .362, base: .166, waist: .121, bust: .163, across: .183, brim: .15 },
		figure: m => ( {
			proportions: { ...WOMAN, height: m.height, shoulder: .765, shoulders: .108 }, pointe: true, bodied: true, hipShare: .85,
			limits: { bend: [ - 8, 50 ], twist: [ - 25, 25 ], Lus: [ - 20, 115 ], Rus: [ - 20, 115 ] },
			// The bodice and the skirt are one stiff piece: where the trunk goes, the skirt goes.
			colliders: [
				{ joint: 'waist', outline: [ [ 0, - .05 ], ...bell( m ).map( ( [ r, y ] ) => [ r, y + .004 ] ), [ m.skirt, - m.drop - .03 ], [ 0, - m.drop ] ] },
				{ joint: 'chest', outline: [ [ 0, .22 ], [ .07, .22 ], [ m.across, .16 ], [ m.bust, .06 ], [ .135, - .05 ], [ m.waist + .004, - .12 ], [ m.base, - .2 ], [ m.base, - .236 ], [ 0, - .236 ] ] }
			]
		} ),
		build( c, m ) {

			// As the film has her: light blue and white, so that she stands against the yellow. Schlemmer's plan of 1926 gives this
			// figure a grey bodice and rings of ochre and rose, which the yellow swallows.
			const blue = '#78a9ee', white = '#d6dce6', cloth = '#b7becd';
			c.dress( 'woman-2', { leotard: { colour: cloth, neck: .046, thick: .004, pure: true }, tights: { colour: '#e0d5d0' }, hood: { colour: '#33211b', hair: true }, slippers: '#8c7f9c', ribbons: '#cfc6d6' }, { skin: '#d9ab90', paint: { lips: '#a2574b' }, hide: p => p.arm > .1 || p.y > .98 && ( Math.abs( p.x ) > .06 ? p.y < 1.56 && ! ( p.head > .3 ) : p.y < 1.452 ) } );
			// The bodice: a hard shell cut straight down at the arms, narrow at the waist and flared below. A round breastplate
			// stands proud of it, blue, on a white yoke. Seen from behind it has the same colours.
			const half = profile( [ [ - .24, m.base - .012 ], [ - .2, .146 ], [ - .165, .128 ], [ - .124, m.waist ], [ - .056, .133 ], [ .006, .152 ], [ .064, m.bust ], [ .16, m.across ], [ .24, m.across ] ] );
			const shell = ( x, y, z ) => {

				const w = half( y ), d = ( Math.hypot( x / w, z / ( w * .8 ) ) - 1 ) * w * .8, yoke = .2 - Math.max( 0, Math.abs( x ) - .07 ) * .36 - z * z * 1.5;
				const plate = ( Math.hypot( x / .157, ( y - .06 ) / ( y > .06 ? .15 : .16 ), ( z - .01 ) / .142 ) - 1 ) * .142;
				const trunk = smoothMin( Math.max( d, - .235 - y ), plate, .0025 );
				return smoothMin( smoothMax( trunk, y - yoke, .009 ), Math.max( Math.hypot( x, z - .02 ) - .074, Math.abs( y - .2 ) - .024 ) - .002, .003 );

			};
			flatPicture( mesh( shell, [ - .19, - .24, - .16, .19, .235, .175 ], .004 ), M.varnished(), [ - .19, - .24, .38, .48 ], ( x, y ) => y < .06 || Math.hypot( x / .156, ( y - .06 ) / .137 ) < 1 ? blue : white, c, 'chest' );
			// Stuffed sleeves, that bend softly and narrow to the hand.
			const arm = profile( [ [ - .1, .054 ], [ 0, .057 ], [ .12, .059 ], [ .3, .056 ], [ .5, .049 ], [ .62, .049 ], [ .85, .038 ], [ .96, .0305 ], [ 1.02, .02 ] ] );
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'shoulder', side + 'elbow', side + 'wrist' ], { material: M.sleeve( cloth, { sheenColor: new Color( '#8d93a3' ) } ), start: - .1, end: 1.02, rings: 72, sides: 40, fillet: .1, dome: true, shape: s => { const r = domed( arm, s, - .1 ); return [ r, r * 1.04 ]; } } );
			// Closed mittens: a flat stuffed hand, the thumb laid against it.
			for ( const [ side, s ] of [ [ 'L', 1 ], [ 'R', - 1 ] ] ) {

				const wide = profile( [ [ - .2, .003 ], [ - .197, .012 ], [ - .19, .0195 ], [ - .176, .0275 ], [ - .15, .036 ], [ - .1, .041 ], [ - .06, .0385 ], [ - .02, .032 ], [ .006, .029 ], [ .022, .018 ], [ .03, .003 ] ] ), deep = profile( [ [ - .2, .002 ], [ - .195, .0065 ], [ - .18, .0105 ], [ - .15, .0135 ], [ - .09, .0175 ], [ - .04, .023 ], [ .006, .026 ], [ .022, .017 ], [ .03, .003 ] ] );
				const palm = ( x, y, z ) => { const w = wide( y ), d = deep( y ); return Math.max( ( ( Math.abs( x / w ) ** 2.5 + Math.abs( z / d ) ** 2.5 ) ** .4 - 1 ) * d, - .2 - y, y - .03 ); };
				const a = [ - s * .026, - .035, - .012 ], b = [ - s * .036, - .112, - .013 ], ab = b.map( ( v, i ) => v - a[ i ] ), long = ab.reduce( ( sum, v ) => sum + v * v, 0 );
				const thumb = ( x, y, z ) => { const p = [ x - a[ 0 ], y - a[ 1 ], z - a[ 2 ] ], t = MathUtils.clamp( ( p[ 0 ] * ab[ 0 ] + p[ 1 ] * ab[ 1 ] + p[ 2 ] * ab[ 2 ] ) / long, 0, 1 ); return Math.hypot( p[ 0 ] - ab[ 0 ] * t, p[ 1 ] - ab[ 1 ] * t, p[ 2 ] - ab[ 2 ] * t ) - .0145 + .003 * t; };
				c.on( side + 'wrist', new Mesh( mesh( ( x, y, z ) => smoothMin( palm( x, y, z ), thumb( x, y, z ), .016 ), [ - .065, - .21, - .04, .065, .04, .04 ], .003 ), M.cloth( cloth, { sheenColor: new Color( '#8d93a3' ) } ) ) );

			}
			c.ring( 'chest', .0735, .0028, M.painted( '#b5452f' ), [ 0, .225, .02 ] );
			// Small buttons down the seams at the sides.
			const dark = M.lacquer( '#3a3440' );
			for ( const s of [ - 1, 1 ] ) for ( const y of [ 0, - .053, - .115, - .168 ] ) c.ball( 'chest', .0042, dark, [ s * ( half( y ) + .0015 ), y, 0 ], 16 );
			// Its foot, a smooth band, stays with the skirt.
			c.turned( 'waist', [ [ m.base - .02, - .034 ], [ m.base - .003, - .039 ], [ m.base + .002, - .045, 1 ], [ m.base, - .082 ] ], M.varnished( '#8ab6f2' ), { scale: [ 1, 1, .84 ] } );
			// The skirt: a round bell, open below. Each ring runs from full blue to white and ends in a fine line; the
			// papier-mache steps down a little at every line.
			const inks = [ [ .10, '#7d5cc2' ], [ .185, '#6f5fd0' ], [ .24, '#4a6fe0' ], [ .31, '#6a9bee' ], [ .385, '#c6dcf6' ], [ .432, '#f3f4ee' ], [ .440, '#f6f4e2' ], [ .478, '#dfeaf6' ], [ .515, '#8fb8f2' ], [ .549, '#3f6fe0' ], [ .557, '#7fb0f4' ], [ .592, '#d8e7f6' ], [ .628, '#f6f6f0' ], [ .636, '#ffffff' ], [ m.skirt, '#eef1f0' ] ].map( ( [ r, colour ] ) => [ r, new Color( colour ) ] ), out = new Color();
			const lines = [ [ STEPS[ 0 ], .0042, new Color( '#ad9340' ) ], [ STEPS[ 1 ], .0036, new Color( '#2f4596' ) ], [ STEPS[ 2 ], .0036, new Color( '#7f8798' ) ], [ .677, .003, new Color( '#7f8798' ) ] ], rim = new Color( '#e8763a' );
			const paint = ( t, y, r ) => {

				if ( r > .681 ) return rim;
				for ( const [ at, wide, colour ] of lines ) if ( Math.abs( r - at ) < wide ) return colour;
				let i = 1;
				while ( i < inks.length - 1 && r > inks[ i ][ 0 ] ) i ++;
				return out.lerpColors( inks[ i - 1 ][ 1 ], inks[ i ][ 1 ], MathUtils.smoothstep( r, inks[ i - 1 ][ 0 ], inks[ i ][ 0 ] ) );

			};
			c.turned( 'waist', bell( m, true ), M.varnished(), { paint, sides: 192, detail: 8 } );
			c.turned( 'waist', bell( m ).reverse().map( ( [ r, y ] ) => [ Math.max( 0, r - .009 ), y - .012 ] ), M.painted( '#cfd3dc' ), { sides: 96 } );
			c.ring( 'waist', m.skirt - .002, .0095, M.varnished( '#e8763a' ), [ 0, - m.drop - .003, 0 ], { sides: 192 } );
			// The hat: a thick yellow roll that stands round the face, and a blue crown with a pale band and a bead, all on one axis.
			const hat = new Group(), roll = lying( m.brim - .037, .037, M.varnished( '#f8dc3e', { roughness: .3, clearcoat: .9, clearcoatRoughness: .12 } ) ), crown = M.varnished();
			roll.scale.y = .78;
			hat.add( roll );
			const dome = Array.from( { length: 29 }, ( _, i ) => { const a = i * Math.PI / 56; return [ .1 * Math.cos( a ) ** .82, .012 + .112 * Math.sin( a ) ]; } ), high = bands( [ [ .2, '#dbe8f8' ], [ 1, blue ] ], .06 );
			picture( crown, 1, 256, ( u, v ) => high( v ) );
			hat.add( mesh2( dome, crown ) );
			const bead = new Mesh( new SphereGeometry( .0165, 32, 24 ), M.varnished( '#d99a2e' ) );
			bead.position.y = .134;
			hat.add( bead );
			c.on( 'head', hat, 0, .112, - .008 ).rotation.x = - .4;

		}
	},

	taucher: {
		title: 'Diver', dance: 'Yellow 2', performer: 'man',
		// far: how large the features of the face are drawn, less than 1 for a close view that should look as through a long lens.
		// face: how far round the silver goes (radians). near: 1 for the height and the colours of the film's one close view.
		measure: { head: .26, far: 1, face: 1.05, near: 0, shoulder: .32, fringe: .37, count: 58, girth: .315, hem: .152, rings: 7 },
		// ahead: the cone hides the legs only if the ankles, not the balls of the feet, stand below the middle of it.
		figure: m => ( { proportions: { ...MAN, height: m.near ? 1.7 : 1.83, foot: .118 }, bodied: true, ahead: .055, hipShare: .3, limits: { bend: [ - 5, 14 ], lean: [ - 6, 6 ], stance: [ .02, .08 ], reach: [ 0, 0 ] } } ),
		build( c, m ) {

			const dark = M.cloth( '#17132a' ), R = m.head;
			diverHead( c, R, m );
			// Shoulders and trunk in one dark bell, then a cone of white hoops with dark cord between.
			c.turned( 'chest', [ [ .104, .3 ], [ .102, .2 ], [ .106, .165 ], [ .14, .145 ], [ m.shoulder * .68, .105 ], [ m.shoulder * .9, .062 ], [ m.shoulder, .02 ], [ m.shoulder * .97, - .02 ], [ m.shoulder * .92, - .2 ], [ m.shoulder * .95, - .45 ] ], dark );
			const hoops = new Group(), from = - .16, to = - .79, white = M.cloth( '#dcd5bf' ), cord = M.lacquer( '#231d2c' ), outline = [];
			for ( let i = 0; i <= m.rings; i ++ ) {

				const at = i / ( m.rings + 1 ), next = ( i + 1 ) / ( m.rings + 1 ), wide = t => m.girth + ( m.hem - m.girth ) * t ** 1.25;
				const y0 = from + ( to - from ) * at, y1 = from + ( to - from ) * next;
				outline.push( [ wide( at ) - .005, y0 - .006 ], [ wide( ( at + next ) / 2 ) + .002, ( y0 + y1 ) / 2 ], [ wide( next ) - .005, y1 + .006, 1 ] );
				if ( i < m.rings ) hoops.add( lying( wide( next ) - .002, .0095, cord, y1 ) );

			}
			c.on( 'hips', hoops );
			c.turned( 'hips', outline, white );
			// The seam down the front.
			c.on( 'hips', new Mesh( tubeAlong( [ [ 0, from, m.girth ], [ 0, ( from + to ) / 2, m.girth + ( m.hem - m.girth ) * .5 ** 1.25 + .002 ], [ 0, to, m.hem ] ], .0022 ), cord ) );
			c.turned( 'hips', [ [ m.hem - .012, to ], [ m.hem - .04, to + .012 ], [ .02, to + .02 ] ], dark );
			fringe( c, m );
			c.dress( 'man', { tights: { colour: '#141019' }, leotard: { colour: '#17132a' }, slippers: '#241d28' }, { headless: true, hide: p => p.y > .3 || p.arm > .1 } );

		}
	},

	zylinder: {
		title: 'Cylinder Man', dance: 'Yellow 3', performer: 'man',
		measure: { collar: .35, body: .175, peplum: .415, leg: .115, sleeve: .052, thick: .82, flat: .54 }, // the barrel is a little flat, the two cones are far narrower from the side
		figure: m => ( {
			proportions: { ...MAN, shoulder: .758, shoulders: .145, hips: .056 }, bodied: true, hipShare: .5,
			// The hard parts leave the elbows and quarter turns, and little else.
			limits: { bend: [ - 4, 6 ], lean: [ - 4, 4 ], twist: [ - 6, 6 ], Lur: [ 4, 46 ], Rur: [ 4, 46 ], stance: [ .05, .13 ] },
			colliders: [
				{ joint: 'chest', deep: m.thick, outline: [ [ 0, .16 ], [ m.body, .16 ], [ m.body, - .255 ], [ 0, - .255 ] ] },
				{ joint: 'hips', deep: m.flat, outline: [ [ 0, .03 ], [ m.body, .03 ], [ m.peplum, - .16 ], [ m.peplum, - .19 ], [ 0, - .19 ] ] }
			]
		} ),
		build( c, m ) {

			const white = () => M.painted( '#e6dcc4' ), shell = white();
			// Round where it meets the neck or the barrel, and more and more oval towards its edge.
			const oval = ( mesh, inner, outer, start ) => {

				const at = mesh.geometry.attributes.position;
				for ( let i = 0; i < at.count; i ++ ) at.setZ( i, at.getZ( i ) * MathUtils.lerp( start, m.flat, MathUtils.clamp( ( Math.hypot( at.getX( i ), at.getZ( i ) ) - inner ) / ( outer - inner ), 0, 1 ) ) );
				mesh.geometry.computeVertexNormals();

			};
			c.dress( 'man-2', { sleeves: { colour: '#e9dfc9' }, gloves: { colour: '#ecdcc2' }, hood: { colour: '#b5682f', cheeks: true, brow: .012 }, slippers: '#3f64a8' }, { skin: '#cf9a66', paint: { white: '#dba873', shade: '#8d5a34', lips: '#8f3f2c' }, hands: 'flat', hide: p => p.leg > .5 && p.y > .25 || ! p.head && p.y > .8 && ( Math.abs( p.x ) > .07 && p.y > 1.2 ? Math.abs( p.x ) < .3 : p.arm < .3 && p.y < 1.4 ) } );
			// The cap rises to a dotted ball.
			c.ball( 'head', .034, M.painted( '#bf3a24' ), [ 0, .204, .036 ] );
			c.ring( 'head', .0165, .005, M.painted( '#7d3b1e' ), [ 0, .178, .036 ], { sides: 32 } );
			// A wide flat cone round the neck.
			oval( c.turned( 'neck', [ [ .07, .05, 1 ], [ .078, .052 ], [ m.collar * .5, .018 ], [ m.collar * .8, - .062 ], [ m.collar, - .105, 1 ], [ m.collar - .002, - .111, 1 ], [ m.collar * .8, - .071 ], [ m.collar * .5, .008 ], [ .074, .04 ] ], shell, { sides: 128 } ), .07, m.collar, 1 );
			// The barrel, and the cone below it.
			const blue = M.lacquer( '#1f3fae', { roughness: .3 } );
			c.turned( 'chest', [ [ .1, .128 ], [ m.body - .006, .126 ], [ m.body, .118, 1 ], [ m.body, - .262, 1 ], [ .12, - .262 ] ], blue, { sides: 128, scale: [ 1, 1, m.thick ] } );
			// Thin dark lines run down it, thirteen in all.
			for ( let i = 0, line = M.lacquer( '#4a3550' ); i < 13; i ++ ) { const a = ( i + .5 ) / 13 * TAU, bar = new Mesh( new CylinderGeometry( .0013, .0013, .36, 8 ), line ); c.on( 'chest', bar, Math.sin( a ) * m.body, - .078, Math.cos( a ) * m.body * m.thick ); }
			oval( c.turned( 'hips', [ [ m.body - .008, .042, 1 ], [ m.body + .008, .028 ], [ m.peplum * .72, - .075 ], [ m.peplum, - .172, 1 ], [ m.peplum - .003, - .178, 1 ], [ m.peplum * .7, - .085 ], [ .15, .01 ] ], shell, { sides: 128 } ), m.body, m.peplum, m.thick );
			// Upper arms in hard shells that leave the elbow free.
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'shoulder', side + 'elbow' ], { material: M.sleeve( '#e6dcc4', {} ), start: .1, end: .95, rings: 30, sides: 48, shape: profile( [ [ 0, m.sleeve ], [ .5, m.sleeve * 1.02 ], [ 1, m.sleeve * 1.04 ] ] ) } );
			// Trousers like two long cones, stiff enough to hide the knee.
			const cone = profile( [ [ 0, m.leg * .96 ], [ .3, m.leg * .92 ], [ .6, m.leg * .78 ], [ 1, m.leg * .6 ] ] ), brown = M.sleeve( '#c07a34' ), hip = c.figure.size.hips - .003;
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'hip', side + 'ankle' ], { material: brown, start: .045, end: .94, rings: 44, sides: 44, fillet: .14, shape: ( s, a ) => { const r = cone( s ), inner = Math.cos( a ) * ( side === 'L' ? - 1 : 1 ) > 0; return [ inner ? Math.min( r, hip ) : r * 1.05, r * 1.06 ]; } } );

		}
	},

	kugelrock: {
		title: 'Ball Skirt', dance: 'Yellow 3', performer: 'woman',
		measure: { skirt: .335, high: .294, bodice: .17, waist: .138, dome: .056, sleeve: .062 },
		figure: m => ( {
			proportions: { ...WOMAN, height: 1.71, shoulders: .104, shoulder: .792 }, bodied: true, hipShare: .6,
			limits: { bend: [ - 4, 8 ], lean: [ - 5, 5 ], twist: [ - 8, 8 ], Lur: [ 8, 60 ], Rur: [ 8, 60 ] },
			colliders: [
				{ joint: 'hips', outline: [ [ 0, .13 ], [ .16, .115 ], [ .27, .03 ], [ m.skirt, - .1 ], [ m.skirt, - .24 ], [ m.skirt * .8, - .4 ], [ 0, - .46 ] ] },
				{ joint: 'chest', outline: [ [ 0, .17 ], [ .12, .16 ], [ m.bodice, .05 ], [ m.waist, - .14 ], [ 0, - .16 ] ] }
			]
		} ),
		build( c, m ) {

			// After the plan: a black cap with a bow on its tail, a black ribbon at the neck, red half balls down a cream bodice,
			// soft sleeves to the elbow, a skirt like a ball, red shoes.
			const cream = '#e8dfca', ink = M.cloth( '#1d1716' );
			const body = c.dress( 'woman-3', { leotard: { colour: cream, neck: .062, to: .1 }, tights: { colour: '#e2d8c6' }, hood: { colour: '#1d1716', hair: true }, slippers: '#b8371f' }, { skin: '#e3c8af', paint: { lips: '#a83a30' }, hands: 'soft', hide: p => p.arm < .3 && ! p.head && p.y > .85 && p.y < 1.2 } );
			bodice( body, { top: a => 1.345 + .02 * Math.cos( a * 2 ), low: 1.0, waist: .08, off: ( s, a ) => .005 + .012 * ramp( .2, 0, s ) + .0014 * Math.cos( a * 6 ), paint: ( a, s ) => [ s < .27 ? '#b8371f' : cream, .84 + .16 * Math.cos( a * 3 ) ** 2 ] } );
			for ( const [ turn, y, r ] of [ [ 0, 1.312, .037 ], [ - .7, 1.232, .039 ], [ 0, 1.222, .041 ], [ .7, 1.232, .039 ], [ 0, 1.134, .037 ] ] ) dome( body, { turn, y, radius: r, colour: '#c23a22', waist: .08 } );
			c.ring( 'neck', .061, .006, ink, [ 0, .052, .012 ], { sides: 64 } );
			// The cap sits aslant; its tail ends in a bow.
			const cap = new Group(), crown = new Mesh( new SphereGeometry( 1, 56, 40 ), ink );
			crown.scale.set( .1, .062, .112 );
			crown.position.set( 0, .02, - .004 );
			const roll = lying( .089, .012, ink );
			roll.scale.z = 1.1;
			cap.add( crown, roll, new Mesh( tubeAlong( [ [ 0, .03, - .1 ], [ 0, .028, - .135 ], [ 0, .0, - .165 ], [ .004, - .035, - .175 ] ], .0065, { segments: 40 } ), ink ) );
			for ( const side of [ 1, - 1 ] ) cap.add( new Mesh( tubeAlong( [ [ .004, - .035, - .175 ], [ side * .035, - .016, - .18 ], [ side * .05, - .034, - .184 ], [ side * .034, - .048, - .18 ], [ .004, - .035, - .175 ], [ side * .02, - .07, - .186 ], [ side * .03, - .092, - .19 ] ], .0045, { segments: 80 } ), ink ) );
			c.on( 'head', cap, 0, .142, .036 ).rotation.set( - .22, 0, .08 );
			// The skirt is a ball, a little flat above and below, gathered with the pencil's faint folds.
			c.turned( 'hips', Array.from( { length: 25 }, ( _, i ) => { const a = ( .065 + i / 24 * .845 ) * Math.PI; return [ m.skirt * Math.sin( a ) ** .74, - .165 + m.high * Math.cos( a ) ]; } ), M.painted( '#e3d0bf' ), { sides: 128, detail: 3 } );
			const full = profile( [ [ 0, .064 ], [ .3, .074 ], [ .65, .074 ], [ .9, .057 ], [ 1, .047 ] ] );
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'shoulder', side + 'elbow' ], { material: M.sleeve( cream ), start: - .22, end: .97, rings: 44, sides: 64, dome: true, shape: ( s, a ) => domed( full, s, - .22 ) * ( 1 + .02 * Math.cos( a * 12 ) * ramp( .55, .95, s ) ) } );

		}
	},

	kugelhaende: {
		title: 'Ball Hands', dance: 'Yellow 4', performer: 'man',
		measure: { ball: .22, head: .51, chest: .237, belt: .205, leg: .13 },
		figure: () => ( {
			proportions: { ...MAN, height: BALL_ARM.height, hips: .056, neck: .87, head: .9128, shoulder: BALL_ARM.shoulder, shoulders: BALL_ARM.shoulders, upperArm: BALL_ARM.upper, foreArm: BALL_ARM.fore }, bodied: true, hipShare: .5,
			// The hands are inside the great balls, and it is these that meet the chest.
			probes: [ [ 'wrist', 'wrist', 0, .229 ] ],
			colliders: [ { joint: 'chest', outline: [ [ 0, .31 ], [ .075, .31 ], [ .19, .235 ], [ .237, .14 ], [ .222, .05 ], [ .19, - .04 ], [ .145, - .11 ], [ .2, - .165 ], [ 0, - .165 ] ] }, { joint: 'hips', outline: [ [ 0, .1 ], [ .205, .1 ], [ .256, .055 ], [ .205, .01 ], [ 0, .01 ] ] } ],
			limits: { bend: [ - 18, 14 ], lean: [ - 8, 8 ], twist: [ - 30, 30 ], nod: [ - 8, 8 ], tilt: [ - 8, 8 ], look: [ - 75, 75 ], stance: [ .036, .07 ], plie: [ 0, .1 ] }
		} ),
		build( c, m ) {

			const red = '#c65a34', blue = '#2c4c9c';
			longMask( c, m.head );
			// The chest: a white ball sprinkled with red and blue, drawn in at the waist.
			const spots = speckles();
			c.turned( 'chest', [ [ .07, .305 ], [ .13, .284 ], [ m.chest * .81, .232 ], [ m.chest, .14 ], [ m.chest * .935, .05 ], [ m.chest * .8, - .04 ], [ .145, - .108 ], [ .152, - .138 ], [ .2, - .165 ] ], M.painted(), {
				detail: 60, sides: 420, paint: ( t, y, r, a ) => spots( a, y, r )
			} );
			c.turned( 'chest', [ [ .04, .352 ], [ .052, .347 ], [ .056, .29 ] ], M.cloth( '#e8ddc4' ) );
			c.ring( 'hips', m.belt, .051, M.painted( '#cf7a2a' ), [ 0, .055, 0 ], { flat: .84 } );
			c.turned( 'hips', [ [ .14, .1 ], [ .19, .05 ], [ .17, - .01 ], [ .1, - .075 ], [ .0, - .1 ] ], M.painted( '#cf7a2a' ) );
			// The legs: two halves of one stiff cone, nearly as deep as they are wide together.
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'hip', side + 'ankle' ], {
				material: M.sleeve( '#e4dcc8' ), rings: 40, sides: 44, start: - .02, end: .97,
				shape: ( s, a ) => { const t = Math.min( 1, Math.max( 0, s ) ), inner = Math.cos( a ) * ( side === 'L' ? 1 : - 1 ) < 0; return [ inner ? .093 - .049 * t : m.leg * 1.12 - .088 * t, m.leg * 1.44 - .122 * t ]; }
			} );
			c.dress( 'man', { sleeves: { colour: '#eadfc9', from: -1 }, tights: { colour: '#e4dcc8' }, slippers: '#d9ccb2' }, { headless: true, hands: 'fist', hide: p => p.leg > .5 && p.y > .25 || p.neck > .3 || p.arm < .3 && ! p.head && p.neck < .3 && p.y > .8 && p.y < 1.36 } );
			// A great ball for each hand, with three smaller ones growing out of it, each half sunk in the one before.
			for ( const [ side, own, other ] of [ [ 'R', red, blue ], [ 'L', blue, red ] ] ) {

				const g = new Group(), s = side === 'L' ? 1 : - 1;
				const add = ( r, colour, d ) => { const b = new Mesh( new SphereGeometry( r, 64, 48 ), M.painted( colour ) ); b.position.set( 0, - d, 0 ); g.add( b ); };
				add( m.ball, own, 0 );
				add( .064, other, .19 );
				add( .032, own, .262 );
				add( .017, other, .299 );
				g.userData.side = s;
				c.on( side + 'wrist', g, 0, 0, 0 );

			}

		}
	},

	harlekin: {
		title: 'Patchwork Dancer', dance: 'Yellow 5', performer: 'man',
		measure: { thigh: .152, calf: .108, upper: .108, fore: .085 },
		figure: () => ( {
			proportions: { ...MAN, height: 1.74, hips: .064, shoulders: .116, shoulder: .8, neck: .845 }, bodied: true, hipShare: .4,
			probes: [ ...HANDS, [ 'elbow', 'wrist', .45, .082 ], [ 'elbow', 'wrist', 0, .07 ] ],
			limits: { bend: [ - 6, 10 ], stance: [ .055, .3 ], twist: [ - 14, 14 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .15 ], [ .1, .14 ], [ .17, .04 ], [ .15, - .14 ], [ 0, - .16 ] ] }, { joint: 'hips', outline: [ [ 0, .1 ], [ .16, .09 ], [ .262, - .03 ], [ .264, - .16 ], [ 0, - .2 ] ] } ]
		} ),
		build( c, m ) {

			const cream = '#ece2c8', beige = '#dfa483', terra = '#bf4a2a', olive = '#c9854a', lilac = '#3f5f9e', plum = '#2f4a86', moss = '#5a78ab', pink = '#d58a6c', pale = '#eee5d0', wine = '#b23c26', slate = '#3a5a9a', teal = '#e6dac0';
			const body = c.dress( 'man-3', { leotard: { colour: [ '#ece2c8', '#bf4a2a' ], neck: .07 }, gloves: { colour: '#d9bd3c' }, hood: { colour: '#33528f', cheeks: true }, slippers: [ '#3f5f9e', '#bf4a2a' ] }, { skin: '#d2ab90', paint: { white: '#e9dfcf' }, hands: 'flat', hide: p => p.arm > .5 && Math.abs( p.x ) < .47 || p.leg > .5 && p.y > .16 || p.arm < .3 && ! p.head && p.neck < .3 && p.y > .8 && p.y < 1.26 } );
			// A jester's cap: two horns that curl outwards, one blue, one orange, each with its bell.
			for ( const [ s, colour ] of [ [ - 1, '#3f5f9e' ], [ 1, '#cc6a2e' ] ] ) {

				const coil = [ [ .02, .15, .05 ], [ .045, .2, .043 ], [ .088, .232, .034 ], [ .132, .226, .026 ], [ .152, .19, .019 ], [ .136, .163, .013 ] ];
				const horn = join( .014, ellipsoid( 0, .118, .036, .098, .068, .11 ), ...coil.slice( 1 ).map( ( [ x, y, r ], i ) => bar( [ coil[ i ][ 0 ], coil[ i ][ 1 ], .03 ], [ x, y, .03 ], coil[ i ][ 2 ], r ) ) );
				const half = mesh( carve( .004, horn, ellipsoid( 0, .03, .1, .077, .108, .125 ), x => x - .0005 ), [ - .01, .03, - .1, .19, .3, .17 ], .0038 );
				if ( s < 0 ) { half.scale( - 1, 1, 1 ); const { index } = half; for ( let i = 0; index && i < index.count; i += 3 ) { const a = index.getX( i ); index.setX( i, index.getX( i + 1 ) ); index.setX( i + 1, a ); } half.computeVertexNormals(); }
				c.on( 'head', new Mesh( half, M.cloth( colour ) ) );
				c.ball( 'head', .015, M.painted( '#d9bd3c' ), [ s * .127, .152, .03 ], 28 );

			}
			// The breast is a heart, red and white.
			bodice( body, { top: a => { const f = Math.min( 1, Math.abs( a ) / 1.5 ); return 1.33 + .05 * Math.sin( Math.PI * Math.min( 1, f * 1.25 ) ) - .05 * ramp( .8, 1, f ); }, low: a => 1.02 + .05 * ramp( .2, 1.4, Math.abs( a ) ), off: ( s, a ) => .01 + .032 * Math.sin( Math.PI * Math.min( 1, s * 1.02 ) ) ** .8 * ( 1 - .5 * Math.exp( - (( a / .13 ) ** 2) ) ) * ( .45 + .55 * ramp( - .4, .5, Math.cos( a ) ) ), thick: .012, across: 220, paint: ( a, s ) => [ a > 0 ? cream : terra, .62 + .38 * Math.min( 1, Math.abs( Math.sin( a ) ) * 3.2 ) * ( .7 + .3 * Math.sin( Math.PI * s ) ) ] } );
			patchwork( c, [ 'neck', 'chest', 'waist', 'hips', 'crotch' ], {
				start: .44, end: 1, rings: 60, sides: 96, fillet: .07, long: .55, deep: .055,
				shape: across( [ [ 0, .054, .056 ], [ .03, .078, .068 ], [ .07, .142, .086 ], [ .12, .186, .106 ], [ .22, .196, .126, .006 ], [ .36, .15, .12, .012 ], [ .5, .13, .112, .012 ], [ .62, .146, .118, .008 ], [ .78, .134, .128, .006 ], [ .9, .09, .105, .004 ], [ 1, .02, .05 ] ] ),
				parts: [ { to: 2, colours: [ olive, terra, pale, moss, cream, moss, plum, cream, plum, beige ], seams: [
					[ [ 0, 4 ], [ .5, 20 ], [ 1, 60 ] ], [ [ 0, 40 ], [ .5, 50 ], [ .85, 72 ], [ 1, 84 ] ], [ [ 0, 90 ], [ 1, 90 ] ], [ [ 0, 134 ], [ .5, 126 ], [ .85, 108 ], [ 1, 98 ] ], [ [ 0, 164 ], [ .5, 152 ], [ 1, 125 ] ], [ [ 0, 208 ], [ .5, 216 ], [ 1, 252 ] ], [ [ 0, 240 ], [ .5, 248 ], [ 1, 264 ] ], [ [ 0, 266 ], [ 1, 268 ] ], [ [ 0, 280 ], [ .5, 276 ], [ 1, 273 ] ], [ [ 0, 322 ], [ .5, 304 ], [ 1, 280 ] ] ] } ]
			} );
			const { size } = c.figure, leg = size.thigh + size.shin, arm = size.upperArm + size.foreArm, tight = size.hips - .003;
			const thick = profile( [ [ 0, .124 ], [ .1, .146 ], [ .2, m.thigh ], [ .32, .134 ], [ .42, .096 ], [ .485, .056 ], [ .5, .058 ], [ .53, .092 ], [ .58, m.calf ], [ .68, .092 ], [ .82, .066 ], [ .95, .046 ], [ 1, .043 ] ] );
			const thigh = { R: { colours: [ terra, olive, beige, plum, cream ], spot: lilac }, L: { colours: [ pale, lilac, beige, moss, cream ], spot: terra } };
			const calf = { R: [ plum, terra, olive, lilac ], L: [ terra, plum, lilac, olive ] };
			for ( const side of [ 'L', 'R' ] ) patchwork( c, [ side + 'hip', side + 'knee', side + 'ankle' ], {
				side, tight, long: leg, start: - .1, end: .985, shape: thick, fillet: .12, rings: 92,
				parts: [
					{ to: .493, colours: thigh[ side ].colours, spots: [ { s: .03, at: 14, radius: .075, colour: thigh[ side ].spot } ], seams: [ [ [ 0, 30 ], [ .22, 34 ], [ .5, 56 ] ], [ [ 0, 92 ], [ .22, 112 ], [ .5, 104 ] ], [ [ 0, 150 ], [ .25, 160 ], [ .5, 136 ] ], [ [ 0, 226 ], [ .5, 238 ] ], [ [ 0, 292 ], [ .5, 304 ] ] ] },
					{ to: 2, colours: calf[ side ], seams: [ [ [ .5, 66 ], [ .75, 84 ], [ 1, 70 ] ], [ [ .5, 172 ], [ 1, 160 ] ], [ [ .5, 236 ], [ 1, 250 ] ], [ [ .5, 308 ], [ 1, 320 ] ] ] }
				]
			} );
			const sleeve = profile( [ [ 0, m.upper ], [ .16, m.upper * 1.02 ], [ .34, m.upper * .92 ], [ .46, .058 ], [ .52, .054 ], [ .58, .068 ], [ .68, m.fore ], [ .8, .062 ], [ .92, .04 ], [ 1, .029 ] ] );
			const upper = { R: [ wine, olive, cream, wine ], L: [ slate, moss, olive, slate ] }, fore = { R: [ teal, pale, cream ], L: [ lilac, pink, terra ] };
			for ( const side of [ 'L', 'R' ] ) patchwork( c, [ side + 'shoulder', side + 'elbow', side + 'wrist' ], {
				side, long: arm, start: - .15, end: .99, shape: sleeve, fillet: .07, rings: 84, sides: 60, deep: .13,
				parts: [
					{ to: .497, colours: upper[ side ], seams: [ [ [ 0, 12 ], [ .5, 40 ] ], [ [ 0, 84 ], [ .5, 92 ] ], [ [ 0, 160 ], [ .5, 170 ] ], [ [ 0, 285 ], [ .5, 262 ] ] ] },
					{ to: 2, colours: fore[ side ], seams: [ [ [ .5, 16 ], [ 1, 24 ] ], [ [ .5, 128 ], [ 1, 120 ] ], [ [ .5, 268 ], [ 1, 256 ] ] ] }
				]
			} );

		}
	},

	// ----- Rose -------------------------------------------------------------

	faltenrock: white,

	faecher: {
		title: 'Dancer in Green', dance: 'Rose 2', performer: 'woman',
		measure: { skirt: .58, low: - .15, open: 33, folds: 5, bonnet: .212 },
		figure: m => ( {
			proportions: { ...WOMAN, foot: .094 }, bodied: true, hipShare: .85,
			limits: { bend: [ - 4, 30 ], lean: [ - 6, 6 ], twist: [ - 14, 14 ] },
			colliders: [
				{ joint: 'hips', tilt: [ m.open, 0 ], at: m.low * Math.cos( m.open / 180 * Math.PI ) + m.skirt * Math.sin( m.open / 180 * Math.PI ), outline: [ [ 0, .018 ], [ m.skirt, .018 ], [ m.skirt, - .14 ], [ 0, - .14 ] ] },
				{ joint: 'chest', outline: [ [ 0, .16 ], [ .12, .15 ], [ .15, .05 ], [ .115, - .14 ], [ 0, - .16 ] ] }
			]
		} ),
		build( c, m ) {

			// Stiff paper lets some of the light through.
			const paper = M.cloth( '#bfe8a6', { roughness: .7, emissive: '#8fbf7a', emissiveIntensity: .16 } ), sand = '#dcc79c';
			const body = c.dress( 'woman-4', { tights: { colour: sand }, hood: { colour: '#cfdcaa', hair: true }, slippers: '#d8c294' }, { skin: '#e8d4b4', paint: { white: '#efe9d8', lips: '#a4604c' }, hands: 'soft', hide: p => p.arm < .3 && ! p.head && p.neck < .3 && p.y > 1.0 && p.y < 1.28 } );
			// Long folded points stand out from the back of the head like the rays of a star.
			starburst( c, { reach: .2, points: 34 }, paper );
			// The bodice is sewn all over with little round scales.
			const rows = 15, round = 52, scale = ( s, a ) => { let best = 0; const v = s * rows; for ( const j of [ Math.floor( v ), Math.floor( v ) + 1 ] ) { const u = ( a / TAU + 1 ) * round + ( j % 2 ) * .5, d = Math.hypot( ( u - Math.round( u ) ) * 1.02, ( v - j ) * .8 ); best = Math.max( best, 1 - d / .6 ); } return Math.max( 0, best ); };
			bodice( body, { top: a => 1.362 - .012 * Math.cos( a * 2 ) - .03 * ramp( 1.8, 2.8, Math.abs( a ) ), low: .985, waist: .1, across: 520, along: 210, off: ( s, a ) => .005 + .0065 * Math.min( 1, scale( s, a ) * 1.7 ) ** .5, paint: ( a, s ) => { const k = scale( s, a ); return [ '#cfe07c', k < .1 ? .3 : .68 + .32 * Math.min( 1, k * 1.5 ) ]; } } );
			fanSkirt( c, 'hips', { radius: m.skirt, low: m.low, open: m.open, folds: m.folds }, paper, M.cloth( '#aed79a', { emissive: '#8fbf7a', emissiveIntensity: .12 } ) );

		}
	},

	gruener: {
		title: 'Man in Green', dance: 'Rose 2', performer: 'man',
		measure: { shoulder: .11, fore: .084, thigh: .14, calf: .1 },
		figure: () => ( {
			proportions: { ...MAN, height: 1.72, hips: .062, shoulders: .13, shoulder: .79 }, bodied: true, hipShare: .4,
			probes: [ ...HANDS, [ 'elbow', 'wrist', .45, .082 ], [ 'elbow', 'wrist', 0, .07 ] ],
			limits: { bend: [ - 6, 22 ], stance: [ .055, .3 ], twist: [ - 14, 14 ], Lur: [ 20, 110 ], Rur: [ 20, 110 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .16 ], [ .12, .15 ], [ .2, .05 ], [ .17, - .14 ], [ 0, - .18 ] ] }, { joint: 'hips', outline: [ [ 0, .1 ], [ .15, .1 ], [ .23, 0 ], [ .235, - .16 ], [ 0, - .2 ] ] } ]
		} ),
		build( c, m ) {

			// The plan of 1926 leaves the suit without colour; the green and the violet grey are the film's.
			const pale = '#a9cc92', dark = '#5d5568', light = '#c6dfa6';
			const body = c.dress( 'man-4', { leotard: { colour: '#a6c690', neck: .06 }, gloves: { colour: '#d6d8b0' }, hood: { colour: '#a6c690', cheeks: true, neck: true }, slippers: '#c4d2a4' }, { skin: '#e2cdae', paint: { white: '#ece6d2', lips: '#a47a68' }, hands: 'soft', hide: p => p.arm > .5 && Math.abs( p.x ) < .47 || p.leg > .5 && p.y > .16 || p.arm < .3 && ! p.head && p.neck < .3 && p.y > .8 && p.y < 1.26 } );
			// The turban curls over the brow like a snail's shell; a disc covers each ear.
			const coil = [ [ .165, .0, .078 ], [ .205, - .012, .07 ], [ .25, .0, .06 ], [ .285, .035, .049 ], [ .288, .08, .039 ], [ .262, .108, .03 ], [ .234, .096, .021 ], [ .234, .076, .013 ] ];
			const turban = join( .016, ellipsoid( 0, .125, .03, .1, .078, .114 ), ...coil.slice( 1 ).map( ( [ y, z, r ], i ) => bar( [ 0, coil[ i ][ 0 ], coil[ i ][ 1 ] ], [ 0, y, z ], coil[ i ][ 2 ], r ) ) );
			c.on( 'head', new Mesh( mesh( carve( .006, turban, ellipsoid( 0, .035, .1, .078, .108, .125 ) ), [ - .13, .02, - .13, .13, .37, .18 ], .004 ), M.cloth( light ) ) );
			for ( const s of [ - 1, 1 ] ) { const ear = c.turned( 'head', [ [ 0, .02 ], [ .016, .0185 ], [ .026, .012 ], [ .031, .009 ], [ .036, .012 ], [ .04, .008 ], [ .041, 0 ] ], M.painted( '#a8b394' ), { at: [ s * .076, .045, .03 ], sides: 48 } ); ear.rotation.z = - s * Math.PI / 2; }
			// Two broad leaves cross over the breast like a wrap, two lie over the shoulder blades.
			for ( const s of [ - 1, 1 ] ) {

				pad( body, { top: 1.395, low: 1.0, turn: v => s * ( .82 - .62 * v ), wide: v => .66 * Math.sin( Math.PI * v ** .72 ) ** .75 * ( 1 - .35 * v ), puff: .034, off: s > 0 ? .006 : .01, colour: s > 0 ? pale : light } );
				pad( body, { top: 1.385, low: 1.0, turn: v => s * ( 2.3 + .5 * v ), wide: v => .62 * Math.sin( Math.PI * v ** .72 ) ** .75, puff: .024, colour: s > 0 ? light : pale } );

			}
			patchwork( c, [ 'neck', 'chest', 'waist', 'hips', 'crotch' ], {
				start: .44, end: 1, rings: 60, sides: 96, fillet: .07, long: .55, deep: .06, seam: '#3f3d44',
				shape: across( [ [ 0, .056, .058 ], [ .04, .082, .07 ], [ .08, .142, .092 ], [ .13, .195, .12, .008 ], [ .22, .214, .152, .018 ], [ .36, .15, .125, .02 ], [ .5, .13, .115, .014 ], [ .62, .148, .118, .008 ], [ .78, .136, .12, .004 ], [ .9, .09, .106, .004 ], [ 1, .02, .05 ] ] ),
				parts: [ { to: 2, colours: [ dark, pale, dark, pale, dark, pale ], seams: [
					[ [ 0, 0 ], [ .4, 8 ], [ .7, 40 ], [ 1, 66 ] ], [ [ 0, 1 ], [ .3, 14 ], [ .55, 48 ], [ .8, 80 ], [ 1, 88 ] ], [ [ 0, 179 ], [ .3, 166 ], [ .55, 132 ], [ .8, 100 ], [ 1, 92 ] ], [ [ 0, 180 ], [ .4, 172 ], [ .7, 140 ], [ 1, 114 ] ], [ [ 0, 262 ], [ .5, 240 ], [ 1, 264 ] ], [ [ 0, 278 ], [ .5, 300 ], [ 1, 276 ] ] ] } ]
			} );
			const { size } = c.figure, leg = size.thigh + size.shin, arm = size.upperArm + size.foreArm, tight = size.hips - .003;
			const thick = profile( [ [ 0, .115 ], [ .1, m.thigh ], [ .22, .126 ], [ .34, .108 ], [ .44, .083 ], [ .49, .07 ], [ .53, .083 ], [ .6, m.calf ], [ .72, .084 ], [ .86, .06 ], [ .95, .048 ], [ 1, .046 ] ] );
			for ( const side of [ 'L', 'R' ] ) patchwork( c, [ side + 'hip', side + 'knee', side + 'ankle' ], {
				side, tight, long: leg, start: - .1, end: .985, shape: thick, fillet: .12, rings: 92, seam: '#3f3d44',
				parts: [
					{ to: .5, colours: [ pale, dark, pale ], seams: [ [ [ 0, 60 ], [ .16, 40 ], [ .3, 8 ], [ .5, 4 ] ], [ [ 0, 178 ], [ .16, 150 ], [ .3, 104 ], [ .5, 60 ] ], [ [ 0, 214 ], [ .5, 200 ] ] ] },
					{ to: 2, colours: [ dark, pale, dark ], spots: [ { s: .565, at: 96, radius: .056, colour: light } ], seams: [ [ [ .5, 20 ], [ 1, 30 ] ], [ [ .5, 176 ], [ .75, 150 ], [ 1, 120 ] ], [ [ .5, 268 ], [ 1, 280 ] ] ] }
				]
			} );
			const sleeve = profile( [ [ 0, m.shoulder ], [ .14, m.shoulder * 1.02 ], [ .3, .086 ], [ .43, .06 ], [ .5, .055 ], [ .57, .07 ], [ .68, m.fore ], [ .8, .064 ], [ .92, .042 ], [ 1, .034 ] ] );
			for ( const side of [ 'L', 'R' ] ) patchwork( c, [ side + 'shoulder', side + 'elbow', side + 'wrist' ], {
				side, long: arm, start: - .17, end: .99, shape: sleeve, fillet: .07, rings: 84, sides: 60, deep: .1, seam: '#3f3d44',
				parts: [
					{ to: .497, colours: [ light, pale, dark, pale ], seams: [ [ [ 0, 40 ], [ .5, 60 ] ], [ [ 0, 130 ], [ .5, 116 ] ], [ [ 0, 206 ], [ .5, 170 ] ], [ [ 0, 236 ], [ .5, 252 ] ] ] },
					{ to: 2, colours: [ pale, dark, light ], seams: [ [ [ .5, 6 ], [ 1, 30 ] ], [ [ .5, 118 ], [ 1, 150 ] ], [ [ .5, 214 ], [ 1, 230 ] ] ] }
				]
			} );

		}
	},

	becken: {
		title: 'Dancer with Cymbals', dance: 'Rose 3', performer: 'man',
		measure: { sleeve: .112, trouser: .124, tutu: .3, cymbal: .205, held: true },
		figure: () => ( {
			proportions: MAN, bodied: true, hipShare: .3, limits: { bend: [ - 12, 20 ] },
			colliders: [ { joint: 'hips', outline: [ [ 0, .13 ], [ .17, .12 ], [ .31, .03 ], [ .31, - .03 ], [ 0, - .07 ] ] }, { joint: 'chest', outline: [ [ 0, .16 ], [ .13, .15 ], [ .17, .05 ], [ .15, - .16 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			const mint = '#e2d8bf', soft = M.sleeve( mint );
			const body = c.dress( 'man-5', { leotard: { colour: '#3f63aa', neck: .062 }, hood: { colour: '#1a1614', hair: true }, slippers: [ '#3f63aa', '#c0402a' ] }, { skin: '#dcbda4', paint: {}, hands: m.held ? 'fist' : 'soft', hide: p => p.arm > .5 && Math.abs( p.x ) < .47 || p.leg > .5 && p.y > .16 || p.arm < .3 && ! p.head && p.neck < .3 && p.y > .8 && p.y < 1.28 } );
			// A flat black hat, stacked with rings that end in a red knob.
			const cap = new Group(), felt = M.cloth( '#1a1614' );
			cap.add( mesh2( [ [ .086, - .02 ], [ .11, - .018 ], [ .146, - .008 ], [ .165, .01 ], [ .166, .026 ], [ .15, .042 ], [ .12, .05 ], [ .07, .053 ], [ 0, .054 ] ], felt ) );
			[ [ .058, .0165, '#3f63aa', .062 ], [ .064, .0165, '#d9b43a', .092 ], [ .045, .015, '#c8502c', .12 ], [ .03, .013, '#e6dcc2', .144 ] ].forEach( ( [ r, t, colour, y ] ) => { const disc = lying( r, t, M.cloth( colour ), y ), fill = new Mesh( new CylinderGeometry( r, r, t * 1.2, 48 ), M.cloth( colour ) ); fill.position.y = y; cap.add( disc, fill ); } );
			const knob = new Mesh( new SphereGeometry( .02, 32, 24 ), M.painted( '#c23a26' ) );
			knob.position.y = .172;
			cap.add( knob );
			cap.rotation.x = - .1;
			c.on( 'head', cap, 0, .142, .036 );
			// The trunk is a spindle of padded rings.
			const stripes = [ '#3f63aa', '#e6dcc2', '#c8502c', '#e6dcc2', '#d9b43a', '#d0702c', '#3f63aa', '#d9b43a', '#c8502c' ], n = stripes.length;
			bodice( body, { top: 1.415, low: 1.0, along: 180, thick: .012, off: s => .004 + .026 * Math.sin( Math.PI * Math.min( 1, .12 + s * .8 ) ) + .012 * Math.sqrt( Math.max( 0, 1 - ( 2 * ( ( s * n ) % 1 ) - 1 ) ** 2 ) ), paint: ( a, s ) => { const k = ( s * n ) % 1; return [ stripes[ Math.min( n - 1, Math.floor( s * n ) ) ], .4 + .6 * Math.max( 0, 1 - ( 2 * k - 1 ) ** 2 ) ** .5 ]; } } );
			// The black ring round the hips.
			c.turned( 'hips', [ [ .1, .135 ], [ .15, .13 ], [ .225, .105 ], [ m.tutu * .95, .05 ], [ m.tutu, .01 ], [ m.tutu * .96, - .032 ], [ .24, - .058 ], [ .08, - .066 ] ], M.cloth( '#1b1718' ) );
			puffed( c, soft, m );
			if ( m.held ) c.cymbals = [ 'L', 'R' ].map( side => {

				const plate = new Mesh( new SphereGeometry( 1, 4, 4 ), null );
				plate.geometry = c.turned( side + 'wrist', [ [ 0, .052 ], [ .028, .049 ], [ .062, .026 ], [ .085, .012 ], [ m.cymbal, 0, 1 ], [ m.cymbal, - .006, 1 ], [ .085, .005 ], [ .02, .03 ], [ 0, .03 ] ], M.metal( '#cfc6a8' ), { sides: 96 } ).geometry;
				const hand = c.figure.joints[ side + 'wrist' ], own = hand.children.at( - 1 ), s = side === 'L' ? 1 : - 1;
				// Held by its boss, flat against the fist: the plate faces the palm.
				own.rotation.set( - Math.PI / 2, 0, 0 );
				own.position.set( 0, - .085, - .075 );
				own.userData.side = s;
				return own;

			} );

		}
	},

	keulen: {
		title: 'Dancer with Clubs', dance: 'Rose 3', performer: 'man',
		measure: { sleeve: .122, trouser: .112, belt: .19, vest: .155, held: true },
		figure: () => ( {
			proportions: MAN, bodied: true, hipShare: .4, limits: { bend: [ - 8, 14 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .17 ], [ .11, .16 ], [ .165, .06 ], [ .175, - .1 ], [ .19, - .21 ], [ 0, - .21 ] ] }, { joint: 'hips', outline: [ [ 0, .13 ], [ .2, .13 ], [ .245, .07 ], [ .2, 0 ], [ 0, 0 ] ] } ]
		} ),
		build( c, m ) {

			const body = c.dress( 'man-6', { leotard: { colour: '#1d1817', neck: .062 }, hood: { colour: '#1a1614', cheeks: true, brow: .02 }, slippers: [ '#3f63aa', '#c0402a' ] }, { skin: '#dcbda4', paint: { lips: '#93564c' }, hands: m.held ? 'fist' : 'soft', hide: p => p.arm > .5 && Math.abs( p.x ) < .47 || p.leg > .5 && p.y > .16 || p.arm < .3 && ! p.head && p.neck < .3 && p.y > .8 && p.y < 1.28 } );
			// A tall cone of stuffed cloth.
			c.turned( 'head', [ [ .09, .115 ], [ .101, .117 ], [ .106, .128 ], [ .102, .165 ], [ .089, .23 ], [ .066, .31 ], [ .038, .37 ], [ .016, .392 ], [ 0, .396 ] ], M.cloth( '#e3d8bd' ), { at: [ 0, 0, .036 ], scale: [ 1, 1, 1.08 ] } ).rotation.x = - .06;
			// A black breastplate, narrow above and broad below.
			bodice( body, { top: a => 1.385 - .012 * Math.cos( a * 2 ), low: 1.03, thick: .006, off: s => .058 * ( 1 - s ) ** .9 + .006, paint: a => [ '#231d1c', .8 + .2 * Math.cos( a ) ** 2 ] } );
			c.ring( 'hips', m.belt, .058, M.cloth( '#dfe0cc' ), [ 0, .068, 0 ], { flat: .92 } );
			c.turned( 'hips', [ [ .19, .06 ], [ .185, 0 ], [ .15, - .07 ], [ .06, - .11 ], [ 0, - .115 ] ], M.cloth( '#d3c7ab' ) );
			const colours = [ '#4a6cab', '#e6dcc2', '#c8502c', '#d9b43a', '#e6dcc2', '#d0702c', '#4a6cab', '#e6dcc2', '#b8856a' ];
			sausage( c, [ 'shoulder', 'elbow', 'wrist' ], { rows: 14, colours, start: - .15, end: .97, tube: .3, shape: profile( [ [ - .15, 0 ], [ - .125, m.sleeve * .55 ], [ - .07, m.sleeve * .88 ], [ .04, m.sleeve ], [ .3, m.sleeve * 1.02 ], [ .55, m.sleeve * .88 ], [ .8, m.sleeve * .66 ], [ 1, m.sleeve * .45 ] ] ) } );
			sausage( c, [ 'hip', 'knee', 'ankle' ], { rows: 21, colours, start: .0, end: .97, tube: .2, shape: profile( [ [ 0, m.trouser * 1.02 ], [ .2, m.trouser ], [ .5, m.trouser * .8 ], [ .8, m.trouser * .66 ], [ 1, m.trouser * .5 ] ] ) } );
			const orange = M.lacquer( '#dd4a1c' );
			for ( const side of m.held ? [ 'L', 'R' ] : [] ) {

				const club = new Group();
				const stick = new Mesh( new CylinderGeometry( .0165, .0095, .5, 24 ), orange );
				club.add( stick );
				for ( const [ r, y ] of [ [ .041, .275 ], [ .0195, - .258 ] ] ) { const b = new Mesh( new SphereGeometry( r, 32, 24 ), orange ); b.position.y = y; club.add( b ); }
				const ferrule = new Mesh( new CylinderGeometry( .025, .02, .03, 24 ), orange );
				ferrule.position.y = .235;
				club.add( ferrule );
				// Through the fist, across the palm.
				const held = c.on( side + 'wrist', club, 0, - .085, - .026 ), s = side === 'L' ? 1 : - 1;
				held.rotation.set( 0, 0, s * ( Math.PI / 2 + .3 ) );
				held.position.x = - s * .1;

			}

		}
	},

	kugelkleid: {
		title: 'Ball Dress', dance: 'Rose 3', performer: 'woman',
		measure: { skirt: .44, drop: .36, balls: .092, sleeve: .05 },
		figure: m => ( {
			proportions: WOMAN, bodied: true, hipShare: .4, limits: { bend: [ - 8, 25 ] },
			colliders: [ { joint: 'hips', outline: [ [ 0, .13 ], [ .15, .13 ], [ .29, .08 ], [ .43, - .08 ], [ .545, - .25 ], [ .545, - .3 ], [ 0, - .3 ] ] }, { joint: 'chest', outline: [ [ 0, .17 ], [ .12, .16 ], [ .15, .05 ], [ .115, - .14 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

						c.dress( 'woman-5', { leotard: { colour: '#cc5a34', neck: .112 }, tights: { colour: '#e2d5bd' }, hood: { colour: '#5a3524', hair: true }, slippers: [ '#3f63aa', '#c0402a' ] }, { skin: '#e0c4ae', paint: {}, hands: 'soft', hide: p => p.arm < .3 && ! p.head && p.neck < .3 && p.y > .9 && p.y < 1.0 } );
			// The skirt is a white cone that carries three rows of balls.
			c.turned( 'hips', [ [ .115, .135 ], [ .16, .1 ], [ m.skirt * .62, - .08 ], [ m.skirt * .97, - m.drop + .04 ], [ m.skirt, - m.drop, 1 ], [ m.skirt - .012, - m.drop ], [ m.skirt * .6, - .09 ], [ .14, .08 ] ], M.cloth( '#e4ddca' ) );
			const paints = { r: '#cc5030', b: '#7791b8', u: '#3a5a9c', y: '#d4bb34' }, sets = {}, base = new Object3D();
			[ [ 7, .195, .055, 'rbybrbu' ], [ 11, .335, - .095, 'burbrubryub' ], [ 14, .452, - .26, 'ybryburybryubr' ] ].forEach( ( [ n, r, y, order ], row ) => {

				for ( let i = 0; i < n; i ++ ) {

					const a = ( i + row * .5 ) / n * TAU;
					base.position.set( Math.sin( a ) * r, y, Math.cos( a ) * r );
					base.scale.setScalar( m.balls * ( .9 + row * .05 ) );
					base.updateMatrix();
					( sets[ order[ i % order.length ] ] ??= [] ).push( base.matrix.clone() );

				}

			} );
			many( c, 'hips', sets, paints );
			// The cap: balls of several sizes packed over a skull.
			const cap = {}, golden = Math.PI * ( 3 - Math.sqrt( 5 ) ), order = 'ryboryyrbo';
			for ( let i = 0, k = 0; i < 140; i ++ ) {

				const y = 1 - ( i + .5 ) / 140 * 2, ring = Math.sqrt( 1 - y * y ), a = i * golden, x = Math.cos( a ) * ring, z = Math.sin( a ) * ring;
				if ( z > .5 && y < .3 || y < - .62 || z > .1 && y < - .1 ) continue; // the face and the neck are free
				const s = [ .027, .021, .024, .018 ][ ( i * 7 ) % 4 ];
				base.position.set( x * .128, .118 + y * .13, .022 + z * .136 );
				base.scale.setScalar( s );
				base.updateMatrix();
				( cap[ order[ k ++ % order.length ] ] ??= [] ).push( base.matrix.clone() );

			}
			many( c, 'head', cap, { ...paints, o: '#d98a2b' }, 20 );

		}
	},

	// ----- Black ------------------------------------------------------------

	spirale: {
		title: 'Spiral', dance: 'Black 1', performer: 'woman',
		measure: { turns: 3, top: .13, hem: .57, high: .1, drop: .59, rim: .0095, cuff: .066 },
		figure: () => ( {
			proportions: WOMAN, pointe: true, bodied: true, hipShare: .8, limits: { bend: [ - 8, 14 ] },
			colliders: [ { joint: 'hips', outline: [ [ 0, .13 ], [ .14, .13 ], [ .26, .06 ], [ .4, - .06 ], [ .52, - .24 ], [ .6, - .42 ], [ .6, - .51 ], [ 0, - .51 ] ] }, { joint: 'chest', outline: [ [ 0, .16 ], [ .12, .15 ], [ .15, .04 ], [ .12, - .14 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			const light = new Color( '#e6dabb' ), dark = new Color( '#3a302b' ), white = M.painted( '#ece8dc' );
			c.dress( 'woman-6', { leotard: { colour: '#1a1516', neck: .105, to: .19 }, tights: { colour: '#d9cba9' }, hood: { colour: '#dfcf9c', cheeks: true, hair: true }, slippers: '#d9cba9' }, { skin: '#e2cfae', paint: { white: '#efe9d9', lips: '#b98d7a' }, hands: 'soft', hide: p => p.arm < .3 && ! p.head && p.y > .78 && p.y < 1.03 } );
			// A bald cap, and a crest of balls that grows from one ear over the head to the other shoulder.
			const crest = [ .0082, .0092, .0106, .0122, .0145, .0172, .02, .0226, .0258, .0288, .031, .034, .0385, .0435 ];
			// The balls touch one another and the cap: round the skull, then straight down past the ear beside the neck.
			const place = ( a, r ) => { const k = Math.min( a, 1.95 ), down = Math.max( 0, a - 1.95 ) * .1; return new Vector3( Math.sin( k ) * ( .074 + r * .94 ) + down * .22, .09 + Math.cos( k ) * ( .07 + r * .94 ) - down, .006 - down * .1 ); };
			let a = - 2.15, last = place( a, crest[ 0 ] );
			crest.forEach( ( r, i ) => {

				if ( i ) while ( place( a, r ).distanceTo( last ) < ( r + crest[ i - 1 ] ) * .985 ) a += .004;
				last = place( a, r );
				c.ball( 'head', r, white, last.toArray(), 36 );

			} );
			// A leotard with a round neck in front. Below the waist the body is inside the skirt, so it is drawn slim enough to stay there.
			// Cone cuffs of blue metal with white rolled edges.
			for ( const side of [ 'L', 'R' ] ) {

				c.turned( side + 'elbow', [ [ m.cuff, - .035, 1 ], [ .054, - .1 ], [ .04, - .17 ], [ .034, - .225, 1 ] ], M.painted(), { paint: ( t, y, r, a ) => ( a / TAU * 26 % 1 < .16 ? dark : light ) } );
				c.ring( side + 'elbow', m.cuff, .008, white, [ 0, - .035, 0 ] );
				c.ring( side + 'elbow', .035, .0065, white, [ 0, - .225, 0 ] );

			}
			// One strip winds three times round a stepped cone and widens as it falls.
			const T = m.turns * TAU, y = t => m.high - m.drop * t, inner = t => .118 + .2 * t, ease = t => Math.min( 1, t * 9, ( 1 - t ) * 14 );
			const outer = t => inner( t ) + ( m.top + ( m.hem - m.top ) * t ** .75 - inner( t ) ) * Math.sin( ease( t ) * Math.PI / 2 );
			const at = ( r, t ) => [ Math.sin( t * T ) * r, y( t ), Math.cos( t * T ) * r ];
			const strip = new Mesh( sheet( ( u, t ) => { const p = at( inner( t ) + ( outer( t ) - inner( t ) ) * u, t ); p[ 1 ] -= u * .018; return p; }, 6, 300 ), M.painted( '#b9b6ae' ) );
			// Between two turns stands a black cone that flares towards the lower one, and never hangs below the last.
			const wall = new Mesh( sheet( ( u, t ) => { const low = Math.min( 1, t + 1 / m.turns ), r = inner( t ) * .96 + ( inner( low ) * 1.02 - inner( t ) * .96 ) * u ** 1.6; return [ Math.sin( t * T ) * r, y( t ) + ( y( low ) - .004 - y( t ) ) * u, Math.cos( t * T ) * r ]; }, 10, 300 ), M.cloth( '#1a1516' ) );
			// A plain cone inside closes the waist where the strip begins.
			c.turned( 'hips', [ [ .1, .13 ], [ .121, .118 ], [ .126, .1 ], [ .148, 0 ], [ .172, - .1 ], [ .2, - .2 ] ], M.cloth( '#1a1516' ), { sides: 96 } );
			const line = f => Array.from( { length: 181 }, ( _, i ) => at( f( i / 180 ), i / 180 ) );
			const edge = new Mesh( tubeAlong( line( outer ).map( p => [ p[ 0 ], p[ 1 ] - .018, p[ 2 ] ] ), m.rim, { segments: 420 } ), white );
			const g = new Group();
			g.add( strip, wall, edge );
			for ( const p of [ line( outer )[ 0 ], line( outer ).at( - 1 ) ] ) { const end = new Mesh( new SphereGeometry( m.rim, 16, 12 ), white ); end.position.set( p[ 0 ], p[ 1 ] - .018, p[ 2 ] ); g.add( end ); }
			// Its loose ends hang at her left.
			g.rotation.y = Math.PI / 2;
			c.on( 'hips', g );

		}
	},

	scheibe: {
		title: 'Disk Dancer', dance: 'Black 2', performer: 'man',
		measure: { disk: .55, front: '#d84300', back: '#6a2f8c', height: 1.31 },
		figure: () => ( { proportions: { ...MAN, hips: .052 }, bodied: true, hipShare: .5, limits: { bend: [ - 4, 6 ], lean: [ - 6, 6 ], nod: [ - 4, 4 ], tilt: [ - 4, 4 ], look: [ - 60, 60 ], twist: [ - 10, 10 ] } } ),
		build( c, m ) {

			const suit = '#080607', silver = M.metal( '#dfe0d6', { roughness: .32 } );
			c.dress( 'man', { tights: { colour: suit, top: 1.05 }, leotard: { colour: suit, neck: .05 }, slippers: '#150c0b' }, { skin: suit, paint: null, headless: true, hands: 'fist' } );
			ironMask( c );
			disk( c, m, silver, M.leather( '#170b0a', { roughness: .46 } ) );
			// Hands: a silver ball that ends in a long spike.
			for ( const side of [ 'L', 'R' ] ) {

				c.ball( side + 'wrist', .062, silver, [ 0, - .055, 0 ] );
				c.turned( side + 'wrist', [ [ 0, - .33 ], [ .009, - .325 ], [ .016, - .25 ], [ .027, - .13 ], [ .03, - .1 ] ], silver, { sides: 32 } );

			}

		}
	},

	drahtfigur: {
		title: 'Wire Figure', dance: 'Black 3', performer: 'woman',
		measure: { hoops: 36, hoop: .205, wire: .0042, hair: 25, curl: .16 },
		figure: () => ( { proportions: WOMAN, pointe: true, bodied: true, hipShare: .4, limits: { bend: [ - 10, 20 ], nod: [ - 15, 15 ] },
			// Wire gives way, so the arms keep only to the outside of its thickest part.
			colliders: [ { joint: 'waist', outline: [ [ 0, .1 ], [ .13, .1 ], [ .24, .15 ], [ .32, .1 ], [ .34, 0 ], [ 0, 0 ] ] } ] } ),
		build( c, m ) {

			const black = M.sleeve( BLACK, LEOTARD ), wire = M.wire( '#efeadb' );
			c.dress( 'woman-7', { tights: { colour: BLACK, top: 1.05 }, leotard: { colour: BLACK, neck: .055 }, gloves: { colour: '#e8dfc6' }, hood: { colour: '#17110f', hair: true }, slippers: '#17100f' }, { skin: '#ddc8a6', paint: { white: '#efe8d4' }, hands: 'soft' } );
			// White buttons along the shoulders and down the outside of the arms and legs.
			buttons( c, [ 'neck', 'shoulder', 'elbow' ], { count: 3, radius: .0095, from: .13, to: .35, out: [ .03, .038, .04, .04 ], up: true } );
			buttons( c, [ 'shoulder', 'elbow', 'wrist' ], { count: 11, radius: .0095, from: .06, to: .97, out: [ .036, .043, .035, .035, .025 ], up: true } );
			buttons( c, [ 'hip', 'knee', 'ankle' ], { count: 15, radius: .0095, from: .1, to: .97, out: [ .078, .066, .05, .048, .034 ] } );
			c.turned( 'waist', [ [ .118, .035 ], [ .124, .03 ], [ .124, - .03 ], [ .118, - .035 ] ], M.leather( '#241a1c' ), { scale: [ 1, 1, .78 ] } );
			hoops( c, 'waist', { count: m.hoops, radius: m.hoop, wire: m.wire, material: wire, waist: .1, deep: .78, sizes: [ 1.12, .62, .9, .42, 1, .74 ], tilt: .3, lift: .02, soft: 1, yields: true } );
			// The plan fills the middle too: hoops standing in front and behind, seen nearly from their edge.
			hoops( c, 'waist', { count: 14, radius: m.hoop, wire: m.wire, material: wire, waist: .1, deep: .78, sizes: [ .78, .5, .66, .9, .58 ], tilt: .16, lift: .02, soft: 1, yields: true, middle: true } );
			hoops( c, 'head', { count: m.hair, radius: m.curl, wire: m.wire * .8, material: wire, waist: .05, deep: 1.1, sizes: [ .62, .8, .5 ], tilt: .35, lift: .16, rise: .74, soft: .5 } );

		}
	},

	goldkugel: {
		title: 'Golden Sphere', dance: 'Black 3', performer: 'man',
		measure: { ball: .355, high: .212, brim: .465, cords: 44 },
		figure: () => ( { proportions: { ...MAN, height: 1.72 }, bodied: true, hipShare: .5, limits: { bend: [ - 5, 8 ], lean: [ - 6, 6 ], nod: [ - 8, 12 ], tilt: [ - 6, 6 ], stance: [ .03, .12 ] } } ),
		build( c, m ) {

			const gold = stageLit( c, M.gilt( '#f0b32c' ) ), pale = stageLit( c, M.gilt( '#efc05e', { roughness: .4 } ) ), cord = M.cloth( '#d9d0b8' ), cream = M.painted( '#efe5c9' ), brown = M.cloth( '#7a4a20' ), dark = M.cloth( '#17110f' );
			// A ball pressed flat, a little squarer than an ellipse, as in the film's near views.
			const swell = Array.from( { length: 41 }, ( _, i ) => { const a = Math.PI / 2 - i / 40 * Math.PI, k = v => Math.sign( v ) * Math.abs( v ) ** ( 2 / 2.3 ); return [ m.ball * k( Math.cos( a ) ), m.high * k( Math.sin( a ) ) ]; } );
			c.turned( 'chest', swell, gold, { sides: 128, detail: 2, at: [ 0, .035, 0 ] } ).receiveShadow = false; // a shadow has no place on a mirror
			// The brim under it, a shallow dome of paler gold.
			c.turned( 'waist', [ [ 0, .045 ], [ .14, .036 ], [ .29, .0 ], [ .4, - .046 ], [ m.brim, - .092, 1 ], [ m.brim - .004, - .1, 1 ], [ .2, - .06 ], [ .05, - .05 ] ], pale, { sides: 128, at: [ 0, .045, 0 ] } ).receiveShadow = false;
			// The collar turns up like a dish: white inside, gold outside.
			c.turned( 'neck', [ [ .062, .03 ], [ .1, .042 ], [ .19, .078 ] ], cream, { at: [ 0, - .012, .008 ] } );
			c.turned( 'neck', [ [ .1935, .0795 ], [ .19, .072 ], [ .1, .033 ], [ .062, .012 ] ], gold, { at: [ 0, - .012, .008 ] } );
			goldHat( c, gold, pale, brown );
			cords( c, m, cord );
			// Under the cords, as on the plan of 1926: two dark balls at the thighs and two at the knees.
			for ( const side of [ 'L', 'R' ] ) {

				c.on( side + 'hip', new Mesh( new SphereGeometry( .115, 48, 32 ).scale( .96, .9, 1 ), dark ), 0, - .09, 0 );
				c.on( side + 'knee', new Mesh( new SphereGeometry( .078, 48, 32 ), dark ), 0, - .005, 0 );
				// The arms are inside the ball; only the hands come out at its widest place, in small frills.
				c.on( side + 'wrist', frill( .05, cream ), 0, - .014, 0 );

			}
			c.dress( 'man-7', { tights: { colour: '#17110f' }, leotard: { colour: '#2a1d14', neck: .045 }, gloves: { colour: '#efe5c9' }, hood: { colour: '#2a1d14', cheeks: true, neck: true }, slippers: '#1b1413' }, { skin: '#c39a5c', paint: { white: '#d0a765', shade: '#8a6430', lips: '#8a4a2a' }, hands: 'flat', hide: p => p.arm > .1 && p.along < .5 || p.y > .95 && ! p.head && p.arm < .5 && ( p.y < 1.4 || Math.abs( p.x ) > .07 ) } );

		}
	},

	abstrakter: {
		title: 'The Abstract One', dance: 'Black 4', performer: 'man',
		measure: { leg: .182, chest: .2, bell: .148, club: .46, head: 1.16 },
		figure: () => ( {
			proportions: { ...MAN, height: 1.78 }, bodied: true, hipShare: .4, pointe: true, limits: { bend: [ - 6, 8 ], look: [ - 30, 30 ], stance: [ .06, .2 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .16 ], [ .1, .14 ], [ .165, 0 ], [ .1, - .13 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			// Its black is there not to be seen: Schlemmer lets half of the body go under in the dark.
			const night = '#040303', black = M.sleeve( night, { sheen: 0 } ), silver = M.metal( '#c9ccd2', { roughness: .46 } );
			splitHead( c, m.head );
			const body = c.dress( 'man', { tights: { colour: night, top: 1.05, sheen: 0 }, leotard: { colour: night, neck: .05, sheen: 0 }, slippers: '#060505' }, { skin: night, paint: null, headless: true, hands: 'fist', hide: p => p.leg > .5 && p.x < 0 && p.y > .1 || p.arm > .5 && p.x < - .45 || p.arm < .3 && p.y > .62 && p.y < .97 } );
			Object.assign( body.meshes[ 0 ].material, { sheen: 0, specularIntensity: .2 } );
			// The breast is a great silver disc with a line that winds outwards from its middle.
			const shield = new Group(), radius = m.chest * .96, bulge = r => .05 * Math.sqrt( Math.max( 0, 1 - ( r / ( radius * 1.02 ) ) ** 2 ) );
			const plate = new Mesh( new LatheGeometry( [ ...Array.from( { length: 24 }, ( _, i ) => new Vector2( radius * i / 23, bulge( radius * i / 23 ) ) ), new Vector2( radius, - .006 ), new Vector2( radius * .7, - .012 ), new Vector2( 0, - .012 ) ], 96 ), M.metal( '#b9bcc0', { roughness: .5 } ) );
			shield.add( plate, new Mesh( tubeAlong( Array.from( { length: 160 }, ( _, i ) => { const r = radius * .97 * ( i / 159 ) ** .85, a = i / 159 * TAU * 4.5; return [ Math.sin( a ) * r, bulge( r ) + .0004, Math.cos( a ) * r ]; } ), .0024, { segments: 900, sides: 8 } ), M.painted( '#4f4d50' ) ) );
			shield.rotation.x = Math.PI / 2 - .1;
			c.on( 'chest', shield, 0, .012, .118 );
			c.turned( 'neck', [ [ .074, .05 ], [ .073, .1 ], [ .078, .17 ] ], M.cloth( night, { sheen: 0 } ), { at: [ 0, 0, .012 ] } );
			c.turned( 'neck', [ [ .092, .062, 1 ], [ .092, .068 ], [ .083, .074 ], [ .082, .116 ], [ .076, .12, 1 ] ], silver, { at: [ 0, 0, .006 ] } );
			// The right leg: one white padded form from the hip to the point of the toe, buttoned down the outside in red.
			const leg = profile( [ [ 0, .9 ], [ .12, 1 ], [ .3, .94 ], [ .55, .68 ], [ .8, .4 ], [ 1, .2 ] ] );
			const spot = new Color( '#221c1a' ), ground = new Color( '#ebe3cc' ), edge = new Color( '#b8402a' );
			c.tube( [ 'Rhip', 'Rknee', 'Rankle' ], { material: picture( M.sleeve( '#ffffff' ), 512, 1024, ( u, v ) => { const row = Math.floor( v * 15 ), n = v < .45 ? 14 : 9, x = ( u * n + ( row % 2 ) * .5 ) % 1 - .5, y = v * 15 - row - .5, off = Math.abs( u - .5 ); return off < .012 ? edge : Math.hypot( x * 1.0, y * .95 ) < .23 && off > .035 ? spot : ground; } ), start: - .14, end: 1, rings: 64, sides: 40, fillet: .2, dome: true, shape: ( s, a ) => { const r = domed( leg, s, - .14 ) * m.leg, inner = Math.max( 0, Math.cos( a ) ); return [ r * ( .92 - inner * .42 * Math.max( 0, 1 - s ) ), r * .88 ]; } } );
			buttons( c, [ 'hip', 'knee', 'ankle' ], { count: 12, radius: .025, from: .0, to: .9, only: 'R', flat: .55, material: M.painted( '#b8402a' ), out: s => leg( s ) * m.leg * .95 } );
			// The left leg: a grey padded thigh, the rest in black, so that it is lost against the dark.
			const thigh = profile( [ [ 0, .88 ], [ .12, 1 ], [ .3, .94 ], [ .48, .7 ], [ .56, .42 ], [ .6, .05 ] ] );
			c.tube( [ 'Lhip', 'Lknee', 'Lankle' ], { material: M.sleeve( '#6f6b69' ), start: - .12, end: .6, rings: 44, fillet: .12, dome: true, shape: ( s, a ) => { const r = domed( thigh, s, - .12 ) * .132, inner = Math.max( 0, - Math.cos( a ) ); return [ r * ( 1 - inner * .1 ), r * 1.06 ]; } } );
			c.tube( [ 'Lhip', 'Lknee', 'Lankle' ], { material: black, start: .4, end: .99, rings: 30, shape: profile( [ [ .4, .07 ], [ .57, .05 ], [ .7, .055 ], [ 1, .034 ] ] ) } );
			const blue = new Color( '#3f6ea8' ), tone = new Color();
			// The right arm: a bell with a dagger for a clapper.
			c.turned( 'Rwrist', [ [ 0, .176 ], [ .03, .172 ], [ .056, .152 ], [ .071, .118 ], [ .078, .07 ], [ .081, .01 ], [ .086, - .06 ], [ .096, - .12 ], [ .112, - .17 ], [ m.bell - .014, - .206 ], [ m.bell, - .222, 1 ], [ m.bell - .004, - .226, 1 ], [ .106, - .178 ], [ .086, - .13 ], [ .074, - .07 ], [ .066, 0 ], [ .04, .04 ], [ 0, .05 ] ], M.metal( '#ffffff', { roughness: .5, metalness: .55 } ), { sides: 96, paint: ( t, y ) => tone.copy( blue ).lerp( ground, ramp( .1, - .17, y ) ) } );
			c.turned( 'Rwrist', [ [ 0, - .42 ], [ .009, - .396 ], [ .02, - .32 ], [ .021, - .26 ], [ .015, - .2 ], [ .012, .04 ] ], M.metal( '#8f8a86', { roughness: .3 } ), { sides: 32 } );
			// The left arm: a padded grey club, round at the hand and pointed at the elbow, and a brown one standing in the hand.
			c.turned( 'Lelbow', [ [ 0, .15 ], [ .016, .134 ], [ .04, .09 ], [ .058, .03 ], [ .069, - .04 ], [ .074, - .11 ], [ .075, - .18 ], [ .07, - .235 ], [ .057, - .28 ], [ .033, - .308 ], [ 0, - .316 ] ], silver, { sides: 64 } );
			c.turned( 'Lwrist', [ [ 0, - m.club ], [ .024, - m.club + .01 ], [ .046, - m.club + .05 ], [ .047, - m.club + .09 ], [ .04, - m.club + .18 ], [ .024, - .12 ], [ .015, - .05 ], [ .012, .02 ] ], M.metal( '#a8763c', { roughness: .48, metalness: .7 } ), { sides: 64 } );

		}
	}

};

// --- Parts that several costumes share, or that need more room -------------------------------------------------------

// A sculpted part painted as if with a stencil held in front of it: paint( x, y ) over the area [ left, low, width, height ].
function flatPicture( geometry, material, [ left, low, width, height ], paint, c, joint ) {

	const { array, count } = geometry.attributes.position, uv = new Float32Array( count * 2 );
	for ( let i = 0; i < count; i ++ ) uv.set( [ ( array[ i * 3 ] - left ) / width, ( array[ i * 3 + 1 ] - low ) / height ], i * 2 );
	geometry.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
	picture( material, 1024, 1024, ( u, v ) => paint( left + u * width, low + v * height ) );
	return c.on( joint, new Mesh( geometry, material ) );

}

// A ball sprinkled with small dots.
function dotted( c, joint, radius, ground, dot, at ) {

	const n = 46, golden = Math.PI * ( 3 - Math.sqrt( 5 ) ), dots = Array.from( { length: n }, ( _, i ) => { const y = 1 - ( i + .5 ) / n * 2, r = Math.sqrt( 1 - y * y ); return [ Math.cos( i * golden ) * r, y, Math.sin( i * golden ) * r ]; } );
	const paint = picture( M.cloth( '#ffffff' ), 256, 128, ( u, v ) => {

		const a = u * TAU, b = ( 1 - v ) * Math.PI, x = - Math.cos( a ) * Math.sin( b ), y = Math.cos( b ), z = Math.sin( a ) * Math.sin( b );
		return dots.some( d => d[ 0 ] * x + d[ 1 ] * y + d[ 2 ] * z > .991 ) ? dot : ground;

	} );
	return c.ball( joint, radius, paint, at );

}

function lying( radius, tube, material, y = 0 ) {

	const geometry = new TorusGeometry( radius, tube, 20, 96 );
	geometry.rotateX( Math.PI / 2 );
	const ring = new Mesh( geometry, material );
	ring.position.y = y;
	return ring;

}

function many( c, joint, sets, paints, detail = 40, stuff = M.lacquer ) {

	const ball = new SphereGeometry( 1, detail, detail * .75 | 0 );
	for ( const key in sets ) {

		const group = new InstancedMesh( ball, stuff( paints[ key ] ), sets[ key ].length );
		sets[ key ].forEach( ( matrix, i ) => group.setMatrixAt( i, matrix ) );
		c.on( joint, group );

	}

}

// Close-fitting cloth over the back of the head; with cheeks, down to the jaw.
function hood( c, colour, { cheeks = false, neck = true, open = 1 } ) {

	const skull = join( .03, ellipsoid( 0, .122, - .008, .0785, .0935, .0965 ), ellipsoid( 0, .062, - .012, .0715, .07, .07 ), ...( neck ? [ bar( [ 0, .02, - .03 ], [ 0, - .062, - .038 ], .052, .055 ) ] : [] ) );
	// The hem lies level round the neck.
	const hem = ( x, y, z ) => Math.max( skull( x, y, z ), - .074 - y );
	const face = cheeks ? ellipsoid( 0, .066, .1, .058, .094, .085 ) : ellipsoid( 0, .066, .095, .0665 * open, .1, .092 );
	c.on( 'head', new Mesh( mesh( carve( .006, neck ? hem : skull, face ), [ - .1, - .13, - .13, .1, .24, .12 ], .0036 ), M.cloth( colour, colour === BLACK ? LEOTARD : {} ) ) );

}

const mesh2 = ( outline, material ) => new Mesh( new LatheGeometry( outline.map( p => new Vector2( ...p ) ), 64 ), material );

// The diver's helmet: a silver ball, a red band from ear to ear, and a painted face among four glass lenses.
function diverHead( c, R, { far, face, near } ) {

	const y = R * ( near ? .56 : .5 ), silver = M.metal( near ? '#78878f' : '#938d93', { roughness: .46, metalness: .85 } );
	c.ball( 'head', R, silver, [ 0, y, 0 ], 96 );
	// The band, a little proud of the ball.
	const band = new Mesh( new SphereGeometry( R * 1.012, 96, 24, 0, TAU, face, 1.7 - face ), M.lacquer( near ? '#9c2612' : '#b23a18' ) );
	band.rotation.x = Math.PI / 2;
	c.on( 'head', band, 0, y, 0 );
	const put = ( object, x, up, lift = 0 ) => { // on the front of the ball, seen straight on: x and up as parts of its radius

		x *= far;
		up *= far;
		lift *= far;
		object.scale.multiplyScalar( far );
		const k = Math.sqrt( Math.max( 0, 1 - x * x - up * up ) ), out = new Vector3( x, up, k );
		object.quaternion.setFromUnitVectors( new Vector3( 0, 0, 1 ), out );
		return c.on( 'head', object, out.x * ( R + lift ), y + out.y * ( R + lift ), out.z * ( R + lift ) );

	};
	const rim = M.metal( '#dfe5e8', { roughness: .24 } ), lens = M.glass( '#574a50' );
	for ( const [ x, up, r ] of [ [ 0, .65, .3 ], [ - .56, - .04, .36 ], [ .56, - .04, .36 ], [ 0, - .57, .21 ] ] ) {

		const glass = new Mesh( new SphereGeometry( r * R, 48, 32 ), lens );
		glass.scale.z = .42;
		put( glass, x, up, - r * r * R * .5 );
		const edge = new Mesh( new TorusGeometry( r * R, .0055, 12, 72 ), rim );
		put( edge, x, up, - r * r * R * .5 + .002 );

	}
	const pale = M.painted( '#90a698' ), ink = M.painted( '#1c1715' );
	for ( const s of [ - 1, 1 ] ) {

		const ball = new Mesh( new SphereGeometry( .0165, 24, 18 ), pale );
		ball.scale.z = .5;
		put( ball, s * .26, .335 );
		// The lids: two thin bows.
		const lids = Array.from( { length: 41 }, ( _, i ) => { const a = i / 40 * TAU, u = Math.cos( a ); return [ u * .038, Math.sign( Math.sin( a ) ) * ( 1 - u * u ) * .0195, .0035 ]; } ).slice( 0, 40 );
		put( new Mesh( tubeAlong( lids, .0016, { closed: true } ), ink ), s * .26, .335 );
		const wing = new Mesh( new SphereGeometry( .0165, 24, 18 ), pale );
		put( wing, s * .1, - .055, .002 );

	}
	const nose = mesh( join( .006, bar( [ 0, .055, 0 ], [ 0, - .05, .008 ], .009, .0155 ) ), [ - .03, - .08, - .02, .03, .08, .04 ], .003 );
	put( new Mesh( nose, pale ), 0, .13 );
	const lips = mesh( carve( .003, ellipsoid( 0, 0, 0, .046, .0185, .014 ), bar( [ - .05, 0, .016 ], [ .05, 0, .016 ], .0032 ) ), [ - .06, - .03, - .02, .06, .03, .03 ], .0024 );
	put( new Mesh( lips, pale ), 0, - .235 );

}

// Stiff cords round the shoulders. They hang by their upper ends, fly out when the dancer turns and swing back late.
function fringe( c, m ) {

	const n = m.count, rods = new InstancedMesh( new CylinderGeometry( .0148, .0148, 1, 16 ), M.lacquer( '#a0541d', { roughness: .55 } ), n ), tips = new InstancedMesh( new SphereGeometry( .0168, 20, 14 ), M.painted( '#ece4cc' ), n );
	c.add( rods, tips );
	rods.castShadow = tips.castShadow = rods.receiveShadow = true;
	rods.frustumCulled = tips.frustumCulled = false;
	const at = new Vector3(), way = new Vector3(), dir = new Vector3(), side = new Vector3(), q = new Quaternion(), matrix = new Matrix4(), one = new Vector3( 1, m.fringe, 1 ), unit = new Vector3( 1, 1, 1 );
	c.moving.push( ( time ) => {

		const { figure } = c, chest = figure.joints.chest, tall = t => { const s = figure.score.sample( t ); return figure.size.foot * s.rise - .27 * s.plie; }, facing = t => { const s = figure.score.sample( t ); return ( s.turn + s.twist ) * Math.PI / 180; };
		// At a cut he is suddenly somewhere else; that is no movement, and the cords do not feel it.
		const speed = t => { const w = ( facing( t + .02 ) - facing( t - .02 ) ) / .04; return Math.abs( w ) > 14 ? 0 : w; }, light = t => { const a = ( 2 * tall( t ) - tall( t - .14 ) - tall( t + .14 ) ) / .0196; return Math.abs( a ) > 9 ? 0 : Math.max( 0, a ); };
		const push = t => { const w = speed( t ); return w * w + .75 * light( t ); };
		// How far they fly: the outward pull of the turn against their weight, a little late, and they weigh less while he slows
		// down at the top of a rise and sinks under them;
		// and they trail behind the turn.
		const flown = Math.max( 0, swing( push, time, { frequency: 1.5, damping: .35 } ) ), trail = swing( speed, time, { frequency: 1.4, damping: .2 } ) - speed( time );
		const out = Math.atan( .8 * flown ), drag = Math.max( - .5, Math.min( .5, trail * .09 ) );
		for ( let i = 0; i < n; i ++ ) {

			const a = i / n * TAU, uneven = Math.sin( i * 12.9898 ) * 43758.5453 % 1, k = .88 + .24 * Math.abs( uneven );
			dir.set( Math.sin( a ), 0, Math.cos( a ) );
			side.set( Math.cos( a ), 0, - Math.sin( a ) );
			at.copy( dir ).multiplyScalar( m.shoulder * .985 );
			at.y = .03;
			const tilt = .05 + Math.min( 1.05, out * k );
			way.set( 0, - Math.cos( tilt ), 0 ).addScaledVector( dir, Math.sin( tilt ) ).addScaledVector( side, drag * ( .7 + .3 * uneven ) ).normalize();
			at.applyQuaternion( chest.quaternion ).add( chest.position );
			way.applyQuaternion( chest.quaternion );
			q.setFromUnitVectors( new Vector3( 0, - 1, 0 ), way );
			rods.setMatrixAt( i, matrix.compose( dir.copy( at ).addScaledVector( way, m.fringe / 2 ), q, one ) );
			tips.setMatrixAt( i, matrix.compose( dir.copy( at ).addScaledVector( way, m.fringe ), q, unit ) );

		}
		rods.instanceMatrix.needsUpdate = tips.instanceMatrix.needsUpdate = true;

	} );

}

function longMask( c, height ) {

	const silver = M.painted( '#8b8884' ), H = height;
	const form = join( .004, ( x, y, z ) => ( z > 0 ? skullOf( x, y, z ) : skullOf( x, y, z * 1.02 ) ), bar( [ 0, .2, .117 ], [ 0, .036, .1 ], .004, .015 ) );
	function skullOf( x, y, z ) { return ellipsoidish( x, y, z ); }
	const wide = profile( [ [ 0, .034 ], [ .05, .06 ], [ .1, .072 ], [ .25, .094 ], [ .4, .11 ], [ .55, .121 ], [ .7, .125 ], [ .82, .114 ], [ .9, .092 ], [ .965, .056 ], [ 1, 0 ] ] );
	// The chin comes forward, before the neck.
	const chin = t => .045 * Math.max( 0, 1 - Math.max( 0, t ) / .36 ) ** 2;
	function ellipsoidish( x, y, z ) {

		const t = ( y + .07 ) / H, r = wide( Math.min( 1, Math.max( 0, t ) ) ), d = Math.hypot( x, ( z - chin( t ) ) * .95 ) - r;
		if ( t > 1 ) return Math.hypot( Math.max( 0, d ), y + .07 - H );
		return Math.max( d * .8, - .07 - y );

	}
	const holes = mirror( ( x, y, z ) => { const u = ( x - .049 ) / .0215, v = ( y - .13 ) / .018; return Math.max( ( Math.hypot( u, v * ( 1 + .35 * u * u ) ) - 1 ) * .016, .05 - z ); } );
	const shell = carve( .003, form, holes );
	c.on( 'head', new Mesh( mesh( shell, [ - .15, - .09, - .16, .15, H - .05, .16 ], .0042 ), silver ) );
	const dark = new Mesh( new SphereGeometry( 1, 32, 24 ), M.cloth( '#0b0908' ) );
	dark.scale.set( .098, .07, .096 );
	c.on( 'head', dark, 0, .13, .0 );
	// The eyes are drawn round with a dark line, as on the plan.
	for ( const s of [ - 1, 1 ] ) c.on( 'head', new Mesh( tubeAlong( Array.from( { length: 40 }, ( _, i ) => { const a = i / 40 * TAU, u = Math.cos( a ), x = .049 + u * .024, y = .13 + Math.sin( a ) * .0205 / ( 1 + .35 * u * u ), t = ( y + .07 ) / H; return [ s * x, y, chin( t ) + Math.sqrt( Math.max( 0, wide( t ) ** 2 - x * x ) ) / .95 + .0005 ]; } ), .0019, { closed: true } ), M.painted( '#221d1c' ) ) );
	// The seam where front and back are laced together.
	for ( const s of [ - 1, 1 ] ) c.on( 'head', new Mesh( tubeAlong( Array.from( { length: 24 }, ( _, i ) => { const t = .06 + i / 23 * .88; return [ s * ( wide( t ) + .0005 ), t * H - .07, chin( t ) - .004 ]; } ), .0011 ), M.painted( '#4c4a4a' ) ) );

	// The knots of the lace, and a spiral of dots on each cheek.
	const wire = M.painted( '#5a585a' ), dot = M.painted( '#6d6f76' );
	for ( const s of [ - 1, 1 ] ) {

		for ( const t of [ .16, .3, .52, .68, .85 ] ) {

			const x = wide( t ) + .002, y = t * H - .07;
			for ( const [ out, up, ahead ] of [ [ .004, .008, .012 ], [ .005, - .003, .013 ], [ .003, .003, - .012 ] ] ) c.on( 'head', new Mesh( tubeAlong( [ [ s * x, y, - .004 ], [ s * ( x + out * .6 ), y + up * .4, - .004 + ahead * .5 ], [ s * ( x + out ), y + up, - .004 + ahead ] ], .0009 ), wire ) );

		}
		for ( let i = 0; i < 52; i ++ ) {

			const a = 1.6 + 2.6 * Math.sqrt( i * 3 ), r = .0165 * Math.sqrt( ( i + 1 ) / 52 ), x = .04 + r * Math.cos( a ), y = .082 + r * Math.sin( a );
			const one = new Mesh( new SphereGeometry( .00085, 8, 6 ), dot );
			c.on( 'head', one, s * x, y, chin( ( y + .07 ) / H ) + Math.sqrt( Math.max( 0, wide( ( y + .07 ) / H ) ** 2 - x * x ) ) / .95 );

		}

	}

}

function speckles() {

	const red = new Color( '#a8482c' ), blue = new Color( '#33302f' ), white = new Color( '#e6d9b2' ), out = new Color();
	const hash = ( a, b ) => { const s = Math.sin( a * 127.1 + b * 311.7 ) * 43758.5453; return s - Math.floor( s ); };
	return ( angle, y, r ) => {

		const cell = .037, row = Math.floor( y / cell );
		out.copy( white );
		for ( let j = row - 1; j <= row + 1; j ++ ) {

			const n = Math.max( 6, Math.round( TAU * .19 / cell ) ), place = angle / TAU * n;
			for ( let i = Math.floor( place ) - 1; i <= Math.floor( place ) + 1; i ++ ) {

				const k = ( i % n + n ) % n, x = ( i + .5 + ( hash( k, j ) - .5 ) * .75 - place ) / n * TAU * r, dy = ( j + .5 + ( hash( k + 40, j ) - .5 ) * .75 ) * cell - y;
				const size = .0068 + hash( k, j + 9 ) * .0024, d = Math.hypot( x, dy ) - size;
				if ( d < .0012 ) out.lerp( hash( k + 7, j + 3 ) > .5 ? red : blue, Math.min( 1, ( .0012 - d ) / .0016 ) * ( .7 + .3 * hash( k + 3, j + 21 ) ) );

			}

		}
		return out;

	};

}

// Sleeves and trousers sewn from padded rolls: one soft tube whose outline swells between the seams.
function sausage( c, [ a, b, d ], { rows, colours, start, end, shape, tube } ) {

	const inks = colours.map( colour => new Color( colour ) );
	const place = s => ( s - start ) / ( end - start ) * rows;
	for ( const side of [ 'L', 'R' ] ) c.tube( [ side + a, side + b, side + d ], {
		material: M.sleeve(), start, end, rings: rows * 12, sides: 32, fillet: .12,
		shape: s => { const u = place( s ) % 1; return shape( s ) * ( 1 - tube * .55 + tube * .55 * Math.sqrt( Math.max( 0, 1 - ( 2 * u - 1 ) ** 2 ) ) ); },
		colour: s => inks[ Math.min( rows - 1, Math.max( 0, Math.floor( place( s ) ) ) ) % inks.length ]
	} );

}

// The cymbal dancer's sleeves and trousers: full cloth gathered at the ends, with folds that run to the gathers.
function puffed( c, material, m ) {

	const folds = ( s, a, n, at ) => 1 + .035 * Math.cos( a * n + Math.sin( s * 9 ) * 1.4 ) * Math.exp( - ( ( ( s - at ) / .09 ) ** 2 ) );
	const sleeve = profile( [ [ 0, m.sleeve * .82 ], [ .12, m.sleeve * .92 ], [ .4, m.sleeve ], [ .65, m.sleeve ], [ .8, m.sleeve * .88 ], [ .885, .046 ], [ .9, .04 ], [ .925, .054 ], [ .955, .054 ], [ .98, .036 ], [ 1, .034 ] ] );
	for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'shoulder', side + 'elbow', side + 'wrist' ], { material, start: - .13, end: .985, rings: 72, sides: 36, fillet: .12, dome: true, shape: ( s, a ) => domed( sleeve, s, - .13 ) * folds( s, a, 11, .83 ) } );
	const trouser = profile( [ [ - .03, m.trouser * .95 ], [ .15, m.trouser * 1.02 ], [ .5, m.trouser * .92 ], [ .72, m.trouser * .9 ], [ .87, m.trouser * .78 ], [ .945, .05 ], [ .965, .043 ], [ 1, .043 ] ] );
	for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'hip', side + 'knee', side + 'ankle' ], { material, start: - .03, end: .985, rings: 64, sides: 36, fillet: .12, shape: ( s, a ) => { const r = trouser( s ) * folds( s, a, 13, .89 ), inner = Math.cos( a ) * ( side === 'L' ? - 1 : 1 ); return [ inner > 0 && s < .3 ? r * .78 : r * .96, r ]; } } );

}

// Hoops of wire that all start at the waist (or the crown) and stand out round it like petals.
function hoops( c, joint, { count, radius, wire, material, waist, deep, sizes, tilt, lift, rise = 0, soft, yields = false, middle = false } ) {

	const group = new Group(), parts = [];
	for ( let i = 0; i < count; i ++ ) {

		const even = i / count * TAU + .5 * Math.PI / count, a = middle ? ( i % 2 ? - 1 : 1 ) * ( Math.PI / 2 + ( ( i / 2 | 0 ) / ( count / 2 - 1 ) - .5 ) * 1.1 ) : joint === 'waist' ? even - .36 * Math.sin( even * 2 ) : even, r = radius * sizes[ i % sizes.length ], ring = new Mesh( new TorusGeometry( r, wire, 8, 72 ), material );
		// The ring stands upright, its middle one radius out from the body.
		ring.position.set( r, 0, 0 );
		const lean = new Object3D(), petal = new Object3D();
		lean.add( ring );
		petal.add( lean );
		const uneven = Math.sin( i * 78.233 ) * 43758.5453 % 1;
		petal.position.set( Math.cos( a ) * waist, lift + ( rise ? 0 : ( i % 3 - 1 ) * .012 ), - Math.sin( a ) * waist * deep );
		petal.rotation.set( 0, a, 0 );
		ring.rotation.x = uneven * tilt;
		parts.push( { lean, petal, r, twist: uneven * tilt, a, uneven, up: rise * ( .72 + .5 * ( i % 2 ) ) + uneven * tilt * .25 } );
		group.add( petal );

	}
	c.on( joint, group );
	c.moving.push( time => {

		const { figure } = c, at = t => figure.score.sample( t );
		const lag = f => swing( t => ( f( t + .03 ) - f( t - .03 ) ) / .06, time, { frequency: 2.6, damping: .13, samples: 30 } );
		const spin = lag( t => { const s = at( t ); return ( s.turn + s.twist ) * Math.PI / 180; } ), rise = lag( t => at( t ).rise + at( t ).hop * 4 );
		const cos = Math.cos( figure.state.turn * Math.PI / 180 ), sin = Math.sin( figure.state.turn * Math.PI / 180 );
		const vx = lag( t => at( t ).x ), vz = lag( t => at( t ).z ), side = vx * cos - vz * sin, ahead = vx * sin + vz * cos;
		const arms = yields ? armPoints( figure, joint ) : [];
		for ( const { lean, petal, r, twist, a, uneven, up } of parts ) {

			const flutter = Math.sin( time * ( 9 + uneven * 3 ) + a * 5 ) * .012;
			lean.rotation.z = up + soft * ( - rise * .12 + flutter + ( - Math.cos( a ) * side + Math.sin( a ) * ahead ) * .1 );
			lean.rotation.y = soft * Math.max( - .4, Math.min( .4, - spin * .055 * ( 1 + uneven * .4 ) ) );
			lean.rotation.z = pressed( arms, petal.position, a + lean.rotation.y, twist, r, lean.rotation.z );

		}

	} );

}

// Points down the middle of both arms, as a joint sees them, each with the arm's thickness there.
const ARM = [ [ 'shoulder', 'elbow', .056, .046 ], [ 'elbow', 'wrist', .046, .034 ], [ 'wrist', 'fingers', .036, .03 ] ];
function armPoints( figure, joint ) {

	const { joints: j } = figure, here = j[ joint ], back = here.quaternion.clone().invert(), out = [];
	for ( const side of [ 'L', 'R' ] ) for ( const [ from, to, thick, thin ] of ARM ) {

		const a = j[ side + from ].position, b = j[ side + to ].position;
		for ( let i = 1; i <= 8; i ++ ) out.push( { at: new Vector3().lerpVectors( a, b, i / 8 ).sub( here.position ).applyQuaternion( back ), radius: thick + ( thin - thick ) * i / 8 } );

	}
	return out;

}

// How far a hoop can stand up before it meets an arm. The hoop goes through its own root, so from there it is the circle
// ρ = 2r cos( θ − lean ), and a point of the arm at ρ, θ says directly how low the hoop has to lean.
function pressed( arms, root, turn, twist, r, lean ) {

	let low = lean;
	const cos = Math.cos( turn ), sin = Math.sin( turn ), up = Math.cos( twist ), across = Math.sin( twist );
	for ( const { at, radius } of arms ) {

		const x = at.x - root.x, h = at.y - root.y, z = at.z - root.z;
		const out = x * cos - z * sin, beside = x * sin + z * cos, y = h * up + beside * across, off = Math.abs( beside * up - h * across );
		const room = radius + .034, far = Math.hypot( out, y );
		if ( out < .02 || far > 2 * r + room || off > room + .09 ) continue;
		const most = Math.atan2( y, out ) - Math.acos( Math.min( 1, far / ( 2 * r ) ) ) - Math.asin( Math.min( 1, room / far ) );
		const near = Math.min( 1, ( room + .09 - off ) / .05 );
		if ( most < lean ) low = Math.min( low, lean + ( most - lean ) * near * near * ( 3 - 2 * near ) );

	}
	return Math.max( - 1.25, low );

}

// Buttons along the outside of a limb.
function buttons( c, [ a, b, d ], { count, radius, from, to, out, only, up = false, flat = .7, material = M.painted( '#ece6d6' ) } ) {

	const far = typeof out === 'function' ? out : profile( out.map( ( r, i ) => [ i / ( out.length - 1 ), r ] ) );
	for ( const side of only ? [ only ] : [ 'L', 'R' ] ) {

		const s = side === 'L' ? 1 : - 1, set = new InstancedMesh( new SphereGeometry( radius, 16, 12 ), material, count ), at = new Vector3(), q = new Quaternion(), matrix = new Matrix4(), scale = new Vector3( flat, 1, 1 );
		set.castShadow = true;
		set.frustumCulled = false;
		c.add( set );
		c.moving.push( () => {

			const j = c.figure.joints, first = j[ side + a ] ?? j[ a ], second = j[ side + b ], third = j[ side + d ], l1 = first.position.distanceTo( second.position ), l2 = second.position.distanceTo( third.position );
			for ( let i = 0; i < count; i ++ ) {

				const t = from + ( to - from ) * i / ( count - 1 ), along = t * ( l1 + l2 ), upper = along < l1;
				at.lerpVectors( upper ? first.position : second.position, upper ? second.position : third.position, upper ? along / l1 : ( along - l1 ) / l2 );
				// Across a joint the outside turns with it.
				q.copy( first.quaternion ).slerp( second.quaternion, Math.min( 1, Math.max( 0, .5 + ( along - l1 ) / .12 ) ) );
				if ( up ) {

					// On an arm: its upper edge when it is held out, its outer one when it hangs.
					const k = Math.min( 1, Math.max( 0, .5 + ( along - l1 ) / .12 ) ), limb = second.position.clone().sub( first.position ).divideScalar( l1 ).lerp( third.position.clone().sub( second.position ).divideScalar( l2 ), k ).normalize();
					const away = new Vector3( s, 1, 0 ).applyQuaternion( j.chest.quaternion );
					at.addScaledVector( away.addScaledVector( limb, - away.dot( limb ) ).normalize(), far( t ) );

				} else at.add( new Vector3( s * far( t ), 0, 0 ).applyQuaternion( q ) );
				set.setMatrixAt( i, matrix.compose( at, q, scale ) );

			}
			set.instanceMatrix.needsUpdate = true;

		} );

	}

}

function ironMask( c ) {

	// The whole head is a mask of beaten silver: a narrow ridge for the nose that goes over the skull as a comb, bosses for
	// cheeks and chin, and two holes to look out of. Read from the two near views of the film.
	const side = ( x, y, z, r ) => mirror( ellipsoid( x, y, z, r, r, r ) );
	const head = join( .034, ellipsoid( 0, .108, .026, .0765, .09, .1 ), ellipsoid( 0, .05, .05, .064, .076, .07 ) );
	const ridge = Array.from( { length: 27 }, ( _, i ) => { const a = .02 + i / 26 * 2.9; return [ 0, .108 + .091 * Math.sin( a ), .026 + .101 * Math.cos( a ) ]; } );
	const relief = join( .013, head,
		mirror( bar( [ .012, .1, .12 ], [ .034, .1085, .1125 ], .0036, .005 ) ), mirror( bar( [ .034, .1085, .1125 ], [ .058, .097, .094 ], .005, .002 ) ),
		side( .026, .054, .105, .0125 ), side( .044, .058, .094, .012 ), side( .0125, - .0125, .1, .0085 ), ellipsoid( 0, - .0105, .1035, .008, .009, .0085 ) );
	const lips = join( .003, ellipsoid( 0, .0225, .1155, .0195, .0036, .007 ), ellipsoid( 0, .0125, .1155, .0165, .0044, .0072 ), ellipsoid( 0, .0035, .1125, .012, .003, .006 ), mirror( ellipsoid( .0085, .0425, .1235, .0062, .0052, .008 ) ) );
	const comb = i => .0045 + .0038 * Math.sin( Math.min( 1, i / 26 ) * Math.PI );
	const nose = join( .004, bar( [ 0, .112, .124 ], [ 0, .045, .133 ], .0038, .0072 ), ...ridge.slice( 1 ).map( ( p, i ) => bar( ridge[ i ], p, comb( i ), comb( i + 1 ) ) ), bar( [ 0, .192, .03 ], [ 0, .222, .026 ], .012, .0045 ) );
	const eye = ( x, y, z ) => { x = Math.abs( x ) - .033; const u = x, v = y - .0815 + x * .1; return Math.max( ( Math.hypot( u / .0195, ( v + .0012 ) / ( .0108 - .006 * Math.abs( u ) / .0195 ) ) - 1 ) * .009, .07 - z ); };
	const silver = beaten();
	c.on( 'head', new Mesh( mesh( carve( .003, join( .005, relief, nose, lips ), eye ), [ - .1, - .06, - .1, .1, .25, .165 ], .0026 ), silver ) );
	// Behind the holes it is dark.
	const dark = new MeshStandardMaterial( { color: '#170a08', roughness: 1 } );
	for ( const x of [ - .032, .032 ] ) c.on( 'head', new Mesh( new SphereGeometry( .03, 32, 24 ).scale( 1, .8, .5 ), dark ), x, .082, .087 );
	// The point stands on a thin rod.
	c.turned( 'head', [ [ .0035, .2 ], [ .0035, .272 ], [ .009, .285 ], [ .016, .315 ], [ .011, .36 ], [ .004, .4 ], [ 0, .405 ] ], silver, { sides: 32, at: [ 0, 0, .026 ] } );

}

// Silver beaten by hand over a dark ground: bright where it stands out, brown where the hammer left it.
function beaten() {

	const material = M.metal( '#dfe3d6', { roughness: .3 } ), inner = material.onBeforeCompile;
	material.onBeforeCompile = shader => {

		inner( shader );
		shader.fragmentShader = shader.fragmentShader.replace( 'roughnessFactor = clamp', `
float worn = smoothstep( .48, .72, grainNoise( vGrain * 34. ) * .55 + grainNoise( vGrain * 95. + 7. ) * .3 + grainNoise( vGrain * 260. ) * .15 );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .19, .125, .1 ), worn * .72 );
roughnessFactor += worn * .16;
roughnessFactor = clamp` );

	};
	material.customProgramCacheKey = () => 'beaten';
	return material;

}

// The disk lies in the plane that divides the body into left and right: seen from the front it is only a line. Three
// curves are cut out of it, round the head, the breast and the hips, with sharp points between them; the body under it is
// padded to fill them, so that from the side the dancer has the outline of a violin. Its two halves have a colour each.
function disk( c, m, silver, black ) {

	const R = m.disk, size = c.figure.size, middle = m.height - size.chest;
	// How far the cut goes from the axis of the body, at a height above the middle of the disk. Read from the near view.
	const dome = ( y, mid, half ) => Math.sqrt( Math.max( 0, 1 - ( ( y - mid ) / half ) ** 2 * .82 ) );
	const cut = sign => y => {

		if ( y > .117 ) return Math.sqrt( Math.max( 0, .22 ** 2 - ( y - .3 ) ** 2 ) ) + sign * .016;
		if ( y > - .245 ) return sign > 0 ? .04 + .152 * dome( y, - .064, .181 ) : .052 + .124 * dome( y, - .064, .181 );
		return sign > 0 ? .04 + .146 * dome( y, - .39, .145 ) : .052 + .117 * dome( y, - .39, .145 );

	};
	const g = new Group();
	for ( const [ sign, colour, cloud ] of [ [ 1, m.front, .07 ], [ - 1, m.back, .62 ] ] ) {

		const inner = cut( sign );
		const at = ( u, v, off, more = 0 ) => { const y = - R * Math.cos( Math.PI * ( .003 + v * .994 ) ), far = Math.sqrt( Math.max( 0, R * R - y * y ) ), near = Math.min( far, inner( y ) + more ); return [ off, middle + y, sign * ( near + ( far - near ) * u ) ]; };
		const paint = cloudy( colour, cloud );
		for ( const face of [ - .003, .003 ] ) g.add( new Mesh( sheet( ( u, v ) => at( u, v, face ), 14, 320 ), paint ) );
		const line = Array.from( { length: 120 }, ( _, i ) => at( 1, i / 119, 0 ) );
		g.add( new Mesh( tubeAlong( line, .0045, { segments: 240 } ), silver ) );
		// Along the cut runs a broad moulding of metal.
		const from = Math.acos( .52 / R ) / Math.PI, band = sheet( ( u, v ) => { const a = ( u - .5 ) * Math.PI * 1.1; return at( 0, from + v * ( .985 - from ), Math.sin( a ) * .027, Math.cos( a ) * .013 ); }, 12, 420 );
		g.add( new Mesh( band, silver ) );

	}
	c.on( 'chest', g );
	// The padding under it, one skin from the neck to the hips.
	const front = cut( 1 ), back = cut( - 1 );
	const wide = profile( [ [ - .56, .05 ], [ - .5, .118 ], [ - .4, .15 ], [ - .3, .132 ], [ - .235, .118 ], [ - .15, .136 ], [ - .03, .158 ], [ .06, .15 ], [ .115, .1 ], [ .15, .07 ], [ .19, .058 ], [ .215, .056 ] ] );
	const deep = cutAt => y => y > .1 ? MathUtils.lerp( cutAt( .1 ) - .012, .062, MathUtils.smoothstep( y, .1, .17 ) ) : ( cutAt( y ) - .012 ) * ( y < - .46 ? MathUtils.lerp( .62, 1, MathUtils.smoothstep( y, - .56, - .46 ) ) : 1 );
	const f = deep( front ), b = deep( back );
	const trunk = sheet( ( u, v ) => {

		const y = - .56 + v * .775, a = u * TAU, s = Math.sin( a ), k = Math.cos( a );
		// A shallow furrow on each side of the middle, as in a cuirass.
		const furrow = 1 - .05 * Math.exp( - ( ( ( Math.abs( s ) - .32 ) / .12 ) ** 2 ) ) * ( y < .08 && k > 0 ? 1 : 0 );
		return [ s * wide( y ), middle + y, k * ( k > 0 ? f( y ) : b( y ) ) * furrow ];

	}, 72, 200 );
	trunk.computeVertexNormals();
	c.on( 'chest', new Mesh( trunk, black ) );
	// A high collar goes up under the mask.
	c.turned( 'neck', [ [ .096, - .055 ], [ .084, - .02 ], [ .077, .012 ], [ .07, .05 ], [ .064, .1 ], [ .06, .106 ] ], black, { sides: 64, scale: [ 1, 1, 1.08 ], at: [ 0, 0, .006 ] } );

}
// Paint laid on in clouds, as on the film's disks.
function cloudy( colour, amount = .75 ) {

	const material = M.painted( colour, { roughness: .55, specularIntensity: .3, sheen: 0, clearcoat: 0 } );
	const inner = material.onBeforeCompile, light = new Color( colour ).lerp( new Color( '#cfd6e6' ), .55 );
	material.onBeforeCompile = shader => {

		inner( shader );
		shader.fragmentShader = shader.fragmentShader.replace( 'roughnessFactor = clamp', `
float cloud = smoothstep( .3, .85, grainNoise( vGrain * vec3( 1., 3.1, 3.7 ) + 3. ) * .62 + grainNoise( vGrain.xzy * vec3( 1., 7.3, 6.1 ) + 9. ) * .27 + grainNoise( vGrain * vec3( 1., 19., 23. ) ) * .11 );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${ light.toArray().map( v => v.toFixed( 4 ) ).join() } ), cloud * ${ amount.toFixed( 2 ) } );
roughnessFactor = clamp` );

	};
	material.customProgramCacheKey = () => 'cloudy' + colour + amount;
	return material;

}

// Metal with a room of its own goes dark with the stage.
function stageLit( c, material ) {

	const bright = material.envMapIntensity;
	material.onBeforeRender = ( renderer, scene ) => { material.envMapIntensity = bright * Math.min( 1, ( scene.environmentIntensity ?? 1 ) / .75 ); };
	return material;

}

// A pleated cuff round the wrist.
function frill( radius, material ) {

	const geometry = new RingGeometry( .022, radius, 96, 3 ), { position } = geometry.attributes;
	for ( let i = 0; i < position.count; i ++ ) { const x = position.getX( i ), y = position.getY( i ), out = ( Math.hypot( x, y ) - .022 ) / ( radius - .022 ); position.setXYZ( i, x, Math.sin( Math.atan2( y, x ) * 14 ) * .006 * out - out * .006, y ); }
	geometry.computeVertexNormals();
	return new Mesh( geometry, material );

}

function goldHat( c, gold, pale, brown ) {

	// Tall, a little wider above, with a ball over each ear.
	c.turned( 'head', [ [ .084, .112 ], [ .092, .114 ], [ .093, .128 ], [ .083, .15 ], [ .082, .22 ], [ .09, .3 ], [ .088, .335 ], [ .066, .354 ], [ 0, .36 ] ], pale, { sides: 72, at: [ 0, 0, .04 ], scale: [ 1, 1, 1.1 ] } );
	for ( const s of [ - 1, 1 ] ) c.ball( 'head', .031, brown, [ s * .099, .078, .036 ], 32 );

}

// Cords from the edge of the brim to the ankles: together they are an upside-down cone that moves with the steps.
function cords( c, m, material ) {

	const n = m.cords, set = new InstancedMesh( new CylinderGeometry( .0052, .0042, 1, 8 ), material, n ), a = new Vector3(), b = new Vector3(), middle = new Vector3(), q = new Quaternion(), scale = new Vector3( 1, 1, 1 ), matrix = new Matrix4(), up = new Vector3( 0, 1, 0 );
	set.castShadow = set.receiveShadow = true;
	set.frustumCulled = false;
	c.add( set );
	c.moving.push( () => {

		const { waist, Lankle, Rankle } = c.figure.joints;
		for ( let i = 0; i < n; i ++ ) {

			const t = i / n * TAU, x = Math.sin( t ), z = Math.cos( t ), foot = x > 0 ? Lankle : Rankle, side = x > 0 ? 1 : - 1;
			a.set( x * m.brim * .8, - .04, z * m.brim * .8 ).applyQuaternion( waist.quaternion ).add( waist.position );
			// Half of them to each ankle, spread round it.
			const fan = ( side > 0 ? t : TAU - t ) / Math.PI * TAU; // 0..2 pi round the ankle
			b.copy( foot.position ).add( middle.set( side * Math.sin( fan / 2 ) * .047, .05, Math.cos( fan / 2 ) * .047 ) );
			middle.addVectors( a, b ).multiplyScalar( .5 );
			scale.y = a.distanceTo( b );
			q.setFromUnitVectors( up, a.sub( b ).normalize() );
			set.setMatrixAt( i, matrix.compose( middle, q, scale ) );

		}
		set.instanceMatrix.needsUpdate = true;

	} );

}

// The Abstract One's head: a white drop seen in profile and an orange ball, held together by a metal band.
function splitHead( c, scale ) {

	const R = .125, y = .125, g = new Group();
	g.scale.setScalar( scale );
	// White: from the band to its right, coming to a point above.
	const wide = profile( [ [ - .125, 0 ], [ - .115, .05 ], [ - .085, .092 ], [ - .04, .119 ], [ .005, .125 ], [ .05, .114 ], [ .1, .083 ], [ .15, .04 ], [ .192, .002 ] ] );
	const drop = ( x, py, z ) => Math.max( ( Math.hypot( x + .018, z ) - wide( py ) ) * .75, x + .022, - .126 - py, py - .193 );
	const eye = ( x, py, z ) => Math.max( Math.hypot( x + .057, py + .004 ) - .0235, .03 - z );
	const white = new Mesh( mesh( carve( .002, drop, eye ), [ - .17, - .14, - .15, .01, .24, .15 ], .0042 ), M.painted( '#e3ddc2' ) );
	const pit = new Mesh( new SphereGeometry( .088, 32, 24 ), M.cloth( '#0a0706' ) );
	pit.position.set( - .03, - .004, .0 );
	pit.scale.set( .75, 1, 1 );
	const orange = new Mesh( new SphereGeometry( R * .93, 64, 48, 0, TAU, 0, Math.PI / 2 ), M.lacquer( '#d4450f' ) );
	orange.rotation.z = - Math.PI / 2;
	orange.position.x = .022;
	const steel = M.metal( '#8a8684', { roughness: .4 } ), band = new Mesh( new CylinderGeometry( R * 1.02, R * 1.02, .042, 72, 1, true ), steel );
	band.rotation.z = Math.PI / 2;
	const edges = [ - .022, .022 ].map( x => { const e = new Mesh( new TorusGeometry( R * 1.02, .0035, 10, 72 ), M.metal( '#c9c6be' ) ); e.rotation.y = Math.PI / 2; e.position.x = x; return e; } );
	g.add( white, pit, orange, band, ...edges );
	c.on( 'head', g, 0, y, 0 );

}

