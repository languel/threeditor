# Lighting

Open **File → Examples → Lighting**. Each scene shows the same blue cube, yellow sphere and red cone with a different lighting recipe. Run `node tools/build-lighting-examples.mjs` to rebuild them.

| Example | Recipe |
| --- | --- |
| **Pool of light** | Near-black background, Environment **None**, and one spot light with a wide penumbra. Everything outside the cone falls to black. Change the spot's **Angle** to resize the pool and **Penumbra** to soften its edge. |
| **Soft horizon** | Exponential fog in exactly the background colour dissolves a large floor before its edge. A hemisphere light gives sky fill and a sun casts shadows. Raise the fog density for a closer horizon. |
| **Dark studio stage** | A near-black floor with faint lines fades into fog of the same colour. A hemisphere light adds cool fill, a directional key casts shadows, and a cool rim light from behind separates the shapes from the dark. |
| **Sculpture on a sweep** | A seamless cyclorama curves the floor into the back wall, so there is no corner. The soft key light falls off across the curve, which reads as a gradient behind the subjects. A weak fill and a rim light finish the setup. |

## Matching fog to the background

The fog colour must equal the background colour, or a band shows at the horizon. Tone mapping also matters: the renderer tone-maps fogged surfaces but not a flat background colour. With **AgX**, **ACES** or **Neutral**, the fogged floor ends up a slightly different colour from the sky. The two fog scenes use **Linear** tone mapping at exposure 1, which leaves colours unchanged. **Project → Renderer** holds the tone mapping setting.

Linear fog fades over a narrow strip of screen near the horizon, which can read as a line. Exponential fog has a long, soft tail, so it suits a soft horizon better.
