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
import { DrawerExpandManager, ExpandableAreaName } from "./DrawerExpandManager.js";
import { ContextMenuManager } from "./ContextMenuManager.js";
import { ParentToggleManager } from "./ParentToggleManager.js";
import { AreaKey, GraphLayoutSolver } from "./GraphLayoutSolver.js";

type QuadrantName = "center" | "upper" | "left" | "lower" | "right";

export class AreaManager {
  containerEl: HTMLElement;
  backContainerSVG!: SVGSVGElement;
  center!: HTMLElement;
  left!: HTMLElement;
  right!: HTMLElement;
  upper!: HTMLElement;
  lower!: HTMLElement;

private layoutSolver = new GraphLayoutSolver();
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

  private isFriendsCollapsed = false;
  private boundFriendsBlockHandler: ((event: Event) => void) | null = null;
  private boundFriendsClickHandler: ((event: MouseEvent) => void) | null = null;

  private nodeElByPath = new Map<string, HTMLElement>();
  private readonly cornerEpsilon = 6;
  private readonly areaItemMaxBeforeCollapse = 20;
  private readonly groupItemMaxBeforeCollapse = 4;

  private isItemHidden(el: HTMLElement): boolean {
    return (
      el.classList.contains("hidden") ||
      el.classList.contains(RV.PARENT_COLLAPSED) ||
      el.classList.contains(RV.FRIENDS_COLLAPSED)
    );
  }
  
  constructor(graph: NetworkGraph, parentEl: HTMLElement, plugin: RelatedViewPlugin) {
    this.graph = graph;
    this.containerEl = parentEl;
    this.plugin = plugin;

    this.toggleManager = new GroupToggleManager(this.containerEl, () => {
      this.applySolvedLayout();
      this.drawerExpandManager.syncAfterReflow();
      this.requestRedraw();
    });

    this.parentToggleManager = new ParentToggleManager(this.containerEl, () => {
      this.rebuildRightItems();
      this.applySolvedLayout();
      this.drawerExpandManager.syncAfterReflow();
      this.requestRedraw();
    });

    this.popupManager = new PopupManager(this.containerEl, this.plugin);
    this.hoverManager = new HoverHighlightManager(this.containerEl, this.linkCache, this.nodeElByPath);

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
      () => this.plugin.settings.layoutFlowMode
    );


