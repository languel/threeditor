const VERSION = 1;

export function createGraph( domain ) {

	return { version: VERSION, domain: domain.id, nodes: [], links: [] };

}

export function addNode( graph, type, x, y, domain ) {

	const ids = new Set( graph.nodes.map( node => node.id ) );
	let id = type;
	for ( let suffix = 2; ids.has( id ); suffix ++ ) id = type + '-' + suffix;
	const node = { id, type, x, y, values: {} };
	const body = domain?.nodes.get( type )?.bodyDomain?.();
	if ( body ) node.body = body.createStarter();
	graph.nodes.push( node );
	return node;

}

export function removeNode( graph, id ) {

	graph.nodes = graph.nodes.filter( node => node.id !== id );
	graph.links = graph.links.filter( link => link.from.node !== id && link.to.node !== id );

}

export function disconnectInput( graph, input ) {

	graph.links = graph.links.filter( ( { to } ) => to.node !== input.node || to.socket !== input.socket );

}

// A bypass chooses a connected input of the same socket type. Prefer a
// matching socket name when a node has multiple inputs of that type.
export function bypassNodes( graph, domain, skipped ) {

	const nodes = new Map( graph.nodes.map( node => [ node.id, node ] ) );
	const inbound = new Map();
	for ( const link of graph.links ) {

		if ( link.muted ) continue;
		if ( ! inbound.has( link.to.node ) ) inbound.set( link.to.node, [] );
		inbound.get( link.to.node ).push( link );

	}
	const links = [];
	for ( const link of graph.links ) {

		if ( skipped.has( link.to.node ) ) continue;
		let from = link.from;
		const visited = new Set();
		while ( from && skipped.has( from.node ) ) {

			if ( visited.has( from.node ) ) { from = undefined; break; }
			visited.add( from.node );
			const def = domain.nodes.get( nodes.get( from.node ).type );
			const type = def.outputs[ from.socket ].type;
			const candidates = ( inbound.get( from.node ) || [] ).filter( edge => def.inputs[ edge.to.socket ].type === type );
			from = ( candidates.find( edge => edge.to.socket === from.socket ) || candidates[ 0 ] )?.from;

		}
		if ( from ) links.push( { ...link, from } );

	}
	return { ...graph, nodes: graph.nodes.filter( node => ! skipped.has( node.id ) ), links };

}

export function activeGraph( graph, domain ) {

	if ( ! Array.isArray( graph?.nodes ) || ! Array.isArray( graph.links ) ) return graph;
	const muted = new Set( graph.nodes.filter( node => node?.muted === true ).map( node => node.id ) );
	if ( ! muted.size && ! graph.links.some( link => link?.muted === true ) ) return graph;
	// Validate the authored wiring, including links temporarily muted.
	indexGraph( graph, domain );
	const live = { ...graph, links: graph.links.filter( link => ! link.muted ) };
	return muted.size ? bypassNodes( live, domain, muted ) : live;

}

export function connectNodes( graph, domain, from, to ) {

	const draft = { ...graph };
	disconnectInput( draft, to );
	draft.links.push( { from: { ...from }, to: { ...to } } );
	const index = indexGraph( draft, domain );
	domain.validateLinks?.( index );
	graph.links = draft.links;

}

function getSocket( sockets, name ) {

	return sockets && Object.hasOwn( sockets, name ) ? sockets[ name ] : undefined;

}

