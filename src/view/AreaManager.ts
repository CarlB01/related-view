// src/view/AreaManager
import { Node } from "../data/Node.js";
import { debounce, Debouncer } from "obsidian";
import { DrawingUtils } from "../utils/DrawingUtils.js";
import { RV } from "../utils/constants.js";
import RelatedViewPlugin from "../main.js";

import { NodeRenderer } from "./NodeRenderer.js";
import { GroupToggleManager } from "./GroupToggleManager.js";
import { PopupManager } from "./PopupManager.js";
import { HoverHighlightManager } from "./HoverHighlightManager.js";
import { NetworkGraph } from "../data/NetworkGraph.js";
import { Gate } from "../data/Gate.js";
import { DrawerExpandManager } from "./DrawerExpandManager.js";
import { ContextMenuManager } from "./ContextMenuManager.js";
import { ParentToggleManager } from "./ParentToggleManager.js";
import { AreaKey, SlotGridSolver } from "./SlotGridSolver.js";
import { DisplayControlsManager } from "./DisplayControlsManager.js";
import { NodeRadialMenuManager } from "./NodeRadialMenuManager.js";
import { RelationWriter } from "../data/RelationWriter.js";

export class AreaManager {
  containerEl: HTMLElement;
  backContainerSVG!: SVGSVGElement;
  center!: HTMLElement;
  left!: HTMLElement;
  right!: HTMLElement;
  upper!: HTMLElement;
  lower!: HTMLElement;

  private regionSolver = new SlotGridSolver();
  private itemsByArea: Record<AreaKey, HTMLElement[]> = {
    center: [],
    upper: [],
    left: [],
    right: [],
    lower: [],
  };

  private graph: NetworkGraph;
  private plugin: RelatedViewPlugin;
  
  public linkCache = new Map<string, { svgElement: SVGPathElement; used: boolean }>();
  private animationFrameId: number | null = null;
  private redrawQueued = false;
  private debouncedRender: Debouncer<[], void>;
  private resizeObserver: ResizeObserver | null = null;

  private toggleManager: GroupToggleManager;
  private popupManager: PopupManager;
  private hoverManager: HoverHighlightManager;
  private drawerExpandManager: DrawerExpandManager;
  private contextMenuManager: ContextMenuManager;
  private parentToggleManager: ParentToggleManager;
  private displayControlsManager: DisplayControlsManager;
  private nodeRadialMenuManager: NodeRadialMenuManager;

  private isFriendsCollapsed = false;
  private boundFriendsBlockHandler: ((event: Event) => void) | null = null;
  private boundFriendsClickHandler: ((event: MouseEvent) => void) | null = null;

  private nodeElByPath = new Map<string, HTMLElement>();
  private readonly cornerEpsilon = 6;
  private hasRenderedCurrentGraph = false;

  private isItemHidden(el: HTMLElement): boolean {
    return (
      el.classList.contains("hidden") ||
      el.classList.contains(RV.PARENT_COLLAPSED) ||
      el.classList.contains(RV.FRIENDS_COLLAPSED)
    );
  }
  
