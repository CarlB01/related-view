import { App, normalizePath, Notice, TFile } from "obsidian";
import { SettingsManager } from "../SettingsManager.js";
import { StringUtils } from "../utils/StringUtils.js";
import { ViewFileResolver } from "../utils/ViewFileResolver.js";

export type RelationDirection = "parent" | "child" | "friend";

export class RelationWriter {
  private app: App;
  private settings: SettingsManager;
  private fileResolver: ViewFileResolver;

  constructor(app: App, settings: SettingsManager, fileResolver?: ViewFileResolver) {
    this.app = app;
    this.settings = settings;
    this.fileResolver = fileResolver ?? new ViewFileResolver(app);
  }

  public resolvePropertyForDirection(direction: RelationDirection): string | null {
    if (direction === "parent") {
      if (this.settings.defaultParentProperty.length > 0) {
        return this.settings.defaultParentProperty;
      }
      const first = this.settings.optParentProperties.values().next().value;
      return typeof first === "string" && first.length > 0 ? first : null;
    }

    if (direction === "child") {
      if (this.settings.defaultChildProperty.length > 0) {
        return this.settings.defaultChildProperty;
      }
      const first = this.settings.optChildProperties.values().next().value;
      return typeof first === "string" && first.length > 0 ? first : null;
    }

    if (this.settings.defaultFriendProperty.length > 0) {
      return this.settings.defaultFriendProperty;
    }
    const first = this.settings.optFriendProperties.values().next().value;
    return typeof first === "string" && first.length > 0 ? first : null;
  }

  /**
   * Finner eksisterende notat via ViewFileResolver (sti, basename eller alias),
   * eller oppretter et nytt markdown-notat i Obsidians standardmappe for nye filer.
   */
  public async createOrGetNote(rawTitle: string, sourceFile: TFile): Promise<TFile | null> {
    const cleanName = rawTitle.trim().replace(/[\\/:*?"<>|]/g, "-");
    if (cleanName.length === 0) return null;

    const existing = this.fileResolver.getFile(cleanName, sourceFile.path);
    if (existing) return existing;

    const folder = this.app.fileManager.getNewFileParent(sourceFile.path);
    const folderPath = folder.path === "/" ? "" : `${folder.path}/`;
    const filePath = normalizePath(`${folderPath}${cleanName}.md`);

    return await this.app.vault.create(filePath, "");
  }

  /**
   * Legger til "[[Target]]" i `sourceFile` sin frontmatter under egenskapen for `direction`.
   * Bruker StringUtils.cleanSingleSegment for duplikatsjekk.
   */
  public async addRelation(
    sourceFile: TFile,
    targetFile: TFile,
    direction: RelationDirection
  ): Promise<boolean> {
    if (sourceFile.path === targetFile.path) {
      new Notice("Cannot link a note to itself.");
      return false;
    }

    const propName = this.resolvePropertyForDirection(direction);
    if (!propName) {
      new Notice(
        `No default ${direction} property configured. Set it in Related View settings.`
      );
      return false;
    }

    const rawLink = this.app.fileManager.generateMarkdownLink(targetFile, sourceFile.path);
    const cleanWikiLink = rawLink.startsWith("!") ? rawLink.slice(1) : rawLink;
    const newTargetNorm = StringUtils.cleanSingleSegment(cleanWikiLink).toLowerCase();

    await this.app.fileManager.processFrontMatter(
      sourceFile,
      (frontmatter: Record<string, unknown>) => {
        const currentVal = frontmatter[propName];

        if (currentVal === undefined || currentVal === null || currentVal === "") {
          frontmatter[propName] = cleanWikiLink;
          return;
        }

        if (typeof currentVal === "string") {
          if (StringUtils.cleanSingleSegment(currentVal).toLowerCase() === newTargetNorm) {
            return;
          }
          frontmatter[propName] = [currentVal, cleanWikiLink];
          return;
        }

        if (Array.isArray(currentVal)) {
          const alreadyExists = currentVal.some(
            (item) =>
              typeof item === "string" &&
              StringUtils.cleanSingleSegment(item).toLowerCase() === newTargetNorm
          );
          if (!alreadyExists) {
            currentVal.push(cleanWikiLink);
          }
          return;
        }

        frontmatter[propName] = [String(currentVal), cleanWikiLink];
      }
    );

    return true;
  }
}
