[![Obsidian Plugin](https://img.shields.io/badge/Obsidian-Plugin-%23483699.svg?logo=obsidian&logoColor=white)](https://obsidian.md)
[![Available in Community Plugins](https://img.shields.io/badge/Obsidian-Community%20Plugins-success)](https://obsidian.md/plugins?search=related-view)
[![Release](https://img.shields.io/github/v/release/CarlB01/related-view)](https://github.com/CarlB01/related-view/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/CarlB01/related-view/blob/master/LICENSE)
[![Downloads](https://img.shields.io/github/downloads/CarlB01/related-view/total)](https://github.com/CarlB01/related-view/releases)
[![Stars](https://img.shields.io/github/stars/CarlB01/related-view)](https://github.com/CarlB01/related-view/stargazers)

# ✨ Related Nodes (Related-View) for Obsidian

A fast, organic, bidirectional graph view designed to live right inside your Obsidian sidebar—or pop out into its own dedicated window. **Related Nodes** maps, classifies, and visualizes how your active note connects to the rest of your vault in real time, without heavy database overhead.

> *"Structure is liberation. Your notes belong to you, and your graph should adapt to the way you think."*

---

## 🌟 Why Related Nodes?

The built-in Obsidian graph is often too minimal to read at a glance, while full-screen node canvases take over your workspace and demand too much screen space. **Related Nodes** bridges that gap: an intuitive, spatial neighborhood view that stays out of your way until you need it—and expands smoothly when you want to explore deeper.

<img src="images/overview-organic-layout.gif" alt="Related Nodes organic sidebar layout and horizontal scrolling" style="max-width: 100%; width: 600px; height: auto; border-radius: 8px;">
<!-- 💡 ILLUSTRATION IDEA 1 (overview-organic-layout.gif):
Show the plugin in the left or right sidebar as you click through 2–3 different notes. Highlight how the 4 quadrants (Parents, Friends, Siblings, Children) rearrange organically, with smooth horizontal scrolling and colored connection lines. -->

---

## 🚀 Key Features

### 🧭 Organic Layout & Smart Space Utilization
* **Four Semantic Quadrants:** Automatically organizes connections around your active center note into **Parents** (top), **Friends** (left), **Siblings** (right), and **Children** (bottom).
* **Adaptive Space Sharing:** When your left (Friends) or right (Siblings) section is empty or collapsed, the graph automatically shifts to reclaim the freed-up space—and stays balanced in the center when both sides are tucked away.
* **Smooth Horizontal & Vertical Scrolling:** Designed specifically for narrow sidebars on both desktop and mobile (iPhone/iPad), allowing effortless horizontal panning across multi-column areas.
* **Pop-Out Window Support:** Drag the Related Nodes tab out into a floating or secondary Obsidian window for a spacious, multi-monitor overview.

### 🪄 Expandable Drawers (Portals) for Crowded Graphs
* **Pop-Out Area Drawers:** (Mac/PC) When your *Children* (bottom) or *Siblings* (right) areas contain many notes inside a narrow sidebar, hovering or tapping to expand pops the section out into a floating, glass-blurred drawer—bringing all connection lines cleanly along with it without covering your other notes.

<img src="images/drawer-expand-demo.gif" alt="Expanding the lower and right quadrants into floating drawers" style="max-width: 100%; width: 600px; height: auto; border-radius: 8px;">
<!-- 💡 ILLUSTRATION IDEA 2 (drawer-expand-demo.gif):
Show a crowded note in a narrow sidebar where the lower or right area expands out over the main editor pane like a drawer, revealing all columns and glowing connection lines. -->

### 🎛️ Granular Collapse & Focus Controls
* **Collapse Parent Siblings (`+` / `−`):** Every parent node with sibling notes gets a circular `+` / `−` badge so you can hide or reveal each parent's branch individually—or collapse them all by default in Settings.
* **Collapse Friends (`+` / `−`):** Toggle the entire left Friends quadrant directly from a badge on the center node to instantly declutter your view.
* **Color-Matched Tag Groups:** Large clusters of notes sharing the same tag automatically group into compact, color-matched `+tag(count)` pills that expand and collapse on click.
* **Max Node Label Length:** Keep dense graphs tidy by truncating long note titles with `…` after a chosen number of characters. Hovering over any truncated node smoothly reveals its full title above neighboring cards without shifting the layout.

<img src="images/collapse-and-hover-demo.gif" alt="Collapsing parent branches, tag groups, and hovering truncated labels" style="max-width: 100%; width: 600px; height: auto; border-radius: 8px;">
<!-- 💡 ILLUSTRATION IDEA 3 (collapse-and-hover-demo.gif):
Demonstrate clicking +/- on a parent node, expanding a +tag(5) pill, and hovering over a truncated long note title to show it expanding cleanly over neighbors. -->

### ⚡ Quick Context Menu (Desktop & Mobile)
* **Instant Controls Anywhere:** Right-click on desktop—or **long-press** on iPhone and iPad—anywhere on the empty graph background to open a native quick menu. Toggle aliases, collapse rules, colorful links, or switch max label lengths on the fly without leaving your workspace.

<img src="images/context-menu-demo.png" alt="Quick context menu on background right-click or long-press" style="max-width: 100%; width: 450px; height: auto; border-radius: 8px;">
<!-- 💡 ILLUSTRATION IDEA 4 (context-menu-demo.png):
A clean screenshot showing the right-click / long-press background menu open over the graph with quick toggles and label length presets. -->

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
3. Paste `https://github.com` and enable the plugin.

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
| **`PARENTS`** *(Top)* | Ancestors, parent topics, or MOCs. | Configured parent properties or frontmatter `#tags`. |
| **`FRIENDS`** *(Left)* | Lateral peer notes and related concepts. | Configured friend properties or frontmatter `#tags` *(one-way link is enough)*. |
| **`CENTER`** | Your currently active note. | Anchors the entire spatial layout. |
| **`CHILDREN`** *(Bottom)* | Sub-notes, details, and general links. | Child properties/tags first, followed by body-text links (`undefined`). |
| **`SIBLINGS`** *(Right)* | Other notes sharing the same parent(s). | Tier 1: Explicit frontmatter siblings. Tier 2: Body-text siblings. |

💡 **Bidirectional Resolution:** You never need to maintain links in both files. Whether a parent links down to a child or a child links up to a parent, Related Nodes resolves both directions automatically.

### 2. Optional Frontmatter Setup
Add any of these properties to your notes (all property names and `#tags` are customizable in **Settings → Related nodes**):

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

* **Zero-Database Memory Network:** Operates directly on Obsidian's internal in-memory metadata cache—no external database indexing, no disk polling, and instant updates as you navigate.
* **Modern CSS Anchor & Flex Layout:** Built on responsive Flexbox columns and CSS Anchor Positioning with hardware-accelerated scrolling, touch-friendly hit targets for iOS, and dual-layer SVG portals for clean z-index separation.
* **Low Memory & Battery Footprint:** String normalization and tag indexing happen once per note load, while debounced redraws and element recycling keep frame rates smooth even in large vaults.

> 📖 Want to dive deeper into the data structures and rendering pipeline? Read the [Technical Description](./technical%20description.md)- needs updating.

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

Development follows a clear, step-by-step progression:

* [x] **Rich Interactive Controls:** Colorized lines and gates, expandable drawers, parent/friend collapse toggles, label truncation, and quick background context menus.
* [ ] **Intelligent Area & Space Allocation:** Next up is making the larger quadrants even smarter—dynamically balancing and redistributing available screen space based on where your notes actually live.
* [ ] **Deep Performance & Code Optimization:** Refining internal caching and rendering passes to make large-graph updates even faster and lighter.
* [ ] **On-the-Fly Relationship Editing:** Add or modify parent, child, and friend links directly from node context menus.
* [ ] **Inline Image Previews & Encrypted Block Support:** Decode linked image assets inline and add specialized handling for *Meld Encrypt* blocks.

---

## 📰 Backstory

What started in spring 2026 as a personal experiment inspired by classic spatial outliners like *TheBrain* and *ExcaliBrain* has evolved into **Related Nodes**: a clean, native-feeling Obsidian extension built to blend seamlessly into any workflow—whether you use structured frontmatter hierarchies or organic daily notes.

*Legacy note: If you previously used the early `myBrain` build, your settings migrate automatically to Related Nodes when both are installed.*

---

## 🤝 Acknowledgments

* **Harlan and the creators of TheBrain** for pioneering spatial associative knowledge graphs.
* **Zsolt Viczián** for *ExcaliBrain* and inspiring the Obsidian community around structured visual thinking.
* **Licat and Silver** for building Obsidian and its extensible local-first ecosystem.

---

*Developed with passion by a healthcare worker who loves graphs and believes semantic structure should belong to everyone. If you find this plugin useful, consider starring the repository!*