  constructor(
    graph: NetworkGraph, 
    parentEl: HTMLElement, 
    plugin: RelatedViewPlugin,
    onToggleFullscreen?: () => void,
    isFullscreenActive?: () => boolean
  ) {
    this.graph = graph;
    this.containerEl = parentEl;
    this.plugin = plugin;

    this.toggleManager = new GroupToggleManager(this.containerEl, () => {
      this.drawerExpandManager.collapse();
      this.applySolvedLayout();
      this.drawerExpandManager.syncAfterReflow();
      this.requestRedraw();
    });

    this.parentToggleManager = new ParentToggleManager(this.containerEl, () => {
      this.drawerExpandManager.collapse();
      this.rebuildRightItems();
      this.applySolvedLayout();
      this.drawerExpandManager.syncAfterReflow();
      this.requestRedraw();
    });

    this.popupManager = new PopupManager(this.containerEl, this.plugin);
    this.hoverManager = new HoverHighlightManager(this.containerEl, this.linkCache, this.nodeElByPath);

    const handleLiveSettingsChanged = () => {
      this.graph.noteCache.clear();
      const activeFile = this.plugin.app.workspace.getActiveFile();
      if (activeFile) {
        const leafView = this.plugin.app.workspace.getLeavesOfType(RV.VIEW_TYPE)[0]?.view;
        if (leafView && "onFileChange" in leafView && typeof leafView.onFileChange === "function") {
          (leafView as { onFileChange(file: typeof activeFile): void }).onFileChange(activeFile);
        }
      }
      this.renderGraph();
    };

    const relationWriter = new RelationWriter(this.plugin.app, this.plugin.settings);

    this.nodeRadialMenuManager = new NodeRadialMenuManager(
      this.containerEl,
      this.plugin,
      relationWriter,
      handleLiveSettingsChanged,
      (notePath: string | null) => {
        if (notePath !== null) {
          this.hoverManager.applyHoverHighlight(notePath);
        } else {
          this.hoverManager.clearHoverHighlight();
        }
      }
    );

    this.drawerExpandManager = new DrawerExpandManager(
      this.containerEl,
      () => this.requestRedraw(),
      (path: string) => {
        const link = this.containerEl.querySelector<HTMLElement>(`.${RV.A}[data-href="${CSS.escape(path)}"]`);
        link?.click();
      },
      (btn: HTMLElement) => {
        this.toggleManager.onPlusMinusBtnClicked(btn);
      },
      (notePath: string | null) => {
        if (notePath !== null) {
          this.hoverManager.applyHoverHighlight(notePath);
        } else {
          this.hoverManager.clearHoverHighlight();
        }
      },
      () => this.plugin.settings.drawerExpandDelayMs,
      () => this.plugin.settings.layoutFlowMode,
            (areaEl, areaName, maxPortalW, maxPortalH) => {
        this.expandAreaIntoPortalColumns(areaEl, areaName, maxPortalW, maxPortalH);
      },
      () => {
        this.applySolvedLayout();
      },
      () => this.nodeRadialMenuManager.isActive()
    );

    this.displayControlsManager = new DisplayControlsManager(
      this.containerEl,
      this.plugin,
      handleLiveSettingsChanged,
      onToggleFullscreen,
      isFullscreenActive
    );
    
    this.contextMenuManager = new ContextMenuManager(
      this.containerEl,
      this.plugin,
      handleLiveSettingsChanged,
      () => this.displayControlsManager.open()
    );
    
    this.debouncedRender = debounce(this.executeRenderGraph.bind(this), 40, true);
  }

  // #region PUBLIC METHODS
  public initiate() {
    this.containerEl.addClass(RV.CONTAINER);
    
    this.toggleManager.setup();
    this.parentToggleManager.setup();
    this.hoverManager.setup();
    this.drawerExpandManager.setup();
    this.contextMenuManager.setup();
    this.displayControlsManager.setup();
    this.nodeRadialMenuManager.setup();
    this.setupFriendsToggleListeners();

    // resizeObserver
    let lastW = 0;
    let lastH = 0;

    this.resizeObserver?.disconnect();
    this.resizeObserver = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width === 0 || entry.contentRect.height === 0) return;
      if (!this.graph?.centerNote) return;

      const newW = Math.round(entry.contentRect.width);
      const newH = Math.round(entry.contentRect.height);

      if (!this.center?.isConnected || !this.hasRenderedCurrentGraph) {
        lastW = newW;
        lastH = newH;
        this.renderGraph();
        return;
      }

      if (newW !== lastW || newH !== lastH) {
        lastW = newW;
        lastH = newH;
        this.drawerExpandManager.collapse();
        this.applySolvedLayout();
      }

