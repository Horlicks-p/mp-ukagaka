# MP Ukagaka Version History

> 📋 Update records for all versions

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

## [2.29.0] - 2026-08-05

### Gift message attachment

- **Visitors can attach a message to a gift**: Typing in the existing chat box before picking an item now sends the text along with the gift as a single `give` event, so the character reacts to both the item and what was said in one reply. `POST /touch/give` accepts an optional `message` field, sanitized with `sanitize_text_field()` and capped at 500 UTF-8 characters — matching the chat input's own `maxlength`. An empty or whitespace-only message is treated as no message at all, leaving the existing gift flow byte-for-byte unchanged. The visitor text is never passed through `mpu_replace_single_prompt_variables()`, so `{...}` in a message is preserved rather than stripped as an unresolved placeholder. Gifts still run as a single `run_reaction()` pass and deliberately do not gain abilities, tool calls, or SSE.
- **Gift picker interaction order**: The picker now stays open while the chat input is focused, so the flow is 🎁 open → type → click the item. Arrow-key item switching is skipped while typing, and Enter inside an open picker sends the displayed gift.
- **Reply format no longer drifts into screenplay style**: Quoting the visitor's message with Japanese corner brackets in the prompt demonstrated a "quoted speech outside narration" script format, which models copied into their own replies as `「line」action「line」`. Because the history anchor is replayed verbatim on every subsequent turn, the pattern also leaked into ordinary chat. Both the prompt block and the stored anchor are now label-delimited (`【相手の発言】` and `発言：`) with no corner brackets, and replies with a message attached carry an explicit rule against self-quoting. Reaction-pool stage directions are intentionally left untouched — they are what gives gift replies their variety, and the bracket removal alone restores the previous rendering.
- **Tests**: `ItemCatalogTest` covers message sanitization, truncation on a UTF-8 boundary, placeholder preservation, and the exact prompt/anchor strings, with regression guards asserting neither builder emits a corner bracket. A new `tools/node/test-gift-message-smoke.js` covers the frontend contract: empty input sends no `message` field, failures restore the text, a newer draft is never overwritten, and concurrent gives stay blocked. The full PHP, PHPCS, JavaScript smoke, and production-build verification suite passes.

---

## [2.28.0] - 2026-07-20

### Per-item variant substitution for gift reactions

