// Builds a demo vault for screenshots and manual testing: `.demo-vault/` in the project root.
//
//   node scripts/demo-vault.mjs        (or: npm run demo-vault)
//
// The vault contains a folder structure with silent audio files (generated with ffmpeg, so the
// demo never makes noise), session notes with playlists and sound buttons, the plugin settings and the current
// build of the plugin (run `npm run build` first). Running it again rebuilds the vault from scratch.
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEMO_VAULT = path.join(projectRoot, '.demo-vault');

/** Audio files: path below `Audio/` -> length in seconds. */
const AUDIO = {
  'Music/Battle/Epic Fight.mp3': 220,
  'Music/Battle/Ambush.mp3': 184,
  'Music/Battle/Last Stand.mp3': 251,
  'Music/Battle/Ruins.mp3': 197,
  'Music/Battle/Skirmish.mp3': 143,
  'Music/Battle/Dragon Attack.mp3': 266,
  'Music/Tavern/Drunken Bard.mp3': 175,
  'Music/Tavern/Hearth and Ale.mp3': 203,
  'Music/Tavern/Jig of the Prancing Pony.mp3': 158,
  'Music/Travel/Open Road.mp3': 240,
  'Music/Travel/Mountain Pass.mp3': 212,
  'Music/Mystery/Whispering Halls.mp3': 230,
  // Ambiance is sorted into several levels (README: "Folders at any depth")
  'Ambiance/Places/Forest/Forest - Day.mp3': 60,
  'Ambiance/Places/Forest/Birds.mp3': 55,
  'Ambiance/Places/Forest/Stream.mp3': 70,
  'Ambiance/Places/Forest/Night/Forest - Night.mp3': 60,
  'Ambiance/Places/Forest/Night/Owls.mp3': 40,
  'Ambiance/Places/Forest/Night/Wolves Distant.mp3': 45,
  'Ambiance/Places/City/Market/Market Crowd.mp3': 75,
  'Ambiance/Places/City/Harbour/Harbour.mp3': 80,
  'Ambiance/Places/Ruins/Wind in the ruins.mp3': 60,
  'Ambiance/Places/Ruins/Cave/Dripping Cave.mp3': 50,
  'Ambiance/Weather/Rain/Rain Light.mp3': 60,
  'Ambiance/Weather/Rain/Rain Heavy.mp3': 60,
  'Ambiance/Weather/Storm/Thunderstorm.mp3': 90,
  'SFX/Weapons/Sword Clash.mp3': 6,
  'SFX/Weapons/Arrow Hit.mp3': 1,
  'SFX/Weapons/Bow Release.mp3': 1,
  'SFX/Weapons/Shield Block.mp3': 2,
  'SFX/Magic/Fireball.mp3': 3,
  'SFX/Magic/Healing Spell.mp3': 4,
  'SFX/Magic/Lightning Bolt.mp3': 3,
  'SFX/Creatures/Dragon Roar.mp3': 5,
  'SFX/Creatures/Goblin Laugh.mp3': 6,
  'SFX/Creatures/Wolf Howl.mp3': 4,
  'SFX/Doors/Door Creak.mp3': 3,
  'SFX/Doors/Door Slam.mp3': 1,
};

const SESSION_NOTE = `# Session 12 – The ruins of Karak

The party follows the old road into the [ruins](audio-deck:music:Ruins.mp3). Goblins wait behind the collapsed gate – the first [arrow](audio-deck:Arrow Hit.mp3) misses by a hair, and their chief laughs: [![Goblin|40](Goblin.svg)](<audio-deck:Goblin Laugh.mp3>)

## Scene 1: Ambush

\`\`\`audio-deck-playlist
Name: "Ambush in the ruins"
Music: Exclusive, Continue
  - [[Epic Fight.mp3]]
  - [[Ruins.mp3]]
  - [[Ambush.mp3]]
Ambiance: Loop
  - [[Wind in the ruins.mp3]]
  - Audio/Ambiance/Weather
SFX: Auto-play, Auto-remove
  - [[Arrow Hit.mp3]]
  - [[Sword Clash.mp3]]
  - [[Goblin Laugh.mp3]]
  - [[Shield Block.mp3]]
\`\`\`

## Scene 2: Back at the tavern

\`\`\`audio-deck-playlist
Name: "Tavern"
Music:
  - Audio/Music/Tavern
Ambiance:
  - [[Market Crowd.mp3]]
\`\`\`
`;

