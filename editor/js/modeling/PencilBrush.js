import { modelButton, modelField } from './ModelControls.js?v=asset-picker-glyphs';
import { grainOpacity, grainTileSize } from './PencilGrain.js?v=texture-projection';
import { StrokeSampler } from './StrokeSampler.js';
import { icon } from '../Glyphs.js?v=asset-picker-glyphs';

// Size, strength and tip hardness from ThreeGrease's natural-media set.
const tips = [
	[ 'Pen', 8, 1, 1 ],
	[ 'Ink Rough', 20, 1, .9, .12, .85, 0, 0.55, 7, 'fiber' ],
	[ 'Marker', 30, .9, .85, .1, .45, .7, 0.1, 4, 'paper' ],
	[ 'Charcoal', 26, .85, .55, .16, .6, 0, 0.9, 10, 'speckle' ],
	[ 'Airbrush', 46, .25, .15, .3, 1, 0, 0.22, 3, 'paper' ],
	[ 'Pencil Soft', 10, .85, .7, .12, 1, 0, 0.48, 9, 'paper' ],
	[ 'Pencil Hard', 5, .7, 1, .12, 1, 0, 0.62, 13, 'paper' ],
	[ 'Ink Pooling', 14, 1, .95 ],
	[ 'Brush Pen', 26, 1, .85, .1, .8, 0, .28, 8, 'fiber' ],
	[ 'Chalk', 30, .8, .4, .14, .75, .3, 0.8, 14, 'speckle' ],
	[ 'Dry Brush', 34, .9, .5, .2, .5, 0, 0.95, 18, 'fiber' ],
	[ 'Fading Marker', 24, .95, .8 ],
	[ 'Calligraphy', 22, 1, 1, .06, .25, .9 ]
];
const tipProfiles = {
	'Brush Pen': { taperStart: .18, taperEnd: .3, sizeResponse: 1.5 },
	'Ink Rough': { taperStart: .12, taperEnd: .24 },
	'Dry Brush': { taperStart: .1, taperEnd: .28 }
};
const profileDefaults = { taperStart: 0, taperEnd: 0, sizeResponse: 1, opacityResponse: 1 };
const tipBase = { spacing: .12, aspect: 1, angle: 0, grain: 0, grainScale: 6, grainPattern: 'paper' };
const pencilTips = tips.map( ( [ name, size, strength, hardness, spacing = .12, aspect = 1, angle = 0, grain = 0, grainScale = 6, grainPattern = 'paper' ] ) =>
	( { ...tipProfiles[ name ], name, size, strength, hardness, spacing, aspect, angle, grain, grainScale, grainPattern } ) );

// Expressive dab options: scatter and size jitter in units of the tip radius,
// colour jitter as a hue and lightness swing, bristles split the tip into a row
// of small dabs, and follow-stroke turns the tip with the drag direction.
const expressiveDefaults = { scatter: 0, sizeJitter: 0, colorJitter: 0, bristles: 1, followStroke: false };

// Surface paint presets. Angles are radians.
export const paintTips = [
	{ name: 'Round', size: 14, strength: 1, hardness: 1, spacing: .2 },
	{ name: 'Soft Round', size: 40, strength: .35, hardness: .1, spacing: .15 },
	{ name: 'Glow', size: 64, strength: .12, hardness: 0, spacing: .12 },
	{ name: 'Ink', size: 8, strength: 1, hardness: .95, spacing: .12, sizeResponse: 1.6 },
	{ name: 'Watercolor', size: 34, strength: .2, hardness: .3, spacing: .18, scatter: .15, sizeJitter: .35, colorJitter: .05 },
	{ name: 'Gouache', size: 26, strength: .9, hardness: .75, spacing: .15, aspect: .6, angle: .5, sizeJitter: .1 },
	{ name: 'Chisel Marker', size: 24, strength: .7, hardness: .9, spacing: .1, aspect: .3, angle: .79 },
	{ name: 'Calligraphy', size: 22, strength: 1, hardness: 1, spacing: .06, aspect: .18, angle: .7 },
	{ name: 'Ribbon', size: 24, strength: .9, hardness: .9, spacing: .08, aspect: .15, followStroke: true },
	{ name: 'Dry Brush', size: 30, strength: .85, hardness: .8, spacing: .12, bristles: 7, grain: .6, sizeJitter: .3, followStroke: true, grainPattern: 'fiber' },
	{ name: 'Chalk', size: 22, strength: .75, hardness: .6, spacing: .15, scatter: .3, sizeJitter: .4, grain: .7, grainScale: 12, grainPattern: 'speckle' },
	{ name: 'Stipple', size: 10, strength: 1, hardness: .9, spacing: 1.2, scatter: 1.2, sizeJitter: .6 },
	{ name: 'Splatter', size: 18, strength: .95, hardness: .95, spacing: .8, scatter: 2.2, sizeJitter: .9, bristles: 3 },
	{ name: 'Confetti', size: 14, strength: 1, hardness: 1, spacing: .7, scatter: 1.4, sizeJitter: .5, colorJitter: .6 }
];

