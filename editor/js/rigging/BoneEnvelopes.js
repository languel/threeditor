const parameters = {
	headRadius: length => length * .1,
	tailRadius: length => length * .05,
	distance: length => length * .25,
	weight: () => 1
};

export function boneDeformSettings( rest ) {

	const length = rest?.length ?? 1;
	const result = { enabled: rest?.deform !== false };
	for ( const [ key, fallback ] of Object.entries( parameters ) ) {

		const value = rest?.envelope?.[ key ];
		result[ key ] = Number.isFinite( value ) && value >= 0 ? value : fallback( length );

	}
	return result;

}

export function boneRestWithDeform( rest, patch ) {

	const current = boneDeformSettings( rest );
	const { enabled = current.enabled, ...changes } = patch;
	if ( typeof enabled !== 'boolean' ) throw new Error( 'Deform must be enabled or disabled.' );
	const next = { ...rest, deform: enabled };
	let changed = enabled !== current.enabled;
	for ( const key of Object.keys( parameters ) ) {

		const value = changes[ key ];
		if ( value === undefined ) continue;
		if ( ! Number.isFinite( value ) || value < 0 || ( key === 'weight' && value > 1 ) ) {

			throw new Error( 'Envelope radii and distance must be nonnegative. Weight must be between zero and one.' );

		}
		if ( value === current[ key ] ) continue;
		next.envelope = { ...next.envelope, [ key ]: value };
		changed = true;

	}
	return changed ? next : rest;

}

export function envelopeFactor( distanceSquared, radius, falloff ) {

	if ( distanceSquared <= radius * radius ) return 1;
	if ( ! falloff || distanceSquared >= ( radius + falloff ) ** 2 ) return 0;
	return 1 - ( ( Math.sqrt( distanceSquared ) - radius ) / falloff ) ** 2;

}

export function sampleBoneEnvelope( rest, point ) {

	const { enabled, headRadius, tailRadius, distance, weight } = boneDeformSettings( rest );
	if ( ! rest || ! enabled || ! weight ) return 0;
	const along = Math.min( 1, Math.max( 0, point.y / rest.length ) );
	const radius = headRadius + ( tailRadius - headRadius ) * along;
	const squared = point.x ** 2 + ( point.y - rest.length * along ) ** 2 + point.z ** 2;
	return weight * envelopeFactor( squared, radius, distance );

}

export function splitBoneEnvelope( rest, start, end ) {

	const { headRadius, tailRadius, distance, weight } = boneDeformSettings( rest );
	const radius = value => headRadius + ( tailRadius - headRadius ) * value;
	return { headRadius: radius( start ), tailRadius: radius( end ), distance, weight };

}
