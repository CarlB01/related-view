// src/view/ContextMenuManager.ts

import { Menu, Platform } from "obsidian";
import RelatedViewPlugin from "../main.js";
import { RV } from "../utils/constants.js";

export class ContextMenuManager {
  private containerEl: HTMLElement;
  private plugin: RelatedViewPlugin;
  private onSettingsChanged: () => void;

  private touchTimerId: number | null = null;
  private touchStartX = 0;
  private touchStartY = 0;
  private readonly longPressDelayMs = 500;
  private readonly moveTolerancePx = 10;

  constructor(
    containerEl: HTMLElement,
    plugin: RelatedViewPlugin,
    onSettingsChanged: () => void
  ) {
    this.containerEl = containerEl;
    this.plugin = plugin;
    this.onSettingsChanged = onSettingsChanged;
  }

  public setup(): void {
    // 1. Desktop (høyreklikk / Ctrl+klikk) + standard mobil contextmenu
    this.plugin.registerDomEvent(this.containerEl, "contextmenu", (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target || !this.isBackgroundTarget(target)) return;

      event.preventDefault();
      event.stopPropagation();
      this.openBackgroundMenu(event);
    });

    // 2. Mobil/iPhone long-press fallback (hvis WebKit ikke fyrer contextmenu i sidedock)
    if (Platform.isMobile) {
      this.plugin.registerDomEvent(
        this.containerEl,
        "pointerdown",
        (event: PointerEvent) => {
          if (event.pointerType !== "touch") return;
          const target = event.target instanceof HTMLElement ? event.target : null;
          if (!target || !this.isBackgroundTarget(target)) return;

          this.cancelTouchTimer();
          this.touchStartX = event.clientX;
          this.touchStartY = event.clientY;

          this.touchTimerId = window.setTimeout(() => {
            this.touchTimerId = null;
            if (navigator.vibrate) navigator.vibrate(15);
            this.openBackgroundMenuAtPosition(this.touchStartX, this.touchStartY);
          }, this.longPressDelayMs);
        },
        { passive: true }
      );

      this.plugin.registerDomEvent(
        this.containerEl,
        "pointermove",
        (event: PointerEvent) => {
          if (this.touchTimerId === null) return;
          const dx = Math.abs(event.clientX - this.touchStartX);
          const dy = Math.abs(event.clientY - this.touchStartY);
          if (dx > this.moveTolerancePx || dy > this.moveTolerancePx) {
            this.cancelTouchTimer();
          }
        },
        { passive: true }
      );

      this.plugin.registerDomEvent(this.containerEl, "pointerup", () => this.cancelTouchTimer(), { passive: true });
      this.plugin.registerDomEvent(this.containerEl, "pointercancel", () => this.cancelTouchTimer(), { passive: true });
    }
  }

  public teardown(): void {
    this.cancelTouchTimer();
  }

  private isBackgroundTarget(target: HTMLElement): boolean {
    if (!this.containerEl.contains(target)) return false;

    // Ikke åpne bakgrunnsmeny dersom brukeren traff en node, knapp eller popup
    const interactiveSelector = [
      `.${RV.ITEM}`,
      `.${RV.A}`,
      `.${RV.PLUS_MINUS_BTN}`,
      `.${RV.INFO_BTN}`,
      `.${RV.INFO_HOVER}`,
    ].join(", ");

    return target.closest(interactiveSelector) === null;
  }

  private openBackgroundMenu(event: MouseEvent): void {
    const menu = this.buildMenu();
    menu.showAtMouseEvent(event);
  }

  private openBackgroundMenuAtPosition(x: number, y: number): void {
    const menu = this.buildMenu();
    menu.showAtPosition({ x, y });
  }

  private buildMenu(): Menu {
    const menu = new Menu();
    const settings = this.plugin.settings;

    // 1. Toggle: Display aliases
    menu.addItem((item) =>
      item
        .setTitle("Display primary alias as name")
        .setIcon("tag")
        .setChecked(settings.displayAliases)
        .onClick(async () => {
          settings.displayAliases = !settings.displayAliases;
          await this.applyAndSave();
        })
    );
    // Toggle: Collapse parent siblings
    menu.addItem((item) =>
      item
        .setTitle("Collapse parent siblings as default")
        .setIcon("git-fork")
        .setChecked(settings.siblingsCollapsed)
        .onClick(async () => {
          settings.siblingsCollapsed = !settings.siblingsCollapsed;
          await this.applyAndSave();
        })
    );

    // Toggle: Collapse friends
    menu.addItem((item) =>
      item
        .setTitle("Collapse friends as default")
        .setIcon("users")
        .setChecked(settings.friendsCollapsed)
        .onClick(async () => {
          settings.friendsCollapsed = !settings.friendsCollapsed;
          await this.applyAndSave();
        })
    );

    // 2. Toggle: Collapse large node groups
    menu.addItem((item) =>
      item
        .setTitle("Collapse large node groups")
        .setIcon("chevrons-down-up")
        .setChecked(settings.groupsCollapsed)
        .onClick(async () => {
          settings.groupsCollapsed = !settings.groupsCollapsed;
          await this.applyAndSave();
        })
    );

    // 3. Toggle: Colorful links
    menu.addItem((item) =>
      item
        .setTitle("Colorful links")
        .setIcon("palette")
        .setChecked(settings.colorful)
        .onClick(async () => {
          settings.colorful = !settings.colorful;
          await this.applyAndSave();
        })
    );

    // 4. Toggle: Layout flow mode (Horizontal vs Vertical)
    menu.addItem((item) =>
      item
        .setTitle(
          settings.layoutFlowMode === "vertical"
            ? "Layout: Vertical (Full-height columns)"
            : "Layout: Horizontal (Drawer expand)"
        )
        .setIcon(settings.layoutFlowMode === "vertical" ? "columns-3" : "move-horizontal")
        .onClick(async () => {
          settings.layoutFlowMode =
            settings.layoutFlowMode === "vertical" ? "horizontal" : "vertical";
          await this.applyAndSave();
        })
    );

    menu.addSeparator();

    // 4. Hurtigvalg for maks tekstlengde
    menu.addItem((item) =>
      item
        .setTitle("Max node label length")
        .setIcon("text-cursor-input")
        .setIsLabel(true)
    );

    const presets: ReadonlyArray<{ label: string; value: number }> = [
      { label: "No limit (full text)", value: 0 },
      { label: "15 characters", value: 15 },
      { label: "20 characters", value: 20 },
      { label: "30 characters", value: 30 },
      { label: "40 characters", value: 40 },
    ];

    for (const preset of presets) {
      menu.addItem((item) =>
        item
          .setTitle(preset.label)
          .setChecked(settings.maxLabelLength === preset.value)
          .onClick(async () => {
            settings.maxLabelLength = preset.value;
            await this.applyAndSave();
          })
      );
    }

    menu.addSeparator();

    // 5. Snarvei direkte til full plugin-settings
    menu.addItem((item) =>
      item
        .setTitle("Open plugin settings…")
        .setIcon("settings")
        .onClick(() => {
          const settingApi = (
            this.plugin.app as unknown as {
              setting?: {
                open(): void;
                openTabById(id: string): void;
              };
            }
          ).setting;

          if (settingApi) {
            settingApi.open();
            settingApi.openTabById(this.plugin.manifest.id);
          }
        })
    );

    return menu;
  }

  private async applyAndSave(): Promise<void> {
    this.plugin.settings.prepare();
    await this.plugin.saveData(this.plugin.settings);
    this.onSettingsChanged();
  }

  private cancelTouchTimer(): void {
    if (this.touchTimerId !== null) {
      window.clearTimeout(this.touchTimerId);
      this.touchTimerId = null;
    }
  }
}
