// --key value options for the tools/ scripts.
export function option( key, argv = process.argv ) {

	const at = argv.indexOf( '--' + key );
	return at === - 1 ? undefined : argv[ at + 1 ];

}
