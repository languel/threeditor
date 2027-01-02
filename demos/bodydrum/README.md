# Body drum (proof of concept)

A first JS study after the user's 2011 Max/MSP skeleton/OSC patch, intended for the same scene runtime as AirStrings and iz. No recovered motion, recordings, third-party music, or credentials bundled. The original patch is an archival reference, not an existing performance reconstruction.

## First run
1. In threeditor, select an object (a plain empty or small sphere is enough), Add Component → Add Script.
2. Paste `bodydrum.editor.js`.
3. Enable the Pose tracker in Streams (webcam or a user-authorized local film), then Play.
4. Move a hand toward either hip and withdraw. The near-zone crossing triggers a Dzhambore tapan or tarabuka; approach speed drives strike intensity. No strike on held contact or initial pose. Adjust radius and minimum approach to the performer. Each event also publishes on `bodydrum.hit`.
5. Stop disposes the synth/audio context. No audio before Play. Use two channels, not a whole band. The existing engine import uses the owner's published Dzhambore build; a local mirrored build can be substituted in Engine files.

The `depth` input is an explicit alternative, not an ONI decoder: a future depth/iz adapter emits `bodydrum.pose` with `{points: 33 MediaPipe-indexed landmarks in metres {x,y,z,visibility}, time: source timestamp in seconds}`. A missing or stale sample clears the gesture state. The pose input is geometric, not tied to one sensor's coordinate axes. Foot triggering and continuous controls are intentionally not in the first version, because reliable ground contact and unit conventions differ across webcam and measured depth. 

## Archival interpretation

`bodydrum.maxpat` accepts OSC `/joint` from OSceleton on configurable UDP port 7110. It routes hips, hands, feet and other joints; four `p xva` blocks derive motion magnitudes and their changes from successive samples. Its analysis patch sends MIDI note/velocity/channel and duration values, with hip-to-limb separation also calculated. The mixed normalized image X,Y and metric-ish Z and per-sample differences should not be copied as metric units or time derivatives. It is an event mapper over skeletal motion recovered by the Kinect/NITE system, not an audio transcription.

Our first port keeps the key idea (the body controls its own instrument) and deliberately starts with just two body-relative strike zones and time-normalized approach speed, hysteresis/withdrawal, and missing-data handling. It is not claiming exact original Max trigger semantics. A second comparison should implement motion-accent/deceleration triggering, then feet with a separately validated floor plane. A continuous instrument mode can reuse AirStrings gesture gates for pluck and damping, and Dzhambore's physical-model controllers. For iz, keep the exact same event mapper and feed source timestamps from a video-estimated or authored pose sequence. Record the motion/trigger stream for replay, without baking a synthetic performance into archival footage.

## Verification

`node test.mjs` checks one hit, held contact, dropout/reacquisition, rearm, whole-body translation and a seek discontinuity; no audio or camera tested by this test. Editor host integration and matching physical instruments still need a live test with user permission for the webcam. No commits or deployment were made.
