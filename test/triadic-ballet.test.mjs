import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ObjectLoader, Vector3 } from 'three';
import { COSTUMES } from '../demos/triadic-ballet/lib/costumes.js';
import { CHANNELS, Figure } from '../demos/triadic-ballet/lib/figure.js';
import { Costume } from '../demos/triadic-ballet/lib/kit.js';
import { beats, TEMPO } from '../demos/triadic-ballet/lib/music.js';
import { PIECES } from '../demos/triadic-ballet/lib/pieces.js';
import { readPart } from '../demos/triadic-ballet/lib/score.js';
import { SETS } from '../demos/triadic-ballet/lib/sets.js';
import { check } from '../tools/check-triadic.mjs';

const files = await Promise.all( PIECES.map( async piece => ( { ...piece, json: JSON.parse( await readFile( new URL( '../demos/triadic-ballet/' + piece.file, import.meta.url ) ) ) } ) ) );

test( 'moves become keys, and a new move takes over from one that is not over', () => {

	const { bend, Lur, Rur } = readPart( [ [ 10, { bend: 4 } ], [ 11, 13, { bend: 24, arms: { ur: 90 } }, 'linear' ], [ 12, 14, { bend: 0 }, 'linear' ] ], 10 );
	assert.deepEqual( bend.map( key => [ key.time, key.value ] ), [ [ 0, 4 ], [ 1, 4 ], [ 2, 14 ], [ 4, 0 ] ] );
	assert.deepEqual( Lur, Rur );
	assert.throws( () => readPart( [ [ 0, { knee: 3 } ] ], 0 ), /no channel/ );

} );

test( 'every costume can be made without a screen, and all its points are finite', () => {

	for ( const [ id, { figure, measure, build } ] of Object.entries( COSTUMES ) ) {

		const body = new Figure( figure( measure ) ), costume = new Costume( body );
		build( costume, measure );
		body.perform( { start: 0, end: 1, sample: defaults } );
		costume.update( 0, body.pose( 0 ) );
		let points = 0;
		body.traverse( ( { geometry } ) => {

			if ( ! geometry ) return;
			const { array } = geometry.attributes.position;
			points += array.length / 3;
			assert.ok( array.every( Number.isFinite ), `${ id } has a broken surface` );

		} );
		assert.ok( points > 5000, id );

	}

} );
const defaults = () => ( { ...CHANNELS, x: 0, z: 0, turn: 0 } );

test( 'the body inside a costume follows the figure, and the figure rides smoothly', () => {

	const { figure, measure, build } = COSTUMES.faltenrock, body = new Figure( figure( measure ) ), costume = new Costume( body );
	build( costume, measure );
	// Up on the toes, a foot lifted, arms overhead, then down into a deep bend: all within four seconds.
	const channels = readPart( [ [ 0, { rise: 1, stance: .01, turnout: 3, step: .21, lift: .05, arms: { ur: 30, us: 20, fr: 30, fs: 20, hr: 30, hs: 20 } } ], [ .5, 1.2, { arms: { ur: 160, fr: 176, hr: 176 } } ], [ 1, 1.2, { Lfree: 1, Ltr: 24, Lts: 52, Lkr: - 52 } ], [ 1.3, 1.5, { Lfree: 0 } ], [ 2, 2.4, { rise: 0, plie: .5 } ] ], 0 );
	const sample = time => { const out = defaults(); for ( const name in channels ) { const keys = channels[ name ], i = keys.findLastIndex( key => key.time <= time ), a = keys[ Math.max( 0, i ) ], b = keys[ Math.min( keys.length - 1, i + 1 ) ], t = b.time > a.time ? Math.min( 1, Math.max( 0, ( time - a.time ) / ( b.time - a.time ) ) ) : 1; out[ name ] = a.value + ( b.value - a.value ) * t * t * ( 3 - 2 * t ); } out.x = time * .2; return out; };
	body.perform( { start: 0, end: 4, sample } );
	const dancer = costume.body, at = name => new Vector3().setFromMatrixPosition( dancer.bones.find( bone => bone.name === name ).matrix ), last = {};
	for ( let time = 0; time < 3.9; time += .04 ) {

		costume.update( time, body.pose( time ) );
		for ( const [ bone, joint ] of [ [ 'left_arm', 'Lshoulder' ], [ 'right_hand', 'Rwrist' ], [ 'left_knee', 'Lknee' ], [ 'right_foot', 'Rankle' ] ] ) assert.ok( at( bone ).distanceTo( body.joints[ joint ].position ) < 1e-4, `${ bone } at ${ time }` );
		assert.ok( at( 'left_leg' ).distanceTo( body.joints.Lhip.position ) < .02, `the legs leave the trunk at ${ time }` );
		// Toes stay above the floor, and the hips never jolt.
		for ( const side of [ 'L', 'R' ] ) assert.ok( body.joints[ side + 'toe' ].position.y > - .006, `a foot goes through the floor at ${ time.toFixed( 2 ) }` );
		const { y } = body.joints.hips.position, speed = y - ( last.y ?? y );
		assert.ok( Math.abs( speed - ( last.speed ?? speed ) ) < .012, `the hips jolt at ${ time.toFixed( 2 ) }` );
		Object.assign( last, { y, speed } );

	}

} );

