// Band: every line of a tune is a player on this stage, moved by the instrument's own physical model as it sounds.
// Press Play to hear it. The players and the sound engine are in demos/balkan-band/lib.
// @param tune = "wheel-and-bow"
// @label tune = "Tune"
// @param autoplay = true
// @label autoplay = "Start with Play"
// @param spacing = 1.45 (0.8..3)
// @label spacing = "Between players (m)"
// @param depth = 1.9 (1..4)
// @label depth = "Back row behind (m)"
// @param riser = 0.4 (0..1.2)
// @label riser = "Riser height (m)"
// @param width = 1.5 (0.5..5)
// @label width = "Line width"
// @param glow = 1 (0..4)
// @label glow = "Glow"
// @param relief = 1 (0..4)
// @label relief = "Depth of the figures"
// @param turn = 0.8 (0..1)
// @label turn = "Turn to the camera"
// @param rings = 1 (0..3)
// @label rings = "Sound rings on the floor"
// @param labels = true
// @label labels = "Names"
let band, gone = false;
const size = new THREE.Vector2();
const looks = () => { const { tune, autoplay, ...rest } = params; return rest; };

// The library sits beside the demo, on whichever site the editor or the page is on.
async function library() {
 const site = location.pathname.match( /^(.*?\/)(?:editor|demos|phone)\// )?.[ 1 ] ?? location.pathname.replace( /[^/]*$/, '' );
 const path = 'demos/balkan-band/lib/balkan-band.js';
 const at = new URL( site + path, location.origin ).href, hosted = 'https://languel.github.io/threeditor/' + path;
 try { return { at, module: await import( at ) }; } catch ( error ) {
  if ( at === hosted ) throw error;
  return { at: hosted, module: await import( hosted ) };
 }
}

async function start() {
 try {
  const { at, module } = await library();
  if ( gone ) return;
  band = module.createBand( THREE, this, { engine: new URL( 'engine/gm.js', at ).href, settings: looks() } );
  await band.open( params.tune );
  if ( gone ) return;
  player.streams?.emit( 'band.ready', band );
  // A browser lets a page sound only after a click: the editor's Play is one.
  if ( params.autoplay && navigator.userActivation?.hasBeenActive ) await band.play();
 } catch ( error ) {
  console.error( error );
  player.streams?.emit( 'band.error', error );
 }
}
function update( event ) {
 if ( ! band ) return;
 renderer.getDrawingBufferSize( size );
 band.update( event.delta / 1000, camera, size.x, size.y );
}
function setParameters( next ) {
 const tune = next.tune !== undefined && next.tune !== params.tune ? next.tune : null;
 Object.assign( params, next );
 band?.set( looks() );
 if ( tune && band?.tunes.some( t => t.id === tune ) ) {
  const on = band.player.playing;
  band.stop();
  band.open( tune ).then( () => on && band.play() );
 }
}
function stop() {
 gone = true;
 band?.dispose();
 band = null;
}
