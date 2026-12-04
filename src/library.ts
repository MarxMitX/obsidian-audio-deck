import { normalizePath, type TAbstractFile, TFile, TFolder } from 'obsidian';
import { ALL, GROUPS, ROOT } from './constants';
import type AudioDeckPlugin from './main';
import type { FolderIndex, Group, PerGroup } from './types';
import { collator, normalizeRoot } from './utils';

/** Audio files of the vault: index per category root folder and folder lookups. */
export class Library {
  private index: PerGroup<FolderIndex> | null = null;

  constructor(private readonly plugin: AudioDeckPlugin) {}

  /** Forget the index; it is rebuilt on the next access. */
  invalidate(): void {
    this.index = null;
  }

  extensions(): Set<string> {
    return new Set(this.plugin.settings.extensions.split(/[,;\s]+/)
      .map((e) => e.replace(/^\./, '').toLowerCase())
      .filter(Boolean));
  }

  isAudio(f: TAbstractFile | null, exts: Set<string> = this.extensions()): f is TFile {
    return f instanceof TFile && exts.has(f.extension.toLowerCase());
  }

  get(group: Group): FolderIndex {
    if (!this.index) this.index = this.build();
    return this.index[group];
  }

  hasFolders(group: Group): boolean {
    const idx = this.get(group);
    return idx.root !== null && idx.keys.length > 0;
  }

  /** The selected dropdown value, falling back to the first folder if it no longer exists. */
  selectedKey(group: Group): string {
    const idx = this.get(group);
    const cur = this.plugin.settings.selectedFolder[group];
    return cur === ALL || idx.folders.has(cur) ? cur : (idx.keys[0] ?? ALL);
  }

  /** Files for a dropdown value (a folder key or ALL). */
  filesFor(group: Group, key: string): TFile[] {
    const idx = this.get(group);
    if (key !== ALL) return idx.folders.get(key) ?? [];
    const files: TFile[] = [];
    for (const arr of idx.folders.values()) files.push(...arr);
    return files.sort((a, b) => collator.compare(a.basename, b.basename));
  }

  /** Path of a file relative to the root folder of the category. */
  relPath(group: Group, file: TFile): string {
    const root = this.get(group).root;
    return root ? file.path.slice(root.length + 1) : file.path;
  }

  /** All audio files below a folder (recursive), sorted by path. */
  filesBelow(folder: TFolder, exts: Set<string> = this.extensions()): TFile[] {
    const files: TFile[] = [];
    const walk = (f: TFolder) => {
      for (const c of f.children) {
        if (c instanceof TFolder) walk(c);
        else if (this.isAudio(c, exts)) files.push(c);
      }
    };
    walk(folder);
    return files.sort((a, b) => collator.compare(a.path, b.path));
  }

  /**
   * Audio files of a playlist entry (`[[File.mp3]]`, `File.mp3`, `Folder/File.mp3` or a folder: all audio files
   * below it). Empty if nothing was found.
   */
  resolveEntry(entry: string, sourcePath: string, exts: Set<string> = this.extensions()): TFile[] {
    const found = this.lookUp(entry, sourcePath);
    if (found instanceof TFolder) return this.filesBelow(found, exts);
    return this.isAudio(found, exts) ? [found] : [];
  }

  /** The audio file of a button entry or sound link; like resolveEntry, but folders do not count. */
  resolveFile(entry: string, sourcePath: string, exts: Set<string> = this.extensions()): TFile | null {
    const found = this.lookUp(entry, sourcePath);
    return this.isAudio(found, exts) ? found : null;
  }

  /**
   * File or folder of an entry. A wiki link is resolved like any link in the note; other text first as a path from
   * the vault root (file or folder), then like a link (by name, or by the end of the path if the name is not unique).
   */
  private lookUp(entry: string, sourcePath: string): TAbstractFile | null {
    const { vault, metadataCache } = this.plugin.app;
    const link = entry.match(/^!?\[\[([^\]]+)\]\]$/);
    if (link) {
      const target = link[1].split('|')[0].split('#')[0].trim();
      return metadataCache.getFirstLinkpathDest(target, sourcePath);
    }
    const text = entry.replace(/^["']|["']$/g, '').trim();
    if (!text) return null;
    return vault.getAbstractFileByPath(normalizePath(text)) ?? metadataCache.getFirstLinkpathDest(text, sourcePath);
  }

  /** Next file in the same folder; at the end null or (wrap) the first one. */
  nextSibling(file: TFile, wrap: boolean): TFile | null {
    const exts = this.extensions();
    const list = file.parent
      ? file.parent.children.filter((f): f is TFile => this.isAudio(f, exts))
        .sort((a, b) => collator.compare(a.basename, b.basename))
      : [file];
    if (!list.length) return null;
    const i = list.findIndex((f) => f.path === file.path);
    if (i + 1 < list.length) return list[i + 1];
    return wrap ? list[0] : null;
  }

  /** Index of the category root folders; only these folders are read, not the whole vault. */
  private build(): PerGroup<FolderIndex> {
    const exts = this.extensions();
    const idx = {} as PerGroup<FolderIndex>;
    for (const g of GROUPS) {
      const root = normalizeRoot(this.plugin.settings.roots[g]);
      const rootFolder = root === null ? null : this.plugin.app.vault.getFolderByPath(root);
      const folders = new Map<string, TFile[]>();
      if (root !== null && rootFolder) {
        for (const f of this.filesBelow(rootFolder, exts)) {
          const parent = f.parent ? f.parent.path : root;
          const rel = parent === root ? ROOT : parent.slice(root.length + 1);
          let list = folders.get(rel);
          if (!list) folders.set(rel, (list = []));
          list.push(f);
        }
        for (const arr of folders.values()) arr.sort((a, b) => collator.compare(a.basename, b.basename));
      }
      const keys = [...folders.keys()].sort((a, b) => (a === ROOT ? -1 : b === ROOT ? 1 : collator.compare(a, b)));
      idx[g] = { root, folders, keys };
    }
    return idx;
  }
}
