> **2 Dec, after Tasks 1-5:** the owner switched the AI from Gemini to Claude Haiku 5.5. `backend/services/flightFilterAi.js` now calls `@anthropic-ai/sdk` (`messages.create`, plain JSON reply parsed and checked by the server, `claude-haiku-5-5`, thinking off, effort low, no temperature, 8 s timeout, `maxRetries: 1`); `gemini.service.js` is unchanged from main. Gemini details below are history.

# AI Filter Box Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A text box on the flight results page that turns a sentence into the page's existing filters and sort, without a new search.

**Architecture:** The page sends the sentence plus the facts of the page to `POST /api/chat/flight-filters` (Vercel). The server asks Gemini for JSON in a fixed schema, checks every value against the page facts, and replies with only the fields it understood. The page merges them onto its filters; the existing chips show and undo them.

**Tech Stack:** Express router, `@google/genai` (JSON output), React, Vitest + Testing Library + supertest.

**Spec:** `docs/superpowers/specs/2026-12-02-ai-flight-filter-design.md`

## Global Constraints

- Narrow only: no Amadeus call, no automatic new search.
- Only the sentence and the page facts go to Gemini: currency, price range, airline names, airport codes, round trip or not, searched date, today. Nothing about the customer.
- Sentence at most 300 characters. Gemini timeout 8000 ms (6000 ms timed out under load on 2 Dec), temperature 0, thinking off.
- Brand palette only: teal #055B75, dark #034457, accent #0890BC, sky #65B3CF, light #F1FBFD. No generic blue.
- No comments in routine code.
- Failure copy, exact: `Couldn't read that, please use the filters.`
- Rate-limit copy, exact: `Too many requests. Please wait a minute and try again.`

## Review Focus

1. Gemini answers with prose or broken JSON: the route must answer 503 and the page must show the failure copy, never throw. Test in Task 2.
2. A rupee page and "under $600": the price must be converted into rupees before it is applied. Test in Task 3.
3. An overnight range ("11 pm to 5 am"): the filter cannot express it, so it is dropped with a note instead of hiding every flight. Test in Task 1.
4. Every airline asked for is missing from the results: the airline filter must stay as it was (no empty page), with a note per missing airline. Test in Task 1.
5. Too many requests (429): the box shows the rate-limit copy. Test in Task 4.

---

### Task 1: Server checks on Gemini's answer

**Files:**
- Create: `backend/services/flightFilterRules.js`
- Test: `tests/backend/flightFilterRules.test.js`

**Interfaces:**
- Produces: `SORT_ORDERS = ['price', '-price', 'recommended', 'nonstop_first', 'duration', 'departure', 'arrival']`
- Produces: `sanitizeFilterReply(raw: object, context: Context) -> { filters: Partial<Filters>, sort: string|null, notes: string[], newSearch: { departDate: string }|null }`
- `Context = { currency, price: {min, max}, airlines: string[], originAirports: string[], destAirports: string[], roundTrip: boolean, departDate: 'YYYY-MM-DD', today: 'YYYY-MM-DD' }`
- `raw` fields (Gemini schema, Task 2): `priceMin, priceMax` (numbers), `priceCurrency` (string), `stops` (int[]), `airlines` (string[]), `outboundFrom, outboundTo, returnFrom, returnTo` ("HH:MM"), `maxJourneyHours, maxLayoverHours` (numbers), `baggage` ('included'|'cabin_only'), `refundable` ('yes'|'no'), `originAirports, destAirports` (string[]), `sort` (string), `newDate` ('YYYY-MM-DD'), `otherCity` (string).
- `filters.price` is `{ min: number|null, max: number|null, currency: string }`, not yet converted; the page converts and clamps it (Task 3). Every other `filters` key has the page's own shape (`searchResults.js` `filtersWithin`).

