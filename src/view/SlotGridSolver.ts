// src/view/SlotGridSolver.ts

export type AreaKey = "center" | "upper" | "left" | "right" | "lower";

export interface SlotBoxResult {
  columns: HTMLElement[][];
  left: number;
  top: number;
  width: number;
  height: number;
  maxAllowedHeight: number;
  colMaxWidth: number;
  needsScrollX: boolean;
  needsScrollY: boolean;
  isDeferredToPopup: boolean;
}

export interface SlotGridLayout {
  center: { el: HTMLElement; left: number; top: number; width: number; height: number };
  boxes: Record<"upper" | "left" | "right" | "lower", SlotBoxResult>;
}

interface NodeUnit {
  els: HTMLElement[];
  width: number;
  height: number;
}

export class SlotGridSolver {
  private readonly edgePad = 10;
  private getColGap(W: number): number {
    if (W < 360) return 2;
    if (W < 520) return 4;
    return 8;
  }
  private readonly upperGap = 26; // Økt luft mellom upper og center (plass til foreldre +/- knapper og streker)
  private readonly lowerGap = 30;

  public solve(
    W: number,
    H: number,
    itemsByArea: Record<AreaKey, HTMLElement[]>,
    isItemHidden: (el: HTMLElement) => boolean,
    flowMode: "horizontal" | "vertical" = "horizontal"
  ): SlotGridLayout {

    const colGap = this.getColGap(W);
    const usableW = Math.max(120, W - this.edgePad * 2);
    const usableH = Math.max(120, H - this.edgePad * 2);

    const centerEl = itemsByArea.center[0]!;
    const centerRect = centerEl.getBoundingClientRect();
    const centerW = Math.ceil(centerRect.width) || 90;
    const centerH = Math.ceil(centerRect.height) || 28;

    const upperUnits = this.buildUnits(itemsByArea.upper, isItemHidden);
    const leftUnits = this.buildUnits(itemsByArea.left, isItemHidden);
    const rightUnits = this.buildUnits(itemsByArea.right, isItemHidden);
    const lowerUnits = this.buildUnits(itemsByArea.lower, isItemHidden);

    const hasUpper = upperUnits.length > 0;
    const hasLeft = leftUnits.length > 0;
    const hasRight = rightUnits.length > 0;
    const hasLower = lowerUnits.length > 0;

    // 1. SLÅ FAST TOTALE SPOR (totalSlots) I VINDUET
    // Bruk en kompakt base-sporbredde (76–108px) slik at overgangen fra 3 til 4 kolonner skjer naturlig tidlig,
    // mens effectiveSlotW lenger ned fortsatt utvider kolonnene opptil 220px når det er plass!
    const allUnits = [...upperUnits, ...leftUnits, ...rightUnits, ...lowerUnits];
    const slotW =
      allUnits.length > 0
        ? Math.min(108, Math.max(76, Math.ceil(allUnits.reduce((s, u) => s + u.width, 0) / allUnits.length) + 6))
        : 92;

    const totalSlots = Math.max(1, Math.floor((usableW + colGap) / (slotW + colGap)));

    // 2. FORDEL SPOR-BUDSJETT PER OMRÅDE
    const canShowRight = hasRight && totalSlots >= 3;
    const isLowerLight = !hasLower || lowerUnits.length <= 4;

    const leftSpan = !hasLeft ? 0 : totalSlots >= 5 && leftUnits.length > 8 ? 2 : 1;
    const rightSpan = !canShowRight
      ? 0
      : (totalSlots >= 5 && rightUnits.length > 6) ||
          (totalSlots === 4 && isLowerLight && rightUnits.length > 4)
        ? 2
        : 1;

    // Ønsket antall kolonner i upper basert på mengde:
    let desiredUpperCols = 0;
    if (hasUpper) {
      if (upperUnits.length === 1) desiredUpperCols = 1;
      else if (upperUnits.length <= 8) desiredUpperCols = 2;
      else if (upperUnits.length <= 24) desiredUpperCols = 3;
      else desiredUpperCols = 4;
    }

    // Hvor mange spor er ledige mellom left og right i toppen?
    const freeSideBySideUpperSlots = Math.max(1, totalSlots - leftSpan - rightSpan);
    const leftNeedsUpperFlank = hasLeft && leftUnits.length >= 3;

    // Upper får aldri ta full bredde over right (siblings må alltid stå ved siden av parents i toppen!)
    const upperTakesTopFullWidth =
      hasUpper && !canShowRight && !leftNeedsUpperFlank && desiredUpperCols > freeSideBySideUpperSlots && totalSlots >= 3;

    const maxAvailableUpperCols = upperTakesTopFullWidth
      ? totalSlots
      : freeSideBySideUpperSlots;

    const upperSpan = !hasUpper ? 0 : Math.min(desiredUpperCols, maxAvailableUpperCols);

    // Beregn hvor mange spor hele klyngen trenger
    const midRowSlots = leftSpan + Math.max(1, upperTakesTopFullWidth ? 1 : upperSpan) + rightSpan;
    const activeSlots = Math.min(
      totalSlots,
      Math.max(upperSpan, midRowSlots, hasLower ? Math.min(totalSlots, lowerUnits.length) : 1)
    );

    // SKALER SPORBREDDEN (effectiveSlotW):
    // Hvis vinduet er bredere enn activeSlots * slotW, la sporene vide seg ut (opptil 220px per kolonne)
    // slik at f.eks. 2 kolonner i lower utnytter den ekstra bredden når du drar vinduet bredere!
    const maxComfortableSlotW = 220;
    const expandedSlotW = Math.floor((usableW - Math.max(0, activeSlots - 1) * colGap) / Math.max(1, activeSlots));
    const effectiveSlotW = Math.max(slotW, Math.min(maxComfortableSlotW, expandedSlotW));

    const gridW = activeSlots * effectiveSlotW + Math.max(0, activeSlots - 1) * colGap;
    const gridStartX = Math.round((W - gridW) / 2);

    const slotX = (colIdx: number) => gridStartX + colIdx * (effectiveSlotW + colGap);
    const spanW = (cols: number) =>
      Math.max(0, cols * effectiveSlotW + Math.max(0, cols - 1) * colGap);

    // 3. PLASSER SPOR HORISONTALT
    const leftStartCol = 0;
    const rightStartCol = activeSlots - rightSpan;
    const upperStartCol = upperTakesTopFullWidth
      ? Math.floor((activeSlots - upperSpan) / 2)
      : leftSpan + Math.floor((Math.max(1, activeSlots - leftSpan - rightSpan) - upperSpan) / 2);

    const leftW = spanW(leftSpan);
    const rightW = spanW(rightSpan);
    const upperW = spanW(upperSpan);

    // Center sentreres eksakt i vinduet når left og right er tomme,
    // eller midt mellom left og right når en eller begge er synlige!
    const midZoneLeft = hasLeft ? slotX(leftStartCol) + leftW + colGap : this.edgePad;
    const midZoneRight = canShowRight ? slotX(rightStartCol) - colGap : W - this.edgePad;

    const rawCenterX =
      !hasLeft && !canShowRight
        ? Math.round((W - centerW) / 2)
        : Math.round((midZoneLeft + midZoneRight - centerW) / 2);

    const centerX = this.clamp(rawCenterX, this.edgePad, W - this.edgePad - centerW);

    const upperLeft = this.clamp(
      Math.round(centerX + centerW / 2 - upperW / 2),
      hasLeft && leftNeedsUpperFlank ? slotX(leftStartCol) + leftW + colGap : this.edgePad,
      Math.max(
        this.edgePad,
        (canShowRight ? slotX(rightStartCol) - colGap : W - this.edgePad) - upperW
      )
    );

    // 4. BEREGN HØYDER & VERTIKAL PLASSERING (Basert på den FAKTISKE høyeste kolonnen, ikke snitt!)
    const isTallNarrow = H > W * 1.25;
    const maxUpperAllowedH = isTallNarrow
      ? Math.max(54, Math.floor(usableH * 0.34))
      : Math.max(60, Math.floor(usableH * 0.40));

    // +18 px i upper gir rom til parent +/- knappen og padding-bottom
    const actualUpperColH = hasUpper ? this.measurePackedHeight(upperUnits, upperSpan) + 18 : 0;
    const upperEstH = hasUpper
      ? Math.min(Math.max(36, actualUpperColH), maxUpperAllowedH)
      : 0;

    const rightEstH = canShowRight
      ? this.measurePackedHeight(rightUnits, rightSpan) + 10
      : 0;
    // I 3-kolonne-vindu tar right full høyde (slik at lower viker til 2 kolonner) så snart right har >= 3 items
    // eller høyden overstiger midt-etasjen; i bredere vinduer ved > 40% av høyden eller ingen lower.
    const rightTakesFullHeight =
      canShowRight &&
      (!hasLower ||
        (activeSlots <= 3 && rightUnits.length >= 3) ||
        rightEstH > usableH * 0.40);

    const lowerSpan = !hasLower
      ? 0
      : rightTakesFullHeight
        ? Math.max(1, activeSlots - rightSpan)
        : activeSlots;

    let desiredLowerCols = 0;
    if (hasLower) {
      if (lowerUnits.length === 1) desiredLowerCols = 1;
      else if (lowerUnits.length <= 8) desiredLowerCols = 2;
      else if (lowerUnits.length <= 24) desiredLowerCols = 3;
      else desiredLowerCols = 4;
    }
    const finalLowerCols = Math.min(desiredLowerCols, lowerSpan);
    const lowerW = spanW(lowerSpan);

    // +10 px sikkerhetsmargin på lower så nederste gate-sirkel og hover-glød aldri klippes!
    const actualLowerColH = hasLower ? this.measurePackedHeight(lowerUnits, finalLowerCols) + 10 : 0;
    const lowerEstH = hasLower
      ? Math.min(
          Math.max(44, actualLowerColH),
          Math.max(60, usableH - (hasUpper ? upperEstH + this.upperGap : 0) - centerH - this.lowerGap)
        )
      : 0;

    // Sentrer hele vertikalklyngen (upper + center + lower)
    const reservedTop = hasUpper ? upperEstH + this.upperGap : 0;
    const totalClusterH = reservedTop + centerH + (hasLower ? this.lowerGap + lowerEstH : 0);
    const clusterTopY = Math.max(this.edgePad, Math.round((H - totalClusterH) / 2));

    const upperTop = clusterTopY;
    const centerY = clusterTopY + reservedTop;
    const lowerTop = hasLower ? centerY + centerH + this.lowerGap : H - this.edgePad;

    // Left høyde & topp
    const leftTopBound =
      upperTakesTopFullWidth && hasUpper ? upperTop + upperEstH + this.upperGap : this.edgePad;
    const leftBottomBound = hasLower ? lowerTop - this.lowerGap : H - this.edgePad;
    const leftAvailH = Math.max(40, leftBottomBound - leftTopBound);
    const leftRawH = hasLeft ? Math.ceil(leftUnits.reduce((s, u) => s + u.height, 0) / Math.max(1, leftSpan)) + 6 : 0;
    const leftH = hasLeft ? Math.min(leftAvailH, Math.max(centerH, leftRawH)) : 0;
    const leftTop = hasLeft
      ? this.clamp(
          Math.round(centerY + centerH / 2 - leftH / 2),
          leftTopBound,
          Math.max(leftTopBound, leftBottomBound - leftH)
        )
      : leftTopBound;

    // Right høyde & topp: Alltid klar av upper i bredden, og dynamisk sentrert rundt upper+center når lav!
    const rightTopBound = this.edgePad;

    const rightBottomBound = rightTakesFullHeight
      ? hasLower
        ? lowerTop + Math.round(lowerEstH * 0.5)
        : H - this.edgePad
      : lowerTop - (hasLower ? this.lowerGap : 0);

    const rightAvailH = Math.max(40, rightBottomBound - rightTopBound);
    const rightH = canShowRight ? Math.min(rightAvailH, Math.max(centerH + 12, rightEstH)) : 0;

    // Sentrer right vertikalt rundt center-noden, klemt innenfor [rightTopBound, rightBottomBound]
    const rightTop = this.clamp(
      Math.round(centerY + centerH / 2 - rightH / 2),
      rightTopBound,
      Math.max(rightTopBound, rightBottomBound - rightH)
    );

    const rightMaxBottom = hasLower
      ? Math.max(lowerTop - this.lowerGap, lowerTop + Math.round(lowerEstH * 0.75))
      : H - this.edgePad;
    const rightMaxPossibleH = Math.max(40, rightMaxBottom - rightTop);
    const lowerMaxPossibleH = Math.max(40, H - this.edgePad - lowerTop);

    return {
      center: { el: centerEl, left: centerX, top: centerY, width: centerW, height: centerH },
      boxes: {
     upper: this.packBox(
          itemsByArea.upper,
          upperUnits,
          upperSpan,
          upperLeft,
          upperTop,
          upperW,
          upperEstH,
          maxUpperAllowedH,
          colGap,
          false, 
          flowMode
        ),
        left: this.packBox(
          itemsByArea.left,
          leftUnits,
          leftSpan,
          slotX(leftStartCol),
          leftTop,
          leftW,
          leftH,
          leftAvailH,
          colGap,
          false,
          flowMode
        ),
        right: this.packBox(
          itemsByArea.right,
          rightUnits,
          rightSpan,
          slotX(rightStartCol),
          rightTop,
          rightW,
          rightH,
          rightMaxPossibleH,
          colGap,
          hasRight && !canShowRight,
          flowMode
        ),
        lower: this.packBox(
          itemsByArea.lower,
          lowerUnits,
          finalLowerCols,
          slotX(0),
          lowerTop,
          lowerW,
          lowerEstH,
          lowerMaxPossibleH,
          colGap,
          false,
          flowMode
        ),
      },
    };
  }

