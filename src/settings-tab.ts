import { type App, PluginSettingTab, type SettingDefinitionItem } from 'obsidian';
import { GROUPS, LABEL } from './constants';
import { T } from './i18n';
import type AudioDeckPlugin from './main';
import type { Group } from './types';

/** Keys of the settings shown in the tab; per-category values are `<field>.<group>`. */
type Key =
  | 'simpleMode'
  | `roots.${Group}`
  | `fadeMs.${Group}`
  | 'extensions'
  | 'tileMinWidth'
  | 'bufferMaxMB'
  | 'avoidStatusBar'
  | 'bottomSpace';

/** How a setting is read and written, including what has to happen after a change. */
interface Field {
  get(): unknown;
  set(value: unknown): void;
}

/** A text value from a control; anything else counts as empty. */
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Rejects values that are not a number of 0 or more (number fields). */
function nonNegative(value: number): string | void {
  if (!Number.isFinite(value) || value < 0) return T.invalidNumber;
}

/**
 * Settings tab built with Obsidian's declarative settings API, so every setting
 * can be found in the search of Obsidian's settings.
 */
export class AudioDeckSettingTab extends PluginSettingTab {
  /** Every key of the tab; `createFields()` returns a record, so the compiler checks that none is missing. */
  private readonly fields: ReadonlyMap<string, Field>;

  constructor(app: App, private readonly plugin: AudioDeckPlugin) {
    super(app, plugin);
    this.fields = new Map(Object.entries(this.createFields()));
  }

  getSettingDefinitions(): SettingDefinitionItem<Key>[] {
    return [
      { name: T.simpleMode, desc: T.simpleModeDesc, control: { type: 'toggle', key: 'simpleMode' } },
      ...GROUPS.map((g): SettingDefinitionItem<Key> => ({
        type: 'group',
        heading: LABEL[g],
        items: [
          {
            name: T.rootPath,
            desc: `${T.groupDesc[g]} ${T.rootPathDesc}`,
            aliases: [LABEL[g]],
            control: { type: 'folder', key: `roots.${g}`, placeholder: T.rootPlaceholder },
          },
          {
            name: T.fadeTime,
            desc: T.fadeTimeDesc,
            aliases: [LABEL[g]],
            control: { type: 'number', key: `fadeMs.${g}`, min: 0, step: 'any', validate: nonNegative },
          },
        ],
      })),
      {
        type: 'group',
        heading: T.advanced,
        items: [
          { name: T.extensions, desc: T.extensionsDesc, control: { type: 'text', key: 'extensions' } },
          {
            name: T.tileWidth,
            desc: T.tileWidthDesc,
            control: { type: 'slider', key: 'tileMinWidth', min: 70, max: 220, step: 10 },
          },
          {
            name: T.bufferMax,
            desc: T.bufferMaxDesc,
            control: { type: 'number', key: 'bufferMaxMB', min: 0, step: 'any', validate: nonNegative },
          },
          { name: T.avoidStatusBar, desc: T.avoidStatusBarDesc, control: { type: 'toggle', key: 'avoidStatusBar' } },
          {
            name: T.bottomSpace,
            desc: T.bottomSpaceDesc,
            control: { type: 'number', key: 'bottomSpace', min: 0, step: 'any', validate: nonNegative },
          },
        ],
      },
    ];
  }

  getControlValue(key: string): unknown {
    return this.fields.get(key)?.get();
  }

  setControlValue(key: string, value: unknown): void {
    const field = this.fields.get(key);
    if (!field) return;
    field.set(value);
    this.plugin.saveSoon();
  }

  private createFields(): Record<Key, Field> {
    const p = this.plugin;
    const updateBottomSpace = () => p.forEachView((view) => view.updateBottomSpace());
    const perGroup = <F extends string>(
      prefix: F,
      make: (g: Group) => Field,
    ): Record<`${F}.${Group}`, Field> => {
      const result = {} as Record<`${F}.${Group}`, Field>;
      for (const g of GROUPS) result[`${prefix}.${g}`] = make(g);
      return result;
    };

    return {
      simpleMode: {
        get: () => p.settings.simpleMode,
        set: (v) => p.setSimpleMode(v === true),
      },
      ...perGroup('roots', (g) => ({
        get: () => p.settings.roots[g],
        set: (v) => {
          p.settings.roots[g] = text(v).trim();
          p.invalidateIndex();
        },
      })),
      ...perGroup('fadeMs', (g) => ({
        get: () => p.settings.fadeMs[g],
        set: (v) => {
          p.settings.fadeMs[g] = Number(v);
        },
      })),
      extensions: {
        get: () => p.settings.extensions,
        set: (v) => {
          p.settings.extensions = text(v);
          p.invalidateIndex();
        },
      },
      tileMinWidth: {
        get: () => p.settings.tileMinWidth,
        set: (v) => {
          p.settings.tileMinWidth = Number(v);
          p.refreshViews();
        },
      },
      bufferMaxMB: {
        get: () => p.settings.bufferMaxMB,
        set: (v) => {
          p.settings.bufferMaxMB = Number(v);
        },
      },
      avoidStatusBar: {
        get: () => p.settings.avoidStatusBar,
        set: (v) => {
          p.settings.avoidStatusBar = v === true;
          updateBottomSpace();
        },
      },
      bottomSpace: {
        get: () => p.settings.bottomSpace,
        set: (v) => {
          p.settings.bottomSpace = Number(v);
          updateBottomSpace();
        },
      },
    };
  }
}
