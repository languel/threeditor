# Triadic Ballet: what we know, and how we know it

[How to run and edit the reel](README.md)

This dossier goes with a digital reconstruction made for a residency proposal. It keeps four things apart:

| Mark | Meaning |
| --- | --- |
| **Documented** | A source says or shows it. The source is linked. |
| **Seen** | We read it off the television film (about 1968–70), which is itself a reconstruction. |
| **Inferred** | We concluded it. It may be wrong. |
| **Invented** | We made it up because nothing told us. |

A dagger (†) means that we saw the source only as a search extract and it should be opened by hand. Most web pages were read through a summarising tool, so check the wording before quoting. We have not read the two key books: Dirk Scheper, *Oskar Schlemmer: Das Triadische Ballett und die Bauhausbühne* (1988), and Frank-Manuel Peter, *Oskar Schlemmer und der Tanz* (Wienand, 2023).

## The short version

- **The reel reconstructs the film, not the 1922 evening.** The film is the only complete moving record we have, and Schlemmer did not make it. Its movement is a later work by Margarete Hasting, Franz Schömbs and Georg Verden. We found no document that ties any of its steps to Schlemmer.
- **Schlemmer's steps are mostly lost.** What is described as surviving is floor paths: lines, diagonals, spirals.
- **The costumes are the best documented part.** Even so, some of the "originals" in Stuttgart are probably Schlemmer's own rebuilds from the 1920s.
- **The order of the dances changed.** The Abstract One opened the black row in 1922, and closes the ballet in the plans of 1925 and 1926 and in the film.
- **Albert Burger and Elsa Hötzel belong in the credits.** Recent scholarship is reported to treat them as the actual originators of the ballet.
- **The film's choreography is in copyright.** Our timings and moves follow it. That needs permission before anything is shown in public.

## 1. The film we worked from

