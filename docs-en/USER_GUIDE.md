# MP Ukagaka User Guide

> 🎭 Add cute Ukagaka (Desktop Mascots) to your WordPress site

---

## 📑 Table of Contents

### Part 1: Basic Settings

1. [Introduction](#introduction)
2. [Installation & Activation](#installation--activation)
3. [Quick Start](#quick-start)
4. [Basic Settings](#basic-settings)
5. [Ukagaka Management](#ukagaka-management)
6. [Custom Emoji System](#custom-emoji-system)
7. [Touch, Decoration, and Sleep Interactions](#touch-decoration-and-sleep-interactions)
8. [Secret Grimoire (Secret Menu)](#secret-grimoire-secret-menu)

### Part 2: AI Features

9. [LLM Settings (AI Dialogue Engine)](#llm-settings-ai-dialogue-engine)
10. [Page Awareness Feature](#page-awareness-feature)
11. [Interactive Chat Mode](#interactive-chat-mode)
12. [Thinking Mode](#thinking-mode)
13. [Weather Awareness Feature](#weather-awareness-feature)
14. [Automated Diary Feature](#automated-diary-feature)

### Part 3: Static Dialogue Features

15. [External Dialogue Files](#external-dialogue-files)
16. [Dialogue Settings](#dialogue-settings)
17. [Special Codes](#special-codes)
18. [Extensions](#extensions)

19. [FAQ](#faq)

---

## Introduction

MP Ukagaka is a WordPress plugin that lets you display interactive desktop mascot characters (Ukagaka/Nanika) on your website. Characters can display custom dialogue messages and support AI page awareness, automatically generating comments based on article content.

### Key Features

- 🎨 **Multi-Character Support**: Create and manage multiple Ukagaka characters
- 💬 **Custom Dialogue**: Set exclusive dialogue content for each character
- 🤖 **Universal LLM Interface**: Supports Ollama, Gemini, OpenAI, and Claude AI services
- 🧠 **AI Page Awareness**: Automatically generates comments based on article content
- 🌍 **Multi-Language**: Supports Traditional Chinese, Japanese, and English
- 📁 **External Dialogue Files**: Supports TXT and JSON format dialogue files
- ⚙️ **Highly Customizable**: Typing speed, display position, styles, and more are adjustable
- 🎭 **Custom Prompt System**: Markdown-formatted System Prompt for structured character settings
- 🎁 **Gift / Feeding Interactions**: Visitors can give configured food or gift items to the character in Chat Mode
- 📖 **Secret Grimoire**: A hidden menu, opened by typing `/frieren`, with story replay, balloon colours and typing speed, a site "mana" reading, tea and reading timers, and a small dungeon to explore with the character

---

# Part 1: Basic Settings

> Settings in this section apply regardless of whether AI features are enabled.

---

## Installation & Activation

### System Requirements

- WordPress 5.0 or higher
- PHP 7.4 or higher
- Modern browser with JavaScript support
- For AI features: the OpenSSL PHP extension and an `AUTH_KEY` in `wp-config.php` (API keys are not saved without them)

### Installation Steps

1. Download `mp-ukagaka.zip` from the assets of the latest [GitHub Release](https://github.com/Horlicks-p/mp-ukagaka/releases/latest). Use that asset, not GitHub's "Source code" archive, whose top-level folder name differs.
2. Log in to WordPress Admin → **Plugins** → **Add New**
3. Click "Upload Plugin" and select the downloaded ZIP file
4. Click "Install Now"
5. After installation, click "Activate Plugin"

After activation, go to **Settings** → **MP Ukagaka** to configure. Later versions appear on the WordPress **Plugins** / **Updates** screens like any other plugin update; they are fetched from the same GitHub Release asset.

---

## Quick Start

### 5-Minute Setup

1. **Go to Settings**: WordPress Admin → Settings → MP Ukagaka
2. **Confirm Default Ukagaka**: In **General Settings**, ensure a "Default Ukagaka" is selected, then check "Default Show Ukagaka" and "Default Show Balloon"
3. **Save Settings**: Click the "Save" button
4. **Check the Result**: Go to your site's frontend — you should see the Ukagaka character in the bottom right corner

---

## Basic Settings

Go to **Settings** → **MP Ukagaka** → **General Settings**

### Display Settings

| Setting | Description |
| --- | --- |
| Default Ukagaka | Select the character to display by default |
| Default Show Ukagaka | Whether to show the character image by default |
| Default Show Balloon | Whether to show the dialogue balloon by default |

### Dialogue Settings

| Setting | Description |
| --- | --- |
| Default Session | "Random Talk" or "First Talk" |
| Session Order | Whether the next dialogue on click is "Sequential" or "Random" |
| Click Ukagaka | Action when clicking the character (Show next dialogue or No action) |

In "Random" order, built-in lines are drawn like cards from a shuffled deck: every line is said once before any line repeats, and a new round never starts with the line that just ended the previous one.

### Auto Dialogue

| Setting | Description |
| --- | --- |
| Enable Auto Dialogue | Whether to automatically rotate dialogue |
| Auto Dialogue Interval | Interval for automatic dialogue change (3-30 seconds) |
| Typing Effect Speed | Dialogue typing animation speed (10-200 ms/char) |

#### Story Talk

Some characters ship short handwritten stories (`stories.json` in the character folder). Now and then an automatic dialogue tick starts one instead of a single line: the character tells the story in two to five lines, one after another, each with its own expression. Frieren has six stories; by default about 1 in 20 automatic ticks starts one, and after a story there is a 6-hour pause before the next.

- Only Auto Dialogue starts a story, so it needs **Enable Auto Dialogue**. The story's own pause between lines is used, not the Auto Dialogue Interval. It grows with the length of the line, and a story can give a single line its own pause, for example to leave time for a reaction.
- Stories play as written, even when "Use LLM to Replace Built-in Dialogue" is on.
- Opening chat, switching or hiding the character, hiding the balloon, turning Auto Dialogue off, or leaving the tab stops the story. It does not resume. Clicking the character or a touch zone does not interrupt it.
- Lines already told are kept in the chat history, so the character can refer to the story in a later chat.
- Each story is told once per round on that browser; the round starts over when every story has been told.

There is no admin setting. To turn stories off, set `"enabled": false` in the character's `stories.json` (a plugin update restores the shipped file). See the [Character Creation Guide](GHOST_CREATE_GUIDE.md#handwritten-stories-storiesjson) to write your own.

### Admin Profile

The default character personality can use administrator profile values in prompts and seasonal events.

| Setting | Description |
| --- | --- |
| Admin full nickname | Replaces `{{admin_nickname}}` in personality prompts |
| Admin short name | Replaces `{{admin_name}}` in personality prompts |
| Admin birthday | Replaces `{{admin_birthday}}`; use `MM-DD` format, for example `10-18` |

These fields let you personalize the character without editing `personality.md`, `instructions.md`, or `calendar.json` manually.

The name and birthday only reach the prompt while a logged-in administrator is talking to the character. For visitors and other accounts, `{{admin_nickname}}` and `{{admin_name}}` render as `管理人`, `{{admin_birthday}}` renders empty and the admin-birthday calendar event is dropped, so the character never greets a visitor by the admin's name. Prompt categories addressed to the admin (`admin_comment`, `anniversary_admin_birthday`) are likewise only drawn for the administrator.

### Page Exclusion

In the "Don't show Ukagaka on these pages" text box, enter the URLs of pages where you don't want the Ukagaka to appear, one per line.

Supports wildcard matching: add `(*)` at the end of the URL to match all subpages.

```
/admin/
/wp-admin/(*)
/private-page/
```

### Style Settings

| Setting | Description |
| --- | --- |
| Dialogue color theme | Colour palette of the dialogue box: Traveler's Grimoire (default), Sapphire, Crimson or Forest. Only colours change; layout and controls stay the same. Not applied while Use Custom Style is on, but the choice is kept |
| Use Custom Style | When enabled, the plugin will not load built-in CSS — you control the appearance |
| Custom Style Link | Enter `<link>` tags to load your own custom CSS stylesheet |

> 💡 This option is for advanced users. When enabled, you need to write your own styles in your **theme's CSS** or via the "Custom Style Link" field. If you don't plan to customize CSS, leave this unchecked to use the plugin's built-in styles.

```html
<link rel="stylesheet" href="https://example.com/custom-ukagaka.css" type="text/css" />
```

---

## Ukagaka Management

### View Existing Ukagaka

Go to **Settings** → **MP Ukagaka** → **Ukagakas**

On this page you can view all created Ukagaka, edit their name/image/dialogue, delete non-default Ukagaka, and set visibility.

### Install New Ukagaka (ZIP Upload)

MP Ukagaka supports installing or updating characters by uploading a ZIP file.

#### Preparing the ZIP File

The ZIP file must contain the following directly in its root directory:

- `manifest.json`: Character config file (required, must contain `id`)
- `shell/`: Character image folder (required). Put the images directly in it, not in a subfolder; all images are played in filename order.
- Other files (e.g., `prompts.json`, `decorations.json`)

> ⚠️ Ensure these files and folders are in the ZIP root, not inside another subfolder.

#### Upload Steps

1. Go to **Settings** → **MP Ukagaka** → **Create New Ukagaka**
2. In the "📦 ZIP File Upload" section, choose your ZIP file and click "**Upload and Validate**"
3. Check the preview (name, version, author, image path) and confirm
4. If a personality with the same `id` already exists, you are asked to confirm the overwrite first; the built-in `Frieren` cannot be overwritten
5. After installation, the new character appears under **Ukagakas**

### Create New Ukagaka

> 📘 **Advanced Guide**: For creating character personalities with full LLM support, refer to the [Character Creation Guide](GHOST_CREATE_GUIDE.md).

Go to **Settings** → **MP Ukagaka** → **Create New Ukagaka** and use the "➕ Add New Ukagaka (Manual Method)" form below the ZIP upload. Characters created this way use the static dialogue system only; LLM dialogue needs a ZIP-installed personality.

#### Required Fields

| Field | Description | Example |
| --- | --- | --- |
| Name | Name of the Ukagaka | `Frieren` |
| Image URL | Full URL of the Ukagaka image | `https://example.com/ukagaka.png` |
| Dialogue | Dialogue content, one per line | See example below |

```
Welcome to my website!
The weather is nice today~
Want to read the latest article?
Magic requires time to study slowly.
```

#### Optional Fields

| Field | Description |
| --- | --- |
| Dialogue Filename | Name of the external dialogue file (without extension) |
| Generate File | Checking this will automatically generate the corresponding dialogue file |

---

## Custom Emoji System

Give each character their own set of emojis.

The emoji system displays an emoji image next to the character while a line is shown. **Both built-in dialogue and AI-generated dialogue support emojis**, but they choose the image differently:

| Dialogue | How the emoji is chosen |
| --- | --- |
| AI-generated | The emotion tag in the reply, such as `[laugh]`; if the reply has none, keywords from `emoji-keywords.json` |
| Built-in (TXT / JSON files) | Only an explicit tag written in the line, such as `[laugh]`. Keywords are never used. See [Expression Tags in Built-in Dialogue](#expression-tags-in-built-in-dialogue). |

No AI provider is needed for built-in dialogue emojis.

If an AI reply contains an expression tag the character does not have, such as `[smile]`, the tag is removed from the reply instead of being shown. Only tags that look like an expression are removed; ordinary bracket text such as `[gallery]` or `[x]` stays.

### File Structure

Create the following structure in the character's folder (`ghost/CharacterID/`):

- `emojis/`: Stores emoji images. Tags always load `<tag>.png`, so name tag images with a `.png` extension (animated PNG content is fine).
- `CharacterID-emoji.js`: Emoji control script (copy `Frieren-emoji.js` and modify)
- `emoji-keywords.json`: Emoji trigger keyword settings (optional — uses built-in mappings if absent)

### Keyword Settings (`emoji-keywords.json`)

```json
{
  "_meta": {
    "description": "Character specific emoji keywords",
    "version": "1.0"
  },
  "mappings": {
    "happy": {
      "keywords": ["happy", "glad", "lol"],
      "file": "happy.png",
      "weight": 10
    },
    "angry": {
      "keywords": ["angry", "mad", "furious"],
      "file": "angry.png",
      "weight": 10
    }
  }
}
```

| Field | Description |
| --- | --- |
| **keywords** | List of keywords that trigger this emoji |
| **file** | Image filename in the `emojis/` folder |
| **weight** | Priority when multiple emojis match (higher = preferred) |

---

## Touch, Decoration, and Sleep Interactions

Some character packages include extra frontend interactions beyond the basic dialogue balloon. These are controlled by files inside the character folder, so the exact behavior depends on the selected Ukagaka.

### Touch and Decoration Reactions

Characters can respond when visitors click configured body areas or decoration items. If AI dialogue is enabled, these reactions are generated in character and can use the same emotion / emoji display pipeline as chat responses.

Touch and decoration events are also recorded as recent observations, so later Chat Mode replies can naturally refer to what the visitor just touched.

Typical character files:

| File | Purpose |
| --- | --- |
| `touchzones.json` | Defines clickable body zones and their reaction prompt categories |
| `decorations.json` | Defines visible accessories / decorations and click reactions |
| `prompts.json` | Provides the prompt categories used by touch, decoration, gift, and other reactions |

For full character-package details, see the [Character Creation Guide](GHOST_CREATE_GUIDE.md).

### Sleep and Nap Behavior

Character packages can define sleep behavior in `manifest.json` and `sleep_mode.json`. During sleep, auto-talk becomes less frequent, some event reactions may use dream-like fallback lines, and clicking or opening chat can wake the character.

Frieren includes nighttime sleep behavior and an optional after-lunch nap window. Naps reuse the same sleep system, but use nap-specific dream and wake-up lines when configured.

---

## Secret Grimoire (Secret Menu)

The Secret Grimoire (秘密の魔導書) is a hidden menu that opens inside the dialogue balloon. Nothing on the page advertises it: visitors find it by typing `/frieren`. It needs no settings and works with any character; the AI is used only for its optional lines. The one exception is Dungeon Exploration, which needs a character that ships a dungeon (Frieren does).

![The Secret Grimoire menu, opened from Frieren's staff](../screenshot/screenshot11.png)

### Opening and Closing

- **First time**: type `/frieren` anywhere on the page outside a text field, or send `/frieren` from the Chat Mode input. The command is handled in the browser; it is never sent to the AI and never enters chat history.
- **After that**: the grimoire stays unlocked in that browser. With Frieren, the red orb on her staff becomes the button. With other characters, or when the staff is not shown, a ▤ button appears in the dock below the character instead.
- **Opening**: the current balloon disappears and the grimoire fades in. With AI enabled, the character greets the visitor with one short generated line; otherwise, or if the AI fails, a fixed line is shown. This line does not use chat history or Abilities.
- **Closing**: use 閉じる, the × button, Esc, or click the orb again. The grimoire fades out and leaves no balloon behind; Auto Talk then resumes as usual.
- **Keyboard**: the arrow keys move between buttons; Esc goes back one page, or closes the grimoire from its first page.
- **While the character sleeps** (nighttime sleep or a nap), the opening line is "……" and is not generated, and 追憶紀行, 魔力感知, 茶香読書 and 迷宮探索 are locked. 術式調整 and 閉じる still work.

The unlock and the visitor's preferences are saved in the browser's local storage for this site only; they do not follow the visitor to another browser or device. If the browser blocks storage, the menu shows "このページだけ" (this page only) and the grimoire has to be unlocked again on the next page.

### Menu

| Button (English label) | What it does |
| --- | --- |
| **追憶紀行** (Memories) | Replays the character's handwritten stories (`stories.json`) on demand, four titles per page with 次へ / 最初へ to turn pages. When a story ends, the list reopens on the same page. Replaying does not use up the story's turn in Auto Talk or reset its cooldown. × or OK stops a story at once. Disabled when the character has no stories. |
| **術式調整** (Spellcraft) | Balloon colour (parchment, blue, red, green, or the site's default) and typing speed (遅 / 普 / 速 / 即, or back to the site's speed), with a live preview line. These are this visitor's own preferences and override the site settings only in their browser. If the site turns off the built-in dialogue style, the colours stay fixed. 封印し直す reseals the grimoire: the orb or dock button disappears until `/frieren` is typed again. |
| **魔力感知** (Mana Sense) | A short reading of the site's activity and the visitor's device, in the character's voice. See [Mana Sense](#mana-sense). |
| **茶香読書** (Tea & Read) | Tea and reading timers. See [Tea & Read](#tea--read). |
| **迷宮探索** (Dungeon) | A short, turn-based walk through a ten-floor dungeon with the character. See [Dungeon Exploration](#dungeon-exploration). |
| **閉じる** (Close) | Closes the grimoire. |

Buttons that carry out an action (閉じる, playing a story, starting or stopping a timer, 封印し直す) fade the grimoire out first; moving between pages and changing settings switch at once. Visitors who ask their system for reduced motion get no fades.

### Mana Sense

The character describes what it senses, typed out like a normal line:

- **With [Slimstat Analytics](https://wordpress.org/plugins/wp-slimstat/)**: visitors active in the last 30 minutes, the number of visits in the last seven days (today and the six days before; visits, not unique people), and the most common visitor country in those seven days. If the country cannot be read, the reading says so and still gives the other numbers. If Slimstat's reports fail, it says the reading is unclear instead of reporting zero.
- **Without Slimstat**: published posts, approved comments on published content, and days since the latest public post.
- **The visitor's device**: three playful impressions (mana circuits, memory crystal, spell casting), each low, medium or high. They come from the browser's CPU core count, device memory and page load time, but the reading never states the actual numbers.

With AI enabled, the AI turns these facts into a few sentences. Without AI, or if the request fails, a fixed reading is built from the same facts. The reading is never added to chat history and uses no Abilities.

> 🔒 **Privacy**: the site only returns totals and the single top-country name, never individual visitors, IP addresses or page URLs. Raw device values stay in the visitor's browser; only the three low / medium / high impressions are sent to your site, and from there to your AI provider when AI is enabled.

### Tea & Read

| Activity | Length | What happens |
| --- | --- | --- |
| 紅茶を淹れる (Brew tea) | 3 min | A countdown shows in a small thought bubble. When the tea is ready, the orb glows gold and the character says 「紅茶が入ったよ。」 Tea keeps counting after a reload in the same tab. |
| ひと休み (Take a break) | 15 min | Frieren reads quietly, turning a page every 15–20 seconds. Ends with 「そろそろ続きにしようか。」 |
| 読書に集中 (Focused reading) | 30 min | The same as a break, ending with 「そろそろ一休みしようか。」 |

- While any activity runs, the character keeps quiet: Auto Talk, Page Awareness comments and greetings pause, and the main balloon stays closed. Chat Mode can still be opened. The staff orb pulses white.
- The closing lines above are spoken only when Auto Talk is on, the tab is in front, and the character is awake and not already talking. Otherwise the activity ends silently (finished tea still lights the orb gold).
- Reloading the page ends a 15- or 30-minute activity, so a forgotten timer never keeps a new page silent.
- Opening the grimoire during an activity goes straight to its page, with やめる (stop) and 切り替え (switch). After tea is ready, the page offers 通知を消す (dismiss) and もう一度 (again).

### Dungeon Exploration

迷宮探索 is a short walk through a dungeon, played one room at a time inside the balloon. The character reacts to each room. Nothing you own can be lost, and a strong enemy you cannot beat yet only ends the run. Rewards are gold, experience, "folk spells" (harmless everyday magic such as 酸っぱい葡萄を甘くする魔法) and keys that open the next area.

![Dungeon Exploration: a treasure chest on B1F](../screenshot/screenshot12.png)

The dungeon comes from the character's `dungeon.json`. Characters without one show the dungeon as unavailable. The dungeon text is written in Japanese.

#### Areas

| Area | Floors | How to enter | Reward for reaching the end |
| --- | --- | --- | --- |
| 古びた遺跡 (Old Ruins) | B1F–B3F | Open from the start | 回廊の通行証 (Corridor Pass) at the camp on B3F |
| 霧の回廊 (Misty Corridor) | B4F–B6F | Needs the Corridor Pass | 書庫の鍵 (Archive Key) at the sealed door on B6F |
| 大魔法使いの書庫 (Archive of the Great Mage) | B7F–B10F | Needs the Archive Key | A keepsake spell, 紅茶がいつまでも冷めない魔法, the first time the deepest room is cleared |

Keys and first-clear rewards are given once. Returning to a landmark plays a different line and gives nothing extra.

#### Playing a Run

- The entrance lists the areas you can enter, plus 記録を見る (your gold, level, spells and keys) and 戻る. The spells are listed five to a page; press 次へ for the next page. A long spell name is shown in smaller type so it fits on one line.
- Each room shows the floor, your gold and what you found. Choose an action, read the result, then press 次へ to go on. Some actions appear only when you own the matching folk spell; a few replace a plainer choice.
- **Treasure chests**: 開ける opens it. 鑑定 20G (appraise for 20 gold) gives an honest hint first, such as whether a mimic is hiding inside. With less than 20 gold, the choice becomes 素通りする (walk past). A chest always turns up within the first few rooms of a run.
- **書庫の番人 (the Archive Keeper)**: in the Archive, the keeper may ask a two-choice question about your own site: the year of its oldest post, the month of its newest post, or how many posts it has. Only published posts without a password are counted. A right answer earns a little gold and experience; a wrong one just gets teased, and the run goes on either way. If the site has too few posts, a normal room appears instead.
- **The deepest room (B10F)**: attacking the quiet guardian does nothing; after two tries the character hints at the answer and the attack choice disappears, so the run can never get stuck.
- **Leaving early**: 帰る ends the run. Everything already confirmed is kept, including appraisal fees that were paid. A warp trap sends you back to the entrance the same way; there is no other penalty.
- **Experience and levels**: level 2 needs 100 EXP, and each level after that needs 100 more than the last.

Esc and × count as 帰る during a run. Switching to Chat Mode, changing the character or moving to another page drops an unfinished run without settling it. If the character falls asleep during a run, no new rooms appear and the only choice left is to end and settle. The dungeon button stays locked while the character sleeps.

#### Strong Enemies

Now and then a room holds a 強敵 (strong enemy): an echo of a demon from Frieren's travels, recreated by the dungeon's old magic. The screen shows your level at the top and the level you need under her line.

- **戦う** (fight): at or above the needed level, you win. Below it, the character takes you back to the entrance and the run ends. You keep everything confirmed before that room, and nothing is taken from you; only the enemy itself gives no reward.
- **回避する** (avoid): no reward, and the run goes on.

| Area | Level needed | Chance of meeting one per run |
| --- | --- | --- |
| Old Ruins | mostly 3 | 14% |
| Misty Corridor | mostly 4–7 | 54% |
| Archive of the Great Mage | mostly 2–10 | 42% |

A very rare one, much stronger than the rest, can turn up in any area.

- There are eleven in all, and a run has at most one random strong enemy. Once you have cleared B10F, it is worth going back.
- **First win**: a title (administrators only) and, for all but one of them, a folk spell that cannot be found any other way.
- **Later wins**: gold and experience as usual.
- **A win is recorded when the run ends**, by 帰る or by reaching the end. If you switch to Chat Mode or leave the page first, the win is lost with the run.
- **強敵討伐録**: a second tab under 記録を見る lists the enemies you have beaten and how often. The others stay ？？？ until you beat them.

無名の魔族 (nameless demons) are ordinary rooms, not strong enemies. They need no level, and attacking always works.

#### AI Narration

With AI enabled, the character's reaction to each room is generated by the AI from facts the server checks itself, so a visitor cannot feed it their own text. The AI never learns what is inside a chest before it is opened, and the lines are never added to chat history and use no Abilities. If the AI is off, slow (over 8 seconds), over quota, or returns something odd, a fixed line is shown instead and the reward is the same. Wins against strong enemies and rescues are narrated too; avoiding one always uses a fixed line.

To keep AI costs predictable:

| Setting | Default | Range |
| --- | --- | --- |
| Runs per visitor per day with AI narration | 3 | 0–20 |
| AI narration lines per day for the whole site | 100 | 0–10000 |
| Narration requests running at the same time | 2 | 1–20 |
| Administrators are exempt from the per-visitor limit | On | — |

When a limit is reached, the rest of that run uses fixed lines. Visitors are counted by a hashed form of their IP address; the address itself is not stored.

#### Saving Progress

- **Visitors**: progress is saved in the browser's local storage for this site, like the grimoire's other preferences. Nothing about a visitor's run is written to your database.
- **Administrators** (logged in with the `manage_options` capability): progress is saved to your WordPress account, so it follows you between browsers. The server replays every run before saving it, so the result cannot be edited in the browser. Starting a run in a second tab replaces the first. If saving fails (for example, the connection drops), the run is kept in the browser and sent again later; until it is saved, a new run cannot start. Administrator progress is kept separate from any progress you made as a visitor in the same browser.

#### Adventurer Record (Admin Page)

Go to **Settings** → **MP Ukagaka** → **⚔️ 冒險者紀錄**

- **Status card**: level and experience bar, gold, deepest floor, completed runs, monsters driven off, mimic bites, equipped title, the site's remaining AI narration for today, and a fixed comment from the character.
- **Folk Spells**: the spells you have found; the others show only the floor where they can be found, or that a strong enemy gives them.
- **強敵討伐録**: the strong enemies and how often you have beaten each one.
- **Titles**: titles for dungeon progress (for example 遺跡の旅人 for the first full run), for beating strong enemies, and for your site itself (for example 十年の記憶 when your oldest public post is ten years old). Choose one to equip.
- **Recent runs**: a one-line log of the last ten runs.
- **Settings**: turn the dungeon or its AI narration on and off, and set the limits above. With the dungeon off, the menu shows it as unavailable. With only the narration off, the dungeon is played with fixed lines and administrator progress is still saved.
- **Reset**: clears your own adventure record, including defeated enemies, and dungeon titles for that character. Site titles are kept. Runs that were still waiting to be saved are discarded.

The right sidebar of the settings page also shows a small status card. Nothing on this page calls the AI.

#### Earning and Wearing Titles

Titles belong to administrators; visitors do not earn them.

- **When a title is awarded**, the character says a fixed line written for it (no AI call). You hear it at the first of two moments:
  - on the result screen of the run that earned it;
  - otherwise, the next time you open the grimoire, in place of its opening line.
- **Several titles at once** are announced in one line, for the most notable title, followed by a short note that there are more. Check the Adventurer Record page to see them all.
- **No announcement** while the character sleeps, the first time you type `/frieren`, or when the grimoire opens straight onto an activity. The title is then announced at a later opening.
- **An announcement counts as heard** only once its line has finished typing. If you close the grimoire before then, you hear it again next time.
- **Titles are never equipped for you.** Choose one on the Adventurer Record page.
- **In conversation**, the equipped title is part of what the character knows about you when you, the administrator, chat with her. She may mention it now and then when it fits, without inventing how you earned it. Visitors' chats and the public diary never include it. With no title equipped, the character's instructions are exactly as before.

---

# Part 2: AI Features

> Settings in this section require an AI provider (or local Ollama service) to be configured.

---

## LLM Settings (AI Dialogue Engine)

Go to **Settings** → **MP Ukagaka** → **LLM Settings**

The LLM (Large Language Model) feature allows Ukagaka to generate dialogue using AI, supporting four providers:

| Provider | Cost | API Key Required |
| --- | --- | --- |
| **Ollama** (Local/Remote) | Completely free | No |
| **Google Gemini** | Usage-based | Yes ([Google AI Studio](https://makersuite.google.com/app/apikey)) |
| **OpenAI** | Usage-based | Yes ([OpenAI Platform](https://platform.openai.com/api-keys)) |
| **Claude (Anthropic)** | Usage-based | Yes ([Anthropic Console](https://console.anthropic.com/)) |

![LLM Settings Page](../screenshot/screenshot04.png)

### Cloud AI (Gemini / OpenAI / Claude)

1. Select your provider in the **LLM Settings** page
2. Enter your API Key in the **API Key** field (automatically encrypted at rest)
3. Select a model from the dropdown. The recommended option shown in the UI is usually the best first choice for cost and response speed.
4. Click "Test Connection" to confirm the API Key is valid

> 💡 **OpenAI models**: **GPT-6 Luna** is the recommended OpenAI model. Its input tokens cost 75% less than GPT-4.1 mini and its output tokens about 69% less. OpenAI retires GPT-4o, GPT-4o mini, GPT-4.1 and GPT-4.1 mini on 2027-01-14, so the menu labels them with that date. A site that already uses one of them keeps it until you change it here (and on the Diary page, which has its own model setting). To use **GPT-5.6 Luna**, choose "Custom model…" and enter `gpt-5.6-luna`; it is not listed in the menu but is supported.

> 💡 **Security**: API Keys are encrypted with WordPress `AUTH_KEY` and OpenSSL, and are never saved as plaintext in the database. If the site has no `AUTH_KEY` or OpenSSL is unavailable, the API Key will not be saved.

> 🌍 **Multi-Language Support**: Model dropdown descriptions automatically display in your WordPress language (Traditional Chinese, English, Japanese).

### Ollama (Local/Remote)

Ollama is a free local AI — no API Key required.

**Prerequisites:**

1. Download and install from the [Ollama website](https://ollama.ai/)
2. Start the Ollama service
3. Download a model, e.g. run in terminal: `ollama pull qwen3:8b`

**Configure Endpoint:**

- **Local**: `http://localhost:11434`
- **Remote (Cloudflare Tunnel)**: `https://your-domain.com`

> 💡 The plugin automatically detects the connection type (local/remote) and adjusts timeout settings.

**Set Model Name:**

Enter the name of your downloaded model, for example:

- `qwen3:8b` (Recommended — good balance of speed and quality)
- `qwen2.5:14b` (Higher quality)
- `llama3.2`

> 💡 Use `ollama list` in the terminal to view downloaded models.

Click "Test Ollama Connection" to confirm the connection works.

#### Using Modelfile to Create Character-Specific Models (Advanced)

Ollama's Modelfile lets you embed character settings directly into the model, eliminating the need to send a System Prompt every request — significantly reducing token consumption and improving response consistency.

**Using the Example Modelfile:**

This plugin provides a Frieren character Modelfile example: `example/frieren_modelfile.example.txt`

```powershell
# Step 1: Copy the example Modelfile
Copy-Item wp-content\plugins\mp-ukagaka\example\frieren_modelfile.example.txt $HOME\frieren_modelfile
```

```powershell
# Step 2 (optional): Change the FROM line to your downloaded model
# FROM qwen3:8b
```

```powershell
# Step 3: Important! Edit the Modelfile and replace these variables:
# {{admin_nickname}} → admin's full nickname
# {{admin_name}}     → admin's short name
# If not replaced, the AI may literally say {{admin_nickname}} in conversation
```

```powershell
# Step 4: Create the model
ollama create frieren -f $HOME\frieren_modelfile

# Step 5: Test
ollama run frieren "Hello"
```

In **LLM Settings**, set the model name to `frieren` (or your custom model name).

| Method | Pros | Cons |
| --- | --- | --- |
| **Modelfile** | No token cost, consistent responses | Need to rebuild model to change |
| **Backend Settings** | Easy to modify, flexible | Costs tokens each request |

> 💡 Use Modelfile when your character settings are stable. Use backend settings while still tuning the character.

**Common Modelfile Commands:**

```powershell
ollama list                                                           # List created models
ollama rm frieren                                                     # Delete custom model
ollama rm frieren; ollama create frieren -f $HOME\frieren_modelfile  # Rebuild model
ollama show frieren                                                   # Show model info
```

### Advanced Settings

![Dialogue and Page Awareness switches on the LLM Settings page](../screenshot/screenshot02.png)

#### Use LLM to Replace Built-in Dialogue

When enabled, all Ukagaka dialogue will be generated by LLM in real-time — the static dialogue list will no longer be used.

![LLM-generated auto talk](../screenshot/screenshot09.png)

_A line the character came up with on her own, with no visitor input_

> 💡 This feature can be enabled simultaneously with "Page Awareness". When Page Awareness conditions are met, AI comments on the article; otherwise, randomly generated LLM dialogue is used.

#### Personality (System Prompt)

This is the fallback character definition — it sets the character's personality, speaking style, and behavioral rules. The field is on the **AI Settings** page.

> ⚠️ It is used only when the active character ships no prompt of its own. The plugin looks, in order, for `instructions.md` + `personality.md`, then `system_prompt.md` / the `system_prompt` field in `manifest.json`, and only then this field. Frieren ships `instructions.md` and `personality.md`, so editing this field does not change her; edit those files instead (see the [Character Creation Guide](GHOST_CREATE_GUIDE.md)).

**Supported Formats:**

- **Plain Text** (Basic): Direct text description
- **Markdown** (Recommended): Use headings, lists, emphasis — structured and clear
- **XML Tags** (Advanced): Finer control for complex character setups

**Markdown Format Example:**

```markdown
## Role

You are the mage Frieren.

## Personality

- Speaking in a calm, slightly cold tone
- Showing more interest in magic-related topics
- Time perception differs from humans

## Dialogue Rules

- Keep responses under 50 words
- Use casual tone (no honorifics)
```

**Supported Variables (use `{{variable_name}}` for dynamic replacement in System Prompt):**

| Variable | Description |
| --- | --- |
| `{{ukagaka_display_name}}` | Character name |
| `{{language}}` | Response language (zh-TW, ja, en) |
| `{{time_context}}` | Time context (Morning, Afternoon, Evening, Late Night) |
| `{{admin_nickname}}` | Admin's full nickname (`管理人` when the listener is not the admin) |
| `{{admin_name}}` | Admin's short name (`管理人` when the listener is not the admin) |
| `{{admin_birthday}}` | Admin birthday in `MM-DD` format (empty when the listener is not the admin) |
| `{{wp_version}}` | WordPress version |
| `{{php_version}}` | PHP version |
| `{{post_count}}` | Post count |
| `{{comment_count}}` | Comment count |
| `{{days_operating}}` | Days of operation |
| `{{theme_name}}` | Theme name |
| `{{theme_version}}` | Theme version |
| `{{theme_author}}` | Theme author |

> 💡 **Length Recommendations**: Cloud AI (Gemini, OpenAI, Claude) — keep System Prompt under 500-1000 words to reduce token usage. Local LLM (Ollama) — longer prompts (1000+ words) are fine and often improve character consistency.

#### Disable Thinking Mode (Qwen3, DeepSeek, etc.)

When enabled, disables the thinking behavior of models like Qwen3 and DeepSeek, improving response efficiency and reducing response time. Recommended when using these model types.

### Ollama Remote Connection (Cloudflare Tunnel)

```bash
# Windows
cloudflared.exe service install <token>

# Linux/Mac
cloudflared service install <token>
```

After confirming the tunnel URL, enter `https://your-domain.com` in the endpoint field. Other tunnel services (ngrok, etc.) are also supported.

---

## Page Awareness Feature

Go to **Settings** → **MP Ukagaka** → **AI Settings**

Page Awareness lets Ukagaka automatically generate AI comments related to article content on specific pages. **You must first configure an AI provider in LLM Settings.**

### Settings

#### Language Settings

Select the language for AI responses: Traditional Chinese / Japanese / English, or leave it empty to follow the character's own language (`language` in its `manifest.json`).

#### Character Settings (System Prompt)

The character personality used for page awareness responses. Supports the same formats and variables as [Personality (System Prompt)](#personality-system-prompt).

#### Page Awareness Probability (%)

Set the probability of triggering AI comments on matching pages (1-100%).

| Value | Effect |
| --- | --- |
| 10-30% | More natural, not too frequent |
| 50% | Balanced trigger frequency |
| 80-100% | Almost always triggers |

#### Max Output Tokens

The output budget for interactive chat and page-aware comments (100–8192, default 1000). A character can set its own with `settings.max_tokens` in `manifest.json`, which takes precedence. Raise it if replies are cut off; lower it to control cost.

#### Trigger Pages

Set which page types trigger AI comments. Separate multiple conditions with commas:

| Tag | Description |
| --- | --- |
| `is_single` | Single Post Page |
| `is_page` | Static Page |
| `is_home` | Blog Home |
| `is_front_page` | Site Home |
| `is_archive` | All Archive Pages |
| `is_category` | Category Page |
| `is_tag` | Tag Page |

Example: `is_single,is_page`

#### AI Dialog Text Color

The text color of page-aware comments, so they can be told apart from ordinary lines.

#### AI Conversation Display Time (seconds)

How long AI-generated comments are shown before automatically disappearing.

| Value | Use Case |
| --- | --- |
| 5-10 seconds | Shorter comments, less disruptive |
| 10-15 seconds | Balanced |
| 15-20 seconds | Longer comments |

#### Enable First-Time Visitor Greeting

When enabled, first-time visitors receive an AI greeting based on where they came from (referrer, search engine, and Slimstat country / city when available). Each browser sees it once (a cookie is kept for 365 days).

#### First-Time Visitor Greeting Prompt (Fallback)

Set the greeting prompt for first-time visitors. If the character's `dynamics.json` defines `greet_first_visit`, that takes precedence and this field is not used. Supports the same `{{variable_name}}` substitution as System Prompt (e.g. `{{ukagaka_display_name}}`, `{{time_context}}`, `{{language}}`).

Example:

```
Greet first-time visitors and briefly introduce this website.
```

#### Bot Detection

The system automatically detects crawler bots. When a bot visit is detected, it can trigger specific dialogue reactions (e.g., "Intruder detected").

![Bot Detection Example](../screenshot/screenshot05.png)

### How Page Awareness Works

1. Visitor accesses a page matching "Trigger Pages" conditions
2. System decides whether to trigger based on "Page Awareness Probability"
3. If triggered: reads article content → combines with Character Settings → calls AI service → displays comment in dialogue balloon → disappears after "AI Conversation Display Time"

![Page Awareness comment on an article](../screenshot/screenshot10.png)

_Page Awareness reacting to a post about trying Stable Diffusion WebUI again_

### Relationship with LLM Settings

- **LLM Settings**: Controls which AI service to use (provider, API Key, model)
- **AI Settings (Page Awareness)**: Controls when to trigger and how to display

Both can be enabled simultaneously: Page Awareness comments on articles on specific pages; LLM generates random dialogue at other times.

---

## Interactive Chat Mode

Let visitors engage in real-time multi-turn conversations with Ukagaka.

### What is Interactive Chat Mode?

Interactive Chat Mode transforms the "Change Ukagaka" button into a real-time chat interface. Visitors can click to engage in actual multi-turn conversations with the character. Unlike Page Awareness (automatic article comments), Chat Mode is entirely visitor-initiated.

**An AI provider must be configured in LLM Settings before enabling.**

### How to Enable

1. Go to **Settings → MP Ukagaka → LLM Settings**
2. Check "**Enable interactive chat feature**"
3. Click "Save"
4. The "Change Ukagaka" button on the frontend will become a "💬 Chat" button

### How to Use

1. Click the "💬 Chat" button in the bottom right corner
2. Chat box expands, displaying a welcome message
3. Enter a message in the bottom input box, press Enter or click send
4. AI generates a response based on the input
5. Continue chatting — the system remembers previous content

Conversation history is kept in the browser's local storage (the most recent 40 entries), so it survives page reloads and navigation on the same site. Administrators can clear it with `/reset`.

![Interactive Chat Mode Demo](../screenshot/screenshot03.png)

### Gift / Feeding

When the selected character has an item catalog, Chat Mode shows a 🎁 picker beside the message input. Visitors can use it to hand the character a configured food or gift item.

![Gift / Feeding Picker](../screenshot/screenshot08.png)

How it works:

1. Click the 🎁 button beside the chat input.
2. Use the previous / next buttons, keyboard arrow keys, or touch swipe to choose an item.
3. Select the item to give it to the character.
4. The character reacts with an AI-generated response.

Food items are handled as something the character eats or tastes. Gift items are handled as something the character accepts and comments on. Items marked as `favorite` can trigger a more delighted reaction.

Gift and feeding reactions are added to the current conversation history and recent observation buffer, so later chat replies can refer back to what was given. The interaction is locked while the character is replying, preventing another gift or auto-talk from interrupting the typewriter.

Frieren currently ships with four items:

| Item | Type | Notes |
| --- | --- | --- |
| `メルクーアプリン` | Food | Favorite food item |
| `魔導書` | Gift | Favorite gift item |
| `ハンバーグ` | Food | A hearty dish; not a favorite |
| `金貨の袋` | Gift | A bag of gold coins; not a favorite, but her purse is always short. Say whether it is a present or a loan in the message you attach |

Character authors can define available items in `ghost/<CharacterID>/items.json`. Supported item kinds are `food` and `gift`; item images are loaded from the character's `items/` folder. For the full file format, see the [Character Creation Guide](GHOST_CREATE_GUIDE.md).

### Slash Commands

| Command | Available To | Description |
| --- | --- | --- |
| `/help` | Everyone | Displays the list of available commands |
| `/reset` | Admin only | Clears the current chat history |
| `/clear` | Admin only | Same as `/reset` |
| `/remember` | Admin only | Extracts facts from recent conversations and saves them as character memory |
| `/debug_mcp` | Admin only | Displays MCP/Abilities diagnostic report |
| `/frieren` | Everyone | Opens the [Secret Grimoire](#secret-grimoire-secret-menu). Handled in the browser: it is not sent to the AI and is not added to chat history |

> Admin-only commands require a logged-in user with the `manage_options` capability. For anyone else the command is sent as an ordinary message and the character refuses in-character.

### Chat Mode vs Page Awareness

| Feature | Interactive Chat Mode | Page Awareness Mode |
| --- | --- | --- |
| **Trigger Method** | Visitor actively clicks "Chat" | Auto-trigger (probability-based) |
| **Interactivity** | Two-way multi-turn dialogue | One-way comments |
| **Context** | Full conversation history | Analyzes current page only |
| **Token Consumption** | Accumulates per turn | Single comment |
| **Enable Location** | LLM Settings → Enable interactive chat feature | AI Settings → Page Awareness |

### Abilities

Your character can perform site management tasks when the required integrations are available. Abilities need the WordPress Abilities API (`wp_register_ability()` must exist); without it the feature is inactive and `/debug_mcp` reports no tools.

Abilities are server-side functions that the character can automatically invoke during conversations. As an admin, simply make a request in natural language through Chat Mode — the character will execute the appropriate backend tool and report the results. No special commands required — just talk naturally.

![Abilities Demo: Frieren reporting bot blocker stats](../screenshot/screenshot07.png)

_Frieren reports Bot Blocker statistics in-character_

> ⚠️ Only **Get Popular Posts** is offered to visitors and ordinary logged-in users. Every other ability, including those registered by other plugins, is available only to users with `manage_options`; for anyone else the character refuses in-character. See [Abilities API → Permissions and Security](ABILITIES_API.md#permissions-and-security).

#### Usage Examples

Simply talk to the character in Chat Mode:

| What You Want | Example Message |
| --- | --- |
| Check popular posts | "What are the most-read articles recently?" |
| Block an IP | "Ban 192.168.1.100" |
| Check bot stats | "Show me the bot blocker statistics" |
| Clear logs | "Clear the bot blocker logs" |
| Detect AI crawlers | "Have any AI crawlers visited recently?" |
| Visitor pulse | "How's the traffic in the last hour?" |

#### Built-in Abilities

| Ability | Description | Required Plugin |
| --- | --- | --- |
| **Get Popular Posts** | Rank posts by view count (up to 10, with date range filter) | [WP-PostViews](https://wordpress.org/plugins/wp-postviews/) |
| **Bot Blocker Stats** | Display banned IP count and intercept statistics by type | Built in (🛡️ Bot Protection page) |
| **Ban IP Address** | Manually add an IP to the block list | Built in (🛡️ Bot Protection page) |
| **Clear Blocker Data** | Clear intercept logs or reset the IP ban list | Built in (🛡️ Bot Protection page) |
| **AI Crawler Detection** | Detect recent visits from AI training crawlers (GPTBot, ClaudeBot, Bytespider, etc.) | [Slimstat Analytics](https://wordpress.org/plugins/wp-slimstat/) |
| **Visitor Pulse** | Show recent request counts, unique IPs, country distribution, and bot/human ratio | [Slimstat Analytics](https://wordpress.org/plugins/wp-slimstat/) |

> 💡 Abilities whose required plugins are not installed will be automatically skipped. Use the `/debug_mcp` command in Chat Mode to see which abilities are currently available.

> 📚 For developer documentation (creating custom abilities, etc.), see the [Abilities API Reference](ABILITIES_API.md).

---

## Thinking Mode

Let supported local models use their internal reasoning behavior before answering.

### What is Thinking Mode?

Thinking Mode controls the internal reasoning behavior of supported Ollama models such as Qwen and DeepSeek families. The reasoning content is not shown to visitors; the frontend only displays the final answer and the normal loading / placeholder state.

> 💡 Cloud services like Gemini, OpenAI, and Claude don't need this setting — their thinking process is handled internally.

### Default Behavior

Thinking Mode is **enabled by default** (`think = true`). AI thinks first then answers, ensuring output quality.

**Supported Ollama Models:**

- **Qwen3** series: `qwen3:8b`, `qwen3:14b`, etc.
- **DeepSeek** series: `deepseek`, `deepseek-r1`, etc.

### How to Disable

If you need faster responses (at the cost of some accuracy):

1. Go to **Settings → MP Ukagaka → LLM Settings**
2. In the **Ollama Settings** section, check "**Disable Thinking Mode (Qwen3, DeepSeek, etc.)**"
3. Click "Save"

| Feature | Thinking Mode (Default) | Non-Thinking Mode |
| --- | --- | --- |
| **Response Quality** | High accuracy | Faster but may be less accurate |
| **Response Speed** | Slightly slower (+1-2s) | Faster |
| **Context Window (Chat Mode)** | 8192 tokens | 4096 tokens |
| **Thinking & Response** | Completely separated | May mix together |

---

## Weather Awareness Feature

Let your Ukagaka be aware of the weather.

Uses the [Open-Meteo](https://open-meteo.com/) free API — **no API Key required**. When enabled, the character is aware of local weather conditions and may mention them in dialogue or AI-generated comments (requires a System Prompt that uses weather variables).

### Setup Steps

1. In **LLM Settings**, check "**Enable Weather Awareness**"
2. Enter your location's latitude and longitude (default: Taipei — 25.0330, 121.5654)
   - Right-click on [Google Maps](https://www.google.com/maps) to copy coordinates
3. Click "Test Weather API" to confirm weather data can be retrieved

### Features

- Current temperature and weather conditions (sunny, rainy, cloudy, etc.)
- Tomorrow's weather forecast
- Precipitation probability for today and tomorrow
- Automatic caching to avoid excessive requests

---

## Automated Diary Feature

Let your character automatically write diary posts.

Go to **Settings** → **MP Ukagaka** → **Diary Settings**

### What is the Automated Diary Feature?

When enabled, the character will automatically write and publish diary posts at a very low probability (set by you). These diaries include:

- Today's date and season
- Current weather conditions (if weather feature is enabled)
- Mood and thoughts fitting the character's personality
- Random daily events

### Basic Settings

| Setting | Description |
| --- | --- |
| Enable Automated Diary | WP-Cron checks once a day (around 21:00 site time) whether to write one; at most one diary per day |
| Post Category | Select which category to publish diary posts to |
| Post Author | Select which WordPress user to publish as |
| Trigger Probability | Daily trigger probability (1%-10%) |
| Post Signature | Text appended to the end of each diary (leave blank to skip) |

**Trigger Probability Reference:**

| Probability | Approx. Posts per Month |
| --- | --- |
| 2% | 0-1 (Rare) |
| 5% | 1-2 (Occasional) |
| 10% | 3 (Frequent) |

> ⚠️ To avoid flooding with diaries, keeping it at 2-5% is recommended.

> 💡 It's recommended to create a dedicated WordPress post category first (e.g., "Frieren's Notes"), then select it here.

### Diary AI Provider

The diary feature uses **independent AI settings**, meaning you can use a different provider than the general dialogue. For example: Ollama for chat and a cloud model for diary generation.

Supports the same providers as LLM Settings: Gemini, OpenAI, Claude, Ollama.

### Diary Topic Configuration (diary.json)

What the diary "writes about" is controlled by `diary.json` in the character folder, which defines topic categories, prompts, and selection weights.

**File Location:** `ghost/CharacterID/diary.json`

Use `ghost/Frieren/diary.json` as the reference for its format; the [Character Creation Guide](GHOST_CREATE_GUIDE.md) lists it among the optional personality files.

### Diary Images

A diary post can open with a picture. Each diary is written about one topic category from `diary.json`; when the character folder has images for that category, one of them is picked at random and placed at the top of the post. Categories without images get a text-only post, so you can add pictures to as many or as few categories as you like.

**Folder:** `ghost/CharacterID/diary_images/<category>/`, where `<category>` is the category key from `diary.json` exactly as written there.

**Formats:** `.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`. Any file name works.

**Frieren's categories** (`ghost/Frieren/diary.json`). The weight is how often a category is picked, out of a total of 113:

| Folder | Topic | Weight |
| --- | --- | --- |
| `daily_observation` | Everyday observations | 10 |
| `magic_research` | Magic research | 22 |
| `memories` | Memories | 23 |
| `companions` | Companions | 15 |
| `time_awareness` | Sense of time | 12 |
| `emotional_growth` | Emotional growth | 10 |
| `demon_encounters` | Demon encounters | 5 |
| `mimic_adventures` | Mimic adventures | 4 |
| `food_thoughts` | Thoughts on food | 5 |
| `sleep_laziness` | Sleep and laziness | 3 |
| `purchases_regrets` | Purchases and regrets | 2 |
| `philosophical` | Philosophical thoughts | 2 |

For example, `ghost/Frieren/diary_images/food_thoughts/cake.png` can appear at the top of a diary about food.

**How the image appears:** it is inserted at the start of the post content as `<img class="mpu-diary-image">`, centered and at most the post width, with the diary title as its alt text. It is not uploaded to the Media Library and is not set as the post's featured image, so theme thumbnails and social-share previews do not use it.

> ⚠️ **Plugin updates replace the plugin folder.** Images you copy into `ghost/` on the server are deleted by the next plugin update, and the image link is a URL inside the plugin folder, so posts that used them lose the picture too. Keep your own copy of the images and put them back after updating.

> 💡 To try it, put any image in a frequently picked category such as `memories` or `magic_research` and click **Generate Diary Now (Test)** a few times. Each click publishes a real post; the result message shows the category that was picked, and a post from that category starts with the image.

### Test Feature

Click "**Generate Diary Now (Test)**" at the bottom of the settings page to immediately generate and publish a test diary — useful for confirming AI connectivity, post settings, and content style.

---

# Part 3: Static Dialogue Features

> This section explains the dialogue features available when not using an AI model.

---

## External Dialogue Files

Ukagaka can load dialogue from external files, supporting TXT and JSON formats.

**Enable:** External files are always used. In **General Settings** → "📄 Dialog File Settings", choose the format (TXT or JSON).

### TXT Format

**File Location:** `wp-content/plugins/mp-ukagaka/dialogs/CharacterName.txt`

```
Welcome back. [calm]
That was unexpected! [surprise]
This line has no expression.
```

Each non-empty line is one dialogue entry. Empty lines are ignored.

### JSON Format

**File Location:** `wp-content/plugins/mp-ukagaka/dialogs/CharacterName.json`

```json
{
  "messages": [
    "Welcome back. [calm]",
    "That was unexpected! [surprise]",
    "This line has no expression."
  ]
}
```

### Expression Tags in Built-in Dialogue

Put one expression tag in a dialogue entry to show a personality emoji while
that line is displayed. Tags are case-insensitive and may appear anywhere in
the entry. For example, Frieren supports the tags listed in
`ghost/Frieren/manifest.json`; use those actual tags rather than a generic tag
such as `[smile]`.

The personality owns its tags. Declare the recommended explicit list in its
manifest and provide a PNG file for each tag:

```json
{
  "emoji": {
    "supported": ["calm", "surprise", "laugh"]
  }
}
```

```text
ghost/MyCharacter/
|-- manifest.json
`-- emojis/
    |-- calm.png
    |-- surprise.png
    `-- laugh.png
```

When a manifest has no `emoji` block, the plugin instead detects supported tags
from the `.png` filenames in that personality's `emojis/` directory. Explicit
manifest configuration is recommended. Tag images must use a `.png` filename;
animated PNG content is allowed. `.gif` and `.apng` files are not used as tags.

Only the active personality may display its own supported tag. A tag known to
another installed personality is hidden as metadata but does not display that
other personality's image. A tag unknown to every installed personality remains
visible as ordinary text. Expressions also require the character's dialogue
filename to match a personality folder under `ghost/`.

Use at most one tag per entry. If more than one recognized tag is present, the
first tag supported by the active personality supplies the expression and all
recognized tags are hidden. Lines with the same visible text and the same
expression collapse to one entry; the same text with a different expression,
such as `Hello [laugh]` and `Hello [sad]`, stays as two entries.

When a tag sits between words, the space it leaves is closed up:
`Hello [laugh] world` shows as `Hello world`, `Nice [laugh]!` as `Nice!`, and
`すごい [laugh]。` as `すごい。`.

---

## Dialogue Settings

Go to **Settings** → **MP Ukagaka** → **Messages**

### Fixed Information

This message will be **appended to the end of every dialogue**. Useful for displaying site announcements or adding a signature.

```
—— Welcome to subscribe to our RSS
```

### General Dialogue

If filled, **all Ukagaka will use these dialogues**, replacing their custom dialogues. Clear this field to revert to each character's individual dialogue.

---

## Special Codes

Use special codes in dialogue text to display dynamic content:

| Code | Description |
| --- | --- |
| `:recentpost[N]:` | Show list of N recent posts |
| `:randompost[N]:` | Show N random posts |
| `:commenters[N]:` | Show N recent commenters |

**Example:**

```
Recent posts: :recentpost[3]:
```

---

## Extensions

Go to **Settings** → **MP Ukagaka** → **Extensions**

### JS Area

An advanced escape hatch: JavaScript entered here is printed on every frontend page, after MP Ukagaka's own scripts, without `<script>` tags. Saving it requires the `unfiltered_html` capability. There is no event API for customising individual replies; the plugin exposes two lifecycle events you can rely on:

| Event | Fires | Listen with |
| --- | --- | --- |
| `mpuInitComplete` | Once, when the character's init request succeeds. The handler's second argument is the init response. Not fired on pages without the character. | `jQuery(document).on(...)` — it is a jQuery event, so `addEventListener` does not see it |
| `mpuVisualReady` | Once, when the character and dialogue box are visible (or after a 12-second fallback). | `window.mpuVisualReadyPromise.then(...)`, which also works if it has already fired; or `document.addEventListener('mpuVisualReady', ...)` |

Everything else — global `mpu*` functions, element IDs such as `#ukagaka_msg`, CSS classes — is internal and may change between versions. Code that touches it can also collide with built-in behaviour: clicking the character already starts a touch reaction, and the typewriter can overwrite text written into the dialogue box.

**Example: Double-click Ukagaka to navigate to a specific page**

```javascript
jQuery(document).on('mpuInitComplete', function () {
  document.getElementById('cur_ukagaka').addEventListener('dblclick', function () {
    window.location.href = '/about/';
  });
});
```

---

# FAQ

### Ukagaka Not Showing

1. Confirm "Default Show Ukagaka" is checked
2. Check if the current page is in the exclusion list
3. Clear browser cache
4. Press F12 to check the Console for JavaScript errors

### AI Not Triggering

1. Confirm "**Enable context awareness**" is checked on the **LLM Settings** page and a provider is configured
2. Check that the API Key is correct (use **Test Connection**)
3. Confirm the current page meets trigger conditions
4. Temporarily set "Page Awareness Probability" to 100% to test
5. Confirm the article has at least 300 characters of text (shorter pages are skipped)

### Dialogue Not Displaying Correctly

1. Check that the dialogue file format is correct
2. TXT Format: Put one dialogue entry on each non-empty line
3. JSON Format: Confirm it is valid JSON

### AI Response Too Slow

1. Switch to a faster model using the recommended low-latency option shown in the model dropdown
2. **Cloud AI**: Shorten the System Prompt to reduce API processing time
3. **Local LLM (Ollama)**: Prompt length has less impact on speed — consider adjusting model size or hardware
4. Check your internet connection

### LLM Connection Failed

**Ollama:**

1. Confirm the Ollama service is running
2. Confirm the port is 11434 — try visiting `http://localhost:11434` in your browser
3. Remote connection: confirm Cloudflare Tunnel is running and the tunnel URL is correct

**Gemini / OpenAI / Claude:**

1. Confirm the API Key is correct and not expired
2. Confirm the API Key has sufficient balance
3. Confirm your network connection is working — check firewall settings

### How to Control AI Costs

1. Lower "Page Awareness Probability" (suggest 10-20%)
2. Limit "Trigger Pages" (only trigger on `is_single`)
3. Use the recommended lower-cost model option shown in the model dropdown
4. Use Ollama (runs locally, completely free)

---

## Technical Support

If you have issues, please:

1. Consult this User Guide
2. Visit [萌えログ.COM](https://www.moelog.com/)

---

**Made with ❤ for WordPress**
