import { Node } from "../data/Node.js";
import { RV } from "../utils/constants.js";

interface GroupState {
  notes: Node[];
  visibleCount: number;
}

export class GroupToggleManager {
  private containerEl: HTMLElement;
  private boundClickHandler: ((event: MouseEvent) => void) | null = null;
  private onRequestRedraw: () => void;
  private groupStateByBtn = new WeakMap<HTMLElement, GroupState>();

  constructor(containerEl: HTMLElement, onRequestRedraw: () => void) {
    this.containerEl = containerEl;
    this.onRequestRedraw = onRequestRedraw;
  }

  public setup(): void {
    this.teardown();

    this.boundClickHandler = (event: MouseEvent) => {
      const rawTarget = event.target instanceof HTMLElement ? event.target : null;
      if (!rawTarget) return;

      const btn = rawTarget.closest<HTMLElement>(`.${RV.PLUS_MINUS_BTN}`);
      if (!btn || !this.containerEl.contains(btn)) return;

      event.preventDefault();
      this.onPlusMinusBtnClicked(btn);
    };

    this.containerEl.addEventListener("click", this.boundClickHandler, true);
  }

  public teardown(): void {
    if (this.boundClickHandler) {
      this.containerEl.removeEventListener("click", this.boundClickHandler, true);
      this.boundClickHandler = null;
    }
  }

  public buildPlusMinusBtn(
    firstNoteDiv: HTMLElement,
    group: { tag: string; notes: Node[] },
    startsClosed: boolean,
    visibleCount: number
  ): HTMLElement {
    const count = group.notes.length.toString();
    const cleanTagName = group.tag === "untagged" ? "other" : group.tag.replace(/^#/, "");
    const button = firstNoteDiv.createDiv(RV.PLUS_MINUS_BTN);

    button.textContent = startsClosed
      ? `${RV.PLUS}${cleanTagName}(${count})`
      : `${RV.MINUS}${cleanTagName}(${count})`;
    button.setAttribute("data-count", count);
    button.setAttribute("data-tag", group.tag);
    button.setAttribute("data-link-tags", group.tag);

    // Arv tekst- og bakgrunnsfarge fra gruppens første node (SCL-styling)
    const leadNode = group.notes[0];
    if (leadNode) {
      if (leadNode.sclColor.length > 0) {
        button.style.setProperty("--rv-pill-fg", leadNode.sclColor);
      }
      if (leadNode.sclBgColor.length > 0) {
        button.style.setProperty("--rv-pill-bg", leadNode.sclBgColor);
      }
    }

    this.groupStateByBtn.set(button, {
      notes: group.notes,
      visibleCount,
    });

    return button;
  }

  public onPlusMinusBtnClicked(target: HTMLElement): void {
    const state = this.groupStateByBtn.get(target);
    if (!state) return;

    const items = state.notes
      .map((n) => n.div)
      .filter((div): div is HTMLElement => div !== null);

    if (items.length === 0) return;

    const isExpanding = (target.textContent ?? "").includes(RV.PLUS);
    const count = items.length.toString();
    const rawTag = target.getAttribute("data-tag") ?? "";
    const cleanTagName = rawTag === "untagged" ? "other" : rawTag.replace(/^#/, "");

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item) continue;

      if (isExpanding) {
        item.addClass("is-group-expanded");
        item.removeClass("hidden");
        item.removeClass("is-group-header-only");
      } else {
        item.removeClass("is-group-expanded");
        if (state.visibleCount === 0) {
          // 0 items: beholder første .item i DOM for å bære kategori-pillen, men skjuler dens .rv-linkdiv
          if (i === 0) {
            item.removeClass("hidden");
            item.addClass("is-group-header-only");
          } else {
            item.addClass("hidden");
            item.removeClass("is-group-header-only");
          }
        } else {
          item.removeClass("is-group-header-only");
          item.toggleClass("hidden", i >= state.visibleCount);
        }
      }
    }

    target.textContent = isExpanding
      ? `${RV.MINUS}${cleanTagName}(${count})`
      : `${RV.PLUS}${cleanTagName}(${count})`;

    this.onRequestRedraw();
  }
}