export function validateSocketValue( value, socket ) {

	if ( socket.options && ! socket.options.includes( value ) ) throw new Error( 'Choose a valid ' + socket.label + '.' );
	if ( socket.type === 'color' && ( typeof value !== 'string' || ! /^#[\da-f]{6}$/i.test( value ) ) ) {

		throw new Error( socket.label + ' must be a six-digit hex color.' );

	}
	if ( socket.type === 'boolean' && typeof value !== 'boolean' ) throw new Error( socket.label + ' must be true or false.' );
	if ( ( socket.type === 'string' || socket.type === 'object' ) &&
		( typeof value !== 'string' || value.length > ( socket.maxLength ?? 256 ) ) ) {

		throw new Error( socket.label + ' must be text within ' + ( socket.maxLength ?? 256 ) + ' characters.' );

	}
	if ( socket.type === 'number' || socket.type === 'field' ) {

		if ( ! Number.isFinite( value ) ) throw new Error( socket.label + ' must be a finite number.' );
		if ( value < socket.min || value > socket.max ) {

			throw new Error( socket.label + ' must be between ' + socket.min + ' and ' + socket.max + '.' );

		}

	}
	if ( socket.type === 'vec3' && ( ! Array.isArray( value ) || value.length !== 3 || ! value.every( Number.isFinite ) ) ) {

		throw new Error( socket.label + ' needs a finite three-dimensional vector.' );

	}
	if ( socket.type === 'vec2' && ( ! Array.isArray( value ) || value.length !== 2 || ! value.every( Number.isFinite ) ) ) {

		throw new Error( socket.label + ' needs a finite two-dimensional vector.' );

	}
	socket.validate?.( value );

}

// The graph format describes sockets and edges. Each domain supplies its node
// definitions, and each runtime decides how to interpret a validated graph.
export function indexGraph( graph, domain ) {

	if ( graph?.version !== VERSION || graph.domain !== domain.id ||
		! Array.isArray( graph.nodes ) || ! Array.isArray( graph.links ) ) {

		throw new Error( 'Unsupported ' + domain.label + ' graph.' );

	}
	const nodes = new Map();
	const inputs = new Map();
	const consumers = new Map();
	for ( const node of graph.nodes ) {

		const def = domain.nodes.get( node?.type );
		if ( ! def || typeof node.id !== 'string' || ! node.id || nodes.has( node.id ) ||
			! Number.isFinite( node.x ) || ! Number.isFinite( node.y ) ||
			! node.values || typeof node.values !== 'object' || Array.isArray( node.values ) ) {

			throw new Error( 'Invalid node in ' + domain.label + ' graph.' );

		}
		for ( const [ name, value ] of Object.entries( node.values ) ) {

			const socket = getSocket( def.inputs, name );
			if ( ! socket || ! Object.hasOwn( socket, 'default' ) ) throw new Error( 'Invalid input value on ' + def.label + '.' );
			validateSocketValue( value, socket );

		}
		nodes.set( node.id, node );
		inputs.set( node.id, new Map() );
		consumers.set( node.id, [] );

	}
	for ( const link of graph.links ) {

		const from = link?.from;
		const to = link?.to;
		const output = getSocket( domain.nodes.get( nodes.get( from?.node )?.type )?.outputs, from?.socket );
		const input = getSocket( domain.nodes.get( nodes.get( to?.node )?.type )?.inputs, to?.socket );
		if ( ! output || ! input ) throw new Error( 'A link references a missing socket.' );
		if ( output.type !== input.type ) throw new Error( 'Connect sockets of the same type.' );
		if ( inputs.get( to.node ).has( to.socket ) ) throw new Error( 'An input can have only one link.' );
		inputs.get( to.node ).set( to.socket, from );
		consumers.get( from.node ).push( to.node );

	}
	return { nodes, inputs, consumers };

}

export function dataflowOrder( { nodes, inputs, consumers } ) {

	const indegrees = new Map( [ ...inputs ].map( ( [ id, bindings ] ) => [ id, bindings.size ] ) );
	const order = [ ...nodes.keys() ].filter( id => indegrees.get( id ) === 0 );
	for ( let i = 0; i < order.length; i ++ ) {

		for ( const consumer of consumers.get( order[ i ] ) ) {

			const degree = indegrees.get( consumer ) - 1;
			indegrees.set( consumer, degree );
			if ( degree === 0 ) order.push( consumer );

		}

	}
	if ( order.length !== nodes.size ) throw new Error( 'This connection would create a cycle.' );
	return order;

}

export function planDataflow( graph, domain, target ) {

	const index = indexGraph( activeGraph( graph, domain ), domain );
	const { nodes, inputs } = index;
	if ( ! nodes.has( target ) ) throw new Error( 'The graph output node is missing.' );

	const required = new Set( [ target ] );
	for ( const id of required ) {

		for ( const from of inputs.get( id ).values() ) required.add( from.node );

	}
	const steps = [];
	for ( const id of dataflowOrder( index ) ) {

		if ( ! required.has( id ) ) continue;
		const node = nodes.get( id );
		const def = domain.nodes.get( node.type );
		const bindings = Object.entries( def.inputs || {} ).map( ( [ name, socket ] ) => ( {
			name, socket, from: inputs.get( id ).get( name ),
			value: Object.hasOwn( node.values, name ) ? node.values[ name ] : socket.default
		} ) );
		const missing = bindings.find( binding => ! binding.from && binding.value === undefined && ! binding.socket.optional );
		if ( missing ) return { missing: 'Connect ' + missing.socket.label + ' on ' + def.label + '.' };
		steps.push( { node, bindings } );

	}
	return { steps };

}

// Evaluates each upstream node once. The target is a sink and receives the
// resolved input values so it can feed a mesh, material, or any other host.
export function evaluateDataflow( plan, runNode, validateLinked = validateSocketValue ) {

	if ( plan.missing ) return;
	const results = new Map();
	const target = plan.steps.at( -1 ).node;
	for ( const step of plan.steps ) {

		const { node, bindings } = step;
		const inputs = Object.fromEntries( bindings.map( ( { name, socket, from, value } ) => {

			if ( from ) {

				value = results.get( from.node )?.[ from.socket ];
				if ( value === undefined ) throw new Error( 'No value was produced for ' + socket.label + '.' );
				validateLinked( value, socket );

			}
			return [ name, value ];

		} ) );
		if ( node === target ) return inputs;
		results.set( node.id, runNode( node, inputs, step ) );

	}

}
