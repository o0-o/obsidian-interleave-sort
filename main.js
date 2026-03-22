"use strict";

const { Plugin, PluginSettingTab, Setting } = require("obsidian");

const DEFAULT_SETTINGS = { enabled: true };

// Minimal implementation of monkey-around's around() pattern.
// Returns an uninstaller function that restores the original method.
function around(obj, methods) {
	const originals = {};
	for (const key of Object.keys(methods)) {
		const original = obj[key];
		const wrapper = methods[key](original);
		obj[key] = wrapper;
		originals[key] = original;
	}
	return function uninstall() {
		for (const key of Object.keys(originals)) {
			if (obj[key] === methods[key](originals[key])) {
				// Only restore if our wrapper is still in place
			}
			obj[key] = originals[key];
		}
	};
}

const COMPARATORS = {
	alphabetical: (a, b) =>
		a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }),
	alphabeticalReverse: (a, b) =>
		b.name.localeCompare(a.name, undefined, { sensitivity: "base", numeric: true }),
	byModifiedTime: (a, b) => b.stat.mtime - a.stat.mtime,
	byModifiedTimeReverse: (a, b) => a.stat.mtime - b.stat.mtime,
	byCreatedTime: (a, b) => b.stat.ctime - a.stat.ctime,
	byCreatedTimeReverse: (a, b) => a.stat.ctime - b.stat.ctime,
};

class InterleaveSortPlugin extends Plugin {
	async onload() {
		await this.loadSettings();
		this.addSettingTab(new InterleaveSortSettingTab(this.app, this));
		this.isPatched = false;
		this.app.workspace.onLayoutReady(() => this.patchIfNeeded());
		this.registerEvent(
			this.app.workspace.on("layout-change", () => this.patchIfNeeded())
		);
	}

	onunload() {
		// this.register() handles cleanup automatically
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.requestFileExplorerSort();
	}

	getFileExplorerView() {
		const leaf = this.app.workspace.getLeavesOfType("file-explorer")[0];
		return leaf ? leaf.view : null;
	}

	patchIfNeeded() {
		if (this.isPatched) return;
		const view = this.getFileExplorerView();
		if (!view) return;

		const proto = Object.getPrototypeOf(view);
		const plugin = this;

		// Patch the prototype so all file explorer instances are covered.
		// this.register() ensures the uninstaller runs on plugin unload.
		this.register(
			around(proto, {
				getSortedFolderItems(original) {
					return function (folder) {
						if (!plugin.settings.enabled) {
							return original.call(this, folder);
						}
						const cmp = COMPARATORS[this.sortOrder] || COMPARATORS.alphabetical;
						const children = folder.children.slice().sort(cmp);
						const items = [];
						for (const child of children) {
							const item = this.fileItems[child.path];
							if (item) items.push(item);
						}
						return items;
					};
				},
			})
		);

		this.isPatched = true;
		this.requestFileExplorerSort();
	}

	requestFileExplorerSort() {
		const view = this.getFileExplorerView();
		if (view && view.requestSort) view.requestSort();
	}
}

class InterleaveSortSettingTab extends PluginSettingTab {
	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display() {
		const { containerEl } = this;
		containerEl.empty();
		new Setting(containerEl)
			.setName("Interleave files and folders")
			.setDesc(
				"Sort files and folders together alphabetically instead of folders always on top."
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.enabled)
					.onChange(async (value) => {
						this.plugin.settings.enabled = value;
						await this.plugin.saveSettings();
					})
			);
	}
}

module.exports = InterleaveSortPlugin;
