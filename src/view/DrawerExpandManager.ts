// src/view/ContextMenuManager.ts

import { Platform } from "obsidian";
import { RV } from "../utils/constants.js";
import { LayoutFlowMode } from "../SettingsManager.js";

export type ExpandableAreaName = "lower" | "right";

export class DrawerExpandManager {
  private containerEl: HTMLElement;
  private onRequestRedraw: () => void;

  private dwellTimer: number | null = null;
  private collapseTimer: number | null = null;
  private isExpanded = false;

  private activeAreaEl: HTMLElement | null = null;
  private activeAreaName: ExpandableAreaName | null = null;
  private pendingTargetEl: HTMLElement | null = null;

  private placeholderEl: HTMLElement | null = null;
  private originalParent: HTMLElement | null = null;
  private originalNextSibling: Node | null = null;
  private portalEl: HTMLElement | null = null;
  private portalBackdropEl: HTMLElement | null = null;
  private portalSvgEl: SVGSVGElement | null = null;
  private portalSvgHostEl: HTMLElement | null = null;

  private boundMouseMove: ((e: MouseEvent) => void) | null = null;
  private boundMouseLeave: ((e: MouseEvent) => void) | null = null;
  private onLinkClick: (path: string) => void;
  private onPlusMinusClick: (btn: HTMLElement) => void;
  private onItemHover: (notePath: string | null) => void;
  private boundPortalScroll = (): void => {
    this.onRequestRedraw();
  };

  private readonly collapseDelayMs = 220;

  public getPortalSvg(): SVGSVGElement | null {
    return this.portalSvgEl;
  }

  public getExpandedAreas(): ReadonlySet<ExpandableAreaName> {
    const areas = new Set<ExpandableAreaName>();
    if (this.isExpanded && this.activeAreaName !== null) {
      areas.add(this.activeAreaName);
    }
    return areas;
  }

  constructor(
    containerEl: HTMLElement,
    onRequestRedraw: () => void,
    onLinkClick: (path: string) => void,
    onPlusMinusClick: (btn: HTMLElement) => void,
    onItemHover: (notePath: string | null) => void,
    private readonly getDwellDelayMs: () => number,
    private readonly getFlowMode: () => LayoutFlowMode,
    private readonly onPortalExpand?: (
      areaEl: HTMLElement,
      areaName: ExpandableAreaName,
      maxPortalW: number,
      maxPortalH: number
    ) => void,
    private readonly onPortalCollapse?: () => void,
    private readonly isInteractionLocked?: () => boolean
  ) {
    this.containerEl = containerEl;
    this.onRequestRedraw = onRequestRedraw;
    this.onLinkClick = onLinkClick;
    this.onPlusMinusClick = onPlusMinusClick;
    this.onItemHover = onItemHover;
  }

  public setup(): void {
    this.teardown();
    if (Platform.isMobile) return;

    this.boundMouseMove = (event: MouseEvent) => {
      // Ikke lukk eller bytt portal mens brukeren drar en relasjonslinje eller bekrefter en lenke
      if (this.isInteractionLocked?.()) {
        this.cancelCollapseTimer();
        return;
      }

      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;

      // Sjekk om musen er inne i den åpne portalen
      if (
        this.isExpanded &&
        (this.portalEl?.contains(target) || Boolean(target.closest(".hover-popover")))
      ) {
        this.cancelCollapseTimer();
        return;
      }

      // Finn om musen peker på lower eller right inni containerEl
      const hoveredArea = this.containerEl.contains(target)
        ? target.closest<HTMLElement>(".rv-area.lower, .rv-area.right")
        : null;

      if (hoveredArea && !hoveredArea.classList.contains("rv-area-placeholder")) {
        this.cancelCollapseTimer();

        // Hvis musen flyttet seg til det andre området mens en portal var åpen, lukk den forrige først
        if (this.isExpanded && this.activeAreaEl !== hoveredArea) {
          this.collapse();
        }

        if (!this.isExpanded) {
          const delayMs = this.getDwellDelayMs();
          if (delayMs <= 0) {
            this.cancelDwellTimer();
            this.pendingTargetEl = null;
            return;
          }

          if (this.pendingTargetEl !== hoveredArea) {
            this.cancelDwellTimer();
            this.pendingTargetEl = hoveredArea;
          }

          if (this.dwellTimer === null && this.canExpand(hoveredArea)) {
            this.dwellTimer = window.setTimeout(() => {
              this.dwellTimer = null;
              this.pendingTargetEl = null;
              this.expand(hoveredArea);
            }, delayMs);
          }
        }
      } else {
        this.cancelDwellTimer();
        this.pendingTargetEl = null;

        if (this.isExpanded && this.collapseTimer === null) {
          this.collapseTimer = window.setTimeout(() => {
            this.collapseTimer = null;
            this.collapse();
          }, this.collapseDelayMs);
        }
      }
    };

    this.boundMouseLeave = (event: MouseEvent) => {
      if (this.isInteractionLocked?.()) {
        this.cancelCollapseTimer();
        return;
      }

      const related = event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null;
      if (
        related &&
        (this.portalEl?.contains(related) || Boolean(related.closest(".hover-popover")))
      ) {
        return;
      }

      this.cancelDwellTimer();
      this.pendingTargetEl = null;

      if (this.isExpanded && this.collapseTimer === null) {
        this.collapseTimer = window.setTimeout(() => {
          this.collapseTimer = null;
          this.collapse();
        }, this.collapseDelayMs);
      }
    };

    document.addEventListener("mousemove", this.boundMouseMove, { passive: true });
    this.containerEl.addEventListener("mouseleave", this.boundMouseLeave, { passive: true });
  }

