// The costumes, after the figurines as they were rebuilt for the television film (about 1968–70) (see ../DOSSIER.md for the source of each
// part). A costume is a set of named measurements and a way to build it. Its colliders are the outlines the arms cannot
// pass, and its limits what the joints inside it can do: that is where Schlemmer's movements come from.
//
//   { title, dance, performer, measure, figure( m ), build( costume, m ) }

import { BufferAttribute, Color, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { bands, domed, picture, profile, sheet, tubeAlong } from './kit.js';
import { materials as M } from './materials.js';
import { bar, carve, ellipsoid, join, mesh, mirror, smoothMin, sphere } from './sdf.js';
import { swing } from './figure.js';

const WOMAN = { height: 1.68 }, MAN = { height: 1.76, shoulders: .096, hips: .05 };
// Black tricot is meant to vanish against the dark, so it has next to no edge light.
const LEOTARD = { sheen: .08 }, BLACK = '#0c0809', TIGHTS = '#cfc4b4';
const TAU = Math.PI * 2;
const smoothMax = ( a, b, k ) => - smoothMin( - a, - b, k );

// The body in a leotard, for the figures whose own outline is seen. Rows run from the neck down.
const BODY = {
	woman: [ [ 0, .05, .05 ], [ .035, .066, .056 ], [ .075, .125, .064 ], [ .11, .153, .074 ], [ .2, .155, .092, .008 ], [ .36, .148, .112, .02 ], [ .5, .128, .096, .012 ], [ .6, .118, .088, .004 ], [ .72, .145, .1, - .004 ], [ .86, .166, .113, - .014 ], [ .96, .12, .095, - .008 ], [ 1, .03, .05 ] ],
	man: [ [ 0, .056, .056 ], [ .035, .078, .062 ], [ .075, .145, .072 ], [ .11, .172, .084 ], [ .2, .176, .102, .004 ], [ .36, .168, .115, .01 ], [ .5, .15, .102, .006 ], [ .6, .142, .096 ], [ .72, .15, .1, - .004 ], [ .86, .16, .11, - .012 ], [ .96, .115, .092, - .008 ], [ 1, .03, .05 ] ]
};

export const COSTUMES = {

	// ----- Yellow -----------------------------------------------------------

	rundrock: {
		title: 'Round Skirt', dance: 'Yellow 1 and 2', performer: 'woman',
		measure: { skirt: .64, drop: .335, bodice: .142, waist: .113, brim: .148, sleeve: .06 },
		figure: m => ( {
			proportions: { ...WOMAN, shoulder: .8, shoulders: .092 }, pointe: true, hipShare: .85,
			limits: { bend: [ - 8, 50 ], twist: [ - 25, 25 ], Lus: [ - 20, 115 ], Rus: [ - 20, 115 ] },
			// The bodice and the skirt are one stiff piece: where the trunk goes, the skirt goes.
			colliders: [
				{ joint: 'waist', outline: [ [ 0, .02 ], [ m.waist + .04, .02 ], [ m.skirt * .5, - .055 ], [ m.skirt * .8, - .17 ], [ m.skirt, - m.drop + .02 ], [ m.skirt, - m.drop - .03 ], [ 0, - m.drop ] ] },
				{ joint: 'chest', outline: [ [ 0, .2 ], [ m.bodice * .9, .19 ], [ m.bodice * .97, .04 ], [ m.waist + .005, - .12 ], [ m.waist + .03, - .17 ], [ 0, - .17 ] ] }
			]
		} ),
		build( c, m ) {

			const blue = '#5a86d6', white = '#efece2';
			// The bodice: a hard shell cut straight down at the arms, with a blue shield on a white yoke, back and front alike.
			const half = profile( [ [ - .2, .132 ], [ - .165, .122 ], [ - .13, m.waist ], [ - .06, .124 ], [ .04, m.bodice ], [ .16, m.bodice * .97 ], [ .24, m.bodice * .9 ] ] );
			const shell = ( x, y, z ) => {

				const w = half( y ), d = ( Math.hypot( x / w, z / ( w * .84 ) ) - 1 ) * w * .84;
				const yoke = .232 - Math.max( 0, Math.abs( x ) - .05 ) * .3 - z * z * 1.6;
				return smoothMin( smoothMax( Math.max( d, - .19 - y ), y - yoke, .016 ), Math.max( Math.hypot( x, z ) - .056, Math.abs( y - .235 ) - .028 ) - .002, .006 );

			};
			const bodice = mesh( shell, [ - .16, - .2, - .14, .16, .275, .14 ], .004 );
			flatPicture( bodice, M.painted( undefined, { clearcoat: .4, clearcoatRoughness: .3, roughness: .42 } ), [ - .16, - .2, .32, .48 ], ( x, y ) => {

				const top = .195 - ( Math.abs( x ) / m.bodice ) ** 2.4 * .15;
				return y < top ? blue : white;

			}, c, 'chest' );
			c.ring( 'chest', .0565, .004, M.lacquer( '#b5362a' ), [ 0, .264, 0 ] );
			// The skirt: a wide shallow bell of painted rings, open below.
			const rings = bands( [ [ .06, '#5c55b8' ], [ .2, '#5470cc' ], [ .27, '#8fb0e6' ], [ .335, '#b9ad7a' ], [ .4, '#efece2' ], [ .47, '#9db9e6' ], [ .545, '#5577cf' ], [ .59, '#a9b4c8' ], [ .665, '#efece2' ], [ .7, '#9c9b86' ], [ .75, '#8fb0e6' ], [ .81, '#5477cf' ], [ .85, '#a2aab4' ], [ .955, '#f1eee4' ], [ .975, '#d88a45' ], [ 1, '#d9743a' ] ], .035 );
			const top = [ [ m.waist * .9, .012 ], [ m.waist + .05, .004 ], [ m.skirt * .5, - .06 ], [ m.skirt * .8, - m.drop * .52 ], [ m.skirt * .95, - m.drop * .82 ], [ m.skirt, - m.drop, 1 ] ];
			c.turned( 'waist', top, M.lacquer(), { paint: t => rings( t ), sides: 160, detail: 16 } );
			c.turned( 'waist', [ ...top ].reverse().map( ( [ r, y ] ) => [ Math.max( 0, r - .008 ), y - .012 ] ), M.painted( '#d8cdb6' ), { sides: 96 } );
			c.ring( 'waist', m.skirt - .001, .011, M.lacquer( '#d9743a' ), [ 0, - m.drop - .004, 0 ], { sides: 160 } );
			// The hat: a rolled yellow brim and a striped dome with a ball.
			hat( c, { brim: m.brim } );
			c.head( { paint: { skin: '#8d4a38', white: '#e6edec', brow: '#9aa09c', lips: '#8f7f7c', dark: true } } );
			c.throat( M.sleeve( '#9a5642' ), .048, .6 );
			c.arms( M.sleeve( '#d9dadd' ), { upper: m.sleeve, elbow: m.sleeve * .85, fore: m.sleeve * .8, wrist: .036, fillet: .075 } );
			c.hands( 'mitten', M.cloth( '#d9dadd' ), undefined, 1.12 );
			c.legs( M.sleeve( TIGHTS ) );
			c.shoes( 'pointe', M.leather( '#7d6f86' ) );

		}
	},

	taucher: {
		title: 'Diver', dance: 'Yellow 2', performer: 'man',
		measure: { head: .26, shoulder: .29, fringe: .36, count: 92, girth: .3, hem: .15, rings: 7 },
		figure: m => ( { proportions: { ...MAN, height: 1.7, foot: .098 }, hipShare: .3, limits: { bend: [ - 5, 14 ], lean: [ - 6, 6 ], stance: [ .02, .08 ], reach: [ 0, 0 ] } } ),
		build( c, m ) {

			const dark = M.cloth( '#2b2644' ), R = m.head;
			diverHead( c, R );
			// Shoulders and trunk in one dark bell, then a cone of white hoops with dark cord between.
			c.turned( 'chest', [ [ .125, .2 ], [ .128, .17 ], [ .17, .155 ], [ m.shoulder * .88, .1 ], [ m.shoulder, .035 ], [ m.shoulder * .97, - .02 ], [ m.shoulder * .92, - .2 ], [ m.shoulder * .98, - .33 ] ], dark );
			const hoops = new Group(), from = - .06, to = - .76, white = M.cloth( '#dcd5bf' ), cord = M.lacquer( '#231d2c' ), outline = [];
			for ( let i = 0; i <= m.rings; i ++ ) {

				const at = i / ( m.rings + 1 ), next = ( i + 1 ) / ( m.rings + 1 ), wide = t => m.girth + ( m.hem - m.girth ) * t ** 1.25;
				const y0 = from + ( to - from ) * at, y1 = from + ( to - from ) * next;
				outline.push( [ wide( at ) - .012, y0 - .008 ], [ wide( ( at + next ) / 2 ) + .006, ( y0 + y1 ) / 2 ], [ wide( next ) - .012, y1 + .008, 1 ] );
				if ( i < m.rings ) hoops.add( lying( wide( next ) - .004, .0085, cord, y1 ) );

			}
			c.on( 'hips', hoops );
			c.turned( 'hips', outline, white );
			c.turned( 'hips', [ [ m.hem - .012, to ], [ m.hem - .04, to + .012 ], [ .02, to + .02 ] ], dark );
			fringe( c, m );
			c.legs( M.sleeve( BLACK, LEOTARD ), { start: .5 } );
			c.shoes( 'shoe', M.leather( '#241d28' ) );

		}
	},

	kugelhaende: {
		title: 'Ball Hands', dance: 'Yellow 4', performer: 'man',
		measure: { ball: .215, head: .5, chest: .212, belt: .2, leg: .118 },
		figure: () => ( {
			proportions: { ...MAN, height: 1.72, hips: .056, shoulder: .8, shoulders: .085, upperArm: .1, foreArm: .1 }, hipShare: .5,
			// The hands are inside the great balls, and it is these that meet the chest.
			probes: [ [ 'wrist', 'wrist', 0, .222 ] ],
			colliders: [ { joint: 'chest', outline: [ [ 0, .2 ], [ .1, .2 ], [ .175, .15 ], [ .212, .045 ], [ .197, - .055 ], [ .152, - .14 ], [ .15, - .235 ], [ 0, - .235 ] ] }, { joint: 'hips', outline: [ [ 0, .1 ], [ .2, .1 ], [ .252, .055 ], [ .2, .01 ], [ 0, .01 ] ] } ],
			limits: { bend: [ - 6, 12 ], lean: [ - 8, 8 ], twist: [ - 30, 30 ], nod: [ - 8, 8 ], tilt: [ - 8, 8 ], look: [ - 45, 45 ], stance: [ .036, .06 ], plie: [ 0, .1 ] }
		} ),
		build( c, m ) {

			const red = '#d4382a', blue = '#4a67b8';
			longMask( c, m.head );
			// The chest: a white ball sprinkled with red and blue, drawn in at the waist.
			const spots = speckles();
			c.turned( 'chest', [ [ .075, .215 ], [ .1, .2 ], [ m.chest * .82, .15 ], [ m.chest, .045 ], [ m.chest * .93, - .055 ], [ .152, - .14 ], [ .135, - .19 ], [ .15, - .235 ] ], M.painted(), {
				detail: 60, sides: 420, paint: ( t, y, r, a ) => spots( a, y, r )
			} );
			c.ring( 'hips', m.belt, .052, M.lacquer( '#e8922f' ), [ 0, .055, 0 ], { flat: .84 } );
			c.turned( 'hips', [ [ .14, .1 ], [ .19, .05 ], [ .17, - .01 ], [ .1, - .075 ], [ .0, - .1 ] ], M.cloth( '#e9dfae' ) );
			// The legs: two halves of one cone.
			const thick = profile( [ [ 0, 1.03 ], [ .1, 1.08 ], [ .3, .97 ], [ .6, .76 ], [ .85, .57 ], [ 1, .5 ] ] );
			for ( const side of [ 'L', 'R' ] ) c.tube( [ side + 'hip', side + 'knee', side + 'ankle' ], {
				material: M.sleeve( '#ddd8d2' ), rings: 40, sides: 40, fillet: .16, start: - .02, end: .985,
				shape: ( s, a ) => { const r = thick( s ) * m.leg, out = Math.cos( a ) * ( side === 'L' ? 1 : - 1 ); return [ out < 0 ? .092 - .05 * Math.min( 1, Math.max( 0, s ) ) : r * 1.02, r * 1.12 ]; }
			} );
			c.shoes( 'shoe', M.leather( '#e3dfd3' ) );
			c.arms( M.sleeve( '#e9e6dc' ), { upper: .062, elbow: .056, fore: .05, wrist: .05, end: .8 } );
			// A great ball for each hand, with three smaller ones growing out of it.
			for ( const [ side, own, other ] of [ [ 'R', red, blue ], [ 'L', blue, red ] ] ) {

				const g = new Group(), s = side === 'L' ? 1 : - 1;
				const add = ( r, colour, d ) => { const b = new Mesh( new SphereGeometry( r, 64, 48 ), M.lacquer( colour, { roughness: .42, clearcoat: .7, clearcoatRoughness: .16 } ) ); b.position.set( 0, - d, 0 ); g.add( b ); };
				add( m.ball, own, 0 );
				add( .068, other, m.ball + .035 );
				add( .04, own, m.ball + .115 );
				add( .026, other, m.ball + .165 );
				g.userData.side = s;
				c.on( side + 'wrist', g, 0, 0, 0 );

			}

		}
	},

	// ----- Rose -------------------------------------------------------------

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
			c.throat( M.sleeve( '#b98d78' ), .056, .6 );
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
			c.throat( M.sleeve( '#b98d78' ), .056, .6 );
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
			c.throat( M.sleeve( '#b98d78' ), .049, .55 );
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
		measure: { turns: 3, top: .2, hem: .46, drop: .44, rim: .0095, cuff: .066 },
		figure: () => ( {
			proportions: WOMAN, pointe: true, hipShare: .8, limits: { bend: [ - 8, 14 ] },
			colliders: [ { joint: 'hips', outline: [ [ 0, .16 ], [ .13, .16 ], [ .21, .1 ], [ .33, .0 ], [ .45, - .13 ], [ .5, - .26 ], [ .5, - .32 ], [ 0, - .32 ] ] }, { joint: 'chest', outline: [ [ 0, .16 ], [ .12, .15 ], [ .15, .04 ], [ .12, - .14 ], [ 0, - .16 ] ] } ]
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
			c.throat( M.sleeve( '#e2cfae' ), .046, .62 );
			c.trunk( black, { rows: BODY.woman, start: .055, end: 1 } );
			c.arms( black, { yoke: true, upper: .046, elbow: .04, fore: .038, wrist: .036, end: .62 } );
			// Cone cuffs of blue metal with white rolled edges.
			for ( const side of [ 'L', 'R' ] ) {

				c.turned( side + 'elbow', [ [ m.cuff, - .035, 1 ], [ .054, - .1 ], [ .04, - .17 ], [ .034, - .225, 1 ] ], M.metal( '#6f86b8', { roughness: .36 } ) );
				c.ring( side + 'elbow', m.cuff, .008, white, [ 0, - .035, 0 ] );
				c.ring( side + 'elbow', .035, .0065, white, [ 0, - .225, 0 ] );

			}
			c.hands( 'flat', M.cloth( '#eadfbf' ) );
			// One strip winds three times round a stepped cone and widens as it falls.
			const T = m.turns * TAU, y = t => .13 - m.drop * t, inner = t => .118 + .18 * t, ease = t => Math.min( 1, t * 9, ( 1 - t ) * 14 );
			const outer = t => inner( t ) + ( m.top + ( m.hem - m.top ) * t ** .85 - inner( t ) ) * Math.sin( ease( t ) * Math.PI / 2 );
			const at = ( r, t ) => [ Math.sin( t * T ) * r, y( t ), Math.cos( t * T ) * r ];
			const strip = new Mesh( sheet( ( u, t ) => { const p = at( inner( t ) + ( outer( t ) - inner( t ) ) * u, t ); p[ 1 ] -= u * .018; return p; }, 6, 300 ), M.metal( '#9db4dc', { roughness: .42, metalness: .75 } ) );
			// Between two turns stands a black cone that flares towards the lower one, and never hangs below the last.
			const wall = new Mesh( sheet( ( u, t ) => { const low = Math.min( 1, t + 1 / m.turns ), r = inner( t ) * .96 + ( inner( low ) * .985 - inner( t ) * .96 ) * u ** 1.6; return [ Math.sin( t * T ) * r, y( t ) + ( y( low ) - y( t ) ) * u, Math.cos( t * T ) * r ]; }, 10, 300 ), M.lacquer( '#1c1516', { roughness: .3 } ) );
			const line = f => Array.from( { length: 181 }, ( _, i ) => at( f( i / 180 ), i / 180 ) );
			const edge = new Mesh( tubeAlong( line( outer ).map( p => [ p[ 0 ], p[ 1 ] - .018, p[ 2 ] ] ), m.rim, { segments: 420 } ), white );
			const g = new Group();
			g.add( strip, wall, edge );
			for ( const p of [ line( outer )[ 0 ], line( outer ).at( - 1 ) ] ) { const end = new Mesh( new SphereGeometry( m.rim, 16, 12 ), white ); end.position.set( p[ 0 ], p[ 1 ] - .018, p[ 2 ] ); g.add( end ); }
			c.on( 'hips', g );
			c.legs( black );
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
			// White buttons down the outside of the arms and legs.
			buttons( c, [ 'shoulder', 'elbow', 'wrist' ], { count: 11, radius: .0085, from: .02, to: .97, out: [ .049, .046, .038, .039, .027 ] } );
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

function lying( radius, tube, material, y = 0 ) {

	const geometry = new TorusGeometry( radius, tube, 20, 96 );
	geometry.rotateX( Math.PI / 2 );
	const ring = new Mesh( geometry, material );
	ring.position.y = y;
	return ring;

}

function many( c, joint, sets, paints, detail = 40 ) {

	const ball = new SphereGeometry( 1, detail, detail * .75 | 0 );
	for ( const key in sets ) {

		const group = new InstancedMesh( ball, M.lacquer( paints[ key ] ), sets[ key ].length );
		sets[ key ].forEach( ( matrix, i ) => group.setMatrixAt( i, matrix ) );
		c.on( joint, group );

	}

}

// Close-fitting cloth over the back of the head; with cheeks, down to the jaw.
function hood( c, colour, { cheeks = false, neck = true, open = 1 } ) {

	const skull = join( .03, ellipsoid( 0, .122, - .008, .0785, .0935, .0965 ), ellipsoid( 0, .062, - .012, .0715, .07, .07 ), ...( neck ? [ bar( [ 0, .02, - .03 ], [ 0, - .062, - .038 ], .052, .055 ) ] : [] ) );
	const face = cheeks ? ellipsoid( 0, .066, .1, .058, .094, .085 ) : ellipsoid( 0, .066, .095, .0665 * open, .1, .092 );
	c.on( 'head', new Mesh( mesh( carve( .006, skull, face ), [ - .1, - .13, - .13, .1, .24, .12 ], .0036 ), M.cloth( colour, colour === BLACK ? LEOTARD : {} ) ) );

}

function hat( c, { brim } ) {

	// Tipped so far back that the brim stands round the face.
	const yellow = M.lacquer( '#e6bd48' ), dome = bands( [ [ .16, '#8fb4ee' ], [ .3, '#dfe6ee' ], [ 1, '#5a86d6' ] ], .05 ), g = new Group(), roll = lying( brim - .036, .036, yellow );
	roll.scale.y = .8;
	g.add( roll );
	// The brim closes over the hair.
	const under = mesh2( [ [ brim - .06, .012 ], [ .06, .04 ], [ 0, .05 ] ], yellow );
	g.add( under );
	c.on( 'head', g, 0, .142, - .03 ).rotation.x = - .62;
	c.turned( 'head', [ [ .094, 0 ], [ .096, .03 ], [ .086, .066 ], [ .06, .096 ], [ .022, .112 ], [ 0, .113 ] ], M.lacquer(), { paint: t => dome( t ), at: [ 0, .158, - .042 ] } ).rotation.x = - .4;
	c.ball( 'head', .018, M.lacquer( '#8d8a52' ), [ 0, .272, - .09 ], 24 );
	hood( c, '#54291f', { neck: false, open: 1.1 } );

}
const mesh2 = ( outline, material ) => new Mesh( new LatheGeometry( outline.map( p => new Vector2( ...p ) ), 64 ), material );

// The diver's helmet: a silver ball, a red band from ear to ear, and a painted face among four glass lenses.
function diverHead( c, R ) {

	const y = R * .56, silver = M.metal( '#b4b0b6', { roughness: .45, metalness: .8 } );
	c.ball( 'head', R, silver, [ 0, y, 0 ], 96 );
	// The band, a little proud of the ball.
	const band = new Mesh( new SphereGeometry( R * 1.012, 96, 24, 0, TAU, 1.36, .66 ), M.lacquer( '#c03a22' ) );
	band.rotation.x = Math.PI / 2;
	c.on( 'head', band, 0, y, 0 );
	const put = ( object, x, up, lift = 0 ) => { // on the front of the ball, seen straight on: x and up as parts of its radius

		const k = Math.sqrt( Math.max( 0, 1 - x * x - up * up ) ), out = new Vector3( x, up, k );
		object.quaternion.setFromUnitVectors( new Vector3( 0, 0, 1 ), out );
		return c.on( 'head', object, out.x * ( R + lift ), y + out.y * ( R + lift ), out.z * ( R + lift ) );

	};
	const rim = M.metal( '#e8e6da', { roughness: .25 } ), lens = M.glass( '#6d6266' );
	for ( const [ x, up, r ] of [ [ 0, .65, .3 ], [ - .56, - .04, .36 ], [ .56, - .04, .36 ], [ 0, - .57, .21 ] ] ) {

		const glass = new Mesh( new SphereGeometry( r * R, 48, 32 ), lens );
		glass.scale.z = .42;
		put( glass, x, up, - r * r * R * .5 );
		const edge = new Mesh( new TorusGeometry( r * R, .0055, 12, 72 ), rim );
		put( edge, x, up, - r * r * R * .5 + .002 );

	}
	const pale = M.painted( '#d9dcc8' ), ink = M.painted( '#1c1715' );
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

	const n = m.count, rods = new InstancedMesh( new CylinderGeometry( .0098, .0098, 1, 12 ), M.lacquer( '#b46a2a', { roughness: .55, clearcoat: .3 } ), n ), tips = new InstancedMesh( new SphereGeometry( .0118, 16, 12 ), M.painted( '#ece4cc' ), n );
	c.add( rods, tips );
	rods.castShadow = tips.castShadow = rods.receiveShadow = true;
	rods.frustumCulled = tips.frustumCulled = false;
	const at = new Vector3(), way = new Vector3(), dir = new Vector3(), side = new Vector3(), q = new Quaternion(), matrix = new Matrix4(), one = new Vector3( 1, m.fringe, 1 ), unit = new Vector3( 1, 1, 1 );
	c.moving.push( ( time ) => {

		const { figure } = c, chest = figure.joints.chest, facing = t => { const s = figure.score.sample( t ); return ( s.turn + s.twist ) * Math.PI / 180; };
		const speed = t => ( facing( t + .02 ) - facing( t - .02 ) ) / .04;
		const push = t => { const w = speed( t ); return w * w; };
		// How far they fly: the outward pull of the turn against their weight, a little late; and they trail behind the turn.
		const flown = Math.max( 0, swing( push, time, { frequency: 1.5, damping: .35 } ) ), trail = swing( speed, time, { frequency: 1.4, damping: .2 } ) - speed( time );
		const out = Math.atan( .36 * flown ), drag = Math.max( - .5, Math.min( .5, trail * .09 ) );
		for ( let i = 0; i < n; i ++ ) {

			const a = i / n * TAU, uneven = Math.sin( i * 12.9898 ) * 43758.5453 % 1, k = .88 + .24 * Math.abs( uneven );
			dir.set( Math.sin( a ), 0, Math.cos( a ) );
			side.set( Math.cos( a ), 0, - Math.sin( a ) );
			at.copy( dir ).multiplyScalar( m.shoulder * .985 );
			at.y = .045;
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

	const silver = M.metal( '#d6d8de', { roughness: .27 } ), H = height;
	const form = join( .004, ( x, y, z ) => ( z > 0 ? skullOf( x, y, z ) : skullOf( x, y, z * 1.02 ) ), bar( [ 0, .27, .121 ], [ 0, .085, .111 ], .004, .0145 ) );
	function skullOf( x, y, z ) { return ellipsoidish( x, y, z ); }
	const wide = profile( [ [ 0, .052 ], [ .06, .066 ], [ .25, .092 ], [ .5, .115 ], [ .72, .126 ], [ .88, .1 ], [ .96, .062 ], [ 1, 0 ] ] );
	function ellipsoidish( x, y, z ) {

		const t = ( y + .07 ) / H, r = wide( Math.min( 1, Math.max( 0, t ) ) ), d = Math.hypot( x, z * .95 ) - r;
		if ( t > 1 ) return Math.hypot( Math.max( 0, d ), y + .07 - H );
		return Math.max( d * .8, - .07 - y );

	}
	const holes = mirror( ( x, y, z ) => { const u = ( x - .047 ) / .0215, v = ( y - H * .37 ) / .018; return Math.max( ( Math.hypot( u, v * ( 1 + .35 * u * u ) ) - 1 ) * .016, .05 - z ); } );
	const shell = carve( .003, form, holes );
	c.on( 'head', new Mesh( mesh( shell, [ - .15, - .09, - .16, .15, H - .05, .16 ], .0042 ), silver ) );
	const dark = new Mesh( new SphereGeometry( 1, 32, 24 ), M.cloth( '#0b0908' ) );
	dark.scale.set( .088, .07, .092 );
	c.on( 'head', dark, 0, H * .37, .0 );
	// The seam where front and back are laced together.
	for ( const s of [ - 1, 1 ] ) c.on( 'head', new Mesh( tubeAlong( Array.from( { length: 24 }, ( _, i ) => { const t = .06 + i / 23 * .88; return [ s * ( wide( t ) + .0005 ), t * H - .07, - .004 ]; } ), .0011 ), M.painted( '#4c4a4a' ) ) );

}

function speckles() {

	const red = new Color( '#cc4433' ), blue = new Color( '#50609c' ), white = new Color( '#efece4' ), out = new Color();
	const hash = ( a, b ) => { const s = Math.sin( a * 127.1 + b * 311.7 ) * 43758.5453; return s - Math.floor( s ); };
	return ( angle, y, r ) => {

		const cell = .034, row = Math.floor( y / cell );
		out.copy( white );
		for ( let j = row - 1; j <= row + 1; j ++ ) {

			const n = Math.max( 6, Math.round( TAU * .19 / cell ) ), place = angle / TAU * n;
			for ( let i = Math.floor( place ) - 1; i <= Math.floor( place ) + 1; i ++ ) {

				const k = ( i % n + n ) % n, x = ( i + .5 + ( hash( k, j ) - .5 ) * .75 - place ) / n * TAU * r, dy = ( j + .5 + ( hash( k + 40, j ) - .5 ) * .75 ) * cell - y;
				const size = .0052 + hash( k, j + 9 ) * .003, d = Math.hypot( x, dy ) - size;
				if ( d < .0012 ) out.lerp( hash( k + 7, j + 3 ) > .5 ? red : blue, Math.min( 1, ( .0012 - d ) / .0016 ) );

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
function buttons( c, [ a, b, d ], { count, radius, from, to, out, only, flat = .7, material = M.painted( '#ece6d6' ) } ) {

	const far = typeof out === 'function' ? out : profile( out.map( ( r, i ) => [ i / ( out.length - 1 ), r ] ) );
	for ( const side of only ? [ only ] : [ 'L', 'R' ] ) {

		const s = side === 'L' ? 1 : - 1, set = new InstancedMesh( new SphereGeometry( radius, 16, 12 ), material, count ), at = new Vector3(), q = new Quaternion(), matrix = new Matrix4(), scale = new Vector3( flat, 1, 1 );
		set.castShadow = true;
		set.frustumCulled = false;
		c.add( set );
		c.moving.push( () => {

			const j = c.figure.joints, first = j[ side + a ], second = j[ side + b ], third = j[ side + d ], l1 = first.position.distanceTo( second.position ), l2 = second.position.distanceTo( third.position );
			for ( let i = 0; i < count; i ++ ) {

				const t = from + ( to - from ) * i / ( count - 1 ), along = t * ( l1 + l2 ), upper = along < l1;
				at.lerpVectors( upper ? first.position : second.position, upper ? second.position : third.position, upper ? along / l1 : ( along - l1 ) / l2 );
				// Across a joint the outside turns with it.
				q.copy( first.quaternion ).slerp( second.quaternion, Math.min( 1, Math.max( 0, .5 + ( along - l1 ) / .12 ) ) );
				at.add( new Vector3( s * far( t ), 0, 0 ).applyQuaternion( q ) );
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

