// The costumes, after the figurines as they were rebuilt for the television film of about 1968–70 (../DOSSIER.md has the source
// of each part). A costume is a set of named measurements and a way to build it. Its colliders are the outlines the arms cannot
// pass, and its limits what the joints inside it can do: that is where Schlemmer's movements come from.
//
//   { title, dance, performer, measure, figure( m ), build( costume, m ) }

import { BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, LatheGeometry, MathUtils, Matrix4, Mesh, Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { bands, domed, picture, profile, sheet, tubeAlong } from './kit.js';
import { BALL_ARM } from './arms.js';
import { materials as M } from './materials.js';
import { bar, carve, ellipsoid, join, mesh, mirror, smoothMin, sphere } from './sdf.js';
import { fanBonnet, fanSkirt, patchwork, pleatedDisc } from './sewn.js';
import { swing } from './figure.js';

const WOMAN = { height: 1.68 }, MAN = { height: 1.76, shoulders: .096, hips: .05 };
// Black tricot is meant to vanish against the dark, so it has next to no edge light.
const LEOTARD = { sheen: .08 }, BLACK = '#0c0809', TIGHTS = '#cfc4b4';
const TAU = Math.PI * 2;
const smoothMax = ( a, b, k ) => - smoothMin( - a, - b, k );

// Hands of a padded arm; the pads of the forearm are added by the costume.
const HANDS = [ [ 'wrist', 'fingers', 1, .016 ], [ 'wrist', 'fingers', .45, .026 ], [ 'wrist', 'fingers', 0, .032 ] ];
// Rows of [ place, across, deep, forward ] as the outline of a trunk.
const across = rows => { const lines = [ 1, 2, 3 ].map( k => profile( rows.map( row => [ row[ 0 ], row[ k ] ?? 0 ] ) ) ); return s => lines.map( line => line( s ) ); };

// The body in a leotard, for the figures whose own outline is seen. Rows run from the neck down.
const BODY = {
	woman: [ [ 0, .05, .05 ], [ .035, .066, .056 ], [ .075, .125, .064 ], [ .11, .153, .074 ], [ .2, .155, .092, .008 ], [ .36, .148, .112, .02 ], [ .5, .128, .096, .012 ], [ .6, .118, .088, .004 ], [ .72, .145, .1, - .004 ], [ .86, .166, .113, - .014 ], [ .96, .12, .095, - .008 ], [ 1, .03, .05 ] ],
	man: [ [ 0, .056, .056 ], [ .035, .078, .062 ], [ .075, .145, .072 ], [ .11, .172, .084 ], [ .2, .176, .102, .004 ], [ .36, .168, .115, .01 ], [ .5, .15, .102, .006 ], [ .6, .142, .096 ], [ .72, .15, .1, - .004 ], [ .86, .16, .11, - .012 ], [ .96, .115, .092, - .008 ], [ 1, .03, .05 ] ]
};

export const COSTUMES = {

	// ----- Yellow -----------------------------------------------------------

	rundrock: {
		title: 'Round Skirt', dance: 'Yellow 1 and 2', performer: 'woman',
		// Read from the close view at 1:43–1:50 of the film, taking 62 mm between the pupils. base is the bodice's lower edge.
		measure: { height: 1.75, skirt: .69, drop: .31, base: .166, waist: .121, bust: .163, across: .1725, brim: .148, sleeve: .054 },
		figure: m => ( {
			proportions: { ...WOMAN, height: m.height, shoulder: .765, shoulders: .108 }, pointe: true, hipShare: .85,
			limits: { bend: [ - 8, 50 ], twist: [ - 25, 25 ], Lus: [ - 20, 115 ], Rus: [ - 20, 115 ] },
			// The bodice and the skirt are one stiff piece: where the trunk goes, the skirt goes.
			colliders: [
				{ joint: 'waist', outline: [ [ 0, - .05 ], [ m.base, - .07 ], [ m.skirt * .5, - .108 ], [ m.skirt * .8, - .19 ], [ m.skirt, - m.drop + .02 ], [ m.skirt, - m.drop - .03 ], [ 0, - m.drop ] ] },
				{ joint: 'chest', outline: [ [ 0, .22 ], [ .07, .22 ], [ m.across, .16 ], [ m.bust, .06 ], [ .135, - .05 ], [ m.waist + .004, - .12 ], [ m.base, - .2 ], [ m.base, - .236 ], [ 0, - .236 ] ] }
			]
		} ),
		build( c, m ) {

			const blue = '#5a86d6', white = '#dddcd6';
			// The bodice: a hard shell cut straight down at the arms, narrow at the waist and flared below. A round breastplate
			// stands proud of it, blue, on a white yoke. Seen from behind it has the same colours.
			const half = profile( [ [ - .24, m.base - .012 ], [ - .2, .146 ], [ - .165, .128 ], [ - .124, m.waist ], [ - .056, .133 ], [ .006, .152 ], [ .064, m.bust ], [ .16, m.across ], [ .24, m.across ] ] );
			const shell = ( x, y, z ) => {

				const w = half( y ), d = ( Math.hypot( x / w, z / ( w * .8 ) ) - 1 ) * w * .8, yoke = .2 - Math.max( 0, Math.abs( x ) - .07 ) * .36 - z * z * 1.5;
				const plate = ( Math.hypot( x / .153, ( y - .06 ) / ( y > .06 ? .15 : .152 ), ( z - .012 ) / .143 ) - 1 ) * .143;
				const trunk = smoothMin( Math.max( d, - .235 - y ), plate, .004 );
				return smoothMin( smoothMax( trunk, y - yoke, .009 ), Math.max( Math.hypot( x, z + .02 ) - .074, Math.abs( y - .2 ) - .024 ) - .002, .003 );

			};
			const bodice = mesh( shell, [ - .19, - .24, - .16, .19, .235, .175 ], .004 );
			flatPicture( bodice, M.painted( undefined, { clearcoat: .55, clearcoatRoughness: .3, roughness: .4 } ), [ - .19, - .24, .38, .48 ], ( x, y ) => y < .06 || Math.hypot( x / .156, ( y - .06 ) / .137 ) < 1 ? blue : white, c, 'chest' );
			// Small buttons down the seams at the sides.
			const dark = M.lacquer( '#3a3440' );
			for ( const s of [ - 1, 1 ] ) for ( const y of [ 0, - .053, - .115, - .168 ] ) c.ball( 'chest', .0042, dark, [ s * ( half( y ) + .0015 ), y, 0 ], 16 );
			// Its foot, a smooth band, stays with the skirt.
			c.turned( 'waist', [ [ m.base - .02, - .038 ], [ m.base - .004, - .043 ], [ m.base, - .048, 1 ], [ m.base, - .08 ] ], M.painted( blue, { clearcoat: .55, clearcoatRoughness: .3, roughness: .4 } ), { scale: [ 1, 1, .84 ] } );
			// The skirt: a wide shallow bell of painted rings, open below.
			const rings = bands( [ [ .06, '#5c55b8' ], [ .2, '#5470cc' ], [ .27, '#8fb0e6' ], [ .335, '#b9ad7a' ], [ .4, '#bfc7cc' ], [ .47, '#9db9e6' ], [ .545, '#5577cf' ], [ .59, '#a9b4c8' ], [ .665, '#bfc7cc' ], [ .7, '#9c9b86' ], [ .75, '#8fb0e6' ], [ .81, '#5477cf' ], [ .85, '#a2aab4' ], [ .955, '#bfc7cc' ], [ .975, '#d88a45' ], [ 1, '#cd7442' ] ], .035 );
			const top = [ [ .11, - .066 ], [ m.base, - .076 ], [ m.skirt * .5, - .114 ], [ m.skirt * .8, - .2 ], [ m.skirt * .95, - .272 ], [ m.skirt, - m.drop, 1 ] ];
			c.turned( 'waist', top, M.lacquer(), { paint: t => rings( t ), sides: 160, detail: 16 } );
			c.turned( 'waist', [ ...top ].reverse().map( ( [ r, y ] ) => [ Math.max( 0, r - .008 ), y - .012 ] ), M.painted( '#d8cdb6' ), { sides: 96 } );
			c.ring( 'waist', m.skirt - .001, .011, M.lacquer( '#cd7442' ), [ 0, - m.drop - .004, 0 ], { sides: 160 } );
			// The hat: a rolled yellow brim and a striped dome with a ball.
			hat( c, { brim: m.brim } );
			c.head( { paint: { skin: '#b88a74', white: '#cddad3', brow: '#8d9a94', lips: '#8f8582', eye: '#33241f', mask: [ .078, .103 ] } } );
			c.throat( '#c79a84', .049, .75 );
			c.arms( M.sleeve( '#adb0b6' ), { upper: m.sleeve, elbow: m.sleeve * .85, fore: m.sleeve * .8, wrist: .036, fillet: .075 } );
			c.hands( 'mitten', M.cloth( '#adb0b6' ), undefined, 1.12 );
			c.legs( M.sleeve( '#bfb2a5' ) );
			c.shoes( 'pointe', M.leather( '#7d6f86' ) );

		}
	},

	taucher: {
		title: 'Diver', dance: 'Yellow 2', performer: 'man',
		// far: how large the features of the face are drawn, less than 1 for a close view that should look as through a long lens.
		// face: how far round the silver goes (radians). near: 1 for the height and the colours of the film's one close view.
		measure: { head: .26, far: 1, face: 1.05, near: 0, shoulder: .32, fringe: .37, count: 58, girth: .315, hem: .152, rings: 7 },
		figure: m => ( { proportions: { ...MAN, height: m.near ? 1.7 : 1.83, foot: .118 }, hipShare: .3, limits: { bend: [ - 5, 14 ], lean: [ - 6, 6 ], stance: [ .02, .08 ], reach: [ 0, 0 ] } } ),
		build( c, m ) {

			const dark = M.cloth( '#17132a' ), R = m.head;
			diverHead( c, R, m );
			// Shoulders and trunk in one dark bell, then a cone of white hoops with dark cord between.
			c.turned( 'chest', [ [ .1, .2 ], [ .104, .165 ], [ .14, .145 ], [ m.shoulder * .68, .105 ], [ m.shoulder * .9, .062 ], [ m.shoulder, .02 ], [ m.shoulder * .97, - .02 ], [ m.shoulder * .92, - .2 ], [ m.shoulder * .95, - .45 ] ], dark );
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
			c.legs( M.sleeve( BLACK, LEOTARD ), { start: .5 } );
			c.shoes( 'shoe', M.leather( '#241d28' ) );

		}
	},

	zylinder: {
		title: 'Cylinder Man', dance: 'Yellow 3', performer: 'man',
		measure: { collar: .35, body: .175, peplum: .415, leg: .115, sleeve: .052, thick: .82, flat: .54 }, // the barrel is a little flat, the two cones are far narrower from the side
		figure: m => ( {
			proportions: { ...MAN, shoulder: .758, shoulders: .145, hips: .056 }, hipShare: .5,
			// The hard parts leave the elbows and quarter turns, and little else.
			limits: { bend: [ - 4, 6 ], lean: [ - 4, 4 ], twist: [ - 6, 6 ], Lur: [ 4, 46 ], Rur: [ 4, 46 ], stance: [ .05, .13 ] },
			colliders: [
				{ joint: 'chest', deep: m.thick, outline: [ [ 0, .16 ], [ m.body, .16 ], [ m.body, - .255 ], [ 0, - .255 ] ] },
				{ joint: 'hips', deep: m.flat, outline: [ [ 0, .03 ], [ m.body, .03 ], [ m.peplum, - .16 ], [ m.peplum, - .19 ], [ 0, - .19 ] ] }
			]
		} ),
		build( c, m ) {

			const white = () => M.painted( '#dbe5e4', { clearcoat: .3 } ), shell = white();
			// Round where it meets the neck or the barrel, and more and more oval towards its edge.
			const oval = ( mesh, inner, outer, start ) => {

				const at = mesh.geometry.attributes.position;
				for ( let i = 0; i < at.count; i ++ ) at.setZ( i, at.getZ( i ) * MathUtils.lerp( start, m.flat, MathUtils.clamp( ( Math.hypot( at.getX( i ), at.getZ( i ) ) - inner ) / ( outer - inner ), 0, 1 ) ) );
				mesh.geometry.computeVertexNormals();

			};
			c.head( { paint: { brow: '#2a1f1c', lips: '#a2584f' } } );
			hood( c, '#c8463c', { cheeks: true, neck: false } );
			// The cap rises to a dotted ball.
			c.turned( 'head', [ [ .07, .19 ], [ .054, .208 ], [ .026, .222 ], [ .012, .234 ], [ .012, .246 ] ], M.cloth( '#c8463c' ), { at: [ 0, 0, - .012 ], sides: 48 } );
			dotted( c, 'head', .032, '#c23b2c', '#2a1512', [ 0, .27, - .012 ] );
			c.throat( '#c99a80', .054, .7 );
			// A wide flat cone round the neck.
			oval( c.turned( 'neck', [ [ .066, .04, 1 ], [ .074, .042 ], [ m.collar * .5, - .012 ], [ m.collar * .8, - .062 ], [ m.collar, - .105, 1 ], [ m.collar - .002, - .111, 1 ], [ m.collar * .8, - .071 ], [ m.collar * .5, - .021 ], [ .07, .03 ] ], shell, { sides: 128 } ), .07, m.collar, 1 );
			// The barrel, and the cone below it.
			const blue = M.lacquer( '#1f3fae', { clearcoatRoughness: .12, roughness: .3 } );
			c.turned( 'chest', [ [ .1, .158 ], [ m.body - .006, .156 ], [ m.body, .148, 1 ], [ m.body, - .262, 1 ], [ .12, - .262 ] ], blue, { sides: 128, scale: [ 1, 1, m.thick ] } );
			// Thin dark lines run down it, thirteen in all.
			for ( let i = 0, line = M.lacquer( '#4a3550' ); i < 13; i ++ ) { const a = ( i + .5 ) / 13 * TAU, bar = new Mesh( new CylinderGeometry( .0021, .0021, .4, 8 ), line ); c.on( 'chest', bar, Math.sin( a ) * m.body, - .055, Math.cos( a ) * m.body * m.thick ); }
			oval( c.turned( 'hips', [ [ m.body - .008, .042, 1 ], [ m.body + .008, .028 ], [ m.peplum * .72, - .075 ], [ m.peplum, - .172, 1 ], [ m.peplum - .003, - .178, 1 ], [ m.peplum * .7, - .085 ], [ .15, .01 ] ], shell, { sides: 128 } ), m.body, m.peplum, m.thick );
			// Upper arms in hard shells that leave the elbow free.
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'shoulder', side + 'elbow' ], { material: M.sleeve( '#dae4e3', { roughness: .5, sheen: 0, clearcoat: .3 } ), start: - .15, end: .93, rings: 30, sides: 36, dome: true, shape: s => domed( profile( [ [ 0, m.sleeve ], [ .5, m.sleeve * 1.04 ], [ 1, m.sleeve * 1.12 ] ] ), s, - .15 ) } );
			c.arms( M.sleeve( '#d8e2e1' ), { upper: .042, elbow: .04, fore: .042, wrist: .028 } );
			c.hands( 'flat', M.cloth( '#eef0ea' ), undefined, 1.06 );
			// Trousers like two long cones, stiff enough to hide the knee.
			const cone = profile( [ [ 0, m.leg * .96 ], [ .3, m.leg * .92 ], [ .6, m.leg * .78 ], [ 1, m.leg * .6 ] ] ), brown = M.sleeve( '#a8602a' ), hip = c.figure.size.hips - .003;
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'hip', side + 'ankle' ], { material: brown, start: .045, end: .94, rings: 44, sides: 44, fillet: .14, shape: ( s, a ) => { const r = cone( s ), inner = Math.cos( a ) * ( side === 'L' ? - 1 : 1 ) > 0; return [ inner ? Math.min( r, hip ) : r * 1.05, r * 1.06 ]; } } );
			c.shoes( 'shoe', M.leather( '#6d6590' ) );

		}
	},

	kugelrock: {
		title: 'Ball Skirt', dance: 'Yellow 3', performer: 'woman',
		measure: { skirt: .335, high: .294, bodice: .17, waist: .138, dome: .056, sleeve: .062 },
		figure: m => ( {
			proportions: { ...WOMAN, height: 1.71, shoulders: .104, shoulder: .792 }, hipShare: .6,
			limits: { bend: [ - 4, 8 ], lean: [ - 5, 5 ], twist: [ - 8, 8 ], Lur: [ 8, 60 ], Rur: [ 8, 60 ] },
			colliders: [
				{ joint: 'hips', outline: [ [ 0, .13 ], [ .16, .115 ], [ .27, .03 ], [ m.skirt, - .1 ], [ m.skirt, - .24 ], [ m.skirt * .8, - .4 ], [ 0, - .46 ] ] },
				{ joint: 'chest', outline: [ [ 0, .17 ], [ .12, .16 ], [ m.bodice, .05 ], [ m.waist, - .14 ], [ 0, - .16 ] ] }
			]
		} ),
		build( c, m ) {

			const red = M.lacquer( '#c8341c' );
			c.head( { paint: { brow: '#1c1412', lips: '#8f4a42' } } );
			// A small dark hat with a rolled edge and a tail behind.
			hood( c, '#2a1714', { neck: false } );
			const felt = M.cloth( '#24130f' ), brim = lying( .096, .011, felt );
			const hat = new Group();
			hat.add( brim, mesh2( [ [ .1, - .004 ], ...Array.from( { length: 25 }, ( _, i ) => [ .1 * Math.cos( i * Math.PI / 48 ) ** .85, .012 + .101 * Math.sin( i * Math.PI / 48 ) ] ) ], felt ), new Mesh( tubeAlong( [ [ 0, 0, - .09 ], [ 0, - .012, - .125 ], [ 0, - .05, - .142 ], [ 0, - .075, - .165 ] ], .009, { segments: 32 } ), felt ) );
			const knob = new Mesh( new SphereGeometry( .0135, 20, 16 ), felt );
			knob.position.set( 0, - .078, - .168 );
			hat.add( knob );
			c.on( 'head', hat, 0, .128, - .006 ).rotation.x = - .12;
			c.throat( '#c99a80', .048, .5 );
			// A hard white bodice with five red domes.
			const deep = .82, outline = [ [ .063, .222, 1 ], [ .067, .212 ], [ .112, .178 ], [ m.bodice * .98, .12 ], [ m.bodice, .04 ], [ m.bodice * .93, - .06 ], [ m.waist, - .15 ], [ m.waist * 1.06, - .185, 1 ] ];
			const bodice = c.turned( 'chest', outline, M.painted( '#dbe4e2', { clearcoat: .35 } ), { scale: [ 1, 1, deep ] } ).geometry;
			// Towards the top it leans back, to stand round the neck.
			for ( let i = 0, at = bodice.attributes.position; i < at.count; i ++ ) at.setZ( i, at.getZ( i ) - .036 * MathUtils.smoothstep( at.getY( i ), .1, .22 ) );
			bodice.computeVertexNormals();
			const wide = profile( [ [ - .15, m.waist ], [ - .06, m.bodice * .93 ], [ .04, m.bodice ], [ .11, m.bodice * .97 ], [ .178, .1 ] ] );
			for ( const [ x, y, r ] of [ [ 0, .158, .84 ], [ - .116, .04, 1 ], [ 0, .044, 1 ], [ .116, .04, 1 ], [ 0, - .078, .98 ] ] ) {

				const w = wide( y ), z = Math.sqrt( 1 - ( x / w ) ** 2 ) * w * deep, dome = new Mesh( new SphereGeometry( m.dome * r, 48, 24, 0, TAU, 0, Math.PI / 2 ), red ), slope = ( wide( y + .01 ) - wide( y - .01 ) ) / .02;
				dome.scale.y = .62;
				dome.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), new Vector3( x / ( w * w ), - slope / w, z / ( w * w * deep * deep ) ).normalize() );
				c.on( 'chest', dome, x, y, z - .002 );

			}
			// The skirt is a ball, a little flat above and below.
			c.turned( 'hips', Array.from( { length: 25 }, ( _, i ) => { const a = ( .11 + i / 24 * .8 ) * Math.PI; return [ m.skirt * Math.sin( a ) ** .74, - .165 + m.high * Math.cos( a ) ]; } ), M.painted( '#cbaaa5', { roughness: .4, clearcoat: .35, clearcoatRoughness: .35 } ), { sides: 128, detail: 3 } );
			c.ring( 'waist', m.waist * 1.05, .008, M.painted( '#dbe4e2' ), [ 0, .012, 0 ], { sides: 64 } ).scale.z = deep;
			// Short hard sleeves, cut open over the elbow.
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'shoulder', side + 'elbow' ], { material: M.sleeve( '#dae3e1', { roughness: .5, sheen: 0, clearcoat: .3 } ), start: - .19, end: .95, rings: 30, sides: 36, dome: true, shape: s => domed( profile( [ [ 0, m.sleeve ], [ .5, m.sleeve * 1.05 ], [ 1, m.sleeve * 1.12 ] ] ), s, - .19 ) } );
			c.arms( M.sleeve( '#d8e1df' ), { upper: .04, elbow: .038, fore: .037, wrist: .026 } );
			c.hands( 'flat', M.cloth( '#eceee8' ), undefined, .98 );
			c.legs( M.sleeve( '#d6dedb' ) );
			c.shoes( 'slipper', M.leather( '#b5381f' ) );

		}
	},

	kugelhaende: {
		title: 'Ball Hands', dance: 'Yellow 4', performer: 'man',
		measure: { ball: .22, head: .51, chest: .237, belt: .205, leg: .13 },
		figure: () => ( {
			proportions: { ...MAN, height: BALL_ARM.height, hips: .056, neck: .87, head: .9128, shoulder: BALL_ARM.shoulder, shoulders: BALL_ARM.shoulders, upperArm: BALL_ARM.upper, foreArm: BALL_ARM.fore }, hipShare: .5,
			// The hands are inside the great balls, and it is these that meet the chest.
			probes: [ [ 'wrist', 'wrist', 0, .229 ] ],
			colliders: [ { joint: 'chest', outline: [ [ 0, .31 ], [ .075, .31 ], [ .19, .235 ], [ .237, .14 ], [ .222, .05 ], [ .19, - .04 ], [ .145, - .11 ], [ .2, - .165 ], [ 0, - .165 ] ] }, { joint: 'hips', outline: [ [ 0, .1 ], [ .205, .1 ], [ .256, .055 ], [ .205, .01 ], [ 0, .01 ] ] } ],
			limits: { bend: [ - 18, 14 ], lean: [ - 8, 8 ], twist: [ - 30, 30 ], nod: [ - 8, 8 ], tilt: [ - 8, 8 ], look: [ - 75, 75 ], stance: [ .036, .07 ], plie: [ 0, .1 ] }
		} ),
		build( c, m ) {

			const red = '#bf2314', blue = '#2f4aa4';
			longMask( c, m.head );
			// The chest: a white ball sprinkled with red and blue, drawn in at the waist.
			const spots = speckles();
			c.turned( 'chest', [ [ .07, .305 ], [ .13, .284 ], [ m.chest * .81, .232 ], [ m.chest, .14 ], [ m.chest * .935, .05 ], [ m.chest * .8, - .04 ], [ .145, - .108 ], [ .152, - .138 ], [ .2, - .165 ] ], M.painted(), {
				detail: 60, sides: 420, paint: ( t, y, r, a ) => spots( a, y, r )
			} );
			c.turned( 'chest', [ [ .04, .352 ], [ .052, .347 ], [ .056, .29 ] ], M.cloth( '#eceae0' ) );
			c.ring( 'hips', m.belt, .051, M.lacquer( '#e08c18' ), [ 0, .055, 0 ], { flat: .84 } );
			c.turned( 'hips', [ [ .14, .1 ], [ .19, .05 ], [ .17, - .01 ], [ .1, - .075 ], [ .0, - .1 ] ], M.cloth( '#e9dfae' ) );
			// The legs: two halves of one stiff cone, nearly as deep as they are wide together.
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'hip', side + 'ankle' ], {
				material: M.sleeve( '#b7b6b8' ), rings: 40, sides: 44, start: - .02, end: .97,
				shape: ( s, a ) => { const t = Math.min( 1, Math.max( 0, s ) ), inner = Math.cos( a ) * ( side === 'L' ? 1 : - 1 ) < 0; return [ inner ? .093 - .049 * t : m.leg * 1.12 - .088 * t, m.leg * 1.44 - .122 * t ]; }
			} );
			c.shoes( 'shoe', M.leather( '#c4c2bb' ) );
			c.arms( M.sleeve( '#dfe4e0' ), { upper: .062, elbow: .056, fore: .05, wrist: .05, end: .8 } );
			// A great ball for each hand, with three smaller ones growing out of it, each half sunk in the one before.
			for ( const [ side, own, other ] of [ [ 'R', red, blue ], [ 'L', blue, red ] ] ) {

				const g = new Group(), s = side === 'L' ? 1 : - 1;
				const add = ( r, colour, d ) => { const b = new Mesh( new SphereGeometry( r, 64, 48 ), M.lacquer( colour, { roughness: .42, clearcoat: .7, clearcoatRoughness: .16 } ) ); b.position.set( 0, - d, 0 ); g.add( b ); };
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
			proportions: { ...MAN, height: 1.74, hips: .064, shoulders: .116, shoulder: .8, neck: .845 }, hipShare: .4,
			probes: [ ...HANDS, [ 'elbow', 'wrist', .45, .082 ], [ 'elbow', 'wrist', 0, .07 ] ],
			limits: { bend: [ - 6, 10 ], stance: [ .055, .3 ], twist: [ - 14, 14 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .15 ], [ .1, .14 ], [ .17, .04 ], [ .15, - .14 ], [ 0, - .16 ] ] }, { joint: 'hips', outline: [ [ 0, .1 ], [ .16, .09 ], [ .262, - .03 ], [ .264, - .16 ], [ 0, - .2 ] ] } ]
		} ),
		build( c, m ) {

			const cream = '#dfd097', beige = '#c9ab7c', terra = '#a9481f', olive = '#93803f', lilac = '#7f7391', plum = '#52202c', moss = '#7d9080', pink = '#b75f4b', pale = '#d6cbab', wine = '#8c2f23', grey = '#8f8d92', slate = '#6e7f8c', teal = '#66827e';
			c.head( { paint: { skin: '#b98a72', brow: '#2c1d18' } } );
			c.throat( '#b98a72', .054, .5 );
			// The turban: half pale, half brown, with a horn on either side.
			const turban = join( .026, ellipsoid( 0, .192, - .018, .12, .084, .126 ), ellipsoid( 0, .252, - .034, .104, .07, .102 ), mirror( ellipsoid( .092, .294, - .02, .024, .03, .028 ) ), mirror( ellipsoid( .088, .172, .02, .044, .044, .064 ) ) );
			const wrapped = mesh( carve( .008, turban, ellipsoid( 0, .06, .05, .079, .098, .115 ) ), [ - .16, .08, - .17, .16, .36, .16 ], .0042 );
			flatPicture( wrapped, M.cloth( '#ffffff' ), [ - .16, .08, .32, .28 ], ( x, y ) => { const line = Math.abs( x - .004 * Math.sin( y * 40 ) ); return line < .0018 ? '#4a2a20' : x < 0 ? '#cfae86' : terra; }, c, 'head' );
			hood( c, '#6b3a24', { neck: false } );
			patchwork( c, [ 'neck', 'chest', 'waist', 'hips', 'crotch' ], {
				start: .02, end: 1, rings: 90, sides: 96, fillet: .07, long: .55, deep: .055,
				shape: across( [ [ 0, .054, .056 ], [ .03, .078, .068 ], [ .07, .142, .086 ], [ .12, .186, .106 ], [ .22, .196, .126, .006 ], [ .36, .182, .138, .012 ], [ .5, .164, .128, .01 ], [ .62, .154, .12, .006 ], [ .78, .134, .128, .006 ], [ .9, .09, .105, .004 ], [ 1, .02, .05 ] ] ),
				parts: [ { to: 2, colours: [ olive, terra, pale, grey, cream, moss, plum, cream, plum, beige ], seams: [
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
			c.hands( 'flat', M.skin( { color: new Color( '#ece8d6' ) } ), undefined, 1.02 );
			c.shoes( 'shoe', M.leather( '#b04426' ), M.leather( '#dcd8c6' ) );

		}
	},

	// ----- Rose -------------------------------------------------------------

	faltenrock: {
		title: 'Dancer in White', dance: 'Rose 1', performer: 'woman',
		measure: { disc: .485, high: .1, tilt: 63, roll: - 11, pleats: 60, fold: .011 },
		figure: m => ( {
			proportions: WOMAN, pointe: true, hipShare: .85,
			limits: { bend: [ - 10, 14 ], lean: [ - 10, 10 ] },
			// The skirt is one stiff plate that stands up behind her: the arms stay before it.
			colliders: [ { joint: 'hips', tilt: [ m.tilt, m.roll ], at: m.high, outline: [ [ 0, .02 ], [ m.disc, .02 ], [ m.disc, - .6 ], [ 0, - .6 ] ] }, { joint: 'chest', outline: [ [ 0, .15 ], [ .11, .14 ], [ .135, .04 ], [ .11, - .14 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			const flesh = '#dfc4b2', pale = '#d8dace', skin = M.sleeve( pale );
			c.head( { paint: { skin: flesh, white: '#f0ece2', brow: '#2b1d19', lips: '#b04a3c' } } );
			// Pale curls, and a crown of short red pins that end in balls, with pale points between them.
			const curls = {}, base = new Object3D(), golden = Math.PI * ( 3 - Math.sqrt( 5 ) );
			for ( let i = 0; i < 130; i ++ ) {

				const y = 1 - ( i + .5 ) / 130 * 2, ring = Math.sqrt( 1 - y * y ), a = i * golden, x = Math.cos( a ) * ring, z = Math.sin( a ) * ring;
				if ( z > .42 && y < .66 || y < - .66 ) continue;
				base.position.set( x * .092, .118 + y * .1, - .016 + z * .104 );
				base.scale.setScalar( .0165 + .004 * ( i * 7 % 3 ) );
				base.updateMatrix();
				( curls.c ??= [] ).push( base.matrix.clone() );

			}
			many( c, 'head', curls, { c: '#e9dcc0' }, 18, colour => M.cloth( colour ) );
			hood( c, '#d9c8a6', { neck: false } );
			const red = M.lacquer( '#c22c1c' ), gold = M.lacquer( '#dd8a2a' );
			const point = M.cloth( '#f3c79e' );
			for ( const [ a, back ] of [ [ - 82, .1 ], [ - 42, .22 ], [ 0, .3 ], [ 42, .22 ], [ 82, .1 ], [ - 62, - .9 ], [ 0, - .9 ], [ 62, - .9 ] ] ) {

				const pin = new Group(), stem = new Mesh( new CylinderGeometry( .015, .0075, .04, 20 ), red ), ball = new Mesh( new SphereGeometry( .0165, 28, 20 ), M.lacquer( '#b81f3c' ) ), dot = new Mesh( new SphereGeometry( .007, 16, 12 ), gold );
				stem.position.y = .112;
				ball.position.y = .138;
				dot.position.y = .1555;
				pin.add( stem, ball, dot );
				pin.rotation.set( back, 0, - a / 180 * Math.PI, 'XZY' );
				c.on( 'head', pin, 0, .122, - .012 );

			}
			for ( const [ a, back ] of [ [ - 62, .15 ], [ - 21, .27 ], [ 21, .27 ], [ 62, .15 ], [ - 30, - .9 ], [ 30, - .9 ] ] ) {

				const petal = new Group(), one = new Mesh( new ConeGeometry( .024, .058, 28 ), point );
				one.position.y = .122;
				one.scale.z = .5;
				petal.add( one );
				petal.rotation.set( back, 0, - a / 180 * Math.PI, 'XZY' );
				c.on( 'head', petal, 0, .122, - .012 );

			}
			c.throat( '#dccdbd', .046, .62 );
			c.ring( 'neck', .0525, .0055, M.cloth( '#c23322' ), [ 0, .026, - .025 ], { sides: 64 } );
			// The bodice: orange, with dark lines that draw together at the waist, scalloped above, pointed below, a bead at each end.
			const ground = new Color( '#ee9a58' ), gilt = new Color( '#e9b469' ), dark = new Color( '#8a3216' ), core = new Color( '#c65f28' ), bead = new Color( '#4f1a10' ), shine = new Color( '#d9a04a' );
			const run = [ () => 0, profile( [ [ .1, .56 ], [ .3, .42 ], [ .52, .27 ], [ .66, .34 ], [ .8, .5 ] ] ), profile( [ [ .1, 1.12 ], [ .3, .92 ], [ .52, .68 ], [ .66, .78 ], [ .8, 1.0 ] ] ), profile( [ [ .1, 1.75 ], [ .52, 1.35 ], [ .8, 1.7 ] ] ), () => 2.4 ];
			const silk = picture( M.sleeve( '#ffffff', { roughness: .6 } ), 1024, 768, ( u, v ) => {

				const turned = ( ( u - .25 + 1.5 ) % 1 - .5 ) * TAU, a = Math.abs( turned ), at = run.map( line => line( v ) ), k = at.reduce( ( best, x, i ) => Math.abs( a - x ) < Math.abs( a - at[ best ] ) ? i : best, 0 ), off = Math.abs( a - at[ k ] ) * .145;
				const upper = .152 + .012 * Math.cos( Math.min( 1, off / .033 ) * Math.PI + Math.PI ) - .012, lower = Math.max( .66, .775 - a * .07 );
				for ( const [ place, size ] of [ [ upper + .012, .0088 ], [ lower - .012, .0078 ] ] ) { const d = Math.hypot( off, ( v - place ) * .58 ); if ( k < 4 && d < size ) return d < size * .42 ? shine : bead; }
				if ( v < upper ) return pale;
				if ( v > lower ) return '#c3dcd3';
				return off < .003 ? core : off < .0092 ? dark : a > at[ Math.min( 2, at.length - 1 ) ] ? gilt : ground;

			} );
			const trunk = c.trunk( silk, { rows: BODY.woman, start: .06 } );
			trunk.name = 'Bodice';
			c.arms( skin, { yoke: true, upper: .04, elbow: .033, fore: .033, wrist: .022 } );
			c.hands( 'flat', M.skin( { color: new Color( pale ) } ), undefined, .94 );
			// The skirt.
			const plate = new Group(), pleated = new Mesh( pleatedDisc( m.disc, .085, m.pleats, m.fold ), M.cloth( '#c3dcd3', { roughness: .8 } ) );
			plate.add( pleated );
			plate.rotation.set( m.tilt / 180 * Math.PI, 0, m.roll / 180 * Math.PI, 'ZXY' );
			c.on( 'hips', plate, 0, m.high, .06 );
			c.legs( M.sleeve( '#d2bbb4' ), { start: .06 } );
			c.shoes( 'pointe', M.leather( '#dba77a' ) );

		}
	},

	faecher: {
		title: 'Dancer in Green', dance: 'Rose 2', performer: 'woman',
		measure: { skirt: .58, low: - .15, open: 33, folds: 5, bonnet: .212 },
		figure: m => ( {
			proportions: { ...WOMAN, foot: .094 }, hipShare: .85,
			limits: { bend: [ - 4, 30 ], lean: [ - 6, 6 ], twist: [ - 14, 14 ] },
			colliders: [
				{ joint: 'hips', tilt: [ m.open, 0 ], at: m.low * Math.cos( m.open / 180 * Math.PI ) + m.skirt * Math.sin( m.open / 180 * Math.PI ), outline: [ [ 0, .018 ], [ m.skirt, .018 ], [ m.skirt, - .14 ], [ 0, - .14 ] ] },
				{ joint: 'chest', outline: [ [ 0, .16 ], [ .12, .15 ], [ .15, .05 ], [ .115, - .14 ], [ 0, - .16 ] ] }
			]
		} ),
		build( c, m ) {

			const paper = M.cloth( '#cdeabc', { roughness: .7 } ), sand = '#c4ad84';
			c.head( { paint: { skin: '#dfd9c0', white: '#eeeadc', brow: '#eeeadc', lips: '#b9a58e', dark: true } } );
			c.throat( '#dfd9c0', .047, .55 );
			fanBonnet( c, { reach: m.bonnet, wide: .165, folds: 9, from: 44, to: 222 }, paper );
			hood( c, '#cfdcaa', { neck: false } );
			// The bodice glitters.
			c.turned( 'chest', [ [ .06, .195 ], [ .078, .175 ], [ .13, .15 ], [ .156, .06 ], [ .146, - .03 ], [ .117, - .13 ], [ .122, - .2 ], [ .13, - .27 ] ], M.painted( '#d3e47e', { roughness: .32, sheen: .4, clearcoat: .5, clearcoatRoughness: .35 } ), { scale: [ 1, 1, .8 ], detail: 12 } );
			c.arms( M.sleeve( '#d3cb9e' ), { yoke: true, upper: .046, elbow: .037, fore: .035, wrist: .025 } );
			c.hands( 'flat', M.skin( { color: new Color( '#dcd3b2' ) } ), undefined, .95 );
			fanSkirt( c, 'hips', { radius: m.skirt, low: m.low, open: m.open, folds: m.folds }, paper, M.cloth( '#b4d2a4' ) );
			c.legs( M.sleeve( sand ) );
			c.shoes( 'slipper', M.leather( '#cbb48c' ) );

		}
	},

	gruener: {
		title: 'Man in Green', dance: 'Rose 2', performer: 'man',
		measure: { shoulder: .11, fore: .084, thigh: .14, calf: .1 },
		figure: () => ( {
			proportions: { ...MAN, height: 1.72, hips: .062, shoulders: .13, shoulder: .79 }, hipShare: .4,
			probes: [ ...HANDS, [ 'elbow', 'wrist', .45, .082 ], [ 'elbow', 'wrist', 0, .07 ] ],
			limits: { bend: [ - 6, 22 ], stance: [ .055, .3 ], twist: [ - 14, 14 ], Lur: [ 20, 110 ], Rur: [ 20, 110 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .16 ], [ .12, .15 ], [ .2, .05 ], [ .17, - .14 ], [ 0, - .18 ] ] }, { joint: 'hips', outline: [ [ 0, .1 ], [ .15, .1 ], [ .23, 0 ], [ .235, - .16 ], [ 0, - .2 ] ] } ]
		} ),
		build( c, m ) {

			const pale = '#adc3a4', dark = '#5b5663', light = '#c0d4b6';
			c.head( { paint: { skin: '#dcd8c4', white: '#e9e6d6', brow: '#e9e6d6', lips: '#a89a88' } } );
			// Black goggles set aslant.
			for ( const s of [ - 1, 1 ] ) { const glass = new Mesh( new SphereGeometry( 1, 32, 24 ), M.lacquer( '#0b090b' ) ); glass.scale.set( .0225, .0145, .011 ); c.on( 'head', glass, s * .032, .09, .083 ).rotation.set( - .1, s * .38, s * .5 ); }
			// The helmet curls over like a snail's shell.
			const coil = [ [ .115, - .03, .098 ], [ .175, - .042, .09 ], [ .232, - .03, .073 ], [ .268, .008, .058 ], [ .27, .056, .046 ], [ .24, .084, .036 ], [ .21, .076, .026 ], [ .208, .052, .017 ] ];
			const helmet = join( .012, ...coil.slice( 1 ).map( ( [ y, z, r ], i ) => bar( [ 0, coil[ i ][ 0 ], coil[ i ][ 1 ] ], [ 0, y, z ], coil[ i ][ 2 ], r ) ) );
			c.on( 'head', new Mesh( mesh( carve( .008, helmet, ellipsoid( 0, .058, .062, .08, .1, .12 ) ), [ - .13, - .01, - .16, .13, .35, .15 ], .0042 ), M.cloth( light ) ) );
			const roll = new Mesh( new TorusGeometry( .083, .012, 16, 64 ), M.cloth( dark ) );
			roll.scale.set( 1, 1.16, 1 );
			c.on( 'head', roll, 0, .142, - .008 ).rotation.x = Math.PI / 2 - .3;
			hood( c, '#8f9a7c', { cheeks: true } );
			c.throat( M.sleeve( '#8f9a7c' ), .058, .5 );
			patchwork( c, [ 'neck', 'chest', 'waist', 'hips', 'crotch' ], {
				start: .02, end: 1, rings: 90, sides: 96, fillet: .07, long: .55, deep: .06, seam: '#39383a',
				shape: across( [ [ 0, .056, .058 ], [ .04, .082, .07 ], [ .08, .142, .092 ], [ .13, .195, .12, .008 ], [ .22, .214, .152, .018 ], [ .36, .2, .162, .024 ], [ .5, .174, .142, .016 ], [ .62, .154, .118, .006 ], [ .78, .136, .12, .004 ], [ .9, .09, .106, .004 ], [ 1, .02, .05 ] ] ),
				parts: [ { to: 2, colours: [ dark, pale, dark, pale, dark, pale ], seams: [
					[ [ 0, 0 ], [ .4, 8 ], [ .7, 40 ], [ 1, 66 ] ], [ [ 0, 1 ], [ .3, 14 ], [ .55, 48 ], [ .8, 80 ], [ 1, 88 ] ], [ [ 0, 179 ], [ .3, 166 ], [ .55, 132 ], [ .8, 100 ], [ 1, 92 ] ], [ [ 0, 180 ], [ .4, 172 ], [ .7, 140 ], [ 1, 114 ] ], [ [ 0, 262 ], [ .5, 240 ], [ 1, 264 ] ], [ [ 0, 278 ], [ .5, 300 ], [ 1, 276 ] ] ] } ]
			} );
			const { size } = c.figure, leg = size.thigh + size.shin, arm = size.upperArm + size.foreArm, tight = size.hips - .003;
			const thick = profile( [ [ 0, .115 ], [ .1, m.thigh ], [ .22, .126 ], [ .34, .108 ], [ .44, .083 ], [ .49, .07 ], [ .53, .083 ], [ .6, m.calf ], [ .72, .084 ], [ .86, .06 ], [ .95, .048 ], [ 1, .046 ] ] );
			for ( const side of [ 'L', 'R' ] ) patchwork( c, [ side + 'hip', side + 'knee', side + 'ankle' ], {
				side, tight, long: leg, start: - .1, end: .985, shape: thick, fillet: .12, rings: 92, seam: '#39383a',
				parts: [
					{ to: .5, colours: [ pale, dark, pale ], seams: [ [ [ 0, 60 ], [ .16, 40 ], [ .3, 8 ], [ .5, 4 ] ], [ [ 0, 178 ], [ .16, 150 ], [ .3, 104 ], [ .5, 60 ] ], [ [ 0, 214 ], [ .5, 200 ] ] ] },
					{ to: 2, colours: [ dark, pale, dark ], spots: [ { s: .565, at: 96, radius: .056, colour: light } ], seams: [ [ [ .5, 20 ], [ 1, 30 ] ], [ [ .5, 176 ], [ .75, 150 ], [ 1, 120 ] ], [ [ .5, 268 ], [ 1, 280 ] ] ] }
				]
			} );
			const sleeve = profile( [ [ 0, m.shoulder ], [ .14, m.shoulder * 1.02 ], [ .3, .086 ], [ .43, .06 ], [ .5, .055 ], [ .57, .07 ], [ .68, m.fore ], [ .8, .064 ], [ .92, .042 ], [ 1, .034 ] ] );
			for ( const side of [ 'L', 'R' ] ) patchwork( c, [ side + 'shoulder', side + 'elbow', side + 'wrist' ], {
				side, long: arm, start: - .17, end: .99, shape: sleeve, fillet: .07, rings: 84, sides: 60, deep: .1, seam: '#39383a',
				parts: [
					{ to: .497, colours: [ light, pale, dark, pale ], seams: [ [ [ 0, 40 ], [ .5, 60 ] ], [ [ 0, 130 ], [ .5, 116 ] ], [ [ 0, 206 ], [ .5, 170 ] ], [ [ 0, 236 ], [ .5, 252 ] ] ] },
					{ to: 2, colours: [ pale, dark, light ], seams: [ [ [ .5, 6 ], [ 1, 30 ] ], [ [ .5, 118 ], [ 1, 150 ] ], [ [ .5, 214 ], [ 1, 230 ] ] ] }
				]
			} );
			c.hands( 'mitten', M.cloth( '#b4ba9c' ), undefined, .95 );
			c.shoes( 'shoe', M.leather( '#cfcbb4' ) );

		}
	},

	becken: {
		title: 'Dancer with Cymbals', dance: 'Rose 3', performer: 'man',
		measure: { sleeve: .104, trouser: .108, tutu: .3, cymbal: .205 },
		figure: () => ( {
			proportions: MAN, hipShare: .3, limits: { bend: [ - 12, 20 ] },
			colliders: [ { joint: 'hips', outline: [ [ 0, .13 ], [ .17, .12 ], [ .31, .03 ], [ .31, - .03 ], [ 0, - .07 ] ] }, { joint: 'chest', outline: [ [ 0, .16 ], [ .13, .15 ], [ .17, .05 ], [ .15, - .16 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			const mint = '#c3cfb0', soft = M.sleeve( mint );
			c.head( { paint: { brow: '#120d0d' } } );
			hood( c, '#1a1216', { cheeks: true } );
			c.throat( '#c99a80', .056, .6 );
			// A flat cap with a coil of coloured rolls.
			const cap = new Group(), plum = M.lacquer( '#3c1626' );
			const dish = new Mesh( new SphereGeometry( .178, 64, 40 ), plum );
			dish.scale.set( 1, .36, 1 );
			cap.add( dish );
			[ [ .088, .024, '#df7a2c', .058 ], [ .066, .021, '#8a8fc4', .085 ], [ .044, .02, '#e3b23a', .108 ] ].forEach( ( [ r, t, colour, y ] ) => cap.add( lying( r, t, M.cloth( colour ), y ) ) );
			const knob = new Mesh( new SphereGeometry( .03, 32, 24 ), M.lacquer( '#c8432c' ) );
			knob.position.y = .138;
			cap.add( knob );
			cap.rotation.x = - .24;
			c.on( 'head', cap, 0, .185, - .012 );
			// Knitted rolls round the chest.
			const stripes = [ '#e08a2e', '#8a93c2', '#e3a531', '#b5402c', '#c9cda8', '#e6b53c', '#d9682b', '#8a93c2', '#dfae3a', '#b5402c', '#d8d6b0', '#e08a2e' ];
			rolls( c, { joint: 'chest', from: .15, to: - .175, colours: stripes, across: y => profile( [ [ 0, .09 ], [ .16, .155 ], [ .45, .165 ], [ 1, .13 ] ] )( y ), deep: .74 } );
			c.turned( 'chest', [ [ .045, .2 ], [ .06, .165 ], [ .12, .14 ], [ .13, 0 ], [ .11, - .17 ], [ .12, - .2 ] ], M.cloth( '#caa04a' ), { scale: [ 1, 1, .76 ] } );
			// The black shield round the hips.
			c.turned( 'hips', [ [ .1, .135 ], [ .15, .13 ], [ .225, .105 ], [ m.tutu * .95, .05 ], [ m.tutu, .01 ], [ m.tutu * .96, - .032 ], [ .24, - .058 ], [ .08, - .066 ] ], M.lacquer( '#1d1430' ) );
			puffed( c, soft, m );
			c.hands( 'fist', M.skin( { color: new Color( '#e9e2d3' ) } ), undefined, 1.02 );
			c.shoes( 'shoe', M.leather( '#6a72b4' ), M.leather( '#c43a28' ) );
			c.cymbals = [ 'L', 'R' ].map( side => {

				const plate = new Mesh( new SphereGeometry( 1, 4, 4 ), null );
				plate.geometry = c.turned( side + 'wrist', [ [ 0, .052 ], [ .028, .049 ], [ .062, .026 ], [ .085, .012 ], [ m.cymbal, 0, 1 ], [ m.cymbal, - .006, 1 ], [ .085, .005 ], [ .02, .03 ], [ 0, .03 ] ], M.painted( '#b9d6aa' ), { sides: 96 } ).geometry;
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
		measure: { sleeve: .105, trouser: .098, belt: .185, vest: .155 },
		figure: () => ( {
			proportions: MAN, hipShare: .4, limits: { bend: [ - 8, 14 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .17 ], [ .11, .16 ], [ .165, .06 ], [ .175, - .1 ], [ .19, - .21 ], [ 0, - .21 ] ] }, { joint: 'hips', outline: [ [ 0, .13 ], [ .2, .13 ], [ .245, .07 ], [ .2, 0 ], [ 0, 0 ] ] } ]
		} ),
		build( c, m ) {

			c.head( { paint: { brow: '#1d1413', lips: '#93564c' } } );
			hood( c, '#19120f', { cheeks: true } );
			c.throat( '#c99a80', .056, .6 );
			// A tall padded cone.
			c.turned( 'head', [ [ .112, .098 ], [ .122, .112 ], [ .12, .15 ], [ .106, .21 ], [ .078, .29 ], [ .043, .36 ], [ .018, .385 ], [ 0, .39 ] ], M.cloth( '#d5dbc6' ), { at: [ 0, 0, - .012 ] } ).rotation.x = - .1;
			c.turned( 'chest', [ [ .062, .205 ], [ .07, .18 ], [ .12, .155 ], [ m.vest, .1 ], [ m.vest * 1.02, 0 ], [ m.vest * 1.12, - .16 ], [ m.vest * 1.2, - .235 ] ], M.leather( '#2a1d1d', { clearcoat: .25, clearcoatRoughness: .45 } ), { scale: [ 1, 1, .84 ] } );
			c.ring( 'hips', m.belt, .058, M.cloth( '#dfe0cc' ), [ 0, .068, 0 ], { flat: .92 } );
			c.turned( 'hips', [ [ .19, .06 ], [ .185, 0 ], [ .15, - .07 ], [ .06, - .11 ], [ 0, - .115 ] ], M.cloth( '#8b8fc0' ) );
			const colours = [ '#8d90c4', '#d8d6b6', '#a7a67e', '#dd7a2d', '#e6b33e', '#dcd9ba', '#d8662c', '#e3a937', '#cfcba6' ];
			sausage( c, [ 'shoulder', 'elbow', 'wrist' ], { rows: 14, colours, start: - .15, end: .97, tube: .3, shape: profile( [ [ - .15, 0 ], [ - .125, m.sleeve * .55 ], [ - .07, m.sleeve * .88 ], [ .04, m.sleeve ], [ .3, m.sleeve * 1.02 ], [ .55, m.sleeve * .88 ], [ .8, m.sleeve * .66 ], [ 1, m.sleeve * .45 ] ] ) } );
			sausage( c, [ 'hip', 'knee', 'ankle' ], { rows: 21, colours, start: .0, end: .97, tube: .2, shape: profile( [ [ 0, m.trouser * 1.02 ], [ .2, m.trouser ], [ .5, m.trouser * .8 ], [ .8, m.trouser * .66 ], [ 1, m.trouser * .5 ] ] ) } );
			c.hands( 'fist', M.skin( { color: new Color( '#e9e2d3' ) } ) );
			c.shoes( 'shoe', M.leather( '#6a72b4' ), M.leather( '#c43a28' ) );
			const orange = M.lacquer( '#dd4a1c' );
			for ( const side of [ 'L', 'R' ] ) {

				const club = new Group();
				const stick = new Mesh( new CylinderGeometry( .0165, .0095, .5, 24 ), orange );
				club.add( stick );
				for ( const [ r, y ] of [ [ .041, .275 ], [ .0195, - .258 ] ] ) { const b = new Mesh( new SphereGeometry( r, 32, 24 ), orange ); b.position.y = y; club.add( b ); }
				const ferrule = new Mesh( new CylinderGeometry( .025, .02, .03, 24 ), orange );
				ferrule.position.y = .235;
				club.add( ferrule );
				// Through the fist, across the palm.
				const held = c.on( side + 'wrist', club, 0, - .085, - .026 ), s = side === 'L' ? 1 : - 1;
				held.rotation.set( 0, 0, s * Math.PI / 2 );
				held.position.x = - s * .1;

			}

		}
	},

	kugelkleid: {
		title: 'Ball Dress', dance: 'Rose 3', performer: 'woman',
		measure: { skirt: .44, drop: .36, balls: .092, sleeve: .05 },
		figure: m => ( {
			proportions: WOMAN, hipShare: .4, limits: { bend: [ - 8, 25 ] },
			colliders: [ { joint: 'hips', outline: [ [ 0, .13 ], [ .15, .13 ], [ .29, .08 ], [ .43, - .08 ], [ .545, - .25 ], [ .545, - .3 ], [ 0, - .3 ] ] }, { joint: 'chest', outline: [ [ 0, .17 ], [ .12, .16 ], [ .15, .05 ], [ .115, - .14 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			const red = '#d9401f', knit = M.sleeve( '#cf4a20' );
			c.head( { paint: { lips: '#a3473d' } } );
			c.throat( '#c99a80', .049, .55 );
			c.turned( 'chest', [ [ .06, .195 ], [ .075, .175 ], [ .125, .15 ], [ .152, .06 ], [ .14, - .03 ], [ .113, - .13 ], [ .118, - .19 ] ], M.painted( red, { roughness: .42 } ), { scale: [ 1, 1, .78 ], detail: 12 } );
			c.arms( knit, { yoke: true, upper: m.sleeve, elbow: .038, fore: .035, wrist: .025 } );
			c.hands( 'flat', M.skin( { color: new Color( '#eee7d8' ) } ), undefined, .96 );
			// The skirt is a white cone that carries three rows of balls.
			c.turned( 'hips', [ [ .115, .135 ], [ .16, .1 ], [ m.skirt * .62, - .08 ], [ m.skirt * .97, - m.drop + .04 ], [ m.skirt, - m.drop, 1 ], [ m.skirt - .012, - m.drop ], [ m.skirt * .6, - .09 ], [ .14, .08 ] ], M.cloth( '#e4ddca' ) );
			const paints = { r: '#d73a1c', b: '#6f8ed6', u: '#2f49ae', y: '#e6c22c' }, sets = {}, base = new Object3D();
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
			for ( let i = 0, k = 0; i < 118; i ++ ) {

				const y = 1 - ( i + .5 ) / 118 * 2, ring = Math.sqrt( 1 - y * y ), a = i * golden, x = Math.cos( a ) * ring, z = Math.sin( a ) * ring;
				if ( z > .5 && y < .62 || y < - .72 ) continue; // the face and the neck are free
				const s = [ .024, .0185, .0215, .0155 ][ ( i * 7 ) % 4 ];
				base.position.set( x * .115, .112 + y * .122, - .02 + z * .118 );
				base.scale.setScalar( s );
				base.updateMatrix();
				( cap[ order[ k ++ % order.length ] ] ??= [] ).push( base.matrix.clone() );

			}
			many( c, 'head', cap, { ...paints, o: '#d98a2b' }, 20 );
			const skull = new Mesh( new SphereGeometry( 1, 48, 36, 0, TAU ), M.cloth( '#cdbf9c' ) );
			skull.scale.set( .09, .104, .098 );
			c.on( 'head', skull, 0, .118, - .026 );
			c.legs( M.sleeve( '#ddcfb9' ) );
			c.shoes( 'slipper', M.leather( '#6a72b4' ), M.leather( '#b5382a' ) );

		}
	},

	// ----- Black ------------------------------------------------------------

	spirale: {
		title: 'Spiral', dance: 'Black 1', performer: 'woman',
		measure: { turns: 3, top: .13, hem: .57, high: .1, drop: .59, rim: .0095, cuff: .066 },
		figure: () => ( {
			proportions: WOMAN, pointe: true, hipShare: .8, limits: { bend: [ - 8, 14 ] },
			colliders: [ { joint: 'hips', outline: [ [ 0, .13 ], [ .14, .13 ], [ .26, .06 ], [ .4, - .06 ], [ .52, - .24 ], [ .6, - .42 ], [ .6, - .51 ], [ 0, - .51 ] ] }, { joint: 'chest', outline: [ [ 0, .16 ], [ .12, .15 ], [ .15, .04 ], [ .12, - .14 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			const black = M.sleeve( '#181113' ), white = M.lacquer( '#ece8dc', { clearcoat: .6 } );
			c.head( { paint: { closed: true, white: '#efe9d9', lips: '#b0806d' }, skin: '#e2cfae' } );
			// A bald cap, and a crest of balls that grows from one ear over the head to the other shoulder.
			hood( c, '#e6d9b4', {} );
			const crest = [ .0068, .0076, .0088, .0102, .0122, .0145, .0168, .019, .0218, .0244, .0262, .0285, .0325, .037 ];
			let a = - 2.0;
			crest.forEach( ( r, i ) => {

				// Round the skull as long as there is one, then down past the ear beside the neck.
				const next = crest[ i + 1 ] ?? r, below = Math.max( 0, a - 1.75 ), reach = 1 + below * .1;
				c.ball( 'head', r, white, [ Math.sin( Math.min( a, 1.75 + below * .5 ) ) * ( .08 + r ) * reach, .112 + Math.cos( a ) * ( .098 + r ) - below * .035, .004 - below * .02 ], 36 );
				a += ( r + next ) / ( .094 + r );

			} );
			c.throat( '#dcc9a0', .046, .5 );
			// A leotard with a round neck in front. Below the waist the body is inside the skirt, so it is drawn slim enough to stay there.
			const jersey = new Color( '#181113' ), bare = new Color( '#dcc9a0' );
			c.trunk( picture( M.sleeve( '#ffffff' ), 1024, 1024, ( u, v ) => v < .035 + .1 * Math.max( 0, Math.sin( u * TAU ) ) ? bare : jersey ), { rows: BODY.woman.map( ( [ at, across, deep, forward = 0 ] ) => at > .62 ? [ at, Math.min( across, .098 ), Math.min( deep, .08 ), forward * .3 ] : [ at, across, deep, forward ] ), start: .055, end: .9 } );
			c.arms( black, { yoke: .13, upper: .046, elbow: .04, fore: .038, wrist: .036, end: .62 } );
			// Cone cuffs of blue metal with white rolled edges.
			for ( const side of [ 'L', 'R' ] ) {

				c.turned( side + 'elbow', [ [ m.cuff, - .035, 1 ], [ .054, - .1 ], [ .04, - .17 ], [ .034, - .225, 1 ] ], M.metal( '#6f86b8', { roughness: .36 } ) );
				c.ring( side + 'elbow', m.cuff, .008, white, [ 0, - .035, 0 ] );
				c.ring( side + 'elbow', .035, .0065, white, [ 0, - .225, 0 ] );

			}
			c.hands( 'flat', M.cloth( '#eadfbf' ) );
			// One strip winds three times round a stepped cone and widens as it falls.
			const T = m.turns * TAU, y = t => m.high - m.drop * t, inner = t => .118 + .2 * t, ease = t => Math.min( 1, t * 9, ( 1 - t ) * 14 );
			const outer = t => inner( t ) + ( m.top + ( m.hem - m.top ) * t ** .75 - inner( t ) ) * Math.sin( ease( t ) * Math.PI / 2 );
			const at = ( r, t ) => [ Math.sin( t * T ) * r, y( t ), Math.cos( t * T ) * r ];
			const strip = new Mesh( sheet( ( u, t ) => { const p = at( inner( t ) + ( outer( t ) - inner( t ) ) * u, t ); p[ 1 ] -= u * .018; return p; }, 6, 300 ), M.metal( '#9db4dc', { roughness: .42, metalness: .75 } ) );
			// Between two turns stands a black cone that flares towards the lower one, and never hangs below the last.
			const wall = new Mesh( sheet( ( u, t ) => { const low = Math.min( 1, t + 1 / m.turns ), r = inner( t ) * .96 + ( inner( low ) * 1.02 - inner( t ) * .96 ) * u ** 1.6; return [ Math.sin( t * T ) * r, y( t ) + ( y( low ) - .004 - y( t ) ) * u, Math.cos( t * T ) * r ]; }, 10, 300 ), M.lacquer( '#1c1516', { roughness: .3 } ) );
			// A plain cone inside closes the waist where the strip begins.
			c.turned( 'hips', [ [ .1, .13 ], [ .121, .118 ], [ .126, .1 ], [ .148, 0 ], [ .172, - .1 ], [ .2, - .2 ] ], M.lacquer( '#1c1516', { roughness: .3 } ), { sides: 96 } );
			const line = f => Array.from( { length: 181 }, ( _, i ) => at( f( i / 180 ), i / 180 ) );
			const edge = new Mesh( tubeAlong( line( outer ).map( p => [ p[ 0 ], p[ 1 ] - .018, p[ 2 ] ] ), m.rim, { segments: 420 } ), white );
			const g = new Group();
			g.add( strip, wall, edge );
			for ( const p of [ line( outer )[ 0 ], line( outer ).at( - 1 ) ] ) { const end = new Mesh( new SphereGeometry( m.rim, 16, 12 ), white ); end.position.set( p[ 0 ], p[ 1 ] - .018, p[ 2 ] ); g.add( end ); }
			// Its loose ends hang at her left.
			g.rotation.y = Math.PI / 2;
			c.on( 'hips', g );
			c.legs( black, { start: .3 } );
			c.shoes( 'pointe', M.leather( '#1b1416' ) );

		}
	},

	scheibe: {
		title: 'Disk Dancer', dance: 'Black 2', performer: 'man',
		measure: { disk: .55, front: '#e8743a', back: '#9a80c4', height: 1.31 },
		figure: () => ( { proportions: { ...MAN, hips: .052 }, hipShare: .5, limits: { bend: [ - 4, 6 ], lean: [ - 6, 6 ], nod: [ - 4, 4 ], tilt: [ - 4, 4 ], look: [ - 6, 6 ], twist: [ - 10, 10 ] } } ),
		build( c, m ) {

			const black = M.sleeve( BLACK, LEOTARD ), silver = M.metal( '#e2e1d8', { roughness: .3 } );
			c.trunk( black, { rows: BODY.man } );
			c.arms( black, { yoke: true, upper: .05, elbow: .041, fore: .04, wrist: .028 } );
			c.legs( black, { thigh: .084, knee: .056, calf: .058 } );
			c.shoes( 'shoe', M.leather( '#150f10' ) );
			ironMask( c, silver );
			disk( c, m, silver );
			// Hands: a silver ball that ends in a long spike.
			for ( const side of [ 'L', 'R' ] ) {

				c.ball( side + 'wrist', .062, silver, [ 0, - .055, 0 ] );
				c.turned( side + 'wrist', [ [ 0, - .33 ], [ .009, - .325 ], [ .016, - .25 ], [ .027, - .13 ], [ .03, - .1 ] ], silver, { sides: 32 } );

			}

		}
	},

	drahtfigur: {
		title: 'Wire Figure', dance: 'Black 3', performer: 'woman',
		measure: { hoops: 36, hoop: .205, wire: .0042, hair: 23, curl: .11 },
		figure: () => ( { proportions: WOMAN, pointe: true, hipShare: .4, limits: { bend: [ - 10, 20 ], nod: [ - 15, 15 ] },
			// Wire gives way, so the arms keep only to the outside of its thickest part.
			colliders: [ { joint: 'waist', outline: [ [ 0, .1 ], [ .13, .1 ], [ .24, .15 ], [ .32, .1 ], [ .34, 0 ], [ 0, 0 ] ] } ] } ),
		build( c, m ) {

			const black = M.sleeve( BLACK, LEOTARD ), wire = M.wire( '#efeadb' );
			c.trunk( black, { rows: BODY.woman } );
			c.arms( black, { yoke: true } );
			c.legs( black );
			hood( c, BLACK, {} );
			eggMask( c );
			c.hands( 'flat', M.cloth( '#ece6d2' ) );
			c.shoes( 'pointe', M.leather( '#17100f' ) );
			// White buttons along the shoulders and down the outside of the arms and legs.
			buttons( c, [ 'neck', 'shoulder', 'elbow' ], { count: 3, radius: .0095, from: .13, to: .35, out: [ .03, .042, .05, .05 ], up: true } );
			buttons( c, [ 'shoulder', 'elbow', 'wrist' ], { count: 11, radius: .0095, from: .06, to: .97, out: [ .05, .05, .04, .04, .028 ], up: true } );
			buttons( c, [ 'hip', 'knee', 'ankle' ], { count: 15, radius: .0095, from: .1, to: .97, out: [ .082, .07, .053, .052, .036 ] } );
			c.turned( 'waist', [ [ .118, .035 ], [ .124, .03 ], [ .124, - .03 ], [ .118, - .035 ] ], M.leather( '#241a1c' ), { scale: [ 1, 1, .78 ] } );
			hoops( c, 'waist', { count: m.hoops, radius: m.hoop, wire: m.wire, material: wire, waist: .1, deep: .78, sizes: [ 1, .82, 1.12, .92, .74 ], tilt: .5, lift: .02, soft: 1, yields: true } );
			hoops( c, 'head', { count: m.hair, radius: m.curl, wire: m.wire * .8, material: wire, waist: .03, deep: 1, sizes: [ 1, 1.18, .84 ], tilt: .35, lift: .235, rise: .92, soft: .5 } );

		}
	},

	goldkugel: {
		title: 'Golden Sphere', dance: 'Black 3', performer: 'man',
		measure: { ball: .355, high: .235, brim: .465, cords: 30 },
		figure: () => ( { proportions: { ...MAN, height: 1.72 }, hipShare: .5, limits: { bend: [ - 5, 8 ], lean: [ - 6, 6 ], nod: [ - 8, 12 ], tilt: [ - 6, 6 ], stance: [ .03, .12 ] } } ),
		build( c, m ) {

			const gold = M.metal( '#f3bd4c', { roughness: .3 } ), cord = M.cloth( '#cfc8b2' );
			// The arms are inside: the dancer has none to show.
			c.turned( 'chest', [ [ 0, m.high ], [ .1, m.high * .965 ], [ .22, m.high * .8 ], [ .315, m.high * .46 ], [ m.ball, 0 ], [ .315, - m.high * .46 ], [ .22, - m.high * .8 ], [ .1, - m.high * .965 ], [ 0, - m.high ] ], gold, { sides: 128, detail: 12, at: [ 0, - .03, 0 ] } );
			// The brim under it, a flat cone.
			c.turned( 'waist', [ [ .06, .03 ], [ .2, - .015 ], [ m.brim, - .092, 1 ], [ m.brim, - .098, 1 ], [ .2, - .03 ], [ .05, .0 ] ], gold, { sides: 128 } );
			// The collar turns up like a dish.
			c.turned( 'neck', [ [ .055, .0 ], [ .1, .018 ], [ .185, .062, 1 ], [ .184, .056, 1 ], [ .1, .01 ], [ .055, - .012 ] ], gold, { at: [ 0, - .012, .008 ] } );
			quietMask( c, gold );
			cords( c, m, cord );
			// Under the cords: dark trousers with pale stripes and puffed knees.
			const dark = new Color( '#17110f' ), pale = new Color( '#b9b19a' );
			c.legs( M.sleeve( undefined ), { full: 1.08, colour: ( s, a ) => Math.cos( a * 9 ) > .72 ? pale : dark } );
			c.shoes( 'shoe', M.leather( '#1b1413' ) );

		}
	},

	abstrakter: {
		title: 'The Abstract One', dance: 'Black 4', performer: 'man',
		measure: { leg: .182, chest: .188, bell: .148, club: .46, head: 1.16 },
		figure: () => ( {
			proportions: { ...MAN, height: 1.78 }, hipShare: .4, pointe: true, limits: { bend: [ - 6, 8 ], look: [ - 30, 30 ], stance: [ .06, .2 ] },
			colliders: [ { joint: 'chest', outline: [ [ 0, .16 ], [ .1, .14 ], [ .165, 0 ], [ .1, - .13 ], [ 0, - .16 ] ] } ]
		} ),
		build( c, m ) {

			const black = M.sleeve( BLACK, LEOTARD ), silver = M.metal( '#dcdde2', { roughness: .4 } ), white = '#e7e0c4';
			splitHead( c, m.head );
			c.throat( M.sleeve( BLACK, LEOTARD ), .05, .6 );
			c.trunk( black, { rows: BODY.man } );
			c.arms( black, { yoke: true, upper: .05, elbow: .042, fore: .04, wrist: .03 } );
			// The chest is half a silver ball; the neck a silver ring.
			c.turned( 'chest', [ [ .06, .168 ], [ .1, .16 ], [ m.chest * .9, .11 ], [ m.chest, .02 ], [ m.chest * .9, - .075 ], [ .12, - .135 ], [ .0, - .16 ] ], silver, { sides: 96, scale: [ 1, 1, .84 ] } );
			c.turned( 'neck', [ [ .068, .035, 1 ], [ .068, .075, 1 ], [ .06, .08 ] ], silver, { at: [ 0, 0, .006 ] } );
			// The right leg: one white padded form from the hip to the point of the toe, buttoned down the outside in red.
			const leg = profile( [ [ 0, .9 ], [ .12, 1 ], [ .3, .94 ], [ .55, .68 ], [ .8, .4 ], [ 1, .2 ] ] );
			c.tube( [ 'Rhip', 'Rknee', 'Rankle' ], { material: M.sleeve( white ), start: - .14, end: 1, rings: 64, sides: 40, fillet: .2, dome: true, shape: ( s, a ) => { const r = domed( leg, s, - .14 ) * m.leg, inner = Math.max( 0, Math.cos( a ) ); return [ r * ( .92 - inner * .42 * Math.max( 0, 1 - s ) ), r * .88 ]; } } );
			buttons( c, [ 'hip', 'knee', 'ankle' ], { count: 12, radius: .019, from: .0, to: .9, only: 'R', flat: .55, material: M.lacquer( '#b3361f' ), out: s => leg( s ) * m.leg * .915 } );
			// The left leg: a grey padded thigh, the rest in black, so that it is lost against the dark.
			const thigh = profile( [ [ 0, .88 ], [ .12, 1 ], [ .3, .94 ], [ .48, .7 ], [ .56, .42 ], [ .6, .05 ] ] );
			c.tube( [ 'Lhip', 'Lknee', 'Lankle' ], { material: M.sleeve( '#4a4543' ), start: - .12, end: .6, rings: 44, fillet: .12, dome: true, shape: ( s, a ) => { const r = domed( thigh, s, - .12 ) * .132, inner = Math.max( 0, - Math.cos( a ) ); return [ r * ( 1 - inner * .32 ), r ]; } } );
			c.tube( [ 'Lhip', 'Lknee', 'Lankle' ], { material: black, start: .4, end: .99, rings: 30, shape: profile( [ [ .4, .07 ], [ .57, .05 ], [ .7, .055 ], [ 1, .034 ] ] ) } );
			c.shoes( 'pointe', M.leather( '#15100f' ) );
			// The right arm: a bell with a dagger for a clapper.
			c.turned( 'Rwrist', [ [ 0, .1 ], [ .03, .094 ], [ .052, .06 ], [ .056, 0 ], [ .07, - .1 ], [ .1, - .18 ], [ m.bell, - .222, 1 ], [ m.bell - .004, - .226, 1 ], [ .094, - .18 ], [ .06, - .09 ], [ .04, .04 ] ], silver );
			c.turned( 'Rwrist', [ [ 0, - .4 ], [ .008, - .38 ], [ .017, - .31 ], [ .0165, - .23 ], [ .012, - .05 ] ], M.metal( '#8f8a86', { roughness: .3 } ), { sides: 32 } );
			// The left arm: a padded silver club, and a second one standing in the hand.
			c.turned( 'Lelbow', [ [ 0, .1 ], [ .035, .09 ], [ .068, .03 ], [ .076, - .05 ], [ .066, - .16 ], [ .05, - .25 ], [ .034, - .3 ], [ 0, - .315 ] ], silver );
			c.turned( 'Lwrist', [ [ 0, - m.club ], [ .024, - m.club + .012 ], [ .046, - m.club + .06 ], [ .04, - m.club + .16 ], [ .021, - .14 ], [ .014, - .05 ], [ .012, 0 ] ], silver, { sides: 48 } );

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

function hat( c, { brim } ) {

	// Tipped so far back that the brim stands round the face.
	const yellow = M.lacquer( '#e2ca58' ), dome = bands( [ [ .16, '#8fb4ee' ], [ .3, '#dfe6ee' ], [ 1, '#5a86d6' ] ], .05 ), g = new Group(), roll = lying( brim - .036, .036, yellow );
	roll.scale.y = .8;
	g.add( roll );
	// The brim closes over the hair.
	const under = mesh2( [ [ brim - .06, .012 ], [ .06, .04 ], [ 0, .05 ] ], yellow );
	g.add( under );
	c.on( 'head', g, 0, .142, - .03 ).rotation.x = - .62;
	c.turned( 'head', [ [ .094, 0 ], [ .096, .03 ], [ .086, .066 ], [ .06, .096 ], [ .022, .112 ], [ 0, .113 ] ], M.lacquer(), { paint: t => dome( t ), at: [ 0, .158, - .042 ] } ).rotation.x = - .4;
	c.ball( 'head', .018, M.lacquer( '#8d8a52' ), [ 0, .272, - .09 ], 24 );
	hood( c, '#38211c', { neck: false, open: 1.24 } );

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

	const n = m.count, rods = new InstancedMesh( new CylinderGeometry( .0148, .0148, 1, 16 ), M.lacquer( '#a0541d', { roughness: .55, clearcoat: .3 } ), n ), tips = new InstancedMesh( new SphereGeometry( .0168, 20, 14 ), M.painted( '#ece4cc' ), n );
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
		const out = Math.atan( .5 * flown ), drag = Math.max( - .5, Math.min( .5, trail * .09 ) );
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

	const silver = M.metal( '#a4b6d8', { roughness: .22 } ), H = height;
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

	const red = new Color( '#cc4433' ), blue = new Color( '#50609c' ), white = new Color( '#dde2de' ), out = new Color();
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

// Knitted rolls lying round the trunk.
function rolls( c, { joint, from, to, colours, across, deep } ) {

	const n = colours.length, g = new Group();
	colours.forEach( ( colour, i ) => {

		const t = ( i + .5 ) / n, high = Math.abs( to - from ) / n;
		const ring = lying( across( t ) - high * .35, high * .56, M.cloth( colour ), from + ( to - from ) * t );
		ring.scale.z = deep;
		g.add( ring );

	} );
	c.on( joint, g );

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
function hoops( c, joint, { count, radius, wire, material, waist, deep, sizes, tilt, lift, rise = 0, soft, yields = false } ) {

	const group = new Group(), parts = [];
	for ( let i = 0; i < count; i ++ ) {

		const a = i / count * TAU + .5 * Math.PI / count, r = radius * sizes[ i % sizes.length ], ring = new Mesh( new TorusGeometry( r, wire, 8, 72 ), material );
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

function eggMask( c ) {

	const shell = ( x, y, z ) => { const e = ellipsoid( 0, .074, .012, .0715 + .01 * Math.max( 0, y - .06 ), .108, .098 )( x, y, z ); return Math.max( e, .034 - z ); };
	const holes = mirror( ( x, y, z ) => Math.max( ( Math.hypot( ( x - .0295 ) / 1.08, y - .081 ) - .0148 ), .05 - z ) );
	const mouth = ( x, y, z ) => Math.max( Math.hypot( x / 1.0, ( y - .0325 - 14 * x * x ) * 3 ) - .0095, .05 - z );
	c.on( 'head', new Mesh( mesh( carve( .003, shell, holes, mouth ), [ - .09, - .05, .02, .09, .2, .125 ], .0028 ), M.painted( '#f6efd6', { roughness: .4 } ) ) );
	const dark = new Mesh( new SphereGeometry( 1, 32, 24 ), M.cloth( '#0d0909' ) );
	dark.scale.set( .062, .09, .072 );
	c.on( 'head', dark, 0, .072, .006 );

}

function ironMask( c, silver ) {

	const face = join( .004,
		carve( .008, join( .02, ellipsoid( 0, .12, - .004, .0835, .102, .103 ), ellipsoid( 0, .058, .034, .063, .088, .068 ), mirror( ellipsoid( .042, .056, .066, .02, .018, .018 ) ), sphere( 0, .003, .074, .0225 ) ),
			mirror( ellipsoid( .0325, .083, .116, .0215, .0135, .032 ) ) ),
		bar( [ 0, .112, .1 ], [ 0, .06, .113 ], .0055, .0095 ),
		mirror( bar( [ .009, .105, .098 ], [ .05, .103, .072 ], .0045, .004 ) ),
		join( .002, ellipsoid( 0, .036, .0975, .02, .005, .009 ), ellipsoid( 0, .0265, .097, .0175, .0052, .009 ) ),
		// The crest runs from the brow over the skull.
		( x, y, z ) => { const r = Math.hypot( ( y - .115 ) / 1.02, z ); return z < - .07 && y < .14 ? .05 : Math.max( Math.abs( x ) - .0035 - Math.max( 0, .115 - r ) * .3, r - .122 + Math.max( 0, .09 - y ) * .12, .098 - y ) ; }
	);
	c.on( 'head', new Mesh( mesh( carve( .003, face, ( x, y ) => y + .03 ), [ - .11, - .04, - .13, .11, .27, .14 ], .0034 ), silver ) );
	const dark = new Mesh( new SphereGeometry( 1, 32, 24 ), M.cloth( '#0c0808' ) );
	dark.scale.set( .066, .05, .087 );
	c.on( 'head', dark, 0, .085, .004 );
	c.turned( 'neck', [ [ .058, - .02 ], [ .054, .05 ], [ .056, .12 ] ], M.cloth( '#120c0d' ) );
	c.turned( 'head', [ [ .004, .235 ], [ .0045, .3 ], [ .012, .325 ], [ .021, .36 ], [ .014, .41 ], [ .004, .455 ], [ 0, .46 ] ], silver, { sides: 32 } );

}

// The disk lies in the plane that divides the body into left and right: seen from the front it is only a line. It is cut
// away round the head and along the body, and its two halves have a colour each.
function disk( c, m, silver ) {

	const R = m.disk, size = c.figure.size, middle = m.height - size.chest;
	// The outline of the body from the side, as [ height above the chest joint, front, back ].
	const rows = [ [ - .5, .0, .0 ], [ - .41, .07, .1 ], [ - .33, .118, .142 ], [ - .24, .118, .128 ], [ - .16, .106, .1 ], [ - .06, .128, .108 ], [ .05, .144, .12 ], [ .13, .126, .118 ], [ .185, .092, .092 ], [ .2, .09, .09 ], [ .24, .135, .13 ], [ .31, .168, .16 ], [ .4, .178, .168 ], [ .5, .15, .145 ], [ .57, .085, .085 ], [ .6, .012, .012 ], [ .7, .005, .005 ] ].map( ( [ y, a, b ] ) => [ y, a, b ] );
	const front = profile( rows.map( r => [ r[ 0 ], r[ 1 ] ] ) ), back = profile( rows.map( r => [ r[ 0 ], r[ 2 ] ] ) );
	const g = new Group();
	for ( const [ sign, inner, colour ] of [ [ 1, front, m.front ], [ - 1, back, m.back ] ] ) {

		const at = ( u, v, off ) => { const y = middle - R * Math.cos( Math.PI * ( .003 + v * .994 ) ), far = Math.sqrt( Math.max( 0, R * R - ( y - middle ) ** 2 ) ), near = Math.min( far, inner( y ) ); return [ off, y, sign * ( near + ( far - near ) * u ) ]; };
		const paint = cloudy( colour );
		for ( const face of [ - .003, .003 ] ) g.add( new Mesh( sheet( ( u, v ) => at( u, v, face ), 14, 140 ), paint ) );
		const line = u => Array.from( { length: 90 }, ( _, i ) => at( u, i / 89, 0 ) );
		g.add( new Mesh( tubeAlong( line( 1 ), .0042, { segments: 200 } ), silver ) );
		// Along the body the edge is a broad band of metal.
		const band = sheet( ( u, v ) => { const p = at( 0, v, ( u - .5 ) * .05 ); return p; }, 4, 160 );
		g.add( new Mesh( band, silver ) );

	}
	c.on( 'chest', g );

}
// Paint laid on in clouds, as on the film's disks.
function cloudy( colour ) {

	const material = M.painted( colour, { roughness: .45 } );
	const inner = material.onBeforeCompile, light = new Color( colour ).lerp( new Color( '#cfd6e6' ), .55 );
	material.onBeforeCompile = shader => {

		inner( shader );
		shader.fragmentShader = shader.fragmentShader.replace( 'roughnessFactor = clamp', `
float cloud = smoothstep( .3, .85, grainNoise( vGrain * vec3( 1., 3.1, 3.7 ) + 3. ) * .62 + grainNoise( vGrain.xzy * vec3( 1., 7.3, 6.1 ) + 9. ) * .27 + grainNoise( vGrain * vec3( 1., 19., 23. ) ) * .11 );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${ light.toArray().map( v => v.toFixed( 4 ) ).join() } ), cloud * .75 );
roughnessFactor = clamp` );

	};
	material.customProgramCacheKey = () => 'cloudy' + colour;
	return material;

}

function quietMask( c, gold ) {

	const face = join( .006, ellipsoid( 0, .066, .018, .068, .094, .088 ), bar( [ 0, .098, .097 ], [ 0, .056, .112 ], .006, .009 ), join( .002, ellipsoid( 0, .0335, .099, .0175, .0045, .008 ), ellipsoid( 0, .0255, .098, .0155, .0048, .008 ) ), sphere( 0, .0, .083, .017 ) );
	const holes = mirror( ( x, y, z ) => Math.max( ( Math.hypot( ( x - .03 ) / 1.4, y - .08 ) - .0125 ), .05 - z ) );
	c.on( 'head', new Mesh( mesh( carve( .003, face, holes, ( x, y, z ) => z - .034 ), [ - .08, - .04, .02, .08, .18, .14 ], .003 ), M.painted( '#dfe5d2', { roughness: .4 } ) ) );
	const dark = new Mesh( new SphereGeometry( 1, 32, 24 ), M.cloth( '#0f0a0a' ) );
	dark.scale.set( .0655, .1, .086 );
	c.on( 'head', dark, 0, .068, .002 );
	c.turned( 'neck', [ [ .055, .0 ], [ .053, .06 ], [ .055, .12 ] ], M.cloth( '#1a1211' ) );
	// The hat: a gold cylinder with a rounded top, and a ball over each ear.
	c.turned( 'head', [ [ .087, .118 ], [ .089, .13 ], [ .083, .2 ], [ .083, .285 ], [ .076, .318 ], [ .05, .338 ], [ 0, .343 ] ], gold, { sides: 72 } );
	for ( const s of [ - 1, 1 ] ) c.ball( 'head', .026, gold, [ s * .107, .135, .01 ], 32 );

}

// Cords from the edge of the brim to the ankles: together they are an upside-down cone that moves with the steps.
function cords( c, m, material ) {

	const n = m.cords, set = new InstancedMesh( new CylinderGeometry( .0066, .005, 1, 8 ), material, n ), a = new Vector3(), b = new Vector3(), middle = new Vector3(), q = new Quaternion(), scale = new Vector3( 1, 1, 1 ), matrix = new Matrix4(), up = new Vector3( 0, 1, 0 );
	set.castShadow = set.receiveShadow = true;
	set.frustumCulled = false;
	c.add( set );
	c.moving.push( () => {

		const { waist, Lankle, Rankle } = c.figure.joints;
		for ( let i = 0; i < n; i ++ ) {

			const t = i / n * TAU, x = Math.sin( t ), z = Math.cos( t ), foot = x > 0 ? Lankle : Rankle, side = x > 0 ? 1 : - 1;
			a.set( x * m.brim * .8, - .085, z * m.brim * .8 ).applyQuaternion( waist.quaternion ).add( waist.position );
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
	const orange = new Mesh( new SphereGeometry( R * .93, 64, 48, 0, TAU, 0, Math.PI / 2 ), M.lacquer( '#d9531d', { clearcoat: .5, clearcoatRoughness: .2 } ) );
	orange.rotation.z = - Math.PI / 2;
	orange.position.x = .022;
	const steel = M.metal( '#8a8684', { roughness: .4 } ), band = new Mesh( new CylinderGeometry( R * 1.02, R * 1.02, .042, 72, 1, true ), steel );
	band.rotation.z = Math.PI / 2;
	const edges = [ - .022, .022 ].map( x => { const e = new Mesh( new TorusGeometry( R * 1.02, .0035, 10, 72 ), M.metal( '#c9c6be' ) ); e.rotation.y = Math.PI / 2; e.position.x = x; return e; } );
	g.add( white, pit, orange, band, ...edges );
	c.on( 'head', g, 0, y, 0 );

}

