// Blender's transform orientations and pivot points, in its order. The pivot
// list ends with two of ours, after a divider.

export const transformOrientations = [
	[ 'global', 'Global', 'orientGlobal' ], [ 'local', 'Local', 'orientLocal' ], [ 'normal', 'Normal', 'orientNormal' ],
	[ 'gimbal', 'Gimbal', 'orientGimbal' ], [ 'view', 'View', 'orientView' ], [ 'cursor', 'Cursor', 'orientCursor' ],
	[ 'parent', 'Parent', 'orientParent' ]
];

export const transformPivots = [
	[ 'bounds', 'Bounding Box Center', 'pivotBox' ], [ 'cursor', '3D Cursor', 'pivotCursor' ],
	[ 'individual', 'Individual Origins', 'pivotIndividual' ], [ 'median', 'Median Point', 'pivotMedian' ],
	[ 'active', 'Active Element', 'pivotActive' ]
];

export const extraTransformPivots = [ [ 'bottom', 'Bounding Box Bottom', 'pivotBottom' ], [ 'origin', 'World Origin', 'orientGlobal' ] ];
