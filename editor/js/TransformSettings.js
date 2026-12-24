import { placementModes } from './modeling/PlacementModes.js?v=placement-glyphs';
import { shadingModes } from './ViewportShading.js?v=overlays';
import { icon } from './Glyphs.js?v=asset-picker-glyphs';
import { interactionModes } from './modeling/InteractionModes.js';
import { drawBrushSample } from './modeling/PencilBrush.js?v=live-simplify';

import { modelSnapMode, modelSnapTargets, snapBases, snapIndividualTargets } from './modeling/ModelSnap.js?v=pivots-1';
import { extraTransformPivots, transformOrientations, transformPivots } from './TransformOptions.js?v=pivots-1';
import { proportionalFalloffs } from './modeling/Proportional.js?v=pivots-1';
import { cursorSnapActions } from './modeling/CursorSnap.js?v=user-data-section-2';

export function transformSnapStep( config, held = false ) {

	const value = modelSnapMode( config, held );
	return value === 'grid' || value === 'increment' ? config.getKey( 'settings/gridStep' ) : Number.isFinite( value ) ? value : null;

}

export function addTransformSettings( editor, toolbar ) {

	const { config, signals } = editor;
	let pointer = null;
	window.addEventListener( 'pointermove', event => {

		if ( event.target.closest?.( '#viewport' ) ) pointer = [ event.clientX, event.clientY ];

	}, { passive: true } );

	const configs = {
		tool: {
			get label() { return editor.viewTools.toolPie().label; },
			choices: () => editor.viewTools.toolPie().choices
		},
		mode: {
			label: 'Mode',
			choices: () => {

				const current = editor.viewTools.modeSelect.value;
				const available = Array.from( editor.viewTools.modeSelect.options ).filter( option => ! option.hidden && ! option.disabled ).map( option => option.value );
				return interactionModes.filter( ( [ mode ] ) => available.includes( mode ) ).map( ( [ mode, label, glyph ] ) =>
					[ label, glyph, () => editor.viewTools.setWorkspaceMode( mode ), current === mode ] );

			}
		},
		navigation: {
			label: 'View navigation', short: 'View',
			choices: pane => [
				[ 'Top', 'up', 'viewTop' ], [ 'Frame Selected', 'frame', 'focus' ],
				[ 'Right', 'right', 'viewRight' ], [ 'Back', '#Back', 'viewBack' ],
				[ 'Bottom', 'down', 'viewBottom' ], [ 'Front', '#Front', 'viewFront' ],
				[ 'Left', 'left', 'viewLeft' ], [ 'Camera', 'camera', 'viewCamera' ]
			].map( ( [ label, glyph, action ] ) => [ label, glyph, () => editor.keymap.run( action, pane ) ] )
		},
		shading: {
			label: 'Viewport shading', short: 'Shading',
			choices: () => [ 'preview', 'solid', 'materials', 'wireframe' ].map( mode => {

				const [ , label, glyph ] = shadingModes.find( ( [ value ] ) => value === mode );
				return [ label, glyph, () => editor.setViewportShading( mode ), editor.viewportShading === mode ];

			} )
		},
		placement: {
			label: 'Placement', glyph: 'placePlane',
			choices: () => placementModes.map( ( [ value, label, glyph ] ) => [ label, glyph, () => change( 'modelPlacement', value ),
				( config.getKey( 'settings/modelPlacement' ) || 'object' ) === value ] )
		},
		grid: {
			label: 'Grid', glyph: 'toolGrid',
			choices: () => [
				[ config.getKey( 'settings/gridVisible' ) ? 'Hide grid' : 'Show grid', 'toolGrid', () => change( 'gridVisible', ! config.getKey( 'settings/gridVisible' ) ) ],
				... [ .1, .5, 1, 5 ].map( step => [ step + ' units', '#' + step, () => {

					config.setKey( 'settings/gridVisible', true );
					change( 'gridStep', step );

				}, config.getKey( 'settings/gridVisible' ) && config.getKey( 'settings/gridStep' ) === step ] )
			]
		},
		snap: {
			label: 'Snap target', glyph: 'toolSnap',
			choices: () => modelSnapTargets.map( ( [ value, label, glyph ] ) => [
				label, glyph, () => {
					config.setKey( 'settings/transformSnapTarget', value );
					change( 'transformSnap', value );
				}, ( config.getKey( 'settings/transformSnap' ) ?? config.getKey( 'settings/transformSnapTarget' ) ?? 'grid' ) === value
			] )
		},
		cursorSnap: {
			label: 'Snap',
			choices: () => cursorSnapActions( editor )
		},
		orientation: {
			label: 'Transform Orientations', short: 'Orientation', glyph: 'orientGlobal', menu: true,
			choices: () => transformOrientations.map( ( [ value, label, glyph ] ) => [ label, glyph, () => change( 'transformOrientation', value ),
				( config.getKey( 'settings/transformOrientation' ) || 'global' ) === value ] )
		},
		pivot: {
			label: 'Transform Pivot Point', short: 'Pivot', glyph: 'pivotMedian',
			choices: () => [ ...transformPivots, ...extraTransformPivots ].map( ( [ value, label, glyph ] ) => [ label, glyph, () => change( 'transformPivot', value ),
				( config.getKey( 'settings/transformPivot' ) || 'median' ) === value, false, null, value === extraTransformPivots[ 0 ][ 0 ] ] )
		},
		proportional: {
			label: 'Proportional Editing Falloff', short: 'Falloff', glyph: 'falloffSmooth', toggle: 'proportional',
			choices: () => proportionalFalloffs.map( ( [ value, label, glyph ] ) => [ label, glyph, () => change( 'proportionalFalloff', value ),
				( config.getKey( 'settings/proportionalFalloff' ) || 'smooth' ) === value ] ),
			panel: host => {

				list( host, proportionalFalloffs, 'proportionalFalloff', 'smooth' );
				number( host, 'Proportional Size', 'proportionalSize', { min: .001, step: .1, unit: ' m' } );
				if ( editor.modeling?.editMode ) {

					check( host, 'Connected Only', 'proportionalConnected' );
					check( host, 'Projected from View', 'proportionalProjected' );

				}

			}
		}
	};
	configs.snap.label = 'Snapping';
	configs.snap.toggle = 'snap';
	configs.snap.panel = host => {

		const snapOn = config.getKey( 'settings/transformSnap' );
		const target = snapOn ?? config.getKey( 'settings/transformSnapTarget' ) ?? 'grid';
		heading( host, 'Snap Base' );
		segmented( host, snapBases, () => [ config.getKey( 'settings/snapBase' ) || 'closest' ], value => change( 'snapBase', value ) );
		heading( host, 'Snap Target' );
		rows( host, modelSnapTargets, value => value === target, value => {

			config.setKey( 'settings/transformSnapTarget', value );
			change( 'transformSnap', snapOn == null ? null : value );

		} );
		heading( host, 'Snap Target for Individual Elements' );
		rows( host, snapIndividualTargets, value => config.getKey( 'settings/snapIndividual' ) === value,
			value => change( 'snapIndividual', config.getKey( 'settings/snapIndividual' ) === value ? null : value ) );
		const options = document.createElement( 'div' );
		options.className = 'transform-panel-options';
		host.append( options );
		check( options, 'Absolute Increment Snap', 'snapAbsolute' );
		check( options, 'Align Rotation to Target', 'snapAlignRotation' );
		check( options, 'Backface Culling', 'snapBackface' );
		heading( host, 'Target Selection' );
		segmented( host, [ [ 'exclude', 'Exclude Non-Selectable', 'toolSelect' ] ], () => config.getKey( 'settings/snapExcludeUnselectable' ) !== false ? [ 'exclude' ] : [],
			() => change( 'snapExcludeUnselectable', config.getKey( 'settings/snapExcludeUnselectable' ) === false ) );
		heading( host, 'Affect' );
		const affected = () => { const value = config.getKey( 'settings/snapAffect' ); return Array.isArray( value ) ? value : [ 'translate' ]; };
		segmented( host, [ [ 'translate', 'Move' ], [ 'rotate', 'Rotate' ], [ 'scale', 'Scale' ] ], affected, value => {

			const current = new Set( affected() );
			if ( current.has( value ) ) current.delete( value ); else current.add( value );
			change( 'snapAffect', [ 'translate', 'rotate', 'scale' ].filter( item => current.has( item ) ) );

		} );
		heading( host, 'Rotation Increment' );
		const pair = document.createElement( 'div' );
		pair.className = 'transform-panel-pair';
		host.append( pair );
		number( pair, 'Rotation Increment', 'snapRotationIncrement', { min: .01, max: 180, step: 1, unit: '°', bare: true } );
		number( pair, 'Rotation Increment Precision', 'snapRotationPrecision', { min: .01, max: 180, step: 1, unit: '°', bare: true } );

	};

	// Popover parts, drawn like Blender's header popovers in our style.
	function heading( host, text ) {

		const title = document.createElement( 'div' );
		title.className = 'transform-panel-heading';
		title.textContent = text;
		host.append( title );

	}

	function rows( host, options, active, apply ) {

		const group = document.createElement( 'div' );
		group.className = 'transform-panel-list';
		for ( const [ value, label, glyph ] of options ) {

			const button = document.createElement( 'button' );
			button.type = 'button';
			button.className = 'transform-pie-choice';
			button.innerHTML = icon( glyph );
			const caption = document.createElement( 'span' );
			caption.textContent = label;
			button.append( caption );
			button.setAttribute( 'aria-pressed', String( active( value ) ) );
			button.onclick = () => { apply( value ); redraw(); };
			group.append( button );

		}
		host.append( group );

	}

	function list( host, options, key, fallback ) {

		rows( host, options, value => ( config.getKey( 'settings/' + key ) || fallback ) === value, value => change( key, value ) );

	}

	function segmented( host, options, active, apply ) {

		const group = document.createElement( 'div' );
		group.className = 'transform-panel-segments';
		group.setAttribute( 'role', 'group' );
		for ( const [ value, label, glyph ] of options ) {

			const button = document.createElement( 'button' );
			button.type = 'button';
			button.innerHTML = glyph ? icon( glyph ) : '';
			button.append( label );
			button.setAttribute( 'aria-pressed', String( active().includes( value ) ) );
			button.onclick = () => { apply( value ); redraw(); };
			group.append( button );

		}
		host.append( group );

	}

	function check( host, label, key ) {

		const row = document.createElement( 'label' );
		row.className = 'transform-panel-check';
		const input = document.createElement( 'input' );
		input.type = 'checkbox';
		input.checked = config.getKey( 'settings/' + key ) === true;
		input.onchange = () => change( key, input.checked );
		row.append( input, label );
		host.append( row );

	}

	function number( host, label, key, { min, max, step, unit, bare = false } ) {

		const row = document.createElement( 'label' );
		row.className = 'transform-panel-number';
		const input = document.createElement( 'input' );
		input.type = 'number';
		input.min = min;
		if ( max !== undefined ) input.max = max;
		input.step = step;
		input.value = String( Number( config.getKey( 'settings/' + key ) ) );
		input.setAttribute( 'aria-label', label );
		input.onchange = () => {

			const value = Number( input.value );
			if ( Number.isFinite( value ) && value >= min ) change( key, max === undefined ? value : Math.min( max, value ) );

		};
		const suffix = document.createElement( 'span' );
		suffix.textContent = unit;
		if ( ! bare ) row.append( label );
		row.append( input, suffix );
		host.append( row );

	}

	let redraw = () => {};

	function change( key, value ) {

		config.setKey( 'settings/' + key, value );
		signals.transformSettingsChanged.dispatch( key );

	}

	const magnet = document.createElement( 'button' );
	magnet.type = 'button';
	magnet.className = 'Button transform-setting transform-magnet';
	magnet.innerHTML = icon( 'magnet' );
	magnet.setAttribute( 'aria-label', 'Toggle snapping' );
	magnet.title = 'Toggle snapping';
	function toggleSnap() {

		const current = config.getKey( 'settings/transformSnap' );
		if ( current != null ) config.setKey( 'settings/transformSnapTarget', current );
		change( 'transformSnap', current == null ? modelSnapMode( config, true ) : null );

	}
	magnet.onclick = toggleSnap;
	editor.toggleTransformSnap = toggleSnap;
	editor.toggleTransformGrid = () => change( 'gridVisible', ! config.getKey( 'settings/gridVisible' ) );

	const dialog = document.createElement( 'dialog' );
	dialog.className = 'transform-pie';
	document.body.appendChild( dialog );
	const buttons = new Map();
	let opener, previousFocus;
	let entries = [];
	let pieHover = null, releaseHold = null;

	function close() {

		if ( releaseHold ) window.removeEventListener( 'keyup', releaseHold, true );
		releaseHold = null;
		pieHover = null;
		dialog.close();
		opener?.setAttribute( 'aria-expanded', 'false' );
		if ( dialog.contains( document.activeElement ) ) {

			if ( previousFocus?.isConnected && previousFocus !== document.body ) previousFocus.focus( { preventScroll: true } );
			else document.activeElement.blur();

		}

	}

	dialog.addEventListener( 'click', event => {

		if ( event.target.closest?.( '.transform-pie-choice' ) ) return;
		// The tool pie picks the choice the pointer points toward.
		if ( dialog.classList.contains( 'transform-tool-pie' ) && pieHover ) pieHover.click();
		else if ( event.target === dialog || dialog.classList.contains( 'transform-tool-pie' ) ) close();

	} );
	dialog.addEventListener( 'cancel', event => { event.preventDefault(); close(); } );
	dialog.addEventListener( 'keydown', event => {

		if ( event.key === 'Escape' ) {

			event.preventDefault();
			close();
			return;

		}
		if ( event.target.matches?.( 'input' ) ) return;
		const index = [ ...'1234567890' ].indexOf( event.key );
		if ( entries[ index ] ) {

			event.preventDefault();
			entries[ index ].click();
			return;

		}
		const directions = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
		if ( ! Object.hasOwn( directions, event.key ) ) return;
		event.preventDefault();
		const current = entries.indexOf( document.activeElement );
		const direction = directions[ event.key ];
		entries[ current < 0 ? ( direction > 0 ? 0 : entries.length - 1 ) :
			( current + direction + entries.length ) % entries.length ]?.focus();

	} );
	signals.startPlayer.add( () => { if ( dialog.open ) close(); } );

	function open( kind, dropdown = false, pane, { hold = false } = {} ) {

		if ( editor.modeling?.gesture || editor.modeling?.drag || editor.modalTransform?.active || editor.flyControls?.active || document.body.classList.contains( 'presenting' ) ) return;
		if ( dialog.open ) return;
		previousFocus = document.activeElement;
		const definition = configs[ kind ];
		opener = buttons.get( kind );
		opener?.setAttribute( 'aria-expanded', 'true' );
		dialog.replaceChildren();
		dialog.classList.toggle( 'transform-dropdown', dropdown );
		dialog.classList.toggle( 'transform-snap-pie', ! dropdown && [ 'snap', 'cursorSnap' ].includes( kind ) );
		dialog.classList.toggle( 'transform-shading-pie', ! dropdown && kind === 'shading' );
		// Every pie is a ring of round glyph buttons; the name of the one pointed at shows in the middle.
		const toolPie = ! dropdown;
		dialog.classList.toggle( 'transform-tool-pie', toolPie );
		dialog.style.removeProperty( 'width' );
		dialog.style.removeProperty( 'height' );
		dialog.setAttribute( 'aria-label', definition.label );
		const wheel = document.createElement( 'div' );
		wheel.className = 'transform-pie-wheel';
		const center = document.createElement( [ 'snap', 'navigation' ].includes( kind ) ? 'button' : 'span' );
		if ( kind === 'snap' ) {

			center.type = 'button';
			center.onclick = () => { close(); toggleSnap(); };

		}
		const navigationCamera = kind === 'navigation' && editor.getDirectorCamera( pane );
		if ( navigationCamera ) {

			center.type = 'button';
			center.onclick = () => { close(); editor.keymap.run( 'projection', pane ); };
			center.title = 'Toggle perspective / orthographic (Numpad 5)';
			center.setAttribute( 'aria-label', center.title );

		}
		center.className = 'transform-pie-center';
		center.textContent = navigationCamera ? ( navigationCamera.isOrthographicCamera ? 'Orthographic' : 'Perspective' ) :
			kind === 'snap' ? ( config.getKey( 'settings/transformSnap' ) == null ? 'Snap off' : 'Snap on' ) :
			! dropdown && definition.short || definition.label; // pies show a short title in the middle
		const centerLabel = center.textContent;
		if ( ! dropdown || kind === 'snap' ) wheel.appendChild( center );
		const indicator = document.createElement( 'span' );
		if ( ! dropdown ) {

			indicator.className = 'transform-pie-indicator';
			indicator.setAttribute( 'aria-hidden', 'true' );
			wheel.appendChild( indicator );

		}
		if ( dropdown && definition.panel ) {

			// Popovers with more than a list: snapping and proportional editing.
			const panel = document.createElement( 'div' );
			panel.className = 'transform-panel';
			redraw = () => {

				panel.replaceChildren();
				const title = document.createElement( 'div' );
				title.className = 'transform-panel-title';
				title.textContent = definition.label;
				if ( kind !== 'snap' ) panel.append( title );
				definition.panel( panel );
				entries = [ ...panel.querySelectorAll( '.transform-pie-choice' ) ];
				refresh();

			};
			redraw();
			dialog.classList.add( 'transform-panel-dialog' );
			dialog.appendChild( panel );
			dialog.showModal();
			place( dialog.getBoundingClientRect() );
			( panel.querySelector( '[aria-pressed="true"]' ) || panel.querySelector( 'button, input' ) )?.focus( { preventScroll: true } );
			return;

		}
		dialog.classList.remove( 'transform-panel-dialog' );
		redraw = () => {};
		// Over animation curves the tool pie opens where the pointer is, as in the viewport.
		const overCurves = kind === 'tool' && editor.timeline?.overCurves && editor.keymap.pointer;
		const choices = definition.choices( pane );
		if ( ! choices.length ) return;
		if ( dropdown ) {

			const title = document.createElement( 'div' );
			title.className = 'transform-panel-title';
			title.textContent = definition.label;
			wheel.appendChild( title );

		}
		// The tool pie is a ring of round buttons, wide enough that they don't touch.
		const ring = Math.max( 72, Math.ceil( choices.length * 48 / ( 2 * Math.PI ) ) );
		if ( toolPie ) dialog.style.width = dialog.style.height = ( 2 * ring + 64 ) + 'px';
		entries = choices.map( ( [ label, glyph, apply, active, disabled, preset, divider ], index ) => {

			if ( dropdown && divider ) {

				const line = document.createElement( 'hr' );
				line.className = 'transform-panel-divider';
				wheel.appendChild( line );

			}
			const button = document.createElement( 'button' );
			button.type = 'button';
			button.disabled = Boolean( disabled );
			button.className = 'transform-pie-choice';
			// '#text' is a short word for a choice with no glyph of its own (grid sizes, front and back views).
			// Dropdowns already show the name, so they use the menu's glyph there instead.
			button.innerHTML = ! glyph?.startsWith?.( '#' ) ? icon( glyph ) :
				dropdown ? icon( definition.glyph ) : `<b class="transform-pie-text">${ glyph.slice( 1 ) }</b>`;
			if ( toolPie && preset ) {

				const sample = document.createElement( 'canvas' );
				sample.width = 44;
				sample.height = 24;
				sample.setAttribute( 'aria-hidden', 'true' );
				drawBrushSample( sample, { ...preset, color: preset.colorJitter > .3 ? '#d0567a' : '#d8dde6' } );
				button.replaceChildren( sample );

			}
			const caption = document.createElement( 'span' );
			caption.textContent = label;
			const hint = document.createElement( 'kbd' );
			hint.textContent = '1234567890'[ index ];
			button.appendChild( caption );
			if ( ! dropdown ) button.appendChild( hint );
			button.setAttribute( 'aria-label', label );
			if ( active !== undefined ) button.setAttribute( 'aria-pressed', String( active ) );
			const angle = index / choices.length * Math.PI * 2 - Math.PI / 2;
			if ( toolPie ) {

				button.style.left = `calc(50% + ${ ( ring * Math.cos( angle ) ).toFixed( 1 ) }px)`;
				button.style.top = `calc(50% + ${ ( ring * Math.sin( angle ) ).toFixed( 1 ) }px)`;

			} else if ( ! dropdown ) {

				button.style.left = ( 50 + 32 * Math.cos( angle ) ) + '%';
				button.style.top = ( 50 + 34 * Math.sin( angle ) ) + '%';

			}
			button.onclick = () => {

				close();
				apply();

			};
			wheel.appendChild( button );
			return button;

		} );
		const selected = entries.find( button => button.getAttribute( 'aria-pressed' ) === 'true' );
		if ( ! dropdown ) {

			let hovered = null;
			const updateIndicator = () => {

				const focused = document.activeElement;
				const target = hovered || ( entries.includes( focused ) ? focused : selected );
				if ( toolPie ) {

					pieHover = hovered || ( entries.includes( focused ) ? focused : null );
					for ( const button of entries ) button.classList.toggle( 'pie-hover', button === pieHover );
					center.textContent = pieHover?.getAttribute( 'aria-label' ) || centerLabel;

				}
				if ( ! target ) {

					indicator.removeAttribute( 'style' );
					return;

				}
				const origin = indicator.getBoundingClientRect();
				const choice = target.getBoundingClientRect();
				const x = choice.left + choice.width / 2 - origin.left - origin.width / 2;
				const y = choice.top + choice.height / 2 - origin.top - origin.height / 2;
				indicator.style.setProperty( '--pie-direction', Math.atan2( x, - y ) + 'rad' );

			};
			wheel.addEventListener( 'focusin', updateIndicator );
			for ( const button of entries ) {

				button.addEventListener( 'pointerenter', () => { hovered = button; updateIndicator(); } );
				button.addEventListener( 'pointerleave', () => { if ( ! toolPie ) { hovered = null; updateIndicator(); } } );

			}
			if ( toolPie ) {

				// Point toward a choice to pick it; the middle picks nothing.
				dialog.onpointermove = event => {

					const box = wheel.getBoundingClientRect();
					const dx = event.clientX - box.left - box.width / 2, dy = event.clientY - box.top - box.height / 2;
					const step = Math.PI * 2 / entries.length;
					const index = Math.round( ( ( Math.atan2( dy, dx ) + Math.PI / 2 + Math.PI * 2 ) % ( Math.PI * 2 ) ) / step ) % entries.length;
					const next = Math.hypot( dx, dy ) < 24 || entries[ index ].disabled ? null : entries[ index ];
					if ( next !== hovered ) { hovered = next; updateIndicator(); }

				};

			} else dialog.onpointermove = null;

		}
		dialog.appendChild( wheel );
		dialog.showModal();
		const bounds = dialog.getBoundingClientRect();
		if ( dropdown ) place( bounds );
		else {

			const layout = editor.viewLayout;
			const frame = kind === 'navigation' && layout.frames.find( frame => frame.key === pane );
			const rect = frame ? layout.clientRect( frame ) : layout.viewport.getBoundingClientRect();
			const origin = frame && editor.keymap.viewFrame?.key === pane ? editor.keymap.pointer : null;
			const [ x, y ] = ( frame ? origin && [ origin.x, origin.y ] : overCurves ? [ overCurves.x, overCurves.y ] : pointer ) ||
				[ rect.left + rect.width / 2, rect.top + rect.height / 2 ];
			const clamp = ( value, size, half ) => Math.max( Math.min( half, size / 2 ), Math.min( value, size - half ) );
			dialog.style.left = clamp( x, window.innerWidth, bounds.width / 2 ) + 'px';
			dialog.style.top = clamp( y, window.innerHeight, bounds.height / 2 ) + 'px';

		}
		if ( toolPie ) {

			// Keep focus off the buttons so releasing Space doesn't press one.
			wheel.tabIndex = - 1;
			wheel.focus( { preventScroll: true } );
			if ( hold && kind === 'tool' ) {

				// Hold Shift+Space, point at a choice and let go to pick it. A
				// quick tap leaves the pie open to click or type a number.
				const opened = performance.now();
				releaseHold = event => {

					if ( ! [ 'Shift', ' ' ].includes( event.key ) && event.code !== 'Space' ) return;
					event.preventDefault();
					event.stopPropagation();
					window.removeEventListener( 'keyup', releaseHold, true );
					releaseHold = null;
					if ( pieHover ) pieHover.click();
					else if ( performance.now() - opened > 350 ) close();

				};
				window.addEventListener( 'keyup', releaseHold, true );

			}

		} else ( selected || entries[ 0 ] )?.focus( { preventScroll: true } );

	}

	// Dropdowns open under their button, or above it near the bottom of the window.
	function place( bounds ) {

		const anchor = ( opener?.closest( '.transform-setting-pair' ) || opener ).getBoundingClientRect();
		dialog.style.left = Math.max( 4, Math.min( anchor.left, window.innerWidth - bounds.width - 4 ) ) + 'px';
		dialog.style.top = ( anchor.bottom + bounds.height + 4 <= window.innerHeight ? anchor.bottom + 4 :
			Math.max( 4, anchor.top - bounds.height - 4 ) ) + 'px';

	}

	const proportionalToggle = document.createElement( 'button' );
	proportionalToggle.type = 'button';
	proportionalToggle.className = 'Button transform-setting transform-toggle';
	proportionalToggle.innerHTML = icon( 'proportional' );
	proportionalToggle.setAttribute( 'aria-label', 'Proportional Editing (O)' );
	proportionalToggle.title = 'Proportional Editing (O)';
	editor.toggleProportional = () => change( 'proportional', ! config.getKey( 'settings/proportional' ) );
	editor.cycleProportionalFalloff = () => {

		const current = proportionalFalloffs.findIndex( ( [ value ] ) => value === ( config.getKey( 'settings/proportionalFalloff' ) || 'smooth' ) );
		change( 'proportionalFalloff', proportionalFalloffs[ ( current + 1 ) % proportionalFalloffs.length ][ 0 ] );

	};
	proportionalToggle.onclick = editor.toggleProportional;
	magnet.classList.add( 'transform-toggle' );
	const toggles = { snap: magnet, proportional: proportionalToggle };

	function refresh() {

		magnet.setAttribute( 'aria-pressed', String( config.getKey( 'settings/transformSnap' ) != null ) );
		proportionalToggle.setAttribute( 'aria-pressed', String( config.getKey( 'settings/proportional' ) === true ) );
		for ( const [ kind, button ] of buttons ) {

			const definition = configs[ kind ];
			const selected = definition.choices().find( choice => choice[ 3 ] );
			// A choice shown as a short word in the pie ('#0.5') keeps the menu's own glyph in the header.
			const glyph = selected?.[ 1 ];
			button.innerHTML = icon( glyph && ! glyph.startsWith( '#' ) ? glyph : definition.glyph );
			if ( definition.toggle || definition.menu || kind === 'pivot' ) button.insertAdjacentHTML( 'beforeend', icon( 'down' ) );
			button.title = selected ? definition.label + ' · ' + selected[ 0 ] : definition.label;

		}

	}

	// Blender's header order: orientation, pivot, snapping, proportional editing; Placement first, Grid beside Snap.
	for ( const kind of [ 'placement', 'orientation', 'pivot', 'snap', 'grid', 'proportional' ] ) {

		const definition = configs[ kind ];
		const button = document.createElement( 'button' );
		button.type = 'button';
		button.className = 'Button transform-setting';
		if ( definition.toggle || definition.menu || kind === 'pivot' ) button.classList.add( 'transform-setting-menu' );
		button.setAttribute( 'aria-label', definition.label );
		button.setAttribute( 'aria-haspopup', 'dialog' );
		button.setAttribute( 'aria-expanded', 'false' );
		button.onclick = () => open( kind, true );
		buttons.set( kind, button );
		if ( definition.toggle ) {

			const pair = document.createElement( 'span' );
			pair.className = 'transform-setting-pair';
			pair.append( toggles[ definition.toggle ], button );
			toolbar.appendChild( pair );

		} else toolbar.appendChild( button );

	}
	refresh();
	signals.transformSettingsChanged.add( refresh );
	editor.openTransformPie = ( kind, pane, options ) => open( kind, false, pane, options );

}
