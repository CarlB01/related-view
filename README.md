[![Obsidian Plugin](https://img.shields.io/badge/Obsidian-Plugin-%23483699.svg?logo=obsidian&logoColor=white)](https://obsidian.md)
[![Available in Community Plugins](https://img.shields.io/badge/Obsidian-Community%20Plugins-success)](https://obsidian.md/plugins?search=related-view)
[![Release](https://img.shields.io/github/v/release/CarlB01/related-view)](https://github.com/CarlB01/related-view/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/CarlB01/related-view/blob/master/LICENSE)
[![Downloads](https://img.shields.io/github/downloads/CarlB01/related-view/total)](https://github.com/CarlB01/related-view/releases)
[![Stars](https://img.shields.io/github/stars/CarlB01/related-view)](https://github.com/CarlB01/related-view/stargazers)

# ✨ Related Nodes (Related-View) for Obsidian

A fast, organic, bidirectional graph designed to live right inside your Obsidian sidebar—or pop out into its own window. **Related Nodes** maps how your active note connects to the rest of your vault in real time, while letting you create, link, and grow new ideas directly inside the graph on both desktop and mobile.

> *"Structure is liberation. Your notes belong to you, and your graph should not only adapt to the way you think—it should be where your new ideas take shape."*

---

## 🌟 Why Related Nodes?

The built-in Obsidian graph is often too minimal to read at a glance, while full-screen node canvases take over your workspace and demand too much screen space. **Related Nodes** bridges that gap: an intuitive, spatial neighborhood view that stays out of your way until you need it—and expands smoothly when you want to explore deeper.

<img src="images/overview-organic-layout.gif" alt="Related Nodes organic sidebar layout and horizontal scrolling" style="max-width: 100%; width: 600px; height: auto; border-radius: 8px;">

---

## 🚀 Key Features

### 🧭 Build & Connect Directly in the Graph (3-Way Direction Compass)

Your graph isn't just a passive map anymore—it's a spatial workspace where you can build, link, and expand your knowledge network directly inside the view on both **Desktop** and **iPhone/iPad**.

* **3-Way Direction Compass:** Press and hold any node (both in the main graph and inside expanded desktop drawers) to summon a tactile direction compass around your cursor or thumb (`↑ Parent`, `↓ Child`, `← Friend`).
* **Magnetic Port Snapping & Live Preview:** Drag toward any visible node to pull a directional Bézier preview curve that magnetically snaps to and illuminates the target node's matching gate (`up`, `down`, or `left`), followed by a one-tap confirmation popover.
* **Instant Note Search & Creation:** Release your drag in open space to open a fast fuzzy-search note picker across titles, folders, and aliases—or type a new title to create and link a brand-new note in a single motion.
* **Clean Frontmatter Updates:** New links are written safely in the background via Obsidian's `processFrontMatter` API—stored as a single wikilink string for one connection, and automatically formatted into a YAML list when adding more.
* **Configurable Default Properties:** Define your preferred frontmatter keys for **Parent**, **Child**, and **Friend** links under **Settings → Related nodes**.

> 📸 *[Suggested GIF: `images/compass-drag-and-create.gif` — Holding a node to summon the 3-way compass, snapping a preview curve onto a target node's gate, and releasing in open space to create a new note]*

### 🎛 Floating Display Controls Popover

* **Graph-Style Live Panel:** Click the sliders button in the top-right corner of the graph—or choose **Display controls…** from the background menu—to open a compact floating panel inspired by Obsidian's built-in Graph View.
* **Real-Time Visual Tuning:** Adjust settings on the fly while watching the graph update immediately:
  * **Max label length** slider (`0`–`60` characters)
  * **Group preview** slider (`-1` = No pills, `0` = Tags only, `1–9` items, or `10` = All)
  * Quick toggles for **Primary aliases**, **Colorful links**, **Collapse siblings**, **Collapse friends**, and **Layout flow** (`Horizontal` / `Vertical`)

> 📸 *[Suggested GIF: `images/display-controls-live.gif` — Opening the floating Display Controls panel and adjusting Max label length and Group preview sliders in real time]*

### 🏷 Universal Tag Grouping & Category Pills

* **Category Pills Across Quadrants:** Every tag group outside the center node displays a color-matched `+/-` category pill showing the tag name and item count.
* **Full Scale (`-1` to `10`):** Set **Visible items per tag group** anywhere from `-1` (**No pills** — hides all group pills for flat lists), `0` (**Tags only** — collapses groups down to category pills), `1`–`9` (shows a preview count), up to `10` (**All** — shows all nodes expanded with pills on top).

### 📱 Mobile Fullscreen Mode & Native Graph History

* **One-Tap Fullscreen on iPhone & iPad:** Tap the expand button (`maximize-2`) below the Display Controls button to move the graph into the main workspace and hide the sidebar for distraction-free exploration. Tap collapse (`minimize-2`) to return to the sidebar and open your latest center note in the editor.
* **Native Back & Forward Navigation:** Every node click is recorded in Obsidian's built-in tab history—supporting mobile navigation arrows, popout window back/forward buttons, and your desktop keyboard shortcuts.

### ⚡ Quick Background Context Menu (Desktop & Mobile)

* **Instant Access Anywhere:** Right-click on desktop—or **long-press** on iPhone and iPad—anywhere on the empty graph background to toggle core view options or jump straight into **Display controls** and full plugin settings.

<img src="images/context-menu-demo.png" alt="Quick context menu on background right-click or long-press" style="max-width: 100%; width: 450px; height: auto; border-radius: 8px;">
<!-- 💡 ILLUSTRATION IDEA 4 (context-menu-demo.png):
A clean screenshot showing the right-click / long-press background menu open over the graph with quick toggles and label length presets. -->

### 🧭 Organic Layout & Smart Space Utilization
* **Four Semantic Quadrants:** Automatically organizes connections around your active center note into **Parents** (top), **Friends** (left), **Siblings** (right), and **Children** (bottom).
* **Adaptive Space Sharing:** When your left (Friends) or right (Siblings) section is empty or collapsed, the graph automatically shifts to reclaim the freed-up space—and stays balanced in the center when both sides are tucked away.
* **Smooth Horizontal & Vertical Scrolling:** Designed specifically for narrow sidebars on both desktop and mobile (iPhone/iPad), allowing effortless horizontal panning across multi-column areas.
* **Pop-Out Window Support:** Drag the Related Nodes tab out into a floating or secondary Obsidian window for a spacious, multi-monitor overview.

### 🪄 Expandable Drawers (Portals) for Crowded Graphs
* **Pop-Out Area Drawers:** (Mac/PC) When your *Children* (bottom) or *Siblings* (right) areas contain many notes inside a narrow sidebar, hovering or tapping to expand pops the section out into a floating, glass-blurred drawer—bringing all connection lines cleanly along with it without covering your other notes.

<img src="images/drawer-expand-demo.gif" alt="Expanding the lower and right quadrants into floating drawers" style="max-width: 100%; width: 600px; height: auto; border-radius: 8px;">

### 🎛️ Granular Collapse & Focus Controls
* **Collapse Parent Siblings (`+` / `−`):** Every parent node with sibling notes gets a circular `+` / `−` badge so you can hide or reveal each parent's branch individually—or collapse them all by default in Settings.
* **Collapse Friends (`+` / `−`):** Toggle the entire left Friends quadrant directly from a badge on the center node to instantly declutter your view.
* **Color-Matched Tag Groups:** Large clusters of notes sharing the same tag automatically group into compact, color-matched `+tag(count)` pills that expand and collapse on click.
* **Max Node Label Length:** Keep dense graphs tidy by truncating long note titles with `…` after a chosen number of characters. Hovering over any truncated node smoothly reveals its full title above neighboring cards without shifting the layout.

<img src="images/collapse-and-hover-demo.gif" alt="Collapsing parent branches, tag groups, and hovering truncated labels" style="max-width: 100%; width: 600px; height: auto; border-radius: 8px;">
<!-- 💡 ILLUSTRATION IDEA 3 (collapse-and-hover-demo.gif):
Demonstrate clicking +/- on a parent node, expanding a +tag(5) pill, and hovering over a truncated long note title to show it expanding cleanly over neighbors. -->

### 🎨 Deep Re-Supercharged Links Integration
* **Full Visual Inheritance:** Automatically picks up your tag-based colors, background tints, borders, and icons from [Re-Supercharged Links](https://github.com/CarlB01/re-supercharged-links).
* **Color-Coded Lines, Gates & Badges:** Connection lines, directional ports (gates), group pills, and node toggle buttons dynamically inherit your note colors for effortless visual scanning—with full light and dark mode support.
* **Smart Tag-First Sorting:** Styled and tagged notes (whether tagged in frontmatter or inline in the note body) are automatically grouped and sorted ahead of unstyled links in every quadrant.

### 🔍 Hidden / Exclusion Inspection Panel
* **Telemetry Badge (`i`):** Click (or **Cmd/Ctrl/Alt + Hover** on desktop, **Long-Press** on mobile) the `i` badge on the center node to inspect notes filtered out by your custom blacklist rules, neatly grouped by the exact `#tag` or filename fragment that hid them.

---

## 📦 Installation

### Option 1: Community Plugins (Recommended)
1. Open **Settings → Community Plugins** in Obsidian.
2. Search for **Related nodes**.
3. Click **Install**, then **Enable**.

### Option 2: BRAT (Beta / Early Access)
1. Install the **BRAT** plugin from Community Plugins.
2. Go to **BRAT Settings → Add Beta Plugin**.
3. Paste `https://github.com/CarlB01/related-view` and enable the plugin.

### Option 3: Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/CarlB01/related-view/releases).
2. Create a folder named `related-view` inside `.obsidian/plugins/` in your vault.
3. Move the downloaded files into the folder and reload Obsidian.

---

## 🚀 Quick Start Guide

Related Nodes works immediately with your existing `[[wikilinks]]`, and becomes even more powerful when you define relationships in your note properties (YAML frontmatter).

### 1. How Relationships Are Mapped

```text
           PARENTS
             │  \
             │   ---┐
             ▼      ▼
FRIENDS ◄► CENTER   SIBLINGS
             │
             ▼
           CHILDREN
```

| Quadrant Area | What Appears Here | How It Is Discovered |
| :--- | :--- | :--- |
| **`PARENTS`** *(Top)* | Ancestors, parent topics, or MOCs. | Configured parent `properties` or frontmatter `tags`. |
| **`FRIENDS`** *(Left)* | Lateral peer notes and related concepts. | Configured friend `properties` or frontmatter `tags` *(one-way link is enough)*. |
| **`CENTER`** | Your currently active note. | Anchors the entire spatial layout. |
| **`CHILDREN`** *(Bottom)* | Sub-notes, details, and general links. | Child properties/tags first, followed by body-text links (`undefined`). |
| **`SIBLINGS`** *(Right)* | Other notes sharing the same parent(s). | Tier 1: Explicit frontmatter siblings. Tier 2: Body-text siblings. |

💡 **Bidirectional Resolution:** You never need to maintain links in both files. Whether a parent links down to a child or a child links up to a parent, Related Nodes resolves both directions automatically.

### 2. Optional Frontmatter Setup
Add any of these properties to your notes (all property names and `tags` are customizable in **Settings → Related nodes**):

```yaml
---
parents: [[Project Overview]]
children: [[Meeting Notes]]
friends: [[Design System]]
---
```

### 3. Opening the View

* **On Desktop (Mac/Windows/Linux):**
  * Click the ✨ (**Sparkle**) icon in the left ribbon, **or**
  * Open the Command Palette (`Cmd/Ctrl + P`) and run **`Related nodes: Open semantic graph view`**.
* **On iPhone & iPad:**
  * **Swipe down** from the top of any note to open the Command Palette, then search for **`Related nodes`**.
  * *Pro Tip for Mobile:* Once opened, the view docks itself in your **left sidebar**. It stays parked out of sight while you read or write, and is always just **one swipe inward from the left edge** of your screen. You can also pin the command to your **Mobile Toolbar** (or set it as your **Quick Action**) under **Settings → Mobile**.

---

## ⚡ Technical Architecture & Performance

* **Zero-Database Memory Network:** Operates directly on Obsidian's internal in-memory metadata cache with single-pass string normalization and tag indexing—no external database, no disk polling, and a low memory footprint as you navigate.
* **Custom JavaScript Layout Solver:** Instead of relying on rigid CSS grids, a dedicated layout engine (`SlotGridSolver`) calculates available viewport slots, column packing, scroll modes, and compact mobile badges dynamically in real time.
* **Dual-Layer SVG Portals & Atomic Writes:** Uses hardware-accelerated scrolling, floating SVG overlay portals for expanded drawers, and Obsidian's background `processFrontMatter` API so new links are saved safely even while a note is open in the editor.

---

## 🔒 Privacy, Security & Vault Access

### Why does this plugin trigger a "Vault Enumeration" notice?
During automated community plugin checks, Obsidian flags plugins that call `vault.getMarkdownFiles()`. **Related Nodes** uses `vault.getMarkdownFiles()` strictly as a read-only fallback resolver to locate target notes by basename or YAML `aliases` when a direct link path isn't specified, alongside `metadataCache.resolvedLinks` to map relationships around your active note in real time.

* **Zero Persistence of Vault Paths:** File paths and note metadata are held **exclusively in volatile RAM** while the view is open. Nothing from your vault structure or note contents is ever written to disk (`data.json` stores only your plugin settings).
* **100% Local & Offline:** The plugin makes **zero network requests**—no telemetry, analytics, or external endpoints exist anywhere in the codebase.

### Dual-Layer Exclusion Architecture
To protect sensitive notes, **Related Nodes** enforces two distinct filtering layers:

1. **Layer 1 — Obsidian Core Exclusions (`metadataCache.isTargetIgnored`):** Files matching Obsidian's global *Excluded files* setting are intercepted before graph indexing begins and never enter memory.
2. **Layer 2 — Custom Blacklist Filters (`ignoreTags` / `ignoreNameFragments`):** Notes matching your custom blacklist rules are hidden from the graph quadrants and stored locally in memory so you can inspect why they were filtered via the center node's `i` panel.

---

## 🔭 Roadmap & What's Next

* [x] **Interactive Controls & Live Popover:** Colorized lines, expandable drawers, collapsible branches, category pills, and live display sliders.
* [x] **On-the-Fly Graph Building:** Create notes and wire up parent, child, and friend links directly in the view via the 3-way direction compass.
* [-] **Graphics Stabilization & Render Tuning:** Refining SVG line-drawing routines and transition smoothness for rock-solid frame rates across all viewports.
* [-] **Inline Media & Encrypted Blocks:** Decoding linked image previews inline and adding support for encrypted note blocks.

---

## 📰 Story Behind the Plugin

What started in winter 2025 as a personal experiment inspired by classic spatial outliners like *TheBrain* and *ExcaliBrain* has evolved over nearly a year of iterative building into **Related Nodes**: a clean, native-feeling Obsidian workspace where you can not only explore your vault, but actively create and connect new thoughts directly inside the graph on both desktop and iPhone.

*Legacy note: If you previously used the early `myBrain` build, your settings migrate automatically to Related Nodes when both are installed.*

## 🤝 Credits & Collaboration

* **Spatial Outliner Pioneers:** Inspired by classic associative graph tools and community plugins that champion visual thinking.
* **Obsidian Platform:** Built on Obsidian's fast local-first metadata cache and plugin ecosystem.
* **Human + AI Craftsmanship:** Reaching full in-graph node creation across desktop and iPhone would not have been possible without close collaboration with AI—combining iterative code generation with careful human curation, architecture decisions, and real-world testing.

*Created by a healthcare worker who loves graphs. If this plugin helps your workflow, feel free to star the repository or share feedback!*