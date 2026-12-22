// src/view/GraphLayoutSolver.ts

import { LayoutFlowMode } from "../SettingsManager";

export type AreaKey = "center" | "upper" | "left" | "right" | "lower";

export interface MeasuredNode {
  el: HTMLElement;
  width: number;
  height: number;
  isHidden: boolean;
}

export interface AreaLayoutResult {
  columns: HTMLElement[][];
  left: number;
  top: number;
  maxWidth: number;
  maxHeight: number;
  needsScrollX: boolean;
  needsScrollY: boolean;
}

export interface FullGraphLayout {
  areas: Record<AreaKey, AreaLayoutResult>;
}

interface BoxSize {
  width: number;
  height: number;
  columns: HTMLElement[][];
}

export class GraphLayoutSolver {
  private readonly edgePad = 10;
  private readonly stageGapY = 20;
  private readonly stageGapX = 16;
  private readonly colGap = 6;

  public solve(
    containerWidth: number,
    containerHeight: number,
    nodesByArea: Record<AreaKey, HTMLElement[]>,
    isItemHidden: (el: HTMLElement) => boolean,
    flowMode: LayoutFlowMode = "horizontal"
  ): FullGraphLayout {
    const W = Math.max(120, containerWidth);
    const H = Math.max(120, containerHeight);
    const isNarrow = W < 420; // Sidepanel eller mobil (iPhone)
    const aspectRatio = W / H;

    const measured = this.measureAll(nodesByArea, isItemHidden);

    const hasUpper = measured.upper.some((n) => !n.isHidden);
    const hasLeft = measured.left.some((n) => !n.isHidden);
    const hasRight = measured.right.some((n) => !n.isHidden);
    const hasLower = measured.lower.some((n) => !n.isHidden);

    const usableW = W - this.edgePad * 2;
    const usableH = H - this.edgePad * 2;

    // 1. Mål senter-boksen
    const centerBox = this.packArea(measured.center, 1, usableH * 0.35);
    const centerW = centerBox.width;
    const centerH = centerBox.height;

    // 2. Beregn UPPER sin foretrukne bredde først (slik at upper aldri mister sitt kompakte 2-kolonne layout!)
    const upperCols = this.chooseUpperOrLowerColumns(measured.upper, usableW, isNarrow, aspectRatio);
    let upperBox = this.packArea(measured.upper, upperCols, usableH * 0.35);

    // 3. Fordel breddebudsjett i midt-etasjen (left <-> center <-> right)
    const lowerVisibleCount = measured.lower.filter((n) => !n.isHidden).length;
    const isLowerSmall = !hasLower || lowerVisibleCount <= 6;

    const maxSideHeight =
      flowMode === "horizontal"
        ? !hasLeft && hasRight
          ? usableH * 0.40
          : usableH * 0.48
        : isLowerSmall
          ? usableH * 0.72
          : usableH * 0.55;

    let leftBudgetW = 0;
    let rightBudgetW = 0;

    if (hasLeft && hasRight) {
      const sidePool = Math.max(50, usableW - centerW - this.stageGapX * 2);
      leftBudgetW = sidePool * 0.44;
      rightBudgetW = sidePool * 0.56;
    } else if (hasLeft && !hasRight) {
      leftBudgetW = Math.max(50, usableW - centerW - this.stageGapX);
    } else if (!hasLeft && hasRight) {
      // Gi right restbredden, MEN reserver nok plass til at upper beholder sine kolonner ved siden av right!
      const maxRightWithoutSqueezingUpper = hasUpper
        ? Math.max(90, usableW - upperBox.width - this.stageGapX)
        : Math.max(90, usableW - centerW - this.stageGapX);
      rightBudgetW = Math.min(
        Math.max(50, usableW - centerW - this.stageGapX),
        maxRightWithoutSqueezingUpper
      );
    }

    const leftCols = this.chooseSideColumns(measured.left, leftBudgetW, isNarrow);
    const rightCols = this.chooseSideColumns(measured.right, rightBudgetW, isNarrow);

    const leftBox = this.packArea(measured.left, leftCols, maxSideHeight);
    const rightBox = this.packArea(measured.right, rightCols, maxSideHeight);

    // 4. Horisontal X for CENTER
    let centerX = (W - centerW) / 2;
    const halfAvailableSideW = Math.max(0, (W - centerW) / 2 - this.stageGapX - this.edgePad);

    if (!hasLeft && hasRight && rightBox.width > halfAvailableSideW) {
      const extraNeeded = Math.min(
        rightBox.width - halfAvailableSideW,
        Math.max(0, centerX - this.edgePad)
      );
      centerX -= extraNeeded;
    } else if (hasLeft && !hasRight && leftBox.width > halfAvailableSideW) {
      const extraNeeded = Math.min(
        leftBox.width - halfAvailableSideW,
        Math.max(0, W - this.edgePad - centerW - centerX)
      );
      centerX += extraNeeded;
    }

    // 5. Vurder størrelsen på LOWER for å avgjøre om side-area (right eller left) kan utvide seg ved siden av lower!
    const leftClampedH = hasLeft ? Math.min(leftBox.height, maxSideHeight) : 0;
    const rightClampedH = hasRight ? Math.min(rightBox.height, maxSideHeight) : 0;

       // 6. Vertikal forankring av LEFT og RIGHT relativt til CENTER:
    const canRightExtendBesideLower =
      hasRight && isLowerSmall && rightClampedH > centerH * 1.4 && flowMode !== "horizontal";
    const canLeftExtendBesideLower =
      !canRightExtendBesideLower &&
      hasLeft &&
      isLowerSmall &&
      leftClampedH > centerH * 1.4 &&
      flowMode !== "horizontal";

    // LEFT sentreres rundt center (slik at left + center danner en symmetrisk kjerne)
    const leftOffsetFromCenterY = !hasLeft
      ? 0
      : (centerH - leftClampedH) / 2;

    // Finn laveste punkt av center og left (gulvet i midt-etasjen)
    const leftBottomRelY = hasLeft ? leftOffsetFromCenterY + leftClampedH : centerH;
    const midStageFloorRelY = Math.max(centerH, leftBottomRelY);

    // RIGHT:
    // - Hvis right utvider seg ved siden av en liten lower: sentrer/fordel nedover
    // - Hvis right IKKE er høyere enn midt-etasjen: sentrer rundt center
    // - Hvis right ER høy (tar hele høyre upper + midt): la bunnen av right flukte med midStageFloorRelY
    //   slik at den vokser OPPOVER og ALDRI presser lower nedover med et gap under center/left!
    const rightOffsetFromCenterY = !hasRight
      ? 0
      : canRightExtendBesideLower
        ? (centerH - rightClampedH) / 2
        : rightClampedH <= midStageFloorRelY
          ? (centerH - rightClampedH) / 2
          : midStageFloorRelY - rightClampedH;

    const leftReachAboveCenter = hasLeft ? Math.max(0, -leftOffsetFromCenterY) : 0;
    const rightReachAboveCenter = hasRight ? Math.max(0, -rightOffsetFromCenterY) : 0;

    // 7. Foreløpig X for LEFT og RIGHT (for lomme-beregning av UPPER)
    const prelimLeftAllowedW = Math.max(0, centerX - this.stageGapX - this.edgePad);
    const prelimLeftActualW = Math.min(leftBox.width, prelimLeftAllowedW);
    const prelimLeftX = Math.max(this.edgePad, centerX - this.stageGapX - prelimLeftActualW);
    const prelimRightX = centerX + centerW + this.stageGapX;

        // 8. Vurder om UPPER (med sitt kompakte kolonneoppsett) får plass i lommen ved siden av høy side
    type UpperPlacement = "full-top" | "beside-right" | "beside-left";
    let upperPlacement: UpperPlacement = "full-top";

    if (hasUpper && rightReachAboveCenter > leftReachAboveCenter + 15) {
      const leftPocketW = prelimRightX - this.stageGapX - this.edgePad;
      if (upperBox.width <= leftPocketW + 4) {
        upperPlacement = "beside-right";
      }
    } else if (hasUpper && leftReachAboveCenter > rightReachAboveCenter + 15) {
      const rightPocketStart = prelimLeftX + prelimLeftActualW + this.stageGapX;
      const rightPocketW = W - this.edgePad - rightPocketStart;
      if (upperBox.width <= rightPocketW + 4) {
        upperPlacement = "beside-left";
      }
    }


    // 9. Pakk LOWER (tilpasser bredden dersom right eller left utvider seg ved siden av lower!)
    const lowerEffectiveMaxW = canRightExtendBesideLower
      ? Math.max(110, prelimRightX - this.stageGapX - this.edgePad)
      : canLeftExtendBesideLower
        ? Math.max(110, W - this.edgePad - (prelimLeftX + prelimLeftActualW + this.stageGapX))
        : usableW;

    const lowerCols = this.chooseUpperOrLowerColumns(
      measured.lower,
      lowerEffectiveMaxW,
      isNarrow || canRightExtendBesideLower || canLeftExtendBesideLower,
      lowerEffectiveMaxW / Math.max(100, usableH * 0.4)
    );
    const lowerBox = this.packArea(measured.lower, lowerCols, usableH * 0.65);

        // Beregn hvor langt opp over center UPPER trenger å ligge:
    let upperRequiredAboveCenter = 0;

    if (upperPlacement === "beside-right") {
      const clearOfLeftAndCenter = Math.max(0, leftReachAboveCenter);
      upperRequiredAboveCenter = hasUpper
        ? Math.max(rightReachAboveCenter, clearOfLeftAndCenter + this.stageGapY + upperBox.height)
        : Math.max(rightReachAboveCenter, clearOfLeftAndCenter);
    } else if (upperPlacement === "beside-left") {
      const clearOfRightAndCenter = Math.max(0, rightReachAboveCenter);
      upperRequiredAboveCenter = hasUpper
        ? Math.max(leftReachAboveCenter, clearOfRightAndCenter + this.stageGapY + upperBox.height)
        : Math.max(leftReachAboveCenter, clearOfRightAndCenter);
    } else {
      const sideReachAboveCenter = Math.max(leftReachAboveCenter, rightReachAboveCenter);
      upperRequiredAboveCenter = hasUpper
        ? sideReachAboveCenter + this.stageGapY + upperBox.height
        : sideReachAboveCenter;
    }

    const floorAboveLowerRelY = Math.max(
      centerH,
      hasLeft && !canLeftExtendBesideLower ? leftOffsetFromCenterY + leftClampedH : 0,
      hasRight && !canRightExtendBesideLower ? rightOffsetFromCenterY + rightClampedH : 0
    );

    const lowerClampedH = hasLower
      ? Math.min(
          lowerBox.height,
          Math.max(70, usableH - upperRequiredAboveCenter - floorAboveLowerRelY - this.stageGapY)
        )
      : 0;

    const totalBelowCenter = Math.max(
      floorAboveLowerRelY + (hasLower ? this.stageGapY + lowerClampedH : 0),
      hasLeft ? leftOffsetFromCenterY + leftClampedH : 0,
      hasRight ? rightOffsetFromCenterY + rightClampedH : 0
    );

    const totalClusterH = upperRequiredAboveCenter + totalBelowCenter;
    const clusterTopY = Math.max(this.edgePad, (H - totalClusterH) / 2);
    const centerY = clusterTopY + upperRequiredAboveCenter;

    // Plasser UPPER midt i det ledige rommet over center (eller stageGapY over center/side)
    const upperOffsetFromCenterY = -upperRequiredAboveCenter;

    // 11. Eksakte koordinater for UPPER, LEFT, RIGHT og LOWER
    const upperMaxW =
      upperPlacement === "beside-right"
        ? Math.max(85, prelimRightX - this.stageGapX - this.edgePad)
        : upperPlacement === "beside-left"
          ? Math.max(85, W - this.edgePad - (prelimLeftX + prelimLeftActualW + this.stageGapX))
          : usableW;

    const upperClampedW = Math.min(upperBox.width, upperMaxW);
    let upperX = centerX + centerW / 2 - upperClampedW / 2;

    if (upperPlacement === "beside-right") {
      upperX = this.clamp(upperX, this.edgePad, prelimRightX - this.stageGapX - upperClampedW);
    } else if (upperPlacement === "beside-left") {
      upperX = this.clamp(upperX, prelimLeftX + prelimLeftActualW + this.stageGapX, W - this.edgePad - upperClampedW);
    } else {
      upperX = this.clamp(upperX, this.edgePad, W - this.edgePad - upperClampedW);
    }

    const upperY = Math.max(this.edgePad, centerY + upperOffsetFromCenterY);

    const leftAllowedW = Math.max(0, centerX - this.stageGapX - this.edgePad);
    const leftActualW = Math.min(leftBox.width, leftAllowedW);
    const leftX = Math.max(this.edgePad, centerX - this.stageGapX - leftActualW);
    const leftY = Math.max(this.edgePad, centerY + leftOffsetFromCenterY);
    const leftAllowedH = Math.max(40, Math.min(leftClampedH, H - this.edgePad - leftY));

    const rightX = centerX + centerW + this.stageGapX;
    const rightAllowedW = Math.max(0, W - this.edgePad - rightX);
    const rightY = Math.max(this.edgePad, centerY + rightOffsetFromCenterY);
    const rightAllowedH = Math.max(40, Math.min(rightClampedH, H - this.edgePad - rightY));

    const lowerY = centerY + floorAboveLowerRelY + this.stageGapY;
    const lowerAllowedH = Math.max(60, H - this.edgePad - lowerY);
    const lowerClampedW = Math.min(lowerBox.width, lowerEffectiveMaxW);

    let lowerX = centerX + centerW / 2 - lowerClampedW / 2;
    if (canRightExtendBesideLower) {
      lowerX = this.clamp(lowerX, this.edgePad, prelimRightX - this.stageGapX - lowerClampedW);
    } else if (canLeftExtendBesideLower) {
      lowerX = this.clamp(lowerX, prelimLeftX + prelimLeftActualW + this.stageGapX, W - this.edgePad - lowerClampedW);
    } else {
      lowerX = this.clamp(lowerX, this.edgePad, W - this.edgePad - lowerClampedW);
    }

    return {
      areas: {
        center: {
          columns: centerBox.columns,
          left: Math.round(centerX),
          top: Math.round(centerY),
          maxWidth: Math.round(usableW),
          maxHeight: Math.round(H),
          needsScrollX: false,
          needsScrollY: false,
        },
        upper: {
          columns: upperBox.columns,
          left: Math.round(upperX),
          top: Math.round(upperY),
          maxWidth: Math.round(upperMaxW),
          maxHeight: Math.round(Math.max(40, centerY - this.edgePad)),
          needsScrollX: upperBox.width > upperMaxW + 2,
          needsScrollY: false,
        },
        left: {
          columns: leftBox.columns,
          left: Math.round(leftX),
          top: Math.round(leftY),
          maxWidth: Math.round(leftAllowedW),
          maxHeight: Math.round(leftAllowedH),
          needsScrollX: leftBox.width > leftAllowedW + 2,
          needsScrollY: leftBox.height > leftAllowedH + 2,
        },
        right: {
          columns: rightBox.columns,
          left: Math.round(rightX),
          top: Math.round(rightY),
          maxWidth: Math.round(rightAllowedW),
          maxHeight: Math.round(rightAllowedH),
          needsScrollX: rightBox.width > rightAllowedW + 2,
          needsScrollY: rightBox.height > rightAllowedH + 2,
        },
        lower: {
          columns: lowerBox.columns,
          left: Math.round(lowerX),
          top: Math.round(lowerY),
          maxWidth: Math.round(lowerEffectiveMaxW),
          maxHeight: Math.round(lowerAllowedH),
          needsScrollX: lowerBox.width > lowerEffectiveMaxW + 2,
          needsScrollY: lowerBox.height > lowerAllowedH + 2,
        },
      },
    };
  }

