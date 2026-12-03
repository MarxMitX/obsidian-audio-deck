import { AbstractInputSuggest, type App, PluginSettingTab, Setting, type TextComponent, TFolder } from 'obsidian';
import { GROUPS, LABEL } from './constants';
import { T } from './i18n';
import type AudioDeckPlugin from './main';
import { collator } from './utils';

/** Type-ahead for vault folders in a text field. */
class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(app: App, inputEl: HTMLInputElement, onPick: (path: string) => void) {
    super(app, inputEl);
    this.onSelect((folder) => {
      this.setValue(folder.path);
      onPick(folder.path);
      this.close();
    });
  }

  protected getSuggestions(query: string): TFolder[] {
    const q = query.toLowerCase();
    return this.app.vault.getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && f.path !== '/' && f.path.toLowerCase().includes(q))
      .sort((a, b) => collator.compare(a.path, b.path))
      .slice(0, 100);
  }

  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(folder.path);
  }
}

export class AudioDeckSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: AudioDeckPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    const p = this.plugin;
    const s = p.settings;
    containerEl.empty();

    new Setting(containerEl)
      .setName(T.simpleMode)
      .setDesc(T.simpleModeDesc)
      .addToggle((tg) => tg.setValue(s.simpleMode).onChange((v) => p.setSimpleMode(v)));

    for (const g of GROUPS) {
      new Setting(containerEl).setName(LABEL[g]).setDesc(T.groupDesc[g]).setHeading();
      new Setting(containerEl)
        .setName(T.rootPath)
        .setDesc(T.rootPathDesc)
        .addText((text) => {
          const apply = (v: string) => {
            s.roots[g] = v.trim();
            p.invalidateIndex();
            p.saveSoon();
          };
          text.setPlaceholder(T.rootPlaceholder).setValue(s.roots[g]).onChange(apply);
          new FolderSuggest(this.app, text.inputEl, apply);
          text.inputEl.addClass('ad-setting-path');
        });
      new Setting(containerEl)
        .setName(T.fadeTime)
        .setDesc(T.fadeTimeDesc)
        .addText((t) => this.numberInput(t, s.fadeMs[g], (v) => {
          s.fadeMs[g] = v;
        }));
    }

    new Setting(containerEl).setName(T.advanced).setHeading();
    new Setting(containerEl)
      .setName(T.extensions)
      .setDesc(T.extensionsDesc)
      .addText((t) => t.setValue(s.extensions).onChange((v) => {
        s.extensions = v;
        p.invalidateIndex();
        p.saveSoon();
      }));
    new Setting(containerEl)
      .setName(T.tileWidth)
      .setDesc(T.tileWidthDesc)
      .addSlider((sl) => sl.setLimits(70, 220, 10).setValue(s.tileMinWidth)
        .onChange((v) => {
          s.tileMinWidth = v;
          p.saveSoon();
          p.refreshViews();
        }));
    new Setting(containerEl)
      .setName(T.bufferMax)
      .setDesc(T.bufferMaxDesc)
      .addText((t) => this.numberInput(t, s.bufferMaxMB, (v) => {
        s.bufferMaxMB = v;
      }));
    new Setting(containerEl)
      .setName(T.avoidStatusBar)
      .setDesc(T.avoidStatusBarDesc)
      .addToggle((tg) => tg.setValue(s.avoidStatusBar).onChange((v) => {
        s.avoidStatusBar = v;
        p.saveSoon();
        p.forEachView((view) => view.updateBottomSpace());
      }));
    new Setting(containerEl)
      .setName(T.bottomSpace)
      .setDesc(T.bottomSpaceDesc)
      .addText((t) => this.numberInput(t, s.bottomSpace, (v) => {
        s.bottomSpace = v;
        p.forEachView((view) => view.updateBottomSpace());
      }));
  }

  /** Text field accepting non-negative numbers only. */
  private numberInput(text: TextComponent, value: number, set: (v: number) => void): void {
    text.inputEl.type = 'number';
    text.inputEl.min = '0';
    text.setValue(String(value)).onChange((v) => {
      const n = Number(v);
      if (v === '' || !isFinite(n) || n < 0) return;
      set(n);
      this.plugin.saveSoon();
    });
  }
}
