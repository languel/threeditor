// The Controls starter in Add Component: every kind of commented control.
export const controlsSource = `// A comment beside a value makes a control. // @panel shows them all during
// Play and when published. Without it, only starred controls show.
// @panel
let speed = 1; /* 0..5 */
let size = 1; /* 0.2..2 */
let spin = true; /* toggle */
let turn = 'around'; /* around|over */

// @button hop = "Hop"
let height = 0, lift = 0;
function hop() { lift = 3; }

const { position, scale } = this;
const floor = position.y, natural = scale.clone();

function update( { delta } ) {

	const seconds = delta / 1000;
	if ( spin ) this.rotation[ turn === 'over' ? 'x' : 'y' ] += speed * seconds;
	scale.copy( natural ).multiplyScalar( size );
	lift -= 9.8 * seconds;
	height = Math.max( 0, height + lift * seconds );
	position.y = floor + height;

}
`;