  public teardown(): void {
    this.cancelDwellTimer();
    this.cancelCollapseTimer();
    this.pendingTargetEl = null;
    this.collapse();

    if (this.boundMouseMove) {
      document.removeEventListener("mousemove", this.boundMouseMove);
      this.boundMouseMove = null;
    }
    if (this.boundMouseLeave) {
      this.containerEl.removeEventListener("mouseleave", this.boundMouseLeave);
      this.boundMouseLeave = null;
    }
  }

  private resolveAreaName(areaEl: HTMLElement): ExpandableAreaName | null {
    if (areaEl.classList.contains("lower")) return "lower";
    if (areaEl.classList.contains("right")) return "right";
    return null;
  }

  private canExpand(areaEl: HTMLElement): boolean {
    if (this.getFlowMode() === "vertical") return false;

    const leftDrawer = this.containerEl.closest<HTMLElement>(".mod-left-split, .workspace-drawer.mod-left");
    if (!leftDrawer) return false;

    const isPeekStripe = areaEl.classList.contains("is-right-peek");
    const hasOverflowX = areaEl.scrollWidth > areaEl.clientWidth + 2;
    const hasOverflowY = areaEl.scrollHeight > areaEl.clientHeight + 2;
    return isPeekStripe || hasOverflowX || hasOverflowY;
  }

