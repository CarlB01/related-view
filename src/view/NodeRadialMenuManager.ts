import { Platform, setIcon, TFile } from "obsidian";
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
  private suppressClickUntil = 0;

  private readonly touchHoldDelayMs = 380;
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
    private onTouchPreview?: (notePath: string | null) => void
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

    // 2. MOBIL (iPhone / iPad) vs DESKTOP (Mac / PC)
    if (Platform.isMobile) {
      this.plugin.registerDomEvent(
        this.containerEl,
        "pointerdown",
        (event: PointerEvent) => {
          if (event.pointerType !== "touch") return;

          const target = this.resolveEventElement(event.target);
          if (!target) return;

          if (this.confirmPopoverEl) {
            if (!this.confirmPopoverEl.contains(target)) {
              this.closeAll();
            }
            return;
          }

          const nodeItem = this.findNodeItem(target);
          if (!nodeItem) {
            // Trykk på bakgrunnen mens ringmeny er åpen -> lukk den
            if (this.session) this.closeAll();
            return;
          }

          // Hvis en gammel ringmeny sto åpen, lukk den først
          if (this.session) {
            this.closeAll();
          }

          const notePath = nodeItem.getAttribute("data-note-path");
          if (notePath) {
            this.onTouchPreview?.(notePath);
          }

          this.cancelPressTimer();
          this.pressStartX = event.clientX;
          this.pressStartY = event.clientY;

          // Fest lyttere DIREKTE på nodeItem (på iOS går touchmove/touchend til start-elementet!)
          const cleanupItemListeners = () => {
            nodeItem.removeEventListener("touchmove", onItemTouchMove, true);
            nodeItem.removeEventListener("touchend", onItemTouchEnd, true);
            nodeItem.removeEventListener("touchcancel", onItemTouchCancel, true);
            nodeItem.removeEventListener("pointermove", onItemPointerMove, true);
            nodeItem.removeEventListener("pointerup", onItemPointerUp, true);
          };

          const handleMoveCoords = (x: number, y: number, ev: Event) => {
            if (this.pressTimerId !== null) {
              const dx = Math.abs(x - this.pressStartX);
              const dy = Math.abs(y - this.pressStartY);
              if (dx > this.moveTolerancePx || dy > this.moveTolerancePx) {
                this.cancelPressTimer();
                this.onTouchPreview?.(null);
                cleanupItemListeners();
              }
              return;
            }

            if (!this.session) return;
            if (ev.cancelable) {
              ev.preventDefault();
              ev.stopPropagation();
            }
            this.handleDragMove(x, y);
          };

          const handleReleaseCoords = (x: number, y: number, ev: Event) => {
            this.cancelPressTimer();
            cleanupItemListeners();

            if (!this.session) {
              this.onTouchPreview?.(null);
              return;
            }
            if (ev.cancelable) {
              ev.preventDefault();
              ev.stopPropagation();
            }
            this.handleDragRelease(x, y);
          };

          const onItemTouchMove = (ev: TouchEvent) => {
            const t = ev.touches[0];
            if (t) handleMoveCoords(t.clientX, t.clientY, ev);
          };

          const onItemTouchEnd = (ev: TouchEvent) => {
            const t = ev.changedTouches[0];
            const x = t ? t.clientX : (this.session?.anchorX ?? this.pressStartX);
            const y = t ? t.clientY : (this.session?.anchorY ?? this.pressStartY);
            handleReleaseCoords(x, y, ev);
          };

          const onItemTouchCancel = () => {
            this.cancelPressTimer();
            this.onTouchPreview?.(null);
            cleanupItemListeners();
          };

          const onItemPointerMove = (ev: PointerEvent) => {
            if (ev.pointerType !== "touch") return;
            handleMoveCoords(ev.clientX, ev.clientY, ev);
          };

          const onItemPointerUp = (ev: PointerEvent) => {
            if (ev.pointerType !== "touch") return;
            handleReleaseCoords(ev.clientX, ev.clientY, ev);
          };

          nodeItem.addEventListener("touchmove", onItemTouchMove, { capture: true, passive: false });
          nodeItem.addEventListener("touchend", onItemTouchEnd, { capture: true, passive: false });
          nodeItem.addEventListener("touchcancel", onItemTouchCancel, { capture: true, passive: true });
          nodeItem.addEventListener("pointermove", onItemPointerMove, { capture: true, passive: false });
          nodeItem.addEventListener("pointerup", onItemPointerUp, { capture: true, passive: false });

          this.pressTimerId = window.setTimeout(() => {
            this.pressTimerId = null;
            this.suppressClickUntil = Date.now() + 400;
            this.onTouchPreview?.(null);
            this.openCompassAt(nodeItem, this.pressStartX, this.pressStartY);
          }, this.touchHoldDelayMs);
        },
        { passive: true }
      );
    } else {  
      // DESKTOP (Mac / PC): Den fungerende koden 100 % uendret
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

          this.pressTimerId = window.setTimeout(() => {
            this.pressTimerId = null;
            this.suppressClickUntil = Date.now() + 400;
            this.openCompassAt(nodeItem, this.pressStartX, this.pressStartY);
          }, this.mouseHoldDelayMs);
        },
        true
      );

      this.plugin.registerDomEvent(
        window,
        "pointermove",
        (event: PointerEvent) => {
          if (event.pointerType === "mouse") {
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
          }
        },
        true
      );

      this.plugin.registerDomEvent(
        window,
        "pointerup",
        (event: PointerEvent) => {
          if (event.pointerType !== "mouse") return;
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
    }

    // 3. Blokker utilsiktet lenke-åpning rett etter hold-og-dra (kun inni grafen og innen 400 ms)
    this.plugin.registerDomEvent(
      document,
      "click",
      (event: MouseEvent) => {
        if (Date.now() > this.suppressClickUntil) return;
        this.suppressClickUntil = 0;
        const target = this.resolveEventElement(event.target);
        if (target && this.isInsideGraphOrPortal(target)) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true
    );

    // 4. Escape lukker alt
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

    const hostEl = Platform.isMobile ? this.containerEl : document.body;
    const hostRect = Platform.isMobile
      ? this.containerEl.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };

    const pad = 48;
    const anchorX = Math.max(
      hostRect.left + pad,
      Math.min(hostRect.left + hostRect.width - pad, clientX)
    );
    const anchorY = Math.max(
      hostRect.top + pad,
      Math.min(hostRect.top + hostRect.height - pad, clientY)
    );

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
    const svgHost = hostEl.createDiv({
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
    const overlay = hostEl.createDiv({
      cls: `${RV.CONTAINER} rv-radial-compass`,
    });
    overlay.style.left = `${anchorX - hostRect.left}px`;
    overlay.style.top = `${anchorY - hostRect.top}px`;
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
      const hostRect = Platform.isMobile
        ? this.containerEl.getBoundingClientRect()
        : { left: 0, top: 0 };

      const p1 = {
        x: this.session.anchorX - hostRect.left,
        y: this.session.anchorY - hostRect.top,
      };
      let p2 = {
        x: clientX - hostRect.left,
        y: clientY - hostRect.top,
      };

      if (this.session.hoveredTargetItemEl) {
        const resolved = this.resolveTargetGate(
          this.session.hoveredTargetItemEl,
          this.session.selectedDirection
        );
        p2 = {
          x: resolved.point.x - hostRect.left,
          y: resolved.point.y - hostRect.top,
        };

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
      if (!el.instanceOf(HTMLElement)) continue;
      const item = el.closest<HTMLElement>(`.${RV.ITEM}`);
      if (item && this.isInsideGraphOrPortal(item)) {
        return item;
      }
    }

    // iOS fallback: sjekk direkte mot getBoundingClientRect() på synlige noder i grafen
    const allItems = this.containerEl.querySelectorAll<HTMLElement>(`.${RV.ITEM}`);
    for (const item of allItems) {
      if (item.classList.contains("hidden") || item.classList.contains("is-group-header-only")) {
        continue;
      }
      const targetBox = item.querySelector<HTMLElement>(`.${RV.LINKDIV}`) ?? item;
      const rect = targetBox.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      // Gi en liten, behagelig finger-margin (6px) rundt noden på touch
      const pad = 6;
      if (
        clientX >= rect.left - pad &&
        clientX <= rect.right + pad &&
        clientY >= rect.top - pad &&
        clientY <= rect.bottom + pad
      ) {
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

    const hostEl = Platform.isMobile ? this.containerEl : document.body;
    const hostRect = Platform.isMobile
      ? this.containerEl.getBoundingClientRect()
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };

    const pop = hostEl.createDiv({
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
    
    confirmBtn.addEventListener("click", () => {
      void (async () => {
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
      })();
    });

    this.confirmPopoverEl = pop;

    const popRect = pop.getBoundingClientRect();
    const margin = 8;
    const maxLeft = Math.max(margin, window.innerWidth - popRect.width - margin);
    const maxTop = Math.max(margin, window.innerHeight - popRect.height - margin);

    const safeLeft = Math.max(
      margin,
      Math.min(maxLeft, clientX - hostRect.left - popRect.width / 2)
    );
    const safeTop = Math.max(
      margin,
      Math.min(maxTop, clientY - hostRect.top - popRect.height - 12)
    );
    
    pop.style.left = `${safeLeft}px`;
    pop.style.top = `${safeTop}px`;
  }

  private openSuggestModal(sourceFile: TFile, direction: RelationDirection): void {
    this.suppressClickUntil = 0;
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
