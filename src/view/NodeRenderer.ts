import { Node } from "../data/Node.js";
import { SclBridge } from "../scl-bridge.js";
import { RV } from "../utils/constants.js";

export class NodeRenderer {
  private static truncateLabel(text: string, maxLength: number): string {
    if (maxLength <= 0) return text;
    const chars = Array.from(text);
    if (chars.length <= maxLength) return text;
    return `${chars.slice(0, maxLength).join("").trimEnd()}…`;
  }

  public static renderNodeElement(
    node: Node,
    areaContainer: HTMLElement,
    isCenter: boolean,
    sclBridge: SclBridge,
    maxLabelLength = 0
  ): HTMLElement {
    node.assignedArea = isCenter ? "center" : node.assignedArea;

    let itemDiv: HTMLElement | null = node.div;

    if (itemDiv) {
      itemDiv.innerHTML = "";
      itemDiv.className = "item";
    } else {
      itemDiv = createDiv({ cls: "item" });
      node.div = itemDiv;
    }

    if (node.isLooseRelation) {
      itemDiv.classList.add("rv-loose-relation");
    }

    itemDiv.setAttribute("data-note-path", node.path);

    const linkWrapper: HTMLElement = itemDiv.createDiv({ cls: RV.LINKDIV });
    node.linkDivRef = linkWrapper;

    const routingPath: string = node.path.endsWith(".md") ? node.path.slice(0, -3) : node.path;

    const linkEl: HTMLAnchorElement = createEl("a", {
      cls: `internal-link ${RV.A}`,
      attr: {
        "data-href": node.path,
        "href": routingPath,
        "draggable": "false",
      },
    });

    const fullText = node.displayText;
    const displayText = this.truncateLabel(fullText, maxLabelLength);

    if (displayText !== fullText) {
      linkEl.setAttribute("data-full-text", fullText);
      linkEl.setAttribute("data-truncated-text", displayText);
    }

    linkEl.textContent = displayText;
    sclBridge.styleLinkElement(linkEl, node.file, displayText);
    
    if (node.sclColor.length > 0) {
      linkWrapper.style.setProperty("--rv-badge-color", node.sclColor);
    } else {
      linkWrapper.style.removeProperty("--rv-badge-color");
    }

    node.friendGate.direction = node.assignedArea === "left" ? "right" : "left";

    node.upperGate.areaElement = areaContainer;
    node.lowerGate.areaElement = areaContainer;
    node.friendGate.areaElement = areaContainer;

    const topSVG: SVGSVGElement = node.upperGate.render();
    const bottomSVG: SVGSVGElement = node.lowerGate.render();
    const friendSVG: SVGSVGElement = node.friendGate.render();

    node.upperGate.svg = topSVG;
    node.lowerGate.svg = bottomSVG;
    node.friendGate.svg = friendSVG;

    linkWrapper.appendChild(topSVG);
    linkWrapper.appendChild(bottomSVG);

    if (node.friendGate.direction === "left") {
      linkWrapper.appendChild(friendSVG);
      linkWrapper.appendChild(linkEl);
    } else {
      linkWrapper.appendChild(linkEl);
      linkWrapper.appendChild(friendSVG);
    }

    return itemDiv;
  }
}