  private expand(areaEl: HTMLElement): void {
    const areaName = this.resolveAreaName(areaEl);
    if (!areaName || this.isExpanded || !this.canExpand(areaEl)) return;

    const parent = areaEl.parentElement;
    if (!parent) return;

        // 1. Mål eksakt posisjon på den FØRSTE kolonnen (.rv-columns) slik at den står på 0px hopp!
    const firstCol = areaEl.querySelector<HTMLElement>(`.${RV.COLUMNS}`);
    const rect = areaEl.getBoundingClientRect();
    const anchorRect = firstCol ? firstCol.getBoundingClientRect() : rect;
    const portalLeft = Math.max(rect.left, anchorRect.left); // <-- HER!
    const savedScrollLeft = areaEl.scrollLeft;
    const savedScrollTop = areaEl.scrollTop;
    const colWidth = firstCol?.getBoundingClientRect().width ?? 0;
    const computedColStyle = firstCol ? getComputedStyle(firstCol) : null;
    const exactPaddingLeft = computedColStyle?.paddingLeft ?? "";
    const exactPaddingRight = computedColStyle?.paddingRight ?? "";

    if (exactPaddingLeft && exactPaddingRight) {
      areaEl.style.setProperty("--rv-portal-col-pad-l", exactPaddingLeft);
      areaEl.style.setProperty("--rv-portal-col-pad-r", exactPaddingRight);
    }
    const colsRow = areaEl.querySelector<HTMLElement>(".rv-pyramid-cols-row");
    const computedGap = colsRow ? getComputedStyle(colsRow).columnGap : "";

    if (colWidth > 0) {
      // Bruk eksakt desimaltall (ikke Math.round!) så tekstbrytingen aldri endrer seg
      areaEl.style.setProperty("--rv-locked-col-width", `${colWidth}px`);
    }
    if (exactPaddingLeft && exactPaddingRight) {
      areaEl.style.setProperty("--rv-portal-col-pad-l", exactPaddingLeft);
      areaEl.style.setProperty("--rv-portal-col-pad-r", exactPaddingRight);
    }

    if (computedGap && computedGap !== "normal") {
      areaEl.style.setProperty("--rv-col-gap", computedGap);
    }

    // 2. Plassholder i skuffen så gridet ikke hopper
    const placeholder = createDiv({ cls: `rv-area ${areaName} rv-area-placeholder` });
    placeholder.style.width = `${rect.width}px`;
    placeholder.style.height = `${rect.height}px`;

    this.originalParent = parent;
    this.originalNextSibling = areaEl.nextSibling;
    this.placeholderEl = placeholder;
    this.activeAreaEl = areaEl;
    this.activeAreaName = areaName;

    parent.insertBefore(placeholder, areaEl);

    // 3. Bruk områdets faktiske høyde (rect.height) som gulv, slik at det ALDRI krymper ved åpning!
    const containerH = this.containerEl.clientHeight;
    const isNoUpper = this.containerEl.classList.contains("rv-no-upper");
    const heightRatio = areaName === "lower" ? (isNoUpper ? 0.78 : 0.44) : 0.48;
    const maxAvailableH = Math.max(Math.ceil(rect.height), Math.floor(containerH * heightRatio));

    // 4a. Bakgrunnslag bakerst
    const backdrop = document.body.createDiv({ cls: `${RV.CONTAINER} rv-drawer-portal-backdrop` });
    backdrop.style.top = `${anchorRect.top}px`;
    backdrop.style.left = `${portalLeft}px`; // <-- HER!
    backdrop.style.maxHeight = `${maxAvailableH}px`;
    this.portalBackdropEl = backdrop;

    // 4b. SVG-lerret i midten
    const svgHost = document.body.createDiv({ cls: `${RV.CONTAINER} rv-portal-svg-host` });
    const portalSvg = svgHost.createSvg("svg", { cls: RV.SVG_LAYER });
    this.portalSvgHostEl = svgHost;
    this.portalSvgEl = portalSvg;

    // 4c. Gjennomsiktig node-portal øverst
    const portal = document.body.createDiv({ cls: `${RV.CONTAINER} rv-drawer-portal` });
    portal.style.top = `${anchorRect.top}px`;
    portal.style.left = `${portalLeft}px`; // <-- HER!
    portal.style.maxHeight = `${maxAvailableH}px`;

    const inheritedNodeFont = this.containerEl.style.getPropertyValue("--rv-node-font");
    if (inheritedNodeFont) {
      portal.setCssProps({ "--rv-node-font": inheritedNodeFont });
    }
    
    portal.addEventListener("mouseover", (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>(`.${RV.ITEM}`) : null;
      const notePath = target?.getAttribute("data-note-path") ?? null;
      this.onItemHover(notePath);
    }, true);

    portal.addEventListener(
      "mouseout",
      (event: MouseEvent) => {
        const target =
          event.target instanceof HTMLElement
            ? event.target.closest<HTMLElement>(`.${RV.ITEM}`)
            : null;
        if (!target) return;

        const related =
          event.relatedTarget instanceof HTMLElement
            ? event.relatedTarget.closest<HTMLElement>(`.${RV.ITEM}`)
            : null;

        if (related === target) return;

        if (!related) {
          this.onItemHover(null);
        }
      },
      true
    );

    portal.addEventListener("click", (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;

      const plusMinusBtn = target.closest<HTMLElement>(`.${RV.PLUS_MINUS_BTN}`);
      if (plusMinusBtn) {
        event.preventDefault();
        event.stopPropagation();
        this.onPlusMinusClick(plusMinusBtn);
        return;
      }

      const linkEl = target.closest<HTMLElement>(`.${RV.A}`);
      if (linkEl) {
        event.preventDefault();
        event.stopPropagation();
        const path = linkEl.getAttribute("data-href");
        this.collapse();
        if (path) this.onLinkClick(path);
      }
    }, true);

    areaEl.style.maxHeight = `${maxAvailableH}px`;
    areaEl.style.minWidth = `${rect.width}px`;
    areaEl.addClass(RV.DRAWER_EXPANDED);

    portal.appendChild(areaEl);
    const maxPortalW = Math.min(Math.floor(window.innerWidth * 0.85), 960);

    this.onPortalExpand?.(areaEl, areaName, maxPortalW, maxAvailableH)
    areaEl.addEventListener("scroll", this.boundPortalScroll, { passive: true });
    areaEl.scrollLeft = savedScrollLeft;
    areaEl.scrollTop = savedScrollTop; 
    this.portalEl = portal;
    
    const pRect = portal.getBoundingClientRect();
    backdrop.style.width = `${pRect.width}px`;
    backdrop.style.height = `${pRect.height}px`;
    
    this.isExpanded = true;
    this.onRequestRedraw();
  }

