import { App, debounce, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import { RV } from "./utils/constants.js"
import RelatedViewPlugin from "./main.js";
import { RelatedView } from "./view/view.js";
import { StringUtils } from "./utils/StringUtils.js";

export class SettingTab extends PluginSettingTab {
  plugin: RelatedViewPlugin;

  // Obsidian-native debounce wrapper (no manual timers).
  private readonly debouncedRefresh: () => void;

  constructor(app: App, plugin: RelatedViewPlugin) {
    super(app, plugin);
    this.plugin = plugin;

    this.debouncedRefresh = debounce(
      () => { void this.refreshAllRelatedViews(); },
      220,
      true // reset timer on repeated calls
    );
  }

  private async refreshAllRelatedViews(): Promise<void> {
    if (this.plugin.networkGraph?.noteCache) {
      this.plugin.networkGraph.noteCache.clear();
    }

    const leaves = this.app.workspace.getLeavesOfType(RV.VIEW_TYPE);
    for (const leaf of leaves) {
      if (!(leaf.view instanceof RelatedView)) continue;
      const myView = leaf.view;
      const activeFile = this.app.workspace.getActiveFile();
      if (!activeFile) continue;

      const historicalGateState = myView.isFullyStarted;
      myView.isFullyStarted = true;
      myView.onFileChange(activeFile);
      myView.isFullyStarted = historicalGateState || true;

      myView.areaManager?.renderGraph();
      myView.areaManager?.requestRedraw();
    }
  }

  /**
   * Declares the full structural configuration scheme for Obsidian's global database indexing framework.
   * Placeholders act as grayed-out hints without pre-populating or overwriting the user space.
   */
  override getSettingDefinitions(): SettingDefinitionItem[] {    
    return [
      {
        type: "group",
        heading: "Semantic hierarchies & metadata links",
        items: [
          {
            name: "Parents properties",
            desc: "Links found inside these frontmatter properties will be treated as parents.",
            control: {
              type: "textarea",
              key: "parentProperties",
              placeholder: "up, parents, nationality", 
              rows: 5,
            },
          },
          {
            name: "Parents tags",
            desc: "Notes containing these tags will automatically be routed to the upper parent quadrant.",
            control: {
              type: "textarea",
              key: "parentTags",
              placeholder: "#boss, #👥group", 
              rows: 2,
            },
          },
          {
            name: "Children properties",
            desc: "Links found inside these frontmatter properties will be treated as children.",
            control: {
              type: "textarea",
              key: "childProperties",
              placeholder: "down, children, members", 
              rows: 5,
            },
          },
          {
            name: "Children tags",
            desc: "Notes containing these tags will be routed to the lower child quadrant.",
            control: {
              type: "textarea",
              key: "childTags",
              placeholder: "#text, #coffee", 
              rows: 2,
            },
          },
          {
            name: "Friends properties",
            desc: "Links found inside these frontmatter properties will be treated as lateral friends.",
            control: {
              type: "textarea",
              key: "friendProperties",
              placeholder: "left, partner, friends", 
              rows: 3,
            },
          },
          {
            name: "Friends tags",
            desc: "Notes containing these tags will be routed to the left quadrant.",
            control: {
              type: "textarea",
              key: "friendTags",
              placeholder: "#friend", 
              rows: 2,
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Default link creation",
        items: [
          {
            name: "Default parent property",
            desc: "Frontmatter property used when creating or linking a new parent from the graph (e.g., parent).",
            control: {
              type: "text",
              key: "defaultParentProperty",
              placeholder: "parent",
            },
          },
          {
            name: "Default child property",
            desc: "Frontmatter property used when creating or linking a new child from the graph (e.g., child).",
            control: {
              type: "text",
              key: "defaultChildProperty",
              placeholder: "child",
            },
          },
          {
            name: "Default friend property",
            desc: "Frontmatter property used when creating or linking a new friend from the graph (e.g., friend).",
            control: {
              type: "text",
              key: "defaultFriendProperty",
              placeholder: "friend",
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Blacklist & exclusion filters",
        items: [
          {
            name: "Ignore following tags",
            desc: "Notes matching these specific tags will be completely suppressed from the graph network.",
            control: {
              type: "text",
              key: "ignoreTags",
              placeholder: "#private", 
            },
          },
          {
            name: "Ignore filename fragments",
            desc: "Notes matching these string file fragments will be completely suppressed from the graph network.",
            control: {
              type: "text",
              key: "ignoreNameFragments",
              placeholder: "@", 
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Display behavior",
        items: [
          {
            name: "Display primary alias as name",
            desc: "Toggle this option to render note aliases instead of raw filenames when present.",
            control: {
              type: "toggle",
              key: "displayAliases",
            },
          },
          {
            name: "Max node label length",
            desc: "Truncate node names longer than this number of characters (0 = no limit). Hovering reveals the full name.",
            control: {
              type: "number",
              key: "maxLabelLength",
              placeholder: "0",
            },
          },
          {
            name: "Collapse parent siblings as default",
            desc: "Hide sibling nodes in the right quadrant by default and add a +/- toggle button on parent nodes.",
            control: {
              type: "toggle",
              key: "siblingsCollapsed",
            },
          },
          {
            name: "Collapse friends as default",
            desc: "Hide friend nodes in the left quadrant by default and add a +/- toggle button on the center node.",
            control: {
              type: "toggle",
              key: "friendsCollapsed",
            },
          },
          {
            name: "Collapse large node groups as default",
            desc: "Automatically toggle larger grouped clusters into compact expanded button layers.",
            control: {
              type: "toggle",
              key: "groupsCollapsed",
            },
          },
          {
            name: "Visible items when group is collapsed",
            desc: "Nodes shown per tag group when collapsed (-1 = hide category pills completely, 0 = category tags only, 10 = show all).",
            control: {
              type: "number",
              key: "groupVisibleCount",
              placeholder: "1",
            },
          },
          {
            name: "Colorful links",
            desc: "When enabled, line and receiving gate color follow the gate node color.",
            control: {
              type: "toggle",
              key: "colorful",
            },
          },
          {
            name: "Layout flow mode",
            desc: "Horizontal scrolls sideways with hover drawer expand on desktop. Vertical gives right siblings a full-height column alongside children when space allows.",
            control: {
              type: "dropdown",
              key: "layoutFlowMode",
              options: {
                horizontal: "Horizontal (Drawer expand)",
                vertical: "Vertical (Full-height columns)",
              },
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Advanced",
        items: [
          {
            name: "Show in note & file menu",
            desc: "Add an 'Open in Related Nodes' option to the three-dots (⋮) note menu and file explorer context menu.",
            control: {
              type: "toggle",
              key: "showInFileMenu",
            },
          },
          {
            name: "Drawer auto-expand delay (ms)",
            desc: "Hover delay in milliseconds before crowded lower/right areas pop out as a drawer (e.g., 500). Set to 0 to disable auto-expand.",
            control: {
              type: "number",
              key: "drawerExpandDelayMs",
              placeholder: "500",
            },
          },
          {
            name: "Node font family",
            desc: "Condensed fonts like 'Arial Narrow' (or 'Avenir Next Condensed' / 'Roboto Condensed') fit more text per column. Leave empty to use Obsidian's default interface font.",
            control: {
              type: "text",
              key: "nodeFontFamily",
              placeholder: "Default interface font",
            },
          },
        ],
      },
    ];
  }


override async setControlValue(key: string, value: unknown): Promise<void> {
    const settings = this.plugin.settings;

    const textKeys = new Set([
      "parentProperties",
      "parentTags",
      "childProperties",
      "childTags",
      "friendProperties",
      "friendTags",
      "ignoreTags",
      "ignoreNameFragments",
    ]);

    const toggleKeys = new Set([
      "displayAliases",
      "groupsCollapsed",
      "siblingsCollapsed",
      "friendsCollapsed",
      "colorful",
      "showInFileMenu", 
    ]);

    const numberKeys = new Set([
      "maxLabelLength",
      "drawerExpandDelayMs",
      "groupVisibleCount",
    ]);

    const singlePropKeys = new Set([
      "defaultParentProperty",
      "defaultChildProperty",
      "defaultFriendProperty",
      "nodeFontFamily",
    ]);

    if (key === "layoutFlowMode") {
      settings.layoutFlowMode = value === "vertical" ? "vertical" : "horizontal";
    } else if (textKeys.has(key)) {
      const str = typeof value === "string" ? value : "";
      (settings as Record<string, unknown>)[key] = StringUtils.sortItems(str);
    } else if (toggleKeys.has(key)) {
      (settings as Record<string, unknown>)[key] = Boolean(value);
    } else if (numberKeys.has(key)) {
      const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? "0"), 10);
      if (key === "groupVisibleCount") {
        (settings as Record<string, unknown>)[key] = Number.isFinite(parsed)
          ? Math.max(-1, Math.min(10, Math.floor(parsed)))
          : 1;
      } else {
        (settings as Record<string, unknown>)[key] =
          Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
      }
    } else if (singlePropKeys.has(key)) {
      const str = typeof value === "string" ? value.trim() : "";
      (settings as Record<string, unknown>)[key] = str;
    } else {
      (settings as Record<string, unknown>)[key] = value;
    }

    settings.prepare();
    await this.plugin.saveData(settings);

    // Immediate for toggles, debounced for text typing.
    if (toggleKeys.has(key) || key === "layoutFlowMode") {
      await this.refreshAllRelatedViews();
    } else {
      this.debouncedRefresh();
    }
  }
}