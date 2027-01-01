import RelatedViewPlugin from '../main.js';
import { HoverPopover, TFile, WorkspaceLeaf, HoverParent, MarkdownView, FileView, Platform, ItemView, App, EventRef, ViewStateResult, Notice } from 'obsidian';
import { AreaManager } from './AreaManager.js';
import { RV } from '../utils/constants.js';
import { ExternalFeederScanner } from '../ExternalFeeder.js';

// Import our isolated sub-managers
import { ViewFileResolver } from '../utils/ViewFileResolver.js';
import { ViewLifecycleManager } from './ViewLifecycleManager.js';
import { ViewLinkHandler } from './ViewLinkHandler.js';

export class RelatedView extends FileView implements HoverParent {
  private plugin: RelatedViewPlugin;
  public app: App;
  public areaManager!: AreaManager;
  
  public currentFilePath: string = ""; 
  public hoverPopover: HoverPopover | null = null;

  // Delegated structural tracking engines
  private fileResolver: ViewFileResolver;
  private lifecycleManager: ViewLifecycleManager;
  private linkHandler: ViewLinkHandler;

  private isDomSuspended: boolean = false;
  private lastResumeAt: number = 0;
  
  public isFullyStarted: boolean = false;
  public isSuspended: boolean = false;
  private wasPanelHidden: boolean = true;
  private isTogglingFullscreen = false;
  private lastKnownViewportWidth = window.innerWidth;

  public getDisplayText(): string { return RV.DISPLAY_TEXT; }
  public getViewType(): string { return RV.VIEW_TYPE; }
  override getIcon(): string { return RV.ICON; } 
  public override navigation: boolean = true;

  constructor(leaf: WorkspaceLeaf, plugin: RelatedViewPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.app = plugin.app;

    // Instantiate sub-managers inside the boundary constructor
    this.fileResolver = new ViewFileResolver(this.app);
    this.lifecycleManager = new ViewLifecycleManager(this);
    this.linkHandler = new ViewLinkHandler(this);
  }
  
  override canAcceptExtension(extension: string): boolean {
    return extension === "md" || extension === "mdenc";
  }

  override async onLoadFile(file: TFile): Promise<void> {
    await super.onLoadFile(file);
    if (this.isSuspended || !this.isFullyStarted) return;
    if (file.path !== this.currentFilePath) {
      this.onFileChange(file);
    }
  }

  override getState(): Record<string, unknown> {
    return {
      file: this.currentFilePath || this.file?.path || "",
    };
  }

  override async setState(
    state: unknown,
    _result: ViewStateResult
  ): Promise<void> {
    let filePath = "";
    if (state && typeof state === "object") {
      const s = state as Record<string, unknown>;
      if (typeof s.file === "string") {
        filePath = s.file;
      } else if (
        s.state &&
        typeof s.state === "object" &&
        typeof (s.state as Record<string, unknown>).file === "string"
      ) {
        filePath = (s.state as Record<string, unknown>).file as string;
      }
    }

    if (filePath) {
      const targetFile = this.fileResolver.getFile(filePath);
      if (targetFile) {
        this.isFullyStarted = true;
        this.wasPanelHidden = false;
        this.onFileChange(targetFile);

        // Hvis grafen bor i sidepanelet, oppdater også notatet i hovedvinduet når vi blar i graf-historikken
        if (!this.isInMainSplit()) {
          void this.openLinkInAdjacentPane(filePath);
        }
      }
    }
  }

