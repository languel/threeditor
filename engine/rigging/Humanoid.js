import { armatureBones } from './Armature.js';

const prefix = /^(?:mixamorig\d*[:_]?|bip0*\d*[ _]?|character\d*[_:]|def[-_]|j_bip_|.*:)/i;
const plain = name => name.replace( prefix, '' );
const cmu = /^([lr])(?=hipjoint|femur|tibia|foot|toes|clavicle|humerus|radius|wrist|hand|fingers|thumb|shoulder|elbow|knee|ankle|collar|hip|shin|thigh|toe)/;

/** 'l', 'r', or null for a bone on the midline, from the naming styles common tools export. */
export function boneSide( name ) {

	const text = plain( name );
	const match = /^(left|right)/i.exec( text ) ?? /(?:^|[ ._-])(left|right|l|r)(?:$|[ ._-])/i.exec( text ) ??
		/[a-z0-9](Left|Right)(?:$|[ ._\d-])/.exec( text ) ?? /[ ._-](Left|Right)(?=[A-Z])/.exec( text ) ?? cmu.exec( text ) ?? /[a-z]([LR])$/.exec( text ) ?? /^([LR])(?=[A-Z][a-z])/.exec( text );
	return match ? match[ 1 ][ 0 ].toLowerCase() : null;

}

const helper = /twist|roll|(?:^|[^a-z])ik(?:[^a-z]|$)|pole|target|control|ctrl|helper|nub/i;
const tip = /end|leaf|tip|site/i;
const digits = { Thumb: /thumb/i, Index: /index/i, Middle: /middle|mid\d/i, Ring: /ring/i, Little: /pinky|little/i };
const anyDigit = /thumb|index|middle|mid\d|ring|pinky|little|finger|metacarpal/i;

function chainTo( from, to ) {

	const chain = [];
	for ( let bone = to; bone?.isBone; bone = bone.parent ) {

		chain.unshift( bone );
		if ( bone === from ) return chain;

	}
	return null;

}

function commonAncestor( a, b ) {

	const above = new Set();
	for ( let bone = a; bone?.isBone; bone = bone.parent ) above.add( bone );
	for ( let bone = b; bone?.isBone; bone = bone.parent ) if ( above.has( bone ) ) return bone;
	return null;

}

/**
 * Find the parts of a humanoid armature.
 *
 * Returns `{ hips, spine: [], neck: [], head, l: {…}, r: {…} }`. Each side has `clavicle`, `upperArm`,
 * `forearm`, `hand`, `thigh`, `shin`, `foot`, `toe` and `fingers`. Names only locate hands, feet, the head
 * and fingers. The rest comes from the hierarchy, because tools disagree on names: 'LeftLeg' is the shin
 * in Mixamo and the thigh in SOMA. Missing parts are absent. Returns null without two legs and two arms.
 */
