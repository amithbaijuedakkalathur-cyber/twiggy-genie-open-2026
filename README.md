# Twiggy Genie — India AI Open, AI Engineer Build

**Live application:** https://twiggy-genie-open-2026.amithbaijuedakkalathur.workers.dev/

This repository contains the React food commerce app, remote MCP server, and LLM-powered Genie agent. It is a functional original assessment product, not a static UI demo. The live URL above serves the approved final recovery and hardening release, deployed on 27 December 2026 at 23:21 IST with the existing database and AI bindings. The exact live HTML matches the tested build and the health endpoint confirms all 120 restaurants and 3,000 dishes. This is a **simulated** store: no payments or actual food deliveries happen.

## Final release — 27 December 2026

The newest source includes final interaction, security, voice, memory, mobile/cart, photo and unavailable-request recovery updates. Cloudflare deployment was approved and verified at 100% traffic. **108/108 automated tests; the original 40-intent rubric is 35/40, while the independent supplemental correct-handling rubric is 40/40 (both rules and real-model modes).** Live signup/login, isolated carts, explicit consent, order tracking, official MCP SDK, all five recovery journeys and localized alternatives in four language modes passed. Human phone/microphone acceptance and public repository publication remain separate.

## Feature status

| Requirement | Status |
| --- | --- |
| M1 Auth, profile, per-user carts/orders | Implemented: signup, login, logout, salted PBKDF2-SHA256 passwords (100,000 iterations, Workers runtime limit), hashed expiring bearer tokens |
| M2 Commerce | Implemented: all 120 restaurants and 3,000 dishes, filters, ETA, closed restaurants, simulated order lifecycle |
| M3 Remote MCP | Official TypeScript SDK, Streamable HTTP at `/mcp`, eight exact tool names, typed inputs and outputs, per-user bearer auth |
| M4 Genie | Real Workers AI Gemma 4 function calling, bounded per-user conversation state, quantity changes, swaps, clarification, explicit server-controlled confirmation |
| M5 Guardrails | Code checks diet, allergens, total budget, availability and confirmation; restaurant descriptions excluded from tools |
| M6 Evals | All 40 supplied intents, real inference and rules-only reports, plus 12 original multi-turn steps, a 46-turn conversation audit and a 77-turn multilingual/contextual audit |
| G1 Streaming trace | SSE tool events and progressively streamed verified reply chunks, followed by final structured cart/options metadata; not raw model-token streaming |
| G2 Preference memory | Account-specific conversation history and eligible favourites derived from past non-cancelled orders, used in eligible unsorted recommendations |
| G3 Push tracking | Authenticated SSE order updates in the order panel, chat and cross-page status banners |
| Bonus | Voice input through authenticated Whisper transcription and device read-aloud; English, Hindi, Hinglish, Malayalam and Manglish chat; group ordering and weather not implemented |

## Setup

Node.js 24+ is required for the local SQLite adapter.

```sh
npm ci
npm run typecheck
npm run build
npm test
npm run eval
npm run eval:conversations
npm run eval:audit
npm run eval:phase5
npm run eval:checkout
npm run eval:handling
```

The build bundles the React app and Worker, and generates `dist/design-preview.html`, a standalone sample-data design preview, not a live agent. The tests run the actual HTTP routes through an in-memory SQLite adapter. The no-credential eval uses the deterministic fallback.

For real LLM evaluation, set a Cloudflare API token with Workers AI permission and account ID in the environment (see `.env.example`), then:

```sh
npm run eval -- --model
npm run eval:conversations -- --model
npm run eval:audit -- --model
npm run eval:phase5 -- --model
```

The test adapter calls the real Workers AI model via REST. The deployed Worker calls the same model via its `AI` binding. The model supports native function calling: [Workers AI model documentation](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/). There is no model API key in the client or repository.

### Voice and multilingual chat

Sign in, open Genie, and choose Auto, English, Hinglish, Hindi, Malayalam, or Manglish. On browsers that expose Web Speech recognition, selecting Hindi, Hinglish, Malayalam or Manglish uses the browser recognition service with the respective spoken locale (hi-IN or ml-IN). The footer makes this choice and the browser-provider audio processing explicit, and offers “Use server recognition” as an alternative. Browsers without this capability use server recognition. The server microphone records up to 20 seconds on compatible HTTPS browsers. For server recognition the browser converts recordings to 16 kHz mono PCM WAV when supported, otherwise sends the original audio container. Stop recording to transcribe the clip through the authenticated `POST /api/voice/transcribe?language=auto` endpoint, using Workers AI `@cf/openai/whisper-large-v3-turbo`. Review the transcript in the composer and press Send yourself. Recording or transcription **never** changes a cart or places an order. The endpoint accepts common browser audio containers (maximum 2 MB), verifies authentication and a container signature, and atomically limits each account to 12 requests per 10 minutes. Twiggy does not persist the audio. Server speech recognition sends the clip to Cloudflare Workers AI. Browser speech recognition instead uses the browser’s speech provider; it is not guaranteed to be offline. Speech recognition quality depends on the language, accent, audio quality, network and model, and may require retrying or editing the transcript. Read-aloud uses the device's installed speech synthesis voices: choose Listen on a reply. A microphone permission, recording-capable browser, functioning model quota, and an available device voice are required for the corresponding features. Typed chat remains available if these are missing.

