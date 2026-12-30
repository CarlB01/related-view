import { setIcon, TFile } from "obsidian";
import RelatedViewPlugin from "../main.js";
import { RelationDirection, RelationWriter } from "../data/RelationWriter.js";
import { RV } from "../utils/constants.js";
import { NodeLinkSuggestModal } from "./NodeLinkSuggestModal.js";
import { DrawingUtils } from "../utils/DrawingUtils.js";

interface ActiveRadialSession {
  sourceFile: TFile;
  sourceItemEl: HTMLElement;
  anchorX: number;
  anchorY: number;
  selectedDirection: RelationDirection | null;
  hoveredTargetItemEl: HTMLElement | null;
  hoveredTargetGateEl: HTMLElement | null;
  hoveredTargetFile: TFile | null;
}

export class NodeRadialMenuManager {
  private containerEl: HTMLElement;
  private plugin: RelatedViewPlugin;
  private relationWriter: RelationWriter;
  private onGraphMutated: () => void;

  private pressTimerId: number | null = null;
  private pressStartX = 0;
  private pressStartY = 0;
  private suppressNextClick = false;

  private readonly touchHoldDelayMs = 500;
  private readonly mouseHoldDelayMs = 350;
  private readonly moveTolerancePx = 10;

  private session: ActiveRadialSession | null = null;
  private overlayEl: HTMLElement | null = null;
  private rubberHostEl: HTMLElement | null = null;
  private rubberSvgEl: SVGSVGElement | null = null;
  private rubberPathEl: SVGPathElement | null = null;
  private confirmPopoverEl: HTMLElement | null = null;

  public isActive(): boolean {
    return this.session !== null || this.confirmPopoverEl !== null || this.pressTimerId !== null;
  }

  constructor(
    containerEl: HTMLElement,
    plugin: RelatedViewPlugin,
    relationWriter: RelationWriter,
    onGraphMutated: () => void,
    _onTouchPreview?: (notePath: string | null) => void
  ) {
    this.containerEl = containerEl;
    this.plugin = plugin;
    this.relationWriter = relationWriter;
    this.onGraphMutated = onGraphMutated;
  }

  public setup(): void {
    // 1. Hindre native <a href="app://..."> drag-boks inni grafen og i utvidet skuffe-portal
    this.plugin.registerDomEvent(
      document,
      "dragstart",
      (event: DragEvent) => {
        if (event.shiftKey) return;
        const target = this.resolveEventElement(event.target);
        if (target && this.isInsideGraphOrPortal(target)) {
          event.preventDefault();
        }
      },
      true
    );

    // 2. Hold inne på en node for å åpne 3-veis port-kompass
    this.plugin.registerDomEvent(
      document,
      "pointerdown",
      (event: PointerEvent) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;

        const target = this.resolveEventElement(event.target);
        if (!target) return;

        if (this.confirmPopoverEl) {
          if (!this.confirmPopoverEl.contains(target)) {
            this.closeAll();
          }
          return;
        }

        const nodeItem = this.findNodeItem(target);
        if (!nodeItem) return;

        this.cancelPressTimer();
        this.pressStartX = event.clientX;
        this.pressStartY = event.clientY;

        const delay =
          event.pointerType === "touch"
            ? this.touchHoldDelayMs
            : this.mouseHoldDelayMs;

        this.pressTimerId = window.setTimeout(() => {
          this.pressTimerId = null;
          this.suppressNextClick = true;
          this.openCompassAt(nodeItem, this.pressStartX, this.pressStartY);
        }, delay);
      },
      true
    );

    // 3. Bevegelse: Avbryt timer ved scroll/bevegelse før åpning, eller oppdater kompass & gummistrikk
    this.plugin.registerDomEvent(
      window,
      "pointermove",
      (event: PointerEvent) => {
        if (this.pressTimerId !== null) {
          const dx = Math.abs(event.clientX - this.pressStartX);
          const dy = Math.abs(event.clientY - this.pressStartY);
          if (dx > this.moveTolerancePx || dy > this.moveTolerancePx) {
            this.cancelPressTimer();
          }
          return;
        }

        if (!this.session) return;
        this.handleDragMove(event.clientX, event.clientY);
      },
      true
    );

    // 4. Slipp: Oppå node = bekreft lenke | I løse luften = åpne [[-velger | Ingen dra = avbryt
    this.plugin.registerDomEvent(
      window,
      "pointerup",
      (event: PointerEvent) => {
        this.cancelPressTimer();
        if (!this.session) return;
        this.handleDragRelease(event.clientX, event.clientY);
      },
      true
    );

