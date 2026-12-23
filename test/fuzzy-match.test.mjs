import test from 'node:test';
import assert from 'node:assert/strict';
import { fuzzyScore } from '../editor/js/FuzzyMatch.js';

test( 'fuzzy search finds letters in order and ranks closer matches first', () => {

	assert.equal( fuzzyScore( 'xyz', 'position x' ), null );
	assert.ok( fuzzyScore( 'posx', 'position x' ) > 0 );
	assert.ok( fuzzyScore( 'mat col', 'Material 1 · color' ) > 0 );
	assert.ok( fuzzyScore( 'col', 'color' ) > fuzzyScore( 'col', 'clear overlay' ) );
	assert.equal( fuzzyScore( '', 'anything' ), 0 );

} );