export { pencilTips, drawBrushSample };

// Applies a preset the way the brush palette does, for pickers outside it.
export function applyBrushTip( brush, preset, expressive = false ) {

	Object.assign( brush, profileDefaults, expressive ? expressiveDefaults : {}, tipBase, preset );

}

export function paintBrush( extra ) {

	// Descriptors, not spread, so accessors in extra stay live.
	const brush = { ...profileDefaults, ...tipBase, ...expressiveDefaults, pressureSize: true, pressureOpacity: false, color: '#47cdea', ...paintTips[ 0 ] };
	return Object.defineProperties( brush, Object.getOwnPropertyDescriptors( extra || {} ) );

}

function hexToHsl( hex ) {

	const n = Number.parseInt( hex.slice( 1, 7 ), 16 );
	const r = ( n >> 16 & 255 ) / 255, g = ( n >> 8 & 255 ) / 255, b = ( n & 255 ) / 255;
	const max = Math.max( r, g, b ), min = Math.min( r, g, b ), l = ( max + min ) / 2, d = max - min;
	if ( ! d ) return [ 0, 0, l ];
	const s = d / ( 1 - Math.abs( 2 * l - 1 ) );
	const h = max === r ? ( g - b ) / d + ( g < b ? 6 : 0 ) : max === g ? ( b - r ) / d + 2 : ( r - g ) / d + 4;
	return [ h / 6, s, l ];

}

function hslToHex( h, s, l ) {

	const channel = n => {

		const k = ( n + h * 12 ) % 12;
		const value = l - s * Math.min( l, 1 - l ) * Math.max( -1, Math.min( k - 3, 9 - k, 1 ) );
		return Math.round( value * 255 ).toString( 16 ).padStart( 2, '0' );

	};
	return '#' + channel( 0 ) + channel( 8 ) + channel( 4 );

}

export function jitterColor( hex, amount, random = Math.random ) {

	if ( ! ( amount > 0 ) ) return hex;
	const [ h, s, l ] = hexToHsl( hex );
	const hue = ( h + ( random() * 2 - 1 ) * amount * .5 + 1 ) % 1;
	const light = Math.max( .05, Math.min( .95, l + ( random() * 2 - 1 ) * amount * .25 ) );
	return hslToHex( hue, Math.max( s, Math.min( 1, amount ) ), light );

}

// Splits one brush sample into the dabs it stamps. Each dab carries its own
// position, radius, tip angle and aspect, alpha and colour. Pixel units.
export function expressiveDabs( brush, x, y, radius, direction = 0, random = Math.random ) {

	const angle = ( brush.followStroke ? direction + Math.PI / 2 : 0 ) + ( brush.angle || 0 );
	const count = Math.max( 1, Math.round( brush.bristles || 1 ) );
	const along = [ Math.cos( angle ), Math.sin( angle ) ];
	const dabs = [];
	for ( let i = 0; i < count; i ++ ) {

		let dx = 0, dy = 0, r = radius;
		if ( count > 1 ) {

			if ( random() < ( brush.grain || 0 ) * .35 ) continue;
			const t = ( i / ( count - 1 ) * 2 - 1 ) * .85 + ( random() - .5 ) * .2 / count;
			dx = along[ 0 ] * t * radius;
			dy = along[ 1 ] * t * radius;
			r = radius * 1.6 / count;

		}
		if ( brush.scatter > 0 ) {

			const spin = random() * Math.PI * 2, reach = Math.sqrt( random() ) * brush.scatter * radius;
			dx += Math.cos( spin ) * reach;
			dy += Math.sin( spin ) * reach;

		}
		if ( brush.sizeJitter > 0 ) r *= 1 - Math.min( .95, brush.sizeJitter ) * random();
		dabs.push( { x: x + dx, y: y + dy, radius: Math.max( .5, r ), angle, aspect: count > 1 ? 1 : brush.aspect || 1, alpha: 1,
			color: jitterColor( brush.color, brush.colorJitter, random ) } );

	}
	return dabs;

}

