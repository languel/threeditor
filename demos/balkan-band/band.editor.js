// Band: every line of a tune is a player on this stage, moved by the instrument's own physical model as it sounds.
// Press Play to hear it. The players and the sound engine are in demos/balkan-band/lib.
// @panel
// @param tune = "The wheel and the bow"
// @label tune = "Tune"
// @options tune = ["Ruchenitsa study","Dancing seconds","Kaval, gaida and voices","Women’s horo","Pravo horo","Gankino horo","Paydushko","The wheel","Island syrtos","Black Sea horon","Rhodope lament","Village voices","Oi lele, quiet night","Dusk field","Far kaval","Night on the mountain","Under the mountain","Verse with gusle","Harvest song","Wedding procession","Accordion lesnoto","The wheel and the bow","Five voices","Ten voices","Thirty voices","Hum and bloom","Stone and breath","Mouth of the cave","Scat horo","Echo canon","Calls across the valley","Voices and drums","Voice and gaida","Accordion and voices","Minuet in G","Greensleeves","The Irish Washerwoman","Ode to Joy","Ah! vous dirai-je, maman"]
// @param look = "Stage"
// @label look = "Look"
// @options look = ["Stage","Dust","Instruments"]
// @param places = false
// @label places = "Stand at the scene’s Places"
// @section Look inside
// @param insides = false
// @label insides = "Singers in section"
// @param closeups = false
// @label closeups = "Close-ups over the players"
// @section Sound you can see
// @param halo = 1 (0..2)
// @label halo = "Note patterns in sand"
// @param light = 1 (0..2)
// @label light = "Light beams"
// @param dust = 1 (0..2)
// @label dust = "Dust in the air"
// @param sand = 1 (0..2)
// @label sand = "Waves on the floor"
// @param rings = 0 (0..3)
// @label rings = "Loudness rings"
// @section Dust look (closed)
// @param liquid = 1 (0..2)
// @label liquid = "Liquid sound waves"
// @param line = 1 (0..2)
// @label line = "Players as one line"
// @param bundle = 1 (0..3)
// @label bundle = "Looseness of the bundle"
// @param skein = 0 (0..2)
// @label skein = "Thread and paint on the players"
// @param ghosts = 1 (0..2)
// @label ghosts = "Traces of the hands"
// @param stars = 1 (0..2)
// @label stars = "Grains of dust"
// @param silk = 1 (0..2)
// @label silk = "Threads in the air"
// @param nebula = 1 (0..2)
// @label nebula = "Glow"
// @param waves = 1 (0..2)
// @label waves = "Pull into standing waves"
// @param push = 1 (0..2)
// @label push = "Push outwards"
// @param swirl = 1 (0..2)
// @label swirl = "Swirl"
// @param mutate = 1 (0..2)
// @label mutate = "Sound bends the players"
// @param lines = 0 (0..1)
// @label lines = "Line drawings on top"
// @section Instruments look (closed)
// @param size = 1 (0.3..2.5)
// @label size = "Size"
// @param reach = 1 (0..3)
// @label reach = "How far the threads swing"
// @param twist = 1 (0..2.5)
// @label twist = "Twist"
// @param spin = 1 (0..4)
// @label spin = "Turning with the sound"
// @section Stage (closed)
// @param autoplay = true
// @label autoplay = "Start with Play"
// @param spacing = 1.45 (0.8..3)
// @label spacing = "Between players (m)"
// @param depth = 1.9 (1..4)
// @label depth = "Back row behind (m)"
// @param riser = 0.4 (0..1.2)
// @label riser = "Riser height (m)"
// @param turn = 0.8 (0..1)
// @label turn = "Turn to the camera"
// @section Lines (closed)
// @param width = 1.5 (0.5..5)
// @label width = "Line width"
// @param glow = 1 (0..4)
// @label glow = "Glow"
// @param relief = 1 (0..4)
// @label relief = "Depth of the figures"
// @param labels = true
// @label labels = "Names"
let band, gone = false, busy = true, sounding = false, asked = 0, from = 0;
const size = new THREE.Vector2();
const LOOKS = { Stage: 'stage', Dust: 'dust', Instruments: 'forms' };
const looks = () => { const { tune, autoplay, look, places, ...rest } = params; return { ...rest, look: LOOKS[ look ] ?? 'stage' }; };
// Each object in Places is where one player is: move, turn, scale or animate it. One named after an instrument is that
// instrument's; the others are taken in the tune's order. Their markers are for the editor, not the show.
const places = this.parent?.getObjectByName( 'Places' ), marked = places?.visible;
const seat = () => band?.place( params.places && places ? [ ...places.children ] : [] );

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

// The tune is what plays here: the timeline, the controls and keyed animation follow it.
const transport = {
 get name() { return band?.player.tune?.title ?? params.tune; },
 get time() { return band?.player.gm ? band.player.position : from; },
 get duration() { return band?.duration ?? 0; },
 get playing() { return band?.player.playing ?? false; },
 get busy() { return busy; },
 async play() {
  sounding = true;
  if ( ! band || busy ) return; // it starts once the tune is open
  busy = true;
  try { await band.play( band.player.gm ? undefined : from ); from = 0; } catch ( error ) { failed( error ); } finally { busy = false; }
  if ( ! sounding ) band?.pause();
 },
 pause() { sounding = false; band?.pause(); },
 seek( time ) { if ( band?.player.gm ) band.player.seek( time ); else from = time; },
 // The picture lives on while the tune rests.
 still: draw
};
function failed( error ) {
 console.error( error );
 player.streams?.emit( 'band.error', error );
}

// Opens the tune asked for last, and plays it if the band was playing.
async function open() {
 const mine = ++ asked;
 busy = true;
 from = 0;
 try {
  band.player.stop();
  await band.open( band.tunes.find( t => t.title === params.tune || t.id === params.tune )?.id ?? params.tune );
 } catch ( error ) { failed( error ); }
 if ( gone || mine !== asked ) return;
 busy = false;
 if ( sounding ) await transport.play();
}

async function start() {
 if ( places ) places.visible = false;
 // A browser lets a page sound only after a click: the editor's Play is one.
 sounding = params.autoplay && Boolean( navigator.userActivation?.hasBeenActive );
 player.setTransport?.( transport );
 try {
  const { at, module } = await library();
  if ( gone ) return;
  band = module.createBand( THREE, this, { engine: new URL( 'engine/gm.js', at ).href, settings: looks() } );
  seat();
  await open();
  if ( ! gone ) player.streams?.emit( 'band.ready', band );
 } catch ( error ) { failed( error ); }
}
// A sky of dust has no edge.
const edge = this.parent?.getObjectByName( 'Stage edge' );
function draw( delta ) {
 if ( ! band ) return;
 if ( edge ) edge.visible = band.settings.look === 'stage';
 renderer.getDrawingBufferSize( size );
 band.update( delta, camera, size.x, size.y, renderer );
}
function update( event ) { draw( event.delta / 1000 ); }
function setParameters( next ) {
 const changed = next.tune !== undefined && next.tune !== params.tune;
 Object.assign( params, next );
 band?.set( looks() );
 if ( next.places !== undefined ) seat();
 if ( ! changed || ! band ) return;
 if ( ! busy ) sounding = band.player.playing; // a tune that has ended stays ended
 open();
}
function stop() {
 gone = true;
 band?.dispose();
 band = null;
 if ( edge ) edge.visible = true;
 if ( places ) places.visible = marked;
}
