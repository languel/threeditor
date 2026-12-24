import assert from 'node:assert/strict';
import test from 'node:test';
import { fitsBrush, nearestTarget } from '../editor/js/modeling/SculptTarget.js';

test( 'brushes that change the point count look for curves only', () => {

	const mesh = { kind: 'mesh' }, path = { kind: 'path' }, stroke = { kind: 'path', pencilBrush: {} };
	assert.equal( fitsBrush( mesh, 'grab' ), true );
	assert.equal( fitsBrush( undefined, 'smooth' ), true );
	for ( const brush of [ 'simplify', 'resample', 'jitter' ] ) assert.deepEqual( [ mesh, undefined, path, stroke ].map( data => fitsBrush( data, brush ) ), [ false, false, true, true ] );
	assert.deepEqual( [ mesh, path, stroke ].map( data => fitsBrush( data, 'thickness' ) ), [ false, false, true ] );

} );

test( 'a curve wins over the surface behind it only near the middle of the brush', () => {

	const surface = { distance: 0 }, near = { distance: 20 }, far = { distance: 40 };
	assert.equal( nearestTarget( near, surface, 50 ), near );
	assert.equal( nearestTarget( far, surface, 50 ), surface );
	assert.equal( nearestTarget( far, null, 50 ), far );
	assert.equal( nearestTarget( null, null, 50 ), null );
	assert.equal( nearestTarget( { distance: 10 }, surface, 5 ).distance, 10 );

} );
