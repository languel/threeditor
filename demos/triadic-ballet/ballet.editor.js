// The Triadic Ballet's costumes, sets and dancers, built from the performers below this object.
// Every movement is a key on the timeline. Select a performer to see its tracks: where it stands and which way it faces,
// and its dance values (rise, bend, the arms). The figure works out steps, balance and what the costume allows.
let ballet = null, gone = false, playing = false;

// The library sits beside the demo, on whichever site the editor or the page is on.
async function library() {
 const site = location.pathname.match( /^(.*?\/)(?:editor|demos|phone)\// )?.[ 1 ] ?? location.pathname.replace( /[^/]*$/, '' );
 const path = 'demos/triadic-ballet/lib/ballet.js';
 const at = new URL( site + path, location.origin ).href, hosted = 'https://languel.github.io/threeditor/' + path;
 try { return await import( at ); } catch ( error ) {
  if ( at === hosted ) throw error;
  return import( hosted );
 }
}
const now = () => ( player.engine?.time ?? player.time ?? 0 );

async function init() {
 try {
  const { createBallet } = await library();
  if ( gone ) return;
  ballet = createBallet( { scene, group: this, renderer } );
  ballet.warm( player.getCamera?.() ?? camera );
  ballet.update( now() );
  if ( playing ) player.setTransport?.( ballet.transport );
  player.streams?.emit( 'ballet.ready', ballet );
  player.requestRender?.();
 } catch ( error ) {
  console.error( error );
  player.streams?.emit( 'ballet.error', error );
 }
}
function start() {
 playing = true;
 if ( ballet ) player.setTransport?.( ballet.transport );
}
function update( event ) { ballet?.update( event.time / 1000 ); }
function stop() {
 gone = true;
 ballet?.dispose();
 ballet = null;
}