- **Items can now define a `variants` list**: A new optional `variants` array on `ghost/<Character>/items.json` entries lets a single gift or food item produce varied, content-aware reactions instead of one fixed line. When present, `POST /touch/give` picks one variant at random on each give and substitutes it into the item prompt's `{variant}` placeholder via `mpu_replace_single_prompt_variables()`, telling the character *what specifically* was offered. Variants are sanitized with `sanitize_text_field` and de-duplicated in the catalog normalizer; non-string and blank entries are dropped. When a prompt contains `{variant}` but no variants resolve, the unresolved placeholder is stripped before the prompt reaches the LLM, so template syntax is never leaked. The chat-history anchor keeps using the item `name`, so only the character's own reply reflects the chosen variant.
- **Frieren's grimoire gift ships 10 variants**: The default character's `魔導書` gift now spans ten distinct reaction angles (suspected forgeries, Flamme's handwritten notes, Serie's rare grant, ancient-script tomes, faded era magic, folk-magic records, already-mastered spells, demon-curse studies, and a hero's-tale book mistaken for a grimoire) so repeated gifting no longer returns the same response.
- **Docs**: Added the previously missing `items.json` format section to the Character Creation Guide, documenting all fields plus the `variants` / `{variant}` mechanism.
- **Tests**: Extended `ItemCatalogTest` to cover variant sanitization (HTML stripping, blank/non-string removal, de-duplication) and to assert that items with variants pair with a `{variant}` placeholder in their prompt and vice versa. The full PHP unit suite passes.

---

## [2.27.7] - 2026-07-16

### Chat integrity session follow-up

- **Checksum storage keeps the full transport history**: The REST chat controller now carries the complete normalized 40-entry transport window separately from the 20-entry LLM context. Synchronous chat, SSE chat, and administrator MCP diagnostics all store checksums from that full integrity window, preventing older checksum-bearing replies from being lost when gifts or auto-talk entries are interleaved near the boundary.
- **Duplicated tabs receive independent checksum sessions**: A checksum session ID is now generated once per page instance instead of being restored from `sessionStorage`, which browsers copy when a tab is duplicated. Normal navigation starts a fresh server checksum chain, while calls within the same page continue to reuse one ID.
- **Tests**: Expanded checksum-window regression coverage and transport smoke tests for same-page reuse and duplicated-tab isolation. The full PHP, PHPCS, JavaScript smoke, and production-build verification suite passes.

---

## [2.27.6] - 2026-07-15

### Review follow-up hardening

- **Legacy LLM migration now reads raw stored options**: Default-filled `llm_*` values no longer mask legacy provider, model, or Ollama replacement settings during migration. Resetting settings now replaces the option with the current defaults without passing an undefined value into the migration helper.
- **Checksum transport and storage use the same raw window**: Browser persistence, REST request history, checksum store, and checksum verify now share a 40-entry raw-history boundary before selecting the last 10 checksum-bearing chat replies. Long chats and histories interleaved with gifts or auto-talk no longer drift at the transport boundary.
- **Checksum sessions are isolated per browser tab**: Chat history remains shared by the frontend modules, but its integrity session ID now lives in `sessionStorage` instead of the cross-tab `localStorage` fallback. A stale tab can no longer submit an older in-memory history under another tab's checksum session and trigger a false mismatch; reload/reset cleanup rotates the tab-scoped ID together with the history.
- **Premature SSE disconnects no longer leave the UI at the thinking placeholder**: A stream that closes without a terminal `done` or `error` event now reports an identifiable transport failure immediately, clears the `えっと` placeholder, rolls back the pending user entry, and restores the chat input with the localized connection error. Network failures are handled through the callback contract without an unhandled promise rejection.
- **Gift provider errors stay server-side**: Actionable local validation errors remain visible, while provider and transport diagnostics are logged and replaced with the existing localized generic error for anonymous visitors.
- **Tests**: Added production-shaped legacy migration/reset coverage, a raw-window checksum regression test, a static request-window smoke test, and transport smoke coverage for per-tab sessions, premature SSE EOF, and network failures, all wired into `npm run verify`.

---

## [2.27.5] - 2026-07-09

> Housekeeping release: the remaining B/C-tier items from the 2026-06-10 codebase review.

### 🧹 Uninstall cleanup (review B-3)

- **`uninstall.php` added**: Deleting the plugin now removes the `mp_ukagaka` option (including encrypted API keys), the diary bookkeeping options (`mpu_last_diary_date` / `mpu_last_diary_post_id`), all `mpu_*` transients (session tokens, rate-limit counters, API response cache), `mpu_stats_*` / `mpu_chat_lock_*` options, and the integrated bot-blocker data (banned-IP list, DB version, `{prefix}moelog_bot_blocker_logs` table — owned by this plugin since the standalone Moelog Bot Blocker was merged in), and unschedules both daily cron events. Deactivation now also clears the `mpu_daily_diary_check` cron, which was previously left scheduled.

### 🔒 Slimstat requests verify TLS (review B-1)

- **`sslverify => false` removed**: The two self-directed Slimstat REST calls in `llm-slimstat.php` now default to verified TLS and delegate overrides to the standard `https_ssl_verify` / `https_local_ssl_verify` filters — the same stance as the streaming HTTP client, ending the plugin's split personality on SSL verification.

### 🗝️ Legacy AI option keys retired (review C-2)

- **Dual-key storage ended**: `ai_provider`, `ai_api_key`, `gemini_model`, `openai_api_key`, `openai_model`, `claude_api_key`, `claude_model`, and `ollama_replace_dialogue` are no longer seeded in the defaults nor mirrored on every save. A new `mpu_normalize_llm_option_keys()` runs on admin save: it migrates any leftover legacy values into the `llm_*` keys (only when the new key is empty) and removes the duplicates from the stored option. Reading paths keep their backward-compatible fallbacks, so old installs work before and after the migration. Unit tests cover the migration and the pruned defaults.

### 🧽 Housekeeping

- Preloaded the main dialog and think-bubble frame images from the always-rendered Ukagaka root, preventing the first LLM text from appearing before its frame assets finish loading.
- Removed the orphaned activation-hook docblock at the end of `core-functions.php` (review C-1).
- `phpcs-baseline.php check` is green again: the 7 findings introduced with v2.27.3 are fixed with narrowly scoped `phpcs:disable` annotations instead of rewriting CJK comments to ASCII punctuation, and `chat-integrity.php`'s slice helper is restored to the file's own indentation style.

---

## [2.27.4] - 2026-06-30

### 🐛 Checksum window must count checksum messages, not raw history

- **Non-chat messages no longer push chat replies out of the checksum window**: The integrity checksum only counts `type="chat"` assistant messages, but `mpu_chat_integrity_slice_for_store()` was taking the last *N raw* history entries before filtering. Interleaved non-checksum messages (`give`, `auto_talk`, `synthetic` anchors) therefore consumed window slots and could evict an older `chat` assistant — and because store and verify saw slightly different distributions of those non-chat entries near the boundary, they clipped different `chat` assistants and produced a mismatch even during a perfectly normal conversation. The slice order is now **normalize (drop orphan assistants) → filter to checksum messages → slice last N**, so the window is "the last N checksum-bearing `chat` assistants" regardless of how many gifts or auto-talks are interleaved. All store and verify paths funnel through this one helper, so the fix is uniform; short conversations (window not clipped) are byte-identical to before. Adds a regression test covering `give`/`auto_talk` interleaving.

---

## [2.27.3] - 2026-06-29

### 🌐 Expression-tag prompt is now Japanese

- **Built-in expression-tag instruction Japanese-ized**: The expression-tag prompt block injected into every personality (`mpu_build_emotion_tag_instruction` in `personality-loader.php`) was written in Traditional Chinese while every other built-in prompt/instruction is Japanese, so it read as jarringly out of place. It is now Japanese, and its inline examples were made character-neutral — the old examples were Frieren-flavored lines that would have nudged other ghosts toward Frieren's voice. Behavior is unchanged (same tags, same `[表情: xxx]` backward-compat note); the corresponding test assertions were updated.

### 🎁 Gift request false "connection error"

- **No more spurious "（…通信状況が良くないみたいだ…）" on gifts**: Sending a gift could report a connection error even when chat worked a second earlier. The synchronous (non-streaming) `POST /touch/give` had a front-end fetch timeout of 30s — *equal* to the back-end provider timeout of 30s — leaving zero headroom for network latency and PHP pre-processing, so a slow-but-successful generation tripped the front-end abort while the back-end actually succeeded. (Chat does not hit this: SSE streams the first bytes within seconds and is governed by a 45s watchdog that the stream keeps refreshing.) The gift fetch timeout is raised to **45s** (above the back-end 30s, matching the chat watchdog), `retries` is set to **0** because the gift POST is non-idempotent (it writes history and stats), and the error branch now distinguishes genuine connection/timeout failures from structured back-end errors (rate limit, unknown item) instead of masking every failure as a connection problem. Frieren bundle rebuilt.

### 🐛 Checksum mismatch on gift replies

- **`give` replies no longer poison the history checksum**: A `give`-type assistant reply in the submitted chat history was mislabeled as `chat` by some checksum-store paths, so the stored checksum *included* it, while the verify path (using the shared normalizer, which recognizes `give`) correctly *excluded* it — meaning even a normal conversation that contained a gift could log a `checksum-mismatch` entry. The message-type allowlist had drifted into **four** copies; the two hand-written ones in `class-mpu-rest-dialog.php` and `akismet-integration.php` were missing `give`, and `class-mpu-rest-chat.php` carried a redundant (correct) copy. All three are now consolidated onto the single source of truth, `MPU_Chat_History_Service::normalize_history()` / `parse_history_from_request()`, so store and verify normalize identically. This is harmless under the current audit mode but would have hard-failed gifts (HTTP 400) under block mode. Test bootstrap now loads the history service so the Akismet unit test resolves the class.

---

## [2.27.2] - 2026-06-22

### 🐛 Boot-time rendering race

- **LLM replies no longer render into an un-initialized dialog box**: On slow connections a startup, first-visit greeting, or page-context reply could be written into `#ukagaka_msg` before the character and main box finished loading, so text appeared abruptly — or already half-typed/complete — when image loading finally released `visibility`. A shared one-shot **visual-ready latch** (`mpuWaitForVisualReady()` in `ukagaka-base.js`, Promise + `mpuVisualReady` DOM event) now gates the official render of these auto-responses. The LLM request still goes out early; only the rendering waits. A lazy 12-second fallback force-reveals `visibility` (never touching `display`, so a visitor's hidden-dialog preference is preserved) to avoid a permanent hang if assets never load.
- **Frieren and generic characters both signal readiness**: Frieren marks ready in `finalizeIdle()` after the idle image and main box become visible; generic single/multi-image characters mark ready from their image-load completion (`ukagaka-anime.js`).
- **Competing-flow guards re-checked after the wait**: startup / greeting / page-context re-evaluate `mpuMessageBlocking` / `mpuAiContextInProgress` / `mpuGreetInProgress` *after* readiness, so a reply that arrived before initialization cannot overwrite a different flow that started during the wait.
- **Greeting retry & lock hygiene**: a greeting skipped by a competing flow no longer sets the first-visit cookie (a later load can retry it), and page-context defensively releases its own locks when it skips.
- **Fixed a pre-existing visibility bug**: `loadImages()` only released the main box from the `onload` completion branch, so a multi-image character whose last-completing frame failed via `onerror` stayed hidden forever. Both completion branches now release visibility.
- **Tests**: new `test:visual-ready` smoke test (latch resolve/idempotency/timeout + static checks that each flow waits and re-guards) wired into `npm run verify`.

### 🎁 Gift interaction hardening

- **History verified before checksum write**: `POST /touch/give` now verifies the submitted chat history before overwriting the integrity checksum, mirroring the `chat/user` path. This is a no-op under the current audit mode but gates tampered history once block mode is enabled.
- **Gift lock held until the typewriter completes**: the gift reaction unlock now waits for `mpu_waitForTypewriterComplete()`, so a visitor can no longer resend or let auto-talk interrupt an in-progress typewriter — matching the decoration/touch flow.

---

## [2.27.1] - 2026-06-19

### 🌐 i18n fix

- **Gift strings added to the catalog**: The gift/feeding feature shipped with new `__()` strings that were never added to the translation files — the four `/touch/give` error messages, the localized history anchor `（%sを差し出した）`, the picker label, and the carousel previous/next labels. Non-Japanese sites therefore showed Japanese, and the backend-owned "localized anchor" fell back to Japanese. All are now in `mp-ukagaka.pot` and the `.po` / `.mo` catalogs with Traditional Chinese and English translations, and the carousel navigation labels are passed through `wp_localize_script` so they are translatable instead of hardcoded.

---

## [2.27.0] - 2026-06-18

### 🎁 Gift / Feeding System

- **Give items to the character**: A new 🎁 picker by the chat input lets visitors hand the character gift or food items. Each item drives an LLM reaction — food is eaten with a taste comment, gifts are accepted with thanks, and `favorite` items get an extra-delighted reaction — rendered through the existing emotion-tag/APNG pipeline so expressions appear automatically.
- **Memory integration**: Reactions are recorded in the session observation buffer (new ghost-agnostic `item` type with `food:` / `gift:` kinds and per-item dedupe) and in chat history, so later conversation can refer back to what was given. The backend owns a localized synthetic history anchor and writes the checksum (`store_after_auto(..., 'give')`) to keep front/back history in parity.
- **Architecture**: New `POST /mp-ukagaka/v1/touch/give` on `MPU_REST_Touch` (independent `give_item` rate limit), a ghost-agnostic `ghost/<Character>/items.json` catalog read by a new `personality-items.php` loader (with image-filename whitelisting), and a shared `run_reaction()` helper extracted from the decoration/touch paths. The `give` type was registered across the chat-history allowlists, inner-monologue defaults, and conversation stats.
- **UI**: The picker is a single-item carousel (prev/next buttons, arrow keys, touch swipe, a position counter) with image-first thumbnails and a text fallback. The interaction lock now routes through the core `mpuSetMessageBlocking()` channel so a gift cannot be sent while chat/context holds the lock. Frieren ships with two items: メルクーアプリン (food) and 魔導書 (gift).

---

## [2.26.0] - 2026-06-16

### 😴 Daytime Nap (after-lunch sleep)

- **New nap window**: Characters can now take an after-lunch nap in addition to the existing nighttime sleep. The nap does not happen every day (probability-based, ~2–3 times a week) and its length varies (30–60 minutes) within a configurable window (default 12:30–13:30). Like nighttime deep sleep, a nap is temporary: refreshing the page keeps the character asleep, and the woken-IP record is not used.
- **Reuses the existing sleep machinery**: `mpu_is_deep_sleep_time()` now returns `true` during a nap, so every downstream behavior (reduced auto-talk frequency, dream lines, touch/wake reactions, weight adjustments, the `isDeepSleepTime` frontend flag) applies automatically. Two helpers were added in `llm-context-builder.php`: `mpu_get_daily_nap_window()` (rolls the day's nap once and caches it in a transient until midnight) and `mpu_is_nap_time()`.
- **Nap-specific flavor**: `sleep_mode.json` gains a `nap_dreams` pool and `wake_reaction_prompts.nap`. During a nap, dream lines are drawn from `nap_dreams` (daytime, post-meal tone) instead of the night pools, and the wake reaction uses the `nap` phase. The frontend wake fallback (`ukagaka-chat-wake.js`) also gains nap-specific lines for when the LLM reaction is empty or fails.
- **Per-character config**: Add a `nap` block under `sleep_settings` in a character's `manifest.json` (`enabled`, `window_start` / `window_end` in minutes-of-day, `probability`, `min_minutes`, `max_minutes`). Nap is **off by default**; partial nap configs now deep-merge onto the defaults, so a manifest only needs `nap.enabled: true` to inherit the rest. Frieren ships with nap enabled (12:30–13:30, p=0.4, 30–60 min).
- **Wake UX**: The temporary-wake message distinguishes a nap ("昼寝中…") from deep sleep ("深い眠り中…").

### 🧹 Cleanup

- **`ukagaka-chat.js` compatibility shell removed**: The zero-byte `js/ukagaka-chat.js` left behind by the 2.25.7 chat-module split is deleted, and the `mpu-chat` script handle is no longer registered. The three former dependents (`mpu-greeting`, `mpu-chat-events`, `mpu-features`) now depend on `mpu-chat-send` instead. **Breaking for third-party code**: anything that enqueues a script with `mpu-chat` as a dependency must switch to `mpu-chat-send` (or another `mpu-chat-*` module handle).

---

## [2.25.7] - 2026-06-11

### A-2 Frontend Split & Performance

- **Frontend boot script split**: Moved the pure-data boot globals and bootstrap logic out of `frontend-functions.php` into the enqueue flow, and split the Frieren-specific runtime into `frieren.js`, `frieren-animation.js`, `frieren-interactions.js`, and `frieren-decorations.js`.
- **Chat module split**: `ukagaka-chat.js` (1,301 lines) is now split into seven focused modules — history/state, mode controls, formatting, SSE client, send orchestration, event bindings, and wake helpers. `ukagaka-chat.js` remains as a zero-byte compatibility entry so the `mpu-chat` handle keeps working. The production bundle output is byte-identical to the pre-split build.
- **Frieren script bundle**: The build now produces `ghost/Frieren/dist/frieren-bundle.min.js` from the manifest script list (about 60 KB down to 28 KB, four HTTP requests down to one). When `SCRIPT_DEBUG` is enabled, the personality is not Frieren, or the bundle file is missing, loading falls back to the original per-file manifest enqueue, so third-party ghosts are unaffected.
- **SSE graceful degradation**: When the server lacks the php-curl extension, chat now falls back to the synchronous endpoint automatically instead of surfacing a streaming error to visitors.
- **Initial system bubble timing**: Extended the character-visibility wait for the initial system bubble from 6 to 12 seconds, so slow first-visit asset loads no longer show the bubble before the character appears.
- **Compatibility note**: Custom `extend.js_area` still runs after the MP Ukagaka bootstrap, but it is no longer a synchronous `<head>` inline script. Custom code that depended on `<head>`-time execution should wait for DOM ready or the MP Ukagaka init-complete event (`mpuInitComplete`, a jQuery event on `document`).
- **Docs consolidation**: English documentation under `docs-en/` is now the single canonical source; the Chinese and Japanese copies (`docs/`, `docs-jp/`) were removed.
- **Validation**: Chat SSE streaming, touch/decoration interactions, and first-visit flows were manually smoke-tested in a real browser, in both production bundle mode and `SCRIPT_DEBUG` per-file mode.

---

## [2.25.6] - 2026-06-10

### 🛡️ Security Hardening (A-tier fixes)

- **API Key Encryption upgraded to AES-256-GCM**: New API keys are stored with authenticated AES-256-GCM (`mpu_enc2:` prefix). Removed the reversible obfuscation fallback and the insecure site-URL-derived key path; encryption now fails closed (refuses to store) when AUTH_KEY or OpenSSL/GCM is unavailable. Legacy `mpu_enc:` / `mpu_obf:` / plaintext values still decrypt and re-encrypt to GCM on the next settings save.
- **LLM Prompt Debug Logging Guard**: Full system/user prompt and conversation dumps are no longer emitted by `WP_DEBUG` alone. They now require an explicit opt-in via the `MPU_DEBUG_LLM` constant or the `mpu_debug_llm_prompts` filter, preventing prompt assets and conversation PII from leaking into debug logs.

---

## [2.25.5] - 2026-06-10

### 🛡️ Security & Stability Enhancements (S-tier fixes)

- **Touch API Session Token Guard**: The `/touch/decoration` and `/touch/zone` endpoints now enforce the same session token validation as the Chat system, preventing unauthorized API calls.
- **API Cache Key Integrity**: Fixed `mpu_generate_cache_key()` to include `model`, `language`, and `max_tokens` in the hash computation, ensuring that configuration changes do not falsely hit stale cache entries.
- **Deep Merge for Options**: Fixed the shallow merge issue in `mpu_get_option()` for nested settings like `bot_blocker` and `extend`. New default values for nested arrays are now correctly preserved during updates.

---

## [2.25.4] - 2026-06-09

### Weather rain labels now account for 24-hour precipitation totals

- Added rain-label refinement for Open-Meteo tomorrow forecasts: `precipitation_sum` now upgrades continuous-rain WMO labels when 24-hour rainfall is materially higher than the base code suggests, so heavy daily accumulation is no longer described as drizzle.
- Current weather keeps the live WMO code instead of being upgraded by the daily total. The context still appends the day’s accumulated rainfall, giving the character enough signal about true rain intensity without falsely saying the current moment is a downpour.
- Adjusted extreme-rain labels to more natural Japanese wording and rewrote one Frieren bot-detection template to remove a contradictory metaphor.
- Updated the Gift/Feeding implementation plan with code-verified follow-up notes for the normalizer context file, first-interaction history handling, and observation dedupe wording.

---

## [2.25.3] - 2026-06-08

### `check-spam-event` responses now pass through the backend normalizer

- The `check-spam-event` REST endpoint (Turnstile, Akismet spam, Moelog Bot Blocker, bot alert, AI crawler, visitor pulse) returned raw LLM messages without normalization, so supported `[tag]` markers (e.g. `[smirk]`) leaked into the dialogue box once 2.25.2 removed the frontend strip. This event path was outside the four REST paths covered by 2.25.2.
- Added `mpu_finalize_spam_event_response()`; all six event branches now route through it. It normalizes the message (stripping/extracting emotion tags), stores the checksum from the **normalized** text (previously stored the raw text, which would diverge from the cleaned frontend history), and returns structured `emoji` / `emotion_tags` / `primary_emotion_*` like the other REST paths — keeping `display_text` / `history_text` / `checksum_text` aligned per §13.2.
- Added `SpamEventResponseTest` covering the AI-crawler event path (`[smirk]` stripped, `smirk.png` emoji, checksum computed from cleaned text).

---

## [2.25.2] - 2026-06-08

### Emotion tag display hardening moved to the backend normalizer

- Moved the 2.25.1 emotion-tag stripping from the frontend `mpu_typewriter()` boundary back into the backend response normalizer and reverted the frontend strip, so `display_text` / `history_text` / `checksum_text` stay aligned per §13.2 (frontend-only stripping touched display but not history, causing the three to drift).
- The backend normalizer now also handles common spelling variants: inner whitespace, trailing punctuation, and full-width brackets `【tag】` / `［tag］` (e.g. `[ thinking ]`, `【thinking】`, `［sigh。］`, `[thinking…]`). It remains gated by the supported list, unknown tags are preserved by default, and Markdown links stay protected by the existing `(?!\()` guard.
- Added `ResponseNormalizerTest` cases covering full-width / whitespace / trailing-punctuation stripping and Markdown-link protection (including links with inner whitespace).

---

## [2.25.1] - 2026-06-06

### Emotion tag display hardening (frontend)

- Frontend now strips supported `[tag]` emotion markers from visible text at the `mpu_typewriter()` boundary. Page-awareness, first-visit greeting, bot / event responses, and fallback dialogue no longer leak raw markers such as `[thinking]` into the dialogue box. APNG expression selection is unaffected because it is driven by the separate `res.emoji` field, not by parsing the display text. The strip merges the canonical tag list with `window.mpuSupportedEmojis` / `mpuEmojiConfig.mappings`, only removes recognized tags, and uses a `(?!\()` lookahead to avoid eating Markdown links.
- Removed literal tag examples from `ghost/Frieren/emoji-keywords.json` metadata so the model is no longer nudged to copy `[thinking]` / `[laugh]` / `[sigh]` strings verbatim into replies. The tag syntax guidance remains in `expression_tag_policy`.
- Updated `EmotionTagPromptTest` to assert the metadata examples contain no visible tags while the policy still documents the syntax.

---

## [2.25.0] - 2026-05-31

### Emotion tag response pipeline

- Added the Response Normalizer contract for AI responses. Display text, history text, checksum text, and TTS text now share the same cleaned output, while leading `<think>` / `<thinking>` blocks and emotion tags are parsed into structured fields.
- Added inline `[tag]` emotion prompt instructions for supported character expressions. Frieren now declares the supported emoji tag list in `manifest.json`, replacing the older trailing `[表情:xxx]` prompt style while keeping backward-compatible parsing.
- Connected non-streaming REST routes and SSE streaming output to the normalized emotion pipeline. Explicit streamed emotion tags now take priority and are no longer overwritten by keyword-based emoji guessing at stream finalization.
- Added stream parser coverage for split tags, split think blocks, Markdown link false positives, context-disabled paths, and malformed / unclosed think blocks.

### Think bubble and system placeholders

- Added the shared `#ukagaka_think` bubble used by both system placeholders and future LLM think output. The legacy loading placeholders such as `えっと` and the initial `何を話せばいいかな` now render outside the main dialogue box.
- Refined Frieren touch / decoration / initial loading behavior so placeholder bubbles do not enter chat history, do not leave stale placeholder attributes, and do not flash an empty main dialogue box before the first real line.
- Tuned the think bubble appearance and placement: right-anchored growth, adjusted tail direction / position, dashed border, and opacity aligned with the main dialogue visual style.

### Notes

- Ollama `message.thinking` integration was implemented and then reverted after testing. Ollama shares the `num_predict` budget between reasoning and final content, which caused empty or truncated replies and chat history/checksum issues. The think bubble itself ships and is actively used for the loading / placeholder UI (the initial `何を話せばいいかな`, touch / decoration thinking states). The separate LLM `<think>` inner-monologue channel that would feed character thoughts into that bubble has been shelved after testing — its code remains in the tree but no provider feeds it and no prompt asks for it, so it has no visible effect. We no longer maintain it, but the full pipeline (normalizer, SSE parser, bubble) ships intact: `DEVELOPER_GUIDE.md` → "Inner Monologue (`<think>`) Channel" documents the opt-in wiring points and pitfalls for developers experimenting with providers that can produce good short monologue.
- Added as-built implementation notes to `plan/Emotion_Tag_And_Think_Block_Plan.md` for the final commit mapping, deviations, verification baseline, and open follow-up decisions.

---

## [2.24.1] - 2026-05-29

### 🐛 Bug Fixes

#### Decoration name resolution in observation context

- When a visitor touched a decoration and later asked what they did, the character only said "touched a decoration" instead of naming the actual item (e.g. the staff, the suitcase). The observation buffer stored only the decoration `type` slug, and the prompt builder echoed the raw slug.
- Added a `name` field to each entry in `ghost/Frieren/decorations.json` (e.g. 魔法杖, 魔導書, スーツケース).
- `MPU_Observation_Buffer` now resolves the decoration type → display name at drain time via `mpu_load_personality_decorations()` (name-first lookup). Resolution happens at drain because the push-side normalize regex only allows `[a-z0-9_]+`, so localized names cannot be stored in the buffer. Fallback is ghost-agnostic (`str_replace _ → space`); no per-character type map is baked into the generic class.

### 🛠️ Code quality tooling

- Added PHPCS baseline (`tools/php/phpcs-baseline.json`) snapshotting all WordPress Coding Standards violations at branch-out time, so new code is held to current standards while legacy violations remain queryable.
- Wired `lint:phpcs` into `npm run verify` for pre-commit checks.
- Aligned PHPCS `testVersion` with the declared PHP 7.4 minimum to avoid spurious diagnostics on language features unrelated to the actual support floor.

### 📐 Repository hygiene

- Adopted `.gitattributes` line-ending policy: LF for all source files, with BOM preserved for tracked `.po` / `.pot` catalogs.
- Normalized repository-wide line endings.
- Refreshed PHPCS baseline after EOL normalization (1336 → 230 violation entries; the remainder is genuine technical debt rather than EOL-induced false positives).

### 🌐 Translation refinements

- Added English (en_US) translations for console logs and UI strings that were previously falling back to Japanese source.
- Refined Japanese console log wording around idle / timer / ghost lifecycle states.
- Fixed Japanese wording typo in the v2.22.1 changelog entry.
- Aligned Frieren decoration dialogue fallback wording with the PHP canonical source.
- **Fixed missing 「を」 particle** in `（…えっと…何を話せばいいかな…）` placeholder: `zh_TW.po` msgstr was a typo of `（…えっと…何話せばいいかな…）`, and the JavaScript `systemMessages` blacklist in `js/ukagaka-base.js` had been copied from the typo'd Chinese-locale rendering. The mismatch silently broke the character-animation-skip logic on every non-zh_TW locale (animation kept playing during placeholder display, where it should have been suppressed).
- Recompiled all `.mo` files.

### 📚 Documentation

- Refreshed `DEVELOPER_GUIDE` directory tree and module load order across en / jp / zh-TW.
- Restored expandable visitor-info debug log section in `API_REFERENCE` and `DEBUG_SLIMSTAT` docs.
- Added reality-checked plan status snapshot (2026-05-27).

---

## [2.24.0] - 2026-05-26

### 🌐 Frontend console log i18n — complete

- All frontend console log strings have been migrated from hard-coded Traditional Chinese to Japanese source strings, displayed through WordPress locale translations. No hard-coded CJK console logs remain in `js/` or `ghost/`.
- The migration covers every console log: the production-visible logs (`js/ukagaka-anime.js`, `ghost/Frieren/frieren.js`, and the core-bundle finishers in `js/ukagaka-features.js` / `js/ukagaka-base.js`) plus the 195 debug-gated logs across the core bundle, Frieren, dialog, greeting, and emoji modules.
- Logs now go through `mpuLogger` helpers (`logL` / `logF` / `warnL` / `warnF`, plus the always-output `errorL` / `errorF` / `warnAlways` / `warnAlwaysF`), each keyed by a stable semantic key. Strings are delivered in two buckets: `mpuL10n.logs` (always injected) and `mpuL10n.logsDebug` (injected only in front-end debug mode).
- Output timing and gating are unchanged: error/warn output behaves as before, and debug-only logs still appear only when `WP_DEBUG` is enabled for an administrator.

### 🗂️ Translation catalogs

- Regenerated `mp-ukagaka.pot` and merged the `ja`, `zh_TW`, and `en_US` catalogs. Japanese and Traditional Chinese translations are complete for all 206 unique log message IDs (212 registrations, six of which share identical Japanese source text). English (`en_US`) is merged and compiled but not yet translated, so English-locale sites fall back to the Japanese source string for these logs.

## [2.23.2] - 2026-05-24

### 🐛 Bug Fixes

#### Observation Buffer — SPA navigation tracking

- Observation tracking (`page_view` / `stay_duration`) now also starts after client-side (SPA) navigation into a single post, not only when a single post is the initial page load.
- The post ID is re-detected from the DOM (`postid-` / `page-id-` body class, `data-post-id`, `article[id^="post-"]`), with the PHP-injected `mpuPageContext.postId` taking priority when present.
- Listing, archive, and home pages are guarded against false starts, and the stale post ID is cleared on each SPA navigation before re-detection.

#### Page-context self-talk — auto-talk resume

- Removed the fragile `!mpuAutoTalkTimer` guard in the page-awareness self-talk display callback. Under production API latency a stale timer reference could leave auto-talk permanently stalled (not reproducible locally).
- `startAutoTalk()` already stops any existing timer first, so resume is now unconditional whenever auto-talk is enabled — no double timer, original cadence preserved.

---

## [2.23.1] - 2026-05-24

### 🌐 Language Setting Unification and Fallback Fix

- Fixed ghost language setting conflicts. The language resolution priority is now: Backend explicit setting > Ghost's `manifest.json` > Final fallback Japanese (`ja`).
- Added a "Default" option to the language dropdowns in General Settings and AI Settings, allowing admins to yield the language choice to the ghost's `manifest.json`.
- Removed unused Simplified Chinese and Korean mappings from the language list.

---

## [2.23.0] - 2026-05-23

### 🧠 Observation Buffer

- Observation data is stored in WordPress transients. The scope key is derived from a hashed session token, so the raw token is never stored in the key.
- Each session keeps at most 5 observations, with each entry capped at 200 bytes. The default TTL is 1 hour and can be adjusted via the `mpu_observation_buffer_ttl` filter, clamped between 5 minutes and 2 hours.
- The buffer is drained when `/chat/user` builds the system prompt, so the same observation batch is injected at most once.

#### 🔌 REST API and Frontend Tracking

- Added `POST /mp-ukagaka/v1/observation/push`, currently accepting the frontend observation types `page_view` and `stay_duration`.
- The endpoint requires a valid session token and applies a `20 requests / 60 seconds` rate limit.
- Added frontend helpers `mpuObservationPush()` and `mpuInitObservationTracking()` to record post page views and dwell-time checkpoints at 10 / 30 / 60 / 180 / 600 seconds.
- If a stale session token returns 403, the frontend refreshes the token and retries once to reduce missed observations on long-lived or SPA pages.

#### 👻 Interaction Event Integration

- Touching the character or decorations now accumulates `touch` observations, deduping by part and merging repeated touches into a count.
- Wake events, wake-from-sleep events, and page-context triggers are pushed as lifecycle observations so the next chat can naturally reference what just happened.
- `/chat/user` formats observations as a "recent visitor activity" block and explicitly treats them as context, not instructions, so the LLM may reference them naturally without being forced by them.

#### 🛡️ Safety and Boundaries

- Observation content is checked against an allowlist, validated by type-specific formats, stripped of HTML, and length-capped. Private or password-protected posts are represented as `[non-public]` instead of exposing titles.
- The buffer is short-lived transient context only. It does not write User Memory and does not create a persistent visitor profile.
- `bot_signal` is reserved for a later phase 2 and is currently rejected.

---

## [2.22.1] - 2026-05-22

### 👻 Ghost Sleep-Wake Grumble Mechanism (v2.22.1)

When a visitor wakes the character via `/wake-ghost` during `deep_sleep` or `oversleep`, the backend now uses the LLM to generate a short, in-character Japanese grumble. The frontend typewriters this grumble to the user instead of showing the default welcome message.

### ⚙️ Backend REST API & LLM Generation (`includes/rest/class-mpu-rest-dialog.php`)

- Adds `get_wake_sleep_phase()` to classify the active sleep phase as `deep_sleep` or `oversleep` before marking the IP as woken.
- Adds `generate_wake_reaction()` to dynamically pick the corresponding prompt, call `mpu_call_ai_api` with `max_tokens=120`, and filter `<think>` tags and HTML tags. Returns an empty string `''` on failure for a safe fallback while logging details.
- Returns `sleep_phase` and `wake_reaction` fields in the wake-ghost API response.
- Protects the Ollama path with a `busy-lock` to prevent concurrent local LLM execution.

### 📐 Personality Config & Prompts (`ghost/Frieren/sleep_mode.json` & `includes/personality/personality-prompts.php`)

- Adds `wake_reaction_prompts` in `sleep_mode.json`, defining three prompt variants each for `deep_sleep` and `oversleep`.
- Adds `mpu_pick_wake_reaction_prompt()` in `personality-prompts.php` to securely filter and randomly extract the prompt.

### 🔌 Frontend Integration (`js/ukagaka-chat.js`)

- Updates `mpu_send_wake_up_request()` to return a Promise and guards against duplicate concurrent clicks via `window.mpuWakeRequestPromise`, extending the timeout to 60s for LLM processing.
- Adds `mpu_display_wake_reaction()` to typewriter the grumble and push a `{ type: 'wake_reaction' }` entry into `window.mpuChatHistory` to preserve conversational context.
- Integrates `mpu_toggleChatMode()` and the OK-button handler to await the wake animation before firing the request, safely falling back to the default welcome message if no grumble is generated.

### 📦 Files Changed & Build

- Updates the main plugin entry `mp-ukagaka.php` and its version constant `MPU_VERSION` to `2.22.1`.
- Rebuilds frontend assets (`js/dist/ukagaka-bundle.js` and `js/dist/ukagaka-bundle.min.js`).

---

## [2.22.0] - 2026-05-22

### 👻 Ghost Runtime State Helper (v2.22.0 #7 milestone)

A new transient-backed helper records a single short-lived ghost runtime state per session, providing the backend foundation for future runtime UI / observation features. Lands per `plan/Engineering_Quality_Improvement_Plan.md` §v2.22.0 #7 hard limits — no LLM prompt injection, no Observation Buffer, no user/visitor memory writes.

### 📐 Public API (`includes/core/runtime-state-functions.php`)

State whitelist (9): `idle` / `thinking` / `speaking` / `chatting` / `sleeping` / `waking` / `tool_running` / `suspended` / `error`. Payload shape: `['state' => string, 'ts' => int]`.

| Function | Purpose |
|---|---|
| `mpu_runtime_state_allowed_states(): array` | Return the whitelist |
| `mpu_runtime_state_scope_key(?$session_token): ?string` | Resolve a transient key; raw token is `sha256`-hashed, never stored verbatim |
| `mpu_set_runtime_state(string $state, ?$session_token): bool` | Write state; invalid state or unresolvable scope → `false` |
| `mpu_get_runtime_state(?$session_token): ?array` | Read state; returns `null` if missing, malformed, or state no longer in whitelist |
| `mpu_clear_runtime_state(?$session_token): void` | Delete transient |
| `mpu_runtime_state_ttl(): int` | TTL in seconds, default 300, filterable via `mpu_runtime_state_ttl`, clamped to `[60, 900]` |

### 🔌 REST Wiring (`MPU_REST_Base` + chat/dialog controllers)

- **`/chat/user`** — `thinking` before LLM call → `speaking` on success → `idle` in `finally`; error branch → `error` then `idle`. `register_shutdown_function` writes `idle` as a fallback if the request dies before `finally`.
- **`/chat/user-stream`** — `thinking` at SSE start; the stream callback flips to `tool_running` on `status` events with `type=executing_tool`, and to `speaking` on `delta` events. `exit_if_stream_aborted()` writes `idle` before `exit` so client-side aborts release state. `done` → `idle`; error mid-stream → `error` then `idle`. Same shutdown fallback.
- **`wake_ghost`** — Sets `waking` immediately after token resolution; a `try/finally` block guarantees the eventual `idle` regardless of which early `WP_Error` branch is taken.

A protected `MPU_REST_Base::runtime_session_token(WP_REST_Request)` resolves and validates the `X-MPU-Session-Token` header / `session_token` parameter via `mpu_validate_session_token()` before any state write — there is no second source of truth.

### 🛡️ Plan §v2.22.0 #7 Hard Limits — Compliance Check

| Limit | Status |
|---|---|
| No `session_start()` / `session_id()` | ✅ 0 hits (word-boundary regrep) |
| No IP / referrer / fingerprint as scope | ✅ Token-only (+ optional logged-in `user_id` fallback, see below) |
| No `mpu_opt` / `update_option(...runtime...)` writes | ✅ 0 hits |
| No REST response shape changes | ✅ Wiring is write-only; no payload field added |
| TTL clamped, default 5 min | ✅ `[60, 900]` clamp |
| State whitelist enforced | ✅ Unknown values → `false` on write, `null` on read |
| Clear on error/abort/done | ✅ `finally` + SSE abort + shutdown fallback |

### 🟡 One Documented Deviation from Plan

`mpu_runtime_state_scope_key()` adds a **logged-in user fallback**: when the caller passes no session token (or one that fails validation) and `is_user_logged_in()` is true, the helper falls back to a `mpu_runtime_state_user_{user_id}` transient key. The plan permits only token-based scoping, but the user-id branch:

- Does not use IP / referrer / fingerprint (plan §scope rule 4 stays satisfied)
- Uses a distinct key prefix from token-hashed keys (no collision)
- Enables admin-only flows like `wp-admin` direct access that never go through the front-end session-token bootstrap

If this fallback proves unnecessary in practice, it can be removed without changing the public signature.

### 🧪 Tests (`tests/Unit/RuntimeStateTest.php`)

Eight cases covering: valid write/read round-trip; invalid state rejected; invalid token does not create a scope key; anonymous request without token has no scope; scope key hashes the token without leaking the raw value; `clear` deletes the transient; TTL filter clamps both upper (`999999 → 900`) and lower (`1 → 60`) bounds; logged-in user fallback works without a session token. `tests/bootstrap.php` gains `wp_salt()` and `get_current_user_id()` mocks to support the new fixtures.

### ✅ Verification

- `npm --prefix tools/node run lint:php`: all PHP files clean.
- `npm --prefix tools/node run test:php`: **35 tests / 76 assertions, all green** (baseline before v2.22.0 was 27/59; this milestone adds +8 tests / +17 assertions).
- Red-line greps (`session_start(` / `session_id(` word-boundary, `update_option(...runtime` / `mpu_opt['runtime_state']`, `mpu_get_session_key`): all 0 hits in source.

### 📦 Commit Layout

Single feature commit `feat(v2.22.0): ghost runtime state helper (#7)` + this CHANGELOG commit. No build artifact changes (PHP-only milestone).

### 📋 Milestone Notes

Closes v2.22.0 in the freeze table. Next up: **#10 Observation Buffer MVP** remains in design phase (`plan/Observation_Buffer_Design.md`); implementation gated on User Memory v2.

---

## [2.21.1] - 2026-05-22

### 🐛 Sleep wake-up flow fix for Frieren

When clicking the "Open Chat Window" button to wake a sleeping Frieren, the intended behavior was "open eyes + open chat window". The actual behavior was "open eyes + book-flip animation" with the chat window never opening.

### 🔍 Root Cause Analysis

Two coexisting problem chains:

**Wake-up race condition**

- In the wake-up branch, `mpu_toggleChatMode` first calls `mpu_send_wake_up_request()` (backend AJAX), then `$msgbox.fadeOut(1000, ...)`, and finally invokes `triggerCharacterAnimation` inside the callback.
- During the 1-second `fadeOut` delay, the backend wake response can flip `isSleepMessage()` (clearing `data-initial-msg` or resetting `mpuInfo.isTemporaryWakeUp`).
- Result: `wakeUp()` returns false → wake-up animation branch is skipped → control falls into the book-flip path inside `triggerFrierenSpeaking`, and `onWakeUpComplete` is never called — the chat window stays closed forever.

**Stale flag in the OK-button path**

- After wake-up via the OK button, `mpuSkipNextManualBookFlip = true` is set, expecting `mpu_nextmsg` to consume it on the next manual interaction.
- But in chat mode `handleOkAction` calls `mpu_sendUserMessage()` (SSE stream) and never touches `mpu_nextmsg`, so the flag is never consumed.
- The next manual interaction incorrectly skips the book-flip animation.

### 🛠️ Fixes

| Commit | Content |
|---|---|
| `2433729` | (1) Introduces `window.mpuForceWakeUpNextTime` flag, set before `fadeOut` to lock in "must wake this time" so backend responses cannot override it; (2) Adds a `skipBookFlip` early-return path in `triggerFrierenSpeaking` so a stale `sleepModeAwoken=true` no longer triggers a phantom book-flip, while still calling `onWakeUpComplete` to open the chat window; (3) Reroutes the OK-button path to await the wake-up animation before calling `handleOkAction`, eliminating concurrent-animation conflicts when LLM dialogue is triggered. |
| `6ceb36f` | (1) `wakeUp()` now unconditionally clears `mpuForceWakeUpNextTime` at entry, preventing flag leaks when `sleepModeAwoken` is already true; (2) `mpuSkipNextManualBookFlip` gets a `Date.now()` token + 8-second timeout fallback; (3) The consumer clears the token to `null` on normal consumption, so a fired timeout becomes a no-op — closing the "old timeout clears the new flag" regression window. |

### 📦 Files Changed

- `ghost/Frieren/frieren.js` — `wakeUp()` / `triggerFrierenSpeaking()`
- `js/ukagaka-chat.js` — `mpu_toggleChatMode` / OK-button handler
- `js/ukagaka-core.js` — two manual-animation trigger points in `mpu_nextmsg`
- `js/dist/ukagaka-bundle.js` / `ukagaka-bundle.min.js` — rebuilt via `tools/node/build.js`

### ✅ Verification

Live-check the three scenarios; console output should match (log strings are hard-coded in Traditional Chinese and do not localize with WordPress locale — a known UX gap, tracked for future improvement):

- Click "Open Chat Window" while Frieren is sleeping: `☀️ 芙莉蓮被喚醒了！(forceWakeUp)` + `📖 喚醒後跳過翻書動畫` + chat window opens
- Click OK button while Frieren is sleeping: LLM reply is generated only after the wake-up animation finishes, with no book-flip
- Interact normally while Frieren is already awake: book-flip plays as expected, not accidentally skipped

---

## [2.21.0] - 2026-05-20

### 🏗️ JS Global State Encapsulation (v2.21.0 #8 milestone)

Frontend runtime state previously scattered across 19 file-level `let` declarations and 9 `window.*` globals is now collected into a structured `window.MPU_STATE` namespace, accessed via 31 setter/getter helper functions (plus `mpuState` const alias for 32 entries total). No algorithm changes, no REST payload changes, no UI behavior changes — pure structural refactor of how mutable state is owned and accessed.

**Migration tiers**:

| Tier | Variables | Strategy |
|---|---|---|
| Fully migrated (no `window.*` left) | `__mpu_retry_count` / `__mpu_fallback_retry_count` / `mpuContextPending` / `mpuSettingsProcessed` / `mpuSettingsLoaded` / `mpuEnableChatMode` / `debugMode` | Reads/writes go to MPU_STATE only |
| Compat bridge retained | `mpuMsgList` / `mpuBaseAutoTalkInterval` | Helper dual-writes `window.*` + MPU_STATE; getter reads `window.*` canonical |
| Dual-write helper | 17 primitives (autoTalk / typewriter / AI / LLM / dialog / greet state) | Helper updates both old `let` and MPU_STATE; readers can use either |
| Same-object reference | `mpuLLMResponseHistory` / `mpuOllamaRequestQueue` / `__mpuStorage` | Array/object shared — mutations auto-sync |

**Plan §2.3 「不搬清單」preserved** (untouched by design): `window.mpuChatHistory`, `window.mpuChatModeActive`, `window.mpuChatSessionId`, `window.mpuChatRequesting`, `mpuChatAbortController` (chat shared state); `mpuInfo`, `mpuSettings`, `mpuPreSettings`, `mpuRestUrl`, `mpuRestNonce`, `mpuL10n`, `mpuInitData`, `mpuInitParams`, `mpuPersonalityId` (PHP localized contract); `mpuCanvasManager`, `mpuEmojiManager`, `mpuFrierenManager`, `mpuEmojiConfig` (manager objects); `MPU_EVENTS`, `mpuSpaEvents` (event surface).

### ✨ Behavior Change (Intentional)

- **`window.mpuDebugMode = true` in browser console now takes effect immediately.** Previously, `let debugMode` captured the value once at script load and never re-read the window flag. New `mpuIsDebugMode()` helper checks both `MPU_STATE.flags.debugMode` and `window.mpuDebugMode` on every call, so toggling at runtime via console now toggles logging immediately.

### 📐 Helper Inventory (`js/ukagaka-base.js`)

31 helper functions (+1 `mpuState` const alias = 32 entries total):

- **State access**: `mpuGetState`, `mpuState` (const alias)
- **Debug**: `mpuIsDebugMode`
- **AutoTalk**: `mpuSetAutoTalkTimer`, `mpuSetAutoTalkEnabled`, `mpuSetAutoTalkInterval`, `mpuSetBaseAutoTalkInterval`, `mpuGetBaseAutoTalkInterval`
- **Typewriter**: `mpuSetTypewriterTimer`
- **LLM/AI**: `mpuSetAiTextColor`, `mpuSetAiDisplayDuration`, `mpuSetAiDisplayTimer`, `mpuSetAiContextInProgress`, `mpuSetMessageBlocking`, `mpuSetOllamaReplaceDialogue`, `mpuSetLastLLMResponse`, `mpuResetLLMResponseHistory`, `mpuSetOllamaRequesting`, `mpuSetLastUserActionTime`
- **Dialog**: `mpuSetDialogStore`, `mpuGetDialogStore`, `mpuSetDialogNextMode`, `mpuSetDialogDefaultMsg`
- **Flags**: `mpuSetGreetInProgress`, `mpuSetContextPending`, `mpuIsContextPending`, `mpuSetSettingsProcessed`, `mpuIsSettingsProcessed`, `mpuSetSettingsLoaded`, `mpuIsSettingsLoaded`, `mpuSetEnableChatMode`, `mpuIsChatModeEnabled`

### 🔁 Deviation from Plan §2.3 #6 (Better than Literal)

Plan suggested "local short aliases + segmented replacement" to avoid scope errors during refactor. Implementation used **setter helper functions** instead — single point of dual-write logic, grep-friendly, immune to scope errors. Same intent (avoid search-replace bugs), cleaner execution.

### 📦 Commit Layout

Two commits land this milestone:

1. `refactor(js): encapsulate runtime state into window.MPU_STATE` — all 7 source file changes
2. `chore(build): rebuild dist bundle for v2.21.0 #8 MPU_STATE migration` — `tools/node/build.js` output only

Plan §2.3 originally specified 7 step commits (Inventory / Namespace / Base+core / Dialog+context+greeting / Features / Chat boundary / Bundle). The 6 source steps were authored without intermediate commits and collapsed to a single source commit at landing time. Trade-off: bisect can isolate "v2.21.0 vs pre-v2.21.0" but not within the milestone. Mitigated by clean file boundaries per step (base/core/dialog/context/greeting/features/chat each owns its scope).

### ✅ Verification

- `npm run verify`: lint + bundle + PHPUnit (27 tests / 59 assertions) all green on both commits.
- Source grep for fully-migrated globals returns 0 hits.
- `window.mpuMsgList` / `window.mpuBaseAutoTalkInterval` source references only inside base.js helper internals (compat bridge writes + defensive fallback).
- `git diff --check` clean.

### ⚠️ Known Limitations

- **Manual smoke test required for release.** PHPUnit covers backend only; JS runtime regressions are not detected. Plan §2.3 #6 path: auto-talk / chat / context / SSE / typewriter / wake_ghost / first-visit greeting / SPA navigation / sleep-mode interval.
- **`mpuGetDialogStore()` defensive fallback is effectively dead code under normal operation.** `typeof window.mpuMsgList !== "undefined"` is always true after base.js init (`typeof null === "object"`), so `MPU_STATE.dialog.msgList` fallback never executes. Retained as a defensive net against external scripts setting `window.mpuMsgList = undefined`; inline comment explains intent.

### 📋 Milestone Notes

Closes v2.21.0 in the freeze table. Next up: **v2.22.0 = #7 runtime_state helper** (Avatar §4) or **#9 CSS theme / i18n hot swap** (Avatar §7 + §8), depending on implementation complexity.

---

## [2.20.0] - 2026-05-20

### 🔧 utility-functions.php Domain Split (v2.20.0 #6 milestone)

Pure file moves — no logic changes. The ~1,143-line catch-all is now five domain files; original `utility-functions.php` retains constants only (36 lines).

| New file | Lines | Functions |
|---|---|---|
| `core/template-functions.php` | 142 | `array2str` / `str2array` / `output_filter` / `js_filter` / `render_prompt_template` / `build_user_info_prompt` |
| `core/file-functions.php` | 174 | `is_path_within_allowed_dir` / `secure_file_read` / `secure_file_write` / `get_dialogs_dir` / `ensure_dialogs_dir` |
| `core/encryption-functions.php` | 190 | `get_encryption_key` / `encrypt_api_key` / `decrypt_api_key` / `is_api_key_encrypted` / `get_provider_api_key` / `get_current_provider` |
| `core/wp-info-functions.php` | 284 | `get_wordpress_info` / `get_current_user_info` / `country_code_to_name` / `resolve_personality_id` |
| `core/network-functions.php` | 389 | `get_client_ip` / `get_client_ip_strict` / `fetch_external_api` / `clear_api_cache` / `check_rate_limit` / `rest_check_rate_limit` / `generate_session_token` / `validate_session_token` |

- **Load order in `mp-ukagaka.php`**: `debug → core → utility (constants) → template → file → encryption → wp-info → network → ...` — encryption loads before wp-info (provider key resolver depends on encryption), network loads last as the heaviest consumer of other utilities.
- **tests/bootstrap.php**: same load order replicated for PHPUnit.
- **Stray-function placement** (per plan #5 hand-write decision): `array2str` / `str2array` / `output_filter` / `js_filter` → `template`; `fetch_external_api` / `clear_api_cache` → `network`; `resolve_personality_id` → `wp-info`.

### 🧹 Redundant Defense Cleanup

Load order in `mp-ukagaka.php` guarantees these helpers exist before any caller; the guards were noise:

- `chat/class-mpu-chat-history-service.php`: 3 `function_exists` guards on `mpu_chat_integrity_normalize_session_id` / `verify_history` / `store_history` removed.
- `integrations/akismet-integration.php`: 4 guards on `mpu_chat_integrity_*` and `mpu_rest_check_rate_limit` removed.
- `llm/class-mpu-chat-lock.php`: `normalize_session_id()` inline fallback removed — chat-integrity version is byte-equivalent (`is_scalar` → `sanitize_key` → `substr 64`).
- `rest/class-mpu-rest-base.php`: `rate_limit()` guard removed.
- `rest/class-mpu-rest-dialog.php`: 2 guards on `mpu_chat_integrity_*` removed.

### 🪦 Dead Sleep Helper Removal (v2.19.2 follow-up)

v2.19.2 marked the hour-precision sleep helpers as dead code (only `wake_ghost` fallback referenced them). Removed in this release:

- `llm/llm-context-builder.php`: `mpu_get_daily_deep_sleep_start()` and `mpu_get_daily_oversleep_end()` deleted. `_mod` variants remain.
- `rest/class-mpu-rest-dialog.php`: `wake_ghost()` 3-layer `function_exists` fallback collapsed to direct `_mod` calls.

### ✅ Verification

- `npm run verify`: lint + bundle + PHPUnit (27 tests / 59 assertions) all green.
- `grep -h "^function mpu_" includes/core/*.php | sort | uniq -d` empty — no duplicate definitions.
- Code-path grep for old hour helpers returns only doc / changelog / plan history references.

### 📋 Milestone Notes

This release closes v2.20.0 in the freeze table (which had already shifted forward one slot after v2.19.2 was patched out of the original v2.20.0 plan). Next up: **v2.21.0 = #8 JS global state encapsulation** — larger surface, manual smoke test required, not bundled with backend work.

---

## [2.19.2] - 2026-05-20

### ✨ Sleep System Minute Precision

Extends v2.19.1 dynamic hour-roll to minute precision. Pure backend cache-key migration — manifest schema unchanged (still authored in hours).

- **New `_mod` suffix functions**: `mpu_get_daily_deep_sleep_start_mod()` / `mpu_get_daily_oversleep_end_mod()` return minutes-of-day (0–1439). For `[22, 23]` deep_sleep_start, the daily roll now picks any minute in `random_int(22*60, 23*60+59) = random_int(1320, 1439)` — i.e. anywhere between 22:00 and 23:59 inclusive — rather than only "22 or 23 on the hour".
- **All comparisons upgraded to minutes-of-day**: `mpu_is_deep_sleep_time()` cross-midnight handling rewritten in minute units (`$start_mod > $end_mod` OR-branch); `mpu_is_ip_woken_today()` / `mpu_mark_ip_as_woken()` window boundaries also moved to minute units.
- **Cache keys take `_mod` suffix**: forces a cache miss against old hour values stored under the v2.19.1 key prefix. No backward-compat read of the old keys.
- **Frontend caller upgraded**: `includes/core/frontend-functions.php` previously called the hour-based helpers; switched to `_mod` to keep the rendered chat-block boundary in sync with backend logic.
- **`wake_ghost()` updated**: now reads `_mod` helpers with the same `function_exists` fallback safety net.
- **Semantic shift on `oversleep_max_hour`**: a value of `9` now means "wake by 09:59" (previously "wake by 09:00 sharp"), consistent with minute-precision intent. IP-record window expanded by 59 minutes to match.

### ⚠️ Known Limitations

- **Old hour-based helpers are now dead code**: `mpu_get_daily_deep_sleep_start()` / `mpu_get_daily_oversleep_end()` only remain as a `wake_ghost` fallback reference. Cleanup deferred to **v2.20.0** (`#6` utility-functions split), since file moves + dead-code removal share the same precondition.
- **Sleep settings input clamping deferred**: `_mod` functions only handle positive cross-day overflow via `% 1440`. Negative integers in manifest would break minutes-of-day comparisons (PHP `%` preserves dividend sign). Not triggered today because manifest is hand-written by character authors — a full input-validation pass is scheduled with the future admin UI PR, not as an isolated clamp.

### ✅ Verification

- `npm run verify`: lint + bundle + PHPUnit (27 tests / 59 assertions) all green.
- **PHPUnit does not cover the new `_mod` helpers**: same `set_transient` / `random_int` / `DateTimeImmutable` mock gap as v2.19.1. Manual smoke test path: cross-midnight switch, same-day cache hit, oversleep + IP record (now minute-precision), malformed settings, old cache transition (`_mod` suffix forces miss).

### 📦 Versioning Note

The two commits landing this feature (`b54d96c`, `239a5d1`) carry `feat(v2.20.0):` / `docs(plan): v2.20.0` in their messages — they were authored when the milestone freeze table still listed sleep-minute-precision as v2.20.0. Released as **v2.19.2** patch because the behavior is a refinement of v2.19.1 (manifest schema unchanged, IP machinery unchanged, only internal time-unit upgraded). Subsequent milestones in the freeze table shift forward one version (utility-functions split → v2.20.0, JS global state encapsulation → v2.21.0, etc.).

---

## [2.19.1] - 2026-05-19

### ✨ Frieren Dynamic Sleep Time (Daily Roll)

- **`deep_sleep_start` accepts `[start, end]` hour-range arrays**: previously a fixed integer (e.g. `23` meant sleep starts at 23:00 every day), now `[22, 23]` rolls once per day. All page loads within the same day get the same value (transient cached until midnight), preventing the "Frieren suddenly sleeps / suddenly wakes on refresh" glitch.
- **`oversleep_probability` raised to 1.0**: Frieren manifest changes from 50% to 100% oversleep chance; combined with `oversleep_max_hour: 9`, Frieren wakes randomly between 07:00–09:00. Manual `/wake-ghost` records IP for 3 hours, keeping her awake on refresh.
- **New function `mpu_get_daily_deep_sleep_start()`**: mirrors the existing `mpu_get_daily_oversleep_end()`. Cache key `mpu_deep_sleep_start_{date}_{pid}`, expires aligned to next midnight via `DateTimeImmutable('tomorrow', wp_timezone())` + `max(60, ...)` clamp.
- **Array safety**: `is_array` branch uses `random_int(min, max)` so reversed ranges auto-correct; `count !== 2` logs `mpu_log_warning` and falls back to the first element; non-array settings keep the integer read.
- **Explicit `24 → 0` cross-day handling**: if a manifest sets `24`, `if ($v === 24) $v = 0` converts to next-day 00:00 (Frieren uses `[22, 23]` to avoid the ambiguity, but the function retains the guard).
- **Call site swaps**: `mpu_is_deep_sleep_time()` (`includes/llm/llm-context-builder.php`) and `wake_ghost()` (`includes/rest/class-mpu-rest-dialog.php`) previously read `$sleep_settings['deep_sleep_start']` directly — now call the new function. `wake_ghost` retains a `function_exists` guard as a load-order safety net.

### ⚠️ Known Limitations

- **Sleep start still aligned to the hour**: this release only randomizes "which hour"; minute-level randomization (22:43 sleep / 07:35 wake) is scheduled for **v2.19.2** together with wake-time minute precision and cache key migration.

### ✅ Verification

- `npm run verify`: lint + bundle + PHPUnit (27 tests / 59 assertions) all green.
- **PHPUnit does not cover the new function**: `mpu_get_daily_deep_sleep_start()` depends on `set_transient` / `get_transient` / `wp_date` / `random_int` / `DateTimeImmutable`, none of which are mocked in the current `tests/bootstrap.php`. "Tests pass" only proves lint OK, syntax OK, and no regression in existing test paths. Verify behavior manually (cross-day switch, same-day cache hit, oversleep + IP, malformed settings).

---

## [2.19.0] - 2026-05-19

### 🏷️ Core Class Type Hints (v2.19 #5 milestone)

- **`MPU_Session_Event`**: `build(string $kind, array $payload = []): array` and `kind_for_legacy_event(string $event): string` get PHP 7.4-compatible type hints.
- **`MPU_Input_Role`**: 5 static methods (`resolve` / `can_use_ability` / `current_can_use_ability` / `normalize_ability_name` / `is_known_role`) gain `string` / `bool` type hints. Internal `(string)` casts retained as a defense layer.
- **`MPU_REST_Base`**: `rate_limit` returns `?WP_REST_Response`, `ok` returns `WP_REST_Response`, `fail` returns `WP_Error`; `$data` deliberately remains mixed. **`check_admin()` intentionally untyped**: actual contract is `true|WP_Error`, which PHP 7.4 cannot express (no union types).
- **`chat-integrity.php`**: 13 functions receive `string` / `array` / `bool` / `void` / `WP_Error` type hints. **`verify_history()` intentionally untyped**: actual contract is `true|null|WP_Error`. `_store_history(): bool` correctly aligns its two return paths (`return false` and `set_transient()` returning bool).

### 📋 #6 utility-functions Decomposition Pre-Audit

- Confirmed `chat-integrity.php` / `provider-helpers.php` / `utility-functions.php` load before `rest/bootstrap.php`, making `function_exists('mpu_chat_integrity_*')` and `function_exists('mpu_rest_check_rate_limit')` calls in REST and chat history candidate-redundant defenses under load-order guarantees.
- **No defenses removed in this release**. Redundancy cleanup is deferred to the #6 utility-functions decomposition PR — file moves and `function_exists` removal are two sides of the same precondition and should land in one reviewable unit.

### ✅ Verification

- `npm run verify`: PHP lint + bundle build + PHPUnit (27 tests / 59 assertions) all green.
- **Behavior unchanged**: pure type hint additions; no logic changes, file moves, or interface alterations.

---

## [2.18.0] - 2026-05-18

### 🧪 Testing Infrastructure (PHPUnit + verify pipeline)

- **Added PHPUnit unit testing**: introduced `tests/` with a minimal WordPress mock bootstrap (`tests/bootstrap.php`) that lets pure-function tests run without booting WordPress. Six initial suites cover `chat-integrity` (filter / checksum / slice), encryption round-trip, input role resolution, session event envelope, template rendering, and the new chat lock — 22 tests / 51 assertions in total.
- **Composer-based tooling**: dev dependencies (`phpunit/phpunit ^9.6`, `brain/monkey ^2.6`) live in `tools/php/composer.json` with vendor isolated under `tools/php/vendor/`. The plugin itself ships no runtime composer dependency.
- **`npm run verify` pipeline**: `tools/node/package.json` now chains `lint:php` → `build` → `test:php` so every change can be validated locally. The build script now exits non-zero on minify failure so CI no longer silently passes.
- **PHPUnit `cacheResult="false"`**: prevents `.phpunit.result.cache` write attempts from triggering permission warnings in restrictive sandboxes.
- **Filter/action mocks actually execute callbacks** in `tests/bootstrap.php` (priority-sorted, `accepted_args`-aware) — future tests for filters like `mpu_chat_integrity_mode` will be reliable.

### 🔒 Chat Lifecycle Lock (concurrent LLM protection)

- **New `MPU_Chat_Lock` class** (`includes/llm/class-mpu-chat-lock.php`): atomic check-and-set primitive using `add_option($key, $payload, '', 'no')`. Transients are deliberately not used because `get_transient()` + `set_transient()` is not atomic under parallel requests and would itself have the race the lock is meant to prevent.
- **Expired-lock retry flow**: if `add_option()` fails and the existing lock has expired, `delete_option()` is called and one retry attempts a fresh acquire. Stale locks from crashed PHP workers self-heal within one request cycle.
- **Token-validated release**: `release($session_id, $token)` uses `hash_equals()` to compare tokens, so a request can never accidentally release a lock held by another request. Defense-in-depth against double-finally bugs.
- **60-second TTL via `mpu_chat_lock_ttl` filter**, clamped to `[10, 300]` seconds.
- **Three action hooks**: `mpu_chat_lock_acquired`, `mpu_chat_lock_released`, `mpu_chat_lock_conflict` — for metrics collection, audit logging, or future approval-hub integration.
- **Wired only into `/chat/user` and `/chat/user-stream`**: `/chat/greet`, `/chat/context`, and `/debug_mcp` are intentionally not locked (they fall under existing per-route rate limits).
- **Conflict returns HTTP 429** using the existing `$this->fail()` envelope, so the frontend error path needs no changes.
- **SSE-safe release**: `register_shutdown_function()` is registered immediately after lock acquire, and the stream loop calls `connection_aborted()` between chunks via `exit_if_stream_aborted()` so a client disconnect mid-stream still releases the lock. Token validation prevents the shutdown fallback from clobbering a lock acquired by a subsequent request.
- **Lock context records** `route`, `input_role`, and an `ip_hash` (first 12 chars of `sha256(client_ip)`) — useful for triage without storing raw IP.

### 🧹 REST Chat Handler Dedup

- **New `prepare_auto_chat_context()` helper** in `MPU_REST_Chat`: centralizes the boilerplate previously duplicated between `chat_context()` and `chat_greet()` — `ai_enabled` / `ai_greet_first_visit` precheck, provider + API key, `wp_info`, ukagaka identity, language, personality, time context, the 13-key variable map, and the resolved system prompt.
- **`require_first_visit_greeting` option flag** differentiates `chat_greet`'s extra check from `chat_context` without splitting the helper into two functions.
- **Response shape unchanged** for both endpoints. Checksum store paths (`store_after_auto` with kind `'context'` / `'greet'`) intentionally untouched. `prepare_user_chat_args()`, chat lock, and SSE handling are not affected.

### 🏷️ SSE Stream State Badge (runtime verification UI)

- **Visible `.mpu-state-badge` element** rendered in the top-right corner of `#ukagaka_msgbox`, backed by the existing `data-mpu-stream-state` attribute introduced in 2.17.0 — no new state machine, just a visible surface for the existing data.
- **Six visible states**: `thinking`, `streaming`, `tool`, `error`, `timeout`, `busy`. `status` is mapped to the same label as `streaming` to avoid empty badges.
- **`busy` state on chat lock conflict**: `handleStreamFailure()` detects `error.code === "mpu_chat_lock_busy"` or `error.data.status === 429` from the SSE JSON fallback path and surfaces the localized busy message instead of a generic error.
- **`streaming` state on first delta**: `onDelta` now calls `setStreamState("streaming")` instead of clearing the attribute, so the badge stays visible during text streaming.
- **i18n via existing `mpuL10n` mechanism**: new `mpuL10n.streamStates` map exposes Japanese-first labels (`考え中…` / `応答中…` / `調べてる…` / `エラー` / `タイムアウト` / `混雑中…`), translatable through the existing `.po` / `.mo` workflow.

### 🐛 Bug Fixes

- **Ollama Empty Tool Calls Array Parsing Fix**: Fixed an issue where Ollama's tool calls without arguments (e.g., `get-bot-blocker-stats`) caused PHP's `json_decode` and `json_encode` to convert an empty object `{}` into an empty array `[]`, leading to the Ollama engine throwing a `"Value looks like object, but can't find closing '}' symbol"` error. This is now fixed via `mpu_normalize_ollama_assistant_message()` which forces empty arrays to `stdClass` (`{}`), supported by 5 new PHPUnit test cases covering all edge cases.
- **Enhanced Provider HTTP Error Logging**: When encountering HTTP >= 400 errors, the system now attempts to extract the Provider JSON's `error` field to provide cleaner error messages, and uses `error_log` to export complete debug information including the tool_calls structure and a 4KB response tail.
- **UI State Badge Position Adjustment**: Tweaked the CSS for `.mpu-state-badge` to better fit inside the top-right corner of the message box, preventing clipping.

### ✅ Verification

- `npm run verify`: PHP lint + bundle build + PHPUnit (22 tests, 51 assertions) all green.
- `js/dist/ukagaka-bundle.js` and `.min.js` rebuilt (169.7 KB → 79.0 KB after minify).
- `git diff --check` confirmed no whitespace errors.

---

## [2.17.0] - 2026-05-15

### 🛡️ Input Role Resolver + Server-side Tool Gate

- **New `MPU_Input_Role` class** (`includes/core/class-mpu-input-role.php`): separates LLM input identity (`admin` / `system` / `subscriber` / `visitor`) from raw WordPress capabilities. `resolve()` derives the role from request context plus current WP state; `can_use_ability()` checks a hardcoded whitelist for prompt-injection resistance.
- **Request-scoped input context** (`request-state.php`): added `mpu_set_request_input_context()` / `mpu_get_request_input_context()` so the chat endpoint, tool exposure, and tool execution all see the same context.
- **Two-stage tool gate** (`abilities-integration.php`): `mpu_get_mcp_tools_for_llm()` filters the tool list by role before sending to the LLM, and `mpu_execute_mcp_tool()` re-checks the role at execution time to catch any out-of-band tool calls. Built-in ability classes (`visitor-pulse`, `ai-crawler`, `wp-postviews`, `wp-bot-blocker` ×3) now use `MPU_Input_Role::current_can_use_ability()` with a safe `current_user_can('manage_options')` fallback.

### 📡 Session Event Envelope (SSE)

- **New `MPU_Session_Event` class** (`includes/llm/class-mpu-session-event.php`): defines event kinds (`stream.delta / status / done / error`, `tool.request / result`, `nonce.refresh`) and wraps payloads with `eventId + ts + kind + payload`.
- **Backward-compatible SSE**: `streaming-helpers.php` automatically converts legacy event names through `kind_for_legacy_event()` and wraps payloads with the new envelope — existing endpoints work unchanged.
- **Frontend dispatcher** (`js/ukagaka-chat.js`): `window.MPU_EVENTS` constants and `mpuNormalizeSseEvent()` detect new envelopes vs legacy events; the switch handles both forms in parallel.

### ⏱️ Client-side SSE Watchdog (zombie state prevention)

- **45-second timeout** with `AbortController.abort()`: if no SSE event arrives for 45 seconds, the stream is aborted, the pending user message is rolled back from `mpuChatHistory`, the input box is re-enabled, and a localized timeout message is displayed via `mpuShowBalloon()`.
- **Unified `onEvent` hook**: every legacy and new-envelope event resets the watchdog, eliminating bug-prone per-handler reset duplication.
- **Typewriter-safe**: `stream.done` and `stream.error` clear the watchdog at the `onEvent` level, so when the backend finishes streaming but the frontend typewriter still has text to render, the watchdog never fires accidentally.
- **`data-mpu-stream-state` attribute** on `#ukagaka_msgbox`: exposes `thinking / tool / status / timeout / error` states for CSS theming or debugging.
- **`tool.request` handler**: the frontend now shows an "executing tool…" state when backend sends `tool.request` events (used in future PRs).

### 🔐 Chat Integrity Three-Tier Mode

- **New `chat_integrity_mode` option** (default: `audit`): `audit` logs mismatches without interruption (existing behavior), `warn` adds a WARN decision and fires the `mpu_chat_integrity_mismatch` action hook, `block` returns `WP_Error` (HTTP 409) when an existing checksum mismatches.
- **Three control points**: constant `MPU_CHAT_INTEGRITY_MODE` > option `chat_integrity_mode` > filter `mpu_chat_integrity_mode`. Missing checksums always pass through (`block` only fires on real mismatches, not first requests or session resets).
- **`mpu_chat_integrity_should_block` filter**: allows per-session bypass / grayscale rollout for `block` mode.
- **`mpu_chat_integrity_mismatch` action hook** fires in all three modes with `{ session_id, expected, actual, mode, decision, source, history_count }` payload — usable for metrics collection or webhook integration even in `audit` mode.
- **REST chat propagates the WP_Error status**: `class-mpu-rest-chat.php` now reads `error_data['status']` (409) instead of hardcoding 400.
- **Surgical change**: the store / normalize / slice pipeline is untouched — only the verify decision layer was modified.

### 🛠️ Hardening Patches (absorbed from 2.16.1–2.16.4)

- **WordPress output escaping audit** across admin settings pages.
- **Bot-blocker scanner exemption**: full scanner exemption and rate-limit skip for logged-in requests to prevent false reputation flags; extracted `mpu_bb_is_logged_in_request()` helper for shared use.
- **`MPU_PLUGIN_DIR` fix**: replaced an undefined constant reference with `plugin_dir_path(MPU_MAIN_FILE)`.

### ✅ Verification

- PHP lint passed on all touched files (`chat-integrity.php`, `chat-history-service.php`, REST chat, `core-functions.php`, abilities).
- JS syntax check passed (`ukagaka-chat.js`, `dist/ukagaka-bundle.js`).
- Bundle rebuilt (`js/dist/ukagaka-bundle.js` + `.min.js`).
- `git diff --check` confirmed no whitespace errors.

---

## [2.16.0] - 2026-05-13

### 🧠 User Memory MVP

- **Added `/remember` admin command**: admins can type `/remember` in the frontend chat box to extract stable admin facts from the latest 20 chat messages and store them in `mpu_user_memory` usermeta.
- **Added Memory REST Controller**: added `MPU_REST_Memory` and `POST /memory/extract`, protected by `manage_options`, WordPress REST nonce verification, a 60-second transient throttle, and defensive cleanup.
- **System prompt memory injection**: `mpu_resolve_system_prompt()` now injects saved memory as "管理人についての記憶（参考メモ）" and explicitly marks it as reference information, not instructions, reducing prompt injection risk.
- **AI Settings memory management**: added a memory card at the bottom of the AI tab to show saved facts, last update time, and a nonce-protected clear action for the current admin user.

### ✅ Release Quality and Runtime Info

- **Added release verification tooling**: `npm run lint:php` now scans the main plugin file, and `npm run verify` runs PHP lint followed by the JS build.
- **Added REST smoke test checklist**: added `docs/REST_SMOKE_TEST.md`, `docs-en/REST_SMOKE_TEST.md`, and `docs-jp/REST_SMOKE_TEST.md`, covering baseline endpoints, session token flow, token enforcement, chat round-trip, admin guards, and SSE headers.
- **GitHub auto-update support**: bundled Plugin Update Checker v5.6 (`vendor/plugin-update-checker/`) and added `includes/updater/github-updater.php`. The plugin now detects new GitHub Releases and shows an update notification in the WordPress admin dashboard. Upload `mp-ukagaka.zip` as a release asset on each tag to enable one-click updating.
- **Runtime Info refinements**: adjusted weather temperature thresholds and added Frieren emotion trigger rules in `instructions.md` to improve character nuance without encouraging overreaction.
- **i18n debt cleanup**: expanded Traditional Chinese and Japanese translations via `mp-ukagaka-zh_TW.po/.mo` and `mp-ukagaka-ja.po/.mo`.

---

## [2.15.0] - 2026-05-08

### 🔒 Security and Abuse Hardening

- **Session token guard for public AI REST endpoints**: Added an anonymous visitor IP-bound session token. `/chat/context`, `/chat/greet`, `/chat/user`, and `/chat/user-stream` now require a valid token, reducing the risk of direct external API calls consuming AI quota.
- **Lazy-fetched session token**: The frontend no longer embeds the token directly in HTML. It fetches one from `/session-token` before the first protected request, with `no-store` cache headers to avoid leaking the first visitor's token through full-page caching.
- **Unified frontend token injection**: `mpuFetch` and `mpuFetchSSE` now automatically send `X-MPU-Session-Token`, with helper existence guards so normal REST and SSE flows behave consistently.
- **Raw JavaScript extension permission tightened**: Saving and rendering `extend[js_area]` now requires `unfiltered_html`, avoiding raw frontend JavaScript output in environments where `manage_options` alone should not grant that ability.
- **Personality ZIP overwrite hardening**: ZIP uploads are extracted to a temporary directory first, then protected by a confirmation step, backup→rename→rollback flow, case-insensitive reserved ID checks, and `realpath()` + `DIRECTORY_SEPARATOR` boundary checks to reduce Zip Slip, symlink escape, and accidental overwrite risks.

### 🧱 Structure and Maintainability

- **Chat history/checksum logic extracted**: Added `MPU_Chat_History_Service` to centralize session id handling, history parsing, checksum verify/store, and integrity updates after normal chat and streaming responses.
- **Admin save handler split**: `mpu_handle_options_save()` now delegates general settings, character settings, AI, LLM, diary, and Bot Blocker saves to dedicated helper functions, reducing the maintenance cost of one large branching handler.
- **Backward-compatible REST behavior retained**: REST routes, error codes, SSE event names, response shapes, and checksum behavior were preserved. This release focuses on incremental hardening rather than broad refactoring.

### ✅ Verification and Documentation

- **JS bundle rebuilt**: Updated `js/dist/ukagaka-bundle.js` and `js/dist/ukagaka-bundle.min.js`.
- **Syntax and build verification**: PHP lint and Node build checks passed.
- **Hardening plan added**: Added `plan/Code_Quality_Hardening_Plan.md` documenting the security assessment, phased improvement order, implementation summary, and post-review fixes.

---

## [2.14.1] - 2026-04-30

### ✨ Admin Profile: Backend Management

- **New admin fields**: Added "Admin full nickname", "Admin short name", and "Admin birthday" fields to the **General Settings** page (`options_general.php`). Admin nickname, short name, and birthday can now be configured directly from the WordPress admin panel — no more manual editing of `personality.md` or `calendar.json`.
- **Automatic System Prompt injection**: Added `mpu_get_admin_profile_prompt_block()` to `core-functions.php`. During System Prompt rendering, `{{admin_nickname}}`, `{{admin_name}}`, and `{{admin_birthday}}` are automatically replaced with the backend values, and an override instruction block is appended.
- **Dynamic calendar.json override**: Added logic in `personality-prompts.php` to automatically remove the `"MM-DD"` placeholder from `calendar.json` and replace it with the actual birthday when configured in the backend — no file editing required.
- **Birthday format validation**: Added `mpu_normalize_admin_birthday()` to `admin-functions.php`, enforcing `MM-DD` format validation and normalization on save.

### 🎌 Holiday Periods Support

- **New holiday_periods mechanism**: `calendar.json` now supports date-range holiday definitions. The system automatically determines whether the current date falls within a specified period and triggers the corresponding holiday reactions.
- **Built-in holiday periods**:
  - **Golden Week** (4/29–5/5): Character displays dedicated holiday reactions during Golden Week
  - **New Year** (1/1–1/7): Character displays dedicated holiday reactions during the New Year period
- **Prompt and Weight support**: Added corresponding holiday period prompt categories and weight configurations to `prompts.json` and `weights.json`.

### 📖 Documentation Updates

- **Abilities section added to USER_GUIDE**: Added an "Abilities" subsection to the Interactive Chat Mode chapter across all three language versions (ZH-TW, EN, JP). Documents the 6 built-in abilities (popular posts query, IP ban, Bot Blocker stats/clear, AI crawler detection, visitor pulse) with usage examples and required plugin list.
- **README updates**: Updated admin profile setup instructions in all three language versions to reflect the new backend configuration approach.
- **New screenshot**: `screenshot7.PNG` — Abilities feature demo (character reporting Bot Blocker statistics in-character).

---

## [2.14.0] - 2026-04-29

### LLM Streaming Expansion: Gemini / Claude

- **Gemini streaming added**: the `gemini` provider now implements `generate_chat_stream()` using the `streamGenerateContent?alt=sse` endpoint. Plain text responses are forwarded to the frontend as SSE `delta` events.
- **Claude streaming added**: the `claude` provider now implements `generate_chat_stream()` for the Anthropic Messages API, handling `content_block_start`, `content_block_delta`, and `content_block_stop`, including buffered `input_json_delta` tool arguments.
- **Tool-call safety retained**: when MCP tools are available for Claude, streamed text is buffered until the turn is known to be tool-free. If a tool call occurs, pre-tool text is not emitted, keeping frontend display, backend checksum, and final tool output aligned.
- **Gemini tools fallback**: Gemini streaming currently supports plain-text streaming first. When MCP tools are available, it falls back to synchronous `generate_chat()` and emits the final result as a single `delta`, preventing tool support from silently disappearing in streaming mode.

### Streaming Stability and Frontend Display

- **Shared SSE parser**: added `mpu_stream_sse_events()` to handle cross-chunk line merging, multi-line `data:` payloads, blank-line dispatch, and final event flushing when a stream does not end with a blank line.
- **Claude tool-loop protection**: Claude streaming now returns `max_turns_exceeded` when `MPU_MAX_TOOL_TURNS` is exhausted instead of ending as an empty successful response.
- **Claude tool argument guard**: failed JSON decoding for streamed Claude tool input is logged for debugging and passed as empty arguments so the tool can return an error result instead of running with malformed input.
- **Frontend streaming typewriter queue**: chat-mode streaming display now uses a local timer and pending queue, respects the admin `typewriter_speed` setting, and guards against duplicate finalization.
- **Bundle rebuilt**: updated `js/dist/ukagaka-bundle.js` and `js/dist/ukagaka-bundle.min.js`.

---

## [2.13.9] - 2026-04-29

### 🧹 Dead Code Removal (Phase 1 & 2)

Removed all orphan functions confirmed to have zero runtime callers across PHP and JS source. No behaviour change.

**PHP removed (21 functions across 8 files):**

- `utility-functions.php`: `mpu_enforce_rate_limit`, `mpu_verify_ajax_nonce`, `mpu_input_filter`
- `ai-functions.php`: `mpu_call_gemini_api`, `mpu_call_openai_api`, `mpu_call_claude_api`, `mpu_call_ollama_api`, `mpu_get_allowed_conditional_tags`
- `chat-api-handlers.php`: `mpu_call_ollama_with_messages`, `mpu_call_openai_with_messages`, `mpu_call_claude_with_messages`, `mpu_call_gemini_with_messages` (unified entry `mpu_call_ai_api_with_messages` retained)
- `llm-context-builder.php`: `mpu_compress_context_info`, `mpu_get_context_label` (depended on non-existent `mpu_load_personality_dynamics`)
- `llm-functions.php`: `mpu_get_ollama_settings`, `mpu_debug_system_prompt`
- `personality-prompts.php`: `mpu_get_dynamic_prompt_templates`
- `personality-decorations.php`: `mpu_get_personality_all_decorations`
- `personality-loader.php`: `mpu_is_frieren_personality`, `mpu_get_personality_trait`
- `weather-functions.php`: `mpu_get_weather_info`

**JS removed (4 functions across 3 source files):**

- `ukagaka-base.js`: `mpu_init_visit_tracking`
- `ukagaka-core.js`: `mpu_hideMsgText`, `mpuMoe`
- `ukagaka-chat.js`: `mpu_escapeHTML`

**Docs updated:** API_REFERENCE and DEVELOPER_GUIDE across all three language sets (EN / TW / JP) have been updated to reflect removals.

---

## [2.13.8] - 2026-04-27

### ✨ New: Visitor Pulse and AI Crawler Signals

- **AI crawler detection added**: `llm-slimstat.php` now includes an AI crawler signature table and helper functions to detect recent GPTBot, ClaudeBot, Google-Extended, PerplexityBot, and other AI / LLM crawlers from Slimstat bot records.
- **Visitor Pulse signals added**: three new Slimstat-backed site signals were introduced:
  - `foreign_visitor`: a country appearing for the first time in the recent 60-minute window
  - `traffic_spike`: a meaningful increase in human visitors compared with the previous hour
  - `late_night_visitor`: human visitors still present during late-night hours
- **New auto-talk event branches**: `/check-spam-event` now handles `ai_crawler_alert` and `visitor_pulse_alert`, allowing Frieren to react to these site signals with spontaneous dialogue.
- **New Abilities tools**: added two read-only tools, `mp-ukagaka/get-recent-ai-crawlers` and `mp-ukagaka/get-visitor-pulse`, so the LLM can actively query recent crawler activity and visitor pulse summaries.

### 💤 Personality Consistency: Sleep Mode for Event Pushes

- **Sleep-time dream fallback**: added the shared helper `mpu_pick_sleep_dream_line()`. When the character is inside the deep sleep window (default `00:00–06:00`, with optional oversleep extension), new event reactions no longer call the LLM and instead use dream lines from `sleep_mode.json`.
- **New `visitor_dreams` pool**: `ghost/Frieren/sleep_mode.json` now includes visitor-pulse dream lines, while AI crawler reactions are skipped during sleep mode as low-priority events.
- **Sleep-mode conflict resolved**: fixed the issue where late-night visitor events could generate fully awake analytical dialogue while Frieren was supposed to be asleep.

### 🔒 Security and Stability Fixes

- **Foreign-visitor dedupe timing fixed**: `mpu_detect_visitor_pulse_event()` is now query-only and no longer writes seen countries during detection. Seen countries are committed only after a message is successfully generated via `mpu_visitor_pulse_commit_seen_countries()`, preventing new countries from being silently consumed by cooldown.
- **Abilities permissions tightened**: the two new abilities now use `current_user_can('manage_options')` for `permission_callback`, preventing unauthorized access to visitor pulse and crawler metadata through the Core Abilities API REST endpoints.
- **IP spoofing protection hardened**: added `mpu_get_client_ip_strict()` and switched rate limiting plus `/visitor-info` Slimstat lookups to strict IP resolution, preventing forged `X-Forwarded-For` / `CF-Connecting-IP` headers from bypassing LLM endpoint quotas or probing visitor data for arbitrary IPs.
- **Dead weight config removed**: `weights.json` keeps the effective `ai_crawler_reactions` / `visitor_pulse_reactions` category weights and the `is_bot` adjustment, while removing the non-functional `is_foreign_visitor` / `is_late_night` context blocks.
- **Frontend event routing completed**: `ukagaka-core.js` now logs `ai_crawler_alert`, `visitor_pulse_alert`, and `spam_alert` explicitly instead of misclassifying new actions as Akismet spam.

---

## [2.13.7] - 2026-04-25

### 🐛 Bug Fix: Akismet 5.7 Compatibility — AI Dialogue Broken

- **Root Cause**: Akismet 5.7 introduced the `akismet/get-stats` ability (WordPress Abilities API) with an input schema using a JSON Schema union type: `type: ['object', 'null']`. When mp-ukagaka collects all registered abilities via `wp_get_abilities()` and forwards them as tool definitions to the LLM provider, this union-type array caused the entire API call to be rejected — Gemini, OpenAI, and Claude all require `type` to be a plain string (e.g. `"object"`), not an array.
- **Symptom**: With Akismet active, AI dialogue stopped generating entirely and the character fell back to built-in static dialogue. Disabling Akismet restored AI dialogue immediately.
- **Fix**: Added `mpu_normalize_schema_for_llm()` in `abilities-integration.php`. This function recursively walks any ability's input schema and converts union `type` arrays (e.g. `['object', 'null']`) to a single string (the first non-null type), before the schema is sent to any LLM provider.

### 🐛 Bug Fix: gotop Button Intercepted Under SPA Mode

- **Symptom**: When the WordPress theme has SPA (Single Page Application) mode enabled, clicks on the "back to top" (gotop) button in the ukagaka dock were intercepted by the SPA router, preventing the button from working.
- **Fix**: Added the `data-spa-ignore` attribute to the `#toTop` anchor in `frontend-functions.php`, and added `e.stopPropagation()` to the click handler in `ukagaka-features.js` to prevent SPA frameworks from intercepting the anchor click.

---

## [2.13.6] - 2026-04-24

### 📖 Docs: Developer Documentation Catch-Up & Cross-Language Sync

- **Completed the missing developer doc updates from yesterday**: Fully reviewed and updated `API_REFERENCE.md`, `DEVELOPER_GUIDE.md`, `CANVAS_CUSTOMIZATION.md`, `DEBUG_SLIMSTAT.md`, `ABILITIES_API.md`, and `GHOST_CREATE_GUIDE.md` so they now match the current codebase structure.
- **Aligned REST / Abilities / Personality architecture docs**:
  - Replaced outdated AJAX, old hooks, legacy globals, and obsolete module descriptions with the current REST controller architecture.
  - Clarified the distinction between the public Abilities API concept and the internal MCP-era naming that still remains in parts of the implementation.
  - Updated the ghost creation guide to use `instructions.md + personality.md` as the primary prompt structure, while keeping `system_prompt.md` / `manifest.json.system_prompt` documented as legacy fallback behavior.
- **Documented the currently supported personality / frontend structure**:
  - Added coverage for `touchzones.json`, `sleep_mode.json`, `calendar.json`, `diary.json`, `emoji-keywords.json`, `scripts`, and related current-era files.
  - Refreshed the canvas decoration system, Slimstat/visitor-info debugging flow, init payload notes, and frontend script-loading documentation.
- **Three-language sync complete**: Traditional Chinese, English, and Japanese developer docs and changelogs are now aligned.

---

## [2.13.5] - 2026-04-23

### 📖 Docs: USER_GUIDE Full Restructure

- **Three-Part Architecture**: Reorganized the user guide around use-cases rather than settings tabs:
  1. **Basic Settings** (applies with or without AI): Installation, Ukagaka management, auto-dialogue, custom emoji system, etc.
  2. **AI Features** (requires an AI provider): LLM settings, Page Awareness, Interactive Chat Mode, Thinking Mode, Weather Awareness, Automated Diary
  3. **Static Dialogue Features** (without AI): External dialogue files, dialogue settings, special codes, extensions
- **Emoji System Clarification**: Clarified that the emoji system works for both static and AI-generated dialogue; moved to Part 1 (previously placed incorrectly)
- **Cross-Language Content Sync**:
  - English (`docs-en/`): Added Weather Awareness and ZIP Upload sections (previously missing)
  - Japanese (`docs-jp/`): Added ZIP Upload section (previously missing)
- **Removed Developer-Only Content**: Removed the 35 dialogue categories listing, PHP dynamic weight code, Thinking Mode PHP snippets, and other developer-specific technical details from the user-facing guide (these belong in DEVELOPER_GUIDE)

---

## [2.13.4] - 2026-04-21

### 🐛 Bug Fix

- **Browser Autofill on API Key Fields**: Changed `autocomplete="off"` to `autocomplete="new-password"` on all three API key password inputs (Gemini, OpenAI, Claude) in the LLM Settings page. Some browsers ignored `autocomplete="off"` and injected saved passwords into the fields, causing them to show `.......` instead of the placeholder text.
- **Browser Username Autofill on Custom Model Inputs**: Added `autocomplete="off"` to the custom model text inputs for all three providers. The browser was treating the text input adjacent to a password field as a username field and auto-filling `admin`.
- **Gemini 2.5 Pro: Thinking Parts Not Handled**: Gemini 2.5 Pro returns internal thinking blocks (`"thought": true`) in the `parts` array before the actual response text. The parser was only checking `parts[0].text` and failed when the first part was a thought block. Fixed by iterating all parts and skipping those with `thought: true` in `generate_text`, `generate_chat`, and `test_connection`.
- **Gemini 2.5 Pro: MAX_TOKENS in Test Connection**: The test connection request used `maxOutputTokens: 50`, which was exhausted entirely by Gemini 2.5 Pro's internal thinking (47 thinking tokens), leaving no room for actual output and returning an empty `content.parts`. Increased to `200`.
- **Removed Gemini 2.5 Pro Preset**: Removed `gemini-2.5-pro` from the preset model list. Due to its mandatory thinking overhead, it is unreliable with the current token budget. Users who need it can still enter it via the custom model input.

---

## [2.13.3] - 2026-04-20

### ✨ Enhancement: Custom Model Selection & Claude Version Update

- **Custom Model Input**: Added free-text "Custom Model…" option to the model selector on both the **LLM Settings** page and the **Diary AI Settings** page for Gemini, OpenAI, and Claude providers. Selecting "Custom Model…" reveals a text input where any valid provider model ID can be entered directly, without being limited to the preset list. The selected value is stored identically to a preset selection — no backend changes required.
- **Claude Model Versions Updated**: Refreshed the Claude preset model list to the latest available versions:
  - Sonnet 4.5 → **Sonnet 4.6** (`claude-sonnet-4-6`)
  - Opus 4.5 → **Opus 4.7** (`claude-opus-4-7`)
  - Haiku 4.5 remains (`claude-haiku-4-5-20251001` — no 4.6 Haiku available yet)

---

## [2.13.2] - 2026-04-16

### 🌐 Localization: System Messages Unified to Japanese

- **Full i18n Overhaul**: Unified all hard-coded Chinese (zh-TW) system messages to Japanese across 18 PHP files (~200+ strings), ensuring a consistent language experience in all user-facing output.
  - `includes/core/`: File operation, security validation, and rate-limiting error messages (`utility-functions.php`); frontend UI labels and `mpuL10n` localization strings (`frontend-functions.php`); dialogue file error messages (`ukagaka-functions.php`).
  - `includes/rest/`: All REST API error and status messages (`class-mpu-rest-base.php`, `class-mpu-rest-chat.php`, `class-mpu-rest-dialog.php`, `class-mpu-rest-ghost.php`, `class-mpu-rest-test.php`, `class-mpu-rest-touch.php`).
  - `includes/llm/`: All LLM provider error messages (`class-mpu-ai-provider-gemini.php`, `class-mpu-ai-provider-openai.php`, `class-mpu-ai-provider-claude.php`, `class-mpu-ai-provider-ollama.php`, `class-mpu-ai-provider-base.php`); diary, Ollama validation, and tool-loop messages (`diary-functions.php`, `llm-functions.php`, `tool-loop-guard.php`).
  - `includes/admin-functions.php`: All admin panel notices and ZIP upload/validation messages.
- **Extended `mpuL10n`**: Added new localization keys to the frontend JavaScript object (`loadingFailed`, `errorOccurred`, `duplicateRequest`, `requestFailed`, `securityVerificationFailed`, `animationLoadFailed`, `connectionError`, `chatExit`) so JS modules no longer rely on hard-coded fallback strings.
- All strings remain wrapped in `__()` for future `.po`/`.mo` translation pack support.

### 🐛 Bug Fix

- **`mpuL10n` Key Mismatch**: `js/ukagaka-dialog.js` was referencing `mpuL10n.loadFailed` (undefined) instead of the correct key `mpuL10n.loadingFailed`, silently falling back to the built-in string. Fixed.
- **Missing `chatExit` Key**: `js/ukagaka-chat.js` referenced `mpuL10n.chatExit` which was never registered in `wp_localize_script`. The key is now added to `frontend-functions.php`.

---

## [2.13.1] - 2026-03-18

### 🔒 Security Hardening

- **Command Access Control**: Admin-only commands (`/debug_mcp`, `/reset`, `/clear`) no longer return a system error message for non-logged-in users. Instead, the `visitor_rejection` prompts from `dynamics.json` guide the character to refuse in-character, consistent with MCP tool rejection behavior.
  - Backend: Non-admin `/debug_mcp` requests now fall through to the standard AI pipeline; the non-admin system prompt includes a note to reject slash commands.
  - Frontend: `mpuPreSettings` gains an `is_admin` flag; `/reset` and `/clear` are guarded by admin check and fall through to the AI path for non-admin users.
- **IP Spoofing Mitigation**: `mpu_get_client_ip()` (rate limiting) and `mpu_bb_get_ip()` (Bot Blocker auto-ban) now validate proxy header values (CF-Connecting-IP / X-Forwarded-For) against public address rules (`FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE`), preventing attackers from forging private/reserved IPs to bypass rate limits or trigger false auto-bans on legitimate targets.

### 🐛 Bug Fix

- **`fail()` Lost Error Details**: The `fail()` method in `class-mpu-rest-base.php` now accepts an optional 4th parameter `$data`. Provider-returned debug fields such as `http_status` and `raw_body` are no longer silently dropped and are now accessible in the REST response body for admin debugging.

---

## [2.13.0] - 2026-03-06

### 🧹 Dead Code Cleanup

- **Removed Unused Functions & Files**: Removed deprecated code that hasn't been used and has no frontend/backend calls to ensure plugin lightweightness and future maintainability.
  - Removed multiple obsolete files in `includes/rest/chat/` and `includes/ajax/chat/` directories which have been replaced by the latest OO architecture.
  - Removed outdated functions such as `mpu_html_decode`, `mpu_is_browser`, `mpu_should_trigger_ai`, `mpu_ukagaka_list`, `mpu_get_default_msg`, `mpu_get_next_msg`, `mpu_get_msg_key`, `mpu_count_msg`, and simultaneously removed their references from the Developer Guides.

---

## [2.12.5] - 2026-02-28

### 🚀 Major Update: Unified History & SSE Stability Hardening

- **Unified History Memory**: Frieren can now remember all interactions (auto-talk, page context, touch responses, etc.). By implementing "Synthetic User Anchors," non-chat interactions are now correctly preserved in the conversation context, resolving identity/memory gaps.
- **SSE Streaming Stability**: Fixed multiple vulnerabilities leading to persistent 400 Checksum errors.
  - **Observational Mode**: Transitioned Checksum from a blocking mechanism to an auditing mode to improve long-conversation reliability.
  - **Diagnostic Logs**: Added `logs/checksum-mismatch.log` to automatically record data differences between frontend/backend for easier troubleshooting.
  - **Symmetry Fixes**: Corrected the slice/normalize order between storage and verification paths to ensure consistency.
- **Frontend Architecture Refactoring**:
  - **Global State Migration**: Moved core states like `mpuChatHistory` and `mpuChatModeActive` to the `window` object for better cross-module stability.
  - **Capacity Doubled**: Increased chat history limit from 20 to 40 entries to accommodate all interaction events.
  - **Lifecycle Management**: Implemented reload detection (F5) to reset memory while preserving it during internal SPA navigation.
- **UX Enhancements**:
  - Refined `/reset` command response to maintain character consistency.
  - Improved `mpuFetchSSE` error handling with proper fallback for JSON error responses.

---

### 🚀 Major Update: SSE Streaming & Typewriter Effect

- **Server-Sent Events (SSE) Streaming**: Fully implemented the `text/event-stream` protocol for real-time output. AI responses now appear with a smooth "typewriter effect," significantly improving the user experience for long replies and thinking-heavy models like Ollama.
- **Dedicated Streaming Endpoint**: Introduced a new REST route `/chat/user-stream`, providing consistent security, rate limiting, and chat integrity checks as the existing synchronous path.
- **Standardized SSE Protocol**: Designed a custom event model (`delta`, `status`, `nonce`, `done`, `error`) allowing the frontend to precisely track token increments, tool execution status, and secure token refreshes.
- **Provider Streaming Support**:
  - **OpenAI**: Full support for streaming, including complex multi-chunk `tool_calls` assembly.
  - **Ollama**: Native support for JSON Lines streaming relay with integrated thinking tag filtering.
- **Connection Stability & Protection**: Integrated `ignore_user_abort` and cURL streaming callbacks to proactively terminate upstream API requests when a user disconnects or closes the chat, preventing "ghost responses" and saving resources.

### 🏗️ Advanced Architecture Upgrades

- **AI Provider Factory Pattern**: Completed Stage 2 refactoring, unifying all provider logic under the `MPU_AI_Provider_Factory` architecture, removing redundant branches for better extensibility.
- **Tool Call Loop Detection**: Officially implemented the loop signature detection system, automatically intercepting infinite "same tool + same args" cycles to protect API usage costs.

---

## [2.10.0] - 2026-02-26

### 🚀 Major Update: AI Provider Factory & Stability Enhancements

- **AI Provider Factory Pattern**: Comprehensively refactored the provider routing logic within `ai-functions.php` and `chat-api-handlers.php` into an object-oriented Factory Pattern. Introduced the `includes/llm/providers/` architecture and `MPU_AI_Provider_Factory`, streamlining future integrations for new models like DeepSeek.
- **Tool Call Loop Detection**: Implemented a robust loop guard mechanism (`tool-loop-guard.php`) for multi-turn chats. Utilizing argument JSON hash signatures, the system now instantly halts execution and returns `tool_call_loop_detected` if an LLM requests the exact same tool with identical parameters consecutively, drastically mitigating wasted API token costs.
- **API Compatibility Wrappers**: To maintain backward compatibility, 8 legacy API entry points (e.g., `mpu_call_ai_api`) have been converted into "thin wrappers" that safely route requests to the new underlying factory architecture.
- **Stability Optimizations**: Fixed parameter bugs in `handle_api_error`; added slug normalization mechanisms for defensive provider routing; and updated default Gemini model handling.

---

## [2.9.2] - 2026-02-25

### 🚀 Major Update: REST OO Routing & Refactoring

- **Object-Oriented Routing Structure**: Comprehensively refactored all 19 REST API routes into an object-oriented architecture. Introduced the `MPU_REST_Base` class and split domains into exclusive controllers (`Chat`, `Dialog`, `Ghost`, `Test`, `Touch`), centrally registered via `bootstrap.php`, dramatically improving routing maintainability.
- **Provider Helpers Extraction**: Extracted shared LLM provider logic (e.g., safe JSON encoding, tool result formatting) into `provider-helpers.php`, eliminating code duplication and laying a solid foundation for the upcoming Factory Pattern.
- **Tool Call Loop Hardening**: Enhanced tool execution protections in `includes/llm/ai-functions.php` and multi-turn chats by introducing a constant maximum loop limit (`MPU_MAX_TOOL_TURNS`), preventing the model from entering infinite local tool call loops.
- **Dead Code Cleanup & Tech Debt Reduction**: Completely removed deprecated procedural REST files (`rest-init.php`, `rest-core.php`, etc.) and legacy AJAX handlers, fully embracing the elegant and modernized routing structure.

---

## [2.9.1] - 2026-02-24

### 🛡️ Security & Stability Improvements

- **Automatic REST API Nonce Refresh**: Automatically refreshes aging nonces (12-24 hours) via `rest_post_dispatch`, preventing 403 Forbidden errors during prolonged browser sessions.
- **Type-Aware Field Sanitization**: Optimized backend settings sanitization by properly distinguishing between plain text, HTML, and booleans, preventing over-sanitization of HTML-allowed fields like system prompts.
- **UTF-8 Safe JSON Encoding**: Added `JSON_INVALID_UTF8_SUBSTITUTE` to API requests to prevent silent failures caused by malformed UTF-8 characters.
- **Unmatched Placeholder Cleanup**: Automatically cleans up unreplaced `{{variable}}` template tags before dispatching prompts to the LLM to prevent raw syntax from confusing the model.

### ✨ New Features & Improvements

- **Cron Health Status Tracking**: Introduced transient-based tracking for cron executions, providing a visual status panel in the diary settings page for admins to easily monitor the success or exact failure reasons of the auto-diary publishing feature.

---

## [2.9.0] - 2026-02-23

### 🚀 Major Update: Complete REST API Migration

- **Backend Architecture Refactoring**: Comprehensively migrated all AJAX endpoints from the legacy `admin-ajax.php` to the modern **WordPress REST API** (`wp-json/mp-ukagaka/v1/`).
- **Modular Routing**: Split the single monolithic AJAX handler into multiple modular REST controllers (e.g., `rest-init.php`, `rest-core.php`, `rest-chat.php`, `rest-touch.php`), significantly improving code maintainability.
- **Security Upgrades**:
  - Transitioned to native `X-WP-Nonce` headers combined with `permission_callback` for authenticated requests.
  - Strictly bound `GET` (read-only) and `POST` (state-modifying) REST methods to prevent unauthorized state changes.
- **Standardized Error Handling**: Fully adopted `WP_Error` combined with native HTTP status codes (400, 401, 403, 429) for more precise error parsing on the frontend.
- **Rate Limit Optimization**: Added a REST-specific rate limiting mechanism (`mpu_rest_check_rate_limit`) that returns standard HTTP 429 alongside valid `Retry-After` headers when limits are exceeded.
- **Cookie Handling Fixes**: Fixed unstable `setcookie()` calls within the REST context by routing them securely via `WP_REST_Response::header`.
- **Frontend Refactoring**: All JavaScript requests (via `mpuFetch`) have been decoupled from `admin-ajax.php`, unified to interact exclusively with the REST API, featuring refined logic for network retries (e.g., exclusively for 5xx errors).

## [2.8.3] - 2026-02-21

### 🚀 Performance Optimization & Refactoring

- **PHP Backend Performance & Structural Optimization**:
  - **O(1) Map Lookup Optimization**: Implemented a static reverse lookup map (`static $name_map`) in `personality-loader.php`, downgrading the array traversal O(n) complexity to O(1) `isset()` lookups.
  - **Request-Level Cache**: Implemented a `$post_id_cache` array in `llm-slimstat.php` to prevent repetitive, expensive `url_to_postid()` queries for the same URL.
  - **Static Resource Cache Merger**: Optimized caching in `prompt-categories.php` by using `$personality_id ?? '__default__'` so all Ukagaka personalities can benefit from static memory caching across requests.
  - **String Processing Improvements**: Extracted `mpu_normalize_for_similarity()`, executing normalization before loops to avoid repeating `preg_replace`; merged multiple Regex (`preg_match`) weather operations on the same string in `personality-prompts.php` into a single, efficient match.
  - **Loop Consolidation**: Merged 4 separate `foreach` iterations in `user-chat-handler.php` into a single loop using dynamic variables (`$$flag`), significantly reducing boilerplate code.

- **JS Frontend Optimization**:
  - **O(n²) → O(n)**: Refactored array mutative loops utilizing `splice` in `ukagaka-context.js` and `ukagaka-greeting.js` to use `filter()` and a counter mechanism. This drastically reduces CPU overhead when processing massive chat history arrays.
  - **jQuery Selector Caching**: Cached `const $msgnum` in `ukagaka-core.js`'s `mpu_nextmsg` processes to reduce repeated DOM interactions and repaints.

### 🛡️ Security & Stability

- **ZIP Bomb Mitigation**: Implemented a strict file limit check (maximum `1,000` files) in `admin-functions.php` to instantly deny uploads of archives containing excessively large numbers of files, preventing memory exhaustion (DoS).
- **Secure Randomizer**: Entirely replaced insecure `mt_rand()` instances globally with the WordPress-standard, cryptographically safer `wp_rand()`.
- **Fatal Error Prevention (`mpu_recursive_rmdir`)**: Extracted directory removal functions to global scope to eliminate nested inclusion conflicts which were causing sporadic Fatal Errors.

### 🔧 Code Cleanup & Reusability

- **Heavy Code Deduplication**: Abstracted scattered, redundant logic into unified global utility functions, cutting hundreds of lines of code:
  - PHP: `mpu_verify_ajax_nonce()`, `mpu_get_current_provider()`, `mpu_get_provider_api_key()`, `mpu_build_user_info_prompt()`.
  - JS: `mpu_isDeepSleepTime()`, `mpu_selectNextMessage()`, unified `_isDebug()` conditionals.
- **Ollama Thinking Model Recognition**: Upgraded from tedious `strpos(strtolower())` chains to a clean, maintainable `array_filter` & `stripos` mechanism.
- **Directory Scanning Simplification**: Replaced bulky `scandir()` loops with a concise `glob()` technique in `personality-loader.php`, bypassing the need for mundane `.` / `..` filtering and `file_exists` evaluations.

## [2.8.2] - 2026-02-16

- New: Added `mpu_country_code_to_name` utility function to convert ISO 3166-1 country codes to full country names (prioritizing PHP intl extension).
- Improvement: Converted visitor country codes to full names (e.g., "JP" -> "Japan") in LLM contexts (Greeting, Chat Context, Prompt Variables) to improve AI response naturalness.

## [2.8.1] - 2026-02-16

### 📝 System Prompt Loading Refactor

- **Unified Loading Logic**: Refactored the System Prompt loading mechanism across all AJAX handlers (`mpu_ajax_chat_context`, `mpu_ajax_user_chat`, `mpu_ajax_touch_zone_chat`, `mpu_ajax_decoration_chat`) to ensure consistency.
- **Modular Personality File Support**:
  - Added support for splitting `system_prompt.md` into `personality.md` (Character Background) and `instructions.md` (Behavioral Guidelines).
  - Provides more flexible character configuration management.
- **UI Source Indicator**:
  - Added a source indicator to the System Prompt section in the admin AI settings page.
  - Clearly displays whether the current source is Modular Files, Legacy File, Manifest Settings, or Backend Textarea.

### 🐛 Bug Fixes

- **Touch Reaction System Prompt Fix**: Resolved a function name typo in `ajax-touch-handlers-llm.php`, ensuring character-specific System Prompts are correctly loaded during touch and decoration interactions.

## [2.8.0] - 2026-02-15

### 🚀 Major Update: Abilities API (Tool Calling)

- **Core Integration**: Integrated WordPress Core Abilities API, empowering AI characters to perform backend operations.
  - Currently implemented `get_popular_posts` tool, allowing AI to query popular articles on the site.
  - **Permission Control**: Strictly restricted tool execution to users with administrator privileges (`manage_options`).
  - **Visitor Optimization**: For non-admin visitors, the system automatically filters out tool definitions, saving tokens and improving security.

- **Character Rejection Responses**:
  - When visitors attempt to request privileged operations (e.g., querying data), the AI will not error out but instead refuse in character.
  - Added `visitor_rejection` behavioral guidelines in `dynamics.json` to ensure diverse and personality-consistent refusals (e.g., Frieren might say "It's a secret between me and the master").

### 🔒 Security Enhancements

- **Global Nonce Verification**: Strengthened security for all frontend AJAX requests.
  - Fixed missing `mpu_nonce` in `mpu_nextmsg`, `mpu_change`, `mpu_get_settings`, `mpu_extend`, `mpu_load_dialog` requests.
  - Ensures all backend interactions undergo strict Nonce verification to prevent CSRF attacks.

- **Token Saving & Optimization**:
  - For visitors who cannot use tools, the system avoids sending large tool descriptions to the LLM, significantly reducing token consumption.
  - Prevents invalid interaction loops where the LLM attempts to call a tool only to be intercepted by the backend.

## [2.7.0] - 2026-02-12

### 🛡️ Plugin Integrations

- **Akismet + Turnstile Integration**: Integrates with Akismet and Turnstile plugins.
  - When these plugins detect spam or block scripts, the ukagaka will trigger corresponding reaction dialogues.
  - **Cooldown Mechanism**: Implemented independent reaction cooldowns (30 minutes) to prevent chatter flooding.

### 🤖 BOT Detection

- **Real-time Bot Monitoring**: Detects visits from search engine crawlers or malicious bots.
  - Deep integration with the personality system (`bot_detection`), triggering unique alert dialogues.
  - Improved detection logic based on Slimstat data.

### 🔧 Optimizations & Adjustments

- **Auto-Talk Priority Optimization**: Refined the priority logic for handling spam and bot events during auto-talk.
- **LLM Prompt Expansion**: Added dedicated prompts for spam and bot detection in `dynamics.json` and `prompts.json`.

---

### 🚀 Performance Optimization

- **Frontend JS Bundling & Minification**: 7 JS files merged into a single bundle
  - HTTP requests reduced by 87.5% (8→1)
  - File size reduced by 64.5% (160KB→60KB)
  - Uses Terser for minification
  - Supports `SCRIPT_DEBUG` for development mode switching
  - Added `npm run build` command

### ✨ New Features

- **API Cache System**: Reduces duplicate API requests and costs
  - Implemented using WordPress Transient API
  - Configurable TTL (30 minutes to 24 hours)
  - Admin settings UI (LLM Settings page)
  - Cache statistics display and one-click clear function
- **Auto Diary Feature**: AI can automatically write diary-style articles
  - Generates content based on recent browsing data
  - Supports custom title prefix and publish settings
  - Integrates with personality system diary prompts

### 🔧 Code Refactoring

- **AJAX Chat Handler Modularization**: Split `ajax-chat-handlers-llm.php`
  - `context-handler.php`: Page-aware dialogue
  - `greet-handler.php`: First-visit greeting
  - `user-chat-handler.php`: Interactive chat
  - Original file reduced from 1036 lines to 18-line loader
- **Form Handler Architecture Unification**: Consolidated handlers into `admin-functions.php`
  - Integrated LLM and Diary settings logic into `mpu_handle_options_save()`
  - Single entry point, follows WordPress best practices

### 📝 Documentation Updates

- Updated `DEVELOPER_GUIDE.md` directory structure
- Added API cache system documentation

---

## [2.5.2] - 2026-01-11

### ✨ New Features & Improvements

- **Weather Awareness**: Characters can now perceive weather conditions using Open-Meteo API
  - Uses free Open-Meteo API, no API Key required
  - Weather settings can be configured in the admin panel
  - Supports dialogue adjustments based on weather conditions

- **Sleep Mode**: Added sleep functionality
  - Characters can enter sleep mode during specified hours
  - Sleep time can be configured via `sleep_settings` in `manifest.json`
  - Supports deep sleep time and oversleep settings

- **Enhanced Frieren Personality**:
  - Improved `system_prompt.md` for the default Frieren character
  - Expanded `prompts.json` for more diverse dialogue
  - Enhanced dialogue diversity and role-playing quality

- **Touch Interaction**:
  - Added touch zones functionality
  - Characters can respond to touches on different body parts (head, face, chest, legs, etc.)
  - Configured via `touchzones.json`
  - Each zone can define independent reaction dialogues

- **Expanded Emoji System**:
  - Added more emoji types
  - Enables richer character expressions

- **New Decorations**:
  - Added two new decorations for Frieren: "Dark Dragon Horn" (暗黒竜の角) and "Clothes-Dissolving Potion" (服だけ溶かす薬)
  - Clicking decorations triggers related dialogues

- **Code Refactoring**:
  - Improved code structure and maintainability
  - Optimized module organization

---

## [2.4.0] - 2026-01-03

### 🚀 Major Update: JSON Personality System (v2.4.0)

- **Personality System**: JSON-based character configuration system
  - New `ghost/` directory (similar to Ukagaka ghost folder), each character can have independent config files
  - Supports `manifest.json` (metadata), `prompts.json` (static dialogue categories), `dynamics.json` (dynamic templates), `weights.json` (category weights), `decorations.json` (decoration config), `emoji-keywords.json` (emoji keywords)
  - Each character can include dedicated JavaScript files (e.g. `frieren.js`)
  - Experience similar to traditional Ukagaka SHIORI architecture, defining character personalities without modifying PHP code

- **New Modules**:
  - `personality-loader.php`: Personality system loader with JSON file reading and caching mechanism
  - `emoji-mapper.php`: Emoji mapping and sentiment analysis module, automatically selects emojis based on dialogue content

- **Frontend Extensions**:
  - `ukagaka-chat.js`: Chat functionality frontend implementation
  - `ghost/Frieren/frieren-emoji.js`: Frieren-specific emoji system frontend (RO style, loaded only for Frieren personality)

- **Architecture Improvements**:
  - `prompt-categories.php` fully integrated with Personality System
  - Dynamic prompts, weight configurations, and statistic mappings can all be loaded from JSON files
  - Backward compatibility: Automatically falls back to legacy behavior if Personality System is unavailable

- **Module Loading Order Optimization**:
  - `personality-loader.php` loaded before `prompt-categories.php` (Required)
  - `emoji-mapper.php` loaded before AJAX handlers (Required)

---

## [2.3.1] - 2025-12-30

### 🔧 Improvements & Fixes

- **Terminology Update**: Changed all "春菜" to "偽春菜" (Ukagaka)
  - Updated UI text, comments, and messages in all PHP files
  - Updated Chinese documentation (USER_GUIDE.md, DEVELOPER_GUIDE.md, README.md)
  - Ensures consistency with Japanese "伺か" terminology

- **Interactive Chat Mode Improvements**:
  - Auto-talk now resumes with a 5-second delay after exiting chat mode
  - Prevents the character from immediately talking after a conversation ends

- **Decoration Click Animation**:
  - Added fade-out/fade-in animation when clicking decorations
  - Matches the visual effect of clicking the OK button for next dialogue
  - Improves overall UX fluidity

- **Late Night Mode**:
  - Added dedicated dialogue context for late night hours (02:00~06:00)
  - AI adjusts dialogue style and content during late night hours

---

## [2.3.0] - 2025-12-27

### 🚀 Major Update: Interactive Chat Mode

- **Interactive Chat Mode**: Transforms the "Change Ukagaka" button into a real-time chat interface
  - Visitors can now chat directly with the character
  - Maintains conversation history for contextual responses
  - Scrollable conversation area with automatic scrolling for long chats
  - Input box fixed at the bottom, messages scroll above

- **Dynamic Context Injection**: Smart token optimization
  - WordPress statistics (post count, comment count, PHP version, plugin count, etc.) are only added to System Prompt when relevant keywords are detected in user queries
  - Significantly reduces token usage in most conversations
  - Supports Traditional Chinese, Japanese, and English keywords
  - Example keywords: article, コメント, comment, php, wordpress, plugin, plugins, theme, etc.

- **Thinking Mode (Enabled by Default)**: Improves AI response quality
  - **Default Behavior Changed**: Supported models (Qwen3, DeepSeek) now have thinking mode enabled by default
  - **Monologue Mode**: In `ai-functions.php`, set `think = true`, AI thinks before responding
  - **Conversation Mode**: In `chat-api-handlers.php`, thinking is also enabled, context window expanded to 8192 tokens
  - **Separation Mechanism**: Thinking process completely separated from response, only response shown to users
  - **Quality Improvement**: More precise answers, especially in conversation mode
  - **Behavior Difference**:
    - **Before**: think = false, direct answer, faster but potentially less accurate, thinking may mix into response
    - **Now**: think = true, think then answer, more accurate, thinking separated from response, only shows response
  - **Supported Models**: Qwen3 (e.g. qwen3:8b), DeepSeek (e.g. deepseek), and other custom models
  - **Configurable**: Can be disabled via "Disable Thinking Mode" option in backend LLM settings

- **Character Personality Consistency**: Improved role-playing
  - Fixed System Prompt variable rendering (`{{ukagaka_display_name}}`)
  - Default System Prompt now explicitly emphasizes role-playing: "You must speak and act completely as this character, never respond as an AI or language model"
  - Chat mode uses the same backend System Prompt as monologue mode, ensuring consistency

- **Code Refactoring**: Better organization
  - Split `ajax-handlers.php` into `ajax-handlers.php` and `chat-api-handlers.php`
  - Moved multi-turn conversation API functions (`mpu_call_ai_api_with_messages`, `mpu_call_ollama_with_messages`, etc.) to dedicated module
  - Improved code maintainability and organization
  - Removed excessive code comments to keep codebase clean

- **Response Length Control**: Optimized AI responses
  - Increased AI response token limit from 200 to 300 tokens
  - Applied to all AI providers (Ollama, Gemini, OpenAI, Claude)

- **UI Improvements**:
  - Chat input box placeholder redesigned: "Click here to chat with {{name}}..."
  - Chat bubbles use different colors to distinguish user and assistant
  - Added loading animation (three bouncing dots)
  - Improved scrollbar appearance

### 📁 File Structure Updates

- **New File**: `includes/chat-api-handlers.php`
  - Dedicated module for handling multi-turn conversations (Interactive Chat Mode)
  - Contains `mpu_ajax_chat()` and all `*_with_messages()` functions

- **Modified Files**:
  - `includes/ajax-handlers.php`: Simplified, removed chat-related functions
  - `options/options_page_llm.php`: Added "Enable Interactive Chat Mode" checkbox option
  - `js/ukagaka-base.js`: Added `mpuChat()` function to handle user chat interactions
  - `mpu_style.css`: Added chat mode styles (message box scrolling, input box, chat bubbles, loading animation)

### 🧠 Technical Details

#### Dynamic Context Injection

Keywords automatically detected based on user input:

- **Statistics Keywords**: article, post, comment, コメント, category, tag, days, 運営, stats, etc.
- **System Keywords**: php, wordpress, wp version, etc.
- **Plugin Keywords**: plugin, プラグイン, 外掛, etc.
- **Theme Keywords**: theme, テーマ, 主題, author, etc.

**Benefits**:

- Save 70%+ token consumption in typical conversations
- Reduce API costs
- Faster response times

#### Thinking Mode

For supported models (Qwen3, DeepSeek), the system automatically:

1. Sets `think = true` in API requests
2. Expands context window to 8192 tokens (normal mode: 4096)
3. Separates thinking process from response content
4. Only displays the response part to users

**Detection Mechanism**:

- Checks if model name contains `qwen3`, `deepseek`, or `frieren`
- Can be disabled via backend `ollama_disable_thinking` option
- When disabled, adds `/no_think` instruction to user prompt

### 🐛 Bug Fixes

- Fixed System Prompt variable rendering issues
- Fixed chat history missing in multi-turn conversations
- Improved thinking content filtering logic (supports multiple detection methods)
- Unified time context format across monologue and chat modes

### 📚 Documentation Updates

- Updated `docs/USER_GUIDE.md`: Added Interactive Chat Mode and Thinking Mode chapters
- Updated `docs/DEVELOPER_GUIDE.md`: Added `chat-api-handlers.php` module documentation
- Updated `docs/CANVAS_CUSTOMIZATION.md`: Added Frieren exclusive decorations system
- Updated all three README files: Added screenshot references

---

## [2.2.0] - 2025-12-19

### 🚀 Major Update: Universal LLM Interface

- **Multi-AI Provider Support**: Unified interface supporting four major AI services
  - **Ollama**: Local/remote free LLM (no API Key required)
  - **Google Gemini**: Supports Gemini 2.5 Flash (recommended), Gemini 1.5 Pro, etc.
  - **OpenAI**: Supports GPT-4.1 Mini (recommended), GPT-4o, etc.
  - **Claude (Anthropic)**: Supports Claude Sonnet 4.5, Claude Haiku 4.5, Claude Opus 4.5
  - All providers use a unified settings interface, switchable at any time

- **API Key Encrypted Storage**: All API Keys automatically encrypted for secure storage
- **Connection Testing**: Added connection test buttons for all AI providers

### 🧠 System Prompt Optimization

- **XML-Structured Design**: Uses XML tags to organize System Prompt, improving LLM comprehension efficiency
  - `<character>`: Character name and core settings
  - `<knowledge_base>`: Compressed WordPress information
  - `<behavior_rules>`: Behavior rules (must_do, should_do, must_not_do)
  - `<response_style_examples>`: 70+ dialogue examples
  - `<current_context>`: Current context information

- **Context Compression Mechanism**: Automatically compresses WordPress, user, and visitor information to reduce token usage
- **Frieren-Style Example System**: Built-in 70+ actual dialogue examples covering 12 categories
  - Greeting, Casual, Time-aware, Observation
  - Magic research, Tech observation, Statistics, Memory
  - Admin comments, Unexpected reactions, BOT detection, Silence

- **Dual-Layer Architecture**:
  - **System Prompt**: Defines character style, behavior rules, and dialogue examples
  - **User Prompt**: Specific task instructions for each dialogue (corresponding to example categories)

### 🎨 Complete UI/UX Upgrade

- **Unified Card Design**: All settings pages use consistent card-based layout
- **Two-Column Layout**: Main settings page uses main content + sidebar design
  - Main content width: 55%
  - Sidebar width: 300px (fixed)
  - Sidebar includes: AI Provider links, Documentation links, General links

- **Custom Scrollbar Styles**: Added beautiful scrollbars for long text areas (System Prompt, etc.)

### 🔧 Feature Improvements

- **Page Awareness Feature Integration**: Moved "Page Awareness" settings to LLM Settings page
  - Unified management of all LLM-related settings
  - Integrated with "Use LLM to replace built-in dialogue" feature

- **AI Settings Page Simplification**: Focus on "Page Awareness" functionality
  - Retained: Language settings, Character settings, Page awareness probability, Trigger pages, AI conversation display time, First-time visitor greeting
  - Removed: AI provider selection, API Key settings, Model selection (moved to LLM Settings page)

- **Statistics Metaphor Optimization**: Restored and optimized gamified statistics metaphors
  - Demon encounters = Post count (`post_count`)
  - Max damage = Comment count (`comment_count`)
  - Skills learned = Category count (`category_count`)
  - Items used = Tag count (`tag_count`)
  - Adventure days = Days operating (`days_operating`)

### 📝 Code Optimization

- **New Functions**:
  - `mpu_build_optimized_system_prompt()`: Build System Prompt (supports variable replacement)
  - `mpu_build_prompt_categories()`: Generate User Prompt instruction categories
  - `mpu_compress_context_info()`: Compress context information
  - `mpu_get_visitor_status_text()`: Get visitor status text
  - `mpu_calculate_text_similarity()`: Calculate text similarity for anti-repetition
  - `mpu_debug_system_prompt()`: Debug System Prompt output

- **Function Refactoring**:
  - `mpu_generate_llm_dialogue()`: Uses new optimized System Prompt system
  - Removed old verbose System Prompt construction logic

- **Backward Compatibility**: Maintains support for old settings, automatically migrates setting keys

### 🐛 Bug Fixes

- Fixed statistics metaphor mappings
- Optimized text area width settings (unified to 850px)
- Fixed main menu bottom line alignment issues
- Fixed scrollbar style issues

### 📚 Documentation Updates

- Updated `USER_GUIDE.md`: Complete explanation of Universal LLM Interface and System Prompt optimization
- Updated `API_REFERENCE.md`: Added all new LLM functions documentation
- Updated `CHANGELOG.md`: Recorded all v2.2.0 updates

### 🎉 Special Update (2025-12-19)

- Changed default character from Hatsune Miku to Frieren (フリーレン) to celebrate "Sousou no Frieren" Season 2 premiere on January 16, 2026
- New installations will see Frieren as the default character
- Existing installations with the default character name still set to "初音" will automatically be updated to Frieren

---

## [2.1.7] - 2025-12-15

### 🚀 Performance Optimization

- **JavaScript File Structure Refactoring**: Merged 10 JS files into 4, reducing HTTP requests
  - `ukagaka-base.js`: Merged config + utils + ajax (base layer)
  - `ukagaka-core.js`: Merged ui + dialogue + core (core functionality)
  - `ukagaka-features.js`: Merged ai + external + events (feature modules)
  - `ukagaka-anime.js`: Kept separate (animation module)
  - All files unified with `ukagaka-` prefix naming

- **Optimize mousemove Logging**: Removed frequently triggered log records to avoid console flooding
  - Commented out log output in `mousemove` events
  - Improved debugging experience in debug mode

### 🔧 Feature Improvements

- **LLM Request Optimization**: Changed to POST method for data transmission, avoiding URL length limits
  - Use `FormData` to pass all parameters (`cur_num`, `cur_msgnum`, `last_response`, `response_history`)
  - Backend supports both POST and GET methods (backward compatible)
  - Use `wp_unslash()` to correctly handle WordPress JSON data

- **Prevent LLM Request Double-Click**: Added `cancelPrevious: true` option
  - When users rapidly click "next" multiple times, automatically cancel previous unfinished requests
  - Avoid multiple parallel requests overwriting typewriter effects

### 🐛 Error Handling Optimization

- **Canvas Animation Error Handling**: Check Canvas Manager at the start of `mpuChange` function
  - Early check for `window.mpuCanvasManager` existence
  - Avoid discovering errors after Ajax success, providing more consistent experience

- **LLM Error Visual Feedback**: Display error messages in debug mode
  - Display format: `[LLM Error: error message]`
  - Automatically switch to fallback dialogue after 2 seconds
  - In non-debug mode, directly use fallback dialogue without affecting regular users

### 📝 Other Improvements

- Unified file naming convention: All JavaScript files use `ukagaka-` prefix
  - `jquery.textarearesizer.compressed.js` → `ukagaka-textarearesizer.js`

---

## [2.1.6] - 2025-12-13

### ✨ New Features

- **WordPress Info Integration**: LLM spontaneous dialogue can now retrieve and comment on site info.
  - Integrates WordPress version, theme info (name, version, author), PHP version, site name.
  - Statistics: Post count, comment count, category count, tag count, operation days.
  - Uses transient cache mechanism (5 minutes) to improve performance.
  - Added `wordpress_info` and `statistics` prompt categories.

- **RPG Style Statistics**: Statistics use gamified terms.
  - Demon Encounters (Post Count)
  - Max Damage (Comment Count)
  - Skills Learned (Category Count)
  - Items Used (Tag Count)
  - Adventure Days (Operation Days)

- **Anti-Repetition Mechanism**: Avoids "nonsense loop" issues.
  - Tracks the last response generated by LLM.
  - Adds instructions to avoid repetition in prompts.
  - Automatically generates different casual content or remains silent.

- **Idle Detection**: Automatically pauses auto-dialogue to save resources.
  - Detects user activity (mouse, keyboard, scroll, click).
  - 60-second idle threshold (adjustable).
  - Automatically resumes when user returns.
  - Effectively saves GPU and network resources.

### 🔧 Improvements

- **LLM System Prompt Enhancement**: Adds WordPress site info as background knowledge.
- **Prompt Diversity**: Added prompts related to WordPress and statistics.
- **Performance Optimization**: Reduced unnecessary LLM requests.
- **Resource Management**: Better GPU and network resource usage control.

### 📝 Technical Details

- Added `mpu_get_wordpress_info()` function (in `includes/utility-functions.php`).
- Modified `mpu_generate_llm_dialogue()` function to integrate WordPress info.
- Added idle detection logic to frontend JavaScript (`ukagaka-core.js`).
- AJAX handler supports `last_response` parameter.

---

## [2.1.0] - 2025-11-26

### ✨ New Features

- **Configurable Typing Speed**: Added typing effect speed setting (10-200 ms/char).
- **API Key Encrypted Storage**: All API Keys encrypted using AES-256-CBC.
- **Secure File Operations**: All file read/write uses WordPress Filesystem API.
- **Directory Traversal Protection**: Validates all file paths to prevent unauthorized access.

### 🔧 Improvements

- **Status Indicator**: Configured API Keys show a green checkmark indicator.
- **Error Messages**: Improved error messages for file operations.
- **Backward Compatibility**: Supports automatic encryption of existing plaintext API Keys.

### 🔒 Security

- All API Keys encrypted using AES-256-CBC.
- File operations use WordPress Filesystem API.
- Added path validation to prevent directory traversal attacks.

---

## [2.0.0] - 2025-11-22

### 🏗️ Architecture Improvements

- **Modular Refactoring**: Split single file into 7 independent modules.
- **Main Program Slimmed**: `mp-ukagaka.php` reduced to about 85 lines.
- **Dependency Loading**: Modules loaded in order of dependency.

### ✨ New Features

- **AI Page Awareness**: Automatically generates AI comments based on article content.
- **Multi-AI Provider Support**:
  - Google Gemini (gemini-2.5-flash, gemini-2.5-pro)
  - OpenAI GPT (GPT-4o, GPT-4o-mini, GPT-3.5-turbo)
  - Anthropic Claude (Claude Sonnet 4.5)
- **First Visitor Greeting**: Displays personalized welcome message for new visitors.
- **Slimstat Integration**: Retrieves visitor source, region, etc.
- **AI Text Color**: Customizable AI response text color.
- **AI Display Duration**: Control AI message display time.

### 🔧 Improvements

- **JSON Dialogue File Support**: Added JSON format support in addition to TXT.
- **Error Handling**: More detailed error logs.
- **Performance Optimization**: Settings reading uses cache mechanism.

### 📁 Module Structure

```
includes/
├── core-functions.php      # Core functions
├── utility-functions.php   # Utility functions
├── ai-functions.php        # AI functions
├── ukagaka-functions.php   # Ukagaka management
├── ajax-handlers.php       # AJAX handlers
├── frontend-functions.php  # Frontend functions
└── admin-functions.php     # Admin functions
```

## Contributors

- **Original Author**: Ariagle _(Original site discontinued)_
- **Maintainer**: Horlicks ([MoeLog](https://www.moelog.com/))

---

**Thanks for all user support and feedback!** ❤️