  private packBox(
    allItems: HTMLElement[],
    visibleUnits: NodeUnit[],
    colCount: number,
    left: number,
    top: number,
    width: number,
    height: number,
    maxAllowedHeight: number,
    colGap: number,
    isDeferredToPopup: boolean,
    flowMode: "horizontal" | "vertical" = "horizontal"
  ): SlotBoxResult {
    if (visibleUnits.length === 0 || colCount <= 0 || isDeferredToPopup) {
      return {
        columns: [allItems],
        left: Math.round(left),
        top: Math.round(top),
        width: 0,
        height: 0,
        maxAllowedHeight: 0,
        colMaxWidth: 0,
        needsScrollX: false,
        needsScrollY: false,
        isDeferredToPopup,
      };
    }

    const cols = Math.max(1, Math.min(colCount, visibleUnits.length));
    const availablePerCol = Math.floor((width - Math.max(0, cols - 1) * colGap) / cols);
    const colMaxWidth = Math.max(76, Math.min(220, availablePerCol));

    if (flowMode === "vertical") {
      // VANNRETT ORGANISERING (rad for rad over cols kolonner) + VERTIKAL SCROLL
      const buckets: HTMLElement[][] = Array.from({ length: cols }, () => []);
      const colHeights: number[] = new Array(cols).fill(0);

      for (const u of visibleUnits) {
        let shortest = 0;
        for (let i = 1; i < cols; i++) {
          if (colHeights[i]! < colHeights[shortest]!) shortest = i;
        }
        buckets[shortest]!.push(...u.els);
        colHeights[shortest]! += u.height;
      }

      const placed = new Set(buckets.flat());
      for (const el of allItems) {
        if (!placed.has(el)) buckets[0]!.push(el);
      }

      const maxH = Math.max(0, ...colHeights);

      return {
        columns: buckets,
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
        maxAllowedHeight: Math.round(maxAllowedHeight),
        colMaxWidth,
        needsScrollX: false,
        needsScrollY: maxH > Math.max(height, maxAllowedHeight) + 2,
        isDeferredToPopup: false,
      };
    }

    // HORIZONTAL FLOW MODE: LODDRETT ORGANISERING (topp -> bunn per kolonne) + HORISONTAL SCROLL
    const colHeightLimit = Math.max(44, maxAllowedHeight - 8);
    const totalHeight = visibleUnits.reduce((sum, u) => sum + u.height, 0);
    const targetColH =
      totalHeight <= cols * colHeightLimit
        ? totalHeight / cols
        : colHeightLimit;

    const buckets: HTMLElement[][] = [[]];
    const colHeights: number[] =[0];
    let curCol = 0;

    for (const u of visibleUnits) {
      if (
        colHeights[curCol]! > 0 &&
        colHeights[curCol]! + u.height * (totalHeight <= cols * colHeightLimit ? 0.5 : 1) > targetColH
      ) {
        curCol++;
        buckets.push([]);
        colHeights.push(0);
      }
      buckets[curCol]!.push(...u.els);
      colHeights[curCol]! += u.height;
    }

    const placed = new Set(buckets.flat());
    for (const el of allItems) {
      if (!placed.has(el)) buckets[0]!.push(el);
    }

    const hasHorizontalOverflow = buckets.length > cols;
    const maxH = Math.max(0, ...colHeights);

    return {
      columns: buckets,
      left: Math.round(left),
      top: Math.round(top),
      width: Math.round(width),
      height: Math.round(height),
      maxAllowedHeight: Math.round(maxAllowedHeight),
      colMaxWidth,
      needsScrollX: hasHorizontalOverflow,
      needsScrollY: !hasHorizontalOverflow && maxH > Math.max(height, maxAllowedHeight) + 2,
      isDeferredToPopup: false,
    };
  }

  private buildUnits(allItems: HTMLElement[], isItemHidden: (el: HTMLElement) => boolean): NodeUnit[] {
    const units: NodeUnit[] = [];
    for (const el of allItems) {
      if (el.classList.contains("hidden")) {
        if (units.length > 0) units[units.length - 1]!.els.push(el);
        continue;
      }
      if (isItemHidden(el)) continue;

      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const marginY = (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
      units.push({
        els: [el],
        width: Math.ceil(rect.width) || 85,
        height: Math.ceil(rect.height + marginY) || 26,
      });
    }
    return units;
  }

  private clamp(val: number, min: number, max: number): number {
    if (max < min) return min;
    return Math.max(min, Math.min(max, val));
  }

  private measurePackedHeight(units: NodeUnit[], colCount: number): number {
    if (units.length === 0 || colCount <= 0) return 0;
    const cols = Math.max(1, Math.min(colCount, units.length));
    const colHeights: number[] = new Array(cols).fill(0);

    for (const u of units) {
      let shortest = 0;
      for (let i = 1; i < cols; i++) {
        if (colHeights[i]! < colHeights[shortest]!) shortest = i;
      }
      colHeights[shortest]! += u.height;
    }
    return Math.max(0, ...colHeights);
  }

}
