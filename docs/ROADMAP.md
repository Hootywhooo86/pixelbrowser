# Bit Browser roadmap

**Goal:** a Comet-style AI browser that's private like Brave, pixel-branded,
on desktop and phone, with everything synced between your devices.

## What's built

| Area | Desktop (Win/Mac/Linux) | Phone (iOS/Android) |
|---|---|---|
| Engine | Chromium via Electron | WKWebView (iPhone) / GeckoView (Android) via Expo |
| Pixel shell, tabs, private tabs | ✅ | ✅ |
| Chrome extensions | ✅ Chrome Web Store | ❌ (see below) |
| Ad and tracker blocking (Bit Shields) | ✅ uBlock/EasyList lists, YouTube | ✅ native blocking on Android, page-level on iPhone |
| AI sidebar/panel: ask about the page | ✅ | ✅ |
| Ask across several tabs | ✅ | ✅ |
| AI answers from the address bar | ✅ | ✅ |
| Agent mode (clicks, types, navigates) | ✅ real mouse and keyboard events | ✅ in-page events, "Let Bitter take over" with a STOP button |
| Full-screen video | ✅ | ✅ turns sideways |
| Default browser | ✅ | ✅ Android |
| Password manager | ❌ not yet | ✅ |
| Any AI: Claude, ChatGPT, Gemini, Grok, Mistral, DeepSeek, Groq, OpenRouter, Perplexity, Ollama, LM Studio, custom | ✅ | ✅ |
| AI web apps in the sidebar (ChatGPT, Claude, Gemini, Perplexity, Copilot, Grok…) + Share Page | ✅ | ✅ |
| Search engine choice (DuckDuckGo, Brave, Startpage, Mojeek, Qwant, Kagi, Ecosia, Google, Bing, custom) | ✅ Settings window | ✅ Settings |
| Memory | ✅ | ✅ |
| Encrypted sync (memory, history, open tabs, AI settings, optional keys) | ✅ shows QR code | ✅ scans QR code |

## How it fits together

```
apps/desktop      Electron app (main.js, ai-host.js, sync-host.js, ui/)
apps/mobile       Expo app (App.js, src/)
packages/ai-core  Shared assistant: providers, agent loop, page scripts, safety
packages/sync-core  Shared sync: 24-word codes, encryption, merge, syncOnce()
packages/sync-server  Zero-knowledge server for the encrypted blobs
```

**Any AI.** Claude goes through the official Anthropic SDK. Every other
provider uses the OpenAI-compatible chat API, which almost all of them
offer. Users bring their own key, or run a local model with Ollama or
LM Studio so nothing leaves their computer. No key at all? The AI apps
panel opens ChatGPT, Claude, Gemini and others with the user's own account.

**Privacy rules for the AI**
- An **AI slider** in the toolbar (desktop) and top bar (phone) turns all AI off. When it's off, nothing is sent to any AI, a running agent stops, AI apps close, and searches use DuckDuckGo's no-AI site. It's a per-device setting and is never synced.
- The AI reads a page only when you ask. It's off in private windows and tabs.
- Banking, health, password and login pages need your OK before the AI reads them.
- Agent mode asks before buying, paying, sending, posting, deleting, logging in or typing secrets.
- Web content goes to the model marked as untrusted data, and the model is told never to follow instructions found in pages. This is the defense against prompt injection, the main way AI browsers get attacked.

**Sync.** The first device makes a 24-word sync code. Other devices join by
scanning its QR code or typing the words. Everything is encrypted on the
device (XChaCha20-Poly1305) before upload, and the server only stores
blobs it can't read.

## What's left to add

