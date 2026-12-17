// src/view/ParentToggleManager.ts

import { Node } from "../data/Node.js";
import { RV } from "../utils/constants.js";

export class ParentToggleManager {
  private containerEl: HTMLElement;
  private onParentsToggled: () => void;

  private boundClickHandler: ((event: MouseEvent) => void) | null = null;
  private parentByBtn = new WeakMap<HTMLElement, Node>();
  private expandedParentPaths = new Set<string>();
  private parentNodes: Node[] = [];

  constructor(containerEl: HTMLElement, onParentsToggled: () => void) {
    this.containerEl = containerEl;
    this.onParentsToggled = onParentsToggled;
  }

  public setup(): void {
    this.teardown();

    this.boundClickHandler = (event: MouseEvent) => {
      const rawTarget = event.target instanceof HTMLElement ? event.target : null;
      if (!rawTarget) return;

      const btn = rawTarget.closest<HTMLElement>(`.${RV.PARENT_TOGGLE_BTN}`);
      if (!btn || !this.containerEl.contains(btn)) return;

      event.preventDefault();
      event.stopPropagation();
      this.onParentBtnClicked(btn);
    };

    this.containerEl.addEventListener("click", this.boundClickHandler, true);
  }

  public teardown(): void {
    if (this.boundClickHandler) {
      this.containerEl.removeEventListener("click", this.boundClickHandler, true);
      this.boundClickHandler = null;
    }
    this.expandedParentPaths.clear();
    this.parentNodes = [];
  }

  /**
   * 1. Monterer +/- knapper på foreldrenodene og setter standardtilstand (kollapset/utvidet).
   * Ved klikk på +/- beholdes eksisterende expandedParentPaths.
   */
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
      const anchorEl = parent.div?.querySelector<HTMLElement>(`.${RV.LINKDIV}`);
      if (!anchorEl) continue;

      anchorEl.querySelector(`.${RV.PARENT_TOGGLE_BTN}`)?.remove();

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

      this.parentByBtn.set(btn, parent);
      anchorEl.appendChild(btn);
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

    this.onParentsToggled();
  }
}
