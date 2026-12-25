// Black 4, the Abstract One, whole: film 26:45 to 28:48.
// Read from single frames of the television film (about 1968-70). Nothing moves but the head, the bell, the club and the
// camera. The camera was read from the size and place of the head, the breast disc and the leg in the picture.
//
//   1605.0  A double exposure: he appears, large, over the tiles where the sphere and the Wire Figure still stand; then
//           they and the floor go, and he is alone.
//   1619.8  The head, near: it turns its red half to us, then its white half, then stands divided again.
//   1650.9  The whole figure. The bell looks at us, looks up, sinks, and is laid before the breast while the club sinks.
//   1670    The camera goes to the bell, into its mouth, and up to the head, where the club stands beside it.
//   1697    The club sinks, the bell comes up before the breast, the camera draws back; the club swings low, across, and up.
//   1708    He stands. Dark.

import { INSIDE } from '../arms.js';

const REST = { L: { ur: 74, us: - 4, fr: 142, fs: 0, hr: 218, hs: 0 }, R: { ur: 46, us: 14, fr: 50, fs: 18, hr: 46, hs: 18 } };
const WIRE = { ur: 62, us: 6, fr: 76, fs: 10, hr: 90, hs: 8, palm: 0 };

export const BLACK_4 = {
	id: 'black-4', title: 'Black 4 · The Abstract One', film: [ 1605, 1728 ], set: [ [ 1605, 'tiles22' ], [ 1619.84, 'halves' ] ],
	camera: [
		{ t: 1605, from: [ 0, 1.88, .2 ], to: [ 0, 1.361, - 3.8 ], fov: 63.9 },
		// Near, a little closer all the time.
		{ t: 1619.84, from: [ .19, 1.71, .92 ], to: [ .19, 1.71, 0 ], fov: 30.5, cut: true },
		{ t: 1624.5, from: [ .19, 1.71, .92 ], to: [ .19, 1.71, 0 ] },
		{ t: 1633, from: [ .19, 1.72, .78 ], to: [ .19, 1.72, 0 ] },
		{ t: 1639, from: [ .2, 1.72, .68 ], to: [ .2, 1.72, 0 ] },
		{ t: 1650.88, from: [ .205, 1.72, .7 ], to: [ .205, 1.72, 0 ] },
		{ t: 1650.92, from: [ .104, 1.064, 4.156 ], to: [ .104, 1.064, 3.156 ], fov: 30.5, cut: true },
		{ t: 1669.6, from: [ .104, 1.054, 4.156 ], to: [ .104, 1.054, 3.156 ] },
		{ t: 1670.4, from: [ .094, 1.116, 3.381 ], to: [ .094, 1.116, 2.381 ] },
		{ t: 1671, from: [ .104, 1.141, 3.067 ], to: [ .104, 1.141, 2.067 ] },
		{ t: 1672, from: [ - .016, 1.116, 2.564 ], to: [ - .016, 1.116, 1.564 ] },
		{ t: 1673, from: [ - .399, .953, 2.576 ], to: [ - .399, .953, 1.576 ] },
		{ t: 1674, from: [ - .408, .949, 2.223 ], to: [ - .408, .949, 1.223 ] },
		{ t: 1675.2, from: [ - .434, .988, 1.982 ], to: [ - .434, .988, .982 ] },
		{ t: 1676.4, from: [ - .496, .987, 1.638 ], to: [ - .496, .987, .638 ] },
		{ t: 1677.6, from: [ - .6, 1.059, 1.321 ], to: [ - .6, 1.059, .321 ] },
		{ t: 1678.8, from: [ - .587, 1.209, 1.118 ], to: [ - .587, 1.209, .118 ] },
		{ t: 1680, from: [ - .701, 1.228, 1.06 ], to: [ - .701, 1.228, .06 ] },
		{ t: 1681.2, from: [ - .689, 1.243, 1.023 ], to: [ - .689, 1.243, .023 ] },
		{ t: 1682.4, from: [ - .582, 1.077, 1.058 ], to: [ - .582, 1.077, .058 ] },
		{ t: 1683.6, from: [ - .287, 1.053, 1.094 ], to: [ - .287, 1.053, .094 ] },
		{ t: 1684.8, from: [ - .067, 1.084, .974 ], to: [ - .067, 1.084, - .026 ] },
		{ t: 1686, from: [ - .079, 1.031, .992 ], to: [ - .079, 1.031, - .008 ] },
		{ t: 1687.2, from: [ .089, .998, 1.208 ], to: [ .089, .998, .208 ] },
		{ t: 1688, from: [ .284, 1.328, 1.224 ], to: [ .284, 1.328, .224 ] },
		{ t: 1689, from: [ .359, 1.665, 1.106 ], to: [ .359, 1.665, .106 ] },
		{ t: 1690, from: [ .348, 1.688, 1.106 ], to: [ .348, 1.688, .106 ] },
		{ t: 1692, from: [ .334, 1.704, 1.106 ], to: [ .334, 1.704, .106 ] },
		{ t: 1694, from: [ .364, 1.703, 1.134 ], to: [ .364, 1.703, .134 ] },
		{ t: 1696, from: [ .37, 1.736, 1.148 ], to: [ .37, 1.736, .148 ] },
		{ t: 1697, from: [ .426, 1.733, 1.348 ], to: [ .426, 1.733, .348 ] },
		{ t: 1698.2, from: [ .443, 1.736, 1.548 ], to: [ .443, 1.736, .548 ] },
		{ t: 1699.2, from: [ .465, 1.652, 1.779 ], to: [ .465, 1.652, .779 ] },
		{ t: 1700.4, from: [ .471, 1.531, 2.181 ], to: [ .471, 1.531, 1.181 ] },
		{ t: 1701.4, from: [ .359, 1.412, 2.518 ], to: [ .359, 1.412, 1.518 ] },
		{ t: 1702.4, from: [ .283, 1.329, 2.728 ], to: [ .283, 1.329, 1.728 ] },
		{ t: 1703.4, from: [ .214, 1.203, 2.975 ], to: [ .214, 1.203, 1.975 ] },
		{ t: 1704.6, from: [ .178, 1.101, 3.217 ], to: [ .178, 1.101, 2.217 ] },
		{ t: 1706, from: [ .156, 1.059, 3.476 ], to: [ .156, 1.059, 2.476 ] },
		{ t: 1707.2, from: [ .118, 1.027, 3.736 ], to: [ .118, 1.027, 2.736 ] },
		{ t: 1708.4, from: [ .108, 1.028, 3.974 ], to: [ .108, 1.028, 2.974 ] },
		{ t: 1710, from: [ .116, 1.025, 4.022 ], to: [ .116, 1.025, 3.022 ] },
		{ t: 1728, from: [ .116, 1.025, 4.022 ], to: [ .116, 1.025, 3.022 ] }
	],
	light: [ [ 1605, 1 ], [ 1726.2, 1 ], [ 1727.6, 0 ] ],
	floor: [ [ 1605, 1 ], [ 1612.6, 1 ], [ 1615, 0 ] ],
	parts: {
		goldkugel1: [
			[ 1605, { x: - 2.03, z: - 4.17, turn: 0, stance: .07, turnout: 24, step: .3, look: 0, arms: INSIDE, seen: 1 } ], [ 1612.6, 1614.6, { seen: 0 }, 'linear' ]
		],
		drahtfigur: [
			[ 1605, { x: 3.16, z: - 6.01, turn: 0, rise: 1, stance: .02, turnout: 14, step: .16, look: 0, arms: WIRE, seen: 1 } ], [ 1612.2, 1614.2, { seen: 0 }, 'linear' ]
		],
		abstrakter: [
			// The white leg is a pointer; the weight stays on the dark one.
			[ 1605, { x: .267, z: - 4, turn: 0, lean: 3, stance: .06, turnout: 34, step: .5, Rfree: 1, Rtr: 29, Rts: 40, Rkr: 25, Rpoint: 58, tilt: 0, look: 0, ...REST, size: 2.286, above: - 1.07, seen: 0 } ],
			[ 1605, 1606.6, { seen: 1 }, 'linear' ],
			[ 1619.83, { x: .267, z: - 4, size: 2.286, above: - 1.07, ...REST } ], [ 1619.836, { x: .12, z: - .1, size: 1, above: 0, stance: .06, L: { ur: 26, us: 0, fr: 24, fs: 0, hr: 24, hs: 0 }, R: { ur: 34, us: 0, fr: 34, fs: 0, hr: 34, hs: 0 } } ],
			// His body turns, and the head with it, so that nothing is wrung at the neck.
			[ 1624.4, 1629.4, { turn: - 60 } ], [ 1632.4, 1636.2, { turn: 0 } ], [ 1636.2, 1640.4, { turn: 74 } ], [ 1642.6, 1647.4, { turn: 0 } ],
			[ 1650.9, { L: { ur: 26, us: 0, fr: 24, fs: 0, hr: 24, hs: 0 }, R: { ur: 34, us: 0, fr: 34, fs: 0, hr: 34, hs: 0 } } ], [ 1650.912, { ...REST } ],

			[ 1655.6, 1657.4, { R: { ur: 48, us: 5, fr: 66, fs: 42, hr: 84, hs: 69 } } ], [ 1657.4, 1658.6, { R: { ur: 49, us: 4, fr: 75, fs: 52, hr: 97, hs: 75 } } ], [ 1658.6, 1660.2, { R: { ur: 48, us: - 10, fr: 92, fs: 59, hr: 118, hs: 36 } } ], [ 1660.2, 1661.8, { R: { ur: 56, us: - 2, fr: 80, fs: 31, hr: 93, hs: 14 } } ], [ 1661.8, 1664.2, { R: REST.R } ],
			[ 1664.8, 1666, { R: { ur: 38, us: - 4, fr: 58, fs: 70, hr: 69, hs: 87 } } ], [ 1666, 1667.2, { R: { ur: 25, us: 61, fr: 34, fs: 85, hr: 87, hs: 96 } } ], [ 1667.2, 1668.4, { R: { ur: 21, us: 21, fr: 74, fs: 119, hr: 91, hs: 97 } } ], [ 1668.4, 1669.4, { R: { ur: 19, us: 52, fr: 95, fs: 129, hr: 102, hs: 108 } } ],
			[ 1665.8, 1668, { L: { ur: 58, us: 4, fr: 98, fs: 0, hr: 184, hs: 0 } } ],
			[ 1670, 1671.4, { R: { ur: 38, us: - 4, fr: 58, fs: 70, hr: 69, hs: 87 } } ], [ 1671.4, 1673.6, { R: REST.R } ],
			// The bell, near.
			[ 1677, 1678.8, { R: { ur: 56, us: - 2, fr: 80, fs: 31, hr: 93, hs: 14 } } ], [ 1679, 1680.4, { R: { fr: 84, fs: 6, hr: 92, hs: - 4 } } ], [ 1680.4, 1682.6, { R: REST.R } ],
			[ 1682.6, 1683.6, { R: { ur: 38, us: - 4, fr: 58, fs: 70, hr: 69, hs: 87 } } ], [ 1683.6, 1684.8, { R: { ur: 32, us: - 8, fr: 79, fs: 109, hr: 87, hs: 93 } } ], [ 1685, 1686, { R: { ur: 36, us: 0, fr: 61, fs: 81, hr: 86, hs: 101 } } ], [ 1686, 1687.4, { R: { ur: 25, us: 61, fr: 34, fs: 85, hr: 87, hs: 96 } } ], [ 1688.6, 1691, { R: REST.R } ],
			// The club goes up again, and later slowly down.
			[ 1684.6, 1687.6, { L: { ur: 74, us: - 4, fr: 142, fs: 0, hr: 208, hs: 0 } } ],
			[ 1692, 1697, { L: { ur: 60, us: 2, fr: 100, fs: 2, hr: 182, hs: 0 } } ],
			[ 1697, 1700.4, { L: { ur: 50, us: 6, fr: 74, fs: 6, hr: 158, hs: 0 } } ],
			// The bell before the breast, up to the chin and down again.
			[ 1696, 1698, { R: { ur: 25, us: 61, fr: 34, fs: 85, hr: 87, hs: 96 } } ], [ 1698, 1699, { R: { ur: 19, us: 52, fr: 95, fs: 129, hr: 102, hs: 108 } } ], [ 1699, 1700.1, { R: { ur: 27, us: 54, fr: 116, fs: 133, hr: 120, hs: 121 } } ], [ 1700.1, 1701.2, { R: { ur: 21, us: 50, fr: 98, fs: 129, hr: 105, hs: 111 } } ], [ 1701.2, 1702.2, { R: { ur: 21, us: 21, fr: 74, fs: 119, hr: 91, hs: 97 } } ], [ 1702.2, 1703.2, { R: { ur: 38, us: - 4, fr: 58, fs: 70, hr: 69, hs: 87 } } ], [ 1703.2, 1704.6, { R: REST.R } ],
			// The club: low, to the front, across, and up.
			[ 1700.4, 1702, { L: { ur: 38, us: 10, fr: 54, fs: 20, hr: 150, hs: 10 } } ],
			[ 1702, 1703, { L: { ur: 40, us: 26, fr: 58, fs: 44, hr: 112, hs: 96 } } ],
			[ 1703, 1704, { L: { ur: 46, us: 24, fr: 74, fs: 112, hr: 84, hs: 170 } } ],
			[ 1704, 1705, { L: { ur: 60, us: 22, fr: 92, fs: 112, hr: 92, hs: 176 } } ],
			[ 1705, 1706, { L: { ur: 74, us: 16, fr: 118, fs: 100, hr: 108, hs: 170 } } ],
			[ 1706.006, { L: { ur: 74, us: 16, fr: 118, fs: 100, hr: 252, hs: - 10 } } ],
			[ 1706, 1707.8, { L: { ur: 74, us: - 4, fr: 142, fs: 0, hr: 218, hs: 0 } } ]
		]
	}
};
