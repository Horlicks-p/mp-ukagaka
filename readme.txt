=== MP-Ukagaka ===
Plugin Name: MP Ukagaka
Plugin URI: https://www.moelog.com/
Description: Create your own ukagakas. Supports reading dialogues from dialogs/*.txt or *.json. Added AI-powered context awareness, supporting multiple providers including Gemini, OpenAI, and Claude. API keys are stored encrypted and files are operated securely.
Requires at least: 5.0
Tested up to: 6.4
Requires PHP: 7.4
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/old-licenses/gpl-2.0.html
Stable tag: 2.46.7
Author: Ariagle (patched by Horlicks [https://www.moelog.com])
Author URI: https://www.moelog.com/
Contributors: horlicks, ariagle
Reviser: Horlicks
Reviser URL: https://www.moelog.com/
Tags: ukagaka, ai, context awareness, llm, ollama, gemini, openai, claude

== Preface (Please Read) ==

This plugin is an extensively expanded version based on the original WordPress plugin "MP Ukagaka" released by Ariagle over 10 years ago.

**Important Notice**: Approximately 90% of this plugin's code was developed using AI-assisted development (Vibe Coding). Although it has undergone countless rounds of debugging and improvements, there may still be unknown bugs or imperfect code structures. Please understand this risk before use.

**Demo Site**: https://www.moelog.com/

= About Character Personality Creation =

While this plugin provides the "Create New Character Personality" feature (see docs-en/GHOST_CREATE_GUIDE.md), development efforts have primarily focused on the default character "Frieren". Therefore, this feature has not been fully tested. Your understanding is appreciated.

If you simply want to use the default character "Frieren", basic dialogues are built-in and ready to use out of the box. For richer, more interactive conversations, we recommend configuring an AI model API Key. Additionally, the character memory files (ghost/Frieren/personality.md and instructions.md, containing memories from anime Season 1) are also built-in. Set your Admin full nickname, short name and birthday under Settings → MP Ukagaka → General Settings; they fill the `{{admin_nickname}}`, `{{admin_name}}` and `{{admin_birthday}}` placeholders automatically.

= AI Model Recommendations =

This plugin supports multiple AI providers including Gemini, OpenAI, Claude, and Ollama. Based on testing, **GPT-4o Mini** offers an excellent balance between dialogue generation quality and API costs, making it a highly recommended choice.

== Description ==

Create your own ukagakas and display one of them on your blog.
You can get more information about ukagaka at [Wikipedia](http://en.wikipedia.org/wiki/Ukagaka).

This plugin provides comprehensive features to help you create and customize your own ukagakas:

* **Classic Ukagaka Features**
  * Create multiple ukagaka characters
  * Customize character images (shell) and dialog messages
  * Support external dialog files (TXT or JSON format)
  * Auto-talk functionality with configurable intervals
  * Common messages that apply to all characters
  * Page exclusion rules
  * Multiple language support
  * Canvas animation support (single image & multi-frame animation)

* **AI Context Awareness**
  * Automatically analyzes page content and generates personalized responses
  * Supports multiple AI providers: Google Gemini, OpenAI GPT, Anthropic Claude, Ollama
  * SSE streaming chat support across OpenAI, Ollama, Gemini, and Claude
  * Configurable AI response probability
  * Customizable system prompts for character personality
  * Page-specific triggers (single posts, pages, home, etc.)
  * Customizable AI conversation text color
  * Configurable AI display duration to prevent conflicts with auto-talk
  * Multi-language AI responses (Traditional Chinese, Japanese, English)
  * First-time visitor greeting (with Slimstat integration support)

* **Interaction**
  * Interactive Chat Mode with SSE streaming and persistent history
  * Gifts and feeding: hand the character an item with a message
  * Sleep, oversleeping, daytime naps and waking up
  * Touch zones and clickable decorations
  * Abilities: popular posts, bot-blocker statistics and IP bans from chat (WordPress Abilities API)
  * AI diary posts, weather awareness (Open-Meteo) and calendar events
  * Built-in bot protection

* **Modular Architecture**
  * Clean, modular code structure for better maintainability
  * Separated concerns: core functions, utilities, AI, ukagaka management, AJAX, frontend, admin
  * Easy to extend and customize
  * Improved code organization and readability

Visit the [Maintainer's Blog](https://www.moelog.com/) for more information.

== Installation ==

1. Download mp-ukagaka.zip from the latest GitHub release (https://github.com/Horlicks-p/mp-ukagaka/releases/latest)
2. Upload it through 'Plugins → Add New → Upload Plugin' (or unzip it into '/wp-content/plugins/') and activate it
3. Go to 'Settings → MP Ukagaka', then you can:
   * Change general settings
   * Configure AI settings (Context Awareness)
   * Design your ukagakas
   * Create new ukagaka characters
   * Set up dialog messages

Visit the [Maintainer's Blog](https://www.moelog.com/) for more information.

== Frequently Asked Questions ==

= How do I enable AI Context Awareness? =

1. Go to 'Settings → MP Ukagaka → LLM Settings'
2. Select an AI provider (Gemini, OpenAI, Claude or Ollama) and enter its API key or endpoint
3. Check "Enable context awareness" and click "Save"
4. On 'AI Settings', configure language, probability, trigger pages and the rest, then save

= What AI providers are supported? =

* **Google Gemini**: Requires Gemini API Key (get it from Google AI Studio)
  * Default model: gemini-3.5-flash-lite; gemini-3.8-flash is also listed. Gemini 2.5 only works for accounts that used it before, so a site that never saved a Gemini model stays on gemini-2.5-flash until you choose another

* **OpenAI GPT**: Requires OpenAI API Key
  * Default model: gpt-4.1-mini-2025-04-14; gpt-4o-mini and gpt-4o are also listed

* **Anthropic Claude**: Requires Claude API Key
  * Default model: claude-sonnet-5-5; claude-haiku-5-5 and claude-opus-5-5 are also listed. A site that never saved a Claude model stays on claude-sonnet-4-6 until you choose another

* **Ollama**: Local or remote, no API key; any installed model

= How does the AI probability setting work? =

The AI probability setting (1-100%) controls the chance that an AI conversation will trigger on matching pages. For example:
* 10% = AI conversation triggers 1 out of 10 times on average
* 100% = AI conversation always triggers (useful for testing)

This helps control API costs while still providing occasional AI responses.

= Why does my AI conversation get replaced by auto-talk? =

Use the "AI Dialog Display Time (seconds)" setting to prevent this. When an AI conversation is displayed, auto-talk is automatically paused for the specified duration. After the duration ends, auto-talk resumes. Recommended value: 5-10 seconds.

= Can I use external dialog files? =

Yes! The plugin supports loading dialog messages from external files:
* Format: TXT or JSON
* Location: `dialogs/` folder in the plugin directory
* File naming: Match your ukagaka's `dialog_filename` setting

= What special codes can I use in dialog files? =

You can use special codes to display dynamic content in your dialogs:

* `:recentpost[n]:` - Display a list of the n most recent posts (as clickable links)
* `:randompost[n]:` - Display a list of n random posts (as clickable links)
* `:commenters[n]:` - Display the n most recent commenters (as clickable links if they have websites)

Example:
```
Recent post：:recentpost[3]:
Random post：:randompost[5]:
Recent commenters：:commenters[5]:

```

Special codes are processed on the server side and converted to HTML links. Both formats `:recentpost[5]:` and `(:recentpost[5]:)` are supported.

Visit the [MOELOG.COM](https://www.moelog.com/) for more information.

== Architecture ==

The plugin is split into modules under `includes/` (core, personality, LLM and AI providers, REST controllers, integrations) and `js/` (frontend, bundled into `js/dist/`). Load order is defined in `mpu_load_modules()` in `mp-ukagaka.php`.

See docs-en/DEVELOPER_GUIDE.md for the directory tree, module descriptions and extension points, and docs-en/API_REFERENCE.md for functions, hooks and REST endpoints.

== Changelog ==

= 2026-12-30 =
* v2.46.7
* [CHANGE] The dungeon's 記録・魔法 tab lists folk spells five to a page, and long names fit on one line.
* [CHANGE] Footer buttons in the secret grimoire sit a little further below the text.

= 2026-12-30 =
* v2.46.6
* [CHANGE] Frieren's winter outfit has cooler silver highlights and clearer scarf folds. The 43 winter SVGs are about 49% smaller in total.
* [FIX] The coat seam beside the top-right button keeps its width as Frieren turns a page.

= 2026-12-26 =
* v2.46.5
* [FIX] Fixed a thin grey line in Frieren's pupil that could appear in her winter outfit at 100% zoom in Chrome.

= 2026-12-19 =
* v2.46.4
* [FIX] Frieren's winter outfit: cleaner sleeve and elbow outlines in the page turn, and the chest wood no longer runs into the edge of her sleeve.

= 2026-12-18 =
* v2.46.3
* [FIX] Frieren's winter outfit: cleaner hand, sleeve and chest outlines in the page turn, and the chest corner no longer shifts between poses.

= 2026-12-17 =
* v2.46.2
* [IMPROVED] Frieren's winter outfit: a new, smoother page turn. She glances at the page as she turns it, and the book cover no longer moves.

= 2026-12-16 =
* v2.46.1
* [FIX] Frieren's winter outfit: her face and ears now have the same skin tone as her regular outfit, and her eyes are the regular eyes in every frame.

= 2026-12-16 =
* v2.46.0
* [NEW] Frieren's winter outfit: a full shell with a scarf and a long white coat. Point her Image (shell) URL to shell/Frieren-winter/ to use it.
* [NEW] In the winter outfit she looks up from her book now and then, and alternates it with page turns while reading. Talking to her or opening chat stops it at once.

= 2026-12-14 =
* v2.45.1
* [FIX] The balloon no longer reopens after a chat during ひと休み or 読書に集中.
* [DOCS] The ghost creation guide covers dungeon.json, titles.json and the dungeon style setting.

= 2026-12-13 =
* v2.45.0
* [NOTE] Finish any open dungeon run before updating: an administrator run started on 2.44.0 and not yet saved is discarded. Saved progress is not affected.
* [NEW] Eleven strong enemies in the dungeon, decided by level, with first-win titles and ten exclusive folk spells. Too low a level only sends you back to the entrance.
* [NEW] Something new waits on B10F once you have cleared it, and nameless demons join the ordinary rooms.
* [NEW] A record of defeated enemies in the dungeon and on the Adventurer Record page, and seventeen new titles.
* [NEW] Gift: a bag of gold coins. Expression: disgust.
* [CHANGE] The hidden menu is now called Secret Grimoire everywhere.

= 2026-12-13 =
* v2.44.0
* [NEW] Dungeon Exploration in the Sealed Grimoire: three areas over ten floors, folk spells, keys, the Archive Keeper's question about your site, and optional AI narration with daily limits.
* [NEW] Administrator progress saved to the WordPress account and checked on the server; visitors keep theirs in the browser.
* [NEW] Titles for administrators, announced with a fixed line; the equipped title can come up in the administrator's chats.
* [NEW] Admin page "Adventurer Record" with status, folk spells, titles, recent runs, settings and reset.
* [FIX] Opening the grimoire for the first time on a page no longer leaves an empty menu when AI is off.

= 2026-12-12 =
* v2.43.0
* [NEW] Sealed Grimoire: a hidden menu opened by typing /frieren, with story replay, a per-visitor balloon colour and typing speed, a Mana Sense reading of site activity, and tea and reading timers.
* [NEW] Character packages can give the grimoire their own voice with grimoire.json.
* [NEW] REST routes /grimoire/opening, /grimoire/pulse and /grimoire/pulse/reading.

= 2026-12-10 =
* v2.42.2
* [FIX] Delayed auto-talk lines, security broadcasts, page-aware replies and first-visit greetings no longer overwrite the chat bubble after chat opens.
* [FIX] Auto talk no longer stops when a page-aware reply fails after the admin return greeting.
* [TWEAK] OpenAI chat skips a tool with an invalid schema (and retries once without a tool OpenAI rejects) instead of failing the whole request.

= 2026-12-09 =
* v2.42.1
* [FIX] Administrators get LLM auto-talk lines again on WordPress 7.2 (a tool schema with a property named "type" was broken before it was sent).
* [TWEAK] Auto talk and touch reactions no longer offer ability tools to the LLM.
* [TWEAK] /nextmsg replies say whether a line came from the LLM or the built-in list, and failed AI calls log a short summary without WP_DEBUG.

= 2026-12-07 =
* v2.42.0
* [NEW] The character greets a returning admin by how long they were away (1, 3, 7, 30 or 90 days), set per character in dynamics.json.
* [TWEAK] Security and crawler reactions wait for the third auto-talk line, play at most once per visit and at most once every 30 minutes site-wide.
* [TWEAK] Turnstile blocks are counted per hour on the Bot Blocker settings page.

= 2026-12-01 =
* v2.41.2
* [SECURITY] Chat replies are escaped before Markdown is rendered, and links must resolve to http(s).
* [FIX] Ollama sends num_ctx on every chat path and refuses tool arguments that are not a JSON object.
* [FIX] Frieren's gift picker is removed on character switch, and "next line" turns the page again after chat.
* [TWEAK] Bot Blocker rate limit is off by default (saved values are kept); the LLM settings page flags API keys that can no longer be decrypted.

= 2026-11-25 =
* v2.41.1
* [TWEAK] Story Talk lines are shown in a deeper shade of the dialog theme's link color, so a story reads apart from normal lines.
* [TWEAK] Frieren's story lines are paced about 15% slower.

= 2026-11-21 =
* v2.41.0
* [NEW] Story Talk: a story line can set its own pause_ms to replace the length-based pause after it.
* [TWEAK] Frieren waits 3 seconds after her flying kiss, and her story lines are paced about 20% slower.

= 2026-11-21 =
* v2.40.2
* [FIX] Gifts no longer fail with "会話履歴の形式が正しくありません" once the history contains a double quote or backslash.
* [FIX] Chat, page-aware talk and greetings no longer silently drop the whole history in the same case.
* [FIX] Backslashes and line breaks in chat history are kept as they are.

= 2026-11-21 =
* v2.40.1
* [NEW] Frieren's sixth story, "flower_field_magic".
* [TWEAK] Frieren's story lines follow each other about 40% sooner.

= 2026-11-21 =
* v2.40.0
* [NEW] Story Talk: characters can tell short handwritten stories during Auto Dialogue; Frieren tells five.
* [NEW] Frieren's good_mood expression.
* [TWEAK] Random built-in lines come from a shuffle bag, so they no longer loop over the same few lines.
* [FIX] mpuDisplayBuiltInMessage() no longer mixes up its callback and speed arguments.

= 2026-11-12 =
* v2.39.2
* [TWEAK] sleep_mode.json wake_reaction_emoji accepts a list and picks one at random; Frieren may look sleepy, upset, angry or puzzled when woken.

= 2026-11-12 =
* v2.39.1
* [FIX] An expression now appears with the first line after waking the character.
* [NEW] Optional sleep_mode.json key wake_reaction_emoji: the expression shown on waking when the reply has none, and with the built-in fallback lines.
* [TWEAK] Frieren's wake-up lines vary more.

= 2026-10-29 =
* v2.39.0
* [NEW] Supports Gemini 3 models; new installs default to Gemini 3.5 Flash-Lite, since Gemini 2.5 Flash is no longer available to new API keys. Gemini 3.8 Flash is also listed.
* [NEW] Supports Claude Sonnet 5.5, Haiku 5.5 and Opus 5.5; new installs default to Claude Sonnet 5.5. Older Claude models are labelled legacy. Existing sites keep their current models.
* [FIX] Claude requests no longer send a temperature to models that reject it (Opus 4.7 and later, Claude 5), and Claude 5 replies have room to think before answering.
* [FIX] Asking for something that runs a tool with no arguments, such as /visitor-info, no longer fails on Claude or Gemini.
* [FIX] The Gemini and Claude connection tests wait up to 60 seconds, and the Claude test reads the reply correctly on newer models.
* [NEW] The update screens show Frieren as the plugin icon (from the next update after this one).

= 2026-10-28 =
* v2.38.3
* [NEW] Admins see a warning when the OpenAI model used for chat or the diary retires on 2027-01-14, with a link to the page where it can be changed. The plugin does not change the model itself.
* [FIX] Expression tags written with spaces or a trailing period, such as [ laugh ] or [laugh.], now switch the expression and disappear from the text while a reply is streaming. Unknown tags and Markdown links are kept as text.
* [SECURITY] Provider HTTP errors no longer write the prompt, the provider's reply or (for Gemini) the API key to the PHP error log; only a one-line summary is logged.

= 2026-10-27 =
* v2.38.2
* [FIX] The character no longer calls visitors by the admin's name. The admin's name and birthday, and lines meant for the admin, are only used while the admin is logged in.

= 2026-10-16 =
* v2.38.1
* [FIX] Fullwidth expression tags such as 【laugh】 now switch the expression and disappear from the text while a reply is streaming, matching the saved history.

= 2026-10-15 =
* v2.38.0
* [NEW] Supports GPT-6 Luna and recommends it on the LLM and diary settings pages; new installs default to it. GPT-4o and GPT-4.1 (including mini) retire on 2027-01-14 and are labelled with that date. Existing sites keep their current model.
* [NEW] gpt-5.6-luna works when entered as a custom model.
* [FIX] Made-up expression tags such as [smile] no longer appear in AI replies; other bracket text and the character's own tags are unaffected.
* [FIX] Greetings and touch, decoration and gift reactions now fill the same prompt placeholders (site name, time and so on) as chat.
* [FIX] The chat lock is released if preparing a visitor's message fails, so the next message is not refused as busy.

= 2026-10-13 =
* v2.37.4
* [FIX] Switching characters while the dialogue was still loading no longer lets the previous character's retry speak on, or close the message box of, the new character.

= 2026-10-12 =
* v2.37.3
* [FIX] Switching characters while a dialogue file, an AI line or a fallback line was still on its way no longer shows the previous character's line on the new one.
* [FIX] Clicking two characters in a row keeps the one clicked last.
* [CHANGE] The dialogue API's msgall now matches the number of lines actually returned.

= 2026-10-12 =
* v2.37.2
* [FIX] On sites with several characters, AI chat now answers as the character the visitor switched to, not the admin's character.
* [FIX] A reply that arrives after the visitor switched characters is no longer shown on the new character.
* [CHANGE] The AI is told what each of the character's expressions looks like, so rarely used expressions show up more often.
* [FIX] Built-in dialogue: the same line with different expression tags is kept, and no stray space is left before punctuation where a tag was removed.
* [CHANGE] Frieren's dialogue has more expression tags and fewer typos.

= 2026-10-11 =
* v2.37.1
* [FIX] With AI dialogue on, the character resumes talking on her own after greeting a first-time visitor, instead of staying silent until the visitor clicks something.

= 2026-10-09 =
* v2.37.0
* [NEW] Built-in TXT and JSON dialogue can show the character's expression without AI: end a line with a tag such as [laugh]. The tag is hidden from the text.
* [CHANGE] After switching characters, expressions come from the character on screen, and a previous character's expression can no longer appear late.
* [CHANGE] The previous expression is cleared when the next line appears, even if the new line has no tag.
* [CHANGE] Built-in lines no longer get an expression guessed from their words; only an explicit tag shows one.

= 2026-10-08 =
* v2.36.2
* [FIX] Without AI, the message box no longer opens empty under the thinking bubble on page load; it appears together with the first line.
* [FIX] Without AI, pressing OK no longer makes the message box flash; it fades out fully before the next line.

= 2026-10-08 =
* v2.36.1
* [CHANGE] The IP blocklist on the Bot Protection page shows a count, a search box and the ten most recent blocks instead of every address; the full list is under "Show all".
* [FIX] The documentation link on the Extend page no longer leads to a missing page.
* [CHANGE] The Extend page's JavaScript area now describes accurately what it does and which events it can use.

= 2026-10-07 =
* v2.36.0
* [NEW] Dialogue color theme setting (Settings → General → Style Settings): Traveler's Grimoire (default), Sapphire, Crimson or Forest. Only colours change; layout and controls stay the same.
* [CHANGE] Links in the message box are a little darker in every theme so they stay readable over dark pages.

= 2026-10-07 =
* v2.35.1
* [CHANGE] The message box is back to the old box's width.
* [CHANGE] The OK button is now a small bobbing ▼ cursor on the box's bottom edge, and Cancel a small × on its top edge.
* [FIX] The magic circle sits evenly between the top and bottom edges when the line is short.
* [FIX] English lines are no longer stretched to fill the box.

= 2026-10-06 =
* v2.35.0
* [CHANGE] The message box is redrawn as a parchment pixel-art frame, with the character's name on a plate along its top edge.
* [CHANGE] OK and Cancel are small plates on the box's bottom edge: Cancel on the left, OK on the right.
* [CHANGE] A faint magic circle turns slowly in the corner of the message box. It stays still if your system asks for reduced motion.
* [FIX] The "thinking" and "responding" label no longer covers the first line of text.
* [FIX] Japanese and Chinese text now has the same margin on both sides.
* [FIX] Frieren: the top of her right hair tuft is no longer cut off, a stray dot beside her left tuft is gone, and her left shoulder has the same trim as her right.
* [CHANGE] Removed the message box's old PNG images.

= 2026-10-05 =
* v2.34.1
* [FIX] A character you created whose name contains "Frieren" no longer shows up blank.
* [FIX] Character images with the same name in different formats (for example PNG and WebP) are shown as separate frames again.
* [CHANGE] Removed seven image files the plugin no longer uses.

= 2026-10-05 =
* v2.34.0
* [CHANGE] Frieren and her decorations are now drawn in SVG, so she stays sharp at any zoom or screen density.
* [FIX] Frieren's animations no longer leave a faint ghost of the previous frame.
* [FIX] Decorations behind Frieren can be clicked again where only her transparent margin covers them.
* [FIX] Switching away from Frieren no longer leaves her touch zones or late-loading images on the next character.
* [CHANGE] A character's shell folder may contain SVG images. ZIP upload still accepts only PNG, JPG, GIF and WebP.

= 2026-10-02 =
* v2.33.3
* [FIX] Closing chat no longer leaves a "thinking", "error" or "busy" label on screen over the character's ordinary lines.
* [FIX] Sending a new message clears the previous error label right away instead of showing it next to the new waiting line.
* [FIX] A chat request you walked away from no longer flashes a "timeout" label later.
* [CHANGE] /help only lists /reset and /clear for administrators, the only users they work for.
* [CHANGE] The documentation was checked against the plugin and corrected, including the character-image layout for ZIP uploads.
* [CHANGE] The plugin now declares its license as GPLv2 or later.

= 2026-10-02 =
* v2.33.2
* [FIX] Opening chat while she was about to say something no longer drops her line into the chat box. It is remembered in the conversation, just not shown.
* [FIX] A chat reply that arrives after you close or reopen chat no longer appears on the new screen, and no longer breaks the next message when chat history checking is strict.
* [FIX] Closing and reopening chat quickly no longer leaves the OK button stuck, doubles her goodbye line, or cuts short a gift reaction still in progress.
* [FIX] Auto talk no longer stays silent for a long time after she has commented on the page you are reading.
* [FIX] Opening chat just as her message box was fading out no longer hides the chat box.
* [FIX] Connection errors from the AI provider are no longer shown to visitors as raw technical messages in streamed chat.
* [CHANGE] The thought bubble's border is slightly thicker.

= 2026-09-10 =
* v2.33.1
* [FIX] Waking her from sleep no longer leaves her quiet for the rest of your visit. She would say her wake-up line and then stop, and only clicking OK a second time got her talking again.
* [CHANGE] The thought bubble and its little tail are drawn as vectors instead of images. They stay sharp at any zoom or screen density, and the two files together drop from about 8 KB to under 700 bytes.

= 2026-09-09 =
* v2.33.0
* [CHANGE] The three buttons under the character are drawn as vector graphics instead of bitmap images. They stay sharp on high-resolution screens, and the page loads five fewer files.
* [CHANGE] The drawings are measured from the old images rather than redrawn by eye, down to the soft shadow the artwork casts to its left, so the buttons look the way they always did.
* [CHANGE] They also hold up on dark themes now. The old images only ever suited a light page; the vectors carry the original's own translucency, so the rings stay lighter than the disc whatever colour sits behind them.
* [CHANGE] The buttons now carry proper labels for screen readers, instead of being three links of invisible text.

= 2026-09-07 =
* v2.32.3
* [CHANGE] Reaction prompts are short mood cues again -- pleased, a little surprised, interested, hiding it badly. They had grown into instructions telling her to weigh whether she had eaten, whether to discuss taste or appearance, whether to read the book now or later. She works that out from the item and the conversation, and the reply reads as a reaction rather than an arranged answer.
* [CHANGE] More of them, so repeats stay varied: food 4 to 12 cues, gifts 4 to 10, favourites 4 to 8. New ones include a pause before answering, saying a little more than usual, and a reaction that surfaces a beat late.
* [FIX] A favourite-item cue that only made sense for an object no longer appears when you hand her food.
* [CHANGE] A brief "thanks, I was just getting hungry" is no longer treated as a failure. What matters is that she answers what you actually said.

= 2026-09-07 =
* v2.32.2
* [CHANGE] She now follows the conversation even when the alternative was not wrong. Hand her a pudding after asking whether she had lunch and the reply is about lunch; the internal prompt used to let her drop a suggested angle only when it clashed with what you said, so an angle that was merely beside the point still won. Anything that fits the moment better now takes precedence.
* [CHANGE] A favourite item no longer obliges her to comment on the item itself. The line about what she likes about it appears when there is room for it, not every time.
* [TEST] A guard against the item remark becoming mandatory again.

= 2026-09-04 =
* v2.32.1
* [FIX] The ✅ button now sends the gift while the picker is open. Only Enter had been wired to it, so writing a note and pressing the button sent the note as an ordinary chat message and quietly dropped the item -- and pressing it with an empty box did nothing at all. Present since gift messages arrived in v2.29.0.
* [FIX] She no longer invents a warning you never gave. Handing over food with no note and no prior conversation could produce "let me check it does not taste odd before eating": the prompt mentioned a possible warning even on turns where you had said nothing, and the character filled in the missing source herself. The permission to taste stays; the exception now appears only when you actually had somewhere to say it.
* [FIX] Touch and decoration reactions carry the same anti-screenplay guard as gift replies, so a quoted line in a future reaction prompt cannot drag the whole conversation into script format.

= 2026-09-04 =
* v2.32.0
* [NEW] ハンバーグ joins Frieren's gift picker: a warrior's dish from Eisen's homeland, with seven appearance variants and a Stark memory to draw on. Deliberately not marked a favourite -- the pudding stays her one real favourite.
* [FIX] Gift replies stopped saying anything. v2.31.0 fixed the character inventing your motives, but in the same pass it left her unable to mention what she was holding: the grimoire would not say what kind of book it was, and food drew a bare thank-you. Tasting food and looking inside an openable gift are now plainly allowed rather than left for her to adjudicate, and telling her not to eat or not to open something still stops her.
* [FIX] Reaction lines have something to say again. Two of them had been reduced to "say a short thank-you", which is what you got. Every line now carries a hook -- the item, a memory, what she plans to do with it -- and lines that lean on the conversation fall back to the item when there is no conversation yet.
* [CHANGE] The pudding is no longer the same picture every time: seven appearance variants, all checked against the artwork you see in the picker.
* [CHANGE] She may now leave out whatever does not fit -- taste, contents, thanks, the gesture -- and fill in small details herself, while your motive, where you got it and what you knew remain yours alone.
* [TEST] Catalog tests extended to the three-item catalog, the first non-favourite item, both permissions with their binding exceptions, and a guard against reaction lines collapsing back into a bare thank-you.

= 2026-09-03 =
* v2.31.0
* [FIX] Gift and feeding reactions now see the conversation they happen in. The gift endpoint already received and stored the chat history but never passed it to the model, so handing the character something mid-conversation was, from her side, an isolated event -- saying "this is a thank-you gift" a turn earlier could not affect the reply. Gifts now use the same 20-message window as normal chat.
* [FIX] The character no longer invents a reason you never gave. Fact, motive and stage direction were concatenated as equally binding instructions, so a randomly drawn "wonder why they picked this" could override you plainly saying you had no idea what the item was. Each source now has a defined scope, and what you say this turn wins over an earlier turn.
* [FIX] Food is no longer eaten by decree -- warning that something may be off now stops her tasting it -- and the grimoire no longer asserts its contents, or that she has already opened it, as established fact.
* [FIX] Repeat gifts stop replaying word for word. The old path ran through the API response cache, and the pudding has no variants, so its prompt had only 8 possible forms. The new path is not cached.
* [CHANGE] Four gift and feeding reaction lines rewritten: they presupposed either a deliberate choice on your part or an action already completed. The reaction angle is drawn before your message is read, so it cannot assume anything about you.
* [DEV] New `mpu_mcp_tools_for_llm` filter withholds tool definitions from a single call without changing anyone's permissions. One-shot reactions use it.
* [TEST] Added a gift transport smoke test to `npm run verify`, guarding the controller wiring that unit tests cannot reach.

= 2026-09-01 =
* v2.30.0
* [NEW] Chat scroll no longer chains to the page. Reaching the end of the chat log now stops there instead of scrolling the article behind it.
* [NEW] Keyboard focus is visible on the dock buttons again, via `:focus-visible` — no focus ring on mouse clicks.
* [NEW] `prefers-reduced-motion: reduce` now disables the think-bubble slide-in and the gift picker hover scale. The thinking indicator keeps a static ellipsis so it stays distinguishable from idle.
* [CHANGE] Frontend stylesheet modernized: colours resolve from internal custom properties, `!important` is down from 81 to 4 (each with a documented reason), and dead rules were removed. Deliberately no layout change — screenshots across five scenes are byte-identical before and after.
* [NOTE] The `--mpu-internal-*` custom properties are internal implementation, not a theming API, and may be renamed at any time.
* [TEST] Added a Playwright visual-regression harness with per-scene state guards, and wired Stylelint into `npm run verify`.

= 2026-08-05 =
* v2.29.0
* [NEW] Visitors can attach a message to a gift. Type in the chat box before picking an item and both are sent as one `give` event, so the character reacts to the item and to what was said in a single reply. `POST /touch/give` takes an optional `message` field, sanitized and capped at 500 UTF-8 characters; an empty message leaves the existing gift flow unchanged.
* [NEW] The gift picker stays open while the chat input is focused, so the order is 🎁 open → type → click the item. Enter inside an open picker sends the displayed gift.
* [FIX] Replies no longer drift into `「line」action「line」` screenplay format. Quoting the visitor message with corner brackets demonstrated that format to the model, and the history anchor replayed it into ordinary chat. The prompt block and stored anchor are now label-delimited with no corner brackets.
* [TEST] Added gift-message unit coverage plus a frontend smoke test for the send contract, failure restore, and concurrent-give blocking.

= 2026-07-20 =
* v2.28.0
* [NEW] Item catalog (`items.json`) entries support an optional `variants` list. When present, `/touch/give` picks one at random and substitutes it into the item prompt's `{variant}` placeholder, so a single gift or food item yields varied, content-aware reactions instead of one fixed line. Variants are sanitized and de-duplicated; unresolved `{variant}` placeholders are stripped before reaching the LLM.
* [NEW] Frieren's `魔導書` gift ships 10 distinct variants so repeated gifting no longer returns the same reaction.
* [DOCS] Added the missing `items.json` format section (including `variants`) to the Character Creation Guide.
* [TEST] Extended item-catalog coverage for variant sanitization and prompt/`{variant}` pairing.

= 2026-07-16 =
* v2.27.7
* [FIX] Synchronous chat, SSE chat, and administrator MCP diagnostics now store checksums from the same full 40-entry transport history used for verification, while the LLM context remains capped at 20 entries.
* [FIX] Each page instance now generates an independent checksum session ID, so duplicated tabs cannot reuse the `sessionStorage` ID copied by the browser.
* [TEST] Expanded checksum-window and duplicated-tab regression coverage; the complete verification suite passes.

= 2026-07-15 =
* v2.27.6
* [FIX] Legacy LLM provider, model, and Ollama replacement settings now migrate from raw stored options before defaults are merged; resetting settings no longer passes an undefined value to the migration helper.
* [FIX] Browser persistence, REST transport, checksum store, and checksum verify now share the same 40-entry raw-history boundary, preventing long chats and gift/auto-talk interleaving from drifting.
* [SECURITY] Gift provider diagnostics are logged server-side and replaced with the existing localized generic error for visitors.
* [TEST] Added production-shaped migration/reset coverage and checksum transport-window regression tests.

= 2026-07-09 =
* v2.27.5
* [NEW] uninstall.php: deleting the plugin now removes the `mp_ukagaka` option (including encrypted API keys), diary bookkeeping options, `mpu_*` transients (session tokens, rate-limit counters, API cache), `mpu_stats_*` / `mpu_chat_lock_*` options, the integrated bot-blocker data (banned-IP list, DB version, logs table), and unschedules both daily cron events. Deactivation now also clears the `mpu_daily_diary_check` cron.
* [FIX] Slimstat integration: self-directed REST calls no longer hardcode `sslverify => false`; they default to verified TLS and delegate overrides to the standard `https_ssl_verify` / `https_local_ssl_verify` filters, matching the streaming HTTP client.
* [CHORE] Legacy AI option keys (`ai_provider`, `ai_api_key`, `gemini_model`, `openai_*`, `claude_*`, `ollama_replace_dialogue`) are no longer seeded in defaults nor mirrored on save; leftover values migrate to the `llm_*` keys on the next admin save and the duplicates are removed. Reading paths keep backward compatibility.
* [CHORE] PHPCS baseline check is green again: fixed the 7 findings introduced with v2.27.3 while keeping natural CJK comment punctuation via scoped suppressions.

= 2026-06-30 =
* v2.27.4
* [FIX] Checksum mismatch during normal conversation: the integrity checksum only counts `type="chat"` assistant messages, but the history window was sliced from the last N *raw* entries before filtering, so interleaved `give`/`auto_talk`/`synthetic` messages could evict an older `chat` reply and make store/verify clip different messages. The slice now normalizes, filters to checksum messages, then takes the last N — so gifts and auto-talk no longer push chat replies out of the window. All store/verify paths share this helper; short histories are byte-identical to before.

= 2026-06-29 =
* v2.27.3
* [I18N] Built-in expression-tag instruction (`mpu_build_emotion_tag_instruction`) was Traditional Chinese while every other built-in prompt is Japanese; translated to Japanese with character-neutral examples. Behavior unchanged.
* [FIX] Gift requests no longer show a false "（…通信状況が良くないみたいだ…）": the synchronous `/touch/give` had a 30s front-end timeout equal to the back-end provider's 30s timeout, so a slow-but-successful generation tripped a front-end abort. Raised the gift timeout to 45s, set retries to 0 (non-idempotent POST), and split the error branch so structured back-end errors surface instead of all reading as connection failures.
* [FIX] Checksum mismatch on gift replies: a `give` assistant reply was mislabeled `chat` by some checksum-store paths (hand-written allowlists in `class-mpu-rest-dialog.php` and `akismet-integration.php` were missing `give`), so a normal conversation containing a gift could log a checksum mismatch. Consolidated all message-type allowlists onto the shared `MPU_Chat_History_Service` normalizer so store and verify match.

= 2026-06-22 =
* v2.27.2
* [FIX] Initialization race: on slow connections an LLM reply (startup, first-visit greeting, or page-context) could be written into the main dialog box before the character and box finished initializing, so text appeared abruptly or already half-typed once visibility was released. These auto-responses now defer rendering until a shared visual-ready signal fires (one-shot latch with a 12-second fallback that force-reveals visibility only, never overriding a visitor's hidden-dialog preference), while the LLM request itself still goes out early. Each flow re-checks its competing-flow guards after the wait so a later flow is not overwritten.
* [FIX] A greeting skipped by a competing flow no longer consumes the first-visit cookie, so a later page load can retry it; page-context defensively releases its own locks when it skips.
* [FIX] `loadImages()` left the main box hidden when the last animation frame finished via `onerror` (multi-image characters whose last-completing frame failed); visibility is now released from both completion branches.
* [FIX] Gift/feeding: `/touch/give` verifies the submitted chat history before writing its integrity checksum (audit-mode no-op today; gates tampered history under future block mode), and the gift reaction holds its input lock until the typewriter finishes so a reply cannot be interrupted by a second gift or auto-talk.

= 2026-06-19 =
* v2.27.1
* [I18N] Add the gift/feeding strings to the translation catalog — the four `/touch/give` error messages, the localized history anchor (`（%sを差し出した）`), the picker label, and the carousel previous/next labels. They were missing from the `.pot`/`.po`/`.mo` files, so non-Japanese sites showed Japanese and the backend-owned "localized anchor" fell back to Japanese. The carousel nav labels are now passed through `wp_localize_script` so they are translatable instead of hardcoded. Traditional Chinese and English translations added; `.mo` files recompiled.

= 2026-06-18 =
* v2.27.0
* [FEATURE] Gift / feeding system: a 🎁 picker by the chat input lets visitors hand the character gift or food items. Each item drives an LLM reaction — food is eaten with a taste comment, gifts are accepted with thanks, and `favorite` items get an extra-delighted reaction — rendered through the existing emotion-tag/APNG pipeline. Reactions are recorded in the session observation buffer (ghost-agnostic `item` type with per-item dedupe) and chat history, so later chat can refer back to what was given. New `POST /mp-ukagaka/v1/touch/give` on `MPU_REST_Touch` with an independent rate limit, a ghost-agnostic `items.json` catalog read by `personality-items.php` (image-filename whitelisting), and a backend-owned synthetic history anchor + checksum write for front/back history parity. Frieren ships with メルクーアプリン (food) and 魔導書 (gift).
* [UI] The gift picker is a single-item carousel (prev/next buttons, arrow keys, touch swipe, position counter) with image-first thumbnails and a text fallback; the picker button gains an explicit hover state.
* [FIX] Frontend interaction lock now routes gift/decoration/touch through the core `mpuSetMessageBlocking()` channel instead of `window.mpuMessageBlocking`, so a gift can no longer be sent while chat/context holds the lock (and vice versa).

= 2026-06-16 =
* v2.26.0
* [FEATURE] Daytime nap: characters can take an after-lunch nap (default window 12:30–13:30) in addition to nighttime sleep. It is probability-based (~2–3 times a week) with a variable 30–60 minute length, and is temporary like deep sleep (refreshing keeps the character asleep). `mpu_is_deep_sleep_time()` returns true during a nap, so reduced auto-talk frequency, dream lines, touch/wake reactions, and weight adjustments all apply automatically. Added `mpu_get_daily_nap_window()` and `mpu_is_nap_time()` in `llm-context-builder.php`.
* [FEATURE] Nap flavor: `sleep_mode.json` gains a `nap_dreams` pool and `wake_reaction_prompts.nap`; the frontend wake fallback (`ukagaka-chat-wake.js`) gains nap-specific lines. The temporary-wake message distinguishes "昼寝中" from "深い眠り中".
* [CONFIG] Per-character `nap` block under `sleep_settings` in `manifest.json` (off by default; partial configs deep-merge onto defaults). Frieren ships with nap enabled (12:30–13:30, p=0.4, 30–60 min).
* [REMOVED] The zero-byte `ukagaka-chat.js` compatibility shell from the 2.25.7 chat split is deleted and the `mpu-chat` script handle is no longer registered; former dependents now use `mpu-chat-send`. Third-party scripts depending on `mpu-chat` must switch to `mpu-chat-send` (or another `mpu-chat-*` handle).

= 2026-06-11 =
* v2.25.7
* [REFACTOR] A-2 frontend split: boot globals and bootstrap logic moved out of `frontend-functions.php` into the enqueue flow; Frieren runtime split into `frieren.js` / `frieren-animation.js` / `frieren-interactions.js` / `frieren-decorations.js`; `ukagaka-chat.js` split into seven focused modules (history, mode, format, SSE, send, events, wake) with a zero-byte compatibility entry. Production bundle output is byte-identical to the pre-split build.
* [PERF] Frieren personality scripts are now bundled into `ghost/Frieren/dist/frieren-bundle.min.js` (about 60 KB down to 28 KB, four HTTP requests down to one). `SCRIPT_DEBUG`, non-Frieren personalities, or a missing bundle file fall back to the original per-file manifest enqueue, so third-party ghosts are unaffected.
* [FIX] SSE graceful degradation: when the server lacks php-curl, chat falls back to the synchronous endpoint automatically instead of showing visitors a streaming error.
* [FIX] Initial system bubble wait extended from 6 to 12 seconds so slow first-visit asset loads no longer show the bubble before the character appears.
* [NOTE] Custom `extend.js_area` still runs after the MP Ukagaka bootstrap but is no longer a synchronous `<head>` inline script; code that depended on `<head>`-time execution should wait for DOM ready.
* [DOCS] English documentation under `docs-en/` is now the single canonical source; `docs/` and `docs-jp/` copies were removed.

= 2026-06-10 =
* v2.25.6
* [SECURITY] API Key Encryption (AES-256-GCM): New API keys are now stored with authenticated AES-256-GCM (`mpu_enc2:` prefix). Removed the weak obfuscation fallback and the insecure site-URL-derived key path; encryption now fails closed (refuses to store) when AUTH_KEY or OpenSSL/GCM is unavailable. Legacy `mpu_enc:` / `mpu_obf:` / plaintext values still decrypt and re-encrypt to GCM on the next settings save.
* [SECURITY] LLM Prompt Debug Logging: Full system/user prompt and conversation dumps are no longer emitted by `WP_DEBUG` alone. They now require an explicit opt-in via the `MPU_DEBUG_LLM` constant or the `mpu_debug_llm_prompts` filter, preventing prompt assets and conversation PII from leaking into debug logs.

= 2026-06-10 =
* v2.25.5
* [FIX] Touch API Session Token Guard: The `/touch/decoration` and `/touch/zone` endpoints now enforce the same session token validation as the Chat system, preventing unauthorized API calls.
* [FIX] API Cache Key Integrity: Fixed `mpu_generate_cache_key()` to include `model`, `language`, and `max_tokens` in the hash computation, ensuring that configuration changes do not falsely hit stale cache entries.
* [FIX] Deep Merge for Options: Fixed the shallow merge issue in `mpu_get_option()` for nested settings like `bot_blocker` and `extend`. New default values for nested arrays are now correctly preserved during updates.

= 2026-06-09 =
* v2.25.4
* [IMPROVE] Weather rain labels now account for Open-Meteo `precipitation_sum`: tomorrow forecast labels are upgraded when 24-hour rainfall indicates stronger continuous rain, avoiding heavy accumulation being described as drizzle.
* [FIX] Current weather keeps the live WMO code instead of being upgraded by the daily total; the context still includes the day’s accumulated rainfall so the character understands real rain intensity without overstating the current moment.
* [IMPROVE] Adjusted extreme-rain wording and rewrote one Frieren bot-detection template to remove a contradictory metaphor.
* [DOCS] Updated the Gift/Feeding implementation plan with code-verified follow-up notes.

= 2026-06-08 =
* v2.25.3
* [FIX] Emotion tag leak on security-event responses: the `check-spam-event` endpoint (Turnstile, Akismet spam, Moelog Bot Blocker, bot alert, AI crawler, visitor pulse) returned raw LLM text without normalization, so supported `[tag]` markers (e.g. `[smirk]`) leaked into the dialogue box after 2.25.2 removed frontend stripping. All six event branches now route through `mpu_finalize_spam_event_response()`, which normalizes the message, stores the checksum from the cleaned text, and returns `emoji` / `emotion_tags` / `primary_emotion_*` — keeping display/history/checksum aligned (§13.2). Added `SpamEventResponseTest` for the AI-crawler path.

= 2026-06-08 =
* v2.25.2
* [FIX] Emotion tag display leak (proper fix): moved the 2.25.1 stripping from the frontend `mpu_typewriter()` boundary back into the backend response normalizer and reverted the frontend strip, so display/history/checksum text stays aligned. The normalizer now also handles common variants — inner whitespace, trailing punctuation, and full-width brackets `【tag】` / `［tag］` (e.g. `[ thinking ]`, `【thinking】`, `[thinking…]`). Still gated by the supported list; unknown tags are preserved and Markdown links are protected.

= 2026-06-06 =
* v2.25.1
* [FIX] Emotion tag display leak: supported `[tag]` markers (e.g. `[thinking]`, `[laugh]`, `[sigh]`) are now stripped from visible text at the `mpu_typewriter()` boundary, so page-awareness, first-visit greeting, bot/event responses, and fallback dialogue no longer show raw tags. APNG expression selection is unaffected (it is driven by the separate emoji field, not the display text).
* [FIX] Frieren prompt nudge: removed literal tag examples from `ghost/Frieren/emoji-keywords.json` metadata so the model is no longer encouraged to copy `[thinking]` / `[laugh]` / `[sigh]` strings into replies; the tag syntax guidance stays in `expression_tag_policy`.

= 2026-05-31 =
* v2.25.0
* [NEW] Emotion tag response pipeline: AI responses can use inline `[tag]` expression markers. The response normalizer keeps display/history/checksum/TTS text aligned while extracting emotion tags into structured data.
* [NEW] Frieren expression prompt: Frieren now declares supported emoji tags in `manifest.json`, and prompts use inline `[tag]` style instead of trailing `[表情:xxx]` instructions while retaining backward-compatible parsing.
* [IMPROVE] SSE streaming parser: split tags and think blocks are handled across chunks, Markdown link false positives are avoided, and explicit streamed emotion tags are not overwritten by keyword guessing at completion.
* [IMPROVE] Think bubble placeholders: system placeholders such as `えっと` and `何を話せばいいかな` render in the character-side think bubble instead of the main dialogue box. Touch, decoration, and initial loading flows no longer flash empty dialogue boxes or leave stale placeholder state.
* [NOTE] Ollama reasoning (`message.thinking`) integration was tested and reverted because `num_predict` is shared by reasoning and final content. The think bubble UI remains dormant until provider reasoning can be budgeted safely.

= 2026-05-29 =
* v2.24.1
* [FIX] Observation decoration names: touched decoration slugs are now resolved to readable names before observation context is injected, so characters can mention the actual touched item.
* [TOOLING] Added PHPCS baseline workflow, wired lint:phpcs into verification, aligned PHPCS with the PHP 7.4 support floor, adopted repository line-ending policy, and refreshed the baseline after EOL normalization.
* [I18N] Added English translations for previously Japanese-fallback console/UI strings, refined Japanese log wording, aligned Frieren decoration fallback dialogue, fixed the missing "を" particle in the thinking placeholder path, and recompiled all .mo catalogs.
* [DOCS] Refreshed developer documentation and restored visitor-info debug log sections.

== Screenshots ==

Visit the [Maintainer's Blog](https://www.moelog.com/) for screenshots and more information.