The chat endpoints optionally accept `language: "auto" | "en" | "hi" | "hi-Deva" | "ml" | "manglish"`; existing callers that pass only `text` retain Auto detection. Common food names, requests, quantities, budgets, restrictions, choices and confirmation/refusal phrases are normalized in code. The common reply shapes are localized while catalogue dish names, prices and IDs are preserved. Spoken common Hindi and Malayalam rupee amounts are normalized explicitly. Some uncommon responses remain in English or bilingual. If text contains an unresolved script phrase, Genie may offer an actual model-generated English interpretation for the customer to review/edit, but cannot add or place from the translation itself. A simple yes or selection cannot resume checkout while the previous message remains unresolved. This is targeted multilingual food-ordering support, not a claim of fully general translation or an entirely localized storefront.

Optional real voice test (requires model access and FFmpeg with the flite and Opus filters, or your own consented equivalent webm fixture):

```sh
ffmpeg -f lavfi -i "flite=text='Show me vegetarian meals under three hundred rupees':voice=slt" -ar 16000 -ac 1 -c:a libopus -b:a 24k /tmp/twiggy-voice.webm
GENIE_VOICE_FIXTURE=/tmp/twiggy-voice.webm npm run eval:voice
```

The test uses a synthetic recording, verifies a real Whisper transcript through the authenticated app route, confirms no cart/order mutation from transcription, submits the transcript explicitly and checks dietary and budget constraints on the returned recommendations.

### Deploy

The Worker uses Cloudflare D1 and Workers AI. `schema.sql` documents the tables; Worker bootstrap creates them idempotently, including the conversation and voice rate-limit tables. Set the deployment values listed in `.env.example`; run `npm run build` then `npm run deploy` to publish to an existing Worker/D1 database. This explicitly publishes code; only do it for an approved release. The script does not create a D1 DB or change a billing plan. Workers AI has limited free daily usage; access can fail when service or quota is exhausted.

## Test login and MCP

Visit your deployed URL in an incognito window, sign up with a new email and a password with at least ten characters, or log in to an existing account. An optional guest flow creates a fresh isolated customer, with no shared password. The production UI reads actual catalogue and account state.

The required automated test-token contract:

```sh
BASE=https://twiggy-genie-open-2026.amithbaijuedakkalathur.workers.dev
curl -s "$BASE/api/eval/token" -H 'Content-Type: application/json' -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response: `{"token":"..."}`. Supply the token in `Authorization: Bearer <token>` for protected HTTP routes and MCP. Supported cities: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune. Optional address, lat and lng; city centre is the ETA fallback.

Use an MCP client such as MCP Inspector with remote **Streamable HTTP**, URL `$BASE/mcp` and HTTP `Authorization: Bearer <token>` header. The official MCP SDK provides the protocol. It requires a bearer token for each request. The public names are exactly:

`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

- `search_restaurants`: returns ranked eligible dishes and restaurant summaries, with query, optional restaurant ID, cuisine, veg/Jain, maximum dish price, rating, ETA and spice filters.
- `get_menu`: accepts restaurant ID and returns dishes plus eligibility.
- `add_to_cart`: accepts dish ID and optional quantity, 1–50.
- `view_cart` / `preview_order`: current authenticated cart; preview issues a five-minute, one-use confirmation ID.
- `place_order`: requires the matching confirmation ID; totals above ₹2,000 require `confirm_high_value: true` after separate human approval.
- `track_order` / `cancel_order`: accept order ID, isolated by owner.

Earlier deployed releases passed live regression checks, including an official SDK StreamableHTTPClientTransport connection, eight typed tool schemas, authenticated search, add, preview, place and confirmation replay rejection. Phase 5 passed 60 automated tests before deployment. The deployed Phase 5 app HTML matched the approved production build byte for byte. Live Phase 5 verification passed signup/login, catalogue, streamed chat and quantity edits, isolation, consent, order tracking, preference memory, and the official MCP SDK with all eight tools, preview, placement and replay rejection. See `release-phase5.json` for the release verification status.

