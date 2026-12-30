// src/view/NodeLinkSuggestModal.ts

import {
  App,
  FuzzyMatch,
  FuzzySuggestModal,
  prepareFuzzySearch,
  setIcon,
  TFile,
} from "obsidian";
import { RelationDirection, RelationWriter } from "../data/RelationWriter.js";

export interface NodeSuggestItem {
  kind: "existing" | "create";
  file?: TFile;
  title: string;
  subtext: string;
}

export class NodeLinkSuggestModal extends FuzzySuggestModal<NodeSuggestItem> {
  private readonly sourceFile: TFile;
  private readonly direction: RelationDirection;
  private readonly relationWriter: RelationWriter;
  private readonly onCompleted: () => void;

  private readonly allNotesCache: Array<{
    file: TFile;
    title: string;
    aliases: string[];
    subtext: string;
  }> = [];

  constructor(
    app: App,
    sourceFile: TFile,
    direction: RelationDirection,
    relationWriter: RelationWriter,
    onCompleted: () => void
  ) {
    super(app);
    this.sourceFile = sourceFile;
    this.direction = direction;
    this.relationWriter = relationWriter;
    this.onCompleted = onCompleted;

    const directionLabel =
      direction === "parent"
        ? "parent"
        : direction === "child"
          ? "child"
          : "friend";

    this.setPlaceholder(
      `Search existing note or type name to create new ${directionLabel} for "${sourceFile.basename}"…`
    );

    this.setInstructions([
      { command: "↑↓", purpose: "to navigate" },
      { command: "↵", purpose: "to link or create" },
      { command: "esc", purpose: "to dismiss" },
    ]);

    this.buildNotesIndex();
  }

  private buildNotesIndex(): void {
    const markdownFiles = this.app.vault.getMarkdownFiles();

    for (const file of markdownFiles) {
      if (file.path === this.sourceFile.path) continue;

      const cache = this.app.metadataCache.getFileCache(file);
      const fm = cache?.frontmatter as Record<string, unknown> | undefined;
      const rawAliases = fm?.aliases ?? fm?.alias;

      const aliases: string[] = [];
      if (Array.isArray(rawAliases)) {
        for (const a of rawAliases) {
          if (typeof a === "string" && a.trim().length > 0) {
            aliases.push(a.trim());
          }
        }
      } else if (typeof rawAliases === "string" && rawAliases.trim().length > 0) {
        aliases.push(rawAliases.trim());
      }

      const folderLabel = file.parent && file.parent.path !== "/" ? file.parent.path : "";
      const aliasLabel = aliases.length > 0 ? `Alias: ${aliases.join(", ")}` : "";
      const subtext = [aliasLabel, folderLabel].filter(Boolean).join(" · ");

      this.allNotesCache.push({
        file,
        title: file.basename,
        aliases,
        subtext,
      });
    }

    this.allNotesCache.sort((a, b) => a.title.localeCompare(b.title));
  }

  override getItems(): NodeSuggestItem[] {
    return this.allNotesCache.map((entry) => ({
      kind: "existing",
      file: entry.file,
      title: entry.title,
      subtext: entry.subtext,
    }));
  }

  override getItemText(item: NodeSuggestItem): string {
    return item.title;
  }

  /**
   * Overstyrer getSuggestions for å søke i både filnavn, mappe og aliaser,
   * samt legge til "+ Create new note" dersom brukeren skriver et nytt navn.
   */
  override getSuggestions(query: string): FuzzyMatch<NodeSuggestItem>[] {
    const trimmed = query.trim();
    const results: FuzzyMatch<NodeSuggestItem>[] = [];

    if (trimmed.length === 0) {
      for (const entry of this.allNotesCache) {
        results.push({
          item: {
            kind: "existing",
            file: entry.file,
            title: entry.title,
            subtext: entry.subtext,
          },
          match: { score: 0, matches: [] },
        });
      }
      return results;
    }

    const fuzzy = prepareFuzzySearch(trimmed);
    const lowerQuery = trimmed.toLowerCase();
    let hasExactMatch = false;

    for (const entry of this.allNotesCache) {
      if (entry.title.toLowerCase() === lowerQuery) {
        hasExactMatch = true;
      }

      // Søk primært på filnavn, sekundært på aliaser eller sti
      const titleMatch = fuzzy(entry.title);
      if (titleMatch) {
        results.push({
          item: {
            kind: "existing",
            file: entry.file,
            title: entry.title,
            subtext: entry.subtext,
          },
          match: titleMatch,
        });
        continue;
      }

      const aliasTarget = entry.aliases.join(" ");
      const aliasMatch = aliasTarget.length > 0 ? fuzzy(aliasTarget) : null;
      if (aliasMatch) {
        results.push({
          item: {
            kind: "existing",
            file: entry.file,
            title: entry.title,
            subtext: entry.subtext,
          },
          // Ikke send alias-offsets inn i tittel-uthevingen
          match: { score: aliasMatch.score - 0.5, matches: [] },
        });
      }
    }

    results.sort((a, b) => b.match.score - a.match.score);

    // Legg til "+ Create new note" hvis det ikke finnes en eksakt tittel-match
    if (!hasExactMatch) {
      const createItem: FuzzyMatch<NodeSuggestItem> = {
        item: {
          kind: "create",
          title: trimmed,
          subtext: `Create new note & link as ${this.direction}`,
        },
        match: { score: 1, matches: [] },
      };

      // Hvis det finnes treff, legg "+ Create" rett etter topp-treffet (eller øverst hvis ingen treff)
      if (results.length === 0) {
        results.unshift(createItem);
      } else {
        results.splice(1, 0, createItem);
      }
    }

    return results;
  }

  override renderSuggestion(match: FuzzyMatch<NodeSuggestItem>, el: HTMLElement): void {
    const item = match.item;
    el.addClass("rv-suggest-item");

    const row = el.createDiv({ cls: "rv-suggest-row" });
    const iconEl = row.createSpan({ cls: "rv-suggest-icon" });
    setIcon(iconEl, item.kind === "create" ? "file-plus-2" : "file-text");

    const textCol = row.createDiv({ cls: "rv-suggest-text" });
    const titleEl = textCol.createDiv({ cls: "rv-suggest-title" });

    if (item.kind === "create") {
      titleEl.setText(`Create "${item.title}"`);
    } else {
      titleEl.setText(item.title);
    }

    if (item.subtext.length > 0) {
      textCol.createDiv({
        cls: "rv-suggest-subtext",
        text: item.subtext,
      });
    }
  }

  override onChooseItem(item: NodeSuggestItem): void {
    void (async () => {
      let targetFile: TFile | null = null;

      if (item.kind === "existing" && item.file) {
        targetFile = item.file;
      } else if (item.kind === "create") {
        targetFile = await this.relationWriter.createOrGetNote(item.title, this.sourceFile);
      }

      if (!targetFile) return;

      const linked = await this.relationWriter.addRelation(
        this.sourceFile,
        targetFile,
        this.direction
      );

      if (linked) {
        this.onCompleted();
      }
    })();
  }

}