  // =========================================================================
  // KOLONNE-STRATEGIER
  // =========================================================================

  /**
   * Eksakte regler for UPPER og LOWER:
   * - 1 item -> 1 kolonne (sentrert)
   * - 2–8 items -> 2 kolonner
   * - 9–24 items -> 3 kolonner
   * - > 24 items -> 4 kolonner (og videre oppover ved enda større mengder)
   */
  private chooseUpperOrLowerColumns(
    nodes: MeasuredNode[],
    maxW: number,
    isNarrow: boolean,
    aspectRatio: number
  ): number {
    const visible = nodes.filter((n) => !n.isHidden);
    const count = visible.length;
    if (count <= 1) return 1;

    let desiredCols = 1;
    if (count <= 8) {
      desiredCols = 2;
    } else if (count <= 24) {
      desiredCols = 3;
    } else {
      desiredCols = Math.min(6, Math.ceil(count / 8)); // 25–32 -> 4 kolonner, osv.
    }

    // I et bredt rektangulært vindu kan vi legge til 1 ekstra kolonne for bredere balanse
    if (!isNarrow && aspectRatio > 1.2 && count >= 6) {
      desiredCols = Math.min(count, desiredCols + 1);
    }

    // I smalt vindu: tillat kolonner som passer, men hvis > 24 items kan den scrolle horisontalt fremfor å bli uendelig høy
    const avgW = this.averageWidth(visible);
    const maxFittingCols = Math.max(1, Math.floor((maxW + this.colGap) / (avgW + this.colGap)));

    if (count > 24) {
      return desiredCols; // Aktiverer has-scroll-x ved behov i smalt vindu
    }

    return Math.min(desiredCols, Math.max(2, maxFittingCols));
  }

