// Puts the ballet on stage. The project holds an object for each performer (userData.triadic.costume says which costume)
// and the dance as clips on the timeline; this builds the figures and the sets round them and, for any time, poses them.
//
//   const ballet = createBallet( { scene, group, renderer } );
//   ballet.update( time );   // seconds
//
// Nothing here remembers the frame before: every picture is worked out from its time alone.

import { Group } from 'three';
import { timelineData, valueAt } from '../../../engine/animation/TimelineData.js';
import { COSTUMES } from './costumes.js';
import { Figure } from './figure.js';
import { Costume } from './kit.js';
import { Music } from './music.js';
import { clipScore } from './score.js';
import { Lights, SETS, titleCard } from './sets.js';

export function createBallet( { scene, group, renderer = null, shadow } ) {

	const stage = new Group(), performers = new Map(), sets = {}, before = { background: scene.background, environment: scene.environment, power: scene.environmentIntensity };
	stage.name = 'Costumes and sets';
	stage.userData.runtime = true;
	group.add( stage );
	const lights = new Lights( renderer, { shadow } );
	stage.add( lights );
	let doc = null, parts = [], shown = null, sections = [];

	const performer = object => {

		if ( performers.has( object.uuid ) ) return performers.get( object.uuid );
		const { costume: id, measure: own } = object.userData.triadic, recipe = COSTUMES[ id ], measure = { ...recipe.measure, ...own };
		const figure = new Figure( recipe.figure( measure ) ), costume = new Costume( figure );
		figure.name = recipe.title;
		recipe.build( costume, measure );
		stage.add( figure );
		const made = { object, figure, costume, id };
		performers.set( object.uuid, made );
		return made;

	};
	const set = name => {

		if ( sets[ name ] ) return sets[ name ];
		const made = sets[ name ] = new Group();
		made.name = 'Set · ' + name;
		SETS[ name ].build( made, SETS[ name ].measure );
		stage.add( made );
		return made;

	};

	// How high the floor is under a dancer's clip: that of the set which stands there at the time.
	const groundOf = ( clips, { start } ) => {

		const on = clips.find( clip => start >= clip.start - 1e-3 && start < clip.start + clip.duration - 1e-3 && clip.tracks?.some( ( { target } ) => target.object === group.uuid && target.property === 'triadic.set' ) );
		const keys = on?.tracks.find( ( { target } ) => target.property === 'triadic.set' ).keys;
		return ( x, z, time = start ) => SETS[ keys && valueAt( keys, Math.min( on.duration, Math.max( 0, time - on.start ) ) + 1e-3 ) ]?.ground?.( x, z ) ?? 0;

	};

	// A double exposure: a figure, or the floor of a set, that is only partly there.
	const dissolve = ( figure, { seen = 1, size = 1, above = 0 } ) => {

		figure.scale.setScalar( size );
		figure.position.y += above;
		if ( ! figure.userData.dissolves ) return;
		const plain = size === 1 && seen === 1;
		figure.visible = seen > 0;
		figure.traverse( part => {

			if ( ! part.material ) return;
			part.userData.casts ??= part.castShadow;
			part.castShadow = plain && part.userData.casts;
			part.renderOrder = plain ? 0 : 1;
			for ( const one of [ part.material ].flat() ) one.opacity = seen;

		} );

	};
	const expose = ( { group: made, inks }, amount ) => {

		made.visible = amount > 0;
		for ( const [ material, ink ] of inks ) material.color.copy( ink ).multiplyScalar( amount );

	};

	// Reads the timeline again when it has been edited.
	function read() {

		const now = timelineData( scene );
		if ( now === doc ) return;
		doc = now;
		const objects = {};
		group.traverse( object => { if ( object.userData.triadic?.costume ) objects[ object.uuid ] = object; } );
		parts = [];
		for ( const clip of doc.clips ?? [] ) for ( const uuid of new Set( ( clip.tracks ?? [] ).map( track => track.target.object ) ) ) {

			if ( ! objects[ uuid ] || clip.mute ) continue;
			const made = performer( objects[ uuid ] ), score = clipScore( clip, objects[ uuid ] ), ground = groundOf( doc.clips, clip );
			made.figure.ground = ground;
			made.figure.perform( score );
			if ( clip.tracks.some( ( { target, keys } ) => /\.(seen|size)$/.test( target.property ) && keys.some( ( { value } ) => value !== 1 ) ) && ! made.figure.userData.dissolves ) {

				made.figure.userData.dissolves = true;
				made.figure.traverse( ( { material } ) => { for ( const one of [ material ].flat() ) if ( one ) { one.transparent = one.forceSinglePass = true; } } );

			}
			parts.push( { ...made, score, ground, steps: made.figure.steps, heights: made.figure.heights } );

		}
		sections = ( doc.clips ?? [] ).flatMap( clip => {

			const own = property => ( clip.tracks ?? [] ).find( ( { target } ) => target.object === group.uuid && target.property === property )?.keys, keys = own( 'triadic.set' );
			return keys ? [ { start: clip.start, end: clip.start + clip.duration, keys, light: own( 'triadic.light' ), floor: own( 'triadic.floor' ) } ] : [];

		} );
		for ( const { keys } of sections ) for ( const { value } of keys ) if ( SETS[ value ] ) set( value ); else if ( value.startsWith?.( 'card:' ) ) title( value.slice( 5 ) );

	}

	const inks = {};
	const floors = name => inks[ name ] ??= { group: sets[ name ], inks: new Map( ( found => { sets[ name ].traverse( ( { material } ) => { for ( const one of [ material ].flat() ) if ( one?.color ) found.push( [ one, one.color.clone() ] ); } ); return found; } )( [] ) ) };

	function dress( name ) {

		if ( shown === name ) return;
		shown = name;
		for ( const key in sets ) sets[ key ].visible = key === name;
		if ( ! SETS[ name ] ) return;
		scene.environment = lights.set( name, SETS[ name ] ) ?? before.environment;

	}
	// The titles between the rows: a sheet of the row's colour with a word on it.
	function title( id ) {

		const { card, colours } = group.userData.triadic.cards?.[ id ] ?? {};
		const key = 'card:' + id;
		if ( ! card || sets[ key ] ) return;
		const made = sets[ key ] = new Group();
		made.name = 'Title · ' + card[ 0 ];
		made.add( titleCard( card, colours ) );
		stage.add( made );

	}

	function update( time ) {

		read();
		// A cut belongs to the new dance, whatever the last digits of the time say.
		const now = time + 1e-4, here = sections.findLast( ( { start } ) => now >= start ) ?? sections[ 0 ];
		dress( here && valueAt( here.keys, time - here.start ) );
		const power = here?.light?.length ? valueAt( here.light, time - here.start ) : 1;
		lights.dim( power );
		scene.environmentIntensity = ( SETS[ shown ]?.light.environment ?? 0 ) * power;
		if ( sets[ shown ] && SETS[ shown ] ) expose( floors( shown ), here?.floor?.length ? valueAt( here.floor, time - here.start ) : 1 );
		for ( const { figure } of performers.values() ) figure.visible = false;
		for ( const part of parts ) {

			const { figure, costume, score, steps, heights, ground, object } = part;
			if ( now < score.start || now >= score.end || ! object.visible ) continue;
			figure.visible = true;
			figure.score = score;
			figure.steps = steps;
			figure.heights = heights;
			figure.ground = ground;
			const state = figure.pose( time );
			costume.update( time, state );
			dissolve( figure, state );

		}

	}

	// The music keeps the time: the timeline and the picture follow it.
	const music = new Music( group.userData.sections ?? [] );
	const transport = {
		name: 'Triadic Ballet',
		get time() { return music.time; },
		get duration() { return music.duration; },
		get playing() { return music.playing; },
		get busy() { return Boolean( music.starting ); },
		play: () => music.play(), pause: () => music.pause(), seek: time => music.seek( time )
	};

	return {
		music, transport,
		get sections() { return group.userData.sections ?? []; },
		stage, performers, lights, update, read,
		get parts() { read(); return parts; },
		get set() { return shown; },
		// Draws everything once out of sight, so that no cut has to wait for a costume.
		warm( camera ) {

			if ( ! renderer?.compile ) return;
			read();
			const seen = [];
			stage.traverse( object => { seen.push( [ object, object.visible, object.frustumCulled ] ); object.visible = true; object.frustumCulled = false; } );
			for ( const { keys } of sections ) for ( const { value } of keys ) if ( SETS[ value ] ) lights.set( value, SETS[ value ] );
			shown = null;
			scene.environment = Object.values( lights.maps )[ 0 ] ?? null;
			renderer.compile( scene, camera );
			stage.traverse( ( { material } ) => { for ( const one of [ material ].flat() ) if ( one?.map ) renderer.initTexture( one.map ); } );
			// Compiling alone leaves the shapes and the shadows to the first picture that needs them. The next one covers this.
			const target = renderer.getRenderTarget();
			renderer.setRenderTarget( null );
			renderer.render( scene, camera );
			renderer.setRenderTarget( target );
			for ( const [ object, visible, culled ] of seen ) { object.visible = visible; object.frustumCulled = culled; }

		},
		dispose() {

			music.dispose();
			lights.dispose();
			stage.traverse( part => { part.geometry?.dispose(); for ( const one of [ part.material ].flat() ) { one?.map?.dispose(); one?.dispose(); } } );
			stage.removeFromParent();
			scene.environment = before.environment;
			scene.environmentIntensity = before.power;

		}
	};

}