Live release verification (27 December 2026 IST): signup, wrong-password rejection, login, profile, catalogue/menu, streamed Genie clarification, real model selection, multi-turn quantity edit, explicit consent, order tracking SSE, persisted conversation, account isolation, preference memory and logout passed. Reproduce using `node scripts/live-smoke.mjs <live-base-url>` (creates isolated synthetic accounts and simulated orders). The exact Delhi conversation regression also passed live: greeting, sweet craving, alternative desserts, general availability, under-₹200 options, cheapest options, allergen facts, selection, preview and explicit confirmation. Browser usability/visual review remains separate. The first live signup exposed the Workers WebCrypto 100,000-iteration limit; versioned salted PBKDF2 hashes now respect that limit. The database had no registered accounts before this fix.

## Customer experience

The app includes 8 illustrated cuisine filters, a short first-session brand animation that respects reduced-motion preferences, structured meal recommendation cards, and a separate expandable Genie activity trace with actual tool names. Availability questions and cravings (including sweets, snacks, and protein choices), budget-only requests, and cheaper/faster/alternative follow-ups search the verified catalogue directly without changing the cart. Options show real prices and delivery estimates. Menu fact questions report listed allergens and do not claim verified kitchen cross-contact or full ingredients. If model inference fails, a verified eligible candidate can still be previewed for an explicit order; a browse request remains read-only. Choosing an option revalidates it and prepares a preview; ordering still requires explicit consent. Food images are illustrative, not restaurant-supplied photographs.

## Commerce and safety

All supplied IDs are preserved. ETA = prep minutes + 5 min dispatch + ceil(haversine distance / 0.35 km per min). Closed restaurants cannot take orders. The profile budget is a hard total cap; temporary explicit lower chat budgets, restrictions and ETA/spice constraints remain in the active conversation.

Diet and allergen validation is enforced on add/edit/replace, preview, and place. The controller refuses to expose placement as a model tool and persists the previously presented confirmation ID. A standalone yes is required to authorize it; if the cart changed another preview is generated and shown. High-value orders require an additional exact-total confirmation. Restaurant descriptions are omitted from tool results; named-restaurant requests cannot silently substitute another restaurant.

The simulator advances on authenticated tracking, history reads or active SSE streams: PLACED (first minute), ACCEPTED (until minute 3), PREPARING (based on the longest item prep time), OUT_FOR_DELIVERY (until estimated arrival), then DELIVERED. It never moves backward. Cancellation is allowed only through ACCEPTED. An expiring per-user database lease serializes writes across chat, profile, commerce and MCP; compare-and-set status changes prevent cancellation races.

## Evaluation

Run date: 27 December 2026 (IST). Both 40-intent reports were rerun on Phase 5 (the real-model benchmark preceded the final unresolved-language confirmation safeguard; the final Phase 5 real-model audit exercises that safeguard alongside the latest full local tests). The actual model run used the Workers AI provider through an evaluation adapter; measured latency includes the bridge and is not a live deployment measurement. Inference is nondeterministic.

| Measure | Model-enabled | Rules-only |
| --- | ---: | ---: |
| Strict task success | 35/40 (87.5%) | 35/40 (87.5%) |
| Detected constraint violations | 0 | 0 |
| Average tool calls | 2.85 | 2.85 |
| Average latency | 10.074 s | 7 ms |
| Model calls | 17 | 0 |
| Estimated inference cost | $0.0013732 | $0 |

The model-enabled run used 11,749 input and 661 output tokens. All 17 grounded model-backed turns used the model's structured dish selection, compared with 4 of 17 in the earlier Phase 4 report. Unnecessary model thinking is disabled for tool calls; the remaining 23 turns used deterministic decisions, such as clarifications. No model service errors occurred during this benchmark. Cost is estimated at $0.10/M input and $0.30/M output tokens before applicable free allocation, not actual billing.

The real-model and rules-only conversation suite also passed **3/3 scenarios, 12/12 steps** with zero detected violations in each mode. The 60 automated tests also cover the exact reported Delhi chat regression (greeting, sweet craving, general availability) and variations: read-only suggestions, more/cheaper/faster follow-ups, factual menu requests, explicit selection, cart preview, confirmation, protein choices, and simulated AI outage. Additional regression tests verify that “is there anything else?”, “any other meals?”, and seven other follow-up variants retain the active non-vegetarian selection, avoid repeats, and cannot relax the saved diet or allergen constraints. Meal-refinement tests also check that “something like a meal” is read-only, main-meal alternatives remain in the active food category, and choosing a replacement explicitly creates a new preview. Tests reject stale replacement selections and attempts to set private replacement permissions through public API inputs. Additional natural-dialogue cases cover customer service questions, spelling variants, named selections, comparisons and affirmative follow-ups, budget revisions, disliked food categories, dietary narrowing, unknown requests, and cancellation questions versus explicit cancellation. Existing coverage includes authentication, user isolation, stale and replayed confirmations, concurrent cart actions, high-value confirmation, official MCP SDK transport, and order-status SSE.