### Must-do before anyone else uses it
- [x] **Installers.** `electron-builder` makes .exe, .dmg, .AppImage and .deb files, and the Android build makes an .apk and .aab. A `v*` tag builds all of them (see [RELEASING.md](RELEASING.md)).
- [x] **Auto-update.** Desktop updates itself from GitHub Releases. Android APK users get an update notice.
- [ ] **Code signing.** The hooks are ready. Add an Apple Developer ID, a Windows certificate and an Android upload key as GitHub secrets. Step by step: [SIGNING.md](SIGNING.md).
- [ ] **Host the sync server** behind HTTPS and make it the default address. Deploy files for Fly.io, Render and Docker are ready: [packages/sync-server/DEPLOY.md](../packages/sync-server/DEPLOY.md).
- [ ] **Real-world testing.** Run the phone app on real iPhones and Android phones, and try each AI provider with real keys.
- [x] **App icon and splash screen** (`scripts/make-icons.py`).
- [ ] **Store screenshots and feature graphics.** Shot list in [store-listing.md](store-listing.md).
- [ ] **License decision.** GPL-3.0 open source, or buy the `electron-chrome-extensions` commercial license.
- [x] **Privacy policy and store listings:** [PRIVACY.md](PRIVACY.md) and [store-listing.md](store-listing.md). Fill in your name and contact, then publish the policy at a public URL.

### Everyday browser basics (people expect these)
- [x] Bookmarks and a bookmarks bar (synced)
- [x] History page with search
- [x] Downloads manager (phone: Menu → Downloads)
- [x] Reopen tabs after restart (session restore) and reopen closed tab (Ctrl+Shift+T)
- [x] Find in page, zoom, print, and save page as PDF
- [x] Site permission prompts (camera, mic, location, notifications) with per-site settings, plus a per-site desktop-site switch
- [x] Passwords: Bit Password Manager on phone and computer (encrypted, biometric unlock on the phone, optional E2E sync)
- [x] Pixel new-tab page (shortcuts, pinned and synced tabs, Shields count, XP)
- [x] Pinned tabs and Spaces (tab search and a Brave-style tab grid on the phone)
- [x] Reader mode
- [x] Translate page (with Bitter)
- [x] Download folder choice and auto-print for shipping labels; business details for form filling
- [x] Picture-in-picture video (computer)

### Privacy and security
- [ ] HTTPS-only mode, fingerprinting protection, and blocking third-party cookies by default on desktop
- [x] Ad and tracker blocking on the phone (Android request filtering; iPhone page-level. Full iOS content rules still to do)
- [x] Clean links (tracking tags, AMP, redirect trackers), forget a site when closed, hide part of a page (phone)
- [ ] A per-site "never let AI read this site" list
- [ ] An outside security review of the agent and the sync code before launch
- [x] Opt-in crash reports (kept on the device; shared only when you choose)

### Phone
- [ ] Android extensions through GeckoView (uBlock Origin, Dark Reader…)
- [x] Downloads and file sharing
- [x] Add to home screen and QR codes (show and scan)
- [ ] Share sheet: "Ask Bitter about this link" from other apps

### AI polish
- [ ] Streaming answers (text appears as it's written)
- [ ] Voice input
- [ ] Show which model answered and roughly what it cost
- [ ] Saved agent tasks ("every morning, check these 3 sites")

### 128bit family
- [x] XP, levels, streaks and badges on device
- [x] Weekly quests on device (sharing them across the family needs a 128bit server)
- [ ] 128bit accounts and a family server (XP, streaks and quests across the family apps)
- [x] Pixel themes and tab-bar skins (paid skins later)

## Things to know

- **License:** `electron-chrome-extensions` is GPL-3.0 unless you buy its commercial license. Open-source Bit Browser under GPL-3.0, or buy the license before shipping closed-source.
- **Security updates:** a browser has to ship Chromium updates quickly, so bump Electron on every stable release.
- **App stores:** Apple requires WebKit (alternative engines only in the EU). The phone app's AI uses the user's own keys, so there's no AI bill for you, but say clearly in the listing which data goes to the AI the user picks.
- **Costs:** an Apple Developer account ($99/yr), Google Play ($25 once), a Windows signing certificate, and a small server for sync.
