import { WorkspaceTabs } from './WorkspaceTabs.js?v=user-data-section-2';
import { UIPanel } from './libs/ui.js';

import { MenubarAdd } from './Menubar.Add.js?v=user-data-section-2';
import { MenubarEdit } from './Menubar.Edit.js?v=tool-pie';
import { MenubarFile } from './Menubar.File.js?v=plugins-4';
import { MenubarView } from './Menubar.View.js?v=transform-gizmos';
import { MenubarRender } from './Menubar.Render.js?v=app-dialogs-2';
import { MenubarHelp } from './Menubar.Help.js';
import { MenubarPlugins } from './Menubar.Plugins.js?v=plugin-ui-2';
import { formatCombo } from './Keymap.js?v=tool-pie';

function Menubar( editor, { sidebar, sidebarDock, timelineDock } ) {

	const container = new UIPanel();
	container.setId( 'menubar' );

	const menus = new UIPanel().setClass( 'app-menus' );
	container.add( menus );
	menus.add( new MenubarFile( editor ) );
	menus.add( new MenubarEdit( editor ) );
	menus.add( new MenubarAdd( editor ) );
	menus.add( new MenubarView( editor ) );
	menus.add( new MenubarRender( editor ) );
	menus.add( new MenubarPlugins( editor ) );

	menus.add( new MenubarHelp( editor ) );
	container.dom.append( WorkspaceTabs( editor, sidebar, sidebarDock ) );

	const toggles = document.createElement( 'div' );
	toggles.className = 'panel-toggles';
	toggles.setAttribute( 'role', 'group' );
	toggles.setAttribute( 'aria-label', 'Workspace controls' );
	container.dom.appendChild( toggles );

	function iconButton( label, path ) {

		const button = document.createElement( 'button' );
		button.type = 'button';
		button.title = label;
		button.setAttribute( 'aria-label', label );
		button.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${ path }</svg>`;
		toggles.appendChild( button );
		return button;

	}

	// A screen around the triangle sets running the scene apart from the
	// timeline's play button.
	const screen = '<rect x="2.5" y="3.5" width="15" height="11" rx="2"/><path d="M7 17.5h6"/>';
	const playGlyph = screen + '<path d="M8.5 6.5 12.5 9 8.5 11.5Z" fill="currentColor"/>';
	const stopGlyph = screen + '<rect x="7.5" y="6.5" width="5" height="5" rx=".5" fill="currentColor"/>';
	const playScene = iconButton( 'Play Scene', playGlyph );
	playScene.classList.add( 'workspace-play-scene' );
	playScene.setAttribute( 'aria-controls', 'player' );
	// Option-click goes straight to fullscreen presentation.
	playScene.addEventListener( 'click', event => editor.keymap.run( event.altKey ? 'presentation' : 'play' ) );
	function syncPlayer( playing ) {

		const label = playing ? 'Stop Scene' : 'Play Scene';
		playScene.setAttribute( 'aria-label', label );
		playScene.setAttribute( 'aria-pressed', String( playing ) );
		playScene.querySelector( 'svg' ).innerHTML = playing ? stopGlyph : playGlyph;
		const binding = editor.keymap.combo( 'play' );
		const present = editor.keymap.combo( 'presentation' );
		playScene.title = label + ( binding ? ' (' + formatCombo( binding ) + ')' : '' ) + ( playing ? '' : '\n⌥-click: Presentation' + ( present ? ' (' + formatCombo( present ) + ')' : '' ) );

	}
	editor.signals.startPlayer.add( () => syncPlayer( true ) );
	editor.signals.stopPlayer.add( () => syncPlayer( false ) );
	editor.keymap.listeners.add( () => syncPlayer( playScene.getAttribute( 'aria-pressed' ) === 'true' ) );
	syncPlayer( false );

	iconButton( 'Open asset browser', '<path d="M2 6h6l2-3h8v14H2z"/><path d="M2 7h16"/>' ).addEventListener( 'click', () => editor.assetBrowser.reveal() );

	const frame = '<rect x="2.5" y="3.5" width="15" height="13" rx="2"/>';
	sidebarDock.bindToggle( iconButton( 'Toggle right sidebar', frame + '<path d="M12.5 4v12"/>' ) );
	timelineDock.bindToggle( iconButton( 'Toggle animation timeline', frame + '<path d="M3 12h14"/>' ) );

	// Collapse the menu bar and the viewport toolbar row beneath it. The
	// handle at the top edge of the window brings them back (MenuAutoHide.js).
	iconButton( 'Hide top toolbar and menu bar', frame + '<path d="M3 7.5h14"/><path d="m7.5 13 2.5-2.5 2.5 2.5"/>' ).addEventListener( 'click', event => {

		// Focus inside a collapsed menu bar keeps it shown, so let go of it.
		event.currentTarget.blur();
		editor.config.setKey( 'settings/autoHideMenubar', true );
		editor.signals.menuAutoHideChanged.dispatch();

	} );

	const gearPath = '<path d="m8 2.5-.4 2-1.7 1-1.9-.7-2 3.4 1.5 1.4v2l-1.5 1.4 2 3.4 1.9-.7 1.7 1 .4 2h4l.4-2 1.7-1 1.9.7 2-3.4-1.5-1.4v-2l1.5-1.4-2-3.4-1.9.7-1.7-1-.4-2z"/><circle cx="10" cy="10" r="2.5"/>';
	const settingsButton = iconButton( editor.strings.getKey( 'sidebar/settings' ), gearPath );
	settingsButton.setAttribute( 'aria-controls', sidebar.dom.id );
	settingsButton.addEventListener( 'click', () => {

		sidebar.select( 'settings' );
		sidebarDock.toggle( true );

	} );

	return container;

}

export { Menubar };