    // contextMenuManager
    this.contextMenuManager = new ContextMenuManager(
      this.containerEl,
      this.plugin,
      () => {
        this.graph.noteCache.clear();
        const activeFile = this.plugin.app.workspace.getActiveFile();
        if (activeFile) {
          // Samme fulle oppdatering som i SettingTab når displayAliases / groupsCollapsed endres
          const leafView = this.plugin.app.workspace.getLeavesOfType(RV.VIEW_TYPE)[0]?.view;
          if (leafView && "onFileChange" in leafView && typeof leafView.onFileChange === "function") {
            (leafView as { onFileChange(file: typeof activeFile): void }).onFileChange(activeFile);
          }
        }
        this.renderGraph();
      }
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

      if (!this.center?.isConnected) {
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
    this.teardownFriendsToggleListeners();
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

    this.drawerExpandManager.collapse();
    this.containerEl.empty();
    this.containerEl.className = `view-content ${RV.CONTAINER}`;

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

    for (const key of areaKeys) {
      const areaEl = areaMap[key];
      areaEl.style.removeProperty("max-width");
      areaEl.style.removeProperty("max-height");
      areaEl.empty();
      const tempCol = areaEl.createDiv({ cls: RV.COLUMNS });
      for (const item of this.itemsByArea[key]) {
        tempCol.appendChild(item);
      }
    }

    // Kjør solveren
    const solution = this.layoutSolver.solve(W, H, this.itemsByArea, (el) => this.isItemHidden(el), this.plugin.settings.layoutFlowMode);

    // Påfør ferdige kolonner og (left, top, maxWidth, maxHeight) på hvert område
    for (const key of Object.keys(areaMap) as AreaKey[]) {
      const areaEl = areaMap[key];
      const res = solution.areas[key];
      areaEl.empty();

      for (const colItems of res.columns) {
        const colDiv = areaEl.createDiv({ cls: RV.COLUMNS });
        for (const item of colItems) {
          colDiv.appendChild(item);
        }
      }

      areaEl.style.left = `${res.left}px`;
      areaEl.style.top = `${res.top}px`;
      areaEl.style.maxWidth = `${res.maxWidth}px`;
      areaEl.style.maxHeight = `${res.maxHeight}px`;
      areaEl.toggleClass("has-scroll-x", res.needsScrollX);
      areaEl.toggleClass("has-scroll-y", res.needsScrollY);
    }
  }

  private renderQuadrant(area: HTMLElement, collections: Node[][], areaName: QuadrantName) {
    area.empty(); 
    const totalNoteCount = collections.reduce((sum, col) => sum + col.length, 0);
    if (totalNoteCount === 0) return;

    const areaFragment = createFragment();
    const items = this.buildAreaItems(area, collections, totalNoteCount);
    this.distributeItemsIntoColumns(areaFragment, area, items, areaName);

    area.appendChild(areaFragment);
  }

    private rebuildRightQuadrant(): void {
    if (!this.right) return;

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
    this.renderQuadrant(this.right, collections, "right");
    this.updateNoRightClass();

    // Pakk kolonnene umiddelbart dersom right allerede er montert i DOM (ved +/- klikk)
    if (this.right.isConnected) {
      this.reflowArea(this.right, "right");
    }
  }

  private buildAreaItems(area: HTMLElement, collections: Node[][], totalNoteCount: number): HTMLElement[] {
    const items: HTMLElement[] = [];
    const isCenter = area === this.center;
    const maxLabelLength = this.plugin.settings.maxLabelLength;

    collections.forEach((collection, collectionIdx) => {
      if (collection.length === 0) return;

      const groupedData = this.graph.groupByFirstTag(collection);
      let isFirstInCollection = true;

      for (const group of groupedData) {
        const isCollapsible = group.notes.length > this.groupItemMaxBeforeCollapse && totalNoteCount > this.areaItemMaxBeforeCollapse;

        group.notes.forEach((node, index) => {
          const noteEl = NodeRenderer.renderNodeElement(node, area, isCenter, this.plugin.sclBridge, maxLabelLength);

          if (collectionIdx > 0 && isFirstInCollection) {
            noteEl.addClass(RV.COLLECTION_START);
            isFirstInCollection = false;
          }

          if (isCollapsible) {
            if (this.plugin.settings.groupsCollapsed) {
              if (index > 0) noteEl.addClass("hidden");
            } else {
              noteEl.addClass("is-group-expanded");
            }
          }

          if (node.div) {
            this.nodeElByPath.set(node.path, node.div);
          }

          items.push(noteEl);
        });

        if (isCollapsible) {
          const firstDiv = group.notes[0]?.div;
          if (firstDiv) {
            firstDiv.addClass(RV.FIRST_IN_GROUP);
            firstDiv.prepend(
              this.toggleManager.buildPlusMinusBtn(
                firstDiv,
                group,
                this.plugin.settings.groupsCollapsed
              )
            );
          }
        }
      }
    });

    return items;
  }
  
  public reflowArea(areaEl: HTMLElement, areaName: QuadrantName): void {
    const items = Array.from(areaEl.querySelectorAll<HTMLElement>(`.${RV.ITEM}`));
    if (items.length === 0) return;

    const fragment = createFragment();
    this.distributeItemsIntoColumns(fragment, areaEl, items, areaName);
    areaEl.querySelectorAll(`.${RV.COLUMNS}`).forEach(col => col.remove());
    areaEl.appendChild(fragment);
  }

  private distributeItemsIntoColumns(
    targetHost: HTMLElement | DocumentFragment,
    areaEl: HTMLElement,
    items: HTMLElement[],
    areaName: QuadrantName
  ): void {
    const visibleCount = items.reduce((count, el) => count + (this.isItemHidden(el) ? 0 : 1), 0);
    if (visibleCount === 0) {
      const hiddenCol = createDiv({ cls: RV.COLUMNS });
      for (const item of items) {
        hiddenCol.appendChild(item);
      }
      targetHost.appendChild(hiddenCol);
      return;
    }

    // 1. Center, upper og left har enkle, faste regler
    if (areaName === "center" || areaName === "upper" || areaName === "left") {
      const colCount = this.getFixedColumnCount(areaName, visibleCount);
      if (areaName === "upper") {
        this.containerEl.toggleClass("rv-upper-wide", colCount > 1);
        areaEl.toggleClass("is-scrolling", visibleCount > 12);
      }
      if (areaName === "left") {
        areaEl.toggleClass("is-tall", visibleCount >= 4);
      }
      this.packByCount(targetHost, items, visibleCount, colCount);
      return;
    }

    // 2. Lower og Right: Pakk etter tilgjengelig høyde i vinduet!
    const availableHeight = this.getAvailableAreaHeight(areaName);
    const columns = this.packByHeight(items, availableHeight, areaName);

    if (areaName === "lower") {
      areaEl.toggleClass("is-single-col", columns.length === 1);
      areaEl.toggleClass("is-scrolling", columns.length > 4);
    }

    for (const col of columns) {
      targetHost.appendChild(col);
    }
  }

  private getAvailableAreaHeight(areaName: "lower" | "right"): number {
    const containerRect = this.containerEl.getBoundingClientRect();
    const centerRect = this.center?.getBoundingClientRect();

    // Fallback hvis center ikke er målt ennå
    if (!centerRect || centerRect.height === 0) {
      return Math.max(80, Math.floor(containerRect.height * 0.44) - 16);
    }

    if (areaName === "lower") {
      // Faktisk ledig plass fra bunnen av center til bunnen av vinduet
      const spaceBelow = containerRect.bottom - centerRect.bottom - 28;
      return Math.max(80, Math.floor(spaceBelow));
    }

    // Right: faktisk ledig plass fra toppen av vinduet ned til bunnen av center
    const spaceAboveAndBeside = centerRect.bottom - containerRect.top - 24;
    return Math.max(80, Math.floor(spaceAboveAndBeside));
  }

  private packByHeight(
    items: HTMLElement[],
    maxColHeight: number,
    areaName: "lower" | "right"
  ): HTMLElement[] {
    // Mål faktiske høyder raskt i én samlet operasjon (ingen layout thrashing)
    const visibleItems = items.filter(el => !this.isItemHidden(el));
    const heights = new Map<HTMLElement, number>();

    // Midlertidig måle-container hvis nodene ikke er i DOM ennå
    const needsMeasure = visibleItems.some(el => el.offsetHeight === 0);
    let measureHost: HTMLElement | null = null;
    if (needsMeasure) {
      measureHost = this.containerEl.createDiv({
        cls: RV.COLUMNS,
        attr: { style: "position:absolute; visibility:hidden; pointer-events:none; width:9em;" },
      });
      for (const el of visibleItems) measureHost.appendChild(el);
    }

    for (const el of visibleItems) {
      heights.set(el, el.offsetHeight || 26);
    }

    measureHost?.remove();

    // Hvis alt får plass i 1–4 balanserte kolonner i lower, fordel jevnt i stedet for å tømme alt i kolonne 1
    const totalHeight = visibleItems.reduce((sum, el) => sum + (heights.get(el) ?? 26), 0);
    const minColsNeeded = Math.max(1, Math.ceil(totalHeight / maxColHeight));
    const targetCols = areaName === "lower" && visibleItems.length > 1
      ? Math.max(minColsNeeded, Math.min(4, Math.ceil(visibleItems.length / 4)))
      : minColsNeeded;

    const targetColHeight = Math.min(maxColHeight, Math.ceil(totalHeight / targetCols) + 12);

    const columns: HTMLElement[] = [createDiv({ cls: RV.COLUMNS })];
    let currentCol = columns[0]!;
    let currentHeight = 0;

    for (const item of items) {
      if (item.classList.contains("hidden")) {
        // Skjulte gruppe-søsken følger alltid forrige synlige node
        currentCol.appendChild(item);
        continue;
      }

      const itemH = heights.get(item) ?? 26;
      if (currentHeight > 0 && currentHeight + itemH > targetColHeight) {
        currentCol = createDiv({ cls: RV.COLUMNS });
        columns.push(currentCol);
        currentHeight = 0;
      }

      currentCol.appendChild(item);
      currentHeight += itemH;
    }

    return columns;
  }

  private getFixedColumnCount(areaName: "center" | "upper" | "left", visibleCount: number): number {
    if (areaName === "center") return 1;
    return visibleCount > 6 ? 2 : 1;
  }

  private packByCount(
    targetHost: HTMLElement | DocumentFragment,
    items: HTMLElement[],
    visibleCount: number,
    colCount: number
  ): void {
    const columns: HTMLElement[] = [];
    for (let i = 0; i < colCount; i++) {
      columns.push(createDiv({ cls: RV.COLUMNS }));
    }

    const firstCol = columns[0];
    if (!firstCol) return;

    const perCol = Math.max(1, Math.ceil(visibleCount / colCount));
    let visibleIdx = 0;
    let currentCol: HTMLElement = firstCol;

    for (const item of items) {
      if (!item.classList.contains("hidden")) {
        const colIndex = Math.min(Math.floor(visibleIdx / perCol), colCount - 1);
        currentCol = columns[colIndex] ?? firstCol;
        visibleIdx++;
      }
      currentCol.appendChild(item);
    }

    for (const col of columns) {
      targetHost.appendChild(col);
    }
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
        !this.isItemHidden(n.div)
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

  private updateNoRightClass(): void {
    const visibleRightItems = this.right
      ? Array.from(this.right.querySelectorAll<HTMLElement>(`.${RV.ITEM}`)).filter(
          (el) => !this.isItemHidden(el)
        ).length
      : 0;

    this.containerEl.toggleClass("rv-no-right", visibleRightItems === 0);
  }

  // #endregion
}