export function humanoidParts( rig ) {

	const bones = armatureBones( rig ).filter( bone => ! helper.test( plain( bone.name ) ) );
	const usable = new Set( bones );
	const parts = { spine: [], neck: [], l: { fingers: {} }, r: { fingers: {} } };
	const topmost = ( side, pattern, avoid ) => bones.find( bone => {

		const name = plain( bone.name );
		return boneSide( bone.name ) === side && pattern.test( name ) && ! avoid.test( name );

	} );
	// Up a limb, skipping twist joints, while bones stay on the same side of the body.
	const limb = ( end, side, count ) => {

		const chain = [];
		for ( let bone = end?.parent; bone?.isBone && chain.length < count; bone = bone.parent ) {

			if ( ! usable.has( bone ) ) continue;
			if ( boneSide( bone.name ) !== side ) break;
			chain.push( bone );

		}
		return chain;

	};
	for ( const side of [ 'l', 'r' ] ) {

		const part = parts[ side ];
		const foot = topmost( side, /foot|ankle/i, tip );
		const [ shin, thigh ] = limb( foot, side, 2 );
		const hand = topmost( side, /hand|wrist/i, new RegExp( anyDigit.source + '|' + tip.source, 'i' ) );
		const [ forearm, upperArm, clavicle ] = limb( hand, side, 3 );
		if ( ! thigh || ! upperArm ) return null;
		Object.assign( part, { foot, shin, thigh, hand, forearm, upperArm } );
		if ( clavicle ) part.clavicle = clavicle;
		const toe = foot.children.find( bone => usable.has( bone ) && ! /heel/i.test( bone.name ) && ! tip.test( plain( bone.name ) ) );
		if ( toe ) part.toe = toe;
		for ( const [ digit, pattern ] of Object.entries( digits ) ) {

			const joints = bones.filter( bone => boneSide( bone.name ) === side && pattern.test( plain( bone.name ) ) &&
				! tip.test( plain( bone.name ) ) && chainTo( hand, bone ) );
			if ( joints.length ) part.fingers[ digit ] = joints;

		}

	}
	parts.hips = commonAncestor( parts.l.thigh, parts.r.thigh );
	const chest = commonAncestor( parts.l.upperArm, parts.r.upperArm );
	const torso = parts.hips && chest && chainTo( parts.hips, chest );
	if ( ! torso ) return null;
	parts.spine = torso.slice( 1 ).filter( bone => usable.has( bone ) );
	const head = bones.find( bone => /head/i.test( plain( bone.name ) ) && ! tip.test( plain( bone.name ) ) && ! boneSide( bone.name ) );
	const neck = head && chainTo( chest, head );
	if ( neck ) {

		parts.head = head;
		parts.neck = neck.slice( 1, - 1 ).filter( bone => usable.has( bone ) );

	}
	return parts;

}

// Match two chains of different lengths by how far along each joint sits.
function pairChains( pairs, from, to, kind ) {

	if ( ! from?.length || ! to?.length ) return;
	to.forEach( ( target, i ) => {

		const at = to.length === 1 ? from.length - 1 : Math.round( i * ( from.length - 1 ) / ( to.length - 1 ) );
		pairs.push( { source: from[ at ], target, kind } );

	} );

}

/** Pair the bones of two humanoid armatures: `[ { source, target, kind } ]`, parents before children. */
export function pairHumanoids( sourceRig, targetRig ) {

	const source = humanoidParts( sourceRig ), target = humanoidParts( targetRig );
	for ( const [ parts, rig ] of [ [ source, sourceRig ], [ target, targetRig ] ] ) if ( ! parts ) {

		throw new Error( 'Could not find two arms and two legs in ' + ( rig.name || 'the armature' ) + '. Its bones need left and right names, such as LeftHand or Foot.R.' );

	}
	const pairs = [ { source: source.hips, target: target.hips, kind: 'hips' } ];
	pairChains( pairs, source.spine, target.spine, 'body' );
	pairChains( pairs, source.neck, target.neck, 'body' );
	if ( source.head && target.head ) pairs.push( { source: source.head, target: target.head, kind: 'body' } );
	for ( const side of [ 'l', 'r' ] ) {

		const from = source[ side ], to = target[ side ];
		for ( const [ part, kind ] of [ [ 'clavicle', 'body' ], [ 'upperArm', 'limb' ], [ 'forearm', 'limb' ], [ 'hand', 'limb' ],
			[ 'thigh', 'limb' ], [ 'shin', 'limb' ], [ 'foot', 'body' ], [ 'toe', 'body' ] ] ) {

			if ( from[ part ] && to[ part ] ) pairs.push( { source: from[ part ], target: to[ part ], kind } );

		}
		for ( const digit of Object.keys( digits ) ) {

			const a = from.fingers[ digit ], b = to.fingers[ digit ];
			if ( ! a || ! b ) continue;
			// Some rigs add a bone inside the palm, so line fingers up from the tip.
			const count = Math.min( a.length, b.length );
			for ( let i = count; i > 0; i -- ) pairs.push( { source: a.at( - i ), target: b.at( - i ), kind: 'body' } );

		}

	}
	return pairs;

}
