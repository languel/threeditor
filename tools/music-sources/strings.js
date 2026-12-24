// A string for every track of the song. A note plucks its string: how hard it
// swings is the track's level, and higher notes swing in more parts.

// @panel
const swing = 1; /* 0..3 step:0.05 */
const speed = 1; /* 0.1..4 step:0.05 */
const spread = 1; /* 0.4..2 step:0.05 */

const POINTS = 240, LENGTH = 7;
let score, strings = [];
const color = new THREE.Color(), white = new THREE.Color( 'white' );

function build() {
  stop();
  strings = score.tracks.map( ( { name, color } ) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( POINTS * 3 ), 3 ) );
    const line = new THREE.Line( geometry, new THREE.LineBasicMaterial( { color } ) );
    line.frustumCulled = false;
    this.add( line );
    return { name, color, line, level: 0, parts: 2 };
  } );
}

function update( event ) {
  const latest = player.streams.get( 'music.score' );
  if ( ! latest ) return;
  if ( latest !== score ) {
    score = latest;
    build.call( this );
  }
  const time = event.time / 1000 * speed;
  strings.forEach( ( string, row ) => {
    const level = player.streams.get( 'music.' + string.name ) ?? 0;
    const note = player.streams.get( 'music.' + string.name + '.note' ) ?? 48;
    // Quick to start, slow to settle.
    string.level += ( level - string.level ) * ( level > string.level ? 0.6 : 0.06 );
    string.parts = Math.max( 1, Math.round( ( note - 30 ) / 6 ) );
    const { array } = string.line.geometry.attributes.position, height = ( row - ( strings.length - 1 ) / 2 ) * 0.42 * spread;
    for ( let i = 0; i < POINTS; i ++ ) {
      const along = i / ( POINTS - 1 ), wave = Math.sin( along * Math.PI * string.parts ), envelope = Math.sin( along * Math.PI );
      const phase = time * ( 9 + string.parts * 2 ) + row;
      array[ i * 3 ] = ( along - 0.5 ) * LENGTH;
      array[ i * 3 + 1 ] = height + wave * envelope * Math.sin( phase ) * string.level * 0.4 * swing;
      array[ i * 3 + 2 ] = wave * envelope * Math.cos( phase ) * string.level * 0.9 * swing;
    }
    string.line.geometry.attributes.position.needsUpdate = true;
    string.line.material.color.set( string.color ).multiplyScalar( 0.35 + 0.65 * string.level ).lerp( white, string.level * 0.4 );
  } );
}

function stop() {
  for ( const { line } of strings ) {
    line.removeFromParent();
    line.geometry.dispose();
    line.material.dispose();
  }
  strings = [];
}
