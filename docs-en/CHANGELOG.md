# MP Ukagaka Version History

> 📋 Update records for all versions

---

## [2.46.7] - 2026-12-30

### Changed

- **Dungeon records.** 記録・魔法 lists folk spells five to a page, with 次へ / 最初へ like 強敵討伐録, so the balloon no longer grows with every spell you find. A dotted rule separates your level, gold and floor from the list.
- **One line per name.** A spell or enemy name too long for the balloon is shown in smaller type so it fits on one line. If it still does not fit, it ends in "…" and its full name appears when you hover over it.
- **Footer buttons.** In every secret grimoire screen, 次へ, 戻る and the other footer buttons sit 8px further below the text.

---

## [2.46.6] - 2026-12-30

### Changed

- **Frieren's winter colours.** All 43 winter frames share a palette with cooler silver highlights in her hair and clearer blue folds in her scarf. The uncompressed SVGs now total 5.29 MB, down from 10.41 MB. The regular outfit is unchanged.
- **Optional pixel alignment.** To try steadier eye details when Frieren dips her head in the winter idle animation, add `mpu_pixel_align=1` to the page's query string. This experiment is off by default.

### Fixed

- **Winter page turn.** The seam beside the top-right coat button used to narrow for one frame. It now stays two pixels wide through frames 11–13.

---

## [2.46.5] - 2026-12-26

### Fixed

- **Frieren's winter eyes at 100% zoom.** Chrome could show a thin grey line through the pupil on the right side of the screen. The fix covers 17 frames across the idle, reading, page-turn and wake-up animations. The winter SVG exporter now draws a matching strip of colour beneath the pupil to keep the gap from reappearing when the frames are rebuilt.

---

## [2.46.4] - 2026-12-19

### Fixed

- **Clearer sleeve and chest in Frieren's winter page turn.** The edge of her sleeve and the outline of her right elbow were touched up again in the middle of the page turn (frames 5-7 and 9-12), and the inner wall and top rim of the chest line up with the frames around them. In frames 6 and 7 the wood of the chest used to be drawn in the same colour as the edge of her sleeve, so the two ran together; the wood now has its own colour. The regular outfit is unchanged.

---

## [2.46.3] - 2026-12-18

### Fixed

- **Cleaner outlines in Frieren's winter page turn.** The turning hand, the edge of her sleeve and the chest behind her elbow were touched up by hand, so the outlines no longer break or flicker as she turns the page. The top-left corner of the chest she sits on is now the same in every winter pose (idle, reading, sleeping and waking), so it no longer shifts when one animation hands over to the next. The regular outfit is unchanged.

---

## [2.46.2] - 2026-12-17

### Changed

- **A new page turn for Frieren's winter outfit.** She now glances toward the page as she lifts it, turns it over and settles her hand back on the book, in 14 frames instead of 13. The book cover stays perfectly still the whole time, and the turn starts and ends on her usual reading pose, so it blends into her idle without a jump. The regular outfit is unchanged.

---

## [2.46.1] - 2026-12-16

### Fixed

- **Frieren's winter outfit now has her own face.** In 2.46.0 her face and ears were pinker than in her regular outfit, and her eyes were smaller. Every winter frame now uses the regular skin tone and the regular eyes: open, blinking, half-open and closed, including the head turns, page turns, sleep and waking up. The scarf, coat, hands and earrings are unchanged, and so is the regular outfit.

---

## [2.46.0] - 2026-12-16

### Frieren's Winter Outfit

- **A winter shell.** Frieren can now wear a scarf and a long white double-breasted coat. It is a complete shell in `ghost/Frieren/shell/Frieren-winter/`, with the same idle blink and head dip, page turn, sleep and wake-up as her regular outfit. To use it, point Frieren's Image (shell) URL in the character settings to `.../shell/Frieren-winter/`. Point it back to `.../shell/Frieren/` for the regular outfit.
- **She looks up from her book now and then.** In the winter outfit, Frieren turns her head from one side to the other and back to her book, every one to three minutes while nobody is talking to her. During ひと休み and 読書に集中 she alternates turning pages with this.
  - It never plays while she is asleep, while a reply is on its way, while the character is hidden or switching, or when the visitor's system asks for reduced motion.
  - Talking to her, opening chat, waking her or a page turn after she speaks stops it at once.
- The regular outfit is unchanged. It has no head-turn animation and keeps turning pages only.

### For Character Authors

- `assets.json` may provide an optional `read` sequence (`loop: false`). A shell without it works as before. A shell with it must give at least one frame, like the other sequences.

---

## [2.45.1] - 2026-12-14

### Fixed

- **The balloon stays closed after a chat during any reading activity.** Leaving chat while ひと休み or 読書に集中 was running brought the balloon back. Only the tea timer kept it closed. Every quiet activity now does.

### Documentation

- The user guide lists 迷宮探索 among the activities that keep Frieren from falling asleep.
- The ghost creation guide now covers `dungeon.json`, `titles.json`, `dungeon.style` in `grimoire.json` and the `{{admin_title_context}}` variable.

---

## [2.45.0] - 2026-12-13

> **Before updating:** finish any dungeon run you have open, and let the last one save. The dungeon's contents changed, so an administrator run started on 2.44.0 that is still open or still waiting to be saved cannot be settled after the update and is discarded. Progress already saved is not affected.

### Strong Enemies in the Dungeon

- **Eleven strong enemies (強敵).** Echoes of demons Frieren once met may now appear in a room, at most one random one per run. The screen shows your level and the level needed; choose 戦う or 回避する.
  - At or above the level, you win. Below it, Frieren calmly takes you back to the entrance: the run ends there, and everything confirmed so far is kept. There is no death and nothing is taken away.
  - 回避する gives nothing and the run goes on.
  - A win is recorded once the run ends, by 帰る or by reaching the end; the result screen says so.
- **A reason to return to B10F.** Once you have cleared the deepest room, something new waits in front of it on later Archive runs.
- **First-win rewards.** Each enemy gives a title (administrators only), and all but one teach a folk spell that cannot be found any other way: ten new spells in all. Later wins give the usual gold and experience.
- **強敵討伐録.** The dungeon's 記録を見る has a second tab with the enemies you have beaten and how often. The Adventurer Record admin page has the same list. Enemies you have not beaten stay ？？？. The page also groups the new titles and spells.
- **Nameless demons (無名の魔族)** join the ordinary rooms. They need no level, and attacking always works.
- **AI narration for wins and rescues.** With AI enabled, Frieren comments on both in her own words, within the same daily limits as before. The AI receives the enemy's name and background and the outcome, never levels or rewards. Avoiding an enemy always uses a fixed line.

### Titles

- Seventeen new titles, thirty-two in total: eleven for strong enemies, one for beating them all, and five for exploring.
- ミミックの宿敵 is renamed 宝箱に魅せられし者. If you had earned it, you keep it.

### Frieren

- **New gift: 金貨の袋**, a bag of gold coins. It is not a favorite, but she is always short of money. Whether it is a present or a loan follows from your message and the conversation.
- **New expression: `disgust`**, for onions and the like. The tag used to appear as text in the balloon when the AI wrote it.

### Changed

- The hidden menu is now called 秘密の魔導書 (Secret Grimoire) everywhere, replacing 封印の魔導書 (Sealed Grimoire).

### For character authors