- [ ] **Step 1: Write the failing tests** (`describe('sanitizeFilterReply')`, context `{ currency: 'INR', price: {min: 0, max: 90000}, airlines: ['Air India', 'IndiGo', 'Air India Express'], originAirports: ['DEL'], destAirports: ['BLR'], roundTrip: false, departDate: '2026-12-17', today: '2026-12-02' }`):
  - `matches an airline in the results without case`: `airlines: ['air india']` → `filters.airlines` equals `['Air India']`.
  - `drops an airline that is not in the results and says so`: `airlines: ['Emirates', 'IndiGo']` → `filters.airlines` `['IndiGo']`, notes contain `No Emirates flights in these results.`
  - `leaves the airline filter alone when none of the airlines are in the results`: `airlines: ['Emirates']` → `filters.airlines` undefined.
  - `turns a departure time into minutes`: `outboundFrom: '18:00'` → `outboundTimes` `[1080, 1439]`; `outboundTo: '11:59'` alone → `[0, 719]`.
  - `drops an overnight range with a note`: `outboundFrom: '23:00', outboundTo: '05:00'` → no `outboundTimes`, notes contain `Overnight time ranges can't be set here; please use the time filter.`
  - `ignores return times on a one-way trip`: `returnFrom: '18:00'` → no `returnTimes`.
  - `keeps only 0, 1 and 2 stops`: `stops: [0, 3, 'x', 1, 1]` → `[0, 1]`.
  - `keeps the currency the customer named`: `priceMax: 600, priceCurrency: 'usd'` → `price` `{ min: null, max: 600, currency: 'USD' }`.
  - `uses the currency on screen when none is named`: `priceMax: 5000` → currency `'INR'`.
  - `ignores a negative price`: `priceMax: -5` → no `price`.
  - `hours become minutes for journey and layover`: `maxJourneyHours: 5, maxLayoverHours: 1.5` → `maxJourney` 300, `maxLayover` 90.
  - `takes bags, refundable and airports from their fixed choices`: `baggage: 'included', refundable: 'maybe', originAirports: ['del', 'BOM']` → `baggage` 'included', no `refundable`, `originAirports` `['DEL']`, notes contain `No flights from BOM in these results.`
  - `sort only from the page's list`: `'duration'` → `'duration'`; `'cheapest'` → `null`.
  - `a new date becomes a search-again offer`: `newDate: '2026-12-18'` → `newSearch` `{ departDate: '2026-12-18' }`; `'2026-12-17'` (searched) and `'2026-11-30'` (past) and `'18 Dec'` → `null`.
  - `another city becomes a note`: `otherCity: 'Mumbai'` → notes contain `To search Mumbai, change the search above.`
  - `an empty answer is empty`: `{}` → `{ filters: {}, sort: null, notes: [], newSearch: null }`.

- [ ] **Step 2: Run** `npx vitest run tests/backend/flightFilterRules.test.js` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement `sanitizeFilterReply` in `backend/services/flightFilterRules.js`.** Airline match: normalise (lower case, letters and digits only) and accept an exact match first, then a unique context name that starts with the asked name; anything else is a miss. Times: "H:MM" or "HH:MM", 0–1439; one end missing means the start or end of the day; from > to is overnight. Notes deduplicated, at most 5.

- [ ] **Step 4: Run** the same command — Expected: PASS.

- [ ] **Step 5: Commit** `feat(flights): server checks for the AI filter answer`.

### Task 2: Gemini call and the route

**Files:**
- Modify: `backend/services/gemini.service.js` (add `generateJson`)
- Create: `backend/services/flightFilterAi.js`
- Create: `backend/routes/flightFilters.routes.js`
- Modify: `backend/api/chat/index.js` (mount it at `/flight-filters`)
- Test: `tests/backend/geminiGenerateJson.test.js`, `tests/backend/flightFiltersRoute.test.js`

**Interfaces:**
- Consumes: `sanitizeFilterReply`, `SORT_ORDERS` (Task 1).
- Produces: `geminiService.generateJson({ prompt: string, schema: object, timeoutMs: number }) -> Promise<object>`; throws on timeout, empty or unparsable text.
- Produces: `readFlightFilters(text: string, context: Context, { generateJson }) -> Promise<Reply>` in `flightFilterAi.js`; `FILTER_SCHEMA` (Gemini `responseSchema` with the raw fields of Task 1, `Type` from `@google/genai`); `buildFilterPrompt(text, context) -> string`.
- Produces: `POST /api/chat/flight-filters`, body `{ text, context }` → 200 `Reply` | 400 `{ error }` | 429 `{ error: <rate-limit copy> }` | 503 `{ error: "Couldn't read that, please use the filters." }`.

