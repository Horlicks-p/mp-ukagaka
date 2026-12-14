# Ghost Creation Guide

> 🎭 How to create a new character personality for MP Ukagaka

---

## 📑 Table of Contents

1. [Overview](#overview)
2. [Required Files](#required-files)
3. [Folder Structure](#folder-structure)
4. [manifest.json Format Guide](#manifestjson-format-guide)
5. [Personality Prompt Structure](#personality-prompt-structure)
6. [prompts.json Format Guide (LLM Mode)](#promptsjson-format-guide-llm-mode)
7. [weights.json Format Guide (LLM Mode)](#weightsjson-format-guide-llm-mode)
8. [decorations.json Format Guide (Optional)](#decorationsjson-format-guide-optional)
9. [Secret Grimoire (`grimoire.json`, LLM Mode, Optional)](#secret-grimoire-grimoirejson-llm-mode-optional)
10. [Dungeon (`dungeon.json`, Optional)](#dungeon-dungeonjson-optional)
11. [Titles (`titles.json`, Optional)](#titles-titlesjson-optional)
12. [Admin Return Greeting (`dynamics.json`, LLM Mode)](#admin-return-greeting-dynamicsjson-llm-mode)
13. [Shell Image Files](#shell-image-files)
14. [JavaScript Scripts (Optional)](#javascript-scripts-optional)
15. [Upload and Use](#upload-and-use)
16. [Complete Example](#complete-example)

---

## Overview

In MP Ukagaka, each character personality is stored under the `ghost/` folder in an independent folder named after its personality ID. A complete personality usually contains the following:

- **Required Files**: `manifest.json`, `shell/` folder (contains character images).
- **Core Files for LLM Mode** (When using AI): `prompts.json`, `weights.json`, and personality prompt files.
- **Currently Recommended Personality Prompt Structure**: `instructions.md` + `personality.md`.
- **Legacy Compatibility Approach**: `system_prompt.md` or the `system_prompt` field in `manifest.json`.
- **Optional Files**: `dynamics.json`, `decorations.json`, `decorations/`, `touchzones.json`, `sleep_mode.json`, `calendar.json`, `emoji-keywords.json`, `diary.json`, JavaScript scripts.

---

## Required Files

To create a new personality, **the following files are required at a minimum**:

1. **`manifest.json`** - Personality metadata and settings (`id` is mandatory)
2. **`shell/`** - At least one character image (`.png`, `.jpg`, `.jpeg`, `.gif` or `.webp`) placed **directly** in this folder. SVG works only for a shell copied onto the server by a trusted administrator; ZIP upload rejects `.svg` (see [Image Formats](#image-formats))

### Minimal Example

```
ghost/
└── MyCharacter/
    ├── manifest.json
    └── shell/
        └── mycharacter.png
```

> ⚠️ Do not put the images in a subfolder such as `shell/MyCharacter/`. A ZIP-installed personality's image path is always `ghost/{PersonalityID}/shell/`, and only that folder's own files are read — images one level deeper are never found.

---

## Folder Structure

The complete personality folder structure is as follows:

```
ghost/
└── {PersonalityID}/              # Personality folder (e.g., Frieren, Sakura_Laurel)
    ├── manifest.json       # Required: Metadata and settings
    ├── instructions.md     # Recommended: Behavioral rules / Dialogue protocols
    ├── personality.md      # Recommended: Personality background / Character description
    ├── system_prompt.md    # Legacy compat: Legacy prompt fallback
    │
    ├── shell/              # Required: Character images, directly in this folder
    │   ├── mycharacter1.png        # Played in natural filename order
    │   ├── mycharacter2.png
    │   └── ...
    │
    ├── decorations/        # Optional: Decoration image folder
    │   ├── item1.png
    │   └── item2.png
    │
    ├── prompts.json        # LLM Mode: Dialogue category prompts
    ├── weights.json        # LLM Mode: Category weight configuration
    ├── dynamics.json       # LLM Mode: Dynamic templates (Optional)
    ├── decorations.json    # Optional: Decoration configuration
    ├── touchzones.json     # Optional: Touch zone configuration
    ├── sleep_mode.json     # Optional: Sleep mode configuration
    ├── calendar.json       # Optional: Holiday / Anniversary configuration
    ├── diary.json          # Optional: AI Diary configuration
    ├── grimoire.json       # Optional: Secret Grimoire voice, opening scenes, Mana Sense and dungeon wording
    ├── dungeon.json        # Optional: Secret Grimoire dungeon (areas, rooms, folk spells, strong enemies)
    ├── titles.json         # Optional: Administrator titles and their award lines
    ├── diary_images/       # Optional: Images for diary posts, one folder per diary.json category
    │   └── <category>/     #   e.g. food_thoughts/cake.png (see USER_GUIDE: Diary Images)
    ├── emoji-keywords.json # Optional: Emoji keyword configuration
    └── {PersonalityID}.js         # Optional: JavaScript animation script
```

---

## manifest.json Format Guide

`manifest.json` is the core configuration file for the personality, defining its basic information and settings.

### Required Fields

- `id`: The unique identifier for the personality (alphanumeric, underscores, hyphens; PascalCase is recommended). ZIP installation is rejected without it, and it becomes the folder name under `ghost/`.
- `name`: Character display name (default language). On ZIP installation the new ukagaka's display name is taken from `name_zh` when present, otherwise `name`, otherwise `id`.

### Complete Field Descriptions

```json
{
  "id": "MyCharacter",                    // Required: Personality ID (Unique identifier)
  "name": "Character Name",               // Required: Character display name
  "name_en": "Character Name",            // Optional: English name
  "name_zh": "Character Name",            // Optional: Chinese name
  "version": "1.0.0",                     // Optional: Version number
  "author": "Author Name",                // Optional: Author information
  "description": "Character description", // Optional: Character introduction
  "description_en": "Character description",  // Optional: English description
  "language": "ja",                       // Optional: Primary language (ja/zh-TW/en)
  "shell_folder": "MyCharacter",          // Informational only; the plugin does not read it
  "decorations_folder": "decorations",    // Optional: Decoration folder name (Default "decorations")
  "script": "mycharacter.js",             // Optional: Old format, single JavaScript script
  "scripts": ["mycharacter.js"],          // Optional: New format, supports multiple scripts
  
  "settings": {                           // Optional: Behavior settings
    "max_response_length": 500,           // Response length limit (characters, default 500)
    "max_tokens": 800,                     // Token limit during API calls (fallback depends on the path, see below)
    "speech_style": "常体",                // Speech style (metadata, currently not actively used)
    "tone": "淡々とした",                  // Tone (metadata, currently not actively used)
    "emoji_style": "minimal"              // Emoji style (metadata, currently not actively used)
  },
  
  "character_traits": {                   // Optional: Character traits (metadata, currently not actively used)
    "age": "18",
    "race": "Human",
    "occupation": "Student",
    "personality": ["Cheerful", "Lively"],
    "aliases": ["Nickname1", "Nickname2"]
  },
  
  "system_prompt": "You are...",          // Optional: Old format prompt fallback (string or array)
                                           // Recommended to use instructions.md + personality.md instead

  "emoji": {                              // Optional: Emoji system
    "script": "mycharacter-emoji.js",
    "folder": "emojis",
    "supported": ["notice", "thinking", "laugh"]
  },

  "features": {                           // Optional: Per-context inner-monologue switches
    "inner_monologue_contexts": { "chat": true, "touch": true, "page_aware": true,
                                  "decoration": false, "initial": false, "diary": false }
  },

  "thinking_placeholder": {               // Optional: Text shown while waiting for the AI, per context
    "default": "...", "chat": "...", "touch": "...", "decoration": "...", "initial": "..."
  },

  "sleep_settings": {                     // Optional: Overrides the built-in sleep schedule
    "deep_sleep_start": 0,                //   hour (or [earliest, latest] hours)        default 0
    "deep_sleep_end": 6,                  //   hour                                      default 6
    "oversleep_enabled": true,            //                                             default true
    "oversleep_max_hour": 8,              //                                             default 8
    "oversleep_probability": 0.5,         //                                             default 0.5
    "nap": {                              //   Daytime nap, off by default
      "enabled": false,
      "window_start": 750,                //   minutes of day (750 = 12:30)
      "window_end": 810,                  //   minutes of day (810 = 13:30)
      "probability": 0.4,
      "min_minutes": 30,
      "max_minutes": 60
    }
  }
}
```

`features.inner_monologue_contexts` overrides the per-context defaults described in the Developer Guide's inner monologue section. `sleep_settings` is merged over the defaults shown, so only the keys you change are needed; Frieren sleeps from 22–23 h to 7 h, may oversleep until 9 h, and naps 12:30–13:30 with probability 0.4.

### Example

```json
{
  "id": "Frieren",
  "name": "フリーレン",
  "name_en": "Frieren",
  "name_zh": "芙莉蓮",
  "version": "2.5.1",
  "author": "和製ホーリックス",
  "description_en": "An elven mage who has lived for over a thousand years. Speaks in a calm, matter-of-fact tone and collects magic as a hobby.",
  "language": "ja",
  "shell_folder": "Frieren",
  "decorations_folder": "decorations",
  "scripts": ["frieren.js", "frieren-animation.js", "frieren-interactions.js", "frieren-decorations.js", "frieren-emoji.js"],
  "settings": {
    "max_response_length": 150,
    "max_tokens": 600,
    "speech_style": "常体",
    "tone": "淡々とした口調",
    "emoji_style": "minimal"
  }
}
```

An excerpt of `ghost/Frieren/manifest.json`; the real file also carries `character_traits`, `emoji`, `features` and more.

### settings Field Description

The `settings` object contains the behavioral settings of the character, where the word count limitation mechanism has been unified into three layers of protection:

#### Character Limit Settings

- **`max_response_length`** (Default: 500)

  - Backend truncation limit (character count).
  - When the AI response exceeds this length, the system will automatically truncate it and append `...`.
  - This limit applies to all dialogue types (page-aware, first-time visitor, interactive dialogue, touch zones, decoration clicks, spontaneous dialogues).
- **`max_tokens`**

  - Token limit for API calls (the model's output budget).
  - When set, it applies to every AI dialogue type of this personality.
  - When omitted, interactive chat and page-aware comments fall back to the admin **Max Output Tokens** setting (`ai_max_tokens`, default 1000); auto talk, the first-visit greeting and touch / decoration / gift reactions fall back to 800.
  - The wake-up reaction always uses a fixed 120.

#### Three Layers of Length Control

1. **Prompt guidance**: the built-in prompts ask for replies of about 30–150 characters (soft guidance only).
2. **API `max_tokens`**: caps what the model can generate (see above).
3. **Backend truncation**: `max_response_length` characters (default 500, minimum 20). Longer replies are cut and `...` is appended. Frieren sets 150.

### JSON Formatting Rules

1. **File Encoding**: Must use UTF-8 encoding.
2. **Syntax**:
   - Use double quotes `"` to wrap strings.
   - Do **not** place a comma after the last property.
   - Do **not** place a comma after the last element of an array or object.
3. **Comments**: The JSON standard does not support comments, but you can use the `_comment` field for explanation.
4. **Validation**: You can use online JSON validation tools to check the syntax.

**Correct Example:**

```json
{
  "id": "MyCharacter",
  "name": "Character Name",
  "settings": {
    "max_response_length": 500,
    "max_tokens": 800
  }
}
```

**Incorrect Example:**

```json
{
  "id": "MyCharacter",
  "name": "Character Name",  // ❌ JSON does not support comments
  "settings": {
    "max_response_length": 129,  // ❌ No comma after the last property
  }
}
```

---

## Personality Prompt Structure

It is currently recommended to use the **modular prompt** structure to define the character:

- `instructions.md`: Behavioral rules, tone, formatting restrictions, dialogue protocols.
- `personality.md`: Background setting, worldview, preferences, supplementary personality details.

The system will read `instructions.md` first, followed by `personality.md`. This is currently the **highest priority**.

### Priority Order

1. **`instructions.md` + `personality.md`** (Currently Recommended) ⭐
2. `system_prompt.md` (Legacy fallback)
3. `system_prompt` field in `manifest.json` (Legacy fallback)
4. Global settings in the admin panel (Fallback)

### File Locations

```text
ghost/{PersonalityID}/instructions.md
ghost/{PersonalityID}/personality.md
```

### Format Requirements

- **Encoding**: UTF-8
- **Format**: Plain Markdown text files
- **Content Suggestions**:
  - `instructions.md` focuses on rules and output constraints.
  - `personality.md` focuses on personality and background.

### Suggested Approaches

`instructions.md`

```markdown
# Dialogue Protocol

- Keep responses concise.
- Use casual speech.
- Use "私" for the first person.
- Avoid breaking character.
```

`personality.md`

```markdown
# Character Setting

You are "Character Name".

- Quiet personality.
- Distinct preferences for specific topics.
- Slower pace of speaking.
```

### Legacy Compatibility

If you want to maintain the old personality format, you can still use either of the following methods:

- `ghost/{PersonalityID}/system_prompt.md`
- `system_prompt` in `manifest.json`

However, when creating new personalities, it is recommended to directly use `instructions.md + personality.md`.

### Variable Support

Personality prompts support the following variable replacements:

- `{{ukagaka_display_name}}`: Character name
- `{{language}}`: Response language (zh-TW, ja, en)
- `{{time_context}}`: Time context (e.g., "1月2日（木曜日）・冬の朝")
- `{{wp_version}}`: WordPress version
- `{{php_version}}`: PHP version
- `{{theme_name}}`: Theme name
- `{{theme_version}}`: Theme version
- `{{theme_author}}`: Theme author
- `{{post_count}}`: Number of posts
- `{{comment_count}}`: Number of comments
- `{{category_count}}`: Number of categories
- `{{tag_count}}`: Number of tags
- `{{days_operating}}`: Days the site has been operating
- `{{admin_title_context}}`: The administrator's equipped title; see [Titles](#titles-titlesjson-optional). Put it on a line of its own.

**Example:**

```markdown
You are the character "{{ukagaka_display_name}}".

The current time is {{time_context}}.
```

### Complete Example

Refer to `example/system-prompt-markdown-example.md` to understand the Markdown prompt format. If you want to align with the current architecture, it is recommended to split the content into `instructions.md` and `personality.md`.

---

## prompts.json Format Guide (LLM Mode)

`prompts.json` defines the prompt categories used when the LLM generates spontaneous dialogue. Each category contains multiple prompt templates, and the system selects one randomly based on weights.

### File Structure

```json
{
  "_comment": "Character Name - Prompt Categories",
  "_format_version": "1.0",
  "_variable_placeholders": [
    "{time_context}", "{visitor_country}", "{bot_name}"
  ],
  
  "category_name": [
    "Prompt template 1",
    "Prompt template 2",
    "Prompt template 3"
  ]
}
```

### Suggested Category Naming

- `greeting`: Greetings
- `casual`: Casual chat
- `observation`: Observations
- `memory`: Memories
- `time_aware`: Time-awareness
- `magic_collection`: Magic collection (or corresponding character interests)
- `self_awareness`: Self-awareness
- `emotional_density`: Emotional density
- etc...

### Variable Placeholders

You can use variable placeholders in the prompts, and the system will automatically replace them:

- `{time_context}`: Time context
- `{wp_version}`: WordPress version
- `{theme_name}`: Theme name
- `{visitor_country}`: Visitor's country
- `{bot_name}`: BOT name (if detected)
- etc...

### Example

```json
{
  "_comment": "MyCharacter - Prompt Categories",
  "_format_version": "1.0",
  
  "greeting": [
    "Acknowledge the revisit lightly with a flat attitude.",
    "Show slight surprise with an 'Eh?' at the first visit in a while."
  ],
  
  "casual": [
    "Give a flat impression about something that catches your eye.",
    "Mutter something suddenly remembered, with no particular meaning."
  ],
  
  "time_aware": [
    "Express that time for humans feels too short.",
    "Treat the period of 'just 10 years' as a very brief moment."
  ]
}
```

---

## weights.json Format Guide (LLM Mode)

`weights.json` defines the weights for each dialogue category. The higher the weight, the greater the chance that category is selected.

### File Structure

```json
{
  "_comment": "Character Name - Category Weights Configuration",
  "_format_version": "1.0",
  
  "base_weights": {
    "category_name": 10,
    "another_category": 15
  },
  
  "time_adjustments": {
    "朝": {
      "category_name": 20
    },
    "夜": {
      "category_name": 5
    }
  }
}
```

### base_weights

Base weights used across all time periods. Recommended value range: **1-20**.

- Higher value = higher chance of being selected.
- Recommended to set frequently used categories to 10-15.
- Rarely used categories to 1-5.

### time_adjustments

Adjusts weights based on the time period. Will be merged with `base_weights`.

**Supported time periods:**

- `深夜` (Late Night): 23:00-04:59
- `睡眠時間帯` (Sleep Time): 00:00-05:59
- `朝` (Morning): 05:00-11:59
- `昼` (Noon/Afternoon): 12:00-17:59
- `夜` (Evening): 18:00-22:59

### Example

```json
{
  "_comment": "MyCharacter - Category Weights",
  "_format_version": "1.0",
  
  "base_weights": {
    "casual": 15,
    "observation": 15,
    "greeting": 6,
    "memory": 8,
    "time_aware": 10
  },
  
  "time_adjustments": {
    "深夜": {
      "memory": 15,
      "time_aware": 15,
      "casual": 5
    },
    "朝": {
      "greeting": 20,
      "casual": 15
    }
  }
}
```

---

## decorations.json Format Guide (Optional)

`decorations.json` defines the character's decorations (clickable interactive elements).

### File Structure

```json
{
  "_comment": "Character Name - Decoration Click Prompts",
  "_format_version": "1.0",
  
  "decorations_base_folder": "decorations",
  
  "items": [
    {
      "type": "item_type",
      "image": "item.png",
      "position": {
        "top": "82%",
        "right": "-62px",
        "left": "auto"
      },
      "size": {
        "width": "90px",
        "height": "auto"
      },
      "transform": "translateY(-50%)",
      "z_index": 10,
      "prompt": "LLM prompt when the user clicks this decoration (within 50 characters)"
    }
  ]
}
```

### Field Description

- `type`: Decoration type (unique identifier).
- `image`: Image file name (stored in the `decorations/` folder).
- `position`: CSS positioning (`top`, `left`, `right`).
- `size`: Image size (`width`, `height`).
- `transform`: CSS transform (optional).
- `z_index`: Layer order.
- `prompt`: LLM prompt upon clicking.

### Example

```json
{
  "_comment": "MyCharacter - Decorations",
  "_format_version": "1.0",
  
  "decorations_base_folder": "decorations",
  
  "items": [
    {
      "type": "suitcase",
      "image": "suitcase.png",
      "position": {
        "top": "82%",
        "right": "-62px",
        "left": "auto"
      },
      "size": {
        "width": "90px",
        "height": "auto"
      },
      "transform": "translateY(-50%)",
      "z_index": 10,
      "prompt": "The user clicked the suitcase. Please talk about this suitcase (within 50 characters)."
    }
  ]
}
```

---

## items.json Format Guide (Optional)

`items.json` defines the gift and food items a visitor can hand to the character through the give/feed interaction. Each item is validated and sanitized on load; malformed entries are silently dropped.

### File Structure

```json
{
  "version": "1.0",
  "items_base_folder": "items",
  "items": [
    {
      "id": "merkur_pudding",
      "kind": "food",
      "name": "メルクーアプリン",
      "image": "merkur_pudding.png",
      "favorite": true,
      "prompt": "相手がメルクーアプリンを差し出した。メルクーアプリンはフリーレンの大好物である。見たところ{variant}。",
      "variants": [
        "赤い木の実がいくつも添えられている",
        "果実のソースがたっぷりかかっている",
        "手作りらしい素朴な形をしている"
      ],
      "reactions": ["give_food", "give_favorite"]
    },
    {
      "id": "grimoire",
      "kind": "gift",
      "name": "魔導書",
      "image": "grimoire.png",
      "favorite": true,
      "prompt": "相手が魔導書を差し出した。数頁を繰れば{variant}らしいと見て取れる品である。相手が中身を承知の上で選んだとは限らない。",
      "variants": [
        "大魔法使いフランメの魔法手記の写本",
        "古代文字で書かれ、解読に時間のかかりそうな古い魔導書",
        "既に習得済みの属性魔法ばかり載っていた魔導書"
      ],
      "reactions": ["give_gift", "give_favorite"]
    }
  ]
}
```

### Field Description

| Field | Required | Description |
|---|---|---|
| `id` | Yes | Unique item identifier. Must match `^[a-z_][a-z0-9_]*$`. |
| `kind` | Yes | Item type. Must be `food` or `gift`. |
| `name` | Yes | Display name (also used for the chat-history anchor). |
| `image` | Yes | Image file name in the `items/` folder. Must match `^[a-z0-9_-]+\.(png\|webp)$`. |
| `favorite` | No | `true` marks the item as a favorite. When no `reactions` pool resolves, favorites still get an extra-happy fallback line. |
| `prompt` | Yes | Base LLM prompt describing the item being offered. May contain a `{variant}` placeholder (see below). |
| `reactions` | No | Category names from `prompts.json`. One line is drawn at random from the merged pool each time to vary the staging angle. |
| `variants` | No | List of concrete descriptions (see below). |

### Variants (`{variant}`)

`variants` lets a single item produce varied, content-aware reactions instead of one fixed line. When an item defines a non-empty `variants` list, the server picks one entry at random on each give and substitutes it into the `{variant}` placeholder in `prompt`. This tells the character *what specifically* was given — for example, which grimoire — so the reply differs from turn to turn.

- Each variant is sanitized with `sanitize_text_field`; non-string, blank, and duplicate entries are dropped.
- If `prompt` contains `{variant}` but no variants resolve (e.g. the list is empty), the unresolved placeholder is stripped before the prompt reaches the LLM — it is never passed through as literal template text.
- The chat-history anchor always uses the item `name`, not the chosen variant, so the picked variant only surfaces inside the character's own reply.
- Write variants as concrete nouns/phrases that fit the sentence around `{variant}`; keep them consistent in tone with the item's `prompt`.
- A visible variant must agree with the picker artwork. Do not describe packaging, quantity, garnish, temperature, or another visual property that the image contradicts or cannot establish.
- Do not use a variant to invent who made, bought, found, or otherwise obtained the item. The visitor's message and conversation own that information. An item may look handmade (`手作りらしい`), but it must not be declared to have been made by the visitor unless the visitor said so.
- Describe item facts and clues rather than ordering the model to mention every detail. The reaction builder lets the model omit details that do not fit the conversation and improvise unresolved item details without inventing the visitor's motive, source, or knowledge.

---

## Handwritten Stories (`stories.json`)

Place `stories.json` beside the character's `manifest.json`. Story Talk plays a
short, handwritten monologue without sending its text to an LLM for rewriting.
The player is connected to Auto Talk in both bundle and `SCRIPT_DEBUG` modes.
`enabled` in the file is the only switch; there is no WordPress settings toggle.
Keep a new catalog at `enabled: false` until you have watched its pacing and
expressions in a browser. Frieren ships with six stories enabled.

```json
{
  "format_version": 1,
  "enabled": false,
  "config": {
    "start_chance": 0.05,
    "cooldown_minutes": 360,
    "step_pause": {
      "base_ms": 1200,
      "per_char_ms": 50,
      "min_ms": 1500,
      "max_ms": 4000
    }
  },
  "stories": [{
    "id": "treasure_chest",
    "title": "A tempting chest",
    "steps": [
      { "text": "I wonder what is inside this chest…", "emotion": "thinking", "pause_ms": 3000 },
      { "text": "It could be a mimic. Still worth opening.", "emotion": "smirk" }
    ]
  }]
}
```

- Use format version `1` and a boolean `enabled`. Missing configuration fields
  use the defaults above. Chance must be a number from 0 to 1; cooldown is
  0–1440 minutes. Pause values are nonnegative integers up to 10000 ms, with
  `min_ms <= max_ms`. The pause after a step is `base_ms + per_char_ms * character count`,
  clamped to these limits, independently of the Auto Talk interval.
- A step may set its own `pause_ms` (an integer from 0 to 10000) to replace that
  computed pause, for example to leave a beat for the listener to react after a
  short line. It is used as is, outside `min_ms`/`max_ms`. On the last step it
  is the pause before the story ends. Any other value drops the story.
- In the bubble, story lines are wrapped in `<span class="mpu-story-line">` and
  shown in a deeper shade of the dialog theme's link color, so a story reads apart from normal
  lines. Chat history keeps the plain text.
- Each unique story ID must match `^[a-z][a-z0-9_-]{0,63}$`. A story contains
  2–5 steps; prefer 2–3 to leave room in the model's 20-entry chat context.
  Each step is 1–120 Unicode characters of nonblank plain text. `<`, `>` and
  `&` are forbidden; an invalid step drops that entire story. Duplicate IDs
  disable the catalog. Titles and unknown fields are not sent to the player.
- `emotion` is a supported character tag, never a filename or URL. The server
  resolves it to the existing emoji asset; unknown tags yield no emoji while
  preserving the line. Text is presented as authored, without gettext or LLM
  translation. A missing, disabled or invalid catalog yields `stories: null`.
- The existing `/dialog` response carries the validated catalog. A valid,
  nonempty fallback dialogue file is required even in LLM replacement mode.
  The route's existing empty-file errors are unchanged.
- Drawing immediately consumes a story's place in the
  persistent bag. Completion or cancellation resets its cooldown. Interruptions
  discard playback progress; completed lines stay in normal chat history.
- A selected story plays all its steps consecutively, including in LLM
  replacement mode. Only automatic ticks select stories. OK, body clicks,
  touch zones and decorations cannot replace a playing story. Chat, character
  menus/switches, extend, hiding the bubble/character, Auto Talk OFF, a hidden
  tab and SPA navigation cancel it. Reopening does not resume the story.
- Each fully typed step is saved as ordinary `auto_talk` history before the
  next step. A subsequent chat sees completed steps through the existing
  history limits; an interrupted partial step is excluded.
  The bag is scoped to the site and personality; it is not cross-device sync.
  Reloading without cleanup retains the cooldown recorded at story start.

Plugin updates can overwrite edits to bundled `ghost/` files. Enabling a shipped
catalog is a maintainer release decision; preserve your own authoring copy.

## Secret Grimoire (`grimoire.json`, LLM Mode, Optional)

The [Secret Grimoire](USER_GUIDE.md#secret-grimoire-secret-menu) menu works for
every character. `grimoire.json` gives the AI your character's voice for the
greeting when the grimoire opens, the Mana Sense reading and the dungeon
narration. Without the file, all three use fixed lines. 追憶紀行 reads your
`stories.json`, 迷宮探索 reads your [`dungeon.json`](#dungeon-dungeonjson-optional),
and titles come from [`titles.json`](#titles-titlesjson-optional).

The file holds character data only. Output rules (length, no tags or brackets),
the meaning of each statistic, and the "never invent numbers" rule are added by
the plugin, so do not repeat them here.

```json
{
  "format_version": 2,
  "persona": "あなたはフリーレン。敬語を使わず、淡々とした落ち着いた口調で話す。",
  "opening": {
    "scenes": [
      "古い魔導書をそっと開いた様子で、相手に静かに一言かける。",
      "旅の途中で少し寄り道する気分を、淡々と短く伝える。"
    ]
  },
  "pulse": {
    "style": "旅人の気配を静かに語り、魔力について淡々と短い感想を添える。",
    "vocabulary": {
      "circuits": "魔力回路",
      "crystal": "記憶水晶",
      "casting": "術式展開"
    }
  },
  "dungeon": {
    "style": "古い迷宮を静かに歩きながら、起きた出来事に対して淡々と短い感想を添える。"
  }
}
```

| Field | Required | Description |
| --- | --- | --- |
| `format_version` | Yes | Must be `2`. Any other value ignores the whole file. |
| `persona` | Yes | One short description of who is speaking and how. Shared by both lines. A blank value ignores the whole file. |
| `opening.scenes` | No | Situations for the opening greeting, one picked per opening. The browser cycles through the first six without repeating the last one; with fewer than six, the server picks at random. Scenes after the sixth are never used. Without scenes, the opening uses the fixed lines. |
| `pulse.style` | No | How the Mana Sense reading should sound. |
| `pulse.vocabulary` | With `pulse` | Your character's words for the three device impressions. All three keys, `circuits` (processing headroom), `crystal` (memory) and `casting` (page load speed), must be present and nonblank; if any is missing, the AI reading is turned off for this character and the fixed reading is used. |
| `dungeon.style` | No | How the character reacts to each dungeon room. Without it, the narration uses `persona` only. The AI narrates the dungeon only when `persona` is set. |

Write each value as plain text, without Markdown. Like other bundled `ghost/`
files, edits to Frieren's `grimoire.json` can be overwritten by plugin updates.

## Dungeon (`dungeon.json`, Optional)

迷宮探索 in the [Secret Grimoire](USER_GUIDE.md#dungeon-exploration) reads the
character's `dungeon.json`. Without the file, the menu shows the dungeon as
unavailable. The file is long; start from Frieren's
`ghost/Frieren/dungeon.json` and change it, rather than writing one from scratch.

The server checks the whole file when it loads. **One invalid entry turns off the
dungeon for that character**, so test after every change. Common rules:

- `format_version` must be `1`.
- IDs use lowercase letters, digits, `_` and `-`, start with a letter, and are at
  most 64 characters. Each ID must be unique within its list.
- Text must not contain `<` or `>`.
- Text the player reads is a language map, such as `{ "ja": "…" }`. **`ja` is
  required.** Add other languages (`en`, `zh_TW`; `zh-TW` also works) to every map, or the dungeon
  stays in Japanese: it switches language only when every room has that language.
- Rewards are `[min, max]` ranges: `"gold": [5, 10]`, `"exp": [10, 15]`.
- `emotion` is an expression your character supports (see `emojis/`). An unsupported
  one is dropped, and the expression does not change.

### Top-level fields

| Field | Required | Description |
| --- | --- | --- |
| `format_version` | Yes | Must be `1`. |
| `initial_gold` | Yes | Gold a new player starts with (0–10000). |
| `appraisal_cost` | Yes | Price of 鑑定 at a chest (0–10000). |
| `duplicate_spell_gold` | Yes | Gold given instead of a folk spell the player already owns (0–10000). |
| `slots` | No | Word pools, such as `"monster": ["スライム", …]`, picked at random to vary the text. |
| `folk_spells` | Yes | The folk spells that can be found. |
| `regions` | Yes | The areas, in order, and the rooms on each area's path. |
| `empty_room` | Yes | What happens in a room with nothing in it. |
| `encounters` | Yes | Random rooms: chests, monsters, spells, oddities, traps and rests. |
| `fixed_events` | No | Rooms that always hold the same event, placed on a path. |
| `landmarks` | No | Rooms that end an area, give keys and remember a first clear. |
| `quiz_events` | No | The Archive Keeper's two-choice question about your site. |
| `elite_enemies` | No | Strong enemies that can replace one room in a run. |

### Folk spells

```json
{ "id": "eternal_warm_tea", "name": "紅茶がいつまでも冷めない魔法", "rarity": "rare",
  "min_floor": 10, "drop_sources": ["landmark"], "note": "…" }
```

- `rarity`: `common` (default), `uncommon` or `rare`.
- `min_floor`: the shallowest floor where the spell can drop.
- `drop_sources` (optional): `random` (from rooms), `elite` (a strong enemy's
  first-win reward) and `landmark` (a landmark's reward). Without it, the spell
  drops at random.

### Areas and paths

```json
{ "id": "corridor", "name": "霧の回廊", "start_floor": 4, "end_floor": 6,
  "requires_key": "corridor_pass", "clear_key": "archive_key", "clear_key_name": "書庫の鍵",
  "ready": true,
  "path": [
    { "id": "b4_mist_gate", "floor": 4, "name": "霧の回廊の入口", "allow_encounter": true },
    { "id": "b4_lantern_room", "floor": 4, "name": "消えた灯籠の間", "allow_encounter": false, "fixed_event": "unlit_lantern" },
    { "id": "b6_sealed_door", "floor": 6, "name": "封印された扉", "allow_encounter": false, "landmark": "b6_sealed_door" }
  ] }
```

- `requires_key`: the key that opens the area, or `null` for the first area.
  `clear_key` is the key its landmark gives.
- `ready`: `false` keeps an area you are still writing from being entered.
- Each room on `path` is one step of a run. With `allow_encounter: true` it draws a
  random room from `encounters`; otherwise it names one fixed content:
  `fixed_event`, `landmark`, `quiz_event` or `fixed_elite`. A room with
  `requires_landmark` appears only after that landmark is cleared.

### Rooms, choices and outcomes

Each entry in `encounters` has a `type` (`chest`, `monster`, `spell`, `oddity`,
`trap` or `rest`), a floor range (`min_floor`, `max_floor`), a `weight`, a
`narration` and `intro_fallback` lines. A room offers `choices`; each choice has a
`label` and weighted `outcomes`. Chests are different: they have `chest_outcomes`
(treasure or mimic), a `skip_outcome`, and `appraisal` hints shown by 鑑定.

An outcome holds what happens and how the character reacts:

| Field | Description |
| --- | --- |
| `id`, `weight` | The outcome and how likely it is among the choice's outcomes. |
| `gold`, `exp` | Reward ranges. |
| `monster_defeated`, `mimic_bite`, `drop_folk_spell` | Counted for the record and titles; `drop_folk_spell` drops a spell. |
| `emotion` | The expression while the line is shown. |
| `narration` | The event as the player reads it, between ＊ marks. |
| `fallback` | Fixed lines in the character's voice, used without AI or when the AI fails. |
| `prompt_hint` | A stage direction for the AI. **Without it, the room always uses `fallback` and never calls the AI.** |

Write `prompt_hint` as a stage direction, not a line to recite. The plugin gives
the AI only facts it has worked out itself (the room, the rewards), so the AI
cannot invent loot or numbers.

### Landmarks, fixed events and the Archive Keeper

- A landmark has `first_clear` and `revisit` outcomes. `first_clear` may give
  `grant_key` (opens the next area) or `grant_spell`. A landmark with
  `guardian_encounter` is a peaceful puzzle: attacking does nothing, and after
  `max_ineffective_attempts` tries the character hints at the peaceful answer.
- A fixed event is a room with fixed `choices`, placed with `fixed_event`.
- A quiz event has `correct_outcome` and `wrong_outcome`. The question and its two
  answers come from your site (oldest post year, newest post month or post count),
  not from the file.

### Strong enemies (`elite_enemies`)

```json
{ "id": "qual", "name": "腐敗の賢老クヴァール", "kind": "demon_echo", "regions": ["ruins"],
  "required_level": 3, "rate": 10, "first_clear_spell_id": "mini_alarm_clock",
  "reward": { "gold": [20, 40], "exp": [30, 50] },
  "lore": "…", "prompt_hint": "…",
  "intro_fallback": { "ja": ["…"] }, "first_victory_fallback": { "ja": ["…"] },
  "emotion": { "intro": "thinking", "victory": "smug_nod", "rescued": "sigh", "avoid": "talking" } }
```

- `kind`: `demon_echo` or `replica`.
- `rate`: the chance, in percent, that a run in one of `regions` meets this enemy.
  The rates of all enemies in one area must add up to 100 or less.
- The player chooses to fight or avoid. Fighting below `required_level` ends
  with the character rescuing the player (`rescued`) and the run ends there;
  there is still no way to lose what was already earned.
- `first_clear_spell_id`: a folk spell given on the first win.
- Fallback lines: `intro_fallback`, `victory_fallback`, `rescued_fallback` and
  `avoid_fallback` are required. `reencounter_fallback` and
  `underlevel_fallback` default to `intro_fallback`; `first_victory_fallback`
  defaults to `victory_fallback`.
- The AI receives only the enemy's `name`, `lore`, the outcome and whether this
  is the first win, never level numbers.

A path room with `fixed_elite` always holds that enemy, as Frieren's replica on
B10F does.

## Titles (`titles.json`, Optional)

Titles are given to **administrators only**, for dungeon progress and for the
site itself, and shown on ⚔️ 冒険者の記録 (Settings → MP Ukagaka). Without the
file, there are no titles. As with `dungeon.json`, one invalid title turns off
the whole file.

```json
{
  "format_version": 1,
  "titles": [
    {
      "id": "first_expedition",
      "name": "遺跡の旅人",
      "category": "dungeon",
      "condition": { "type": "completed_runs", "min": 1 },
      "description": "初めて迷宮の区画を踏破した証。",
      "hint": "迷宮を 1 回踏破する",
      "award_line": "『遺跡の旅人』か。……最初の寄り道にしては、悪くなかったね。"
    }
  ],
  "comments": {
    "title_award_default": "『%s』の称号を手に入れたみたいだね。",
    "title_award_more": "……ほかにも称号が増えたみたいだね。あとで記録を見ておいて。"
  }
}
```

| Field | Required | Description |
| --- | --- | --- |
| `id` | Yes | Unique ID, same rules as in `dungeon.json`. Do not rename it later: earned titles are saved by ID. |
| `name` | Yes | The title's name. |
| `category` | Yes | `dungeon` or `site`. |
| `condition` | Yes | When the title is earned; see below. |
| `description` | No | Shown on the record page, and given to the AI when the title is equipped. |
| `hint` | No | Shown for a title not yet earned. |
| `award_line` | No | The fixed line the character says when the title is earned (up to 240 characters). |

Conditions:

| `type` | Extra field | Earned when |
| --- | --- | --- |
| `completed_runs` | `min` | The administrator has finished `min` runs. |
| `folk_spells` | `min` | `min` folk spells are owned. |
| `checkpoint_key` | `key` | That key (an area's `clear_key`) is owned. |
| `completed_landmark` | `landmark` | That landmark has been cleared. |
| `mimic_bites`, `monsters_defeated` | `min` | Counted from outcomes. |
| `gold`, `level`, `max_floor` | `min` | Current gold, level or deepest floor. |
| `enemy_defeated` | `key` | That strong enemy (its ID) has been beaten. |
| `all_elites_defeated` | — | Every enemy in `elite_enemies` has been beaten. |
| `published_posts`, `approved_comments`, `site_age_years` | `min` | Site titles: public posts, approved comments, or years since the oldest public post. |

`min` must be a whole number of 1 or more.

`comments` (all optional, each up to 240 characters):

- `title_award_default`: the line for a title without `award_line`; `%s` is the
  title's name.
- `title_award_more`: added when several titles are earned at once.
- `title_context_rule`: replaces the block `{{admin_title_context}}` adds; `%1$s`
  is the name and `%2$s` the description.
- `unexplored`, `veteran`, `mimic_heavy`, `spells_complete`, `archive_clear`,
  `elites_complete`, `default`: the character's comment on the record page's
  status card, picked from the administrator's progress. Missing keys use
  Frieren-style defaults, so write all of them for another character.
  `archive_clear` is used once the landmark with the ID `b10_sanctum` is cleared.

### The equipped title in chat (`{{admin_title_context}}`)

Put `{{admin_title_context}}` on a line of its own in `personality.md`. When an
administrator who has equipped a title chats, the line becomes a short block: the
title, its description, and a rule to mention it only now and then without
making up how it was earned. In every other case (visitors, no title equipped,
the public diary) the whole line is removed, so the prompt is exactly as before.

## Admin Return Greeting (`dynamics.json`, LLM Mode)

When the site's admin comes back after a while, the character's first line can
react to how long they were away, like a classic ukagaka reacting to the time
since it was last started. Add a `greeting_return` object to `dynamics.json`,
with one array of stage directions per absence tier:

```json
"greeting_return": {
  "1d":  ["Greets the admin back as usual after a day away."],
  "3d":  ["Notices a few days have passed and lightly asks what they were up to."],
  "7d":  ["Points out about a week has passed, a little curious about it."],
  "30d": ["Is a little surprised to see them after a month."],
  "90d": ["Takes a long absence in stride without scolding."]
}
```

- Keys are `1d`, `3d`, `7d`, `30d` and `90d`; the longest tier the absence has
  reached is used (8 days away uses `7d`). Under a day away, the opening is normal.
- One entry is picked at random. Write them as stage directions for the model,
  not as lines to recite. `{days_since_visit}` is replaced with the whole days
  away, and the plugin already tells the model who returned and after how long.
- A missing tier or a ghost without `greeting_return` simply opens as usual.
- Only a logged-in admin (`manage_options`) is greeted, on the LLM startup line.
  Visits are recorded per account, so it also works from another browser, and
  only one tab gets the greeting. It comes before the first-visit greeting and
  page-aware talk. A visit during sleep mode keeps the greeting for up to 12
  hours, for the first opening after waking.

## Shell Image Files

Shell images are the visual representation of the character. For a ZIP-installed personality they live **directly** in `ghost/{PersonalityID}/shell/`.

### How They Are Used

- The plugin reads every `.png`, `.jpg`, `.jpeg`, `.gif` and `.webp` file in the folder (subfolders are ignored) and sorts the names naturally (`char2.png` before `char10.png`). `.svg` files are read too, but only a shell placed on the server directly can contain them, because ZIP upload rejects `.svg`.
- Raster files stay separate frames even when they share a name (`char1.png` and `char1.webp` are two frames). If an SVG exists for that name (`char1.svg`), it replaces every raster file with the same name.
- One image: it is shown as a still.
- Several images: they are played in that order as an animation by the generic canvas manager.
- File names carry no other meaning to the core plugin. There is no required "main image" name.

Frieren does not use this folder scan for her animations. Her shell keeps each animation in a subfolder (`idle/`, `sleep/`, `book/`, `wake/`) and lists the frames, their order, per-frame durations and the on-page layout in `shell/Frieren/assets.json`, which her own script (`ghost/Frieren/frieren-animation.js`) reads. A new personality only needs something similar if it ships a script that reads it.

### Image Formats

- **Format**: PNG (Recommended), JPG, GIF or WebP. SVG is also supported, but only for a shell shipped with the plugin or copied onto the server by a trusted administrator
- **Size**: Recommended 200-400px width, height is custom
- **Background**: Transparent background is recommended (PNG, or SVG where allowed)
- **SVG and ZIP upload**: ZIP upload rejects `.svg` files. An SVG opened directly in the browser runs on your site's origin, so an uploaded one could carry stored XSS; the plugin does not sanitize SVG and therefore does not accept it from uploads
- **SVG (server-placed shells only)**: keep it self-contained (no scripts, no external images, fonts or stylesheets) and give the root `<svg>` a `width` and `height`, because the canvas uses the image's natural size

### Example File Structure

```
shell/
├── mycharacter1.png
├── mycharacter2.png
└── mycharacter3.png
```

> The bundled Frieren is configured by the plugin's defaults to use `ghost/Frieren/shell/Frieren/`. That subfolder works only because her ukagaka entry points at it directly; a ZIP install always points at `shell/` itself.

---

## JavaScript Scripts (Optional)

If you need custom animations or interactive behaviors, you can create JavaScript scripts.

### File Locations

```text
ghost/{PersonalityID}/*.js
```

### Specify in manifest.json

```json
{
  "id": "MyCharacter",
  "script": "mycharacter.js"
}
```

Or use the newer multi-script format:

```json
{
  "id": "MyCharacter",
  "scripts": ["mycharacter.js", "mycharacter-extra.js"]
}
```

### Basic Structure

A personality can contain one or more frontend scripts. General interaction scripts can be loaded via `script` or `scripts`; emoji scripts matching the `*-emoji.js` naming convention are independently detected and loaded by the emoji system. See `ghost/Frieren/frieren.js` and `ghost/Frieren/frieren-emoji.js` for full examples.

---

## Upload and Use

### Method 1: ZIP Upload (Recommended)

1. Package all personality files into a ZIP file.
2. Log in to the WordPress admin panel → **Settings** → **MP Ukagaka** → **Create New Ukagaka**.
3. Select the ZIP file and upload it.
4. The system will automatically extract and verify it.
5. After confirming the preview information is correct, click "Confirm and Create".

### Method 2: Manual Upload

1. Use FTP or a file manager to upload the personality folder to `wp-content/plugins/mp-ukagaka/ghost/`.
2. Log in to the WordPress admin panel → **Settings** → **MP Ukagaka** → **Ukagakas**.
3. Manually add the new character settings.

### ZIP File Structure Requirements

After extracting the ZIP file, it should directly contain the `manifest.json` and the `shell/` folder:

```
MyCharacter.zip
└── (After extraction)
    ├── manifest.json
    ├── instructions.md
    ├── personality.md
    ├── shell/
    │   └── mycharacter.png
    ├── prompts.json
    └── weights.json
```

**Note**: The ZIP file must **not** contain the top-level folder name (e.g., `MyCharacter/manifest.json`); it should directly contain the files. The personality is installed to `ghost/{id}/`; uploading a ZIP whose `id` already exists asks for confirmation before overwriting, and the built-in IDs `Frieren` and `default_1` cannot be overwritten.

---

## Complete Example

Here is a minimal personality example:

### 1. Folder Structure

```
ghost/
└── SimpleCharacter/
    ├── manifest.json
    └── shell/
        └── simplecharacter.png
```

### 2. manifest.json

```json
{
  "id": "SimpleCharacter",
  "name": "Simple Character"
}
```

### 3. instructions.md / personality.md (Optional, Recommended)

```markdown
# Dialogue Protocol

- Keep responses within 50 characters.
- Use casual speech (no honorifics).
- Use "私" for the first person.
```

```markdown
# Character Definition

You are "Simple Character". Please interact with the visitor in a concise and friendly tone.

- Quiet personality.
- Likes to observe surroundings.
```

### 4. prompts.json (LLM Mode, Optional)

```json
{
  "_comment": "SimpleCharacter - Prompt Categories",
  "_format_version": "1.0",
  
  "greeting": [
    "Greet lightly with a flat attitude",
    "Call out to the visitor briefly"
  ],
  
  "casual": [
    "Give an impression of something that caught your eye",
    "Mutter something suddenly remembered"
  ]
}
```

### 5. weights.json (LLM Mode, Optional)

```json
{
  "_comment": "SimpleCharacter - Category Weights",
  "_format_version": "1.0",
  
  "base_weights": {
    "greeting": 10,
    "casual": 15
  }
}
```

---

## Summary

Basic steps to create a new personality:

1. ✅ Create `manifest.json` (Required)
2. ✅ Put at least one image directly in `shell/` (Required)
3. ⭐ Create `instructions.md` and `personality.md` (Recommended, used to define character behavior)
4. 📝 Create `prompts.json` and `weights.json` (Used in LLM mode)
5. 🎨 Add `decorations.json` and decoration images (Optional)
6. 📦 Package into a ZIP and upload

**Reference Example**: View the `ghost/Frieren/` folder to understand the complete personality structure; when creating a new personality, please prioritize matching the modular prompt structure.

---

**Last Updated**: 2026-10-02