  override onResize(): void {
    super.onResize();

    const currentW = window.innerWidth;
    const crossedIntoTabletWidth =
      this.lastKnownViewportWidth < 768 && currentW >= 768;
    this.lastKnownViewportWidth = currentW;

    if (Platform.isMobile && crossedIntoTabletWidth && this.isInMainSplit()) {
      window.setTimeout(() => {
        this.collapseLeftSidebarSafely();
      }, 120);
    }

    if (this.areaManager) this.areaManager.requestRedraw();
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    
    this.areaManager = new AreaManager(
      this.plugin.networkGraph,
      this.contentEl,
      this.plugin,
      () => { void this.toggleMobileFullscreen(); },
      () => this.isInMainSplit()
    );
    this.areaManager.initiate();

    this.registerHoverLinkSource();
    this.registerAllViewListeners();
    this.lifecycleManager.registerZoomObservers();
    this.lifecycleManager.setupVisibilityObserver(this.areaManager.containerEl);
    this.linkHandler.registerEvents(this.contentEl, this);
  
    this.displayWelcome();

    const isCacheReady: boolean = "initialized" in this.app.metadataCache && 
      (this.app.metadataCache as { initialized?: boolean }).initialized === true;
    
    if (isCacheReady) {
      this.isFullyStarted = true;
      this.wasPanelHidden = false; 
      
      const activeFile: TFile | null = this.getMostRecentMarkdownFile();
      if (activeFile) this.onFileChange(activeFile);
    } else {

      this.registerEvent(
        this.app.metadataCache.on('resolved', () => {
          if (this.isFullyStarted) return; 
          this.lifecycleManager.debouncedResolve();
        })
      );
    }
  }

  async onClose(): Promise<void> {
    this.lifecycleManager.cancelAll(); 
    if (this.plugin.networkGraph) this.plugin.networkGraph.cancel(); 
    if (this.areaManager) this.areaManager.destroy(); 

    this.teardownDomForSuspend();
    this.lifecycleManager.disconnectObserver();
  }

  public suspendForBackground(): void {
    this.isSuspended = true;
    this.lifecycleManager.cancelAll();
    if (this.plugin.networkGraph) this.plugin.networkGraph.cancel();

    if (this.areaManager) this.areaManager.destroy();
    this.teardownDomForSuspend();
  }

  public resumeFromBackground(): void {
    const now: number = Date.now();
    if (now - this.lastResumeAt < 1200) return;
    this.lastResumeAt = now;

    this.isSuspended = false;
    this.restoreDomAfterSuspend();
    if (!this.isFullyStarted) return;

    const activeFile: TFile | null = this.getMostRecentMarkdownFile();
    if (!activeFile) return;
    
    this.lifecycleManager.debouncedVisibilityResume();
  }

  public onFileChange(file: TFile | null): void {
    if (!file || this.isSuspended || !this.isFullyStarted) return;
    this.currentFilePath = file.path; 
    this.file = file;
    this.plugin.networkGraph.update(file);
  }

  // #region STATE HOOKS CALLED BY SUB-MANAGERS
  public setPanelHiddenState(hidden: boolean): void {
    this.wasPanelHidden = hidden;
  }

  public handleViewportIntersection(): void {
    if (!this.isFullyStarted || !this.wasPanelHidden) return;
    this.wasPanelHidden = false;

    const activeFile: TFile | null = this.getMostRecentMarkdownFile();
    if (!activeFile) return;

    // Tegn kun på nytt dersom filen har endret seg mens panelet var skjult,
    // eller grafen aldri ble tegnet fordi bredden var 0.
    if (activeFile.path !== this.currentFilePath || !this.areaManager?.hasRenderedGraph()) {
      if (this.areaManager?.containerEl) {
        this.areaManager.containerEl.className = "view-content rv-container is-calculating";
      }
      this.onFileChange(activeFile);
    } else {
      this.areaManager.requestRedraw();
    }
  }