- [ ] **Step 1: Write the failing tests.**
  - `geminiGenerateJson.test.js` (mock `@google/genai`'s `GoogleGenAI` so `models.generateContent` is a `vi.fn`):
    - `asks for JSON with the schema, temperature 0 and no thinking`: the call's `config` has `responseMimeType: 'application/json'`, `responseSchema` the passed schema, `temperature: 0`, `thinkingConfig: { thinkingBudget: 0 }`; returns the parsed object of `response.text`.
    - `throws on text that is not JSON`: `text: 'Sure! Here are'` → rejects.
    - `throws when Gemini is slower than the timeout`: fake timers, never-resolving call, `timeoutMs: 6000`, advance 6000 → rejects.
  - `flightFiltersRoute.test.js` (mount the router alone on an express app; mock `gemini.service.js` default export's `generateJson`):
    - `answers with the checked filters`: Gemini returns `{ airlines: ['Emirates', 'IndiGo'], stops: [0] }` → 200, `filters` `{ airlines: ['IndiGo'], stops: [0] }`, a note about Emirates.
    - `sends only the sentence and the page facts`: context with an extra `email` field → the prompt passed to `generateJson` contains the sentence and `IndiGo`, not the email.
    - `refuses an empty or too-long sentence`: `''` and 301 characters → 400.
    - `refuses a context without airlines`: → 400.
    - `answers 503 when Gemini fails`: `generateJson` rejects → 503 with the failure copy.

- [ ] **Step 2: Run** `npx vitest run tests/backend/geminiGenerateJson.test.js tests/backend/flightFiltersRoute.test.js` — Expected: FAIL.

- [ ] **Step 3: Implement.** `generateJson` reuses `_init` and `chatbotConfig.model.name`, `maxOutputTokens: 1024`, races the call against a timer. `buildFilterPrompt` says: return only what the sentence asks for; prices in the currency the customer names (`priceCurrency`), else none; airline names as written; times as HH:MM in 24 h with morning 05:00–11:59, afternoon 12:00–16:59, evening 17:00–20:59, night 21:00–23:59; "nonstop/direct" → stops [0], "max one stop" → [0, 1]; "cheapest" → `price`, "fastest/shortest" → `duration`; a different travel date → `newDate` using `today` and `departDate`; a different city → `otherCity`; English and Hinglish. The context is copied field by field (whitelist), never spread. The router has its own `express-rate-limit` with `chatbotConfig.rateLimit.windowMs` / `messagesPerMinute` and the rate-limit copy.

- [ ] **Step 4: Run** the same command — Expected: PASS. Then `npx vitest run tests/backend` — Expected: no new failures.

- [ ] **Step 5: Commit** `feat(flights): /api/chat/flight-filters reads a sentence into filters`.

### Task 3: Page-side helpers

**Files:**
- Create: `frontend/src/Pages/Common/flights/aiFilters.js`
- Modify: `frontend/src/config/api-src.js` (add `chat: { flightFilters: createEndpoint('/chat/flight-filters') }` to `endpoints`)
- Test: `tests/components/aiFilters.test.js`

**Interfaces:**
- Produces: `aiFilterContext({ priceRangeBounds, displayCurrency, allAirlines, airportStats, isRoundTrip, searchData, today }) -> Context`.
- Produces: `mergeAiFilters(current: Filters, reply: Reply, { bounds: {min, max}, toDisplay: (amount, currency) => number }) -> Filters`.
- Produces: `readAiFilters(text: string, context: Context) -> Promise<Reply>`; throws `Error` whose message is the server's `error` (or the failure copy).
- Produces: `isEmptyReply(reply) -> boolean` (no filters, no sort, no notes, no newSearch).

- [ ] **Step 1: Write the failing tests:**
  - `keeps what the answer does not mention`: current `stops: [0]`, reply `filters: { airlines: ['IndiGo'] }` → both kept.
  - `converts a dollar price into the currency on screen and keeps it inside the range`: bounds `{min: 0, max: 40000}`, `toDisplay = (a, c) => c === 'USD' ? a * 84 : a`, reply price `{ min: null, max: 600, currency: 'USD' }` → `price` `[0, 40000]`; max 300 → `[0, 25200]`.
  - `leaves the price alone when it makes no sense`: min 500 > max 100 → current price kept.
  - `builds the context from the page`: airport codes from `airportStats.origins/dests`, `departDate` from `searchData.departDate`, nothing else.
  - `readAiFilters posts the sentence and context and returns the answer`; a 429 rejects with the rate-limit copy; a network failure rejects with the failure copy.

- [ ] **Step 2: Run** `npx vitest run tests/components/aiFilters.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement** in `aiFilters.js`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(flights): merge an AI filter answer into the results filters`.

### Task 4: The box

**Files:**
- Create: `frontend/src/Pages/Common/flights/FlightAiFilterBox.jsx`
- Test: `tests/components/flightAiFilterBox.test.jsx`

**Interfaces:**
- Consumes: `readAiFilters`, `isEmptyReply` (Task 3).
- Produces: `<FlightAiFilterBox context={Context} onApply={(reply) => void} onSearchDate={(iso) => void} />`.

- [ ] **Step 1: Write the failing tests** (mock `aiFilters.js`'s `readAiFilters`):
  - `applies what the AI understood`: type `nonstop under $600`, press Apply → `readAiFilters` called with the text and context; `onApply` called with the reply.
  - `Enter applies too`.
  - `shows the notes`: reply notes `['No Emirates flights in these results.']` → visible.
  - `shows the failure copy and changes nothing`: rejection → `Couldn't read that, please use the filters.`; `onApply` not called. Same for an empty reply.
  - `shows the rate-limit copy on 429`.
  - `offers a search for a new date`: `newSearch: { departDate: '2026-12-18' }` → button `Search again for Fri, 18 Dec`; click → `onSearchDate('2026-12-18')`.
  - `Apply is off with no text, and the box takes at most 300 characters`.

- [ ] **Step 2: Run** `npx vitest run tests/components/flightAiFilterBox.test.jsx` — Expected: FAIL.
- [ ] **Step 3: Implement.** One row: sparkle icon (`lucide-react` `Sparkles`), input with placeholder `Try "nonstop, after 6 pm, under $600"`, Apply button (brand teal, dark on hover); a busy state on the button while waiting; notes and messages in one small line under it. Date label via `toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })` on a noon-UTC date.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(flights): AI filter box`.

### Task 5: Put it on the results page

**Files:**
- Modify: `frontend/src/Pages/Common/flights/flightsearchpage.jsx` (box above `FlightMobileSortFilter`; chips wrapper loses `hidden md:block`)
- Test: `tests/components/flightSearchPage.test.jsx`

**Interfaces:**
- Consumes: `FlightAiFilterBox` (Task 4), `aiFilterContext`, `mergeAiFilters` (Task 3), the page's `setFilters`, `setSortOrder`, `priceRangeBounds`, `handleDateSelect`.

- [ ] **Step 1: Write the failing tests** (the page test answers the chat endpoint through its fetch mock):
  - `the AI box narrows the results and sorts them`: flights with 0 and 1 stops; the endpoint answers `{ filters: { stops: [0] }, sort: 'duration', notes: [], newSearch: null }` → only the direct flight's card is shown, and the `Direct` chip.
  - `the applied chips show on phones too`: the chips' container has no `hidden` class.
  - `the box is not shown while there are no results`.
- [ ] **Step 2: Run** `npx vitest run tests/components/flightSearchPage.test.jsx` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `toDisplay` uses the same conversion as `getFlightPriceAmount` (source → USD → display through `currencyService`). The search-again button calls `handleDateSelect({ isoDate, isPast: false })`.
- [ ] **Step 4: Run** — Expected: PASS. Then `npm run test:frontend` and `npm run test:backend` — Expected: no new failures.
- [ ] **Step 5: Commit** `feat(flights): AI filter box on the results page, chips on phones`.

### Task 6: Prove it in a browser and open the PR

- [ ] **Step 1:** `npm run build` — Expected: success, no chunk warnings beyond today's.
- [ ] **Step 2:** Production build + local backend with the real Gemini key; search DEL-BLR and a US route; try: `nonstop after 6 pm under $600`, `sasta wala, subah ki flight`, `Air India only`, `Emirates`, `same flight on Friday`, `from Mumbai`, a rupee page with `under $200`, a 300-character sentence. Check the chips, notes, results and console (no errors), at 1366 and 390 wide.
- [ ] **Step 3:** Open the PR. Merge only on the owner's "merge", deploy only on "deploy".