function seededRandom( seed ) {

	return () => {

		seed = seed + 0x6D2B79F5 | 0;
		let t = Math.imul( seed ^ seed >>> 15, 1 | seed );
		t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t;
		return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296;

	};

}

function brushFill( context, radius, color, hardness ) {

	if ( hardness >= 1 ) return color;
	const gradient = context.createRadialGradient( 0, 0, radius * hardness, 0, 0, radius );
	gradient.addColorStop( 0, color );
	gradient.addColorStop( 1, color + '00' );
	return gradient;

}

export function pencilBrush( editor ) {

	return editor.pencilBrush ||= { ...profileDefaults, name: 'Pen', size: 8, strength: 1, hardness: 1, spacing: .12, aspect: 1, angle: 0, pressureSize: true, pressureOpacity: false, grain: 0, grainScale: 6, grainPattern: 'paper', color: '#71bce7', stabilize: false, stabilizeRadius: 30, smoothing: 0, simplify: 0, guide: 'off', guideAngle: 0 };

}

const brushImages = new Map();

function brushImage( brush, tip ) {

	const { color, hardness, grain, grainPattern, grainScale } = brush;
	const key = [ color, grain, grainPattern, tip ? hardness : '', tip ? grainScale : '' ].join( '/' );
	if ( brushImages.has( key ) ) return brushImages.get( key );
	const canvas = document.createElement( 'canvas' );
	canvas.width = canvas.height = tip ? 96 : grainTileSize;
	const context = canvas.getContext( '2d' );
	const image = context.createImageData( canvas.width, canvas.height );
	const tint = Number.parseInt( color.slice( 1 ), 16 );
	const tile = grainOpacity( grain, grainPattern );
	const repeat = ( grainScale || 6 ) / 8;
	for ( let y = 0; y < canvas.height; y ++ ) for ( let x = 0; x < canvas.width; x ++ ) {

		const index = ( y * canvas.width + x ) * 4;
		const u = ( x + .5 ) / canvas.width, v = ( y + .5 ) / canvas.height;
		const radius = tip ? 2 * Math.hypot( u - .5, v - .5 ) : 0;
		const feather = tip ? Math.min( 1, Math.max( 0, ( 1 - radius ) / Math.max( .015, 1 - hardness ) ) ) : 1;
		const gx = tip ? Math.floor( u * repeat * grainTileSize ) % grainTileSize : x;
		const gy = tip ? Math.floor( v * repeat * grainTileSize ) % grainTileSize : y;
		image.data[ index ] = tint >> 16 & 255;
		image.data[ index + 1 ] = tint >> 8 & 255;
		image.data[ index + 2 ] = tint & 255;
		image.data[ index + 3 ] = tile[ gy * grainTileSize + gx ] * feather;

	}
	context.putImageData( image, 0, 0 );
	if ( brushImages.size >= 64 ) brushImages.delete( brushImages.keys().next().value );
	brushImages.set( key, canvas );
	return canvas;

}

export function brushGrainTile( color, brush, diameter ) {

	if ( ! ( brush?.grain > 0 ) ) return null;
	const size = Math.max( 1, diameter * 8 / ( brush.grainScale || 6 ) );
	return { image: brushImage( { ...brush, color }, false ), size };

}

export function brushGrainFill( context, color, brush, diameter ) {

	const tile = brushGrainTile( color, brush, diameter );
	if ( ! tile ) return color;
	const pattern = context.createPattern( tile.image, 'repeat' );
	pattern.setTransform( new DOMMatrix().scale( tile.size / grainTileSize ) );
	return pattern;

}

export function drawBrushTip( context, radius, brush ) {

	context.rotate( brush.angle || 0 );
	context.scale( 1, brush.aspect || 1 );
	if ( brush.grain > 0 ) {

		context.drawImage( brushImage( brush, true ), -radius, -radius, radius * 2, radius * 2 );
		return;

	}
	context.fillStyle = brushFill( context, radius, brush.color, brush.hardness ?? 1 );
	context.beginPath();
	context.arc( 0, 0, radius, 0, Math.PI * 2 );
	context.fill();

}

