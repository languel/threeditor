import { Recorder, takeToClip } from '../core/Recorder.js';
import { timelineData } from '../animation/TimelineData.js';

/**
 * Performs, records and plays back takes on a running engine. `driver` moves the
 * scene from a live source: { targets(), update( delta ), ready }. Takes are
 * ordinary timeline clips. A new take plays from the start of the scene with
 * everything else that is on the timeline, and mutes the take it replaces.
 *
 * It is an engine system: `engine.use( session )`.
 */
export class CaptureSession {

	constructor( engine, driver, { name = 'Take', onChange = () => {} } = {} ) {

		this.engine = engine;
		this.driver = driver;
		this.name = name;
		this.onChange = onChange;
		this.live = false; // the driver, rather than the timeline, moves its targets
		this.recorder = null;
		this.limit = Infinity;
		this.about = {}; // kept with the takes that are recorded, such as the film they follow

	}

	/** The take that plays, unless someone is live. */
	get playing() { return this.live ? undefined : this.takes.find( clip => ! clip.mute ); }

	get recording() { return Boolean( this.recorder ); }

	get takes() { return timelineData( this.engine.scene ).clips.filter( clip => clip.take === this.name ); }

	/** When the last thing on the timeline ends. */
	get length() {

		return Math.max( 0, ...timelineData( this.engine.scene ).clips.filter( clip => ! clip.mute ).map( clip => clip.start + clip.duration ) );

	}

	update( engine, time, delta ) {

		if ( this.live ) {

			// A host may put its own copy of the timeline back while a performer is live.
			if ( this.takes.some( clip => ! clip.mute ) ) this.goLive();
			this.driver.update( delta );

		}
		if ( this.recorder && this.recorder.now() >= this.limit ) this.stop();
		// Play in a loop. Only seeking back restarts what the timeline cannot.
		else if ( ! this.recorder && this.length > 0 && time > this.length + .25 ) engine.seek( 0 );

	}

	/** Let the driver move the scene. The takes rest until one is chosen, because
	 * the timeline would put their values back every frame. */
	goLive() {

		this.live = true;
		this.write( clips => clips.map( clip => clip.take === this.name ? { ...clip, mute: true } : clip ) );

	}

	record( limit = Infinity ) {

		if ( this.recorder ) return;
		this.goLive();
		this.limit = limit;
		this.engine.seek( 0 );
		this.recorder = new Recorder( this.engine, { fps: 30, events: false } );
		for ( const target of this.driver.targets() ) this.recorder.trackTarget( target );
		this.recorder.start();
		this.onChange();

	}

	/** End the recording, keep it as a clip, and play it. Returns the clip. */
	stop() {

		const { recorder } = this;
		if ( ! recorder ) return null;
		this.recorder = null;
		const take = recorder.stop( { tolerance: .002 } );
		this.live = false;
		if ( take.duration < .2 ) {

			const last = this.takes.at( - 1 );
			if ( last ) this.choose( last.id );
			else this.onChange();
			return null;

		}
		const number = 1 + Math.max( 0, ...this.takes.map( clip => Number( clip.name.match( /(\d+)$/ )?.[ 1 ] ) || 0 ) );
		const clip = { ...this.toClip( take, `${ this.name } take ${ number }` ), take: this.name, extrapolate: 'hold', ...this.about };
		this.edit( clips => [ ...clips.map( other => other.take === this.name ? { ...other, mute: true } : other ), clip ] );
		this.engine.seek( 0 );
		return clip;

	}

	toClip( take, name ) { return takeToClip( take, { name } ); }

	/** Play this take instead of the others. */
	choose( id ) {

		this.live = false;
		this.edit( clips => clips.map( clip => {

			if ( clip.take !== this.name ) return clip;
			const { mute, ...playing } = clip;
			return clip.id === id ? playing : { ...playing, mute: true };

		} ) );
		this.engine.seek( 0 );

	}

	remove( id ) {

		const playing = this.takes.find( clip => clip.id === id && ! clip.mute );
		this.edit( clips => clips.filter( clip => clip.id !== id ) );
		const last = this.takes.at( - 1 );
		if ( playing && last ) this.choose( last.id );

	}

	// userData can be shared with the project the scene was loaded from, so replace it.
	write( change ) {

		const { scene } = this.engine, data = timelineData( scene );
		scene.userData = { ...scene.userData, timeline: { ...data, clips: change( data.clips ) } };

	}

	edit( change ) {

		this.write( change );
		this.onChange( this.engine.scene.userData.timeline );

	}

}