  private chooseSideColumns(
    nodes: MeasuredNode[],
    budgetW: number,
    isNarrow: boolean,
    forceSingleUpToThree = false
  ): number {
    const visible = nodes.filter((n) => !n.isHidden);
    const count = visible.length;
    if (count <= 1 || budgetW <= 0) return 1;

    if (forceSingleUpToThree && count <= 3) {
      return 1;
    }

    const avgW = this.averageWidth(visible);
    const maxFittingCols = Math.max(1, Math.floor((budgetW + this.colGap) / (avgW + this.colGap)));

    if (isNarrow && maxFittingCols < 2) {
      return 1;
    }

    if (count <= 4) return 1;
    if (count <= 12) return Math.min(2, maxFittingCols);
    return Math.min(3, maxFittingCols);
  }

  // =========================================================================
  // MÅLING & PAKKING
  // =========================================================================

  private measureAll(
    nodesByArea: Record<AreaKey, HTMLElement[]>,
    isItemHidden: (el: HTMLElement) => boolean
  ): Record<AreaKey, MeasuredNode[]> {
    const result: Record<AreaKey, MeasuredNode[]> = {
      center: [],
      upper: [],
      left: [],
      right: [],
      lower: [],
    };

    const keys: AreaKey[] = ["center", "upper", "left", "right", "lower"];
    for (const key of keys) {
      for (const el of nodesByArea[key]) {
        const hidden = isItemHidden(el);
        if (hidden) {
          result[key].push({ el, width: 0, height: 0, isHidden: true });
          continue;
        }

        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const marginY =
          (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);

        result[key].push({
          el,
          width: Math.ceil(rect.width) || 90,
          height: Math.ceil(rect.height + marginY) || 26,
          isHidden: false,
        });
      }
    }

    return result;
  }