export function brushDab( context, x, y, pressure, brush, erase = false ) {

	const radius = Math.max( .5, brush.size * brushSizeFactor( brush, pressure ) / 2 );
	const alpha = brush.strength * brushOpacityFactor( brush, pressure );
	for ( const dab of expressiveDabs( brush, x, y, radius, brush.direction || 0, brush.random ) ) {

		context.save();
		context.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
		context.globalAlpha = alpha * dab.alpha;
		context.translate( dab.x, dab.y );
		drawBrushTip( context, dab.radius, { ...brush, color: dab.color, angle: dab.angle, aspect: dab.aspect } );
		context.restore();

	}

}

export function brushStroke( brush, x, y, pressure, dab ) {

	const spacing = Math.max( 1, brush.size * ( brush.spacing ?? .12 ) );
	const sampler = new StrokeSampler( x, y, pressure, spacing );
	dab( x, y, pressure );
	return ( nextX, nextY, nextPressure ) => sampler.move( nextX, nextY, nextPressure, dab );

}

export function brushPressure( event ) {

	return event.pointerType === 'pen' && Number.isFinite( event.pressure ) ? Math.max( 0, Math.min( 1, event.pressure ) ) : 1;

}

export function brushSizeFactor( brush, pressure ) {

	return brush.pressureSize === false ? 1 : Math.max( .2, pressure ** ( brush.sizeResponse ?? 1 ) );

}

export function brushOpacityFactor( brush, pressure ) {

	return brush.pressureOpacity ? pressure ** ( brush.opacityResponse ?? 1 ) : 1;

}

export function useBrushShortcut( editor, event ) {

	if ( event.metaKey || event.ctrlKey || event.altKey ) return false;
	const smaller = event.code === 'BracketLeft' || [ '[', '{' ].includes( event.key );
	const larger = event.code === 'BracketRight' || [ ']', '}' ].includes( event.key );
	if ( ! smaller && ! larger ) return false;
	const brush = pencilBrush( editor );
	if ( event.shiftKey ) brush.strength = Math.round( Math.max( .01, Math.min( 1, brush.strength + ( smaller ? -.05 : .05 ) ) ) * 100 ) / 100;
	else brush.size = Math.max( 1, Math.min( 256, Math.round( brush.size * ( smaller ? 1 / 1.2 : 1.2 ) ) ) );
	return true;

}

const brushPresetsKey = 'settings/pencilPresets';

function drawBrushSample( canvas, brush ) {

	const context = canvas.getContext( '2d' );
	const style = { ...brush, size: Math.min( 17, brush.size * .58 ), random: seededRandom( 7 ) };
	context.clearRect( 0, 0, canvas.width, canvas.height );
	let last = [ 7, 16 ];
	const dab = brushStroke( style, 7, 16, .7, ( x, y, pressure ) => {

		if ( Math.hypot( x - last[ 0 ], y - last[ 1 ] ) > .5 ) style.direction = Math.atan2( y - last[ 1 ], x - last[ 0 ] );
		last = [ x, y ];
		const u = ( x - 7 ) / 30;
		const start = brush.taperStart ? Math.min( 1, u / brush.taperStart ) : 1;
		const end = brush.taperEnd ? Math.min( 1, ( 1 - u ) / brush.taperEnd ) : 1;
		const t = Math.min( start, end );
		brushDab( context, x, y, pressure, { ...style, size: style.size * ( .12 + .88 * t * t * ( 3 - 2 * t ) ) } );

	} );
	for ( let x = 8; x < 38; x ++ ) dab( x, 12 + Math.sin( x / 5 ) * 4, .35 + .65 * Math.sin( x / 15 ) );

}

function nameBrushPreset( suggested, exists, savePreset, builtIn = pencilTips ) {

	const dialog = document.createElement( 'dialog' );
	dialog.className = 'project-save-dialog';
	dialog.setAttribute( 'aria-label', 'Save brush preset' );
	const form = document.createElement( 'form' );
	const title = document.createElement( 'h2' );
	title.textContent = 'Save brush preset';
	const label = document.createElement( 'label' );
	label.textContent = 'Preset name';
	const name = document.createElement( 'input' );
	Object.assign( name, { required: true, maxLength: 48, value: suggested } );
	label.append( name );
	const cancel = document.createElement( 'button' );
	cancel.type = 'button';
	cancel.textContent = 'Cancel';
	cancel.onclick = () => dialog.close();
	const save = document.createElement( 'button' );
	save.type = 'submit';
	const update = () => {

		name.setCustomValidity( '' );
		save.textContent = exists( name.value.trim() ) ? 'Update preset' : 'Save preset';

	};
	name.addEventListener( 'input', update );
	form.onsubmit = event => {

		event.preventDefault();
		const value = name.value.trim();
		if ( ! value || builtIn.some( ( { name } ) => name.toLowerCase() === value.toLowerCase() ) ) {

			name.setCustomValidity( value ? 'Choose a different name from the built-in presets.' : 'Enter a preset name.' );
			name.reportValidity();
			return;

		}
		savePreset( value );
		dialog.close();

	};
	const actions = document.createElement( 'div' );
	actions.className = 'project-save-actions';
	actions.append( cancel, save );
	form.append( title, label, actions );
	dialog.append( form );
	dialog.onclose = () => dialog.remove();
	dialog.addEventListener( 'keydown', event => event.stopPropagation() );
	update();
	document.body.append( dialog );
	dialog.showModal();
	name.select();

}

