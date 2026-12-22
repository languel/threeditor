import { clipSceneTimes, clipSourceTime, valueAt } from '../../../engine/animation/TimelineData.js';

export function createCurveView( select ) {

	const canvas = document.createElement( 'canvas' );
	canvas.className = 'animation-curve-view';
	canvas.setAttribute( 'aria-label', 'Animation curve over time' );
	let clip, keys, time, playhead, dots = [];

	function draw() {

		if ( canvas.hidden ) return;
		const { clientWidth: w, clientHeight: h } = canvas;
		if ( w < 110 || h < 52 ) return;
		const ratio = window.devicePixelRatio || 1;
		const width = Math.round( w * ratio ), height = Math.round( h * ratio );
		if ( canvas.width !== width ) canvas.width = width;
		if ( canvas.height !== height ) canvas.height = height;
		const ctx = canvas.getContext( '2d' );
		ctx.setTransform( ratio, 0, 0, ratio, 0, 0 );
		ctx.clearRect( 0, 0, w, h );
		const theme = getComputedStyle( canvas );
		const text = theme.color;
		const accent = theme.getPropertyValue( '--theme-accent' ).trim() || '#56b6ff';
		ctx.font = '11px system-ui';
		ctx.fillStyle = text;
		dots = [];
		if ( ! clip || ! keys.length ) {

			ctx.fillText( 'Choose a clip and a numeric parameter track.', 12, 22 );
			return;

		}
		const left = 55, top = 14, right = w - 15, bottom = h - 23;
		// Drawn in scene time, so stretched, reversed and repeating strips read as they play.
		const start = clip.start;
		const steps = Math.min( 640, Math.round( right - left ) );
		const end = start + clip.duration;
		const samples = Array.from( { length: steps + 1 }, ( _, step ) => valueAt( keys, clipSourceTime( clip, start + ( end - start ) * step / steps ) ) );
		const visible = keys.flatMap( key => clipSceneTimes( clip, key.time ).map( at => ( { key, at } ) ) );
		const extremes = [ ...samples, ...visible.map( ( { key } ) => key.value ) ];
		const min = Math.min( ...extremes ), max = Math.max( ...extremes );
		const margin = ( max - min ) * .12 || 1;
		const px = time => left + ( time - start ) / clip.duration * ( right - left );
		const py = value => bottom - ( value - min + margin ) / ( max - min + margin * 2 ) * ( bottom - top );
		ctx.lineWidth = 1;
		for ( let i = 0; i <= 4; i ++ ) {

			const x = left + i / 4 * ( right - left ), y = top + i / 4 * ( bottom - top );
			ctx.globalAlpha = .2;
			ctx.strokeStyle = text;
			ctx.beginPath();
			ctx.moveTo( x, top );
			ctx.lineTo( x, bottom );
			ctx.moveTo( left, y );
			ctx.lineTo( right, y );
			ctx.stroke();
			ctx.globalAlpha = .8;
			ctx.fillText( ( clip.start + i / 4 * clip.duration ).toFixed( 2 ) + 's', Math.min( x - 10, w - 38 ), h - 7 );
			ctx.fillText( Number( ( max + margin - i / 4 * ( max - min + margin * 2 ) ).toPrecision( 3 ) ), 4, y + 3 );

		}
		ctx.globalAlpha = 1;
		ctx.strokeStyle = accent;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		samples.forEach( ( sample, i ) => ctx.lineTo( left + i / steps * ( right - left ), py( sample ) ) );
		ctx.stroke();
		for ( const { key, at } of visible ) {

			const x = px( at ), y = py( key.value );
			ctx.fillStyle = key.time === time ? '#ffb670' : accent;
			ctx.beginPath();
			ctx.arc( x, y, key.time === time ? 5 : 3.5, 0, 2 * Math.PI );
			ctx.fill();
			dots.push( { x, y, key, at } );

		}
		const cursor = px( playhead );
		if ( cursor >= left && cursor <= right ) {

			ctx.strokeStyle = text;
			ctx.globalAlpha = .55;
			ctx.beginPath();
			ctx.moveTo( cursor, top );
			ctx.lineTo( cursor, bottom );
			ctx.stroke();
			ctx.globalAlpha = 1;

		}

	}
	const resize = new ResizeObserver( draw );
	resize.observe( canvas );
	canvas.onpointerdown = event => {

		const dot = dots.find( dot => Math.hypot( event.offsetX - dot.x, event.offsetY - dot.y ) <= 10 );
		if ( dot ) select( dot.key.time, dot.at );

	};
	return {
		dom: canvas,
		update( next, track, keyTime, sceneTime ) {
			clip = next;
			keys = track?.keys ?? [];
			time = keyTime;
			playhead = sceneTime;
			draw();
		}
	};

}
