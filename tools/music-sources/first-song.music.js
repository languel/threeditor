// Every line in song() below is a track, and every track moves one object.
// Change something while it plays: it takes over at the next bar.
import { note, song, sound } from "walzerjs";

const kick = sound("kick*4").gain(0.8);
const snare = sound("~ snare ~ [snare | snare ~ ~ snare]").gain(0.45).room(0.1);
const hats = sound("[~ hh]*4").gain(0.25);

const bass = note("<c2 c2 ab1 bb1>*8").sound("sawtooth")
  .lpf(500).gain(0.45);

const melody = note("<[c5 eb5 g5 eb5] [~ g5 bb5 c6] [ab5 g5 eb5 c5] [d5 ~ f5 bb4]>")
  .sound("pluck").room(0.4).gain(0.5);

export default song({ title: "First song", bpm: 112, bars: 4 }, {
  kick,
  snare,
  hats,
  bass,
  melody,
});
