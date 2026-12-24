import * as THREE from 'three';
import { clipTracks, targetId } from '../../../engine/animation/TimelineData.js';
import { moveMatrix } from '../../../engine/animation/StripMove.js';
import { isVisible, hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { nearestPlace } from '../modeling/CurveRedraw.js?v=motion-curves';
import { pencilBrush } from '../modeling/PencilBrush.js?v=live-color';
import { stabilizePointer } from '../modeling/PencilStroke.js?v=pencil-placement';
import { sculptModifiers } from '../modeling/SculptBrush.js?v=round-simplify';
import { rayToView } from '../modeling/SurfacePicking.js?v=pivots-1';
import { cleanView } from '../ViewportShading.js?v=overlays';
import { animationBrushes } from './CurveSculpt.js?v=key-menu';
import { groupId } from './DopeRows.js';
import { motionKeys, motionLine, motionSpan, moveMotion, redrawMotion, sculptMotion, slideMotion } from './MotionCurveEdit.js?v=key-menu';

// The motion of the selected objects, drawn in the scene as curves and edited
// there with the scene's own tools. Each curve is a position track on the
// timeline, so an edit here is an edit to its keys, and the two views share
// the selected keys. Orange is before the playhead and blue is after it.
//
// Select: click a key to select it and go to its time, drag it to move it, and
// Cmd+drag it to slide it along the curve in time. A drag on the line itself
// moves the playhead. The Sculpt brush in Object Mode and the Pencil's Redraw
// tool take the nearest curve, and B holds it, as with other curves.

// Orange means selected, so the past is gray.
const BEFORE = '#a9b1ba', AFTER = '#65b5ff', CHOSEN = '#ff9d45', HELD = '#ffae66', AIMED = '#ffe098';
const REACH = 9, DRAW_REACH = 24, LIMIT = 60;
const brushes = new Set( [ ...animationBrushes.map( ( [ id ] ) => id ), 'relax' ] );

export class MotionCurves {

	constructor( editor, viewport, render ) {

		this.editor = editor;
		this.render = render;
		this.canvas = viewport.appendChild( document.createElement( 'canvas' ) );
		this.canvas.className = 'viewport-tool-overlay motion-curves';
		this.canvas.setAttribute( 'aria-hidden', 'true' );
		this.canvas.hidden = true;
		this.ray = new THREE.Raycaster();
		this.version = 0;
		this.cache = new Map(); // curve id -> its path in the world
		this.placers = new Map(); // curve id -> its matrices, until the timeline or a parent changes
		this.previews = null; // tracks that the Curve Editor is changing
		this.drag = this.aimed = this.held = this.over = this.marked = null;
		const { signals } = editor;
		signals.sceneRendered.add( () => this.draw() );
		for ( const name of [ 'objectChanged', 'sceneGraphChanged', 'editorCleared', 'projectLoaded' ] ) signals[ name ].add( () => { this.version ++; } );
		for ( const name of [ 'startPlayer', 'editorCleared', 'projectLoaded' ] ) signals[ name ].add( () => {

			this.cancel();
			this.aimed = this.held = null;

		} );
		viewport.addEventListener( 'pointerdown', event => this.pointerDown( event ), true );
		viewport.addEventListener( 'pointermove', event => this.pointerMove( event ), true );
		viewport.addEventListener( 'pointerup', event => this.pointerUp( event ), true );
		viewport.addEventListener( 'pointercancel', event => { if ( this.drag?.id === event.pointerId ) this.cancel(); }, true );
		viewport.addEventListener( 'pointerleave', () => { if ( ! this.drag ) this.aim( null ); } );
		window.addEventListener( 'keydown', event => {

			if ( ! this.drag || event.key !== 'Escape' ) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			this.cancel();

		}, true );

	}

	get shown() {

		const { editor } = this;
		return editor.config.getKey( 'settings/overlayMotionCurves' ) !== false && editor.viewportOverlays && ! cleanView( editor ) && !! editor.timeline &&
			! editor.modeling.editMode && ! editor.viewTools.armature.mode && ! editor.editWorkspace?.exclusive;

	}

	// The position track to show for each object: the one of the selected strip,
	// else of the strip at the playhead, else the nearest.
	curves() {

		const { editor } = this, doc = editor.scene.userData.timeline;
		if ( ! this.shown || ! doc?.clips.length ) return [];
		const { timeline } = editor, all = editor.config.getKey( 'settings/motionCurvesOfAll' ) === true;
		const selected = new Set( editor.selector.selection.map( object => object.uuid ) );
		const key = [ all, timeline.activeStrip, timeline.time, ...selected ].join();
		if ( this.listed?.doc === doc && this.listed.key === key && this.listed.version === this.version ) return this.withDrafts( this.listed.list );
		const best = new Map();
		for ( const clip of doc.clips ) {

			if ( clip.mute || ( clip.blend ?? 'replace' ) !== 'replace' ) continue;
			for ( const track of clipTracks( doc, clip ) ) {

				const { target } = track;
				if ( target.kind !== 'object' || target.property !== 'position' || Number.isInteger( target.component ) || track.keys.length < 2 ) continue;
				if ( ! all && ! selected.has( target.object ) ) continue;
				const away = clip.id === timeline.activeStrip ? - 1 : Math.max( 0, clip.start - timeline.time, timeline.time - clip.start - clip.duration );
				if ( ! best.has( target.object ) || away < best.get( target.object ).away ) best.set( target.object, { clip, track, away } );

			}

		}
		const list = [];
		for ( const [ uuid, { clip, track } ] of best ) {

			const object = list.length < LIMIT && timeline.objectOf( uuid );
			if ( ! object?.parent || ! isVisible( object ) ) continue;
			const channel = targetId( track.target );
			list.push( { id: groupId( clip.id, channel ), strip: clip.id, channel, object, clip, track, selected: selected.has( uuid ), fps: doc.fps, near: timeline.time, toWorld: this.placer( doc, object, clip, channel ) } );

		}
		this.listed = { doc, key, version: this.version, list };
		return this.withDrafts( list );

	}

	withDrafts( list ) {

		const { drag, previews } = this;
		return list.map( curve => {

			const track = drag?.keys && drag.curve.id === curve.id ? { ...curve.track, keys: drag.keys } : previews?.get( curve.id )?.track;
			return track ? { ...curve, track, draft: true } : curve;

		} );

	}

	// The matrix from a strip's position values to the world, at any time.
	placer( doc, object, clip, channel ) {

		const id = groupId( clip.id, channel ), still = object.parent === this.editor.scene, kept = this.placers.get( id );
		if ( kept && kept.parent === object.parent && kept.doc === doc && ( still || kept.version === this.version ) ) return kept.toWorld;
		const known = new Map(), move = clip.move && moveMatrix( clip.move ), { trace } = this.editor.timeline;
		const toWorld = at => {

			let matrix = known.get( at );
			if ( ! matrix ) {

				matrix = still ? new THREE.Matrix4() : trace.at( [ object.parent ], at * doc.fps )[ 0 ].clone();
				if ( move ) matrix.multiply( move );
				known.set( at, matrix );

			}
			return matrix;

		};
		this.placers.set( id, { doc, parent: object.parent, version: this.version, toWorld } );
		return toWorld;

	}

	// A curve's path and keys in the world, kept until something changes.
	shape( curve ) {

		const known = this.cache.get( curve.id ), { from } = motionSpan( curve ); // a strip that repeats shows the cycle at the playhead
		if ( known && known.keys === curve.track.keys && known.toWorld === curve.toWorld && known.from === from ) return known;
		const shape = { from, keys: curve.track.keys, toWorld: curve.toWorld, line: motionLine( curve ), points: motionKeys( curve ) };
		if ( this.cache.size > 2 * LIMIT ) { this.cache.clear(); this.placers.clear(); }
		this.cache.set( curve.id, shape );
		return shape;

	}

	view( frame ) {

		const { viewTools, viewLayout } = this.editor, { rect } = frame, plane = new THREE.Plane(), normal = frame.camera.getWorldDirection( new THREE.Vector3() );
		return {
			project: point => viewTools.project( point, frame ),
			unproject: ( [ x, y ], point ) => {

				const bounds = viewLayout.clientRect( frame );
				return rayToView( this.ray, viewLayout, frame, x - rect.x + bounds.left, y - rect.y + bounds.top ).ray.intersectPlane( plane.setFromNormalAndCoplanarPoint( normal, point ), new THREE.Vector3() ) || undefined;

			}
		};

	}

	onScreen( curve, frame ) {

		const { project } = this.view( frame ), { line, points } = this.shape( curve );
		return { line: line.map( ( { world } ) => project( world ) ), points: points.map( point => point && project( point.world ) ) };

	}

	pixel( frame, { clientX, clientY } ) {

		const bounds = this.editor.viewLayout.clientRect( frame );
		return [ frame.rect.x + clientX - bounds.left, frame.rect.y + clientY - bounds.top ];

	}

	// What the tool in hand does to a motion curve, if anything.
	get tool() {

		const { modeling, viewTools, modalTransform, flyControls } = this.editor;
		if ( ! this.shown || modalTransform?.active || flyControls?.active ) return;
		if ( modeling.sculptsUnderPointer ) return brushes.has( modeling.brush ) ? 'sculpt' : undefined;
		if ( viewTools.mode === 'pencil' ) return viewTools.pencilTool === 'redraw' ? 'redraw' : undefined;
		return ! viewTools.mode && ! modeling.brush && ! modeling.pen ? 'select' : undefined;

	}

	// The curve that the Sculpt brush or the Pencil would change.
	get target() {

		const { tool } = this;
		if ( tool !== this.heldWith ) this.held = null;
		if ( ! [ 'sculpt', 'redraw' ].includes( tool ) ) return null;
		return this.drag?.curve || this.held && this.curves().find( curve => curve.id === this.held ) || this.aimed && this.curves().find( curve => curve.id === this.aimed ) || null;

	}

	release() {

		if ( ! this.held ) return false;
		this.held = null;
		this.render();
		return true;

	}

	// Hold the curve that the tool points at, or let it go. False when no motion curve is meant.
	toggleHold() {

		if ( this.release() ) return true;
		const { target } = this;
		if ( ! target ) return false;
		this.held = target.id;
		this.heldWith = this.tool;
		this.render();
		return true;

	}

	pick( event, frame, radius ) {

		const pointer = this.pixel( frame, event );
		let best;
		for ( const curve of this.curves() ) {

			if ( hasRestriction( curve.object, 'locked' ) ) continue;
			const { line, points } = this.onScreen( curve, frame ), { place, distance } = nearestPlace( line, false, pointer );
			if ( distance > radius || best && distance >= best.distance ) continue;
			let key, reach = REACH;
			points.forEach( ( pixel, index ) => {

				const away = pixel ? Math.hypot( pixel[ 0 ] - pointer[ 0 ], pixel[ 1 ] - pointer[ 1 ] ) : Infinity;
				if ( away <= reach ) [ key, reach ] = [ index, away ];

			} );
			best = { curve, place, distance, key };

		}
		return best;

	}

	// The curve that a right-click opens the menu of.
	under( event ) {

		const { editor } = this, frame = ! this.drag && ! editor.timeline?.recording && event.target === editor.renderer?.domElement && editor.viewLayout.at( event.clientX, event.clientY );
		return frame?.director ? this.pick( event, frame, REACH )?.curve : undefined;

	}

	aim( event ) {

		const { editor, tool } = this, frame = event && event.target === editor.renderer?.domElement && editor.viewLayout.at( event.clientX, event.clientY );
		const { modeling, viewTools } = editor;
		let found = tool && frame?.director && this.pick( event, frame, tool === 'sculpt' ? modeling.brushRadius : tool === 'redraw' ? DRAW_REACH : REACH );
		if ( tool === 'sculpt' && ( modeling.heldTarget || found && this.beaten( found, event, frame, modeling.brushRadius ) ) ) found = null;
		if ( tool === 'redraw' && ( viewTools.pencilReference || found && this.beaten( found, event, frame, DRAW_REACH ) ) ) found = null;
		const aimed = tool !== 'select' && found ? found.curve.id : null, over = tool === 'select' && found || null;
		const id = found && ( over ? [ over.curve.id, over.key ].join() : aimed ) || '';
		this.over = over;
		if ( id === this.lastAim ) return;
		this.lastAim = id;
		this.aimed = aimed;
		editor.timeline?.curves.mark( over?.key === undefined ? null : { id: over.curve.id, time: over.curve.track.keys[ over.key ].time } );
		this.render();

	}

	// A path that is closer, or a surface when the curve is only near the brush's edge, goes first.
	beaten( { distance }, event, frame, radius ) {

		const { modeling, viewTools } = this.editor;
		const other = viewTools.pickPencilStroke( frame, event.clientX, event.clientY, radius, 'segment', { allows: object => modeling.canEditTarget( object ), kinds: [ 'path', 'shape' ] } );
		if ( other && other.distance < distance ) return true;
		return distance > Math.max( 12, radius / 2 ) && !! modeling.objectUnderBrush;

	}

	blocked( event ) {

		const { editor } = this;
		return event.button !== 0 || event.altKey || event.target !== editor.renderer?.domElement || editor.controls?.navigationGesture( event ) || editor.timeline?.recording || document.querySelector( 'dialog[open]' );

	}

	pointerDown( event ) {

		if ( this.drag || this.blocked( event ) ) return;
		const { tool } = this, frame = tool && this.editor.viewLayout.at( event.clientX, event.clientY );
		if ( ! frame?.director ) return;
		this.lastAim = undefined;
		this.aim( event );
		const start = this.pixel( frame, event );
		if ( tool === 'select' ) {

			if ( ! this.over ) return;
			this.begin( event, frame, this.over.curve );
			this.pressKey( event, this.over, start );

		} else {

			const curve = this.target;
			if ( ! curve ) return;
			this.begin( event, frame, curve );
			if ( tool === 'sculpt' ) {

				this.drag.step = event => this.sculpt( event );
				this.drag.name = 'Sculpt motion curve';
				this.drag.last = start;
				this.sculpt( event );

			} else {

				const settings = pencilBrush( this.editor );
				Object.assign( this.drag, { name: 'Redraw motion curve', pixels: [ start ], clock: [ event.timeStamp ], pen: start.slice(), settings, step: event => this.redraw( event ) } );

			}

		}
		this.render();

	}

	begin( event, frame, curve ) {

		event.preventDefault();
		event.stopImmediatePropagation();
		document.activeElement?.blur?.();
		if ( event.ctrlKey ) this.editor.suppressContextMenuUntil = performance.now() + 500;
		const locked = this.editor.timeline.curves.lockedParts( curve.id );
		this.drag = { id: event.pointerId, target: event.target, frame, start: this.pixel( frame, event ), keys: null, curve: { ...curve, held: locked.size ? locked : undefined } };
		event.target.setPointerCapture( event.pointerId );

	}

	pressKey( event, { curve, key: index, place }, start ) {

		const { timeline } = this.editor, { drag } = this, { line } = this.shape( curve );
		const atPlace = place => {

			const i = Math.min( Math.floor( place ), line.length - 2 );
			return line[ i ].at + ( line[ i + 1 ].at - line[ i ].at ) * ( place - i );

		};
		const { line: screen, points } = this.onScreen( curve, drag.frame );
		const key = curve.track.keys[ index ], times = timeline.keySelection.get( curve.id )?.times, chosen = !! key && !! times?.has( key.time );
		const group = key && { strip: curve.strip, channel: curve.channel, times: new Set( [ key.time ] ) }, groups = new Map( [ [ curve.id, group ] ] );
		const remove = event.metaKey || event.ctrlKey, scrubs = ! key || ! remove && ! chosen && ! event.shiftKey && this.crowded( points );
		// Follow the pointer along the curve from where it is, so that it doesn't jump where the curve crosses itself.
		let along = place;
		const follow = event => {

			const pointer = this.pixel( drag.frame, event ), from = Math.max( 0, Math.floor( along ) - 15 ), stretch = screen.slice( from, Math.ceil( along ) + 16 );
			const found = nearestPlace( stretch, false, pointer );
			if ( found.distance < Infinity ) along = from + found.place;
			return atPlace( along );

		};
		if ( scrubs ) {

			drag.scrub = true;
			drag.step = event => timeline.seek( Math.round( follow( event ) * curve.fps ) / curve.fps );
			drag.click = () => key ? timeline.activateKey( ...this.activation( curve, index, groups ) ) : drag.step( event );
			return;

		}
		if ( ! chosen && ! remove ) timeline.selectKeys( groups, event.shiftKey ? 'add' : 'set', { clip: { id: curve.strip } } );
		if ( remove ) {

			along = this.shape( curve ).line.findLastIndex( ( { at } ) => at <= this.shape( curve ).points[ index ].at + 1e-6 );
			drag.name = 'Slide key along motion curve';
			drag.step = event => { drag.keys = slideMotion( drag.curve, index, follow( event ) ); };
			drag.click = () => timeline.selectKeys( groups, chosen ? 'remove' : 'add', { clip: { id: curve.strip } } );
			return;

		}
		drag.name = 'Move keys on motion curve';
		drag.step = event => {

			const by = this.pixel( drag.frame, event ).map( ( value, axis ) => value - start[ axis ] );
			drag.keys = moveMotion( drag.curve, this.view( drag.frame ), timeline.keySelection.get( curve.id )?.times ?? group.times, by );

		};
		drag.click = () => {

			if ( event.shiftKey ) return chosen && timeline.selectKeys( groups, 'remove', { clip: { id: curve.strip } } );
			timeline.activateKey( ...this.activation( curve, index, groups ) );

		};

	}

	activation( curve, index, groups ) {

		this.editor.timeline.selectKeys( groups, 'set', { clip: { id: curve.strip } } );
		return [ groups.get( curve.id ), this.shape( curve ).points[ index ].at ];

	}

	// Keys too close together to pick apart, as in recorded motion.
	crowded( points ) {

		const seen = points.filter( Boolean );
		let length = 0;
		for ( let i = 1; i < seen.length; i ++ ) length += Math.hypot( seen[ i ][ 0 ] - seen[ i - 1 ][ 0 ], seen[ i ][ 1 ] - seen[ i - 1 ][ 1 ] );
		return seen.length > 8 && length / seen.length < 14;

	}

	sculpt( event ) {

		const { drag } = this, { modeling } = this.editor, cursor = this.pixel( drag.frame, event );
		const { tool, invert } = sculptModifiers( modeling.brush, event );
		// Grab carries the keys it started on. Other brushes pick up new ones on the way.
		if ( tool !== 'grab' ) drag.grabbed = null;
		else drag.grabbed ??= { keys: drag.keys ?? drag.curve.track.keys, cursor: drag.last };
		const from = drag.grabbed?.cursor ?? drag.last, keys = drag.grabbed?.keys ?? drag.keys ?? drag.curve.track.keys;
		const next = sculptMotion( { ...drag.curve, track: { ...drag.curve.track, keys } }, this.view( drag.frame ), {
			tool, invert, cursor: drag.grabbed ? from : cursor, step: cursor.map( ( value, axis ) => value - from[ axis ] ), radius: modeling.brushRadius,
			strength: modeling.brushStrength * ( event.pointerType === 'pen' ? event.pressure || .5 : 1 )
		} );
		if ( next ) drag.keys = next;
		else if ( drag.grabbed ) drag.keys = keys;
		drag.last = cursor;
		modeling.lastPointer = event;

	}

	redraw( event ) {

		const { drag } = this, { settings } = drag, cursor = this.pixel( drag.frame, event );
		const [ x, y ] = settings.stabilize || event.shiftKey ? stabilizePointer( drag.pen, ...cursor, settings.stabilizeRadius ) : cursor;
		drag.pen = [ x, y ];
		const [ lastX, lastY ] = drag.pixels.at( - 1 );
		if ( Math.hypot( x - lastX, y - lastY ) < 2 ) return;
		drag.pixels.push( [ x, y ] );
		drag.clock.push( event.timeStamp );
		// Cmd takes the timing from the hand as well as the shape.
		const result = redrawMotion( drag.curve, this.view( drag.frame ), drag.pixels, { ...settings, clock: event.metaKey || event.ctrlKey ? drag.clock : undefined } );
		drag.keys = result?.keys ?? null;
		drag.result = result;

	}

	pointerMove( event ) {

		const { drag } = this;
		if ( ! drag ) {

			if ( ! event.buttons ) this.aim( event );
			const { renderer } = this.editor;
			if ( renderer ) renderer.domElement.classList.toggle( 'over-motion-curve', !! this.over );
			return;

		}
		if ( drag.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		const [ x, y ] = this.pixel( drag.frame, event );
		if ( ! drag.moved && drag.click && Math.hypot( x - drag.start[ 0 ], y - drag.start[ 1 ] ) < 3 ) return;
		drag.moved = true;
		drag.step( event );
		if ( ! drag.scrub ) this.share( drag.keys );
		this.render();

	}

	// Show the change in the Curve Editor as it happens.
	share( keys ) {

		this.editor.timeline.curves.follow( this.drag.curve.id, keys );

	}

	pointerUp( event ) {

		const { drag } = this;
		if ( drag?.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		this.finish();
		if ( ! drag.moved && drag.click ) drag.click();
		else if ( drag.keys && drag.keys !== drag.curve.track.keys ) this.editor.timeline.setKeys( drag.name, [ { strip: drag.curve.strip, channel: drag.curve.channel, keys: drag.keys } ] );
		this.lastAim = undefined;
		this.render();

	}

	finish() {

		const { drag } = this;
		this.share( null );
		this.drag = null;
		if ( drag.target.hasPointerCapture( drag.id ) ) drag.target.releasePointerCapture( drag.id );

	}

	cancel() {

		if ( ! this.drag ) return;
		this.finish();
		this.render();

	}

	// From the Curve Editor: a key that the pointer is on there, and tracks as they change.
	mark( key ) {

		if ( this.marked?.id === key?.id && this.marked?.time === key?.time ) return;
		this.marked = key;
		this.render();

	}

	follow( tracks ) {

		if ( ! tracks && ! this.previews ) return;
		this.previews = tracks;
		this.render();

	}

	draw() {

		const { editor, canvas } = this, { renderer, viewLayout } = editor;
		const curves = renderer && editor.timeline && ! editor.viewTools?.pointer ? this.curves() : [];
		canvas.hidden = ! curves.length;
		if ( canvas.hidden ) return;
		const { width, height } = renderer.domElement.getBoundingClientRect(), ratio = Math.min( 2, window.devicePixelRatio || 1 );
		const size = [ Math.round( width * ratio ), Math.round( height * ratio ) ];
		if ( canvas.width !== size[ 0 ] ) canvas.width = size[ 0 ];
		if ( canvas.height !== size[ 1 ] ) canvas.height = size[ 1 ];
		const ctx = canvas.getContext( '2d' );
		ctx.setTransform( ratio, 0, 0, ratio, 0, 0 );
		ctx.clearRect( 0, 0, width, height );
		ctx.lineJoin = ctx.lineCap = 'round';
		for ( const frame of viewLayout.frames ) {

			if ( ! frame.director || frame.key === viewLayout.playbackPane ) continue;
			ctx.save();
			ctx.beginPath();
			ctx.rect( frame.rect.x, frame.rect.y, frame.rect.width, frame.rect.height );
			ctx.clip();
			for ( const curve of curves ) this.drawCurve( ctx, curve, frame );
			ctx.restore();

		}

	}

	drawCurve( ctx, curve, frame ) {

		const { timeline } = this.editor, now = timeline.time, { project } = this.view( frame ), { line, points } = this.shape( curve ), screen = this.onScreen( curve, frame );
		const trace = ( pixels, from = 0, to = pixels.length ) => {

			ctx.beginPath();
			let pen = false;
			for ( let i = from; i < to; i ++ ) {

				const pixel = pixels[ i ];
				if ( pixel ) pen ? ctx.lineTo( ...pixel ) : ctx.moveTo( ...pixel );
				pen = !! pixel;

			}
			ctx.stroke();

		};
		const { target } = this, aimed = target?.id === curve.id;
		// The old path stays in view, faint, while a new one takes its place.
		const old = curve.draft && this.listed.list.find( ( { id } ) => id === curve.id );
		if ( old ) {

			ctx.globalAlpha = .4;
			ctx.strokeStyle = '#fff';
			ctx.lineWidth = 1;
			ctx.setLineDash( [ 4, 4 ] );
			trace( motionLine( old ).map( ( { world } ) => project( world ) ) );
			ctx.setLineDash( [] );

		}
		if ( aimed ) {

			ctx.globalAlpha = this.held ? .6 : .45;
			ctx.strokeStyle = this.held ? HELD : AIMED;
			ctx.lineWidth = 8;
			trace( screen.line );

		}
		const strength = curve.selected || aimed ? 1 : .4;
		ctx.globalAlpha = .45 * strength;
		ctx.strokeStyle = '#000';
		ctx.lineWidth = 4;
		trace( screen.line );
		ctx.globalAlpha = strength;
		ctx.lineWidth = 2;
		const split = line.findIndex( ( { at } ) => at > now + 1e-6 ), middle = split < 0 ? line.length : split;
		ctx.strokeStyle = BEFORE;
		trace( screen.line, 0, middle + ( split > 0 ? 1 : 0 ) );
		ctx.strokeStyle = AFTER;
		trace( screen.line, Math.max( 0, middle ), line.length );

		// A dot per frame, so that spacing shows speed.
		if ( curve.selected || aimed ) line.forEach( ( { at }, i ) => {

			const pixel = screen.line[ i ];
			if ( ! pixel ) return;
			ctx.fillStyle = at <= now + 1e-6 ? BEFORE : AFTER;
			ctx.beginPath();
			ctx.arc( ...pixel, 1.8, 0, 2 * Math.PI );
			ctx.fill();

		} );
		const { keys } = curve.track, chosen = timeline.keySelection.get( curve.id )?.times, crowded = this.crowded( screen.points );
		const hovered = this.drag ? null : this.over?.curve.id === curve.id && this.over.key !== undefined ? keys[ this.over.key ]?.time : this.marked?.id === curve.id ? this.marked.time : null;
		points.forEach( ( point, i ) => {

			const pixel = screen.points[ i ], picked = !! chosen?.has( keys[ i ].time ), ringed = hovered === keys[ i ].time;
			if ( ! pixel || ! curve.selected && ! ringed || crowded && ! picked && ! ringed ) return;
			ctx.fillStyle = picked ? CHOSEN : '#222';
			ctx.strokeStyle = picked ? crowded ? CHOSEN : '#fff' : point.at <= now + 1e-6 ? BEFORE : AFTER;
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc( ...pixel, picked ? crowded ? 2.5 : 5 : 4, 0, 2 * Math.PI );
			ctx.fill();
			ctx.stroke();
			if ( ! ringed ) return;
			ctx.beginPath();
			ctx.arc( ...pixel, 9, 0, 2 * Math.PI );
			ctx.stroke();

		} );
		ctx.globalAlpha = 1;

	}

}