  public async handleLinkClick(path: string): Promise<void> {
    const selectedFile: TFile | null = this.fileResolver.getFile(path);
    if (!selectedFile) return;

    const currentCenter = this.plugin.networkGraph.centerNote;
    if (currentCenter && currentCenter.path === selectedFile.path) {
      if (this.areaManager) this.areaManager.requestRedraw();
      return;
    }

    this.clearTouchHoverState();

    const prevPath = this.currentFilePath || this.file?.path || "";

    // 1. Lås ny senter-fil og oppdater grafen FØRST
    this.onFileChange(selectedFile);

    // 2. Oppdater visningens tilstand til den nye filen
    await this.leaf.setViewState({
      type: RV.VIEW_TYPE,
      active: true,
      state: { file: selectedFile.path },
    });

    // 3. Push et komplett HistoryEntry-objekt ({ state: ViewState, title, icon })
    //    slik at leaf.history.back() beholder type="related-view" OG sender { file: prevPath } til setState()
    if (prevPath && prevPath !== selectedFile.path) {
      const leafAny = this.leaf as unknown as {
        history?: {
          pushState?: (entry: Record<string, unknown>) => void;
        };
      };

      const prevTitle = prevPath.replace(/\.md$/i, "").split("/").pop() ?? prevPath;
      leafAny.history?.pushState?.({
        state: {
          type: RV.VIEW_TYPE,
          state: { file: prevPath },
        },
        title: prevTitle,
        icon: RV.ICON,
      });
    }

    // 4. Når grafen er i hovedvinduet (fullskjerm på mobil eller hoved-/popout-fane på desktop),
    //    forblir vi i grafen uten å åpne notatet over den
    if (this.isInMainSplit()) {
      return;
    }

    // 5. I sidepanelet: åpne filen i hovedvinduet og behold fokus på sidepanelet
    await this.openLinkInAdjacentPane(path);
  }
  // #endregion

  // #region DEBOUNCE TARGET IMPLEMENTATIONS
  public executeActiveLeafChange(): void {
    if (this.isSuspended || !this.isFullyStarted) return;

    const activeFile: TFile | null =
      this.app.workspace.getActiveFile() ?? this.getMostRecentMarkdownFile();

      if (!activeFile) return;

    if (activeFile.path.endsWith(".mdenc")) {
      const virtualCache = ExternalFeederScanner.scanActiveView(this.app);
      if (virtualCache) this.plugin.networkGraph.handleExternalContentFeed(activeFile, virtualCache);
    } else {
      this.plugin.networkGraph.clearMemoryFeederCache();
    }

    const targetFile: TFile | null = activeFile.path.endsWith(".mdenc") ? activeFile : this.getMostRecentMarkdownFile();
    if (targetFile !== null && targetFile.path !== this.currentFilePath) {
      this.onFileChange(targetFile);
    }
  }

  public executeResolve(): void {
    if (this.isFullyStarted) return; 
    this.isFullyStarted = true; 
    this.wasPanelHidden = false;
    const activeFile = this.getMostRecentMarkdownFile();
    if (activeFile) this.onFileChange(activeFile);
  }

  public async executeVisibilityResume(): Promise<void> {
    if (this.isSuspended) return;
    const activeFile = this.getMostRecentMarkdownFile();
    if (!activeFile) return;

    if (activeFile.path !== this.currentFilePath || !this.areaManager?.hasRenderedGraph()) {
      this.onFileChange(activeFile);
    } else {
      window.requestAnimationFrame(() => {
        this.areaManager?.requestRedraw();
      });
    }
  }

  public executeLayoutRefresh(): void { if (this.areaManager) this.areaManager.requestRedraw(); }
  public executeOrientationChange(): void { if (this.areaManager) this.areaManager.requestRedraw(); }
  // #endregion

  // #region DOM SETUP AND AUXILIARY METHODS
  private teardownDomForSuspend(): void {
    if (this.isDomSuspended || !this.contentEl) return;
    this.contentEl.empty();
    this.isDomSuspended = true;
  }

  private restoreDomAfterSuspend(): void {
    if (!this.isDomSuspended || !this.contentEl) return;
    this.areaManager = new AreaManager(
      this.plugin.networkGraph,
      this.contentEl,
      this.plugin,
      () => { void this.toggleMobileFullscreen(); },
      () => this.isInMainSplit()
    );
    this.areaManager.initiate();
    this.isDomSuspended = false;
  }

  private registerHoverLinkSource(): void {
    this.plugin.registerHoverLinkSource(RV.VIEW_TYPE, { display: 'My custom Hover', defaultMod: false });
  }