  private packArea(nodes: MeasuredNode[], colCount: number, targetMaxH: number): BoxSize {
    if (nodes.length === 0) {
      return { width: 0, height: 0, columns: [] };
    }

    const visibleNodes = nodes.filter((n) => !n.isHidden);
    if (visibleNodes.length === 0) {
      return {
        width: 0,
        height: 0,
        columns: [nodes.map((n) => n.el)],
      };
    }

    // Bygg enheter (hver synlig node + eventuelle skjulte gruppe-søsken som hører til den)
    const units: { nodes: MeasuredNode[]; height: number; width: number }[] = [];
    for (const node of nodes) {
      if (node.el.classList.contains("hidden") || node.isHidden) {
        if (units.length > 0) {
          units[units.length - 1]!.nodes.push(node);
        } else {
          units.push({ nodes: [node], height: 0, width: 0 });
        }
      } else {
        units.push({
          nodes: [node],
          height: node.height,
          width: node.width,
        });
      }
    }

    const k = Math.max(1, Math.min(colCount, units.length));
    const n = units.length;

    // Finn den eksakte oppdelingen i k kolonner som minimerer høyden på den høyeste kolonnen
    const prefixH: number[] = new Array(n + 1).fill(0);
    for (let i = 0; i < n; i++) {
      prefixH[i + 1] = prefixH[i]! + units[i]!.height;
    }

    const dp: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
    const split: number[][] = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
    dp[0]![0] = 0;

    for (let cols = 1; cols <= k; cols++) {
      for (let i = 1; i <= n; i++) {
        for (let j = cols - 1; j < i; j++) {
          const colH = prefixH[i]! - prefixH[j]!;
          const worst = Math.max(dp[cols - 1]![j]!, colH);
          if (worst < dp[cols]![i]!) {
            dp[cols]![i] = worst;
            split[cols]![i] = j;
          }
        }
      }
    }

    // Rekonstruer de optimale kolonnene baklengs
    const unitRanges: [number, number][] = [];
    let curr = n;
    for (let cols = k; cols >= 1; cols--) {
      const prev = split[cols]![curr]!;
      unitRanges.unshift([prev, curr]);
      curr = prev;
    }

    const columns: HTMLElement[][] = [];
    const colWidths: number[] = [];
    const colHeights: number[] = [];

    for (const [start, end] of unitRanges) {
      const colEls: HTMLElement[] = [];
      let w = 0;
      let h = 0;
      for (let u = start; u < end; u++) {
        const unit = units[u]!;
        for (const mn of unit.nodes) {
          colEls.push(mn.el);
        }
        w = Math.max(w, unit.width);
        h += unit.height;
      }
      columns.push(colEls);
      colWidths.push(w);
      colHeights.push(h);
    }

    const totalW =
      colWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, columns.length - 1) * this.colGap;
    const maxH = Math.max(0, ...colHeights);

    return {
      width: totalW,
      height: maxH,
      columns,
    };
  }

  private averageWidth(nodes: MeasuredNode[]): number {
    if (nodes.length === 0) return 90;
    const sum = nodes.reduce((acc, n) => acc + n.width, 0);
    return Math.max(50, sum / nodes.length);
  }

  private clamp(val: number, min: number, max: number): number {
    if (max < min) return min;
    return Math.max(min, Math.min(max, val));
  }
}
