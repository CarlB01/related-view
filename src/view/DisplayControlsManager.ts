// src/view/DisplayControlsManager.ts

import { setIcon, Setting } from "obsidian";
import RelatedViewPlugin from "../main.js";
import { RV } from "../utils/constants.js";

export class DisplayControlsManager {
  private containerEl: HTMLElement;
  private plugin: RelatedViewPlugin;
  private onSettingsChanged: () => void;

  private isOpen = false;
  private toggleBtnEl: HTMLButtonElement | null = null;
  private panelEl: HTMLElement | null = null;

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
    // Lukk panelet ved klikk utenfor panelet og utenfor tannhjul-knappen
    this.plugin.registerDomEvent(document, "pointerdown", (event: PointerEvent) => {
      if (!this.isOpen) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;

      if (this.panelEl?.contains(target) || this.toggleBtnEl?.contains(target)) {
        return;
      }
      this.close();
    });

    // Lukk med Escape
    this.plugin.registerDomEvent(document, "keydown", (event: KeyboardEvent) => {
      if (this.isOpen && event.key === "Escape") {
        this.close();
      }
    });

    this.mountUI();
  }

  public teardown(): void {
    this.isOpen = false;
    this.toggleBtnEl?.remove();
    this.panelEl?.remove();
    this.toggleBtnEl = null;
    this.panelEl = null;
  }

  /**
   * Kalles etter executeRenderGraph() siden containerEl.empty() fjerner DOM-noder.
   * Bevarer åpen/lukket tilstand slik at live-slidere fungerer sømløst.
   */
  public syncAfterRender(): void {
    this.mountUI();
  }

  public open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.renderPanel();
    this.toggleBtnEl?.addClass("is-active");
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.panelEl?.remove();
    this.panelEl = null;
    this.toggleBtnEl?.removeClass("is-active");
  }

  public toggle(): void {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  private mountUI(): void {
    this.containerEl.querySelector(`.${RV.CONTROLS_BTN}`)?.remove();
    this.containerEl.querySelector(`.${RV.CONTROLS_PANEL}`)?.remove();

    const btn = this.containerEl.createEl("button", {
      cls: `${RV.CONTROLS_BTN} clickable-icon`,
      attr: {
        type: "button",
        "aria-label": "Display controls",
        title: "Display controls",
      },
    });
    setIcon(btn, "sliders-horizontal");

    btn.addEventListener("click", (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      this.toggle();
    });

    this.toggleBtnEl = btn;

    if (this.isOpen) {
      btn.addClass("is-active");
      this.renderPanel();
    }
  }

  private renderPanel(): void {
    this.panelEl?.remove();

    const settings = this.plugin.settings;
    const panel = this.containerEl.createDiv({ cls: RV.CONTROLS_PANEL });

    // Topplinje i panelet (tittel + lukkeknapp)
    const header = panel.createDiv({ cls: RV.CONTROLS_HEADER });
    header.createSpan({
      cls: RV.CONTROLS_TITLE,
      text: "Display",
    });

    const closeBtn = header.createEl("button", {
      cls: `${RV.CONTROLS_CLOSE_BTN} clickable-icon`,
      attr: {
        type: "button",
        "aria-label": "Close display controls",
      },
    });
    setIcon(closeBtn, "x");
    closeBtn.addEventListener("click", (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    });

    const body = panel.createDiv({ cls: RV.CONTROLS_BODY });

    // 1. Live slider: Max node label length
    const formatLengthDesc = (val: number): string =>
      val > 0 ? `${val} chars` : "No limit";

    const lengthSetting = new Setting(body)
      .setName("Max label length")
      .setDesc(formatLengthDesc(settings.maxLabelLength));

    lengthSetting.settingEl.addClass("rv-controls-slider-item");

    lengthSetting.addSlider((slider) =>
      slider
        .setLimits(0, 60, 5)
        .setValue(settings.maxLabelLength)
        .setDynamicTooltip()
        .onChange(async (val) => {
          settings.maxLabelLength = val;
          lengthSetting.setDesc(formatLengthDesc(val));
          await this.applyAndSave();
        })
    );

    // 2. Toggle: Display primary alias
    new Setting(body)
      .setName("Display primary alias")
      .addToggle((toggle) =>
        toggle.setValue(settings.displayAliases).onChange(async (val) => {
          settings.displayAliases = val;
          await this.applyAndSave();
        })
      );

    // 3. Toggle: Colorful links
    new Setting(body)
      .setName("Colorful links")
      .addToggle((toggle) =>
        toggle.setValue(settings.colorful).onChange(async (val) => {
          settings.colorful = val;
          await this.applyAndSave();
        })
      );

    // 4. Toggle: Collapse parent siblings
    new Setting(body)
      .setName("Collapse siblings")
      .addToggle((toggle) =>
        toggle.setValue(settings.siblingsCollapsed).onChange(async (val) => {
          settings.siblingsCollapsed = val;
          await this.applyAndSave();
        })
      );

    // 5. Toggle: Collapse friends
    new Setting(body)
      .setName("Collapse friends")
      .addToggle((toggle) =>
        toggle.setValue(settings.friendsCollapsed).onChange(async (val) => {
          settings.friendsCollapsed = val;
          await this.applyAndSave();
        })
      );

     // 6. Toggle: Collapse groups as default
    new Setting(body)
      .setName("Collapse groups")
      .addToggle((toggle) =>
        toggle.setValue(settings.groupsCollapsed).onChange(async (val) => {
          settings.groupsCollapsed = val;
          groupCountSetting.settingEl.toggleClass("is-hidden", !val);
          await this.applyAndSave();
        })
      );

    // 7. Live slider: Antall synlige noder når gruppe er kollapset (kun synlig når Collapse groups er aktiv)
    const formatGroupCountDesc = (val: number): string => {
      if (val === 0) return "0 (Tags only)";
      if (val >= 10) return "All";
      return `${val} ${val === 1 ? "item" : "items"}`;
    };

    const groupCountSetting = new Setting(body)
      .setName("Group preview")
      .setDesc(formatGroupCountDesc(settings.groupVisibleCount));

    groupCountSetting.settingEl.addClass("rv-controls-slider-item");
    groupCountSetting.settingEl.toggleClass("is-hidden", !settings.groupsCollapsed);

    groupCountSetting.addSlider((slider) =>
      slider
        .setLimits(0, 10, 1)
        .setValue(settings.groupVisibleCount)
        .setDynamicTooltip()
        .onChange(async (val) => {
          settings.groupVisibleCount = val;
          groupCountSetting.setDesc(formatGroupCountDesc(val));
          await this.applyAndSave();
        })
    );

    // 8. Dropdown: Layout flow mode
    new Setting(body)
      .setName("Layout flow")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("horizontal", "Horizontal")
          .addOption("vertical", "Vertical")
          .setValue(settings.layoutFlowMode)
          .onChange(async (val) => {
            settings.layoutFlowMode = val === "vertical" ? "vertical" : "horizontal";
            await this.applyAndSave();
          })
      );

    // Bunntekst: Snarvei til full plugin-settings
    const footer = panel.createDiv({ cls: RV.CONTROLS_FOOTER });
    const fullSettingsBtn = footer.createEl("button", {
      cls: RV.CONTROLS_LINK_BTN,
      text: "Open full plugin settings…",
      attr: { type: "button" },
    });
    fullSettingsBtn.addEventListener("click", () => {
      this.close();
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
    });

    this.panelEl = panel;
  }

  private async applyAndSave(): Promise<void> {
    this.plugin.settings.prepare();
    await this.plugin.saveData(this.plugin.settings);
    this.onSettingsChanged();
  }
}