      this.requestRedraw();
    });
    this.resizeObserver.observe(this.containerEl);


    this.plugin.registerDomEvent(
      this.containerEl,
      "scroll",
      () => this.requestRedraw(),
      { capture: true, passive: true }
    );
  }

  public destroy() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.debouncedRender.cancel();
    this.cancelPendingRedraw(); 
    this.linkCache.clear();
    this.popupManager.cleanupPopup(); 
    this.toggleManager.teardown();
    this.parentToggleManager.teardown();
    this.drawerExpandManager.teardown();
    this.contextMenuManager.teardown();
    this.displayControlsManager.teardown();
    this.nodeRadialMenuManager.teardown();
    this.teardownFriendsToggleListeners();
  }

  public hasRenderedGraph(): boolean {
    return this.hasRenderedCurrentGraph && Boolean(this.center?.isConnected);
  }

  public requestRedraw() {
    if (this.redrawQueued) return;
    this.redrawQueued = true;

    if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId);

    this.animationFrameId = window.requestAnimationFrame(() => {
      this.redrawQueued = false;
      this.animationFrameId = null;
      if (!this.containerEl || !this.containerEl.isConnected) return;
      
      const rect = this.containerEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      
      if (this.graph?.centerNote) this.drawAllGraphLines();
    });
  }

  public renderGraph(): void {
    if (this.plugin.isAppPaused()) return;
    if (this.containerEl.isConnected && (this.containerEl.clientWidth === 0 || this.containerEl.clientHeight === 0)) {
      this.hasRenderedCurrentGraph = false;
      return;
    }
    this.debouncedRender();
  }

  public cancelPendingRedraw() {
    this.debouncedRender.cancel();
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.redrawQueued = false;
  }

  public clearTransientHoverState(): void {
    this.hoverManager.clearHoverHighlight();
  }
  // #endregion

  // #region GRAPH RENDER & LAYOUT ENGINE
  private executeRenderGraph(): void {
    const centerNote = this.graph.centerNote;
    if (!centerNote || !this.containerEl?.isConnected) return;
    if (this.containerEl.clientWidth === 0 || this.containerEl.clientHeight === 0) return;

    this.hasRenderedCurrentGraph = true;
    this.nodeRadialMenuManager.closeAll();
    this.drawerExpandManager.collapse();
    this.containerEl.empty();
    this.containerEl.className = `view-content ${RV.CONTAINER}`;
    
    this.containerEl.setCssProps({
      "--rv-node-font": this.plugin.settings.useCondensedFont
        ? "var(--rv-font-narrow-fallback)"
        : "var(--font-interface)",
    });

    const fragment = createFragment();
    this.center = fragment.createDiv({ cls: RV.AREA_CENTER });
    this.upper = fragment.createDiv({ cls: RV.AREA_TOP });
    this.left = fragment.createDiv({ cls: RV.AREA_LEFT });
    this.right = fragment.createDiv({ cls: RV.AREA_RIGHT });
    this.lower = fragment.createDiv({ cls: RV.AREA_BOTTOM });
    this.backContainerSVG = fragment.createSvg("svg", { cls: RV.SVG_LAYER });

    // 1. Bygg items for alle områder (uten å fordele i kolonner ennå)
    this.itemsByArea.center = this.buildAreaItems(this.center, [[centerNote]], 1);
    this.popupManager.renderInfoBtnForCenterNode(this.graph);
    if (centerNote.div) this.nodeElByPath.set(centerNote.path, centerNote.div);

    const cleanParents = Array.from(centerNote.relations.parents).filter((n) => n.relation === "parent");
    this.containerEl.toggleClass("rv-no-upper", cleanParents.length === 0);
    const sortedParents = this.graph.getSortedNotesForQuadrant(cleanParents, false);
    this.itemsByArea.upper = this.buildAreaItems(this.upper, [sortedParents], sortedParents.length);

    const cleanFriends = Array.from(centerNote.relations.friends).filter((n) => n.relation === "friend");
    const hasFriends = cleanFriends.length > 0;
    this.isFriendsCollapsed = hasFriends && this.plugin.settings.friendsCollapsed;
    const sortedFriends = this.graph.getSortedNotesForQuadrant(cleanFriends, false);
    this.itemsByArea.left = this.buildAreaItems(this.left, [sortedFriends], sortedFriends.length);

    if (hasFriends) this.mountFriendsToggleBtn(centerNote, cleanFriends.length);
    this.applyFriendsVisibility(hasFriends);

    const allUsedNotes = Array.from(this.graph.noteCache.values()).filter((n) => n.isUsed);
    const children = this.graph.getSortedNotesForQuadrant(allUsedNotes.filter((n) => n.relation === "child"), false);
    const looseChildren = this.graph.getSortedNotesForQuadrant(allUsedNotes.filter((n) => n.relation === "undefined"), false);
    const lowerCols = [children, looseChildren].filter((c) => c.length > 0);
    this.itemsByArea.lower = this.buildAreaItems(this.lower, lowerCols, children.length + looseChildren.length);

    const rawSiblings = allUsedNotes.filter((n) => n.relation === "sibling");
    const rawLooseSiblings = allUsedNotes.filter((n) => n.relation === "undefined-sibling");
    this.parentToggleManager.syncParentButtons(
      cleanParents,
      [...rawSiblings, ...rawLooseSiblings],
      this.plugin.settings.siblingsCollapsed,
      true
    );
    this.rebuildRightItems();

    // 2. Monter i DOM og kjør hele geometri-løseren i én operasjon
    this.containerEl.appendChild(fragment);
    this.applySolvedLayout();
    this.drawAllGraphLines();

    this.displayControlsManager.syncAfterRender()
  }

  private rebuildRightItems(): void {
    const allUsedNotes = Array.from(this.graph.noteCache.values()).filter((n) => n.isUsed);
    const rawSiblings = allUsedNotes.filter((n) => n.relation === "sibling");
    const rawLooseSiblings = allUsedNotes.filter((n) => n.relation === "undefined-sibling");

    for (const n of [...rawSiblings, ...rawLooseSiblings]) {
      this.nodeElByPath.delete(n.path);
    }

    const visibleSiblings = this.parentToggleManager.filterVisibleSiblings(
      this.graph.getSortedNotesForQuadrant(rawSiblings, true)
    );
    const visibleLooseSiblings = this.parentToggleManager.filterVisibleSiblings(
      this.graph.getSortedNotesForQuadrant(rawLooseSiblings, true)
    );

    const collections = [visibleSiblings, visibleLooseSiblings].filter((c) => c.length > 0);
    const totalCount = visibleSiblings.length + visibleLooseSiblings.length;
    this.itemsByArea.right = this.buildAreaItems(this.right, collections, totalCount);
  }

  public applySolvedLayout(): void {
    const W = this.containerEl.clientWidth;
    const H = this.containerEl.clientHeight;
    if (W === 0 || H === 0) return;

    const areaMap: Record<AreaKey, HTMLElement> = {
      center: this.center,
      upper: this.upper,
      left: this.left,
      right: this.right,
      lower: this.lower,
    };

    const areaKeys: AreaKey[] = ["center", "upper", "left", "right", "lower"];

    for (const item of this.itemsByArea.upper) {
      item.style.removeProperty("position");
      item.style.removeProperty("width");
      item.style.removeProperty("max-width");
      item.style.removeProperty("left");
      item.style.removeProperty("top");
      item.style.removeProperty("pointer-events");
    }

    for (const key of areaKeys) {
      const areaEl = areaMap[key];
      areaEl.removeClass("is-hidden");
      areaEl.style.removeProperty("left");
      areaEl.style.removeProperty("top");
      areaEl.style.removeProperty("width");
      areaEl.style.removeProperty("height");
      areaEl.style.removeProperty("--rv-locked-col-width");
      areaEl.style.removeProperty("max-width");
      areaEl.style.removeProperty("max-height");
      areaEl.style.removeProperty("inset");
      areaEl.empty();

      if (key === "center") {
        // Mål center direkte i .rv-area.center (uten .rv-columns som krymper den til 4.5em!)
        for (const item of this.itemsByArea.center) {
          areaEl.appendChild(item);
        }
      } else {
        const tempCol = areaEl.createDiv({ cls: RV.COLUMNS });
        for (const item of this.itemsByArea[key]) {
          tempCol.appendChild(item);
        }
      }
    }

    const res = this.regionSolver.solve(
      W,
      H,
      this.itemsByArea,
      (el) => this.isItemHidden(el),
      this.plugin.settings.layoutFlowMode
    );

    // 1. Center
    this.center.empty();
    this.center.style.left = `${res.center.left}px`;
    this.center.style.top = `${res.center.top}px`;
    this.center.appendChild(res.center.el);

    // 2. Alle fire region-bokser (upper, left, right, lower)
    const boxKeys: Array<"upper" | "left" | "right" | "lower"> = ["upper", "left", "right", "lower"];
    for (const key of boxKeys) {
      const areaEl = areaMap[key];
      const box = res.boxes[key];
      areaEl.empty();

      if (key === "right") {
        this.parentToggleManager.setCompactCountMode(box.isDeferredToPopup);
      }

      if (box.isDeferredToPopup || box.width === 0) {
        areaEl.addClass("is-hidden");
        continue;
      }

      areaEl.removeClass("is-hidden");
      areaEl.style.left = `${box.left}px`;
      areaEl.style.top = `${box.top}px`;
      areaEl.style.width = `${box.width}px`;
      if (box.colMaxWidth > 0) {
        areaEl.style.setProperty("--rv-locked-col-width", `${box.colMaxWidth}px`);
      }

      const colsRow = areaEl.createDiv({ cls: "rv-pyramid-cols-row" });
      for (const colItems of box.columns) {
        const colDiv = colsRow.createDiv({ cls: RV.COLUMNS });
        for (const item of colItems) {
          colDiv.appendChild(item);
        }
      }

      // Mål den FAKTISKE høyden etter at kolonnene har fått sin nye bredde (og eventuell ny tekstbryting)!
      const renderedH = Math.ceil(colsRow.getBoundingClientRect().height) + (key === "upper" ? 16 : 8);

      const maxRoom = Math.max(box.height, box.maxAllowedHeight);
      const finalH = Math.min(maxRoom, Math.max(32, renderedH));

      areaEl.style.height = `${finalH}px`;
      areaEl.toggleClass("has-scroll-x", box.needsScrollX);
      areaEl.toggleClass("has-scroll-y", !box.needsScrollX && renderedH > maxRoom + 2);
    }
  }

  private expandAreaIntoPortalColumns(
    areaEl: HTMLElement,
    areaName: "lower" | "right",
    maxPortalW: number,
    maxPortalH: number
  ): void {
    const items = this.itemsByArea[areaName];
    const visibleItems = items.filter((el) => !this.isItemHidden(el));
    if (visibleItems.length === 0) return;

    // 1. Mål den EKSISTE kolonnebredden som areaEl allerede har i grafen, slik at ingenting hopper!
    const existingCol = areaEl.querySelector<HTMLElement>(`.${RV.COLUMNS}`);
    const measuredColW = existingCol?.getBoundingClientRect().width ?? 0;
    const colW = measuredColW > 20 ? measuredColW : 110;
    const colGap = parseFloat(getComputedStyle(areaEl).columnGap) || 4;

    const currentColsCount = Math.max(1, areaEl.querySelectorAll(`.${RV.COLUMNS}`).length);
    const maxCols = Math.max(currentColsCount, Math.floor((maxPortalW + colGap) / (colW + colGap)));

    // 2. Finn hvor mange kolonner som trengs for å vise alle items uten vertikal scroll
    const totalEstH = visibleItems.reduce((sum, el) => sum + (Math.ceil(el.getBoundingClientRect().height) || 26), 0);
    const neededCols = Math.max(currentColsCount, Math.ceil(totalEstH / Math.max(80, maxPortalH - 12)));
    const targetCols = Math.min(maxCols, neededCols);

    if (targetCols <= currentColsCount) {
      areaEl.style.removeProperty("left");
      areaEl.style.removeProperty("top");
      areaEl.style.removeProperty("width");
      areaEl.style.removeProperty("height");
      areaEl.style.setProperty("--rv-locked-col-width", `${colW}px`);
      return;
    }

    // 3. Fyll kolonne 1 først til maxPortalH, deretter kolonne 2, 3... slik at de første nodene står på NØYAKTIG samme sted!
    const buckets: HTMLElement[][] = Array.from({ length: targetCols }, () => []);
    const maxColH = Math.max(80, maxPortalH - 12);
    let curCol = 0;
    let curH = 0;

    for (const item of items) {
      if (item.classList.contains("hidden")) {
        buckets[curCol]!.push(item);
        continue;
      }
      if (this.isItemHidden(item)) {
        buckets[curCol]!.push(item);
        continue;
      }

      const itemH = Math.ceil(item.getBoundingClientRect().height) || 26;
      if (curH > 0 && curH + itemH > maxColH && curCol < targetCols - 1) {
        curCol++;
        curH = 0;
      }
      buckets[curCol]!.push(item);
      curH += itemH;
    }

    // Fjern tomme kolonner på slutten
    const nonEmptyBuckets = buckets.filter((b) => b.length > 0);

    areaEl.empty();
    areaEl.style.removeProperty("left");
    areaEl.style.removeProperty("top");
    areaEl.style.removeProperty("width");
    areaEl.style.removeProperty("height");
    areaEl.style.setProperty("--rv-locked-col-width", `${colW}px`);

    const colsRow = areaEl.createDiv({ cls: "rv-pyramid-cols-row" });
    for (const colItems of nonEmptyBuckets) {
      const colDiv = colsRow.createDiv({ cls: RV.COLUMNS });
      for (const item of colItems) {
        colDiv.appendChild(item);
      }
    }
  }

  private buildAreaItems(area: HTMLElement, collections: Node[][], _totalNoteCount: number): HTMLElement[] {
    const items: HTMLElement[] = [];
    const isCenter = area === this.center;
    const maxLabelLength = this.plugin.settings.maxLabelLength;
    const visibleCount = this.plugin.settings.groupVisibleCount;
    const startsClosed = visibleCount >= 0 && visibleCount < 10;

    collections.forEach((collection, collectionIdx) => {
      if (collection.length === 0) return;

      const groupedData = this.graph.groupByFirstTag(collection);
      let isFirstInCollection = true;

      for (const group of groupedData) {
        // Alle grupper utenfor center får kategori-pille
        const hasCategoryPill = !isCenter && visibleCount >= 0 && group.notes.length > 0;
        const isCollapsedAtStart = hasCategoryPill && startsClosed && group.notes.length > visibleCount;

        group.notes.forEach((node, index) => {
          const noteEl = NodeRenderer.renderNodeElement(node, area, isCenter, this.plugin.sclBridge, maxLabelLength);

          if (collectionIdx > 0 && isFirstInCollection) {
            noteEl.addClass(RV.COLLECTION_START);
            isFirstInCollection = false;
          }

          if (hasCategoryPill) {
            if (isCollapsedAtStart) {
              if (visibleCount === 0) {
                if (index === 0) {
                  noteEl.addClass("is-group-header-only");
                } else {
                  noteEl.addClass("hidden");
                }
              } else if (index >= visibleCount) {
                noteEl.addClass("hidden");
              }
            } else {
              noteEl.addClass("is-group-expanded");
            }
          }

          if (node.div) {
            this.nodeElByPath.set(node.path, node.div);
          }

          items.push(noteEl);
        });

        if (hasCategoryPill) {
          const firstDiv = group.notes[0]?.div;
          if (firstDiv) {
            firstDiv.addClass(RV.FIRST_IN_GROUP);
            firstDiv.prepend(
              this.toggleManager.buildPlusMinusBtn(
                firstDiv,
                group,
                isCollapsedAtStart,
                visibleCount
              )
            );
          }
        }
      }
    });

    return items;
  }

  // #endregion

  // #region GRAPH LINES
  private drawAllGraphLines(): void {
    const centerNote = this.graph.centerNote;
    if (!centerNote) return;

    this.nodeElByPath.clear();

    const containerOffset = DrawingUtils.getContainerOffset(this.containerEl);
    if (!containerOffset) return;

    const portalSvg = this.drawerExpandManager.getPortalSvg();
    const expandedAreas = this.drawerExpandManager.getExpandedAreas();
    const portalOffset: { x: number; y: number } = { x: 0, y: 0 };

    const isAreaExpanded = (area: Node["assignedArea"]): boolean => {
      return (area === "lower" || area === "right") && expandedAreas.has(area);
    };

    const resolveRenderTarget = (
      nodeA: Node,
      nodeB: Node
    ): { canvas: SVGSVGElement; offset: { x: number; y: number } } => {
      const usesPortal =
        portalSvg !== null &&
        (isAreaExpanded(nodeA.assignedArea) || isAreaExpanded(nodeB.assignedArea));

      return usesPortal
        ? { canvas: portalSvg, offset: portalOffset }
        : { canvas: this.backContainerSVG, offset: containerOffset };
    };

    const links = this.linkCache;
    const colorful = this.plugin.settings.colorful === true;
    const colorCache = new Map<Node, string | null>();

    const getColor = (n: Node): string | null => {
      const cached = colorCache.get(n);
      if (cached !== undefined) return cached;
      const c = this.getLandingNodeColor(n, colorful);
      colorCache.set(n, c);
      return c;
    };

    const visibleNotes = Array.from(this.graph.noteCache.values()).filter(
      (n) =>
        n.isUsed &&
        n.assignedArea !== "ignored" &&
        n.div?.isConnected === true &&
        !this.isItemHidden(n.div) &&
        !n.div.classList.contains("is-group-header-only")
    );

    for (const n of visibleNotes) {
      if (n.div) this.nodeElByPath.set(n.path, n.div);
    }

    for (const link of links.values()) {
      link.used = false;
    }

    for (const note of visibleNotes) {
      note.upperGate.svg?.removeClass("is-connected");
      note.lowerGate.svg?.removeClass("is-connected");
      note.friendGate.svg?.removeClass("is-connected");
      this.applyGateColor(note.upperGate, null);
      this.applyGateColor(note.lowerGate, null);
      this.applyGateColor(note.friendGate, null);
    }

    const viewports = {
      center: this.center?.getBoundingClientRect() ?? null,
      upper: this.upper?.getBoundingClientRect() ?? null,
      lower: this.lower?.getBoundingClientRect() ?? null,
      left: this.left?.getBoundingClientRect() ?? null,
      right: this.right?.getBoundingClientRect() ?? null,
      ignored: null,
    };

    const canDraw = (from: Gate, to: Gate): boolean => {
      if (!from.svg || !to.svg || !from.parentNote.div || !to.parentNote.div) return false;
      const rA = from.svg.getBoundingClientRect();
      const rB = to.svg.getBoundingClientRect();
      if (
        DrawingUtils.isBadGateRect(rA, this.cornerEpsilon) ||
        DrawingUtils.isBadGateRect(rB, this.cornerEpsilon)
      ) {
        return false;
      }

      const vA = viewports[from.parentNote.assignedArea];
      if (vA && (rA.bottom < vA.top || rA.top > vA.bottom || rA.right < vA.left || rA.left > vA.right)) {
        return false;
      }

      const vB = viewports[to.parentNote.assignedArea];
      if (vB && (rB.bottom < vB.top || rB.top > vB.bottom || rB.right < vB.left || rB.left > vB.right)) {
        return false;
      }

      return true;
    };

    for (let i = 0; i < visibleNotes.length; i++) {
      const nodeA = visibleNotes[i];
      if (!nodeA) continue;

      for (let j = i + 1; j < visibleNotes.length; j++) {
        const nodeB = visibleNotes[j];
        if (!nodeB) continue;

        const isLoose = nodeA.isLooseRelation || nodeB.isLooseRelation;

        // RULE 1: A -> B (child)
        if (nodeA.relations.children.has(nodeB) || nodeB.relations.parents.has(nodeA)) {
          if (canDraw(nodeA.lowerGate, nodeB.upperGate)) {
            const sc = getColor(nodeB);
            const target = resolveRenderTarget(nodeA, nodeB);
            DrawingUtils.drawLink(
              nodeA.lowerGate,
              nodeB.upperGate,
              links,
              target.offset,
              target.canvas,
              sc,
              isLoose
            );
            nodeA.lowerGate.svg?.addClass("is-connected");
            nodeB.upperGate.svg?.addClass("is-connected");
            this.applyGateColor(nodeB.upperGate, colorful ? sc : null);
          }
        }
        // RULE 2: B -> A (child)
        else if (nodeB.relations.children.has(nodeA) || nodeA.relations.parents.has(nodeB)) {
          if (canDraw(nodeB.lowerGate, nodeA.upperGate)) {
            const sc = getColor(nodeA);
            const target = resolveRenderTarget(nodeB, nodeA);
            DrawingUtils.drawLink(
              nodeB.lowerGate,
              nodeA.upperGate,
              links,
              target.offset,
              target.canvas,
              sc,
              isLoose
            );
            nodeB.lowerGate.svg?.addClass("is-connected");
            nodeA.upperGate.svg?.addClass("is-connected");
            this.applyGateColor(nodeA.upperGate, colorful ? sc : null);
          }
        }
        // RULE 3: friend
        else if (nodeA.relations.friends.has(nodeB) || nodeB.relations.friends.has(nodeA)) {
          if (canDraw(nodeA.friendGate, nodeB.friendGate)) {
            const sc = getColor(nodeB);
            const target = resolveRenderTarget(nodeA, nodeB);
            DrawingUtils.drawLink(
              nodeA.friendGate,
              nodeB.friendGate,
              links,
              target.offset,
              target.canvas,
              sc,
              isLoose
            );
            nodeA.friendGate.svg?.addClass("is-connected");
            nodeB.friendGate.svg?.addClass("is-connected");
            this.applyGateColor(nodeB.friendGate, colorful ? sc : null);
          }
        }
      }
    }

    for (const [key, link] of this.linkCache.entries()) {
      if (!link.used) {
        link.svgElement.remove();
        this.linkCache.delete(key);
      }
    }
  }

  private getLandingNodeColor(note: Node, colorful: boolean): string | null {
    if (!colorful || note.sclColor.length === 0) return null;
    return note.sclColor;
  }

  private applyGateColor(gate: Gate, color: string | null): void {
    const circle = gate.svg?.querySelector("circle") as SVGCircleElement | null;
    if (!circle) return;
    if (color === null) {
      if (circle.style.fill.length > 0) circle.style.removeProperty("fill");
      if (circle.style.stroke.length > 0) circle.style.removeProperty("stroke");
      return;
    }
    if (circle.style.fill !== color) circle.style.fill = color;
    if (circle.style.stroke !== color) circle.style.stroke = color;
  }

    private setupFriendsToggleListeners(): void {
    this.teardownFriendsToggleListeners();

    this.boundFriendsBlockHandler = (event: Event) => {
      const rawTarget = event.target instanceof HTMLElement ? event.target : null;
      if (!rawTarget) return;

      const btn = rawTarget.closest<HTMLElement>(`.${RV.FRIENDS_TOGGLE_BTN}`);
      if (!btn || !this.containerEl.contains(btn)) return;

      event.stopPropagation();
    };

    this.boundFriendsClickHandler = (event: MouseEvent) => {
      const rawTarget = event.target instanceof HTMLElement ? event.target : null;
      if (!rawTarget) return;

      const btn = rawTarget.closest<HTMLElement>(`.${RV.FRIENDS_TOGGLE_BTN}`);
      if (!btn || !this.containerEl.contains(btn)) return;

      event.preventDefault();
      event.stopPropagation();

      this.isFriendsCollapsed = !this.isFriendsCollapsed;
      btn.textContent = this.isFriendsCollapsed ? RV.PLUS : RV.MINUS;
      this.applyFriendsVisibility(true);
      this.applySolvedLayout();
      this.requestRedraw();
    };

    this.containerEl.addEventListener("pointerdown", this.boundFriendsBlockHandler, true);
    this.containerEl.addEventListener("touchstart", this.boundFriendsBlockHandler, { capture: true, passive: false });
    this.containerEl.addEventListener("mousedown", this.boundFriendsBlockHandler, true);
    this.containerEl.addEventListener("click", this.boundFriendsClickHandler, true);
  }

  private teardownFriendsToggleListeners(): void {
    if (this.boundFriendsBlockHandler) {
      this.containerEl.removeEventListener("pointerdown", this.boundFriendsBlockHandler, true);
      this.containerEl.removeEventListener("touchstart", this.boundFriendsBlockHandler, true);
      this.containerEl.removeEventListener("mousedown", this.boundFriendsBlockHandler, true);
      this.boundFriendsBlockHandler = null;
    }
    if (this.boundFriendsClickHandler) {
      this.containerEl.removeEventListener("click", this.boundFriendsClickHandler, true);
      this.boundFriendsClickHandler = null;
    }
  }

  private mountFriendsToggleBtn(centerNote: Node, friendCount: number): void {
    const anchorEl = centerNote.div?.querySelector<HTMLElement>(`.${RV.LINKDIV}`);
    if (!anchorEl) return;

    anchorEl.querySelector(`.${RV.FRIENDS_TOGGLE_BTN}`)?.remove();

    const btn = createDiv({
      cls: RV.FRIENDS_TOGGLE_BTN,
      text: this.isFriendsCollapsed ? RV.PLUS : RV.MINUS,
    });
    btn.setAttribute("aria-label", `Toggle ${friendCount} friend nodes`);
    btn.setAttribute("title", `${friendCount} friends`);

    anchorEl.appendChild(btn);
  }

  private applyFriendsVisibility(hasFriends: boolean): void {
    this.containerEl.toggleClass("rv-no-left", !hasFriends || this.isFriendsCollapsed);
    for (const item of this.itemsByArea.left) {
      item.toggleClass(RV.FRIENDS_COLLAPSED, this.isFriendsCollapsed);
    }
  }



  // #endregion
}