for ( const { title, json, passages } of files ) test( `the project file is the notation, built: ${ title }`, () => {

	const scene = new ObjectLoader().parse( json.scene ), { sections, triadic } = scene.getObjectByName( 'Ballet' ).userData;
	assert.deepEqual( sections.map( one => one.id ), passages.map( one => one.id ) );
	for ( const { id, start, film, duration } of sections ) {

		const { set, card, film: written } = passages.find( one => one.id === id );
		assert.ok( card ? triadic.cards[ id ] : ( Array.isArray( set ) ? set.map( one => one[ 1 ] ) : [ set ] ).every( name => SETS[ name ] ), id );
		// A set that changes with the film's cuts changes at the same moments here.
		if ( Array.isArray( set ) ) {

			const { keys } = scene.userData.timeline.clips.find( one => one.id === `stage-${ id }` ).tracks.find( one => one.target.property === 'triadic.set' );
			const shown = t => keys.findLast( key => key.time <= t - film[ 0 ] + 1e-3 )?.value;
			assert.equal( keys[ 0 ].time, 0 );
			for ( const [ i, [ t, name ] ] of set.entries() ) for ( const at of [ t, ( set[ i + 1 ]?.[ 0 ] ?? 1e9 ) - .04 ] ) if ( at >= film[ 0 ] && at < film[ 1 ] ) assert.equal( shown( at ), name, `${ id } at ${ at }` );

		}
		assert.deepEqual( film, written );
		assert.ok( Math.abs( start * 25 - Math.round( start * 25 ) ) < 1e-6 && Math.abs( duration * 25 - Math.round( duration * 25 ) ) < 1e-6, `${ id } starts and ends on a frame` );

	}
	const { clips, markers } = scene.userData.timeline;
	assert.ok( markers.length >= passages.length );
	for ( const { tracks } of clips ) for ( const { target } of tracks ) assert.ok( scene.getObjectByProperty( 'uuid', target.object ), 'a track moves an object of the scene' );

} );

for ( const { title, json } of files ) test( `the placeholder beat follows the film’s tempo and stays inside each dance: ${ title }`, () => {

	const { sections } = json.scene.object.children.find( one => one.name === 'Ballet' ).userData, notes = beats( sections );
	assert.ok( notes.length );
	for ( const { id, start, duration, film } of sections ) if ( film ) {

		const own = notes.filter( ( [ time ] ) => time >= start && time < start + duration );
		assert.ok( TEMPO[ id ], id );
		assert.ok( own.length >= Math.floor( duration * TEMPO[ id ].bpm / 60 ), `${ id }: a note on every beat` );

	}

} );

// Five looks a second; tools/check-triadic.mjs takes any number.
for ( const { title, file } of files ) test( `nobody slides, breaks, or walks through anybody: ${ title }`, async () => {

	const { slide, stretch, arm, touch, broken } = await check( { fps: 5, file } );
	assert.deepEqual( { slide, stretch, arm, touch, broken }, { slide: [], stretch: [], arm: [], touch: [], broken: [] } );

} );
