// Turns a Timeline target into the expression a driver uses to read it, so a
// copied or dragged parameter becomes readable text such as
// op('Cube').position.x, as TouchDesigner's references read op('geo1').par.tx.

const identifier = /^[A-Za-z_$][\w$]*$/;
// Single quotes, as TouchDesigner users write op('geo1').
const quote = text => "'" + String( text ).replace( /[\\']/g, '\\$&' ).replace( /\n/g, '\\n' ) + "'";
const member = key => identifier.test( key ) ? '.' + key : '[' + JSON.stringify( key ) + ']';

// The object's name when no other object shares it, else its uuid.
export function objectReference( scene, object ) {

	if ( object === scene ) return 'scene';
	let count = 0;
	if ( object.name ) scene.traverse( other => { if ( other.name === object.name ) count ++; } );
	return 'op(' + quote( count === 1 ? object.name : object.uuid ) + ')';

}

function propertyPath( target, object ) {

	const { kind, property } = target;
	const axis = Number.isInteger( target.component ) ? '.' + ( 'xyzw'[ target.component ] ?? '' ) : '';
	const material = Array.isArray( object.material ) ? '.material[' + ( target.slot ?? 0 ) + ']' : '.material';
	switch ( kind ) {

		case 'object': return member( property ) + axis;
		case 'shadow': return '.shadow' + member( property );
		case 'fog': return '.fog' + member( property );
		case 'material': return material + member( property ) + axis;
		case 'uniform': return material + '.uniforms' + member( property ) + '.value' + axis;
		case 'texture': return material + member( target.map ) + member( property ) + axis;
		case 'morph': return '.morphTargetInfluences[' + Number( property ) + ']';
		case 'userData': return '.userData' + String( property ).split( '.' ).map( key => '?.' + ( identifier.test( key ) ? key : '[' + JSON.stringify( key ) + ']' ) ).join( '' );

	}

}

// Script parameters, effects, constraints and bendy bones have no plain
// property path, so they read through param(), which uses the same bindings
// keyframes use.
export function referenceExpression( scene, object, target ) {

	const owner = objectReference( scene, object );
	const path = propertyPath( target, object );
	if ( path !== undefined ) return owner + path;
	const { object: uuid, label, ...rest } = target;
	return 'param(' + ( owner === 'scene' ? 'scene' : owner.slice( 3, - 1 ) ) + ', ' + JSON.stringify( rest ) + ')';

}