- `dungeon.json` accepts an `elite_enemies` list, a `fixed_elite` node on a region's path, and `drop_sources` (`random`, `elite`, `landmark`) on folk spells. All are optional; without `drop_sources`, a spell drops at random as before.
- `titles.json` accepts two more conditions: `enemy_defeated` (with the enemy's ID as `key`) and `all_elites_defeated`.

### Internal

- Enemies are drawn from a random stream of their own, with a fixed number of values per run, in both JavaScript and PHP. The shared replay vectors were extended to cover them.
- New PHPUnit tests and Playground scenarios cover enemy draws, rescues, first wins, titles and narration.

## [2.44.0] - 2026-12-13

### Dungeon Exploration

- **迷宮探索 opens in the Sealed Grimoire.** A short walk through a dungeon, one room at a time inside the balloon. The character reacts to each room; there is no combat to lose and nothing to grind. Rewards are gold, experience, folk spells and keys. It comes from the character's `dungeon.json`; characters without one show it as unavailable. See [Dungeon Exploration](USER_GUIDE.md#dungeon-exploration).
- **Three areas, ten floors.**
  - 古びた遺跡 (B1F–B3F) is open from the start.
  - 霧の回廊 (B4F–B6F) needs the Corridor Pass from the B3F camp.
  - 大魔法使いの書庫 (B7F–B10F) needs the Archive Key from the B6F sealed door.

  Keys and first-clear rewards are given once; returning to a landmark plays a different line.
- **Rooms.**
  - Each run draws its rooms from a seed. A treasure chest always turns up within the first few rooms; 鑑定 20G gives an honest hint about mimics first.
  - Some actions appear only when you own the matching folk spell.
  - In the Archive, 書庫の番人 may ask a two-choice question about your own site (oldest post year, newest post month or post count), counting published posts without a password only. Dates follow the site's time zone.
  - On B10F, attacking the quiet guardian does nothing. After two tries the character hints at the peaceful answer, so the run can never get stuck.
- **No punishment.**
  - 帰る (also Esc and ×) ends a run and keeps everything already confirmed.
  - A warp trap sends you back to the entrance the same way.
  - While the character sleeps, the dungeon stays locked; if she falls asleep during a run, the only choice left is to end it.
- **AI narration with fixed costs.**
  - With AI enabled, the character's reaction to each room is written by the AI from facts the server replays itself, without tools or chat history. It never learns what a chest holds before it is opened.
  - Slow (over 8 seconds), failed or odd replies fall back to a fixed line with the same reward.
  - Limits: 3 narrated runs per visitor per day, 100 narration lines per day for the site, 2 requests at a time, all adjustable. Administrators are exempt from the per-visitor limit by default. Visitors are counted by a hashed IP address.

### Saved Progress, Titles and the Adventurer Record

- **Visitors** keep their progress in the browser's local storage. Nothing about a visitor's run is written to your database.
- **Administrators** keep theirs in their WordPress account, so it follows them between browsers.
  - The server replays every run before saving it, so the result cannot be edited in the browser.
  - A run in a second tab replaces the first.
  - A run that fails to save is kept in the browser and sent again later.
- **Titles** (administrators only): fifteen titles for dungeon progress and for the site itself. A site title is, for example, 十年の記憶 when the oldest public post is ten years old.
  - When a title is earned, the character says a fixed line written for it. You hear it on the run's result screen, or, if you missed it, in place of the grimoire's next opening line, which also skips that opening's AI call.
  - Several titles at once share one line.
  - The announcement counts as heard only after the line has finished typing.
  - Titles are never equipped for you.
- **The equipped title in chat.** When an administrator chats, the character knows their equipped title and may mention it now and then. Visitors' chats and the public diary never include it. With no title equipped, the character's instructions are exactly as before.
- **⚔️ 冒險者紀錄**, a new admin page (Settings → MP Ukagaka), shows:
  - a status card: level, gold, deepest floor, runs and the site's remaining narration;
  - the folk spells found, the titles (with a choice of which to equip) and the last ten runs;
  - the dungeon and narration settings;
  - a reset for your own record.

  The settings sidebar shows a small status card too.

### For character authors

- `dungeon.json` defines a character's areas, rooms, encounters, folk spells, landmarks and the Archive Keeper's question; `titles.json` defines titles, their conditions and their fixed award lines (`award_line`, with `comments.title_award_default` and `comments.title_award_more` as fallbacks). Both are optional.
- Put `{{admin_title_context}}` on a line of its own in `personality.md`. For an administrator wearing a title, it expands into a short block (the title, its description and how to mention it). Otherwise the whole line is removed.
- Frieren's `personality.md` and `prompts.json` gain notes and talk topics about more characters from the original story, including Aura's subordinates, Revolte and his subordinates, Genau, the Water Mirror Demon and Frieren's replica. Her system prompt is now about 80 lines longer; keep an eye on context length with local models.

### Fixes

- Opening the grimoire for the first time on a page no longer leaves an empty menu when AI is off, for visitors, or with characters other than Frieren.

### Internal

- New REST routes `/grimoire/dungeon/catalog`, `/grimoire/dungeon/state`, `/grimoire/dungeon/start`, `/grimoire/narrate`, `/grimoire/progress` and `/grimoire/titles/ack`.
- Runs are reproducible on both sides. The same seeded generator (mulberry32) runs in JavaScript and PHP, a fixed number of random values is used per room, and `catalog_hash` covers the catalog. Shared test vectors keep the two in step.
- Runs are signed with an HMAC `run_token`. Settling an administrator run checks the reset generation, deduplicates by run ID, then checks the active run and revision.
- New `MPU_Atomic_Lock` uses SQL compare-and-swap (`INSERT IGNORE`, conditional `UPDATE`/`DELETE`). The chat lock and the dungeon's progress, quota and concurrency locks now use it, replacing `add_option()`, which is not atomic.
- New PHPUnit tests and Playground scenarios cover replay, tokens, quotas, locks, official saves, the quiz, titles and their announcements.
- Screenshots moved to `screenshot/`. Changelog entries for 2.0.0–2.29.0 moved to [CHANGELOG_ARCHIVE.md](CHANGELOG_ARCHIVE.md).

---

## [2.43.0] - 2026-12-12

### Sealed Grimoire

- **A hidden menu inside the balloon.** Typing `/frieren` anywhere on the page outside a text field, or sending it from the chat input, unseals the Sealed Grimoire (封印の魔導書): a menu that opens inside the dialogue balloon. The command is handled in the browser and never reaches the AI or chat history. From then on the red orb on Frieren's staff opens and closes it; with other characters, or when the staff is not shown, a ▤ button appears in the dock instead. The unlock and the visitor's preferences are kept in the browser's local storage for the site; if storage is blocked, the grimoire lasts for the current page only. 封印し直す seals it again.
- **Summoned, not switched.** Opening removes the current balloon and fades the grimoire in over 0.4 s. Buttons that carry out an action (closing, playing a story, starting or stopping a timer, resealing) fade it out first; moving between pages and changing settings switch at once, and visitors who ask for reduced motion get no fades. Closing by hand (閉じる, ×, Esc or the orb) leaves no balloon behind, and Auto Talk resumes from there.
- **An opening line in the character's voice.** With AI enabled, `POST /grimoire/opening` writes one short line from the character's `grimoire.json`, without tools, chat history or site context; otherwise a fixed line is shown. While the character sleeps or naps, the line is "……" and no request is made, and 追憶紀行, 魔力感知 and 茶香読書 are locked.
- **追憶紀行 (Memories)** replays the character's handwritten stories on demand, four titles per page. Replaying does not use up a story's turn in Auto Talk or reset its cooldown, and a finished story returns to the same page of the list.
- **術式調整 (Spellcraft)** lets each visitor choose the balloon colour and typing speed for their own browser, with a live preview.
- **魔力感知 (Mana Sense)** reads the site's activity and the visitor's device in the character's voice. With Slimstat it reports visitors active in the last 30 minutes, visits in the last seven days and the most common country in those days; without Slimstat, published posts, approved comments and days since the last post. The device is described by three impressions (circuits, memory crystal, casting), each low, medium or high, worked out in the browser from the core count, device memory and page load time; the raw values never leave the browser. With AI enabled, `POST /grimoire/pulse/reading` re-reads the counts on the server and has the AI narrate them (session token, 6 requests per minute, no tools or history); otherwise, or when that request fails, a fixed reading is built from `GET /grimoire/pulse` (public, 12 per minute, `Cache-Control: no-store`). Only totals and one country name are returned. A failed count reads as unavailable rather than zero; an unreadable country leaves the other numbers in place.
- **茶香読書 (Tea & Read)** offers tea (3 minutes), a break (15) and focused reading (30). Tea counts down in its own thought bubble and keeps going after a reload in the same tab; a reload ends the reading timers. While an activity runs the character keeps quiet: Auto Talk, page-aware comments and greetings pause, and Frieren turns a page of her book every 15 to 20 seconds while reading. The staff orb pulses white while the grimoire is open or an activity runs, and glows gold when the tea is ready.
- **迷宮探索 (Dungeon)** is shown, disabled, for a later release.

### For character authors

- `grimoire.json` (format 2) gives a character its own voice in the grimoire: a `persona`, the `opening.scenes` pool, and the Mana Sense `pulse.style` and three-word `pulse.vocabulary`. The plugin adds the output rules and the data contract itself. Without the file, the fixed lines are used. See the Character Creation Guide.

### Internal

- New `MPU_REST_Grimoire` controller for the two Mana Sense routes; `/grimoire/opening` lives in `MPU_REST_Dialog`.
- New PHPUnit tests cover the grimoire file, the opening prompt, the Slimstat and site reports and the narration request. New Playground scenarios cover the chat handoff, story replay, the hourglass, quiet mode, the opening line, the fades and Mana Sense, plus a smoke test for the timers.
- The default language file now carries the grimoire strings (empty, so they fall back to the Japanese source).

---
## [2.42.2] - 2026-12-10

### Fixes

- **Chat stays yours once you open it.** Several lines that were already on their way could still land in the chat bubble after a visitor opened chat: a built-in line waiting for the old bubble to fade out, a security-event broadcast (both when the request returned and after its 600 ms fade), a page-aware reply or its built-in fallback (including the one after a rate-limit cooldown), and a first-visit greeting, its visitor lookup or its fallback. Each one now checks, right before it touches the bubble, whether chat has taken over, using the chat generation, so a callback from a chat that was opened and closed again is stopped as well. Lines the server has already generated are still written to history once, in the session that requested them, so the chat checksum stays in step.
- **Auto talk no longer stops after an admin return greeting hands over to a page-aware reply that fails.** Every way a page-aware reply ends now goes through one place that releases its locks and restarts auto talk, unless chat or another flow that restarts it itself is still holding the message box. Only one auto-talk timer is left running.
- **A first-visit greeting that was skipped before it was shown is tried again on the next visit.** Once it has started typing it counts as shown, even if chat opens before it finishes.
- **One bad tool no longer fails an OpenAI chat.** Before sending, JSON and streaming chat check each tool definition and skip only the ones whose shape is clearly wrong. If OpenAI still rejects a tool with `invalid_function_parameters` and names it as `tools[N].function.parameters`, that tool is removed and the request is sent once more, but only on the first turn and, when streaming, before any text or tool call has been sent. When the error does not name a tool, the original error is returned. Each skipped tool writes `[MP Ukagaka][openai-tools] skipped chat tool: …` with its index, name and a reason code, even without `WP_DEBUG`; the schema and the provider body are never logged. Gemini, Claude and Ollama are unchanged.

### Internal

- New smoke and Edge/Playground tests cover chat opening while each delayed line is pending, history written once, and a single auto-talk timer after chat closes. New PHPUnit tests use mocked OpenAI responses for the tool isolation and its retry limits.

---

## [2.42.1] - 2026-12-09

### Fixes

- **Administrators hear LLM lines again on WordPress 7.2.** WordPress 7.2 added the core ability `core/content-query`, whose `where` object has a property named `type`. The schema normalization read that property as the `type` keyword and replaced its whole definition with the string `"string"`, so OpenAI rejected every request that carried the tool. Only a logged-in administrator is offered every ability, so only they were affected: each auto-talk line failed and fell back to a built-in line. The schema walkers now treat `properties`, `patternProperties`, `definitions` and `$defs` as maps of names, and only collapse `type` when it is a list of JSON Schema type names. The Gemini cleanup no longer drops a property named `additionalProperties` either.
- **Automatic talk and touch reactions offer no tools.** `/nextmsg` and every touch, decoration, gift and feeding reaction run through the new `mpu_without_llm_tools()`. While it runs, `mpu_get_mcp_tools_for_llm()` returns an empty list before the `mpu_mcp_tools_for_llm` filter, so a filter at any priority cannot add tools back. One ability with a schema a provider rejects can no longer fail these lines, and they no longer pay for tool definitions they never use.

### Easier to diagnose

- **`/nextmsg` says where a line came from.** The reply's `source` is `llm`, `builtin` or `notice` (Ollama not running). When LLM mode is on but a built-in line is returned, `fallback_reason` is `llm_failed`, `duplicate`, `ollama_busy` or `ollama_unavailable`. A silent fallback is now visible in the browser's network panel.
- **Failed AI calls leave one log line without `WP_DEBUG`.** Each failure that `mpu_call_ai_api()` counts as an API error writes `[MP Ukagaka][provider-call] …` with the provider, the error code, the HTTP status and the provider's short error ids, for example `code=invalid_function_parameters`. Message text, prompts and API keys are never written. The id parsing is shared with the streaming error line, and every id must end at `\z`, so a value with a trailing newline cannot split the line.

### Internal

- New tests cover property names that look like schema keywords, tool suppression under a late filter, nesting and exceptions, and the new log line.

---

## [2.42.0] - 2026-12-07

### Security reactions

- **Bot and spam reactions no longer fill the opening lines.** Every auto-talk tick used to check for Turnstile, Akismet, Bot Blocker, bot, AI crawler and Visitor Pulse events first, each type had its own cooldown, and crawlers are almost always around, so a short visit often heard nothing else after the first line. Now each visit (per tab) starts with two ordinary lines; from the third tick on, each tick checks for an event with a 1 in 3 chance, and a visit hears at most one event.
- **One security reaction per 30 minutes, site-wide.** Turnstile, Akismet, Bot Blocker, bot and AI crawler reactions share a single slot, taken atomically before the reaction is generated. Once a reaction is spoken the slot is kept for 30 minutes; if generation fails it is given back. Two requests arriving together can no longer both speak. Visitor Pulse keeps its own 60-minute cooldown.
- **Turnstile blocks are kept for the admin.** A comment without a Turnstile response is also counted per hour for 30 days and shown on the Bot Blocker settings page, so the admin can still find it after a visitor has heard the reaction. The Bot Blocker log, Akismet and Slimstat records were already kept.

### Return greeting

- **The character greets the admin by how long they were away**, like a classic ukagaka reacting to the time since it was last started. A logged-in admin's front-end visits are recorded per account; after 1, 3, 7, 30 or 90 days away, the next LLM startup line uses that tier's stage direction from the ghost's `dynamics.json` (`greeting_return`). Under a day away, the opening is normal.
- Only one tab gets the greeting when several are opened at once, and it also works from another browser. It comes before the first-visit greeting and page-aware talk; auto talk and Story Talk wait until page-aware talk has taken over. A visit during sleep mode keeps the greeting for up to 12 hours, for the first opening after waking.
- Frieren has directions for every tier. The Character Creation Guide documents `greeting_return`.

### Internal

- CI uses `actions/checkout@v7` and `actions/setup-node@v7`, which run on Node.js 24 (v4 ran on the deprecated Node.js 20).
- The Story Talk browser scenarios compare story lines without the `mpu-story-line` span and expect the catalog's `step_pause`. Several of them had been passing without checking anything. The story test site now has a dialogue file for its second character.
- New tests cover the broadcast slot, the Turnstile record, return-greeting reservations, the opening order and the handoff to page-aware talk.

---

## [2.41.2] - 2026-12-01

### Security

- **Chat replies are escaped before Markdown is rendered.** A model reply that contained HTML, for example a `<img onerror=…>` it was tricked into repeating, could run script in the visitor's browser. The reply is now parsed first: inline code and links are set aside, the rest is escaped, and only then do bold and italics become tags. Links work only when they resolve to an `http:` or `https:` address; relative links resolve against the current page and must stay on the same site. The typewriter effect prints an HTML entity such as `&amp;` as one character instead of letter by letter. The `/debug_mcp` report, which the plugin builds itself, is flagged as HTML so its layout is unchanged.

### Ollama

- **`num_ctx` is sent on every chat path.** Streaming chat already sent the context size for thinking models (8192 with thinking, 4096 without); non-streaming chat and single-turn generation now send it too, so they no longer fall back to Ollama's smaller default and lose the start of the prompt.
- **Tool arguments are checked before a tool runs.** Arguments sent as a JSON string are decoded. Arguments that are not a JSON object (invalid JSON, a list, a scalar or an explicit `null`) no longer run the tool with its defaults; the model gets "Tool arguments must be a JSON object." back and can try again. The loop guard tells a malformed call apart from the corrected `{}` that follows it, and still stops a malformed call that repeats.

### Frieren

- **The gift picker is removed when you switch characters.** Its button, picker and document listeners used to stay behind after switching away from Frieren.
- **"Next line" turns the page again after chat.** Waking her from sleep with OK sets a flag that skips the next manual page turn. Opening or closing chat now clears it, and a wake animation that finishes after you have already left chat no longer sets it again.

### Bot Blocker

- **The rate limit is off by default.** `rate_limit_threshold` now defaults to 0 (disabled), because counting every front-end request could block ordinary visitors, including the site owner when logged out. The setting explains what is counted (front-end pages and REST requests from logged-out visitors; not the admin, admin-ajax, logged-in users, local IPs or known crawlers) and suggests 120 or more if you turn it on. A threshold you already saved is kept; to turn the limit off, set it to 0.

### Admin

- **An API key that can no longer be decrypted is flagged.** If `AUTH_KEY` in `wp-config.php` changed after a key was saved, the LLM settings page now says the key cannot be decrypted and asks you to enter it again, instead of showing "✓ 已設定".

### Page awareness

- The visitor-activity block added to the prompt is written entirely in Japanese ("## このセッションでの訪問者の行動（直近）"), including its time labels and closing note, instead of mixing in the site language.

### Internal

- New Node smoke tests cover Markdown escaping and links, the gift picker teardown, and the wake page-turn flag; they run in `verify` and in the Dist Parity workflow. PHPUnit covers Ollama tool arguments, the loop guard and `num_ctx`.

---

## [2.41.1] - 2026-11-25

### Story Talk

- **Story lines have their own color.** The default player wraps each story line in `<span class="mpu-story-line">`, shown in a new per-theme token `--mpu-internal-dialog-story-text`: a deeper, more saturated take on the theme's link hue (default `#14426e`, sapphire `#15437a`, crimson `#7a2230`, forest `#144d39`), each at least 4.5:1 against the dialog paper. Story text cannot contain `<`, `>` or `&`, so the wrapper is safe. Chat history still stores plain text, and the color goes away once the next normal line replaces the bubble.

### Frieren

- Her story lines are paced about 15% slower than in v2.41.0, so each line can be read before the next one: `step_pause` is 1200 ms + 65 ms per character, kept between 2.5 and 6.5 seconds (was 1000 ms + 55 ms, 2.0 to 5.5 seconds). Per-step `pause_ms` overrides, such as the 3 seconds after her flying kiss, are unchanged.

### Documentation

- The Character Creation Guide documents the story-line span and its color.

---

## [2.41.0] - 2026-11-21

### Story Talk

- **A story line can set its own pause.** A step in `stories.json` may set `pause_ms` (an integer from 0 to 10000) to replace the length-based pause after that line, for example to leave a beat for the listener to react after a short line. It is used as is, outside `min_ms`/`max_ms`; on the last step it is the pause before the story ends. Any other value drops that story only. The `/dialog` catalog now carries `pause_ms` on every step (`null` when unset). See the [Character Creation Guide](GHOST_CREATE_GUIDE.md#handwritten-stories-storiesjson).

### Frieren

- After "ちゅっ。……投げキッスだよ。どう？" she now waits 3 seconds for your reaction before going on.
- Her story lines are paced about 20% slower than in v2.40.1: `step_pause` is 1000 ms + 55 ms per character, kept between 2.0 and 5.5 seconds (was 800 ms + 45 ms, 1.2 to 4.5 seconds).

### Documentation

- The Character Creation Guide documents `pause_ms` and now says Frieren ships with six stories. The User Guide mentions that a story can give a line its own pause.

### Internal

- PHPUnit and Story Talk smoke tests cover `pause_ms` overrides, the `null` fallback and invalid values.

---

## [2.40.2] - 2026-11-21

### Fixes

- **Gifts no longer fail with "会話履歴の形式が正しくありません".** WordPress already removes the slashes from a request before the plugin reads it, but the plugin removed them a second time before reading the chat history. As soon as any line in the history contained a double quote `"` or a backslash `\`, the history could no longer be read, so every later gift failed. This could happen with any model, and with lines visitors type themselves.
- **Chat, page-aware talk and greetings keep their history in the same case.** Those requests hit the same problem but did not show an error: they dropped the whole history, so the character forgot the conversation from that line on. Auto Dialogue's list of recent lines, used to avoid repeats, was dropped the same way.
- **Backslashes and line breaks in history are kept as they are.** Before, `C:\path` became `C:path` and a line break could turn into the letter `n`.
- All history parameters are now read through one helper, `MPU_Chat_History_Service::decode_param()`. On the first request after updating, a history line that contains a backslash may log one checksum mismatch to `logs/checksum-mismatch.log`. Integrity checks run in audit mode, so the request is not blocked.

### Internal

- PHPUnit tests cover double quotes, paths, real and literal `\n`, already decoded arrays, and values that are not JSON arrays.

---

## [2.40.1] - 2026-11-21

### Frieren

- **A sixth story**: "花畑を出す魔法" (`flower_field_magic`), about the flower-field spell her master taught her, the one Serie called useless, and how it led her to Himmel's party.
- **Stories move along faster.** Frieren's `step_pause` is now 800 ms + 45 ms per character, kept between 1.2 and 4.5 seconds (was 1200 ms + 80 ms per character, 1.5 to 7 seconds). The next line follows about 40% sooner after the previous one finishes typing.

### Documentation

- The User Guide now says Frieren has six stories.

---

## [2.40.0] - 2026-11-21

### Story Talk

- **Characters can tell short handwritten stories.** A character's `stories.json` holds stories of two to five lines. Now and then an automatic Auto Dialogue tick starts a story instead of a single line, and its lines play one after another, each with its own expression and a pause sized to its length. Stories are shown as written, also when the LLM replaces built-in dialogue. The `/dialog` response carries the validated catalog as `stories` (`includes/personality/personality-stories.php`), and `js/ukagaka-story-talk.js` plays it.
- **Frieren tells five stories**: the clothes-melting potion, the Southern Hero, her "date" with Himmel, the magic-sealing ore, and a flying kiss learned from her master. About 1 in 20 automatic ticks starts one, with a 6-hour pause after each, and each story is told once per round on a browser.
- Opening chat, switching or hiding the character, hiding the balloon, turning Auto Dialogue off, a hidden tab and SPA navigation stop a story, and it does not resume. Clicks, touch zones and decorations do not interrupt it. Lines already told go into chat history as ordinary auto talk.
- There is no admin setting: `enabled` in `stories.json` is the switch. The format and its limits are in the [Character Creation Guide](GHOST_CREATE_GUIDE.md#handwritten-stories-storiesjson).
- The typewriter gives each run an id and an `onComplete` callback, and `mpuDisplayBuiltInMessage()` no longer mixes up its callback and speed arguments.

### Built-in lines

- **Random order no longer loops over the same few lines.** It only avoided saying the same line twice in a row, so A-B-A-B loops still happened. Random built-in lines now come from a shuffle bag: every line is said once per round, and a new round never starts with the line that ended the last one. Auto talk, the LLM fallback, the first line on load and the other built-in fallbacks share one bag. Sequential order is unchanged.

### Frieren

- New `good_mood` expression (floating music notes), usable as `[good_mood]` and in stories. Keywords: ご機嫌, 上機嫌, 心情好, 心情不錯.

### Documentation

- The User Guide describes Story Talk and the shuffle bag, and diary images (`diary_images/<category>/`) are documented.

### Internal

- Story Talk has PHPUnit loader tests, engine and integration smoke tests, and a WordPress Playground E2E suite (54 story checks and 50 regression checks). The shuffle bag has its own smoke test.

---

## [2.39.2] - 2026-11-12

### Waking the character

- **More than one face on waking.** `wake_reaction_emoji` in `sleep_mode.json` now accepts a list of filenames as well as a single one, and a random entry is shown each time (`mpu_get_wake_reaction_emoji()`). Invalid entries are skipped; a single filename works as before. Frieren now uses sleepy, upset, angry and what, since being woken is not always just sleepy.
- As before, this is the fallback: an expression found in the wake line itself (emotion tag or keyword) still comes first.

---

## [2.39.1] - 2026-11-12

### Waking the character

- **An expression appears with the first line after waking her.** Waking the character during deep sleep, oversleep or a nap never showed an expression: `generate_wake_reaction()` kept only the text of the AI's reply. It now also returns the expression found in the reply (an emotion tag first, then the keyword scorer, as for other dialogue), and the `wake-ghost` response carries it as `emoji`. The frontend shows it before typing the line.
- **New optional `sleep_mode.json` key `wake_reaction_emoji`** (for example `"sleepy.png"`). It is shown when the reply has no recognizable expression, and with the built-in fallback lines used when the AI reply is empty or fails. Characters without it behave as before. Frieren uses `sleepy.png`.
- **Frieren's wake lines vary more.** The details that set each wake prompt apart (dessert after a nap, a grimoire or magic, mistaking you for Fern) were optional, so the AI often left them out and the lines came out much the same. They are now part of each prompt, and prompts that quoted example lines in 『』 are written as directions instead, so the AI no longer repeats those lines.

### Internal

- A new test checks that `wake_reaction_emoji` names an existing emoji file and that the wake prompts contain no 『』 example lines.

---

## [2.39.0] - 2026-10-29

### Gemini models

- **Gemini 3 models work, and new installs default to Gemini 3.5 Flash-Lite.** A new API key cannot use `gemini-2.5-flash` any more ("no longer available to new users"), so the default for chat and the diary is now `gemini-3.5-flash-lite`. A site that never saved a Gemini model keeps `gemini-2.5-flash`, the model that was in effect before; a saved model is never changed.
- The LLM and diary pages list Gemini 3.5 Flash-Lite (recommended, fast), Gemini 3.8 Flash (higher quality) and Gemini 2.5 Flash / Pro (existing accounts only). The "Custom model…" placeholder is `gemini-3.6-flash`.
- **Request shape by model generation** (`mpu_build_gemini_generation_config()`): Gemini 3 and later models no longer get `temperature`, `topK` or `topP`, which they ignore with a deprecation warning. Non-Lite models get `thinkingConfig.thinkingLevel: "low"`, because the default `medium` made short replies and the connection test time out; Flash-Lite keeps its default. Gemini 2.5 and unrecognized models are sent the same parameters as before.
- **Tool calls on Gemini 3 return the call ID.** Each `functionResponse` now carries the `id` of the `functionCall` it answers, when the model sent one (`mpu_build_gemini_function_response_part()`).
- The connection test allows 1,024 output tokens and 60 seconds (was 30).
- Known limit: on Gemini 3, thinking tokens count toward `ai_max_tokens`.

### Claude models

- **Claude 5.5 models work, and new installs default to Claude Sonnet 5.5.** The LLM and diary pages list Claude Sonnet 5.5 (recommended), Claude Haiku 5.5 (fast, economical) and Claude Opus 5.5 (advanced). Sonnet 4.6, Haiku 4.5 and Opus 4.7 stay in the list, marked legacy; Claude Fable 5.1 can be entered as a custom model. A site that never saved a Claude model keeps `claude-sonnet-4-6`.
- **Temperature only where it is accepted** (`mpu_build_claude_generation_params()`). With `anthropic-version: 2023-06-01`, Opus 4.7 and later and every 5.x model reject `temperature` with a 400. It is now sent only to models on an exact-ID allowlist (Sonnet and Opus 4.6, Haiku 4.5 and the 4.5 family). Unknown models, including a custom 4.x ID that is not on the list, are sent no temperature.
- **Room for thinking on Claude 5.** Claude 5 models think by default, and thinking counts toward `max_tokens`. They now get `output_config.effort: "low"` and at least 1,024 `max_tokens`, so short replies such as auto talk no longer run out before any text. Claude 4.x requests get neither.
- The connection test allows 1,024 tokens and 60 seconds and reads the first text block, since a Claude 5 reply can begin with a thinking block.
- Streaming tool calls keep `thinking` (with its signature) and `redacted_thinking` blocks and send them back unchanged on the next turn.

### Tool calls

- **Tools called with no arguments work on Claude and Gemini.** Asking for something that runs a tool with no arguments, such as `/visitor-info` (the visitor pulse tool), failed on Claude with "不明なエラーが発生しました" on every model, Opus 4.7 included. The model's `{}` became an empty PHP array when decoded and went back to the API as `[]`, which Claude rejects for `tool_use.input` and Gemini for `functionCall.args`. `mpu_normalize_claude_assistant_content()` and `mpu_normalize_gemini_model_content()`, next to the existing Ollama fix, now send it back as `{}`. Tools still receive their arguments as an array.

### Plugin icon

- The update screens show Frieren instead of WordPress's default plug icon (`assets/icon-128x128.png`, `assets/icon-256x256.png`). The update checker reads the icon from the installed copy, so it first appears on the update screen after this version is installed.

### Internal

- New tests cover the Gemini and Claude request shapes (including two-round tool calls over simulated HTTP), the new and legacy model defaults, and the raw JSON sent back for no-argument tool calls.

---

## [2.38.3] - 2026-10-28

### OpenAI models

- **Admins are warned when the OpenAI model in use retires on 2027-01-14.** A site that runs a retiring model now shows a warning at the top of the admin screens. It names the model and links to the settings page where it is set. Main chat counts when the LLM provider is OpenAI, using the model that is actually in effect after defaults are merged, so a site that never saved a model and runs `gpt-4.1-mini-2025-04-14` is warned too. The diary counts only when it is enabled and its provider is OpenAI. When both are affected, they share one notice. The notice is shown only to users with `manage_options` and cannot be dismissed. The plugin never changes the model itself, so the notice goes away once another model is chosen and saved.
- The retiring models are matched by exact ID (`mpu_get_retiring_openai_models()`): `gpt-4o`, `gpt-4o-2024-08-06`, `gpt-4o-2024-11-20`, `gpt-4o-mini`, `gpt-4o-mini-2024-07-18`, `gpt-4.1`, `gpt-4.1-2025-04-14`, `gpt-4.1-mini` and `gpt-4.1-mini-2025-04-14`. A fine-tuned model (`ft:<base>:…`) counts only when its base is one of these. Prefixes are not matched, so `gpt-4.1-nano` or `gpt-4o-audio-preview` do not raise the notice.
- The placeholder of the "Custom model…" field on the LLM and diary pages is now `gpt-6-luna`. It was `gpt-4.1-2025-04-14`, itself a retiring model.

### Expressions

- **Padded and punctuated expression tags work while streaming.** The response normalizer has read supported tags written loosely, such as `[ laugh ]`, `[laugh.]`, `[laugh。]`, `[laugh…]` and `[ laugh 。]`, but the stream parser read only the strict `[laugh]`. A streamed reply therefore showed the tag as text and did not switch the expression, while the saved history had it removed. The stream parser now uses the normalizer's grammar for ASCII tags too, including a tag split across chunks (`[ lau` + `gh ]`).
- Loose forms are recognized only for the character's supported expressions. An unknown tag stays as text unless it is the strict `[name]` form (as in 2.38.0), so `[ smile ]`, `[ note ]` or `[version.]` are kept. A tag followed by `(` stays Markdown link text. Older forms such as `[表情: laugh]` are unchanged while streaming.
- While the character has supported tags, an unclosed `[gallery` or `[ note` is held until `]`, a character outside the tag grammar, or the end of the stream. The final text is the same.

### Security

- **Provider HTTP errors no longer write prompts or keys to the PHP error log.** On every HTTP 4xx/5xx from a provider, `mpu_stream_api_request()` logged the full request URL, the message contents (system prompt, admin profile, visitor text), tool-call arguments and up to 4 KB of the provider's reply, whether or not `WP_DEBUG` was on. Gemini's streaming URL carries the API key as `?key=…`, so a Gemini streaming error wrote the key to the log in plain text. The log now gets one line from `mpu_stream_http_error_log_line()`: the HTTP status, the endpoint (scheme, host, port and path only), the request and response sizes, and the provider's error type, code or status when they are short identifiers. Free-text error messages are not logged. The returned `WP_Error` and what visitors see are unchanged.
- If you used Gemini streaming and have PHP error logs from before this release, check them for `key=`; if the key appears, delete those logs and rotate the Gemini API key.

### Internal

- New GitHub Actions workflow (`php-ci.yml`) runs `php -l` and PHPUnit on PHP 7.4 and 8.5, and the PHPCS baseline check on 8.5. `tools/php/composer.json` pins `config.platform.php` to 7.4.33 so one lock installs on both.
- PHPCS tooling is updated past the high-severity advisories (PHP_CodeSniffer 3.13.6, WPCS 3.4.1, PHPCSUtils 1.2.3, PHPCSExtra 1.5.1). The baseline is regenerated; no sniff gained findings (43,573 → 42,323).
- New tests cover the error log line (against a local fake provider server), the loose ASCII tag contract fed whole and one character at a time, and the retirement notice.

---

## [2.38.2] - 2026-10-27

### Prompts

- **Visitors are no longer greeted by the admin's name.** With GPT-6 Luna, a spontaneous line could address an anonymous visitor by the admin's nickname, as in 「ホーリックス、また来たのか」. The admin profile was always in the system prompt, categories addressed to the admin were drawn for anyone, and the revisit flag (kept per browser, unrelated to WordPress login) raised `admin_comment`. Older models kept the admin's background apart from the current listener; GPT-6 Luna did not.
- **The admin's details reach the prompt only when the admin is listening.** A new helper, `mpu_is_admin_audience()`, checks for a logged-in user with `manage_options`. For anyone else, `{{admin_nickname}}` and `{{admin_name}}` render as `管理人`, `{{admin_birthday}}` renders empty, and neither the admin profile block nor the admin memories are added. The admin-birthday calendar event is dropped too, so the date stays out of the time context.
- **Admin-only categories.** `admin_comment` and `anniversary_admin_birthday` are drawn only for the admin. They are removed after the `mpu_prompt_categories` filter, so a filter cannot add them back. Revisit and frequent-visitor flags no longer raise `admin_comment` (in code and in Frieren's `weights.json`).
- **Stage direction for other listeners.** Spontaneous lines, greetings and chat tell the model that the listener is not the admin: do not treat the visitor as the admin or use the admin's name. Mentioning the admin in the third person is still fine.
- Three Frieren lines that addressed the admin from general categories are reworded (the blown kiss, asking someone to mediate with Fern, and the anime anniversary).
- Logged-in admins see no change.

### Internal

- New tests cover guest, non-admin and admin prompts, the category filter (including a filter that adds `admin_comment` back), revisit weights and the birthday calendar event.

---

## [2.38.1] - 2026-10-16

### Expressions

- **Fullwidth expression tags work while streaming.** The response normalizer has always read `【laugh】` and `［laugh］`, including padded or punctuated forms such as `【 laugh 。】`, but the stream parser only read ASCII `[ ]`. A supported fullwidth tag therefore stayed on screen during a streamed reply and never switched the expression, while the saved history had it removed. The stream parser now reads these tags the same way as the normalizer: a supported tag switches the expression and is removed from the text; an unknown one such as `【smile】` stays as text (only the strict ASCII `[name]` is dropped, as in 2.38.0); a following `(` does not turn a fullwidth tag into link text; and with nested brackets the innermost opener wins across both kinds (`【[laugh]】`, `[【laugh】]`). Ordinary bracketed text such as `【注意】` streams at once instead of waiting for its closing bracket.
- Supported ASCII tags written loosely (`[ laugh ]`, `[laugh.]`) are still recognized only by the normalizer, not while streaming.

### Documentation

- The screenshots in the README and the guides are replaced with a numbered set (`screenshot01.png`–`screenshot10.png`) showing the Traveler's Grimoire dialogue box and the current admin pages.

### Internal

- The allowed tag body is defined once in `mpu_normalize_inline_tag_body_regex()` and shared by the normalizer and the stream parser.
- 12 fullwidth cases are added to the parser/normalizer parity tests.

---

## [2.38.0] - 2026-10-15

### OpenAI models

- **GPT-6 Luna support.** OpenAI retires GPT-4o, GPT-4o mini, GPT-4.1 and GPT-4.1 mini on 2027-01-14. A new helper, `mpu_build_openai_generation_params()`, builds the token and sampling fields for every OpenAI request (streaming, text, chat and the connection test). `gpt-6-luna` gets `max_completion_tokens` and `reasoning_effort: "none"`, which Chat Completions requires before it accepts the MCP function tools; every other model keeps `max_tokens` and never receives `reasoning_effort`.
- **New installs default to `gpt-6-luna`.** A site that never saved an OpenAI model stays on `gpt-4.1-mini-2025-04-14` (`mpu_merge_option_defaults()`), so existing sites only switch when the owner chooses to.
- **Settings menus.** The LLM and diary pages list GPT-6 Luna first as the recommended model. The retiring models stay in the menu, labelled with their 2027-01-14 shutdown date, so a saved selection still shows as itself. The diary fallbacks use `gpt-6-luna`.
- **`gpt-5.6-luna` as a custom model.** It follows the same request rules as `gpt-6-luna` (it rejects `max_tokens`, and needs `reasoning_effort: "none"` with tools), so entering it under "Custom model…" now works instead of failing with HTTP 400. It is not listed in the menus.

### Expressions

- **Invented expression tags are hidden.** Some models end a reply with a tag the character does not have, such as `[smile]`, and it appeared in the message box. LLM replies (chat, streaming, greeting, page-aware lines, dialogue, touch reactions and Akismet event reactions) now drop an unknown tag only when it is written as a strict ASCII `[name]` in lowercase, its last `_`/`-` part is an English expression word and any earlier parts are modifiers such as `soft` or `shy`: `[smile]` and `[soft_smile]` go, while `[gallery]`, `[x]`, `[a-z]`, `[WordPress]`, `[TODO]`, `[happy_path]`, full-width `【smile】` and spaced or punctuated forms such as `[ smile ]` are kept. The character's own tags still switch the expression first. Built-in dialogue is unchanged.
- **The streamed text matches the saved history.** The stream parser now uses the same rules as the response normalizer for nested brackets (`A[[smile]]B`, `[x[laugh]]`) and for a tag followed by a markdown link (`[laugh](https://…)` stays link text and does not change the expression). Before, the screen and the history could differ in these cases, and the next turn sent the model text it never displayed.

### Prompts

- **Every AI path gets the full prompt variables.** The context and first-visit greeting paths built only 13 of the 22 template variables, and touch, decoration and gift reactions built none, so placeholders such as `{{site_name}}`, `{{time_context}}` or `{{active_plugins_list}}` rendered as empty there. All of them now share `mpu_build_system_prompt_variables()` in `personality-loader.php`. Built-in ghosts produce the same prompts as before.

### Reliability

- **The chat lock is released when user chat preparation throws.** `prepare_user_chat_args()` released the lock on its explicit error returns, but an exception after the lock was taken left it held until it expired (60 seconds by default), and the visitor's next message was refused as busy.

### Internal

- The chat endpoints resolve the character, language and time context in one helper (`resolve_chat_character_context()`) instead of two copies.
- New characterization tests pin the user-chat argument contract (rate limit, integrity modes, lock hand-off, history window), plus tests for the OpenAI request parameters, the option defaults, the prompt variables and the parser/normalizer agreement.

---

## [2.37.4] - 2026-10-13

### Multi-character sites

- **A retry of the next line stays with the character that started it.** When the dialogue store was not loaded yet, `mpu_nextmsg()` retried by calling itself a second later, and each retry captured the character that was on screen *then*. A retry scheduled before a switch could therefore type the "dialogue not loaded" notice or a line on the new character, or skip past her first line. `mpu_nextmsg(trigger, retry)` now takes an optional `{ generation, count }` that only the retry passes: the chain keeps the generation it started with and its own retry count. A retry for a previous character returns before `stopAutoTalk()` or `mpu_hidemsg()`, so it cannot close the new character's message box or reset her timer.
- The shared `mpuGetState().retry` counter is removed; nothing uses it any more.

### Tests

- New e2e `nextmsg-retry-stops-after-switch`: the old retry chain must neither type on the new character nor call `mpu_hidemsg` / `stopAutoTalk` after the switch.

---

## [2.37.3] - 2026-10-12

### Multi-character sites

- **A slower dialogue load can no longer overwrite the new character.** `loadExternalDialog()` used one request ID per file, so a pending load for the previous character was never cancelled; arriving late, it replaced the shared dialogue store and could speak its first line on the new character. Each load now carries a load token and the character generation; a superseded load changes neither the store nor the screen, a new load cancels the pending request, and its delayed first-line timer is cleared.
- **Autonomous AI lines stay with the character that was asked.** An `mpu_nextmsg()` line requested before a switch is written to history only (the server already counted it), whether it arrives before visual readiness, after it, or during the character animation. Rate-limit, error and built-in fallbacks for that request are not shown either; the request flag, queue and auto talk are released as before.
- **The built-in fallback checks the switch after its delay.** `mpu_nextmsg_fallback()` takes the generation of the request that called it and keeps it across its retries, so a switch inside its 400 ms wait no longer makes the new character speak. Its retry count now belongs to each call chain instead of shared state (`retry.fallbackMessage` was removed).
- **Rapid switching keeps the last choice.** Switches share one request ID and a token, so clicking two characters in a row no longer lets the slower response win.

### Dialogue API

- `msgall` in `/dialog` and `mpu_get_msg_arr()` is now the last index of the returned `msg`, counted after duplicates are dropped and dynamic lines expanded, instead of the source line count.

### Tests

- The e2e runner's `--only` accepts a comma-separated list of name prefixes.

---

## [2.37.2] - 2026-10-12

### Multi-character sites

- **AI chat answers as the character on screen.** The `/chat/*` endpoints used the admin's current character (`cur_ukagaka`) for the personality, so after a visitor switched characters the AI still replied as the admin's character. Requests now send `cur_num`; the server resolves the character from that parameter, then the visitor's switch cookie (`mpu_ukagaka_<COOKIEHASH>`), then `cur_ukagaka`, and accepts only configured characters (`mpu_resolve_request_ukagaka_num()`).
- **A pending reply stays off the character the visitor switched to.** `mpuChange()` bumps `window.mpuCharacterGeneration` on every successful switch. A chat reply (JSON or SSE), page-aware line or first-visit greeting that arrives after a switch, including a switch away and back mid-stream, is written to history (the server already counted it) but not shown. The page-context locks are released, the thinking placeholder is cleared, and a greeting that was not shown can run again on a later page load.
- Touch, decoration and gift reactions still use the admin's character, because `/init` builds their catalog from it.

### Expressions

- **Expression-tag prompt describes each expression.** A personality's `emoji-keywords.json` mapping may carry a `description`; the tag instruction lists described tags with their description, and its placement examples rotate daily through the supported tags instead of always showing the same few. Frieren's 31 expressions are described.
- **Keyword fallback no longer lets short words steal matches.** One-character and overly generic keywords (for example 氣, 累, 想, 愛, 金) were removed from Frieren's `emoji-keywords.json` and the default mappings, and the rarely seen expressions (dizzy, exhausted, scared, shy, sigh, smug_nod, speechless, stun, vomit) gained keywords. Keywords only apply to AI replies without a tag.
- **Built-in dialogue tags.** The same line with different expression tags is no longer deduplicated into one; the space a tag leaves before punctuation, including full-width `！？，。、；：…`, is closed; and expression auto-detection reads only `emojis/*.png`.
- Frieren's bundled dialogue gains expression tags on 24 lines, `[shy.png]` / `[smirk.png]` were corrected to `[shy]` / `[smirk]`, several typos were fixed, and `Frieren.txt` now matches `Frieren.json`.

---

## [2.37.1] - 2026-10-11

### Auto talk

- **Auto talk resumes after the first-visit greeting.** With LLM replace-dialogue on, `mpu_get_settings()` holds `startAutoTalk()` back until the startup reply, but the startup request is skipped while the greeting is in progress. `mpu_greet_first_visitor()` only restarted auto talk if its timer had been running when the greeting began, which in this mode it never was, so after greeting a first-time visitor the character stayed silent until the visitor clicked something. The greeting now resumes auto talk on every exit path (shown, built-in fallback, rate limit, error) whenever auto talk is enabled; `startAutoTalk()` still declines during chat mode, interaction dialogue and unawoken sleep.
- Sites without LLM replace-dialogue were not affected: there the timer is already running when the greeting starts.

---

## [2.37.0] - 2026-10-09

### Built-in dialogue expressions

- Built-in TXT and JSON dialogue can attach a personality-scoped expression with a tag such as `[laugh]`. Recognized metadata is removed from the displayed line and the aligned PNG expression is shown; unknown tags remain ordinary text.
- Character switching now reloads expression configuration for the selected character, and stale configuration or image requests cannot display the previous character's expression.
- The previous expression is cleared when the next line is swapped in, including untagged lines and built-in greeting, page-context, and chat-exit fallbacks.
- Built-in `/nextmsg` replies use their stored tag expression and no longer guess an expression from words in the reply. The dialogue list is consistently returned as an array, with an aligned `msg_emojis` array where applicable.

---

## [2.36.2] - 2026-10-08

### Message box (without an LLM)

- **No empty box on load.** With built-in dialogue only — a fresh install's default — the message box faded in empty under the initial think bubble and stayed empty for about two seconds before the first line. `processSettings()` called `startAutoTalk()`, which opened any hidden box while the initial placeholder was still up; with an LLM, `startAutoTalk()` waits for the startup reply, so only the built-in path showed it. The box now stays closed until the first line arrives and fades in with it, as it does with an LLM.
- **No flash on OK.** `mpu_nextmsg()` fades the box out over 600ms but swapped the text after 400ms, so the old box was still about a third visible when it emptied and the next line started typing; it then finished fading out and faded back in. The built-in path now waits for the fade-out to finish before the text changes.
- The LLM path of `mpu_nextmsg()` is unchanged.

### Internal

- The interaction e2e suite gains a site profile with `ai: "off"` that keeps a fresh install's defaults, and a `builtin-msgbox-fade-timing` scenario that records the box every frame on load and on OK. It fails against the 2.36.1 bundle on both counts.

---

## [2.36.1] - 2026-10-08

### Bot Protection

- **The IP blocklist is a summary, not a wall of addresses.** The page used to list every blocked IP as a chip with its own remove form, up to 500 of them. It now shows the count against the limit (`500 / 500`), with a note once each new block starts pushing out the oldest entry; a search box that filters as you type and says how many IPs match or that the IP is not listed; and the ten most recently blocked IPs. The full list, newest first, is still there inside a collapsed **Show all** section.
- Search ignores case, so `abcd` finds an IPv6 address stored as `ABCD`.
- All remove buttons share one form instead of one form per IP. The search box sits outside that form, so pressing Enter in it cannot remove an entry.
- The limit itself is unchanged: 500 entries, oldest dropped first. It is now the constant `MPU_BB_MAX_BANNED_IPS`, read by both the page and `mpu_bb_ban_ip()`. The stored list and the ban logic are untouched.

### Extend page

- **The documentation link works again.** It pointed at `tree/main/docs`, removed when the docs were consolidated, and now points at `tree/main/docs-en`.
- **The JS area describes what it does.** It said it lets you customise the character's response events and that the code goes into `<head>`; neither was true. It now says the code runs on every page after the plugin's own scripts, names the two events you can listen for (`mpuInitComplete` and `mpuVisualReady`), and warns that other plugin internals may change between versions.

### Documentation

- `USER_GUIDE.md` lists both events, when each fires and how to listen. `mpuInitComplete` is a jQuery event, so `addEventListener` does not see it; the example uses jQuery.
- The 2.x changelog note about "the init-complete event" now gives its name.

### Internal

- `tools/node/trace-pixel-svg.js`, which traces pixel-art PNGs into crisp-edged SVG, is kept as a standalone tool. Nothing in the build runs it.

---

## [2.36.0] - 2026-10-07

### Dialogue colour themes

- **The grimoire message box comes in four colours.** Settings → General → Style Settings → **Dialogue color theme** (`dialog_theme`) picks Traveler's Grimoire (`default`), Sapphire (`sapphire`), Crimson (`crimson`) or Forest (`forest`). A theme changes colours and images only; size, position, buttons and behaviour are the same in every theme. The settings page shows a screenshot of the selected theme beside the menu.
- **The theme is rendered server-side** as `data-mpu-dialog-theme` on `#mp_ukagaka`, so the page never flashes the default colours first, and only the selected theme's four images are downloaded. There is no change to the frontend JavaScript.
- **One allowlist** decides the value everywhere: `mpu_get_dialog_themes()`, `mpu_get_dialog_theme_slugs()`, `mpu_sanitize_dialog_theme()` and `mpu_get_dialog_theme()`. Old installs without the setting, and any unknown value, render as `default`.
- **The ▼ cursor's outline follows the theme.** It was hard-coded `#3d2d20`; it now has the class `mpu-dialog-ok-outline` and takes the theme's frame colour. The `fill` attribute stays as the `no_style` fallback.
- With **Use custom styles** on, the built-in stylesheet is not loaded, so the theme has no effect; the choice is kept for when custom styles are turned off.

### Default appearance

- **Links are darker in every theme, including the default**, so they keep at least 4.5:1 against the 82% parchment even over a black page. Default links go from `#335a72` to `#224961` (4.6:1 over black, 7.4:1 over white) and hover from `#6b4f2e` to `#5b401f`. Nothing else in the default theme changes.

### Internal

- The theme SVGs in `images/dialog-themes/<theme>/` are generated from `images/msgbox-*.svg` by `tools/node/build-dialog-themes.js` through an explicit palette table; do not edit them by hand. `test:dialog-themes` (part of `verify`) fails on stale output, any geometry change, an unmapped colour, unsafe SVG content, a theme pointing at another theme's images, or a missing preview.
- `npm --prefix tools/node run capture:dialog-themes` regenerates the settings-page previews in `images/dialog-themes/previews/`.
- New PHPUnit test `DialogThemeTest` (sanitizer, old installs, reset, general-page save, and keeping the theme when the AI page is saved) and a `dialog-theme-switch` e2e scenario.

---

## [2.35.1] - 2026-10-07

### Message box

- **The box is as wide as the old one again.** The old PNG box was 250px wide but only 241px of it was visible; the grimoire frame drew 247px plus its shadow, so it looked wider. It is now 244px (a 241px frame and the 3px shadow), and `left` moves from `-230px` to `-224px` so the right edge stays 10px clear of the character.
- **OK and Cancel are an RPG page cursor and a close mark.** The two plates on the bottom line stood out on the frame. OK (`#mpu_ok_btn`) is now a ▼ cursor across the bottom line that bobs like a game's "more text" cursor (it stays still under `prefers-reduced-motion`); Cancel (`#mpu_cancel_btn`) is a small × plate on the top line at the right, with the stream state label to its left. The cursor and the × share a centre line. IDs, classes, handlers and Tab order are unchanged; `.ukagaka-msgbox-border` is now `display: contents`.
- **The hexagram is centred in a one-line box.** It sat closer to the top than the bottom, which showed most on Frieren's sleep line. Its bottom offset now follows the one-line height, so the gaps above and below match.
- **English text is no longer justified.** Justification now applies only on Japanese and Chinese pages (`:lang(ja)`, `:lang(zh)`); in a box this narrow, justified English stretched the gaps between words.

### Documentation

- The 2.35.0 entry quoted contrast figures from an earlier palette; it now gives the shipped values (body text 8.2:1, state labels 5.6–6.5:1).

---

## [2.35.0] - 2026-10-06

### The "Traveler's Grimoire" message box

- **The message box is redrawn as a parchment pixel-art frame** that matches the SVG characters, for every character (there is no theme switch). The frame is a 9-slice `border-image` (`images/msgbox-frame.svg`) with stepped corners, a brass band, a light inner line and a 3px hard shadow; the parchment is the element's own background at 82% opacity, with a brass sparkle in two corners. The box sits 10px further from the character (`left: -230px`, was `-220px`) and 15px higher (`translateY(calc(-50% - 15px))`).
- **A name plate on the frame's top line** (`.mpu-dialog-name`) shows the character's display name, escaped in PHP and updated by `mpuChange()`; it is hidden when the name is empty.
- **OK and Cancel are two plates on the frame's bottom line**, made from the name plate's 9-slice (`images/msgbox-nameplate.svg`) and out of the flow, so the box has no button row: Cancel 20px from the left, OK 20px from the right, where a game controller puts confirm. The ids, classes and handlers (including the gift picker's capture on `#mpu_ok_btn`) are unchanged; the markup order is now Cancel, OK, so Tab follows the screen. The icons are inline pixel SVGs with `aria-label`s, and the new label `次へ` is translated (en: Next, zh_TW: 下一則). Hover turns the icon brass, and the focus outline is brass.
- **The stream state label sits on the frame's top line at the right**, mirroring the name plate. Before, it sat inside the top right of the text area and covered the first line while thinking or streaming. `data-mpu-stream-state` also tints a thin line inside the frame.
- **A hexagram magic circle turns in the bottom-right corner**, once every 30s while the box is shown (`#ukagaka_msgbox::before`); it stops under `prefers-reduced-motion`. It is a native 31px pixel-art SVG in the frame's light inner line colour, `#c9aa7c`, so text stays readable over it.
- **Message text is justified.** CJK lines break between any two characters, so a ragged right edge left up to one character of extra space there (12px left, about 18px right); both margins are 12px now. The last line stays left-aligned.
- **The chat input, gift button and picker, scrollbar and state label** use the same square, hard-shadow style. Body text contrast is 8.2:1, labels 5.6–6.5:1.
- **Removed images**: `msgbox_top.png`, `msgbox_bg.png`, `msgbox_bottom.png`, `ok_hover.png` and `cancel_hover.png`. The preload list now names the new SVGs.

If your theme restyles the message box, check it against the new structure in `CANVAS_CUSTOMIZATION.md`: the old PNG backgrounds are gone, the header holds the name plate, and the footer is positioned on the frame line. Sites using `no_style` see the new markup unstyled; the icons keep a 12px size from their `width`/`height`.

### Frieren

- **The right tuft's outer edge is whole again.** The earlier approved hair touch-ups bit a corner off its top and left the edge one or two pixels thinner than the source drawing; the edge comes from the source again.
- **A loose speck outside the left tuft is gone.**
- **The left shoulder has the same ochre trim as the right one.** The white cape ran straight into the dark outline there, with stray grey pixels by the clasp. In the page-turning frames, where she leans, the trim follows the lean.

### Internal

- `tools/frieren-svg/recipes.py` makes the three fixes part of the master build (`_restore_right_tuft_edge`, `_mirror_left_shoulder`, `_trim_left_shoulder`; `_clean_chest_edge_noise` is renamed `_clean_edge_noise`), so a rebuild keeps them. All 38 body SVGs were rebuilt; the changes stay inside those three areas.
- Dialog custom properties are `--mpu-internal-dialog-*`, including `--mpu-internal-dialog-glow` for the magic circle.

---

## [2.34.1] - 2026-10-05

### User-created characters

- **A character whose name contains "Frieren" or "フリーレン" no longer turns into a blank Frieren.** `mpuCanvasManager.isFrieren()` also matched the display name, so such a character entered the Frieren runtime, which needs `assets.json` and her SVG sequences, and drew nothing. Only the built-in `default_1` key selects that runtime now. A `default_1` whose shell URL was changed to other images still enters it, as before 2.34.0.
- **Shell images that share a name in different raster formats are separate frames again.** 2.34.0 listed one file per name, so `frame1.png` and `frame1.webp` became one frame. Only an SVG replaces files with its name; raster files are listed one by one, in natural order, as before 2.34.0.

### Cleanup

- **Seven unused images were removed**: `images/menu.png`, `menu-hover.png`, `top.png`, `hide.png` and `change.png` (the dock buttons have been drawn by CSS since 2.33.0), and `images/think-bubble.png` and `think-tail.png` (SVG since 2.33.1).

### Documentation

- `GHOST_CREATE_GUIDE.md` states the same-name rule, and `CANVAS_CUSTOMIZATION.md` documents `isFrieren(num)`.

### Internal

- `ShellImageListTest` gains tests for same-name raster files, SVG replacing every same-name raster, and natural order across formats. The Frieren smoke test gains renderer selection by key and name. Each fails without its fix.

---

## [2.34.0] - 2026-10-05

### Frieren in SVG

- **Every Frieren image is now SVG.** The 38 body frames (idle 12, sleep 10, book flip 11, wake 5) were redrawn as pixel-art SVG on one shared 208×328 grid, and the six decorations were converted too; the suitcase was redrawn after a reference case and then hand-tuned. The PNG/APNG shell images and the raster decorations are removed. The PNG version stays available on the `archive/png-shell` branch.
- **`shell/Frieren/assets.json` describes her animations.** It lists each sequence's frames, per-frame `duration_ms`, whether it loops, and the on-page layout. The runtime validates the whole file before using it; a malformed or missing manifest is logged and the character is not drawn.
- **One renderer for every sequence.** Idle, sleep, book flip and wake all change frames in the same body `<img>`, which removes the frame ghosting the old canvas path left behind. A sequence with a missing frame is not played rather than played with a gap. The first frame of idle or sleep shows as soon as it loads; the loop starts once the whole sequence is ready.
- **The display was widened by 6.6%** so the SVG character matches the old PNG character's width. Decorations, touch zones and emoji positions still use the original 134×249 character box.

### Touches and decorations

- **Touches only count on Frieren's opaque pixels.** The SVG frame is larger than her body (margins and a drop shadow), so a decoration behind that transparent margin is clickable again, and the cursor shows it.
- **Decorations behind her no longer take clicks where she is opaque.** The click and the pointer cursor go to the character there.

### Switching characters

- **A character switch cancels Frieren's unfinished loads.** A shared `mpuCanvasManager.loadGeneration` changes on every switch. Manifest, frame, sequence, wake, book flip, retry and decoration callbacks from the previous Frieren are dropped, and so are the generic single- and multi-image loaders, so a late load can no longer lay out, flag or add elements to the next character, or continue the old dialogue. The `assets.json` request is aborted on cleanup.
- **Frieren's touch, cursor and decoration-click handlers are removed on switch** and are no longer bound twice on re-entry. Before, they kept applying Frieren's touch zones to the next character. Cleanup also releases decoded frames and hit-test canvases.
- **A failed `assets.json` no longer leaves a 100 ms retry running.** The speaking trigger waited for a load flag that a failed manifest never set.

### Core

- **Shell folders may contain SVG.** `mpu_list_shell_images()` lists `.svg` with the raster formats, in natural order, and when one name exists in several formats it is listed once, as the SVG. ZIP upload still rejects `.svg` on purpose; SVG is for shells shipped with the plugin or placed on the server by an administrator. The ghost guide says so.
- **`mpuGetCharacterRect()`** returns the character box inside a larger character element (`data-mpu-body-box`), and the emoji managers use it.

### Internal

- **`build.js` no longer stamps the build time**, so the bundles are reproducible. A new `Dist Parity` workflow runs the Frieren smoke test, rebuilds, and fails when `js/dist` or `ghost/Frieren/dist` is stale. `release.yml` zips the tag as committed, so this check keeps the shipped bundles in step with the source.
- **New `test-frieren-shell-smoke.js`** covers manifest validation, SVG safety, sequence timing, missing frames, a failed manifest, and the character-switch cases above; each lifecycle case fails without its fix. `ShellImageListTest` covers SVG preference and ordering. Both are part of `verify`.
- **`tools/frieren-svg/`** holds the scripts and references that build the SVG frames. It is export-ignored and not in the release ZIP.

---
## [2.33.3] - 2026-10-02

### Chat status badge

- **Closing chat no longer leaves a status badge over auto talk.** The thinking / error / timeout / busy badge sits on `#ukagaka_msgbox`, and no CSS rule limits it to chat mode, so a badge left by the last chat turn stayed on screen after chat closed, over the auto-talk lines that followed. `mpu_toggleChatMode()` now removes the badge and `data-mpu-stream-state` on every open and close.
- **A new message no longer shows the previous error beside its own waiting line.** The old badge was only replaced when the first SSE event arrived. `mpu_sendUserMessage()` now clears it as soon as input passes the empty / busy guard, which also covers local commands such as `/help`; a rejected send leaves the current badge alone.
- **A request abandoned by closing chat no longer redraws "timeout" when its watchdog fires.** The 45-second watchdog wrote the badge before checking whether its chat view was still current, so it reappeared for a moment until the failure handler removed it again. It now skips the badge for a stale view and still marks the timeout and aborts the request.
- **Why not a state store.** A proposal to route every interaction's activity through a new front-end store was reviewed and dropped: the input lock (`mpuChatRequesting`), the per-request `streamFinalized` flag and the `mpuChatGeneration` check already keep two requests from competing for the badge. The two symptoms above were fixed where they occur. The decision is recorded in `plan/Activity_State_And_Declarative_Animation_Plan.md`.

### Chat commands

- **`/help` lists `/reset` and `/clear` under the administrator section.** They only clear history for users with `manage_options`; for anyone else the message goes to the model and the character refuses, but `/help` had shown both commands to everyone.

### Documentation

- **`docs-en/` was checked against the code and corrected throughout.** Every route, function signature, setting key, hook, constant, file path and admin label was compared with the source. The fixes that mattered most:
  - The ghost guide told authors to put images in `shell/{ID}/{ID}.png`. A ZIP install points at `ghost/{id}/shell/` and only reads that folder, so following it produced a character with no images. Images now go directly in `shell/`, and file names carry no meaning to the core.
  - `RELEASING.md` said pushing the tag ships the release; `release.yml` runs on a published GitHub Release, so a step for `gh release create` was added.
  - The API reference described bare SSE event names; the stream wraps every event in the session envelope (`stream.delta`, `stream.done`, `nonce.refresh`, ...). The hook list grew from 4 to the 17 that exist.
  - The developer guide's settings structure used the pre-`llm_*` keys and old defaults; it is rebuilt from `mpu_default_opt()` and the save handlers, with the legacy-key migration explained.
  - The user guide placed ZIP upload, the chat toggle and the System Prompt field on the wrong pages, and said chat history is lost on reload (it is kept in local storage).
- **`README.md` and `readme.txt`** install from the release asset, name the right settings pages and default models, and list the features added since the 2.2x series.

### License

- **The plugin header and `readme.txt` declare GPLv2 or later** through WordPress's `License` / `License URI` fields. The header had no license; `README.md` said GPLv2 while the Japanese and Chinese READMEs said GPLv2 or later.

### Internal

- **The end-to-end stream cleanup check was not checking the placeholder.** It queried `data-mpu-system-placeholder`, which nothing sets; the marker is `data-mpu-placeholder="system"`. It now uses the real attribute and asserts that no marker is left after a stream ends.
- **Three new e2e scenarios** (`sse-badge-chat-toggle`, `sse-badge-new-input`, `sse-badge-closed-watchdog`) fail without the badge fix and pass with it. All 34 scenarios pass.
- **The project page** (<https://horlicks-p.github.io/mp-ukagaka/>) was refreshed separately on the `gh-pages` branch.

---
## [2.33.2] - 2026-10-02

### Chat handoff

- **An auto-talk reply that was already in flight when chat opened no longer lands in the chat box.** It used to render over the chat welcome text. Chat mode is now checked when the reply arrives, both after the request returns and after visual readiness, and in the fallback line. The reply is still recorded in history as `auto_talk` — she did say it, and the chat context needs it — but it is not shown. The request flag is released on this path, so later auto ticks are not skipped. The recording code moves into `mpu_recordLlmAutoTalk()` so both paths share it.
- **A chat reply that arrives after chat was closed, or closed and reopened, is stored but not shown.** Before, it was shown on the new screen (JSON and SSE) or kept silently (SSE only), while the JSON close path dropped it. Dropping it was the worse half: the server had already counted that turn in the checksum, so the next turn failed under block mode. `mpuChatGeneration` increments on every chat toggle and each request remembers the generation it was sent in; a stale SSE reply skips every screen update (deltas, state badge, think bubble, emotion, animation).
- **The late reply goes right after the user turn it answers.** `mpu_insertChatReply()` places it there instead of pushing past exit lines or gifts, and `mpu_removeChatHistoryEntry()` rolls back a failed user turn by reference instead of assuming it is last. Reopening chat reloads history from storage, so both fall back to matching entries by content.
- **Closing chat twice inside the 5-second exit delay says one exit line, not two.** The exit timer was guarded only by "chat is not active", so close → reopen → close left two timers that both passed: two exit lines, and the block lifted 3.8 s after the final close. The timer now remembers the chat generation and does nothing if chat was toggled since.
- **Reopening chat inside those 5 seconds and staying no longer leaves the OK button and gifts blocked.** The exit timer skipped its work because chat was open, and nothing else released the block until the next close. This predates the generation check above.
- **Closing chat during a slow gift reaction no longer lifts the gift's block.** Cancel leaves chat regardless of blocking, and the exit flow then released the block the gift was still holding — on reopen, or 5 s later — so OK could send a chat turn on top of the gift.

### Auto talk

- **Auto talk no longer goes quiet after page-aware context interrupts it.** When page-aware context started while an auto-talk request was waiting on the provider, the reply returned early without clearing `ollamaRequesting`, and every later tick was skipped as "LLM busy" until a reload or SPA navigation. This matches the reported "auto talk takes a long time to come back". The early return now releases the flag and processes the queue; the preempted line is still neither shown nor recorded.
- **Opening chat during an auto-talk fade keeps the chat box visible.** An auto tick fades the message box out over 600 ms before its request. Chat opened inside that window saw the box as still visible, skipped showing it, and the fade then hid the chat, cancel button included. Entering chat now finishes any running message-box animation first.
- **The OK and cancel buttons respect a touch/decoration dialog again.** They checked `mpuCanvasManager.decorationChatInProgress`, a property that object never has, so their guard never ran and only `messageBlocking` happened to stop them. `startAutoTalk`, `mpu_nextmsg` and both buttons now share `mpuIsInteractionDialogActive()`, which reads the ghost manager that owns the flag.

### Errors

- **Visitors no longer see raw provider or cURL errors in streamed chat.** `/chat/user-stream` sent the provider's `WP_Error` text as the SSE `error` event, so strings like `cURL Error (18): transfer closed ...` reached the screen. Stream errors now return the same generic message as the synchronous `/chat/user` path; the original text goes to `mpu_log_error()`.
- **Errors a provider emits mid-stream are replaced too.** Gemini, Claude, and Ollama's tool-loop guard send their own `error` event with the raw message before returning `WP_Error`, and the browser stops at the first error, so the generic closing message never showed. Error events are now rewritten as they are forwarded (`public_stream_event_data()`), and the closing error is not sent again when the provider already sent one, so the log gets one entry.

### Thought bubble

- **The bubble's border is half a pixel thicker.** A one-line change to `images/think-bubble.svg`.

### Internal

- **Message blocking is tracked by owner instead of one boolean.** Every flow that blocked messages set and cleared the same flag, so each release had to guess whether another flow still held it — the source of the early-release bugs above. `mpuAcquireMessageBlock(owner)` / `mpuReleaseMessageBlock(owner)` keep a set; `mpuMessageBlocking` is true while any owner remains, and `MPU_STATE.llm.messageBlockOwners` exposes a snapshot. Owners: `chat-exit`, `page-context`, `rate-limit-next-message`, `rate-limit-greeting`, `frieren-interaction`, `frieren-gift`. `mpuSetMessageBlocking()` stays as a compatible setter under a `legacy` owner. The exit timer releases only its own owner and skips the exit line while any other remains.
- **New end-to-end interaction suite** in `tools/e2e/`: boots a disposable WordPress Playground (SQLite) with the checkout mounted, points the plugin at a scripted fake Ollama, and drives the real bundle in Edge. 31 scenarios, all passing; each fix above has a scenario that fails without it. Run with `npm --prefix tools/node run test:interaction`; it is not part of `verify`. `@wp-playground/cli` is pinned to 3.1.40 because newer releases fail on Node 24.13.
- **`test-chat-history-order-smoke.js`** unit-tests `mpu_insertChatReply()` and `mpu_removeChatHistoryEntry()` in `vm` and is part of `verify`.
- **Two new debug log keys**: `nextMessageLlmResponseRecordedDuringChat` and `chatStaleReplyRecorded`, translated in all `.po` files.
- **Design notes** in `plan/Interaction_Handoff_Table.md` (flag writers, timer and request ownership, handoff rules) and `plan/Interaction_Reliability_And_Response_Quality_Plan.md`.

---
## [2.33.1] - 2026-09-10

### Sleep

- **Waking her no longer leaves her silent for the rest of the visit.** `startAutoTalk()` returns without arming a timer while `mpu_isUnawokenSleepMode()` is true, and the only other place that arms it is `mpu_nextmsg`, which `handleWakeThenOkAction` deliberately skips once a wake reaction has been shown. The chain therefore ended on the wake line, and nothing else was said until the visitor clicked OK a second time. The timer is now restarted directly at that point.
- **Calling `mpu_nextmsg` there instead would have been worse, which is why it is not what changed.** `mpu_typewriter` clears the running typewriter before it starts, and `mpu_nextmsg` guards only on `mpuMessageBlocking`, which this path never sets — so the generated wake line would have been overwritten mid-type and thrown away. Restarting the timer leaves the line on screen and lets the next one arrive on the usual sleep-adjusted interval.
- **A ghost with no wake-up images is unaffected.** That path takes the other branch, where `sleepModeAwoken` is never set, so the new call is inert for it. Frieren ships with wake frames and takes the branch that was broken.
- No new log key. `startAutoTalk` already logs `autoTalkTimerSet` with the interval it picked, so the effect is visible in the console without threading a new msgid through the PHP i18n registry and four `.po` files.

### Thought bubble

- **The bubble and its tail are pixel SVGs instead of PNGs.** `think-bubble.png` (136×40, 4,562 bytes) and `think-tail.png` (19×17, 3,619 bytes) become `think-bubble.svg` (378 bytes) and `think-tail.svg` (298 bytes) at identical dimensions — 8,181 bytes of artwork down to 676. Both carry `shape-rendering="crispEdges"`, so the pixel-art edges stay hard at any zoom or pixel density rather than resampling into a blur.
- **The 9-slice geometry is untouched.** `border-width: 5px 14px 7px 13px` and `border-image-slice: 5 14 7 13 fill` are the same numbers against the same 136×40 canvas, so the bubble stretches exactly as before. The drawing is two stacked paths — a black outline under a white body — inside a single `opacity: 0.75` group, which is what the old bitmap baked into its pixels.
- **The PNGs are kept on purpose.** They are still tracked, in case a theme override still points at them.

### Internal

- **`CLAUDE.md` is down from 22,384 characters to 8,347.** Roughly two thirds of it was reconstructible from the repo: the directory tree, the eleven-step module load list, the JS module inventory, the version history table, and a per-file index of `docs-en/`. The repo is CodeGraph-indexed and the load-order section already named `mpu_load_modules()` as the source of truth.
- **One line in it was wrong, not merely stale.** "There is no automated test suite" sat above `tests/phpunit.xml.dist` and 19 test files. It now gives the runner invocation, verified by running it from the repo root: 123 tests, 1,067 assertions, green.
- **The release workflow moved to `docs-en/RELEASING.md`** with a pointer left in `CLAUDE.md` and a row added to the `docs-en/README.md` table. It is procedure needed a few times a year and does not belong in a file loaded on every session.

---
## [2.33.0] - 2026-09-09

### Dock menu

- **The three buttons under the character are inline SVG instead of five PNGs.** The dock was `menu.png` as a background sprite for the idle row, with `top.png` / `hide.png` / `change.png` swapped in as hover backgrounds. Each button now carries one `<svg>` from `mpu_get_dock_icon_svg()`, and the idle and hover states are custom properties — `--mpu-internal-dock-ring`, `-disc`, `-glyph`, `-halo`, `-shadow` and `-shift` — so a single drawing covers both. The buttons are crisp at any pixel density, and the dock stops issuing five image requests.
- **The artwork was traced from the bitmaps rather than redrawn by eye.** Each glyph was recovered from the source pixels — the 45-degree triangle, the door frame with an arrow leaving through its right edge, the screwdriver crossed with a combination spanner. Every radius and stroke width comes from the half-width of the corresponding band in the source's radial alpha profile: the heavy ring at `r=12.0..16.7`, the outer at `r=18.75..21.05`. Rendered at 1:1 and diffed against the PNGs, the six icons sit 353 differing pixels from the originals at a mean channel error of 7.74, with idle (2.3–3.6%) level with hover (1.4–3.5%).
- **The colours are the source bitmap's own RGBA, so the drawing matches on any page background.** The rings are `rgb(250 250 250 / 65%)` — the value measured off `menu.png` — which composites to `#FCFCFC` on white and `#AEAEAE` on `#222`, matching the original in both. They stay translucent on purpose: an opaque grey reads on a white page but inverts the original's light-ring/dark-disc order once the page behind it is dark, since a ring and disc sharing one base colour and differing only in alpha track the background at different rates.
- **The faint dark halo the bitmap baked between the two rings is drawn explicitly.** The near-white rings are legible only because of it, and vector strokes have none, so it is a `--mpu-internal-dock-halo` stroke that the hover rule clears — the three hover bitmaps measure a fully transparent gap.
- **`menu.png`'s shadow and its 1px offset are reproduced, and only on idle.** The bitmap casts a one-sided shadow: the darkening sits at 178°, essentially straight left with no vertical drop, 218 on the left flank against 254–255 on the right. Its circles are also centred at `(23.5, 23.0)` while `top.png` / `hide.png` / `change.png` sit at `(22.5, 22.5)` — the two source sets disagree by a pixel, and one drawing cannot hold both centres. The geometry keeps 22.5, correct for hover, and idle makes up the difference with a `transform`; both the shadow and the shift are custom properties the hover rule already clears. Using the PNGs this pixel showed up as a twitch on hover, which sharing one drawing removes.
- **Button labels are readable by assistive technology.** They were three anchors whose text was hidden with `color: transparent` and `font-size: 0`. The labels now sit in `.mpu-sr-only` spans and the SVG is `aria-hidden`. The strings themselves are unchanged, so no translation is invalidated.
- **The layout is deliberately untouched.** The `ul`'s 64px offset and 19px gap read as arbitrary against three buttons, but they are calibrated for the four that exist at runtime — `ukagaka-features.js` unconditionally appends `#toggleAutoTalk` — and that is what puts the visible icons on the sprite circles, at 38.5/102.5/166.5. The values are kept exactly; only `padding-left` becomes `padding-inline-start`, which is safe now that each button owns its icon instead of being aligned against one fixed-orientation bitmap.

### Internal

- **`mpu_setDockLabel()` replaces four `.html()` calls on `#remove`.** `mpu_showrobot()`, `mpu_hiderobot()` and the boot-time state restore retitled the button by replacing its entire contents, which would have discarded the icon now inside it. The helper updates only the label span, falling back to `.text()` when no span is present.
- **The dock anchor keeps hiding stray text.** `#toggleAutoTalk` is appended as a bare `<a>` with no icon whose label is written with `.text()`, so `color: transparent` / `font-size: 0` / `overflow: hidden` stay on the anchor; `.mpu-sr-only` restores a real font size for the labels that need one.
- **`images/menu.png`, `menu-hover.png`, `top.png`, `hide.png` and `change.png` are now unreferenced but are kept on purpose**, in case a theme override still points at them.

---
## [2.32.3] - 2026-09-07

### Gift & feeding reactions

- **The reaction candidates are short mood cues again.** They had turned into decision trees — "if the conversation was about food or hunger prioritize that, otherwise a one-bite remark or a mention of eating later" asks the model to test a condition and pick a branch before it says anything, which is the failure this work started from. v2.32.0 removed one such adjudication from `items.json` and then rebuilt it in `prompts.json` through the rule that every conditional candidate must carry its own fallback. That rule is withdrawn. The cues now give mood and leave the rest to context: whether she has eaten, whether to discuss taste or appearance, whether to read the book now or later are all resolved from the item and the conversation, which the reaction can now see.
- **Pools grew rather than shrank**, since variety has to come from mood alone: `give_food` 4→12, `give_gift` 4→10, `give_favorite` 4→8. The new cues add axes the old pool lacked — a pause before answering, saying slightly more than usual (volume, assigning no subject), a delayed reaction as distinct from sustained composure, and words at odds with what shows. Nothing presupposes the visitor's motive or knowledge, a bite taken, or a book opened, and no line caps its own length.
- **Every cue must be expressible in what she says.** The reply is her own speech, 30–150 characters, with third-person description forbidden (`personality-items.php:313`), so a cue resting on a channel the reply cannot carry has no legal rendering — the model either narrates ("she smiled, then went blank again") in breach of that rule, or fills the space with ellipses. Three cues did this: silence held after receiving, an expression softening and being put back, and hands stopping. All three are rewritten onto tone, word choice, and how much she says. The constraint is stated in `_comment_give` alongside the cross-kind one.
- **`give_favorite` lines must read for a plate and an object alike.** It is the one pool merged across kinds — the pudding draws it with `give_food`, the grimoire with `give_gift` — and nothing had said so. A line about careful handling and curt words assumed an object twice: careful handling reads as something fragile, and 口では, idiomatic for "in words", sits beside food where the literal mouth is the obvious reading. Both misfire only on the food side, which is how the line passed review on its own. The constraint is now stated in `_comment_give`.

### Retracted

- **Two inferences from v2.32.0 are withdrawn.** The claim that the bare thank-you was half directly instructed rested on lines saying so going from 2/8 to 4/8 in v2.31.0 — a distribution of prompt text, read as a rate of replies, which was never measured. And the regression that distribution pointed at was the cap in `短く礼を言って`, not the thanks: `素直に礼を言って` is a manner with no ceiling. The test forbidding any line to end in `礼を言って。` was banning the wrong token and is removed, along with the two requiring a "later" option and a conditional item hook.
- **Acceptance drops "no bare thanks in five runs".** A brief thank-you is a fine answer; the failure worth catching is thanking and nothing else regardless of what was said, which is a question about responsiveness rather than reply shape.

---
## [2.32.2] - 2026-09-07

### Gift & feeding reactions

- **The drawn candidate can now lose to a better answer, not only to a contradiction.** v2.32.0 gave the reaction candidates something to say and told the model to discard one that conflicts with the conversation. Both halves still treated the candidate as the default and the conversation as the exception. Handed a pudding after "did you have lunch?", a candidate directing her to remark on the item contradicts nothing — it is simply the less natural of two available answers, and the rule gave her no grounds to drop it. The candidate is now stated as an idea available if useful, which may be ignored whenever the conversation offers a more natural response, contradiction or not.
- **A favorite item no longer obliges a remark about the item.** The first two `give_favorite` lines were given content hooks in v2.32.0 so that drawing one would not produce a bare attitude reply; that fixed bare replies by making the remark mandatory. Both are now conditional on the item being worth remarking on, and both keep their opening clause — the expression softening, the preference admitted — so the line still directs a reaction when the condition is false. The remaining two lines were always attitude-only and are unchanged.
- **One guarantee is deliberately relaxed.** "Discard on contradiction" was an imperative and is now a permission, so this clause no longer mandatorily drops a candidate that conflicts with the conversation. The specific failure it was added for in v2.31.0 — a drawn "wonder why they picked this" outranking a visitor who had just said they had no idea what the item was — remains covered by imperatives that did not change: do not invent a reason the visitor never gave, and obey a request not to open or eat. What now rests on permission alone is a candidate clashing with some other conversational fact, which is the case the model handles well and the case this change exists to serve.

### Testing

- `test_favorite_reaction_item_details_are_optional` asserts both the conditional forms and the absence of the mandatory ones, so restoring a hard requirement fails the suite instead of passing quietly.

---
## [2.32.1] - 2026-09-04

### Gift & feeding fixes

- **The ✅ button gives the gift while the picker is open.** Enter and the button are the same send gesture, but only Enter was bound to it. `#mpu_ok_btn` sits outside `#ukagaka_chat_input`, so the container-level keydown capture that intercepts Enter never saw its click and the chat handler reached it first: writing a note and pressing the button sent the note as an ordinary chat message and dropped the item, while pressing it with an empty field did nothing at all, since `mpu_sendUserMessage()` returns silently on a blank message. Both symptoms date from v2.29.0, when gift messages were added. The button is now captured on `document` — the element is outside the picker container and the chat handler binds directly to it, so anything later in the propagation path is too late — and the interception does not inspect the input, so an empty field gives the item.
- **She no longer worries about a warning nobody gave.** Handing over the pudding with no message and no prior conversation produced "let me check it does not taste odd before eating". The stop-exception was appended to the situation block unconditionally, so a turn with no 【相手の発言】 and no history still carried "when the visitor asks her not to eat it, or states a concrete concern about spoilage or safety". Naming a warning with no source invites the model to supply one, and the rule permitting unresolved details to be filled in makes it likelier still. This is the rule the builder already states for jurisdiction lines — declare a scope only for blocks that exist — applied to the one clause left out of it. The permission to taste stays unconditional; only the exception is gated on the visitor having somewhere to have said it, and prior history still counts.

### Touch reactions

- **The anti-screenplay guard now covers touch and decoration reactions.** The response-rules block is hand-written in three places and the two in the touch controller had drifted, both omitting "do not wrap your reply in corner brackets" — the clause that stops a quoted line in the prompt from teaching the model to answer in 「line」action「line」 for the rest of the conversation. No reaction category currently quotes anything, but 99 lines across the other categories in `prompts.json` do, and those are the style a future author would copy.

---
## [2.32.0] - 2026-09-04

### Gift & feeding reactions

- **Gift replies favor the live conversation over a checklist.** Food tasting and inspectable gifts are now explicitly permitted without being forced, while concrete safety warnings and requests not to open an item remain binding. The response rules allow irrelevant taste, contents, thanks, or actions to be omitted and allow unresolved item details to be improvised so long as they do not contradict the conversation or invent the visitor's motive, source, or knowledge.
- **Reaction candidates have useful content again.** The shared `give_food`, `give_gift`, and `give_favorite` pools replace pure-thanks directions with item, memory, and follow-up hooks. Conditional directions carry their own fallback, and the randomly drawn direction remains discardable whenever it conflicts with the visitor's words or prior conversation.
- **More varied food scenes.** メルクーアプリン now has seven artwork-aligned visual variants. Frieren also ships a non-favorite ハンバーグ food item with seven variants and an Eisen/Stark memory hook; keeping it out of `give_favorite` preserves pudding as Frieren's actual favorite while exercising the catalog's non-favorite path.
- **The grimoire no longer has to decide whether to open itself.** v2.31.0 replaced a forced disclosure (`中身に具体的に触れて反応すること`) with a deferred conditional — whether she opens it here is decided by this turn's conversation — which does not let the conversation decide anything. It poses opening someone else's gift as a question for the model to adjudicate, and the safe answer is always no, so there was nothing left to say about the book. The catalog now states the property (a book that reads as {variant} after a few pages) and the reaction builder grants permission to inspect, with a request not to open it remaining binding and its contents off limits in that case. Permission needs no adjudication; the exception has a concrete trigger.

### Testing

- `ItemCatalogTest` covers the three-item catalog and its first non-favorite entry, the tasting/inspection permissions alongside their binding exceptions, the omission and improvisation clauses together with the proviso that keeps the visitor's motive, source, and knowledge off limits, the per-source context-priority branches, and a guard against reaction candidates collapsing back into a bare thank-you.

---

## [2.31.0] - 2026-09-03

### Gift & feeding reactions

- **Gifts now happen inside the conversation.** `/touch/give` already received, verified, and stored the chat history, but the reaction itself was generated through `mpu_call_ai_api()`, which takes a single prompt string and no messages — so the history never reached the model. Handing Frieren something mid-conversation was, from her side, an isolated event with no memory of what had just been said; telling her "this is a thank-you gift" in the previous turn could not possibly affect the reply. The reaction now goes through `mpu_call_ai_api_with_messages()` with the same 20-message window `/chat/user` uses. The window width matches deliberately: a narrower one would give the character a different memory during a gift than during the sentence before it.
- **The prompt no longer mixes fact, motive, and stage direction.** All three were concatenated as equally authoritative imperatives, so a randomly drawn line like "wonder a little about why they picked this" outranked the visitor plainly stating they had no idea what the item was. The rules block now assigns each source a **jurisdiction** rather than a rank: `items.json` decides what was handed over and what the character observed, the visitor's words and the conversation decide why, from where, and how much they knew, and `prompts.json` decides only how the character behaves. A single ranking would have been wrong in the other direction — putting the visitor's words above the catalog means handing over the grimoire while insisting "this is a sword" makes it a sword. Only a genuine ordering problem is stated as one: when this turn contradicts an earlier turn, this turn wins. Two prohibitions are added — do not treat something the visitor said they did not know as known, and do not invent a reason they never gave — and the angle is labelled a candidate to be discarded when it contradicts the conversation. The rules are stated in text rather than implied by ordering, because imperatives are obeyed wherever they sit.
- **Jurisdiction is declared only for sources that exist.** With no prior turns, or no attached message, the corresponding clause is omitted entirely. Naming a block that is not there invites the model to treat it as information it was supposed to have received and fill it in.
- **The grimoire's hidden variant is attributed to Frieren, not to the visitor.** The catalog asserted `それは{variant}だった` in narrator voice and then ordered `中身に具体的に触れて反応すること`, which turned a server-side random draw into shared knowledge. It now reads as what Frieren *would* find on inspecting it, states outright that the visitor may not have known, and leaves whether she opens it at all to the turn's own conversation — asserting the inspection as already done would have been the same defect as the forced tasting, just rarer ("don't open it yet, it's sealed"). The variants themselves are unchanged.
- **Food is no longer eaten by decree.** `受け取って食べ、味の感想を述べること` forced both the act and its outcome, so "careful, this might be past its date" still produced a verdict on the taste. Tasting is now conditional on the visitor not having warned against it.
- **Four reaction lines rewritten.** In `give_gift` and `give_favorite`, two lines presupposed a deliberate choice by the visitor and two `give_food` lines presupposed that eating had already happened. Since the draw occurs before the visitor's message is read, no line may presuppose anything about the visitor at all; `_comment_give` now states that rule for future ghosts.
- **Repeat gifts stop replaying verbatim.** The single-prompt path runs through the API response cache, and メルクーアプリン has no variants — with caching enabled, its prompt had only 8 possible forms, so feeding it twice within the TTL returned a byte-identical reply. The multi-turn path is not cached, and the conversation window differs every turn regardless.

### Internal

- **`MPU_Chat_History_Service::filter_orphan_assistants()` and `::to_llm_messages()`**: the orphan-assistant rule (drop an `assistant` with no preceding `user` anchor, *before* slicing the window) lived inline in the chat controller. `/touch/give` needs the same rule, and a second hand-written copy is exactly how the message-type allowlist drifted and broke checksums previously, so both callers now share one implementation.
- **`mpu_build_item_reaction_prompt()`**: prompt assembly moved out of the REST controller into `personality-items.php`, where it is unit-testable. Eight new tests cover the conflict cases that motivated the change — visitor does not know the contents, visitor warns against eating, visitor contradicts an earlier turn, visitor misnames the item, no message at all, no history at all, and the data-level guarantees about the reaction categories and the grimoire entry.
- **`tools/node/test-gift-transport-smoke.js`** (wired into `verify`): the unit tests cover the helpers in isolation, so every helper can be correct while the controller quietly stops calling them — which is precisely the shape of the bug this release fixes, and nothing failed at the time. The smoke test asserts the wiring: history becomes provider messages, the gift prompt is appended last, the messages reach `run_reaction`, the multi-turn branch precedes the cached single-prompt fallback, the tool-suppression filter is removed in a `finally`, and both gift and chat read the same 20-message window. These are source-level assertions, not runtime ones; there is no WordPress harness here.
- **New `mpu_mcp_tools_for_llm` filter**: the role whitelist decides *who may* use an ability; this filter decides *whether this call offers any*. A one-shot reaction has no use for tools, but an administrator browsing their own site would have been handed every tool definition — wasted tokens, and a chance for the model to answer with `tool_use` on a path that has no tool-loop handling. `/touch/give` returns an empty array for the duration of its call.

### Tooling

- **Stylelint now enforces the custom property namespace**: `custom-property-pattern` is set to `^mpu-internal-[a-z0-9]+(-[a-z0-9]+)*$`. The plan called for this rule but 2.30.0 shipped without it, so the config fell back to `stylelint-config-standard`'s plain kebab-case default and any name — `--ink-30`, `--mpu-color-ink` — passed. The prefix is load-bearing rather than cosmetic: tokens are internal implementation with no public theming contract, and a name like `--mpu-color-ink` reads as a promise the plugin does not make. The 2.30.0 changelog entry claimed this rule was active and has been corrected to describe what actually shipped. All 22 existing tokens pass unchanged.

---

## [2.30.0] - 2026-09-01

### Frontend CSS modernization

- **`css/mpu_style.css` rebuilt around internal custom properties**: 25 scattered colour literals — the same blue written both as `#1e3a8a` and as eight `rgba(30, 58, 138, …)` alpha steps — now resolve from a single set of `--mpu-internal-*` tokens defined on `#mp_ukagaka`, with `color-mix()` deriving the alpha steps where supported. The derivation is exact rather than approximate: CSS Color 5 specifies premultiplied interpolation, so `color-mix(in srgb, #1e3a8a 30%, transparent)` equals `rgba(30, 58, 138, 0.3)` byte for byte. Tokens are deliberately **not** a public theming API — every name carries the `--mpu-internal-` prefix and may be renamed without notice, because dark mode is not on the roadmap and the contract would have no consumer.
- **`!important` reduced from 81 to 4**: 57 of the 81 were in `#ukagaka-dock` alone, defending `ul` / `li` / `a` against host themes. Those are now handled with component-level resets and ordinary specificity. The four survivors each carry an inline reason and a `stylelint-disable` comment: `filter: none` guards the character and canvas against theme dark-mode brightness filters, and the three APNG dimension rules preserve intrinsic size against responsive `img` resets.
- **Chat scroll no longer chains to the page**: `#ukagaka_msg` gained `overscroll-behavior: contain`, so reaching the end of the chat log stops there instead of scrolling the article behind it.
- **Keyboard focus is visible again**: the dock buttons previously removed `outline` unconditionally. They now use `:focus-visible`, restoring a keyboard focus indicator without showing a ring on mouse clicks.
- **Reduced-motion support**: `prefers-reduced-motion: reduce` now disables the think-bubble translate-in and the gift picker's hover scale. The thinking indicator keeps its ellipsis as a static glyph rather than disappearing, so "thinking" stays distinguishable from idle.
- **Dead code and redundant declarations removed**: `.nextmsg`, `.mpu-chat-message` with its `.user` / `.assistant` / `.mpu-msg-role` children, and the orphaned `mpu-msg-fade-in` keyframes had no reference anywhere in PHP, JavaScript, or the production bundles. Also fixed a duplicated `.mpu-gift-picker-fallback` block, a `float` that a `position: fixed` element ignored, `margin-bottom: 0px`, `border: 0 solid`, and a `list-style-type` / `list-style` pair on the dock list items.
- **No layout change**: this release is a refactor. Positioning stays on physical properties throughout, because the character is anchored bottom-right and `js/ukagaka-emoji.js` writes `style.left` / `style.top` directly — half-converting to logical properties would separate the emoji from the character under RTL. Screenshot comparison across five scenes (normal, chat, gift picker, think bubble, canvas-only) is byte-identical before and after, and every captured bounding box is unchanged.

### Visual regression tooling

- **`tools/visual/frontend-css-visual.js`**: a Playwright harness that captures the five scenes above at a fixed viewport, waits for `mpuVisualReady` before shooting, masks the canvas, APNG, decorations, and emoji, and compares with `pixelmatch` at `threshold: 0`. Screenshot bytes and the full geometry metadata must both match. Baseline metadata records a SHA-256 of the stylesheet so a same-CSS run is reported as harness repeatability rather than as a visual regression.
- **Scene guards**: each scene asserts that its state actually applied before the screenshot — the gift picker must have a non-zero box, `#ukagaka_msg` must reach its 200px chat-mode min-height, and the clip box must cover every non-zero element. Without these a scene could silently capture the normal frame and compare clean against another equally wrong capture.
- **Stylelint**: pinned in `tools/node` and wired into `npm run verify`, enforcing `declaration-no-important` with documented per-line exemptions.

---

## Older Versions

Versions 2.0.0 – 2.29.0 (2025-11 – 2026-08) are in [CHANGELOG_ARCHIVE.md](./CHANGELOG_ARCHIVE.md).

---

## Contributors

- **Original Author**: Ariagle _(Original site discontinued)_
- **Maintainer**: Horlicks ([MoeLog](https://www.moelog.com/))

---

**Thanks for all user support and feedback!** ❤️