const BUTTONS_NOTE = `# Session 13 – Into the depths

The goblins flee into the caves. Arrows fly from the dark – [Arrow Hit](audio-deck:Arrow Hit.mp3) – and one of them laughs: [Goblin Laugh](<audio-deck:sfx:Goblin Laugh.mp3>). Deeper inside, water drips: [Dripping Cave](audio-deck:ambiance:Dripping Cave.mp3).

> [!tip] Quick sounds
> [Door Creak](audio-deck:Door Creak.mp3) · [Dragon Roar](audio-deck::Dragon Roar.mp3)

| Creature | Sound |
|---|---|
| Wolf | [Howl](audio-deck:Wolf Howl.mp3) |
| Dragon | [Roar](audio-deck:sfx:Dragon Roar.mp3) |

\`\`\`audio-deck-buttons
- [[Sword Clash.mp3]]
- Fireball.mp3
- [[Healing Spell.mp3|Heal]]
Music:
- [[Dragon Attack.mp3]]
\`\`\`

Who is there? [![Goblin|56](Goblin.svg)](<audio-deck:Goblin Laugh.mp3>) [![[Wolf.svg|56]]](audio-deck:Wolf%20Howl.mp3) [![Dragon](Dragon.svg)](audio-deck:music:Dragon Attack.mp3)

Without a button, as plain links: the bard hums [a tavern song](audio-deck-hidden:music:Drunken Bard.mp3), a goblin peeks in [![[Goblin.svg|40]]](audio-deck-hidden:Goblin%20Laugh.mp3).

From another plugin or app: [Skirmish](obsidian://audio-deck?music=Skirmish.mp3)
`;

/** Simple creature portraits for the image buttons: [fur, eye colour, ears]. */
const PORTRAITS = {
  'Goblin.svg': ['#6a9a3a', '#f4d03f', 'M14 34 L2 20 L22 26 Z M50 34 L62 20 L42 26 Z'],
  'Wolf.svg': ['#7d7f86', '#e8b23a', 'M16 24 L18 4 L28 18 Z M48 24 L46 4 L36 18 Z'],
  'Dragon.svg': ['#a33a32', '#ffcf40', 'M18 20 L12 2 L26 14 Z M46 20 L52 2 L38 14 Z'],
};

function portrait([fur, eyes, ears]) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="8" fill="#2b2b33"/>
  <path d="${ears}" fill="${fur}"/>
  <ellipse cx="32" cy="38" rx="20" ry="18" fill="${fur}"/>
  <circle cx="24" cy="34" r="4" fill="${eyes}"/><circle cx="40" cy="34" r="4" fill="${eyes}"/>
  <circle cx="24" cy="34" r="1.6" fill="#111"/><circle cx="40" cy="34" r="1.6" fill="#111"/>
  <path d="M24 46 Q32 51 40 46" stroke="#111" stroke-width="2" fill="none"/>
</svg>
`;
}

const PLUGIN_DATA = {
  roots: { music: 'Audio/Music', ambiance: 'Audio/Ambiance', sfx: 'Audio/SFX' },
  selectedFolder: { music: 'Battle', ambiance: 'Places/Forest', sfx: 'Weapons' },
};

function makeSilentMp3(file, seconds) {
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=22050:cl=mono',
    '-t', String(seconds), '-b:a', '16k', file,
  ]);
}

export async function buildDemoVault() {
  await rm(DEMO_VAULT, { recursive: true, force: true });
  for (const [rel, seconds] of Object.entries(AUDIO)) {
    const file = path.join(DEMO_VAULT, 'Audio', rel);
    await mkdir(path.dirname(file), { recursive: true });
    makeSilentMp3(file, seconds);
  }
  await mkdir(path.join(DEMO_VAULT, 'Sessions'), { recursive: true });
  await writeFile(path.join(DEMO_VAULT, 'Sessions', 'Session 12.md'), SESSION_NOTE);
  await writeFile(path.join(DEMO_VAULT, 'Sessions', 'Session 13.md'), BUTTONS_NOTE);
  await mkdir(path.join(DEMO_VAULT, 'Images'), { recursive: true });
  for (const [name, colours] of Object.entries(PORTRAITS)) {
    await writeFile(path.join(DEMO_VAULT, 'Images', name), portrait(colours));
  }

  const obsidian = path.join(DEMO_VAULT, '.obsidian');
  const plugin = path.join(obsidian, 'plugins', 'audio-deck');
  await mkdir(plugin, { recursive: true });
  for (const f of ['main.js', 'manifest.json', 'styles.css']) {
    await copyFile(path.join(projectRoot, f), path.join(plugin, f));
  }
  await writeFile(path.join(plugin, 'data.json'), JSON.stringify(PLUGIN_DATA, null, 2));
  await writeFile(path.join(obsidian, 'community-plugins.json'), JSON.stringify(['audio-deck']));
  await writeFile(path.join(obsidian, 'app.json'), JSON.stringify({ showInlineTitle: false }));
  await writeFile(path.join(obsidian, 'appearance.json'), JSON.stringify({ theme: 'obsidian' }));
  // Sanity check: the plugin build exists and is current enough to load
  await readFile(path.join(plugin, 'main.js'));
  console.log(`Demo vault built in ${DEMO_VAULT}`);
}

// Executed directly (not imported)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildDemoVault();
}