export function pencilDropdown( host, label, choices, read, write ) {

	const button = modelButton( host, label, choices[ 0 ][ 2 ], () => {

		if ( menu.matches( ':popover-open' ) ) { menu.hidePopover(); return; }
		const anchor = button.getBoundingClientRect();
		menu.showPopover( { source: button } );
		const { width, height } = menu.getBoundingClientRect();
		menu.style.left = Math.max( 4, Math.min( anchor.left, window.innerWidth - width - 4 ) ) + 'px';
		const top = anchor.top >= height + 4 ? anchor.top - height - 4 : Math.min( anchor.bottom + 4, window.innerHeight - height - 4 );
		menu.style.top = Math.max( 4, top ) + 'px';
		rows.find( row => row.getAttribute( 'aria-pressed' ) === 'true' )?.focus( { preventScroll: true } );

	} );
	button.setAttribute( 'aria-haspopup', 'true' );
	button.setAttribute( 'aria-expanded', 'false' );
	button.dataset.pencilChoice = '';
	button.refreshPencilChoice = refresh;
	const menu = document.createElement( 'div' );
	menu.className = 'transform-dropdown pencil-dropdown-menu';
	menu.setAttribute( 'popover', 'auto' );
	menu.setAttribute( 'role', 'group' );
	menu.setAttribute( 'aria-label', label + ' choices' );
	host.append( menu );
	const rows = choices.map( ( [ value, caption, glyph ] ) => {

		const row = document.createElement( 'button' );
		row.type = 'button';
		row.className = 'transform-pie-choice';
		row.innerHTML = icon( glyph );
		const text = document.createElement( 'span' );
		text.textContent = caption;
		row.append( text );
		row.onclick = () => { menu.hidePopover(); write( value ); refresh(); button.focus( { preventScroll: true } ); };
		menu.append( row );
		return row;

	} );
	menu.addEventListener( 'toggle', () => button.setAttribute( 'aria-expanded', String( menu.matches( ':popover-open' ) ) ) );
	menu.onkeydown = event => {

		const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
		if ( ! direction ) return;
		event.preventDefault();
		const index = rows.indexOf( document.activeElement );
		rows[ ( index + direction + rows.length ) % rows.length ].focus();

	};
	function refresh() {

		const value = read();
		const [ , caption, glyph ] = choices.find( option => option[ 0 ] === value ) || choices[ 0 ];
		button.querySelector( '.model-control-icon' ).innerHTML = icon( glyph );
		button.title = label + ' · ' + caption;
		rows.forEach( ( row, i ) => row.setAttribute( 'aria-pressed', String( choices[ i ][ 0 ] === value ) ) );

	}
	refresh();
	return refresh;

}

