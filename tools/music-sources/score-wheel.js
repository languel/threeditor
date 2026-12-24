// The whole song as points: once around is once through, a ring is a track,
// and higher notes lie further out. The hand shows where the music is.

// @panel
const size = 1; /* 0.3..3 step:0.05 */
const glow = 1; /* 0..2 step:0.05 */
const tilt = 0.5; /* 0..1.2 step:0.01 */

let score, dots, hand;
const color = new THREE.Color(), white = new THREE.Color( 'white' ), place = new THREE.Object3D();
const around = ( time, radius ) => {
  const angle = Math.PI / 2 - time / score.seconds * Math.PI * 2;
  return [ Math.cos( angle ) * radius, Math.sin( angle ) * radius ];
};

function build() {
  stop();
  const lowest = [], highest = [];
  for ( const { track, note = 0 } of score.notes ) {
    lowest[ track ] = Math.min( lowest[ track ] ?? 999, note );
    highest[ track ] = Math.max( highest[ track ] ?? 0, note );
  }
  const lane = 2.3 / score.tracks.length;
  dots = new THREE.InstancedMesh( new THREE.SphereGeometry( 0.024, 16, 12 ), new THREE.MeshBasicMaterial(), score.notes.length );
  dots.frustumCulled = false;
  score.notes.forEach( ( item, i ) => {
    const { track, note = 0 } = item, range = highest[ track ] - lowest[ track ] || 1;
    item.at = around( item.time, 0.7 + lane * ( track + 0.1 + 0.75 * ( note - lowest[ track ] ) / range ) );
    dots.setColorAt( i, color.set( score.tracks[ track ].color ) );
  } );
  hand = new THREE.Mesh( new THREE.PlaneGeometry( 0.008, 2.5 ), new THREE.MeshBasicMaterial( { color: 0xffffff, transparent: true, opacity: 0.35 } ) );
  this.add( dots, hand );
}

function update() {
  const latest = player.streams.get( 'music.score' ), now = player.streams.get( 'music.time' ) ?? 0;
  if ( ! latest ) return;
  if ( latest !== score ) {
    score = latest;
    build.call( this );
  }
  this.rotation.x = - tilt;
  score.notes.forEach( ( { time, duration, track, at }, i ) => {
    const age = now - time, level = age < 0 ? 0 : Math.exp( - Math.max( 0, age - duration ) / 0.25 ) * ( 0.4 + 0.6 * Math.exp( - age / 0.2 ) );
    place.position.set( at[ 0 ], at[ 1 ], level * 0.35 );
    place.scale.setScalar( size * ( 1 + level * 3 ) );
    place.updateMatrix();
    dots.setMatrixAt( i, place.matrix );
    dots.setColorAt( i, color.set( score.tracks[ track ].color ).multiplyScalar( 0.4 + 0.6 * level ).lerp( white, Math.min( 1, level * glow * 0.6 ) ) );
  } );
  dots.instanceMatrix.needsUpdate = dots.instanceColor.needsUpdate = true;
  hand.position.set( ...around( now, 1.85 ), 0 );
  hand.rotation.z = - now / score.seconds * Math.PI * 2;
}

function stop() {
  for ( const part of [ dots, hand ] ) if ( part ) {
    part.removeFromParent();
    part.geometry.dispose();
    part.material.dispose();
  }
  dots = hand = undefined;
}