  /**
   * Samler alle workspace-, navigasjons-, graf- og mobil-lyttere for RelatedView på ett sted.
   */
  private registerAllViewListeners(): void {
    // 1. FILE-OPEN: Direkte filåpning i arbeidsområdet
    this.registerEvent(
      this.app.workspace.on("file-open", (file: TFile | null) => {
        if (this.isSuspended || !this.isFullyStarted || !file) return;
        if (file.path !== this.currentFilePath) {
          this.onFileChange(file);
        }
      })
    );

    // 2. ACTIVE-LEAF-CHANGE: Fanebytte og frem/tilbake-historikk (← / →)
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        if (this.isSuspended || !this.isFullyStarted) return;
        this.lifecycleManager.debouncedActiveLeaf();
      })
    );

    // 3. LAYOUT-CHANGE: Endringer i paneloppsett og historikk-gjenoppretting på mobil
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        if (this.isSuspended || !this.isFullyStarted) return;
        this.lifecycleManager.debouncedActiveLeaf();
        this.lifecycleManager.debouncedLayout();
      })
    );

    // 4. GRAPH:DATA-READY: Tegner grafen på nytt når NetworkGraph er ferdig indeksert
    interface GraphDataReadyBus {
      on(name: "graph:data-ready", callback: (cleanedPath: unknown) => void): EventRef;
    }
    const workspaceBus = this.app.workspace as unknown as Partial<GraphDataReadyBus>;
    if (workspaceBus.on) {
      this.registerEvent(
        workspaceBus.on("graph:data-ready", (cleanedPath: unknown) => {
          if (typeof cleanedPath === "string" && cleanedPath === this.currentFilePath) {
            if (this.areaManager) this.areaManager.renderGraph();
          }
        })
      );
    }

    // 5. MOBILE SPLIT TRANSITION: Tegner linjer på nytt når venstre skuffe glir inn/ut på iOS
    if (Platform.isMobile && this.areaManager?.containerEl) {
      const leftSplit = this.areaManager.containerEl.closest<HTMLElement>(".mod-left-split");
      if (leftSplit) {
        this.registerDomEvent(leftSplit, "transitionend", (e: TransitionEvent) => {
          if ((e.propertyName === "transform" || e.propertyName === "width") && this.areaManager) {
            this.areaManager.requestRedraw();
          }
        });
      }
    }

    // 6. ORIENTATIONCHANGE: Rotasjon mellom stående og liggende på iPhone/iPad
    if (Platform.isMobile) {
      this.registerDomEvent(window, "orientationchange", () => {
        if (!this.isSuspended) {
          this.lifecycleManager.debouncedOrientation();
        }
      });
    }

    // 7. MOBILE BACKGROUND TAP: Fjern aktiv node-glød ved trykk på tom bakgrunn
    this.contentEl.on("click", "*", (event: MouseEvent) => {
      if (!Platform.isMobile || !event.target) return;
      const rawTarget = event.target as HTMLElement;
      if (!rawTarget.closest(`.${RV.A}`) && !rawTarget.closest(".rv-plusminus")) {
        if (!this.isSuspended && this.isFullyStarted) {
          this.clearTouchHoverState();
        }
      }
    });
  }

  private displayWelcome(): void {
    if (!this.areaManager?.containerEl) return;
    this.areaManager.containerEl.empty(); 
    const welcomeDiv = this.areaManager.containerEl.createDiv({ cls: "rv-welcome-container" });
    welcomeDiv.createEl("p", { text: RV.WELCOME, cls: "rv-welcome-text" });
  }

  public ensureGraphVisibleAfterWake(): void {
    if (!this.isFullyStarted || !this.contentEl) return;

    if (this.isDomSuspended) {
      this.restoreDomAfterSuspend();
    }

    const activeFile: TFile | null = this.getMostRecentMarkdownFile();
    if (!activeFile) return;

    // Hvis DOM-en er tom eller filen har endret seg mens vinduet sov, bygg på nytt; ellers bare tegn linjene
    if (!this.areaManager?.center?.isConnected || activeFile.path !== this.currentFilePath) {
      this.onFileChange(activeFile);
    } else {
      this.areaManager.requestRedraw();
    }
  }

  private async openLinkInAdjacentPane(filename: string): Promise<void> {
    const file: TFile | null = this.fileResolver.getFile(filename);
    if (!file) return;

    const rootSplit = this.app.workspace.rootSplit;
    const oldCenterPath = this.plugin.networkGraph.centerNote?.path;
    let targetLeaf: WorkspaceLeaf | null = null;

    // 1. Se om forrige senter-fil allerede er åpen i hovedområdet (rootSplit)
    if (oldCenterPath) {
      this.app.workspace.iterateAllLeaves((leaf: WorkspaceLeaf) => {
        if (
          leaf.getRoot() === rootSplit &&
          leaf.view instanceof FileView &&
          leaf.view.file?.path === oldCenterPath
        ) {
          targetLeaf = leaf;
        }
      });
    }

    // 2. Hvis ikke, finn den sist brukte markdown- eller tomme fanen i hovedområdet (rootSplit)
    if (!targetLeaf) {
      this.app.workspace.iterateAllLeaves((leaf: WorkspaceLeaf) => {
        if (
          !targetLeaf &&
          leaf.getRoot() === rootSplit &&
          ['markdown', 'empty'].includes(leaf.view.getViewType())
        ) {
          targetLeaf = leaf;
        }
      });
    }

    // 3. Hvis hovedområdet ikke har noen åpen fane, opprett en ny fane i hovedområdet
    if (!targetLeaf) {
      targetLeaf = this.app.workspace.getLeaf('tab');
    }

    await targetLeaf.openFile(file);
    await this.app.workspace.revealLeaf(targetLeaf);

    // 4. Hold grafen synlig i sidepanelet hvis grafen ligger i et sidepanel (utenfor rootSplit)
    const graphLeaves: WorkspaceLeaf[] = this.app.workspace.getLeavesOfType(RV.VIEW_TYPE);
    const graphLeaf: WorkspaceLeaf | undefined = graphLeaves[0];
    if (graphLeaf && graphLeaf.getRoot() !== rootSplit) {
      await this.app.workspace.revealLeaf(graphLeaf);
    }
  }

  public isInMainSplit(): boolean {
    return this.leaf.getRoot() === this.app.workspace.rootSplit;
  }

  public async toggleMobileFullscreen(): Promise<void> {
    if (this.isTogglingFullscreen) return;
    this.isTogglingFullscreen = true;

    try {
      const { workspace } = this.app;
      const rootSplit = workspace.rootSplit;
      const centerFile =
        this.plugin.networkGraph.centerNote?.file ?? this.getMostRecentMarkdownFile();

      // A. KRYMP TILBAKE TIL VENSTRE SIDEPANEL
      if (this.isInMainSplit()) {
        const mainGraphLeaf = this.leaf;

        // 1. Sørg for at det siste senternotatet er åpent og aktivt i hovedområdet (rootSplit)
        if (centerFile) {
          let mdLeaf: WorkspaceLeaf | null = null;
          workspace.iterateAllLeaves((leaf) => {
            if (
              !mdLeaf &&
              leaf !== mainGraphLeaf &&
              leaf.getRoot() === rootSplit &&
              leaf.view instanceof MarkdownView &&
              leaf.view.file?.path === centerFile.path
            ) {
              mdLeaf = leaf;
            }
          });
          if (!mdLeaf) {
            workspace.iterateAllLeaves((leaf) => {
              if (
                !mdLeaf &&
                leaf !== mainGraphLeaf &&
                leaf.getRoot() === rootSplit &&
                ["markdown", "empty"].includes(leaf.view.getViewType())
              ) {
                mdLeaf = leaf;
              }
            });
          }
          if (!mdLeaf) {
            mdLeaf = workspace.getLeaf("tab");
          }
          await mdLeaf.openFile(centerFile);
          await workspace.revealLeaf(mdLeaf);
        }

        // 2. Lukk fullskjerm-fanen i hovedområdet FØRST
        mainGraphLeaf.detach();

        // 3. Opprett en ny fane direkte i venstre sidepanel og åpne sidepanelet
        const sideLeaf =
          workspace.getLeftLeaf(false) ??
          (await workspace.ensureSideLeaf(RV.VIEW_TYPE, "left", {
            active: true,
            reveal: true,
          }));

        await sideLeaf.setViewState({
          type: RV.VIEW_TYPE,
          active: true,
        });

        workspace.leftSplit?.expand();
        await workspace.revealLeaf(sideLeaf);

        if (centerFile && sideLeaf.view instanceof RelatedView) {
          sideLeaf.view.onFileChange(centerFile);
        }
        return;
      }

      // B. UTVID TIL FULLSKJERM I HOVEDVINDUET
      const sideGraphLeaf = this.leaf;

      // 1. Opprett og fokuser grafen i en fane i hovedvinduet (rootSplit) FØRST
      const newMainLeaf = workspace.getLeaf("tab");
      await newMainLeaf.setViewState({
        type: RV.VIEW_TYPE,
        active: true,
        state: centerFile ? { file: centerFile.path } : {},
      });
      await workspace.revealLeaf(newMainLeaf);


      // 2. Lukk og rydd opp sidepanel-fanen etterpå
      sideGraphLeaf.detach();

      // 3. Skjul venstre sidepanel (inkl. fastlåst/bredt sidepanel på iPad & bred iPhone)
      if (centerFile && newMainLeaf.view instanceof RelatedView) {
        newMainLeaf.view.onFileChange(centerFile);
        newMainLeaf.view.collapseLeftSidebarSafely();
      }

    } finally {
      this.isTogglingFullscreen = false;
    }
  }

  /**
   * Extracts the most recently focused active markdown document instance from workspace layout maps.
   * Synchronizes via sorting active time properties on open viewports.
   * 
   * @returns The active TFile instance representing the most recently active markdown node, or null.
   */
  private getMostRecentMarkdownFile(): TFile | null {
    const mdLeaves: WorkspaceLeaf[] = this.app.workspace.getLeavesOfType('markdown');
    if (mdLeaves.length === 0) return null;

    type TimedLeaf = WorkspaceLeaf & { activeTime?: number };
    mdLeaves.sort((a: WorkspaceLeaf, b: WorkspaceLeaf) => {
      const timeA: number = (a as TimedLeaf).activeTime ?? 0;
      const timeB: number = (b as TimedLeaf).activeTime ?? 0;
      return timeB - timeA;
    });

    const mostRecentLeaf: WorkspaceLeaf | undefined = mdLeaves[0];
    if (mostRecentLeaf && mostRecentLeaf.view instanceof MarkdownView) {
      return mostRecentLeaf.view.file; 
    }

    return null;
  }

  /**
   * Synchronously clears all active visual highlights and temporary mobile neighbor states with zero memory heap allocations.
   */
  private clearTouchHoverState(): void {
    const stuck: NodeListOf<HTMLElement> = this.contentEl.querySelectorAll(
      `.${RV.A}.is-hover-hovered, .${RV.A}.is-hover-handled, .item.is-hover-neighbor, .item.is-pressed-origin`
    );
    stuck.forEach((el: HTMLElement) => el.classList.remove("is-hover-neighbor", "is-pressed-origin", "is-hovered"));
    
    this.linkHandler.flushMousePointers();
    if (this.areaManager) {
      this.areaManager.clearTransientHoverState();
    }
  }

  private collapseLeftSidebarSafely(): void {
    const leftSplit = this.app.workspace.leftSplit as
      | (typeof this.app.workspace.leftSplit & {
          collapsed?: boolean;
          containerEl?: HTMLElement;
        })
      | null;
    if (!leftSplit) return;

    leftSplit.collapse();

    const drawerEl =
      leftSplit.containerEl ??
      document.querySelector<HTMLElement>(".workspace-drawer.mod-left, .mod-left-split");

    if (drawerEl) {
      const rect = drawerEl.getBoundingClientRect();
      // På mobil er et skjult sidepanel skjøvet utenfor venstre kant (rect.right <= 0),
      // selv om rect.width fortsatt er > 0. Kaller kun toggle dersom det faktisk stikker inn på skjermen!
      const isActuallyOnScreen =
        rect.width > 20 &&
        rect.right > 10 &&
        !drawerEl.classList.contains("is-collapsed") &&
        !drawerEl.classList.contains("mod-collapsed");

      if (isActuallyOnScreen && leftSplit.collapsed === false) {
        const appWithCommands = this.app as unknown as {
          commands?: { executeCommandById(id: string): boolean };
        };
        appWithCommands.commands?.executeCommandById("app:toggle-left-sidebar");
      }
    }
  }

  // #endregion
}
