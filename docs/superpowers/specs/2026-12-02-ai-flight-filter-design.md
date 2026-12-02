# AI filter box on flight results — design

Date: 2 Dec 2026. Status: awaiting owner approval.

## Why

Customers who have already searched should find the right flight faster by typing what they want ("nonstop, after 6 pm, under $600, Air India") instead of clicking through the sidebar filters. Other travel sites now offer this.

## Goals

- One text box on the results page, on desktop and phone.
- The sentence sets the filters the page already has: price, stops, airlines, outbound and return departure times, journey length, layover length, bags, refundable, origin and destination airports. It can also pick a sort (cheapest, fastest, non-stop first, earliest/latest departure or arrival).
- Customers see what it understood as the existing removable chips, on phones too (today the chips are desktop-only).
- English and Hinglish work ("sasta wala", "shaam ki flight").

## Non-goals

- No new search from the box (owner's choice: narrow only). A new date comes back as a "Search again for Fri 18 Dec" button; a new city gets a note pointing at the search bar.
- No AI-written flight lists, no trip planning, no booking from the box.

## Anti-goals (a failure even if it "works")

- The AI applies an airline, airport or price that is not in the results.
- An empty results page with no explanation.
- Any extra Amadeus call.
- Customer data sent to the AI beyond the typed sentence and the facts of the page.

## Approaches

1. **AI on our server reads the sentence (picked).** Any wording works; ~1–2 s and a very small cost per request; our code checks every value against the page. Built first on Gemini; on 2 Dec the owner switched it to Claude Haiku 5.5.
2. Keyword reader in the browser, no AI. Instant and free, but breaks on wording it was not written for.
3. Both. Fastest for simple phrases, but two readers can disagree on the same words.

The owner was offered 1, 2 or 3 and said "continue" without picking, so 1 is my call.

## Design

**Server: `POST /api/chat/flight-filters`** in the existing chat router (on Vercel, outside the `/api/flights` rewrite to Lightsail), behind the chat message rate limiter. Mounted wherever the chat router is.

- Request: `{ text, context }`. `text` at most 300 characters. `context` is what the page shows: display currency, price range, airline names, origin and destination airport codes, whether it is a round trip.
- Claude Haiku 5.5 (`claude-haiku-5-5`, owner's choice 2 Dec) through `@anthropic-ai/sdk`: plain JSON reply checked by our server (Anthropic's strict JSON mode refused 18 optional fields as "too complex"), thinking off, effort low, 8 s timeout, one SDK retry. Haiku 5.5 rejects a temperature setting, so none is sent. Needs `ANTHROPIC_API_KEY` on Vercel and in the local `.env`.
- Every value is checked before it leaves the server: airlines and airports must be in `context` (otherwise dropped, with a note such as "No Emirates flights on this route"), prices clamped to the range, times 0–1439, stops from {0, 1, 2}, bags and refundable from their fixed choices, sort from the page's sort list.
- Reply: `{ filters, sort, notes, newSearch }`. `filters` holds only the fields the sentence mentioned.

**Results page**

- The box sits above the results (above the sort bar on phones).
- Apply merges the returned fields onto the current filters, so "nonstop" then "under $600" keeps both. The chips undo any part; "Clear all" resets.
- Prices are read and applied in the currency on screen, since the price filter works in that currency.
- If the AI call fails or times out: "Couldn't read that, please use the filters", and nothing changes.
- The applied-filter chips are shown on phones as well.

**Tests:** the server's checks (unknown airline dropped, price clamped, currency, bad values ignored) with the Anthropic SDK mocked; the page merges filters and shows chips on phones; a browser run on a production build with real results before deploy.

## Left to the builder

Prompt wording, the box's placeholder examples and messages, and the exact chip layout on phones.
