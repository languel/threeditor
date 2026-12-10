import { rasterizeUVWarp } from '../../../engine/modeling/UVWarp.js';

const defaultSize = 4;
const previewSize = 160;
const chartSize = 256;
const padding = 20;

export function openUVWarpEditor( initial, save ) {

	const warp = initial ? structuredClone( initial ) : {
		name: 'UV Calibration', width: defaultSize, height: defaultSize, wrap: false, sourceAspect: 0, outputAspect: 0,
		vertices: Array.from( { length: defaultSize ** 2 }, ( _, i ) => {

			const u = ( i % defaultSize ) / ( defaultSize - 1 );
			const v = Math.floor( i / defaultSize ) / ( defaultSize - 1 );
			return [ u, v, u, v, 1 ];

		} )
	};
	const dialog = document.createElement( 'dialog' );
	dialog.className = 'project-save-dialog uv-warp-editor';
	dialog.setAttribute( 'aria-label', 'Edit UV Calibration' );
	const form = document.createElement( 'form' );
	const heading = document.createElement( 'h2' );
	heading.textContent = initial ? 'Edit UV Calibration' : 'New UV Calibration';
	const metadata = document.createElement( 'div' );
	metadata.className = 'uv-warp-fields';

	function field( host, title, type, value ) {

		const label = document.createElement( 'label' );
		const input = document.createElement( 'input' );
		input.type = type;
		input.value = value;
		input.required = true;
		if ( type === 'number' ) input.step = 'any';
		label.append( title, input );
		host.append( label );
		return input;

	}
	const name = field( metadata, 'Calibration name', 'text', warp.name );
	name.maxLength = 128;
	const sourceAspect = field( metadata, 'Camera source aspect (0 = auto)', 'number', warp.sourceAspect ?? 0 );
	const outputAspect = field( metadata, 'Projector output aspect (0 = auto)', 'number', warp.outputAspect ?? 0 );
	sourceAspect.min = outputAspect.min = 0;
	sourceAspect.max = 16;

	const diagrams = document.createElement( 'div' );
	diagrams.className = 'uv-warp-diagrams';
	const vertexFields = document.createElement( 'div' );
	vertexFields.className = 'uv-warp-fields';
	const index = field( vertexFields, 'Vertex', 'number', 1 );
	index.min = index.step = 1;
	index.max = warp.vertices.length;
	const fields = [ 'Output U', 'Output V', 'Source U', 'Source V', 'Gain' ].map( ( label, component ) =>
		field( vertexFields, label, 'number', warp.vertices[ 0 ][ component ] ) );
	let selected = 0, pendingDraw;
	const image = document.createElement( 'canvas' );
	image.width = image.height = previewSize;
	const preview = image.getContext( '2d' );
	const pixels = preview.createImageData( previewSize, previewSize );
	const sourceImage = image.cloneNode();
	const sourcePreview = sourceImage.getContext( '2d' );
	for ( let y = 0; y < previewSize; y ++ ) for ( let x = 0; x < previewSize; x ++ ) {

		pattern( pixels.data, ( y * previewSize + x ) * 4, x / previewSize, 1 - y / previewSize, 1, 1 );

	}
	sourcePreview.putImageData( pixels, 0, 0 );
	const charts = [ chart( 'Source UV', 2, sourceImage ), chart( 'Output Warp', 0, image ) ];
	const status = document.createElement( 'output' );
	status.setAttribute( 'role', 'status' );

	function chart( title, offset, background ) {

		const figure = document.createElement( 'figure' );
		const caption = document.createElement( 'figcaption' );
		caption.textContent = title;
		const canvas = document.createElement( 'canvas' );
		canvas.width = canvas.height = chartSize;
		canvas.setAttribute( 'aria-label', title + ' grid' );
		figure.append( canvas, caption );
		diagrams.append( figure );
		const ctx = canvas.getContext( '2d' );
		let pointer = null;

		function position( event ) {

			const rect = canvas.getBoundingClientRect();
			return [
				( ( event.clientX - rect.left ) * chartSize / rect.width - padding ) / ( chartSize - 2 * padding ),
				1 - ( ( event.clientY - rect.top ) * chartSize / rect.height - padding ) / ( chartSize - 2 * padding )
			];

		}
		canvas.onpointerdown = event => {

			if ( pointer !== null || event.button !== 0 ) return;
			const [ u, v ] = position( event );
			let hit = -1, nearest = .035;
			warp.vertices.forEach( ( vertex, i ) => {

				const distance = Math.hypot( vertex[ offset ] - u, vertex[ offset + 1 ] - v );
				if ( distance < nearest ) {

					hit = i;
					nearest = distance;

				}

			} );
			if ( hit < 0 ) return;
			selected = hit;
			updateFields();
			drawLater();
			pointer = event.pointerId;
			canvas.setPointerCapture( pointer );

		};
		canvas.onpointermove = event => {

			if ( event.pointerId !== pointer ) return;
			const [ u, v ] = position( event );
			const margin = offset ? 0 : padding / ( chartSize - 2 * padding );
			const clamp = value => Math.min( 1 + margin, Math.max( -margin, value ) );
			const vertex = warp.vertices[ selected ];
			vertex[ offset ] = clamp( u );
			vertex[ offset + 1 ] = clamp( v );
			updateFields();
			drawLater();

		};
		canvas.onlostpointercapture = () => { pointer = null; };
		return { ctx, offset, background };

	}

	function drawLater() {

		pendingDraw ??= requestAnimationFrame( draw );

	}

	function draw() {

		pendingDraw = undefined;
		const size = chartSize - 2 * padding;
		const map = rasterizeUVWarp( warp, previewSize, previewSize );
		const colors = pixels.data;
		for ( let y = 0; y < previewSize; y ++ ) {

			for ( let x = 0; x < previewSize; x ++ ) {

				const read = ( ( previewSize - 1 - y ) * previewSize + x ) * 4;
				const write = ( y * previewSize + x ) * 4;
				pattern( colors, write, map[ read ], map[ read + 1 ], map[ read + 2 ], map[ read + 3 ] );

			}

		}
		preview.putImageData( pixels, 0, 0 );
		for ( const { ctx, offset, background } of charts ) {

			ctx.clearRect( 0, 0, chartSize, chartSize );
			ctx.drawImage( background, padding, padding, size, size );
			const point = vertex => [ padding + size * vertex[ offset ], padding + size * ( 1 - vertex[ offset + 1 ] ) ];
			ctx.strokeStyle = '#9fbbc7';
			ctx.beginPath();
			warp.vertices.forEach( ( vertex, i ) => {

				const column = i % warp.width, row = Math.floor( i / warp.width );
				const [ x, y ] = point( vertex );
				if ( column + 1 < warp.width || warp.wrap ) {

					ctx.moveTo( x, y );
					ctx.lineTo( ...point( warp.vertices[ row * warp.width + ( column + 1 ) % warp.width ] ) );

				}
				if ( row + 1 < warp.height ) {

					ctx.moveTo( x, y );
					ctx.lineTo( ...point( warp.vertices[ i + warp.width ] ) );

				}
				ctx.fillStyle = i === selected ? '#ffb254' : '#e8f2f7';
				const radius = i === selected ? 4 : 2;
				ctx.fillRect( x - radius, y - radius, 2 * radius, 2 * radius );

			} );
			ctx.stroke();
			const [ x, y ] = point( warp.vertices[ selected ] );
			ctx.fillStyle = '#ffb254';
			ctx.fillRect( x - 4, y - 4, 8, 8 );

		}

	}

	function updateFields() {

		index.value = selected + 1;
		for ( const [ component, input ] of fields.entries() ) input.value = Number( warp.vertices[ selected ][ component ].toPrecision( 8 ) );

	}
	index.onchange = () => {

		if ( index.validity.valid ) selected = index.valueAsNumber - 1;
		updateFields();
		drawLater();

	};
	for ( const [ component, input ] of fields.entries() ) {

		input.min = -1e6;
		input.max = 1e6;
		input.onchange = () => {

			if ( input.validity.valid ) warp.vertices[ selected ][ component ] = input.valueAsNumber;
			drawLater();

		};

	}
	const actions = document.createElement( 'div' );
	actions.className = 'project-save-actions';
	const cancel = document.createElement( 'button' );
	cancel.type = 'button';
	cancel.textContent = 'Cancel';
	cancel.onclick = () => dialog.close();
	const apply = document.createElement( 'button' );
	apply.type = 'submit';
	apply.textContent = 'Apply Calibration';
	actions.append( cancel, apply );
	form.append( heading, metadata, diagrams, vertexFields, status, actions );
	form.onsubmit = event => {

		event.preventDefault();
		try {

			save( { ...warp, name: name.value, sourceAspect: sourceAspect.valueAsNumber, outputAspect: outputAspect.valueAsNumber } );
			dialog.close();

		} catch ( error ) {

			status.textContent = error.message;

		}

	};
	dialog.onclose = () => {

		if ( pendingDraw !== undefined ) cancelAnimationFrame( pendingDraw );
		dialog.remove();

	};
	dialog.append( form );
	document.body.append( dialog );
	dialog.showModal();
	drawLater();

}

function pattern( pixels, index, u, v, gain, coverage ) {

	const tile = ( Math.min( 7, Math.floor( u * 8 ) ) + Math.min( 7, Math.floor( v * 8 ) ) ) % 2;
	const shade = Math.sqrt( gain ) * ( tile ? 1 : .65 );
	pixels[ index ] = ( 40 + u * 62 ) * shade;
	pixels[ index + 1 ] = ( 88 + v * 84 ) * shade;
	pixels[ index + 2 ] = 130 * shade;
	pixels[ index + 3 ] = coverage * 255;

}