  public syncAfterReflow(): void {
    if (!this.isExpanded || !this.activeAreaEl || !this.placeholderEl || !this.activeAreaName) return;

    // 1. Hvis området nå har kollapset og får god plass i original-størrelsen uten scroll, lukk hele portalen!
    const holderRect = this.placeholderEl.getBoundingClientRect();
    const contentHeight = this.activeAreaEl.scrollHeight;
    if (holderRect.height > 0 && contentHeight <= holderRect.height + 2) {
      this.collapse();
      return;
    }

    // 2. Hvis portalen fortsatt trengs (f.eks. fordi en gruppe ble UTVIDET), re-beregn kolonner og bakgrunn
    const maxPortalW = Math.min(Math.floor(window.innerWidth * 0.85), 960);
    const maxPortalH = parseFloat(this.activeAreaEl.style.maxHeight) || Math.floor(window.innerHeight * 0.5);
    this.onPortalExpand?.(this.activeAreaEl, this.activeAreaName, maxPortalW, maxPortalH);

    if (this.portalEl && this.portalBackdropEl && holderRect.width > 0) {
      this.portalEl.style.top = `${holderRect.top}px`;
      this.portalEl.style.left = `${holderRect.left}px`;
      this.portalBackdropEl.style.top = `${holderRect.top}px`;
      this.portalBackdropEl.style.left = `${holderRect.left}px`;

      const pRect = this.portalEl.getBoundingClientRect();
      this.portalBackdropEl.style.width = `${pRect.width}px`;
      this.portalBackdropEl.style.height = `${pRect.height}px`;
    }
  }

  public collapse(): void {
    if (!this.isExpanded || !this.activeAreaEl) return;

    const areaEl = this.activeAreaEl;
    areaEl.removeEventListener("scroll", this.boundPortalScroll);
    const savedScrollLeft = areaEl.scrollLeft;

    areaEl.removeClass(RV.DRAWER_EXPANDED);
    areaEl.style.removeProperty("height");
    areaEl.style.removeProperty("max-height");
    areaEl.style.removeProperty("min-width");
    areaEl.style.removeProperty("--rv-locked-col-width");
    areaEl.style.removeProperty("--rv-portal-col-pad-l");
    areaEl.style.removeProperty("--rv-portal-col-pad-r");

    if (this.originalParent) {
      this.originalParent.insertBefore(areaEl, this.originalNextSibling);
      areaEl.scrollLeft = savedScrollLeft;
    }

    this.onItemHover(null);
    this.portalEl?.remove();
    this.portalEl = null;
    this.portalBackdropEl?.remove();
    this.portalBackdropEl = null;
    this.portalSvgHostEl?.remove();
    this.portalSvgHostEl = null;
    this.portalSvgEl = null;
    this.placeholderEl?.remove();
    this.placeholderEl = null;
    this.activeAreaEl = null;
    this.activeAreaName = null;
    this.originalParent = null;
    this.originalNextSibling = null;
    this.isExpanded = false;
    this.onPortalCollapse?.();
    this.onRequestRedraw();
  }

  private cancelDwellTimer(): void {
    if (this.dwellTimer !== null) {
      window.clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }
  }

  private cancelCollapseTimer(): void {
    if (this.collapseTimer !== null) {
      window.clearTimeout(this.collapseTimer);
      this.collapseTimer = null;
    }
  }
}
