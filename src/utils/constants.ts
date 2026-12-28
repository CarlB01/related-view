/**
 * Global Constants Dictionary for Related View Graph Nodes Network.
 * Structured cleanly into architectural categories for production release.
 * Strictly strictly typed and frozen via TypeScript literal casting to ensure 0% undefined/any footprint.
 */
export const RV = {
  // ==========================================================================
  // Obsidian View Identifiers
  // ==========================================================================
  VIEW_TYPE: 'related-view',
  DISPLAY_TEXT: 'relatedView',
  ICON: 'sparkle',

  // ==========================================================================
  // High-Level DOM Containers
  // ==========================================================================
  CONTAINER: 'rv-container',
  SVG_LAYER: 'rv-svg-layer',
  DRAWER_EXPANDED: 'is-drawer-expanded',
  
  // ==========================================================================
  // Network Graph Area Quadrants
  // ==========================================================================
  AREA_CENTER: 'rv-area center',
  AREA_LEFT: 'rv-area left',
  AREA_RIGHT: 'rv-area right',
  AREA_TOP: 'rv-area upper',
  AREA_BOTTOM: 'rv-area lower',
  
  // ==========================================================================
  // Column Flow & Nodes
  // ==========================================================================
  COLUMNS: 'rv-columns',
  COLLECTION_START: 'rv-collection-start',
  FIRST_IN_GROUP: 'rv-first-in-group',
  ITEM: 'item',
  LINKDIV: 'rv-linkdiv',
  A: 'rv-node-link',
  SPAN: 'rv-text-span',

  // ==========================================================================
  // Interactive Controls, Toggles & Badges
  // ==========================================================================
  INFO_BTN: 'rv-info-btn',
  INFO_HOVER: 'rv-info-hover',
  PLUS_MINUS_BTN: 'rv-plusminus',
  PARENT_TOGGLE_BTN: 'rv-parent-toggle-btn',
  FRIENDS_TOGGLE_BTN: 'rv-friends-toggle-btn',
  CONTROLS_BTN: 'rv-controls-btn',
  CONTROLS_PANEL: 'rv-controls-panel',
  CONTROLS_HEADER: 'rv-controls-header',
  CONTROLS_TITLE: 'rv-controls-title',
  CONTROLS_CLOSE_BTN: 'rv-controls-close-btn',
  CONTROLS_BODY: 'rv-controls-body',
  CONTROLS_FOOTER: 'rv-controls-footer',
  CONTROLS_LINK_BTN: 'rv-controls-link-btn',
  PARENT_COLLAPSED: 'is-parent-collapsed',
  FRIENDS_COLLAPSED: 'is-friends-collapsed',
  MINUS: '−',
  PLUS: '+',

  // Geometrical vector docking connectors
  GATE_SVG: 'rv-gate-svg',
  
  // Empty view state instructional text
  WELCOME: 'Please allow obsidian some time to prepare the files! \n'
      + 'To view graph, please open one of your notes.',

} as const;

export type RVConstants = typeof RV;