| Fact | Mark |
| --- | --- |
| 30:23 long, 632 × 480 at 25 pictures a second in our copy | Seen |
| Credits: "ein film in drei teilen nach den tänzen von oskar schlemmer". Book and choreography Margarete Hasting, Franz Schömbs, Georg Verden; rehearsal Hannes Winkler; costumes reconstructed by Margit Bárdy; artistic advice Ludwig Grote, Xanti Schawinsky, Tut Schlemmer; danced by Edith Demharter, Ralph Smolik, Hannes Winkler; music Erich Ferstl; camera Kurt Gewissen; editing Johannes Nikel; Bavaria Atelier for Südfunk Stuttgart, with Inter Nationes and Belgian radio and television | Documented (end credits) |
| Date: about 1968–70. Catalogues differ: 1968 in [NYPL](https://discovery.nypl.org/research/research-catalog/bib/b12175704)† and [SeeingDance](https://www.seeingdance.com/the-triadic-ballet-220928/), 1970 in [Indiana University](https://iucat.iu.edu/iupuc/16231451) and [filmportal](https://www.filmportal.de/en/print/1570025)† | Conflicting |

The broadcaster's archive (today SWR) could settle the date.

## 2. The dances

The order and the composers of 1922 come from the [printed programme](https://commons.wikimedia.org/wiki/File:Das_Triadische_Ballett,_Programmzettel_1922.jpg) (30 September 1922). It names no costumes. We matched the names from [Theater Fuchs' list](https://theaterfuchs.de/triadic-ballet/), which is inference. Tempo is measured from the film's sound, in beats a minute; "none" means that we found no steady beat.

| Film | Dance (seen) | Dancers | Tempo | In 1922 | Reel |
| --- | --- | --- | --- | --- | --- |
| **Yellow** | | | | | |
| 0:36–2:25 | 1 Round Skirt, in a yellow corridor | woman | 123 | 1, Tarenghi | 0:50–1:09, and whole |
| 2:25–4:17 | 2 Round Skirt and Diver, in a corner with a pale disc | woman, man | 121.5 | 2, Bossi | 2:25–2:44, and whole |
| 4:17–6:19 | 3 Cylinder Man and a woman in a pink ball skirt | woman, man | 122 | 3, Bossi | 4:38–4:45, and whole |
| 6:19–8:24 | 4 Ball Hands | man | about 122, weak | 4, Bossi | 6:31–6:41, and whole |
| 8:24–10:00 | 5 Padded dancer in many colours, in a black cage | man | 125 | 5, Debussy | 8:35–8:45, and whole |
| **Rose** | | | | | |
| 10:04–11:24 | 6 Dancer in White, tilted pleated disc | woman | 124.5 | 6, Haydn | 10:21–10:29, and whole |
| 11:24–14:42 | 7 Duet in pale green | woman, man | 111 | 7, Mozart | 11:45–11:54, and whole |
| 14:42–18:30 | 8 Clubs, ball dress and cymbals, on steps | all three | 120.5 | 8, Mozart | 15:56–16:09, and whole |
| **Black** | | | | | |
| 18:37–19:56 | 9 Spiral, walking a drawn spiral | woman | none | **10**, Paradies | 19:00–19:14, and whole |
| 19:56–22:54 | 10 Disc Dancers | two men | about 77, weak | **11**, Galuppi | 20:29–20:40, and whole |
| 22:55–26:45 | 11 Wire Figure and two Golden Spheres, on a tiled round floor | all three | 118 | **12**, Handel | 24:46–25:02, and whole |
| 26:45–28:48 | 12 The Abstract One | man | none | **9**, Haydn | 27:36–27:54, and whole |

The film's order is that of the [1925 line plan](https://commons.wikimedia.org/wiki/File:Oskar_Schlemmer_Triadisches_Ballett_100.jpg) and [Harvard's coloured plan of 1926](https://harvardartmuseums.org/art/304377) (documented).

Two open questions about the count and the colours:

- **18 or 19 costumes.** Schlemmer's text says 18. [Seibt](https://anwesenheitsnotizen.wordpress.com/heft-5-winter-2013/anna-seibt-der-mensch-im-klangraum-eine-betrachtung-zu-oskar-schlemmers-kostumballett-das-triadische-ballett-und-dessen-neufassung-durch-gerhard-bohner/) counts 19 designs, one of them never made.
- **Rose or white.** The programme says "Rosa". Harvard's plan shows the middle row on a pale ground.

## 3. The costumes in the reel

The film's costumes are Margit Bárdy's reconstructions, seen in moving, soft, faded pictures. Every measurement in `lib/costumes.js` is an estimate from those pictures against a dancer whose height we assumed (woman 1.68 m, men 1.72–1.78 m). None was taken from an object. The Round Skirt is measured from the film's one near view of her (1:43–1:50), taking the pupils to be 62 mm apart, which is an average and not her own measure.

| Costume | Documented | Seen in the film | Inferred or invented |
| --- | --- | --- | --- |
| Round Skirt | Pale banded skirt on the 1926 plan. Rebuilt by Schlemmer | Bell of rings from full blue to white with thin lines and an orange hem; hard light-blue bodice with a round breastplate on a white yoke; blue hat with a thick yellow roll; white stuffed sleeves, closed mittens; mauve pointe shoes with ribbons; white face, a little green in the film's colour | How the skirt tips and swings; her height (1.75 m); the back of the bodice; the exact blues, since the film's colours have shifted |
| Diver | [Papier-mâché, fabric, celluloid; 190 cm, Ø 90](https://www.staatsgalerie.de/de/sammlung-digital/triadische-ballett-taucher)†. Reported as one Schlemmer kept, so probably an original | Round helmet with portholes, orange cords, banded legs, tiny steps | Number of cords (58, from their thickness and spacing in the film's near view), their swing. Ours stands about 1.97 m, the height that fits the film's picture; the museum gives 190 cm |
| Cylinder Man | Nothing beyond the name "Tänzer eins" in Theater Fuchs' list, which we matched to him (inferred) | Blue shining tube round the chest with thin dark lines down it, a little flat; white collar and skirt like lampshades, oval: from the side little more than half as wide as from the front; stiff ochre trousers, red cap with a dotted ball | How the tube is held |
| Ball Skirt, pink | The same: "Tänzerin eins" (inferred). Not to be confused with the "Kugelrock" of dance 8, which we call Ball Dress | Pink ball for a skirt, white bodice with five red domes, small dark hat with a tail | What the ball is made of |
| Ball Hands | One red and one blue sphere on the 1926 plan. Only the head mask is reported to survive | Long silver mask laced down both sides, speckled round chest, orange belt, white conical legs, three small balls growing out of each great one | The scale: a ball is .44 m across if the dancer is of ordinary height. The arms inside the sleeves and balls |
| Patchwork Dancer, called "Debussy" after the composer | On both plans. **The 1926 plan shows it in red, white and blue**, not in the film's colours | Padded limbs sewn from orange, cream, olive, wine and lilac pieces, lobed cap in two colours | The run of the seams; the colours of the back |
| Dancer in White | Listed as "Tänzerin in Weiß" with a fan skirt. One of those Schlemmer is said to have rebuilt. **His coloured plan of 1926** (Harvard Art Museums, BR50.428) shows her as a flower: long petals in red, yellow, orange and cream over a pleated disc, the same petals as a crown, bare arms, ochre slippers. Ours follows that drawing | In the film she is simpler: a pale green disc, an orange bodice with dark lines, short pins in the hair. From the film we took how the disc stands (63°, from how round it looks) and how it is worn | The petals behind her (the plan shows only the front) and that none stands where the disc comes through at the sides; 54 pleats; the corset under the petals; how the disc lifts before a raised leg |
| Woman and man of the duet, pale green | Theater Fuchs' list gives this dance a woman and a man **in white** | Fan of stiff folds for a skirt, folded bonnet; padded suit in pale green and grey, helmet curled like a snail, black goggles | The seams of the suit; the number of folds. The green may be the film's own idea, or its colour |
| Clubs (Turkish dancer) | [Padded laminated fabric; 194 × 142 × 56](https://www.staatsgalerie.de/de/sammlung-digital/triadische-ballett-taenzer-tuerkisch)† for one of the two. Which one we did not establish | Striped padded limbs, tall white cap, clubs | Order of the stripes |
| Cymbals (Turkish dancer) | On both plans | Cymbals, dark ring at the hips, coiled cap | Cap details, the back |
| Ball Dress | Red bodice and balls of many colours on the 1926 plan. The object is presumed destroyed | Rows of balls, red bodice | Colour order of the balls |
| Spiral | [Velvet, leather, aluminium foil, celluloid; 191.5 × 118.5 × 104.5](https://www.staatsgalerie.de/de/sammlung-digital/triadische-ballett-spirale)†. Probably a rebuild | Blue strip with a white edge, winding three times round a black cone; black leotard. Ring heights and widths measured from the film (1.14 m across; the museum's figurine is 1.19 m) | The curve of the spiral out of view |
| Disc Dancers | One blue and orange, one orange and violet on the 1926 plan | Upright disc round the body, helmet, mask | Thickness, how the disc is carried |
| Wire Figure | [Nickel wire, metal; 205 × 155 × 120](https://www.staatsgalerie.de/de/sammlung-digital/triadische-ballett-drahtfigur)†. Probably a rebuild | Hoops at the waist and head, white egg mask, white buttons | The number of hoops; how they yield to the arms |
| Golden Spheres | One is in the [gallery photograph](https://commons.wikimedia.org/wiki/File:Triadisches_Ballett_by_Oskar_Schlemmer_-_Staatsgalerie_-_Stuttgart_-_Germany_2017.jpg) | Golden ball for a trunk, arms held inside it, brim with cords, tall hat | 44 cords, small dark balls at thighs and knees; that the hands come out in frills where the ball is widest, which is how we read the plan |
| The Abstract One | Black, white and red with a metallic disc on the 1926 plan. In the gallery photograph | Split head with a metal band, silver chest, one great white leg with red buttons, bell with dagger, a padded club with a second one standing in the hand | The back; the black dots' order |

The middle column describes the film. Where ours follows the plan of 1926 instead, [section 5](#5-where-the-reel-differs-from-the-film) says so.

The bodies underneath, the joint limits each costume imposes, and all surface finishes are inferred.

**Where they come from and what survives.** Schlemmer made them with his brother Carl, called Casca. He describes [padded cloth and stiff papier-mâché](https://www.bauhaus-bookshelf.org/bauhaus-book-4-oskar-schlemmer-theater-at-the-bauhaus-pdf-1926.html) with coloured or metallic coating (documented). [Theater Fuchs](https://theaterfuchs.de/ueber-die-figuren-des-triadischen-balletts/) reports that six costumes stayed with Schlemmer when they were divided in 1923 and that he rebuilt six more. The Burgers' share is reported [destroyed in 1944](https://www.seeingdance.com/the-triadic-ballet-220928/). Seven costumes and two head masks are in Stuttgart. The museum sizes do not say whether stands are included.

## 4. Stage, light and movement

| Element | Mark | Notes |
| --- | --- | --- |
| Rows of lemon yellow, rose and black | Documented | Coloured hangings were the only set in 1922, according to Seibt |
| Corridor, corner with disc, ruled floor, black cage, white hoop, hanging cords, steps, drawn spiral, tiled round floor | Seen | Built for the film. Measured from its perspective: the corridor really does narrow, from 7.3 m at the camera to about 2 m at the end |
| Stage size and light of 1922 | Not found | Ours follow the film |
| Floor paths, timing, turns, arms and heads | Seen | Read by eye from still frames of the film, then written as notation, to about a tenth of a second for gestures. No motion capture. In Black 1 the camera and the walk were solved from the drawn line itself, frame by frame: she winds outwards from the middle. That shot fixes the lens only roughly, so the camera's distance there is inferred |
| Which foot steps when | Partly seen | Feet are small or hidden in many shots. Where we could not see them the engine places the steps, which is inference |
| Depth on the stage | Inferred | One camera, so distance from it is an estimate |
| Yellow 1, whole | Seen | Thirteen turns, all to her right, timed three to the second. She slows when her face or her back is to us, and we kept that |
| Yellow 2, whole | Seen | Her places on the floor come from her feet, his from his feet, in a room solved from the disc in every shot. While she passes behind him (about 3:46–3:48) she is hidden, and her steps there are inferred |
| The room of Yellow 2 | Inferred from the film | Two walls at a right angle and a ceiling that comes down towards the corner. All sizes hang on one assumption, the height of the dancers: disc 2.4 m across, camera 1.58 m high |
| Yellow 3, whole | Seen | The camera was solved from the net on the floor in every shot from 4:37 on, to within about a pixel, and the places from the feet on it. Four near shots before that (4:17–4:37) show no floor: their camera is estimated, and in 4:22–4:26 nothing but her skirt fills the picture. Where one dancer hides the other (about 5:28 and 5:31) the hidden one's steps are inferred. Where the two pass close, we moved them up to about 15 cm farther apart than measured, so that the costumes do not touch |
| Yellow 4, whole | Seen | The balls are all of one size, so the size of a ball in the picture gives its distance. The places of balls and mask were read from single frames in all nine views, and the last walk is his own: the camera stands still, turns and rises while he goes backwards into the corner. Not seen, so inferred: the feet whenever the picture ends above them (7:04–7:21, 7:34–8:10), how much of the turning from side to side (7:53–8:03) is hips and how much waist, and that his chest turns with a ball that goes before him (8:04–8:18) |
| Yellow 5, whole | Seen | Position, height of the jumps and depth of the knees were measured frame by frame against the plain yellow. The cage is a cube, and its place was solved from its wires in every view: behind him, to the right, to the left, far off, and hung between him and the camera. Its size, 2.02 m, is inferred from the dancer's height. Inferred: the distance of the camera in the very near shot (8:59–9:02), where the feet are out of the picture; the feet where a wire hides them; and the small crossing steps on his way back (9:26–9:36), which we made simpler than they are. His forearms turn in their sleeves and ours do not, so with his hands at his hips other panels of the forearm show than in the film |
| Rose 1, whole | Seen | One camera that never moves. The empty stage was taken away from every other frame, and what remained gave her place on the floor. A check: worked out that way she is 1.71 m tall flat on her feet and 1.85 m on her toes wherever she stands, near or far. She goes through the hoop four times, the last time backwards, and twice round the outside of it to the back. Inferred: the single small steps on the toes, which are too quick and too close together to read one by one, and her legs where the skirt hides them |
| Rose 2, whole | Seen | One camera that never moves and twice looks closer through a longer lens. Places read from feet and heads after taking the empty stage away. Inferred: her legs under the skirt, and small steps between two readings. The two are kept a little farther apart than measured where their costumes would touch |
| Rose 3, whole | Seen | Read two frames a second, with places from the feet, so a gesture can be up to about a quarter of a second off. Inferred: the steps of whoever is hidden when the three wind through each other |
| Black 1, whole | Seen | Camera and path solved from the drawn line, to about a pixel. She turns to her right about once in three seconds. Inferred: her feet under the skirt, and the camera of the near shots at the start |
| Black 2, whole | Seen | Places from single frames, arms from frames less than a second apart. The steps and the ramp to the left were measured from their white edges: each step .14 m high and .37 m deep, the ramp rising .13 for each metre. Inferred: the cameras of the near shots, and the legs, which are black on black |
| Black 3, whole | Seen | One wide lens (about 64 degrees high) and an eye .9 to 1.9 m above the floor explain every shot. A tile is .69 m if the dancers are of ordinary height. The floor of the film is not quite flat, so we took the camera from the figures and not from the tiles. She turns once in about 3.7 seconds. Inferred: single steps on the toes; the turn of the tiles, which differs from shot to shot. The spheres are kept a little farther apart than measured at two crossings |
| Black 4, whole | Seen | Nothing moves but head, bell, club and camera. The double exposure at the start is made as in the film: he stands, more than twice as large, over the last picture of Black 3. The camera was read from the size and place of head, breast, leg and bell. **Changed:** in the near view (27:00–27:31) the film turns a head on a stand. Ours is on a dancer, so the whole body turns with it, out of the light |
| The room of Yellow 4 | Seen; its size inferred | One square corner. Its edges and the dancer were solved together: the corner is about 1.5 m high and the ceiling rises from it by .46 for each metre. Two lenses fit: a long one from the front (about 24 degrees high) and a short one for the two views from the side (about 59) |
| The net of Yellow 3 | Seen; its size inferred | Six squares by five. A square is .80 m if the dancers are of ordinary height. The lens follows from the net: about 48 degrees high, and 62 in the last shot. The film's slight tilt of the camera, under a degree, is left out |
| How the Diver's cords fly | Seen, by an invented rule | They stand out while he turns and when he sinks from his toes, as in the film. How far is set by eye |
| How the Diver's head comes up at the end of Yellow 1 | Inferred | It enters from below, very near. The film may lay two pictures over each other. We bend the dancer's knees, and show a version of the head drawn for that one view |
| Movement of cloth, cords and wire | Invented | Simple swinging that follows the dancer |

What sources say about Schlemmer's movement: a floor geometry of circle, straight line and diagonal (Seibt); path sketches that were ["practically only lines, diagonals and spirals"](https://www.operundtanz.de/archiv/2014/03/hintergrund-triadisches-ballett.shtml) (Colleen Scott, our translation).

**Documents worth requesting**

1. [Deutsches Tanzarchiv Köln, Bestand 115](https://www.deutsches-tanzarchiv.de/archiv/katalog/ihr-suchergebnis/14): Schlemmer's draft of the sequence of music and dances, about 1922.
2. [Bauhaus-Archiv, production book for Hermann Scherchen](https://www.bauhaus.de/de/sammlung/highlights/214_buehne/379)†, 1927: the nearest thing we found to a source for movement.
3. [Fürstenberg archive, Donaueschingen](https://haus-fuerstenberg.com/wp-content/uploads/2026/01/FFA_Donaueschingen_Findbuch_Donaueschinger-Musiktage.pdf): 28 leaves on the 1926 performance and 11 photographs.
4. Staatsgalerie Stuttgart: records of all seven costumes, and which of them are rebuilds.

## 5. Where the reel differs from the film

- The highlights show each of the twelve dances for 7 to 19 seconds. All twelve are also there whole, from 0:36 to 28:48 of the film without its titles.
- All nineteen costumes we count in the film (seventeen designs, two of them worn by a pair).
- In Yellow 5 the dancer jumps from place to place, and once from back to front in the middle of a turn. That is the film's own editing, not a fault of ours.
- The six costumes of dances 3, 5, 6 and 7 are only as good as one soft film allows: we found no museum picture of any of them.
- Skin, cloth and paint are cleaner and more even than on film. There is no grain, fading or lens softness.
- **All dancers have whole bodies**, made from a statistical body model and nobody's likeness. Every costume has a face of its own, thrown by dice, although in 1922 three dancers wore them all. Faces are painted as Schlemmer draws them on the 1926 plan: white (ochre for the Cylinder Man and the Golden Spheres, silver for the Disc Dancers), thin straight brows, one running on into the line of the nose, a small mouth.
- **The costumes follow Schlemmer's coloured plan of 1926** (Harvard Art Museums, BR50.428) wherever it differs from the film, and the movement follows the film. Two costumes are the exception: the Round Skirt and the Diver keep the film's form. From the plan, and not in the film:
  - Cylinder Man: ochre head with a red ball, orange trousers. Ball Skirt: cream instead of pink, cap with a bow, ribbon at the neck.
  - Ball Hands: matt grey mask with outlined eyes, dark and rust-coloured dots. On the plan the small balls stand above the great ones; ours keep the film's place.
  - Patchwork Dancer: red, white and blue, a heart for a breast, a jester's cap with two horns, yellow hands.
  - The duet: a bodice of scales, a headdress like a star and a skirt of long pointed folds for her; a wrapped suit, a snail-shell turban and discs over the ears for him. The plan leaves both nearly uncoloured. The pale green is the film's.
  - Clubs and Cymbals: rings in blue, red, yellow, orange and cream; a flat black hat stacked with rings.
  - Spiral: short sleeves, striped cuffs, light rings. Wire Figure: a painted face instead of an egg mask. Golden Spheres: white collar, pale dome under the ball, brown balls at the ears, hands in frills at the sides of the ball.
  - The Abstract One: a silver disc with a spiral on the breast, where the film has a silver half-ball; black dots on the white leg; a blue and white bell; the club in the hand brown instead of silver.
  - The Disk Dancers: beaten silver masks and padded black trunks, with the disks cut as in the film.
- **The Round Skirt follows the film, not the plan.** The plan gives her a grey bodice, bare arms, cream, ochre and rose rings and a blue cap with an orange brim and a red ball. Those colours sink into the yellow; the film's light blue and white stand against it.
- Hidden or unclear on the plan, so invented: all backs, the order of most stripes and panels, hair under the small hats, and how a flat drawing turns into a form.
- Her breath, the moment by which hand follows arm, the eyes that go ahead of the head and the weight that moves over the standing leg are ours. The film is too soft to read them from (invented).
- The gold shines as in the film's near views. In the far views the film's gold is duller.
- The light in Yellow 1 and Yellow 2 is shaped more than in the film: one lamp leads, and shade gathers in the corners. The film lights its rooms almost evenly (our choice).
- On pointe, foot and instep share the bend, the shoe stands on its flat tip, and the leg runs into the foot in one line. The amount (62 degrees at the ankle, 18 in the instep) is our estimate.
- The duet's figures are approximations. So is which foot the Round Skirt steps on in her turns.
- Hands are simple. Fingers do not move separately; the Dancer in White holds hers in one soft shape.
- The sound is a placeholder.

## 6. Music

The film uses a score by Erich Ferstl. It is in copyright and **is not in this project**. The reel plays percussion made by the browser at the tempo we measured. It is labelled "Placeholder beat" and is invented.

| Option | What it means |
| --- | --- |
| **The piano programme of 1922** | Closest to the premiere. The pieces ([Theater Fuchs](https://theaterfuchs.de/musik-triadisches-ballett/)): Tarenghi *Sérénade burlesque*; Bossi *Pantomima*, *Caresses*, *Scherzino*; Debussy *Minstrels*; a Haydn finale; a Mozart minuet in E flat and *Alla turca*; a Haydn slow movement; a Paradies toccata; a Galuppi movement; Handel's Passacaille in G minor. All composers died more than 70 years ago (Tarenghi last, in 1938), so the works should be free where the term is life plus 70. Recordings and modern editions are not. Some identifications are uncertain. The dances would need new timing |
| **Hindemith's music for mechanical organ, 1926** | Historically important. Sources disagree about how much survives. Protected in the EU through 2033 |
| **License Ferstl's score** | Fits this timing exactly. We found no publisher; ask SWR |
| **Commission new music** | Free choice. The measured tempos are in the table above |

## 7. Rights

This is not legal advice.

| Material | What we found | Next step |
| --- | --- | --- |
| Schlemmer's designs | He died in 1943, so protection in the EU ended with 2013. A German court [relied on this in 2014](https://avantcore.de/verfuegungsantrag-des-erben-von-oskar-schlemmer-abgewiesen) when it refused to stop an exhibition of replicas (LG Dessau-Roßlau, 4 O 792/13) | US status of works first published late: **lawyer** |
| Choreography of 1922 | Burger lived until 1970. If he counts as co-author, protection could run through 2040 (inferred) | **Lawyer** |
| **The film and its choreography** | Protected. Our timing, paths and gestures follow it closely, though no picture or sound of it is in this project | **Permission needed before public use.** Ask SWR and Bavaria first, then the heirs of the three choreographers |
| Bárdy's costume reconstructions | Where they differ from Schlemmer they may have rights of their own (inferred) | **Lawyer**, or rebuild from the museum objects |
| Photographs | Karl Grill's are possibly protected through 2036 | Do not reproduce without checking |
| Name | [Trademark listings](https://trademark.justia.com/owners/c-raman-schlemmer-3185848)† exist for "Oskar Schlemmer" and "Bauhausbühne", and [one](https://trademark.justia.com/791/53/das-triadische-79153492.html)† for "Das Triadische Ballett" (games and toys) | Check status before using the title on a product |
| Estate | C. Raman Schlemmer is [reported](https://www.skwschwarz.de/en/news/vergleich-nachlass-witwe-oskar-schlemmer) as sole successor to Tut Schlemmer | A courtesy letter is advisable, even where no permission is needed |

Nobody has been contacted.

## 8. Decisions to make

1. **Which ballet?** The film, the evening of 1922, or Schlemmer's plan of 1925–26. The order, the music and the freedom to publish all follow from this.
2. **Whose movement?** Clear the film's choreography, or make new movement from the documented floor paths and the limits of the costumes. The second is freer in law and arguably closer to Schlemmer.
3. **Which music?** See section 6.
