# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Katameros Web App is a Vue 3 SPA that displays daily religious readings from the Coptic Orthodox Church lectionary. It supports 8 languages (French, English, Arabic, Italian, German, Polish, Spanish, Dutch), multiple Bible versions, and both Gregorian and Coptic calendars. Deployed as a PWA with mobile support via Capacitor.

Website: https://katameros.app/

## Build and Development Commands

```bash
npm install           # Install dependencies
npm run dev          # Start Vite dev server with hot reload
npm run build        # Type-check + production build (the website, with every story page)
npm run build-app    # Type-check + build for the phone app, without the story pages
npm run preview      # Preview production build
npm run type-check   # Run vue-tsc type checking only
```

The website build prerenders every page with vite-ssg, including one page per synaxarium story and language (about 4,500, some 4 minutes). Their text comes from the published synaxarium file (`src/services/synaxPrerender.ts`, fetched once through the cache worker): without it the build stops. Appflow runs `appflow:build` (`build-app`, `--mode app`), which leaves the story pages out: the app opens on its home page and never loads them. Every page renders a new app against one fake window (`mock: true`), so `main.ts` turns its `addEventListener` into a no-op during the build: listeners kept every rendered app in memory.

### Prerendered pages are adopted, not drawn again (hydration)

When the browser starts on the page that was built, the app adopts that page as it is instead of emptying it and drawing it again: what the visitor sees stays in place, and the main paint is the first one (Lighthouse's LCP went from about 7 s to 1.4 s on a story page). `src/helpers/hydrating.ts` decides: the build stamps each page with its address (`data-page` on `#app`, `onPageRendered` in `vite.config.ts`), and the app hydrates (`hydration` option of ViteSSG in `main.ts`) only when the browser is on that address. Every other start draws from nothing, as before: the phone app, a "not found" page, an old `?story=` link, a story link the service worker answers offline with the synaxarium page.

While a page is adopted, the app's first draw must equal what the build drew: Vue then fixes a different text or structure, but keeps the build's classes, styles and attributes.
- **Saved settings** are read once the page is in place: every `useStorage` shown on a page passes `initOnMounted: hydrating`, and `App.vue` creates the menu and readings stores in its setup so that this happens when it mounts. Until then the theme's value is "light" (the build knows no system theme).
- **Vuetify** gets `ssr: true` in the browser too while hydrating: it starts from the build's screen size (none, so `xs`) and measures the real one after mounting.
- Anything that depends on the visitor (today's date, the device) is set in `onMounted`.
- **To check a change:** build with Vue's flag `__VUE_PROD_HYDRATION_MISMATCH_DETAILS__` set to `true` (a `define` in `vite.config.ts`, for the test only), serve `dist/` (`npx wrangler dev`) and open the pages: Vue then reports every mismatch in the console, classes and styles included.

## Tech Stack

Vue 3, TypeScript, Vite, Vuetify 3, Pinia, Vue Router, Vue i18n, Axios, Capacitor (mobile), LocalForage (offline caching), VitePWA

## Architecture

### Entry Point and Plugins

- **Entry:** `src/main.ts` bootstraps Vue with Pinia, Router, i18n, Vuetify
- **Path alias:** `@/` maps to `src/`
- **Plugins (`src/plugins/`):** Vuetify theme config, i18n setup, vee-validate

### State Management (Pinia Stores)

- **`src/store/readings.ts`:** Main store - manages date, language, Bible version, sections, caching via LocalForage. Fetches from `/readings/gregorian/{date}` API endpoint. Supports dual-language display (side-by-side or line-by-line).
- **`src/store/synaxarium.ts`:** Loads synaxarium entries from static JSON files in `assets/`, in calendar order, and knows which languages each story exists in
- **`src/store/feasts.ts`:** Fetches feast dates from `/feasts/{year}/{languageId}` and fasts from `/fasts/{year}/{languageId}`, cached per year+language in a dedicated LocalForage instance. The two answers of a year are shown together (the fasts band sits above the feast list, so one arriving first pushed the other down). Consumed by the date-picker markers/Feasts tab and the feasts view via `src/composables/useFeastList.ts`
- **`src/store/menu.ts`:** UI state (drawer, zoom, spacing settings)
- **`src/store/notif.ts`:** Notification state
- **`src/store/slideshow.ts`:** Slideshow text size (`SLIDESHOW_ZOOM`, separate from the reading page zoom), whether the introductions and conclusions are shown (`SLIDESHOW_SAID`, on by default) and where it was left (memory only, same day)

### Views and Routing

Routes defined in `src/router/index.ts`:
- `/` → `src/views/index.vue` (main readings page)
- `/synaxarium` → `src/views/synaxarium.vue`
- `/synaxarium/:slug` → `src/views/synaxarium-story.vue` (one story, by its permanent slug)
- `/feasts` → `src/views/feasts.vue`
- `/about` → `src/views/about.vue`
- `/contact` → `src/views/contact.vue`
- `/slideshow` → `src/views/slideshow.vue` (full screen: `meta.immersive` makes App.vue drop the header and drawer; prerendered, noindex, not in the sitemap)

### Synaxarium page

`src/views/synaxarium.vue`: the title, description, search, date picker button and a row with "today" and the months stay in place; below, the stories grouped by day under month headings scroll in their own area, opening on today (the month row follows the scroll). The date picker is `date-picker-dialog.vue` in `pick` mode: it sends back the chosen Coptic day instead of changing the readings' date. The list renders on the device only (the prerendered page stays small). The search lives in the address (`?q=`); each row links to its story's page. Old story links (`?story=<slug>`) are sent on to the page by the route's `beforeEnter`. Coming back from a story (back, its link to the list or the menu), the list returns to that story's row, where the opened row was (`opened` / `returnTo` in the synaxarium store).
- **Kept fast on phones (INP):** the rows are plain links opened by one click handler on the list (`openStory`), not 860 router-links; the calendar stays in the page, hidden, during a search; a month is drawn again only when it changes (`v-memo` on the months: Vue keeps one memo per loop of the template, so on the days, inside the months' loop, it would never hold). Drawing the whole calendar again at each letter typed or each month scrolled past held a phone for a few hundred milliseconds: Search Console flagged the synaxarium pages' INP on mobile (219 ms, December 2026). Anything the calendar shows must reach the `v-memo` through the month objects (`monthGroups`) or its list.
- **Search (`src/composables/useSynaxSearch.ts`):** words in any order, in the titles first, then in the stories' text with an excerpt (dates are not searched: they are in the date picker). The text comes from the stories downloaded for offline reading (`src/services/synaxTexts.ts`, saved as one bundle per synaxarium version and language); until they are downloaded only the titles are searched
- **Story page (`src/views/synaxarium-story.vue`):** prerendered for every story and language, so search engines index each saint: its own title, description (the story's start), canonical, hreflang to the story's other languages, Article and breadcrumb data, and the text, which reaches the browser through the pinia state (`synaxStore.prerendered`) before the usual cache/API check. The Gregorian date this year, the other stories of the same day, previous/next (arrow keys too; replacing the page, so back returns to the list), the story in another language, share, "Go to this day" (`src/composables/useGoToStoryDay.ts`). Opened from search results, previous/next follow them and the searched words are marked. Pages in a language without the story (Polish, or German without it) are noindex. They are not precached (`globIgnores` in `vite.config.ts`): offline, `src/sw.ts` answers a story link with the synaxarium page. `scripts/generate-sitemap.mjs` lists the built story pages, one sitemap per language under the `sitemap.xml` index

### Slideshow

Opened from a button in the drawer's display settings (before the spacing picker), which requests fullscreen during the click (browsers refuse it later; the native app hides the status bar instead). Shows the readings' text with what is said around it, in red as on the reading page (the subsection's introduction and the reading's own before it, its conclusion after, at the end of the line; a switch in the settings menu hides all of it, `showSaid` in the store), in two columns when a second language is set (shared with the reading page settings; the main language follows the route).
- **`src/helpers/slideshow.ts`:** `buildSlideUnits()` turns the day's sections into units, one per reading: verse rows matched on passage + verse number with the second language, or synaxarium stories split into sentences (`splitStory`; a sentence over 120 characters also at its commas, `splitClauses`: a whole one could leave a quarter of a slide empty). A subsection's introduction goes with its first reading. Introductions and conclusions are rows of their own around the verses (`said` on the row: a row per line when both languages have as many lines, else one row), or paragraphs around a story (`said` on the pieces); in two story columns they weigh the same share of each (`levelSaid`), so that a longer introduction in one language doesn't leave its column behind
- **`src/composables/useSlidePagination.ts`:** cuts the units into slides by measuring hidden copies built with the same elements and classes as `components/slideshow/slide-view.vue` (keep the two in step). Each reading fills its slides: its text grows (`--ss-fit` on the slide, the heading keeps its size) to the largest size that needs no more slides than the screen's own size, up to 2× (`MAX_SCALE`) while a line of the narrower column keeps 8 em (`MIN_LINE`: two columns on a phone held upright stay small); a verse taller than a slide shrinks instead. Then no reading stays more than 25% larger than the one before or after it (`MAX_STEP`, `steadySizes`: a short psalm between two gospels was twice their size, a jump from one slide to the next); a reading made smaller is cut again at that size. A size is guessed on a body that much narrower (lines break again some ten times faster than the text is shaped again at a new size), then cut for real. Two languages share the width by the length of their text (`--ss-split`, 36 to 64%). Whole verses per slide, evened out (`packEvenly`: the least sum of the squares of the room left free); a two-column story stops each column at the same share of its text, each slide holding its part of the rest. A reading's later slides show its reference on one faded line. Cuts again on resize, text size, languages and font loading, keeping the same verse on screen. A hidden window gets no animation frames: a timer cuts its slides all the same, as the copy shows them
- **Loaded ahead of the click (`src/helpers/loadSlideshow.ts`):** the slideshow is the only page with a file of its own. The drawer loads it once the page is in place: after a new version is published, the service worker replaces the saved files within seconds and the host only has the new ones, so an open page could no longer load its own version's slideshow, and the button went fullscreen on the readings (December 2026). If it still can't be loaded, `router.onError` (`main.ts`) opens the page's address from the host
- **`src/components/slideshow/slideshow-controls.vue`:** the strip that fades in on mouse move or a tap in the middle, over the slideshow's bottom margin (on a phone it covers the last line while shown): readings menu, languages / text size / introductions and conclusions / theme, fullscreen, close
- Keys: arrows, Page Up/Down (presentation remotes), Space; Shift+arrows jump a reading; F fullscreen; F5 (a remote's start button) does nothing instead of reloading; Escape leaves fullscreen, then the slideshow. Next on the last slide (and Previous on the first) does nothing
- **Second screen (`src/helpers/slideshowScreens.ts`):** on a computer whose desktop extends to another screen (Chrome and Edge: Window Management API, `screen.isExtended`), the click goes fullscreen on that screen (a projector or TV rather than the laptop's panel, the second monitor rather than the main one) and opens a copy on this screen in the same click (`#copy` at the end of the address; Chrome allows this one popup on another screen after a fullscreen request). The copy cuts nothing: it draws the slides the slideshow sends (`postMessage`), at the second screen's size (`--ss-vw`/`--ss-vh` instead of `vw`/`vh`), scaled to its window, so both screens show the same lines. Keys, clicks and the readings menu work in either window; text size, theme and the introductions switch reach the other window through the saved settings, the languages by message. Closing either one closes both. The first time, Chrome asks to "manage windows on all your displays"; answering takes the focus from the page for a moment, and Chrome refuses fullscreen to a page without focus, so the request waits for it. Refused, or another browser (Safari and Firefox can't place windows): fullscreen on the current screen, as with one screen. On a Mac, Chrome says the page is fullscreen while its window is still on its way, and a copy opened then, with Chrome in full screen (the green button), opens as a tab over the slideshow: the copy waits until the window has arrived (`arrivedOn`; Chrome allows it for 5 seconds), and closes if it hides the slideshow all the same.

### Reading Component Hierarchy

```
views/index.vue
└── components/readings/reading-sections.vue
    └── components/readings/reading-section.vue (per Section)
        └── components/readings/reading-subsection.vue (per SubSection)
            └── components/readings/reading.vue (per Reading, renders verses)
```

### Data Types (`src/types/readings.ts`)

```
DayReading → Sections[] → SubSections[] → Readings[] → Passages[] → Verses[]
```

### Services

- **`src/services/http.ts`:** Axios wrapper with error handling. Base URL from `VITE_API_BASE_URL` env var.

### Localization

- **UI translations:** `locales/*.json` (en, fr, de, it, ar, pl, es, nl)
- **Language IDs:** Defined in `src/consts/languages.ts` (French=1, English=2, Arabic=3, etc.)
- **RTL support:** Arabic has `rtl: true` flag
- **Arabic font:** Arabic pages ask for `/fonts/ScheherazadeNew-Regular.ttf` from their head (a preload link, `useHead` in `App.vue`), so the text is there at the first paint instead of waiting for the stylesheet. Keep that address in step with the `@font-face` rule in `App.vue`.
- **Arabic references:** `formatRef` (`src/helpers/readingPairs.ts`) puts a space after the colon, and an Arabic comma between verses, in a reference written after Arabic letters: "لوقا 11: 53-54", "مزامير 4: 3، 6، 7". Written "11:53-54", the browser kept "11:53" together but laid out the numbers around the dash right to left, and the reference showed as "54-11:53". With the spaces, the whole reference reads right to left, as Arabic Bibles print it. The reading page and the slideshow (headings, readings menu, position strip) all use `formatRef`. The About page's Arabic copy keeps its own typesetting (left-to-right isolates, `src/content/about/refs.ts`).

### Helpers

- **`src/helpers/copticMonth.ts`:** Coptic month name translations
- **`src/helpers/convertCopticToGregorian.ts`:** Date conversion
- **`src/helpers/copticDate.ts`:** Coptic date of a day and Gregorian day of a Coptic date, from the browser's Coptic calendar
- **`src/helpers/formatDate.ts`:** Date formatting for API calls (dd-MM-yyyy format)

### Caching Strategy

The app uses a two-tier cache for the readings, and the same pattern for the synaxarium stories:
1. **LocalForage (IndexedDB):** Stores readings keyed by `{date}-{languageId}`
2. **Cache versioning:** asks the Cloudflare Worker which readings file is published (`fetchCacheVersionInfo` in `src/store/readings.ts`: once per start, and again when the app comes back to the front after an hour, since a phone app stays open for days), and saves the whole file when its version is not the one saved (`refreshSavedReadings`)
   - **A failed download never costs the saved readings.** The file is downloaded and checked first (an error page or a cut download is refused: every key must be a day and a language, `dd-MM-yyyy-<languageId>`, and every entry must have its `sections`, so the cache builder must not add anything else to the file, or no device takes it), its days are written over the saved ones, the days it no longer has are removed, and `CURRENT_CACHE_VERSION` is recorded last. On any failure the device keeps what it had; the file is tried again at the next start, when the connection comes back (`online`), when the app comes back to the front, or after 10 minutes. From the second failure of the same file in a row the wait holds across starts and grows (1 hour, 6 hours, 1 day, 3 days at most; a device with no room waits a day at least), so that a device that cannot take the file does not download 38 MB again and again (`SAVED_READINGS_RETRY`). The same order of saving holds for the stories (`synaxCache.ts`).
   - **Devices of versions before 5.0:** those erased first and recorded the version even after a failed download, which left a device with nothing saved and marked up to date. `SAVED_READINGS_CHECKED` marks that a device was checked once (a whole file gives every language the same days) and sent back to the download if not.
   - **What a day shows:** the saved copy when it is the published version, in the Bible asked for. Otherwise the API's answer, with the saved copy shown meanwhile and kept when the API cannot be reached (an older version, or the language's usual Bible when another one is chosen). A day answered by the API is saved too, in the usual Bible only, like the file. The red error bar shows only when there is nothing to show and the API failed. When the cause is the connection (`readings.noConnection`: the browser reports no network, or the version beacon, which is on another host than the API, cannot be reached either), a small "Offline" pill shows instead (`components/offline-bar.vue`, text `error.noConnection`; the slideshow says it in its middle, without a Reload button). It waits `OFFLINE_DELAY` (5 s) with the skeleton first, so that a connection lost for a moment is never said: if the browser says the connection is back meanwhile (`online`), or the readings file has just been saved (the day may be in it), the day is asked for again at once, as new; otherwise once more at the end (`readDay(lastTry)`): the connection may be back without the browser noticing, as when Wi-Fi or mobile data change hands, and the saved readings are read again first (a file still being saved may hold the day by then; offline, the API call fails at once, at no cost). "Offline" shows when that last try fails too. While "Offline" is said, the day is asked for again when the connection comes back, when the app comes back to the front, and every 10 s while the browser believes it is online (a Wi-Fi without internet, `OFFLINE_RETRY_EVERY`), on every page (`askForTheDayAgain`); those requests keep saying "Offline", without the skeleton, until something can be shown, and leave the readings file alone (its download would fail and count against it). Only the latest request may show its readings (`latestRequest`).
3. **Synaxarium stories:** own LocalForage instance (`katameros-synaxarium`), keyed `{slug}-{languageId}`. The worker's answer also carries `SynaxVersion`/`SynaxDataUrl` (a version only, no dates). When the version changes, `src/services/synaxCache.ts` downloads every story, after the readings are loaded. While the saved stories are the current version they are read first; otherwise the API comes first. The file is generated by `update-synax-cache.js` in katameros-cache-sqlite.

4. **When the downloads start:** `readings.startOfflineDownloads()` (store) allows the two bulk downloads (readings, about 38 MB, then stories, about 9 MB). `App.vue` calls it where the readings are read: on every screen of the phone app (`Capacitor.isNativePlatform()`), and on the website's readings page and slideshow. On the website's other pages (a story, About, feasts) `getReadings()` only asks the API for the day shown, and nothing is downloaded; the synaxarium list starts the stories download alone (`readings.downloadStories()`). The user's choices of 2026-11-10: all 8 languages stay in one file, and data saver is ignored.

## Environment Configuration

```
VITE_API_BASE_URL=https://localhost:7045/
```

The API uses date format `dd-MM-yyyy` (e.g., `24-12-2025`).

## Mobile (Capacitor)

- **Config:** `capacitor.config.ts`
- **App ID:** `com.dcoanbamarc.katamerosmobile`
- **Web directory:** `dist/`
- **Platforms:** iOS (`ios/`), Android (`android/`)
- **iOS deployment target:** 15.0, for the app and for every pod (`post_install` in `ios/App/Podfile`). The Capacitor pods declare 14.0, which Xcode 27 (Appflow's 2026.11 build stack) no longer builds for: build 90 failed on it. `cap sync` rewrites only the Podfile's pod list, so the hook stays.
- **Scene life cycle on iOS:** the app's window belongs to a scene (`ios/App/App/SceneDelegate.swift`, and `UIApplicationSceneManifest` in `ios/App/App/Info.plist`, which loads `Main.storyboard` into it). iOS 27 refuses to launch an app built with Xcode 27 whose window is still on the app delegate ("UIScene life cycle is required for apps built with this SDK"): 5.3, the first build on Appflow's Xcode 27 stack, closed at once on iOS 27 (December 2026). Under scenes, iOS no longer calls the app delegate's URL, user activity, foreground and background methods: a URL scheme or universal link added later is handled in `SceneDelegate` (`scene(_:openURLContexts:)`, `scene(_:continue:)`). Capacitor 7 knows nothing of scenes; Capacitor 8.5 adopts them in its own template.
- **Languages on iOS:** `ios/App/App/Info.plist` declares the app's eight languages (`CFBundleLocalizations`, keep it in step with `SUPPORTED_LANGS`). The App Store lists the app's languages from it (English only until 5.2), and iOS draws its own menus in the app (text selection, share sheet) in the phone's language when it is one of them.

## Hosting (Cloudflare Workers static assets)

The website is served by Cloudflare Workers as static files only (`wrangler.jsonc`, no Worker code): `npm run build`, then `npx wrangler deploy` uploads `dist/`. The Worker belongs to the account that holds the katameros.app zone. The site was on Render until 2026-11-10.

- **Domain:** katameros.app is a custom domain of the Worker (`routes` in `wrangler.jsonc`, `custom_domain: true`), so Cloudflare keeps its DNS record itself: a read-only record in the zone, with nothing pointing to another host. `www.katameros.app` is not a custom domain: a redirect rule of the zone sends it to katameros.app (301, path and query kept), on a proxied placeholder record (`AAAA 100::`). The zone also has Always Use HTTPS on. That rule, that placeholder and that setting are not in this repo: they were set once through the Cloudflare API on 2026-11-11. Cloudflare does not replace an existing DNS record when a custom domain is added (error 100117, even with wrangler's override): the old record has to be deleted first, and a name that another Cloudflare-hosted provider also knows (Render here) is answered by that provider on some connections for a minute or two afterwards. `dev.katameros.app` and `embedded.katameros.app` are separate sites on Render, not part of this Worker. The workers.dev address is turned off (`workers_dev: false`).
- **Build chain:** `build-only` = `vite-ssg build`, then `scripts/hosting-files.mjs`, then `scripts/generate-sitemap.mjs`. `.env.production` gives the build the production API address; `.nvmrc` pins Node 22.
- **Pipeline:** `.github/workflows/deploy.yml` builds and deploys on every push to master, or by hand from the Actions tab. Its deploy step needs the repository secret `CLOUDFLARE_API_TOKEN` (a token with "Edit Cloudflare Workers" rights on the DCO account); without it the workflow only builds.
- **Addresses without the final slash:** the pages are `<path>/index.html`. `html_handling: auto-trailing-slash` redirects `/fr/about` to `/fr/about/`, and `dist/_redirects` (written by `hosting-files.mjs`) makes it a permanent 301 for the home, feasts, about, contact, slideshow and synaxarium pages of each language. No placeholder rule for the stories: `/fr/synaxarium/:slug` would also catch `/fr/synaxarium/index.html`, which the service worker fetches, and break its install; the stories get the host's own (307) redirect.
- **Not found:** `not_found_handling: 404-page` answers an unknown address with the nearest `404.html` and a real 404. The build prerenders `/<lang>/404/` (the not-found view) and `hosting-files.mjs` moves it to `/<lang>/404.html`; the root `404.html` is a copy of the root page, which sends addresses without a language (`/about`) on to their language. A story address in a language without its text (`/pl/synaxarium/<slug>/`) therefore answers 404, and the page says the story is not available in this language (noindex): no other language is shown in its place, the reader can pick one. The synaxarium list has no route in the languages without a synaxarium (`SYNAX_LANG_PATTERN`): from the list, the language pickers send those languages to the readings (`helpers/langRoute.ts`).
- **Cache headers:** `public/_headers`: a year for the hashed `/assets/*`, a month for `/fonts/*`, the host's default (checked on each visit) for the rest, and `noindex` on the workers.dev address.
- **Local run:** `npx wrangler dev` serves `dist/` with the same rules (the `cloudflare-local` launch entry). The local runtime only accepts a `compatibility_date` it knows: raise the date with the wrangler version.
- **Offline:** the service worker precaches the app's pages, scripts, images and fonts (woff2 and the three ttf), not the story pages nor the 404 pages; it finds precached files without `?v=` (icon font), `?date=`, `?q=`, `?story=`.