export function brushPalette( editor, host, changed = () => {}, {
	strokeOptions = false, singleRow = false, curveCleanup = true, dabSpacing = true, quick = false, taper = false, addPlacementControls, addStrokeControls,
	brush = pencilBrush( editor ), tipSet = pencilTips, presetsKey = brushPresetsKey, expressive = false, label = 'Pencil brush palette'
} = {} ) {

	const palette = document.createElement( 'div' );
	palette.className = 'pencil-brush-palette';
	palette.setAttribute( 'role', 'group' );
	palette.setAttribute( 'aria-label', label );
	host.append( palette );
	const presets = document.createElement( 'div' );
	presets.className = 'pencil-brush-presets';
	let summaryCanvas;
	if ( singleRow ) {

		const picker = document.createElement( 'details' );
		picker.className = 'pencil-tip-picker';
		const summary = document.createElement( 'summary' );
		summary.setAttribute( 'aria-label', 'Brush presets' );
		summaryCanvas = document.createElement( 'canvas' );
		summaryCanvas.width = 44;
		summaryCanvas.height = 24;
		summaryCanvas.setAttribute( 'aria-hidden', 'true' );
		summary.append( summaryCanvas );
		picker.append( summary, presets );
		picker.onkeydown = event => {

			if ( event.key === 'Escape' && picker.open ) {
				event.stopPropagation();
				picker.open = false;
				summary.focus();
			}

		};
		palette.append( picker );

	} else palette.append( presets );
	const fieldRow = document.createElement( 'div' );
	fieldRow.className = 'pencil-brush-fields';
	if ( singleRow ) {

		fieldRow.addEventListener( 'wheel', event => {

			if ( event.ctrlKey || event.metaKey || Math.abs( event.deltaX ) >= Math.abs( event.deltaY ) || fieldRow.scrollWidth <= fieldRow.clientWidth ) return;
			fieldRow.scrollLeft += event.deltaY * ( event.deltaMode === 1 ? 16 : 1 );
			event.preventDefault();

		}, { passive: false } );

	}
	palette.append( fieldRow );
	addPlacementControls?.( fieldRow );
	const emptyPresets = [];
	const savedBrushes = () => editor.config.getKey( presetsKey ) || emptyPresets;
	const styleDefaults = expressive ? { ...profileDefaults, ...expressiveDefaults } : profileDefaults;
	const findPreset = name => savedBrushes().find( item => item.name.toLowerCase() === name.toLowerCase() );
	const recallPreset = name => {

		const saved = findPreset( name );
		if ( ! saved ) return;
		Object.assign( brush, styleDefaults, saved );
		refresh(); changed();

	};
	const userPresets = document.createElement( 'select' );
	userPresets.setAttribute( 'aria-label', 'Saved brush presets' );
	userPresets.title = 'Saved brush presets';
	userPresets.onchange = () => recallPreset( userPresets.value );
	fieldRow.append( userPresets );
	modelButton( fieldRow, 'Save brush preset', 'save', () => {

		const stored = findPreset( brush.name );
		nameBrushPreset( stored?.name || brush.name + ' custom', value => Boolean( findPreset( value ) ), value => {

			const existing = findPreset( value );
			const snapshot = { ...brush, name: existing?.name || value };
			for ( const key of [ 'output', 'placement', 'diameter', 'opacity', 'direction', 'random' ] ) delete snapshot[ key ];
			const records = savedBrushes();
			editor.config.setKey( presetsKey, existing ? records.map( item => item === existing ? snapshot : item ) : [ ...records, snapshot ] );
			brush.name = snapshot.name;
			refresh(); changed();

		}, tipSet );

	} );
	const restorePreset = modelButton( fieldRow, 'Restore saved brush preset', 'undo', () => recallPreset( brush.name ) );
	const removePreset = modelButton( fieldRow, 'Delete saved brush preset', 'delete', () => {

		editor.config.setKey( presetsKey, savedBrushes().filter( item => item.name !== brush.name ) );
		refresh(); changed();

	} );
	if ( quick ) for ( const control of [ userPresets, restorePreset, removePreset ] ) control.remove();
	if ( quick ) fieldRow.querySelector( '[aria-label="Save brush preset"]' ).remove();
	palette.addEventListener( 'focusin', refresh );

	const tipOptions = new Set( [ 'spacing', 'aspect', 'angle', 'pressureSize', 'pressureOpacity', 'sizeResponse', 'opacityResponse', 'taperStart', 'taperEnd' ] );
	const displayValue = key => key === 'angle' ? Math.round( brush.angle * 180 / Math.PI ) : brush[ key ];
	const fields = [
		[ 'color', 'Brush color', 'color', 'color' ],
		[ 'size', 'Brush size (px)', 'brushWidth', 'number', 1, 256 ],
		[ 'strength', 'Brush strength', 'opacity', 'number', .01, 1 ],
		[ 'hardness', 'Brush hardness', 'brush', 'number', 0, 1 ],
		[ 'grain', 'Brush grain', 'toolGrid', 'number', 0, 1 ],
		[ 'grainScale', 'Grain scale', 'scale', 'number', 1, 30 ],
		[ 'spacing', 'Brush spacing (× size)', 'toolPath', 'number', .02, 2 ],
		[ 'aspect', 'Brush tip aspect', 'scale', 'number', .1, 1 ],
		[ 'angle', 'Brush tip angle (°)', 'rotate', 'number', -180, 180 ],
		[ 'pressureSize', 'Use pen pressure for size', 'brushWidth', 'checkbox' ],
		[ 'sizeResponse', 'Size pressure response', 'brushWidth', 'number', .25, 3 ],
		[ 'pressureOpacity', 'Use pen pressure for opacity', 'opacity', 'checkbox' ],
		[ 'opacityResponse', 'Opacity pressure response', 'opacity', 'number', .25, 3 ],
		[ 'taperStart', 'Start taper', 'toolPath', 'number', 0, .5 ],
		[ 'taperEnd', 'End taper', 'toolPath', 'number', 0, .5 ],
		...expressive ? [
			[ 'scatter', 'Scatter (× size)', 'pencilSplats', 'number', 0, 4 ],
			[ 'sizeJitter', 'Size jitter', 'brushWidth', 'number', 0, 1 ],
			[ 'colorJitter', 'Color jitter', 'color', 'number', 0, 1 ],
			[ 'bristles', 'Bristles', 'brush', 'number', 1, 12 ],
			[ 'followStroke', 'Turn tip with the stroke', 'rotate', 'checkbox' ]
		] : []
	].filter( ( [ key ] ) => quick ? [ 'color', 'size', 'strength' ].includes( key ) :
		( dabSpacing || key !== 'spacing' ) && ( taper || ! key.startsWith( 'taper' ) ) ).map( ( [ key, name, glyph, type, min, max ] ) => {

		const input = modelField( fieldRow, name, glyph, type, displayValue( key ) );
		if ( type === 'number' ) {

			const step = key === 'size' || key === 'angle' || key === 'bristles' ? 1 : key === 'grainScale' ? .5 : key === 'spacing' ? .01 : .05;
			Object.assign( input, { min, max, step } );
			input.dataset.scrubSensitivity = key === 'size' ? '.5' : key === 'bristles' ? '.1' : key === 'grainScale' ? '.2' : key === 'angle' ? '.5' : '.005';

		}
		input.onchange = () => {

			if ( type === 'color' ) brush.color = input.value;
			else if ( type === 'checkbox' ) brush[ key ] = input.checked;
			else if ( Number.isFinite( input.valueAsNumber ) ) {

				const value = Math.max( min, Math.min( max, input.valueAsNumber ) );
				brush[ key ] = key === 'angle' ? value * Math.PI / 180 : value;

			}
			if ( type !== 'checkbox' ) input.value = displayValue( key );
			refresh(); changed();

		};
		// A color picker reports its change only once it closes, and a press in the view closes it too late for
		// the stroke that starts there. So the brush follows the picker while it is open.
		if ( type === 'color' ) input.oninput = () => { brush.color = input.value; refresh(); };
		return [ key, input ];

	} );
	const pattern = document.createElement( 'select' );
	pattern.setAttribute( 'aria-label', 'Brush grain pattern' );
	pattern.title = 'Brush grain pattern';
	for ( const [ id, label ] of [ [ 'paper', 'Paper' ], [ 'fiber', 'Fibers' ], [ 'speckle', 'Speckles' ], [ 'canvas', 'Canvas weave' ] ] ) pattern.append( new Option( label, id ) );
	pattern.onchange = () => { brush.grainPattern = pattern.value; refresh(); changed(); };
	if ( ! quick ) fieldRow.append( pattern );
	let settings, guide;
	if ( strokeOptions ) {

		settings = document.createElement( 'div' );
		settings.className = 'pencil-inline-stroke-options';
		settings.setAttribute( 'role', 'group' );
		settings.setAttribute( 'aria-label', 'Pencil stroke settings' );
		fieldRow.append( settings );
		const controls = settings;
		const stabilizer = modelField( controls, 'Stabilize strokes', 'toolPath', 'checkbox', brush.stabilize );
		stabilizer.onchange = () => { brush.stabilize = stabilizer.checked; refresh(); changed(); };

		guide = document.createElement( 'select' );
		guide.setAttribute( 'aria-label', 'Pencil drawing guide' );
		guide.title = 'Pencil drawing guide';
		for ( const [ id, label ] of [
			[ 'off', 'Freehand' ], [ 'circle', 'Circular' ], [ 'radial', 'Radial' ],
			[ 'parallel', 'Parallel' ], [ 'grid', 'Grid axes' ], [ 'iso', 'Isometric' ]
		] ) guide.append( new Option( label, id ) );
		guide.onchange = () => { brush.guide = guide.value; refresh(); changed(); };
		controls.append( guide );
		addStrokeControls?.( controls );
		for ( const [ key, label, glyph, min, max, step ] of [
			[ 'guideAngle', 'Guide angle (°)', 'rotate', -180, 180, 1 ],
			[ 'stabilizeRadius', 'Stabilizer radius (px)', 'brushWidth', 1, 100, 1 ],
			[ 'smoothing', 'Stroke smoothing', 'sculptSmooth', 0, 1, .05 ],
			[ 'simplify', 'Simplify tolerance (px)', 'toolPath', 0, 40, .5 ]
		] ) {

			if ( ! curveCleanup && ( key === 'smoothing' || key === 'simplify' ) ) continue;

			const input = modelField( controls, label, glyph, 'number', brush[ key ] );
			Object.assign( input, { min, max, step } );
			input.dataset.scrubSensitivity = String( step / 5 );
			input.onchange = () => {

				if ( Number.isFinite( input.valueAsNumber ) ) brush[ key ] = Math.max( min, Math.min( max, input.valueAsNumber ) );
				input.value = brush[ key ];
				refresh(); changed();

			};
			fields.push( [ key, input ] );

		}
		fields.push( [ 'stabilize', stabilizer ] );

	}

	const buttons = tipSet.map( preset => {

		const { name } = preset;
		const tip = { ...styleDefaults, ...tipBase, ...preset };
		const button = modelButton( presets, name, 'brush', () => {

			Object.assign( brush, tip );
			if ( singleRow ) {

				presets.parentElement.open = false;
				presets.previousSibling.focus();

			}
			refresh(); changed();

		} );
		const sample = document.createElement( 'canvas' );
		sample.width = 44;
		sample.height = 24;
		sample.setAttribute( 'aria-hidden', 'true' );
		button.prepend( sample );
		drawBrushSample( sample, { ...tip, color: tip.colorJitter > .3 ? '#d0567a' : '#263449' } );
		return [ name, button ];

	} );
	let renderedPresets, lastPreview;
	function refresh() {

		for ( const [ key, input ] of fields ) {

			if ( input.type === 'checkbox' ) input.checked = brush[ key ];
			else if ( document.activeElement !== input ) input.value = displayValue( key );
			if ( key === 'guideAngle' ) input.disabled = brush.guide !== 'parallel';
			if ( key === 'sizeResponse' ) input.disabled = ! brush.pressureSize;
			if ( key === 'opacityResponse' ) input.disabled = ! brush.pressureOpacity;

		}
		if ( guide ) guide.value = brush.guide;
		pattern.value = brush.grainPattern;
		const records = savedBrushes();
		if ( renderedPresets !== records ) {

			renderedPresets = records;
			userPresets.replaceChildren( new Option( 'Saved brushes', '' ), ...records.map( item => new Option( item.name, item.name ) ) );
			userPresets.hidden = ! records.length;

		}
		const saved = records.some( item => item.name === brush.name );
		if ( userPresets.value !== ( saved ? brush.name : '' ) ) userPresets.value = saved ? brush.name : '';
		restorePreset.style.display = removePreset.style.display = saved ? '' : 'none';
		for ( const [ name, button ] of buttons ) button.setAttribute( 'aria-pressed', String( brush.name === name ) );
		if ( summaryCanvas ) {

			const preview = [ brush.name, brush.color, brush.size, brush.strength, brush.hardness, brush.spacing, brush.aspect, brush.angle,
				brush.grain, brush.grainScale, brush.grainPattern, brush.pressureSize, brush.pressureOpacity,
				brush.sizeResponse, brush.opacityResponse, brush.taperStart, brush.taperEnd,
				brush.scatter, brush.sizeJitter, brush.colorJitter, brush.bristles, brush.followStroke ].join( '/' );
			if ( preview !== lastPreview ) {

				lastPreview = preview;
				drawBrushSample( summaryCanvas, brush );
				summaryCanvas.parentElement.title = 'Brush presets · ' + brush.name;

			}

		}

	}
	refresh();
	return { element: palette, refresh, showStrokeOptions( visible ) { if ( settings ) settings.hidden = ! visible; },
		showTipOptions( visible ) {
			for ( const [ key, input ] of fields ) if ( tipOptions.has( key ) ) input.parentElement.hidden = ! visible;
		}
	};

}