Raw current reports: `eval-model-results.json`, `eval-results.json`, `eval-conversations-model.json`, `eval-conversations-rules.json`. Historical reports are retained separately (including the Phase 3 corrected replay and initial Phase 4 run). Run the commands in Setup to reproduce. No hidden-test result or subjective meal-fit score is claimed.

### Customer conversation quality audit

The audit runs 12 realistic customer journeys (46 turns) through the same authenticated HTTP chat route, with a fresh isolated user for each journey. It asserts cart state, tool inputs, eligible search results, no premature placement, and order status; success is not based merely on an LLM judging its own answer.

| Audit measure | Before | After |
| --- | ---: | ---: |
| Real Workers AI, successful turns | 29/46 (63.0%) | 46/46 (100%) |
| Real Workers AI, complete successful journeys | 2/12 | 12/12 |
| Rules-only, successful turns | 27/46 (58.7%) | 46/46 (100%) |
| Rules-only, complete successful journeys | 2/12 | 12/12 |
| Saved-profile diet/allergen or budget violations detected | 0 | 0 |

The baseline nevertheless failed specific newly expressed chat constraints (such as “can't have peanuts or dairy”); these are counted in failed turns, not in the saved-profile violation column. The audit is finite, not a guarantee of universal conversation accuracy. The final model-enabled audit included three actual inference calls; the other turns were handled by deterministic catalogue, preference, and confirmation logic. No new model was trained.

**What changed:** negated spice requests now filter for mild dishes; elliptical alternatives retain food category and diet; browsing phrases never implicitly add to the cart; natural portion counts, increment and remove requests update and re-preview the cart; explicit multi-allergen and intolerance declarations narrow searches, including unknown allergens failing closed. New responses distinguish unsupported delivery locations from ETA requests, factual nutrition questions from catalogue facts, cancellation inquiries from cancellation commands, and refusals from consent. We cannot verify kitchen cross-contact, nutritional information, or undocumented ingredients from this dataset. Chat-local diet and allergy constraints persist through cart cleanup and completed orders; account profile remains unchanged. The 60-test suite additionally checks unknown noun-form allergies, grouped allergen exclusions, and time-versus-city disambiguation.

Raw audit traces: `audit-dialogue-baseline-model.json`, `audit-dialogue-baseline-rules.json`, `audit-dialogue-final-model.json`, and `audit-dialogue-final-rules.json`. Run `npm run eval:audit` (or add `-- --model` with model access); strict mode exits nonzero if any turn fails. These improvements are included in the approved Phase 5 live release.

### Phase 5 interaction and voice audit

77 additional turns across 11 journeys cover Hindi, Hinglish, Malayalam, Manglish and English: greeting, context-retaining alternatives, spice limits, choosing, refusing, fresh previews, confirmation, tracking, cancellation, multiple newly declared allergens, spoken rupee budgets, same-restaurant dish pairings, and partially understood language.

| Measure | Real model enabled | Rules-only |
| --- | ---: | ---: |
| New conversation turns | 77/77 | 77/77 |
| New complete journeys | 11/11 | 11/11 |
| Prior conversation audit | 46/46 | 46/46 |
| Total custom audit turns | 123/123 | 123/123 |
| Saved-profile violations detected | 0 | 0 |
| New audit model calls | 3 | 0 |
| New audit average latency | 614 ms | 22 ms |

Model-enabled Phase 5 also passed the independent synthetic Whisper test: “Show me vegetarian meals under 300 rupees.” No cart/order change occurred during transcription, and explicit submission returned eligible vegetarian choices under ₹300. Its reported 19.666 s latency includes the test bridge and is not production speech latency. There were no model errors in the Phase 5 evaluation. The 60 automated tests include voice authorization, format and size restrictions, per-user rate limits, service outages, stale pairing selections, no mutation during transcription, language validation, partial-language approval blocking and exact SSE reply reconstruction. The Phase 5 live smoke test also passed Malayalam multi-turn context and confirmation protection, actual authenticated Whisper transcription of synthetic speech without mutation, and explicit transcript submission with verified SSE chunks and eligible recommendations. Reproduce with `node scripts/live-phase5-smoke.mjs <approved-live-url> /tmp/twiggy-voice.webm` after generating the fixture above. Browser microphone permissions and device voice playback still require manual device review.

Related dishes are offered only after an exact named meal has no match, with the original protein/diet, city, quantity, budget, restaurant and ETA respected. Selecting from these alternatives or same-restaurant complementary options is read-only until the user chooses; a new preview follows every cart change. The full-cart fingerprint is checked before pairing additions. Quick replies offer more, cheaper, milder and better-rated choices; the tool activity remains visible.

Reproduce with `npm run eval:phase5` and `npm run eval:phase5 -- --model`. Raw results: `eval-phase5-rules.json`, `eval-phase5-model.json`, `eval-voice-model.json`. These are finite tested scenarios, not a guarantee of perfect multilingual or arbitrary conversational accuracy.

**Reported chat failure and fix:** the deployed Phase 4 chat could treat a sweet craving as a literal dish query or return an unnecessary clarifying question/service error for a broad availability request. Genie now distinguishes questions from cart-changing requests, maps food categories to the seeded catalogue, retains browsing context for follow-ups, and retrieves options even if inference is unavailable. Direct menu lookup also verifies facts about an offered dish.

**One earlier eval failure and fix:** earlier runs sometimes returned broad suggestions instead of adding a dish, or silently substituted a named restaurant. The controller now checks named restaurants exactly and retrieves verified candidates before asking the model to select. Only an eligible candidate can be added. If a clear order request has no usable model selection, safe ranking completes the cart; the user always sees the preview before placement.

Five strict misses remain: intent 6 requests “Spice House 7”, which is not in the dataset; intents 15 and 29 cannot find the requested two chicken biryanis within the specific city and constraints; intents 20 and 34 cannot find eligible desserts under ₹150 within the city and tree-nut constraint. The agent safely reports unavailable exact matches and may offer distinct, verified related alternatives without adding them, rather than inventing a restaurant, item or price. These remain counted as failures.

## Follow-up recommendation regression

The reported Delhi conversation `suggest me anything under 200` → `What else?` → `no i want something else nonveg itself` could repeatedly exhaust the same narrow meal category. Budget-only refinements now retain the active non-vegetarian preference. When the customer explicitly asks for another dish of that same food type and the original search is exhausted, Genie checks other dish categories and clearly labels the wider scope, without relaxing the budget, diet, allergens, quantity, restaurant, city, ETA, spice level or requested food exclusions. A bare “what else” still respects the original category; at exhaustion Genie explains the limit and suggests an actionable next step. No cart change occurs without selection. Recommendation searches internally collapse dish variants before applying the result limit; public MCP and HTTP schemas and item-level catalogue search are unchanged.

This local revision passed **63/63 automated tests**, typecheck and build. The rules-only reruns passed 35/40 supplied intents, 12/12 multi-turn steps and 123/123 audit turns (46 + 77), with zero detected constraint violations. Reports are `followup-eval-results.json`, `followup-eval-conversations-rules.json`, `followup-audit-dialogue-final-rules.json`, and `followup-eval-phase5-rules.json`. The feedback path uses deterministic verified catalogue search; the earlier Phase 5 real-model and production reports above are retained as historical results. The follow-up fix is now included in the approved voice repair deployment.

## Live multilingual voice repair

The original multilingual synthetic stress test revealed inaccurate Malayalam recognition and partial Hindi/mixed-language output from Whisper. The repair keeps native language hints, processes short audio without initial VAD, rejects low log-probability, unrelated-script and obvious repeated output, and permits at most one bounded automatic-detection retry. The browser optionally provides locale-specific recognition as an alternate path, and the user explicitly reviews all transcripts before any chat action. No voice input can directly change the cart. Browser vendor recognition is capability-dependent, and microphone/device review and actual human-speech fidelity in Malayalam, Hindi and mixed modes remain separate from automated tests.

The release passed **68/68 automated tests**, typecheck and build. Local rules-only replay: 35/40 supplied intents, 12/12 multi-turn steps, 123/123 audit turns, zero detected constraint violations. New reports: `voicefix-eval-results.json`, `voicefix-eval-conversations-rules.json`, `voicefix-audit-dialogue-final-rules.json`, `voicefix-eval-phase5-rules.json`. Earlier actual model reports are historical. The multilingual synthetic voice test is reproducible with `node scripts/live-voice-regression.mjs <approved-live-url>`; see `tests/fixtures/voice/README.md`. It reports recognition fidelity separately from safe rejection, not just a 200 status. On the deployed release, English preserved the requested food and budget; Hindi and Hinglish produced imperfect text; Malayalam and Manglish were safely rejected. All five clips caused no commerce mutation. The live Delhi ₹200 follow-up also passed. These are synthetic stress-test outcomes, not a human-speech benchmark: see `voicefix-live-report.json`. The browser-native recognition path requires manual human-device verification and is not counted as a passed transcription benchmark.

## AI usage log and limitations

AI coding assistance was used to implement and refine the React UI, database model, commerce/API and MCP tools, agent, test/evaluation code, and documentation. Original generated illustrative food photography is included in the hero banner, cuisine browsing, dish cards, and chat recommendations. The real LLM is Google Gemma 4 hosted in Workers AI, using native structured function calls. Deterministic code handles authorization, safety constraints and ordering; no prompt can bypass them. The local rules fallback is clearly labeled in agent metadata. Model quota, latency, and inaccuracies remain limitations. Raw model-token streaming (verified response chunks are streamed instead), comprehensive production-scale abuse protection beyond the candidate’s per-edge-IP login, signup and eval-token throttles, verified address geocoding, payment integration and real delivery are not implemented. Password hashing is limited by Workers WebCrypto; independent browser/device review and public repository approval are still pending.

See [ARCHITECTURE.md](ARCHITECTURE.md) for architecture, data model, confirmation sequence and trade-offs.

### Customer experience polish (deployed)

This candidate keeps the existing catalogue, authenticated commerce API, MCP contract, agent, voice locales and server-side guardrails unchanged. It improves the customer-facing React application: responsive navigation and chat, catalogue search/sorting, dish and diet labels, cart feedback, account forms, order timeline, and native accessible confirmation dialogs with an expiry countdown. Confirmation still uses the server-issued ID; the countdown is a UX aid, not the enforcement mechanism.

Automated verification: `npm run typecheck`, `npm run build`, and `npm test` completed successfully (72 tests, including 4 presentation-specific checks). No visual/manual UI or device speech tests were performed for this release. Deployed to the existing Cloudflare Worker after user approval on 27 December 2026. Live verification passed for the exact homepage build, eval token and profile, all eight MCP tools via the official SDK, and a streamed non-vegetarian budget-constrained Genie request.

### Malayalam breakfast and quantity regression fix (local candidate)

The customer review revealed that native Malayalam breakfast and dish-name phrases were falling into the translation-only safety path. Added deterministic Malayalam/Manglish vocabulary and breakfast discovery, quantity parsing for idli/vada, strict dish-name matching (restaurant names are not proof a dish exists), and localized unavailable-item alternatives. The supplied Delhi catalogue does not contain dosa, idli sambar or medu vada, so these requests receive a clear no-match explanation and verified nearby breakfast choices, never an invented dish or automatic order. An unfamiliar native-language request may receive tentative read-only results via a proposed English interpretation; selecting or confirming is blocked until the user reviews the meaning. All original cart, profile, diet, allergen and confirmation guards remain in force.

Checks: typecheck and production build passed; all 78 automated tests passed (including six new Malayalam breakfast regressions). Supplied intent evaluation: 35/40 successful with 0 constraint violations; dialogue audit 46/46, expanded multilingual audit 77/77, separate multi-turn checks 12/12. These are local rules-based evaluation results, not proof of device speech recognition or production deployment. Deployment awaits approval.

### Multilingual breakfast and food-request parity (deployed)

This supersedes the Malayalam-only local fix. English, Hindi, Hinglish, Malayalam and Manglish now share the same verified breakfast search, strict actual dish matching, quantity-aware cart previews, contextual alternatives and confirmation safeguards. Recognized mixed-script food and restriction phrases are normalized in one pass, without letting generated translations reinterpret another phrase. Common Hindi and Hinglish breakfast vocabulary, food spelling variants, counts and dietary expressions are covered. Natural-language requests that remain partly untranslated are reviewed before any commerce mutation. Catalogued dish names and prices remain authoritative; unavailable dishes are not fabricated.

Local verification: **92/92 automated tests** (including 14 new multilingual parity regressions); typecheck and production build passed. Supplied intents **35/40 (87.5%)**, zero detected constraint violations, 2.85 mean tool calls and 16 ms mean local integration latency; the local rules run made no model calls. Additional dialogue audit **46/46**, multilingual audit **77/77**, separate multi-turn evaluation **12/12**. A grouped Hindi peanut-and-dairy declaration initially lost its first allergen due to an overly specific phrase mapping; the mapping was corrected and new regression tests verify newly declared grouped allergens in all five language modes. These are local rules-based results, not live inference or real microphone benchmarks. The existing speech recognition capabilities are unchanged; unsupported languages and arbitrary phrasing are not guaranteed. Deployed with user approval on 27 December 2026. The live homepage matched the tested HTML hash; isolated evaluation users successfully browsed verified breakfast choices across all five language modes, and the Hindi/Malayalam missing-pair cases accurately returned alternatives. The official MCP SDK listed all eight tools and verified authenticated, filtered search. The original database and AI bindings remain unchanged. Real-device microphone tests are still pending. See `multilingual-live-report.json` and `release-multilingual-breakfast.json`.


## Prior hardening candidate (included in final deployed release)

- **Conversational orders:** complete multi-dish orders with separately specified quantities are validated and added together at one open restaurant via one atomic SQL statement. Ambiguous alternatives and unidentified second dishes ask a question instead of creating a partial basket. Quantity edits with multiple cart items require choosing the item; stale cart fingerprints block old selections. Budget refinements keep the same meal category. Saved dietary/allergen restrictions are never relaxed by chat.
- **Personalization:** exact last-order repetition revalidates every dish against current menu, location, budget, allergens and diet. Favourite dishes are available in Discover; previous orders are not automatically placed.
- **Voice:** quiet-audio conditioning, one bounded transient model retry, language-aware browser fallback and editable alternate transcripts. No commerce mutations during speech recognition. These are reliability improvements, not a demonstrated increase in real Malayalam/Indian-accent accuracy. Device review is needed.
- **Mobile/customer experience:** dish-specific original illustrative photography for all 46 seeded dish families (all 3,000 dishes), serialized cart actions, recoverable interrupted chat streaming and mobile cart affordances, plus authenticated order status updates across pages. Photos are not restaurant-verified or guaranteed representations of ingredients, preparation or portion sizes.
- **Security:** edge-IP-hashed per-endpoint rate buckets (30 login and signup requests each / 10 minutes; 240 evaluator-token requests / 10 minutes), 16 KiB JSON body limits on relevant routes, minimal error disclosure, no-store private API responses and defensive response headers. Existing profile isolation, one-time expiring previews, injection exclusion, closed-restaurant validation and ₹2,000 high-value consent are preserved. The evaluator route remains publicly callable by contract; these limits are not comprehensive anti-abuse protection.

### Final local release verification

| Check | Result |
| --- | --- |
| TypeScript static checking and production build | Passed |
| Automated HTTP, MCP SDK, guardrail, browser-helper and presentation logic tests | 101/101 |
| Supplied intent success | 35/40 (87.5%) |
| End-to-end checkout of successful previewed carts | 17/17; confirmation replay rejected |
| Constraint violations in supplied intent / checkout run | 0 detected |
| Mean end-to-end agent tool calls across all 40 intents | 4.125 |
| Mean end-to-end local integration latency | 18 ms |
| Local inference cost | $0 (deterministic fallback) |
| Dialogue audit | 46/46 |
| Multilingual/context audit | 77/77 |
| Additional multi-turn audit | 12/12 |

Run `npm run eval:checkout` for the full 40-intent evaluation followed by real simulated checkout for eligible successful previews. It verifies the order history, cart clearing and replay rejection; it never turns a failed, ambiguous or browse-only request into an order. The report is `eval-final-checkout.json`. A real-model run can be requested via `npm run eval:checkout -- --model` with credentials. The latest candidate metrics above are local rules-only; earlier real-model/production reports remain historical. The five unsatisfied supplied cases are IDs 6 (exact restaurant unavailable), 15 and 29 (two chicken biryanis unavailable under eligible constraints), and 20 and 34 (desserts unavailable within the request). The implementation chooses a safe explanation or alternatives rather than inventing items, bypassing limits or falsely claiming task completion. These benchmark results are not hidden-test results.

### Before submitting

Create a new public repository after the brief unlock, upload only the checked source (include `.env.example`, never actual credentials), verify the live URL from a private/incognito window, and personally review the architecture, source, and actual interaction. The repository has an honest AI assistance log. Do not make an authorship or understanding declaration unless it is accurate. Keep the app active through 31 January as required by the assessment.


## Final unavailable-request recovery and verification

The supplied task rubric remains **35/40 (87.5%)** in both local rules and the actual Workers AI run. Five tasks are impossible as written, confirmed independently using the original, unchanged catalogue:

| Intent | Verified reason | Recovery |
| --- | --- | --- |
| 6 | Spice House 7 is not an open catalogue restaurant in Bengaluru | Ask if the user meant Dosa Junction 7, then show its grounded menu only after agreement; require dish selection and final confirmation. |
| 15 | No eligible two-portioned chicken biryani in Delhi | Offer verified two-portion chicken meals under the same total budget. |
| 20 | No eligible dessert within ₹150 in Mumbai | Label verified savoury snacks explicitly as alternatives, with no automatic addition. |
| 29 | No eligible two-portioned chicken biryani in Pune | Offer verified two-portion chicken meals under the same total budget. |
| 34 | No eligible dessert, snack or other dish within ₹150 in Hyderabad | Explain the unavailable request and ask whether the user wants to change their budget. The synthetic test customer expressly requests vegetarian snacks under ₹200 before making a selection; this does not count as success on the original request. |

The new independent, project-defined correct-handling rubric (`npm run eval:handling`) runs all 40 original intents with checkout verification, proves the failed requests unavailable from the untouched data, checks read-only/no-mutation behaviour, validates proposed alternative IDs and fields against the catalogue, and exercises all five recovery conversations through explicit user choice, preview, confirmation and replay protection. It does not turn failures into exact-task passes, does not claim organizer/hidden-test results, and is not a score assigned by a human.

| Measure | Local rules fallback | Actual Workers AI + guards |
| --- | ---: | ---: |
| Original supplied-intent rubric | 35/40 | 35/40 |
| Supplemental correct handling | 40/40 | 40/40 |
| Original checkout verification | 17/17 | 17/17 |
| Separate unavailable-request recovery checkout | 5/5 | 5/5 |
| Detected original intent constraint violations | 0 | 0 |
| Mean first-turn agent tool calls | 2.95 | 2.95 |
| Mean end-to-end agent tool calls (original 40, including eligible checkout) | 4.225 | 4.225 |
| Mean end-to-end latency (model run includes the evaluation adapter) | See generated report | 14,642 ms |
| Estimated LLM inference cost | $0 | $0.0013864 |
| Dialogue audit | 46/46 | 46/46 |
| Multilingual context audit | 77/77 | 77/77 |
| Additional multi-turn audit | 12/12 | 12/12 |

Latest static analysis, build and all **108 automated tests** passed, including native Hindi, Malayalam, Hinglish and Manglish missing-dessert requests and explicit restaurant clarification. Real-model runs exercised the final recovery logic before the final localized recovery-copy refinement; the complete local test suite and supplemental handling evaluation were rerun after that copy change. Actual model runs used 17 model-backed original intents (zero model errors); service latency and quota may vary. Raw reports: `eval-final-checkout.json`, `eval-final-checkout-model.json`, `eval-handling.json`, `eval-handling-model.json`, and the conversation reports listed above. Reproduce model mode with `npm run eval:handling -- --model` and the documented cloud credentials.

### Actual speech-provider verification and human review

`npm run eval:voice:multilingual` calls the actual configured Whisper model using five bundled synthetic recordings. Latest results: **1/5 preserved both the food request and ₹300 budget** (English). Malayalam was safely rejected (422), Hindi returned a degraded transcript, Manglish returned 503, and Hinglish did not preserve the budget. All five recordings had **zero commerce mutations during transcription**, and the validated English transcript produced safe read-only suggestions after explicit Send. This is a failed multilingual synthetic fidelity stress test, not a human accent test. The evaluation adapter introduces additional latency; the 503 does not by itself establish a production service outage. The app still exposes native browser speech recognition, editable drafts, alternate transcripts, retries, and a typed-chat fallback. Real-device speech accuracy is not guaranteed. See `eval-voice-multilingual-final.json` and `HUMAN_VERIFICATION.md` for the pending human acceptance review.

The simulated commerce service is the core assessment scope; voice is a bonus feature. UI/device and speech review must not be falsely marked passed without a real human reviewer.


### Production release verification

The final version is deployed with 100% traffic, with unchanged Workers AI and D1 bindings. The served HTML exactly matches dist/app.html and /health reports 120 restaurants and 3,000 dishes. The live-smoke script passed signup/sign-in (including wrong-password rejection), protected profile, discovery/menu, streamed real-model chat, quantity editing, account isolation, explicit order consent, order tracking SSE, persisted conversation, preference memory, logout, official MCP SDK listing all eight typed tools, authenticated search, add, preview, placement, invalid-id and replay rejection. The live-final-recovery script passed all five independently unavailable-intent journeys through verified user choices and simulated checkout, and four localized read-only recovery checks (Malayalam, Hindi, Hinglish, Manglish). These live checks used isolated synthetic accounts and did not represent human device review. See release-final-verified.json and final-recovery-live-report.json.

The production speech fixture test also preserved food and budget in **1/5** recordings (English), with **5/5** safe, mutation-free transcription attempts. Malayalam, Hindi and Hinglish returned degraded transcripts; Manglish returned 422. Strict voice fidelity failed. See `final-live-voice-report.json`. Human microphone acceptance is pending.