    this.plugin.registerDomEvent(
      window,
      "pointercancel",
      () => {
        this.cancelPressTimer();
        if (this.session) {
          this.closeAll();
        }
      },
      true
    );

    // 5. Blokker utilsiktet lenke-åpning rett etter hold-og-dra
    this.plugin.registerDomEvent(
      document,
      "click",
      (event: MouseEvent) => {
        if (!this.suppressNextClick) return;
        this.suppressNextClick = false;
        event.preventDefault();
        event.stopPropagation();
      },
      true
    );

    // 6. Escape lukker alt
    this.plugin.registerDomEvent(document, "keydown", (event: KeyboardEvent) => {
      if (event.key === "Escape" && (this.session || this.confirmPopoverEl)) {
        this.closeAll();
      }
    });
  }

  public teardown(): void {
    this.cancelPressTimer();
    this.closeAll();
  }

  public closeAll(): void {
    this.clearTargetHighlight();
    this.overlayEl?.remove();
    this.rubberHostEl?.remove();
    this.rubberSvgEl?.remove();
    this.confirmPopoverEl?.remove();

    this.overlayEl = null;
    this.rubberHostEl = null;
    this.rubberSvgEl = null;
    this.rubberPathEl = null;
    this.confirmPopoverEl = null;
    this.session = null;
  }

  private resolveEventElement(rawTarget: EventTarget | null): HTMLElement | null {
    if (rawTarget instanceof HTMLElement) return rawTarget;
    if (rawTarget instanceof Node && rawTarget.parentElement) {
      return rawTarget.parentElement;
    }
    return null;
  }

  private isInsideGraphOrPortal(el: HTMLElement): boolean {
    return (
      this.containerEl.contains(el) ||
      el.closest(".rv-drawer-portal") !== null
    );
  }

  private findNodeItem(target: HTMLElement): HTMLElement | null {
    if (!this.isInsideGraphOrPortal(target)) return null;

    if (
      target.closest(
        `.${RV.PLUS_MINUS_BTN}, .${RV.PARENT_TOGGLE_BTN}, .${RV.FRIENDS_TOGGLE_BTN}, .${RV.INFO_BTN}`
      )
    ) {
      return null;
    }

    const item = target.closest<HTMLElement>(`.${RV.ITEM}`);
    if (!item || !this.isInsideGraphOrPortal(item)) return null;

    const linkEl = item.querySelector<HTMLElement>(`.${RV.A}`);
    if (!linkEl) return null;

    return item;
  }

  private resolveFileFromItem(itemEl: HTMLElement): TFile | null {
    const linkEl = itemEl.querySelector<HTMLElement>(`.${RV.A}`);
    const path = linkEl?.getAttribute("data-href");
    if (!path) return null;

    const abstract = this.plugin.app.vault.getAbstractFileByPath(path);
    return abstract instanceof TFile ? abstract : null;
  }

  private openCompassAt(
    sourceItemEl: HTMLElement,
    clientX: number,
    clientY: number
  ): void {
    const sourceFile = this.resolveFileFromItem(sourceItemEl);
    if (!sourceFile) return;

    this.closeAll();

    const pad = 48;
    const anchorX = Math.max(pad, Math.min(window.innerWidth - pad, clientX));
    const anchorY = Math.max(pad, Math.min(window.innerHeight - pad, clientY));

    this.session = {
      sourceFile,
      sourceItemEl,
      anchorX,
      anchorY,
      selectedDirection: null,
      hoveredTargetItemEl: null,
      hoveredTargetGateEl: null,
      hoveredTargetFile: null,
    };

    // Gummistrikk-SVG-lag i viewporten (dekker både hovedgraf og utvidet skuffe-portal)
    const svgHost = document.body.createDiv({
      cls: `${RV.CONTAINER} rv-radial-svg-host`,
    });
    const svg = svgHost.createSvg("svg", {
      cls: "rv-radial-rubber-svg",
    });
    const path = svg.createSvg("path", {
      cls: "rv-radial-rubber-path",
    });
    this.rubberHostEl = svgHost;
    this.rubberSvgEl = svg;
    this.rubberPathEl = path;

    // Retnings-siktemerke i viewporten
    const overlay = document.body.createDiv({
      cls: `${RV.CONTAINER} rv-radial-compass`,
    });
    overlay.style.left = `${anchorX}px`;
    overlay.style.top = `${anchorY}px`;

    overlay.createDiv({ cls: "rv-radial-ring" });
    overlay.createDiv({ cls: "rv-radial-hub" });

    const cues: ReadonlyArray<{
      dir: RelationDirection;
      label: string;
      icon: string;
      cls: string;
    }> = [
      { dir: "parent", label: "Parent", icon: "chevron-up", cls: "is-north" },
      { dir: "child", label: "Child", icon: "chevron-down", cls: "is-south" },
      { dir: "friend", label: "Friend", icon: "chevron-left", cls: "is-west" },
    ];

    for (const cue of cues) {
      const marker = overlay.createDiv({
        cls: `rv-radial-cue ${cue.cls}`,
        attr: { "data-direction": cue.dir },
      });

      const iconWrap = marker.createSpan({ cls: "rv-radial-cue-icon" });
      setIcon(iconWrap, cue.icon);
      marker.createSpan({ cls: "rv-radial-cue-label", text: cue.label });
    }

    this.overlayEl = overlay;
  }

  private handleDragMove(clientX: number, clientY: number): void {
    if (!this.session) return;

    const dx = clientX - this.session.anchorX;
    const dy = clientY - this.session.anchorY;
    const dist = Math.hypot(dx, dy);

    // 1. Lås retning ut fra vinkel så snart man drar minst 18px i en retning
    if (dist >= 18 && dist <= 80) {
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      let nextDir: RelationDirection | null = null;

      if (angleDeg >= -135 && angleDeg < -45) {
        nextDir = "parent"; // Opp
      } else if (angleDeg >= 45 && angleDeg < 135) {
        nextDir = "child"; // Ned
      } else if (angleDeg >= 135 || angleDeg < -135) {
        nextDir = "friend"; // Venstre
      }

      if (nextDir && nextDir !== this.session.selectedDirection) {
        this.setActiveCue(nextDir);
      }
    }

    // 2. Sjekk om pekeren/fingeren holdes over en annen node i grafen eller portalen
    if (this.session.selectedDirection && dist > 30) {
      const targetItem = this.findNodeUnderPoint(clientX, clientY);
      if (targetItem && targetItem !== this.session.sourceItemEl) {
        if (targetItem !== this.session.hoveredTargetItemEl) {
          this.clearTargetHighlight();
          const targetFile = this.resolveFileFromItem(targetItem);
          if (targetFile) {
            targetItem.addClass("is-radial-drop-target");
            this.session.hoveredTargetItemEl = targetItem;
            this.session.hoveredTargetFile = targetFile;
            this.triggerHaptic(10);
          }
        }
      } else {
        this.clearTargetHighlight();
      }
    } else {
      this.clearTargetHighlight();
    }

    // 3. Tegn gummistrikk-linje + magnetisk snap og lys på mål-porten (gate)
    if (this.session.selectedDirection && this.rubberPathEl) {
      const p1 = { x: this.session.anchorX, y: this.session.anchorY };
      let p2 = { x: clientX, y: clientY };

      if (this.session.hoveredTargetItemEl) {
        const resolved = this.resolveTargetGate(
          this.session.hoveredTargetItemEl,
          this.session.selectedDirection
        );
        p2 = resolved.point;

        if (this.session.hoveredTargetGateEl !== resolved.gateEl) {
          this.session.hoveredTargetGateEl?.removeClass("is-radial-gate-target");
          resolved.gateEl?.addClass("is-radial-gate-target");
          this.session.hoveredTargetGateEl = resolved.gateEl;
        }
      }

      const fromDir =
        this.session.selectedDirection === "parent"
          ? "up"
          : this.session.selectedDirection === "child"
            ? "down"
            : "left";
      const toDir =
        fromDir === "up" ? "down" : fromDir === "down" ? "up" : "left";

      this.rubberPathEl.setAttribute(
        "d",
        DrawingUtils.buildDirectionalBezierD(p1, p2, fromDir, toDir)
      );
    }
  }

  private handleDragRelease(clientX: number, clientY: number): void {
    const current = this.session;
    if (!current) return;

    const dx = clientX - current.anchorX;
    const dy = clientY - current.anchorY;
    const dist = Math.hypot(dx, dy);

    const direction = current.selectedDirection;
    const sourceFile = current.sourceFile;
    const targetFile = current.hoveredTargetFile;

    this.closeAll();

    if (dist < 18 || !direction) {
      return;
    }

    if (targetFile && targetFile.path !== sourceFile.path) {
      this.triggerHaptic(16);
      this.openConfirmLinkPopover(sourceFile, targetFile, direction, clientX, clientY);
      return;
    }

    this.openSuggestModal(sourceFile, direction);
  }

  private setActiveCue(dir: RelationDirection): void {
    if (!this.session) return;
    this.session.selectedDirection = dir;
    this.triggerHaptic(12);

    if (!this.overlayEl) return;
    const markers = this.overlayEl.querySelectorAll<HTMLElement>(".rv-radial-cue");
    for (const marker of markers) {
      marker.toggleClass("is-selected", marker.getAttribute("data-direction") === dir);
    }
  }

  private findNodeUnderPoint(clientX: number, clientY: number): HTMLElement | null {
    const elements = document.elementsFromPoint(clientX, clientY);
    for (const el of elements) {
      if (!(el instanceof HTMLElement)) continue;
      const item = el.closest<HTMLElement>(`.${RV.ITEM}`);
      if (item && this.isInsideGraphOrPortal(item)) {
        return item;
      }
    }
    return null;
  }

  private clearTargetHighlight(): void {
    if (this.session?.hoveredTargetItemEl) {
      this.session.hoveredTargetItemEl.removeClass("is-radial-drop-target");
      this.session.hoveredTargetItemEl = null;
      this.session.hoveredTargetFile = null;
    }
    if (this.session?.hoveredTargetGateEl) {
      this.session.hoveredTargetGateEl.removeClass("is-radial-gate-target");
      this.session.hoveredTargetGateEl = null;
    }
  }

  private resolveTargetGate(
    targetItemEl: HTMLElement,
    direction: RelationDirection
  ): { point: { x: number; y: number }; gateEl: HTMLElement | null } {
    const gateSelector =
      direction === "parent"
        ? `.${RV.GATE_SVG}.down`
        : direction === "child"
          ? `.${RV.GATE_SVG}.up`
          : `.${RV.GATE_SVG}.left`;

    const gateEl = targetItemEl.querySelector<HTMLElement>(gateSelector);
    if (gateEl) {
      const r = gateEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        return {
          point: {
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
          },
          gateEl,
        };
      }
    }

    const linkEl = targetItemEl.querySelector<HTMLElement>(`.${RV.LINKDIV}`) ?? targetItemEl;
    const rect = linkEl.getBoundingClientRect();
    return {
      point: {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      },
      gateEl: null,
    };
  }

  private openConfirmLinkPopover(
    sourceFile: TFile,
    targetFile: TFile,
    direction: RelationDirection,
    clientX: number,
    clientY: number
  ): void {
    this.closeAll();

    const pop = document.body.createDiv({
      cls: `${RV.CONTAINER} rv-radial-confirm-popover`,
    });

    const dirText =
      direction === "parent"
        ? "Parent"
        : direction === "child"
          ? "Child"
          : "Friend";

    const msg = pop.createDiv({ cls: "rv-radial-confirm-text" });
    msg.createSpan({ text: "Link " });
    msg.createEl("strong", { text: targetFile.basename });
    msg.createSpan({ text: ` as ${dirText} of ` });
    msg.createEl("strong", { text: sourceFile.basename });
    msg.createSpan({ text: "?" });

    const actions = pop.createDiv({ cls: "rv-radial-confirm-actions" });

    const cancelBtn = actions.createEl("button", {
      cls: "rv-radial-confirm-cancel",
      text: "Cancel",
      attr: { type: "button" },
    });
    cancelBtn.addEventListener("click", () => this.closeAll());

    const confirmBtn = actions.createEl("button", {
      cls: "mod-cta rv-radial-confirm-ok",
      text: `Link ${dirText}`,
      attr: { type: "button" },
    });
    confirmBtn.addEventListener("click", async () => {
      this.closeAll();
      const ok = await this.relationWriter.addRelation(
        sourceFile,
        targetFile,
        direction
      );
      if (ok) {
        this.triggerHaptic(15);
        this.onGraphMutated();
      }
    });

    this.confirmPopoverEl = pop;

    const popRect = pop.getBoundingClientRect();
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - popRect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - popRect.height - margin);

    const safeLeft = Math.max(margin, Math.min(maxLeft, clientX - popRect.width / 2));
    const safeTop = Math.max(margin, Math.min(maxTop, clientY - popRect.height - 12));

    pop.style.left = `${safeLeft}px`;
    pop.style.top = `${safeTop}px`;
  }

  private openSuggestModal(sourceFile: TFile, direction: RelationDirection): void {
    new NodeLinkSuggestModal(
      this.plugin.app,
      sourceFile,
      direction,
      this.relationWriter,
      () => {
        this.onGraphMutated();
      }
    ).open();
  }

  private cancelPressTimer(): void {
    if (this.pressTimerId !== null) {
      window.clearTimeout(this.pressTimerId);
      this.pressTimerId = null;
    }
  }

  private triggerHaptic(durationMs: number): void {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(durationMs);
    }
  }
}
