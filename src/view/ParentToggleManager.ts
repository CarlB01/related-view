// src/view/ParentToggleManager.ts

import { Node } from "../data/Node.js";
import { RV } from "../utils/constants.js";

export class ParentToggleManager {
  private containerEl: HTMLElement;
  private onParentsToggled: () => void;

  private boundClickHandler: ((event: MouseEvent) => void) | null = null;
  private boundBlockHandler: ((event: Event) => void) | null = null; // <-- NYTT FELT
  private parentByBtn = new WeakMap<HTMLElement, Node>();
  private expandedParentPaths = new Set<string>();
  private parentNodes: Node[] = [];

  constructor(containerEl: HTMLElement, onParentsToggled: () => void) {
    this.containerEl = containerEl;
    this.onParentsToggled = onParentsToggled;
  }

  public setup(): void {
    this.teardown();

    // Stopp pointerdown / touchstart / mousedown slik at Obsidian aldri åpner lenken på iOS
    this.boundBlockHandler = (event: Event) => {
      const rawTarget = event.target instanceof HTMLElement ? event.target : null;
      if (!rawTarget) return;

      const btn = rawTarget.closest<HTMLElement>(`.${RV.PARENT_TOGGLE_BTN}`);
      if (!btn || !this.containerEl.contains(btn)) return;

      event.stopPropagation();
    };

    this.boundClickHandler = (event: MouseEvent) => {
      const rawTarget = event.target instanceof HTMLElement ? event.target : null;
      if (!rawTarget) return;

      const btn = rawTarget.closest<HTMLElement>(`.${RV.PARENT_TOGGLE_BTN}`);
      if (!btn || !this.containerEl.contains(btn)) return;

      event.preventDefault();
      event.stopPropagation();
      this.onParentBtnClicked(btn);
    };

    this.containerEl.addEventListener("pointerdown", this.boundBlockHandler, true);
    this.containerEl.addEventListener("touchstart", this.boundBlockHandler, { capture: true, passive: false });
    this.containerEl.addEventListener("mousedown", this.boundBlockHandler, true);
    this.containerEl.addEventListener("click", this.boundClickHandler, true);
  }

  public teardown(): void {
    if (this.boundBlockHandler) {
      this.containerEl.removeEventListener("pointerdown", this.boundBlockHandler, true);
      this.containerEl.removeEventListener("touchstart", this.boundBlockHandler, true);
      this.containerEl.removeEventListener("mousedown", this.boundBlockHandler, true);
      this.boundBlockHandler = null;
    }
    if (this.boundClickHandler) {
      this.containerEl.removeEventListener("click", this.boundClickHandler, true);
      this.boundClickHandler = null;
    }
    this.expandedParentPaths.clear();
    this.parentNodes = [];
  }

  public syncParentButtons(
    parents: readonly Node[],
    allRightSiblings: readonly Node[],
    startCollapsed: boolean,
    resetState: boolean
  ): void {
    if (resetState) {
      this.expandedParentPaths.clear();
    }
    this.parentNodes = [...parents];

    for (const parent of this.parentNodes) {
      const parentItemEl = parent.div;
      const anchorEl = parentItemEl?.querySelector<HTMLElement>(`.${RV.LINKDIV}`);
      if (!parentItemEl || !anchorEl) continue;

      anchorEl.querySelector(`.${RV.PARENT_TOGGLE_BTN}`)?.remove();
      parentItemEl.classList.remove("has-parent-toggle");

      const matchingSiblings = allRightSiblings.filter((sib) =>
        sib.relations.parents.has(parent)
      );

      if (matchingSiblings.length === 0) continue;

      if (resetState && !startCollapsed) {
        this.expandedParentPaths.add(parent.path);
      }

      const isExpanded = this.expandedParentPaths.has(parent.path);
      const btn = createDiv({
        cls: RV.PARENT_TOGGLE_BTN,
        text: isExpanded ? RV.MINUS : RV.PLUS,
      });
      btn.setAttribute("aria-label", `Toggle ${matchingSiblings.length} sibling nodes`);
      btn.setAttribute("title", `${matchingSiblings.length} siblings`);
      btn.setAttribute("data-sibling-count", String(matchingSiblings.length));
      btn.setAttribute("data-expanded", String(isExpanded));

      this.parentByBtn.set(btn, parent);
      anchorEl.appendChild(btn);
      parentItemEl.classList.add("has-parent-toggle");
    }
  }

  /**
   * 2. Filtrerer en samling søsken (f.eks. harde eller løse) basert på hvilke foreldre som er utvidet.
   */
  public filterVisibleSiblings(siblings: readonly Node[]): Node[] {
    return siblings.filter((sibling) => {
      const activeParentsInUpper = this.parentNodes.filter((p) =>
        sibling.relations.parents.has(p)
      );

      // Søsken uten tilknytning til en forelder i upper (f.eks. løse relasjoner) vises alltid
      if (activeParentsInUpper.length === 0) {
        return true;
      }

      // Synlig dersom minst én av dets foreldre er utvidet
      return activeParentsInUpper.some((p) => this.expandedParentPaths.has(p.path));
    });
  }

  private onParentBtnClicked(btn: HTMLElement): void {
    const parent = this.parentByBtn.get(btn);
    if (!parent) return;

    const willExpand = !this.expandedParentPaths.has(parent.path);
    if (willExpand) {
      this.expandedParentPaths.add(parent.path);
      btn.textContent = RV.MINUS;
    } else {
      this.expandedParentPaths.delete(parent.path);
      btn.textContent = RV.PLUS;
    }

    btn.setAttribute("data-expanded", String(willExpand));
    this.onParentsToggled();
  }

  public setCompactCountMode(showCounts: boolean): void {
    const btns = this.containerEl.querySelectorAll<HTMLElement>(`.${RV.PARENT_TOGGLE_BTN}`);
    for (const btn of btns) {
      const count = btn.getAttribute("data-sibling-count") ?? "";
      const isExpanded = btn.getAttribute("data-expanded") === "true";

      if (showCounts && count.length > 0) {
        btn.textContent = count;
        btn.addClass("is-count-badge");
        btn.style.pointerEvents = "none"; // Ikke la brukeren klikke på +/- når right uansett er skjult
      } else {
        btn.textContent = isExpanded ? RV.MINUS : RV.PLUS;
        btn.removeClass("is-count-badge");
        btn.style.removeProperty("pointer-events");
      }
    }
  }
}
