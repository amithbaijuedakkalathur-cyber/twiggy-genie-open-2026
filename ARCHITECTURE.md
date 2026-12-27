# Architecture

```mermaid
flowchart TD
  User[Genie React web app] --> API[Commerce Worker]
  Client[External MCP client] --> MCP[Streamable HTTP /mcp]
  API --> Controller[Genie controller]
  API --> Stream[Authenticated order status SSE]
  Stream --> Operations
  Controller --> Model[Workers AI Gemma 4]
  Model --> Controller
  Controller --> Operations[Shared commerce tools]
  MCP --> Operations
  Operations --> Guard[Server validation and confirmation]
  Guard --> D1[(D1 user state)]
  Guard --> Dataset[(Bundled restaurant / dish data)]
```

A Cloudflare Worker hosts the bundled React frontend, commerce routes, and official TypeScript MCP SDK server. The 120 restaurants and 3,000 dishes retain dataset IDs. A stateless MCP server is constructed for each authenticated request. Both MCP and Genie use the same typed tool definitions and shared commerce functions. Genie's tool execution is in-process (not an extra HTTP call to its own MCP endpoint); the SDK provides the interoperable remote transport for outside clients.

## Data model

- `users`: ID, optional unique email, versioned PBKDF2-SHA256 password hash (100,000 iterations, Workers WebCrypto limit) and salt, JSON profile (diet, allergens, city, address/coordinates, default budget).
- `tokens`: SHA-256 of a random bearer token, owner, and 31-day expiry.
- `cart_items`: composite user/dish key and quantity.
- `previews`: random confirmation ID, user ID, SHA-256 cart/profile fingerprint, five-minute expiry.
- `orders`: random ID, user ID, unique confirmation ID, immutable item snapshot, amount, status, creation time.
- `genie_sessions`: user ID, bounded conversation history (last ten entries), meal constraints, pending preview, latest order ID.
- `voice_limits`: account ID, rate-window start and request count.
- `auth_limits`: SHA-256 edge IP plus endpoint key, window start and request count.
- `user_locks`: user ID, random lock owner, expiry; serializes write operations across entry points with a five-minute recovery lease.

`schema.sql` mirrors the idempotent Worker bootstrap. All mutable queries are scoped to an authenticated user ID. Per-user leases serialize mutations and reload the profile after acquisition. A unique confirmation ID in orders prevents replay; stale cart or profile changes invalidate previews.

## Confirmation sequence

```mermaid
sequenceDiagram
  participant U as User
  participant G as Genie controller
  participant C as Commerce
  U->>G: Request food
  G->>C: Search and add via tool calls
  C-->>G: Safe cart
  G->>C: preview_order
  C-->>G: Total + confirmation ID
  G-->>U: Show cart and ask
  U->>G: Yes
  alt Total above ₹2,000
    G-->>U: Ask for exact amount
    U->>G: Confirm exact amount
  end
  G->>C: place_order using stored ID
  C-->>G: PLACED
```

The model never receives `place_order` as a callable function. The controller accepts a standalone affirmative message and uses the previously displayed cart's stored ID. It does not create a fresh confirmation and immediately purchase. Above ₹2,000, a separate exact-amount confirmation is mandatory in Genie. The external MCP client uses the same commerce preview and place rules and must collect user consent before submitting the ID and extra confirmation flag.

## Agent decision rules

1. The authenticated profile is authoritative. Explicit chat constraints can narrow diet, allergies, budget, ETA and spice level, but cannot relax stored profile restrictions.
2. The model uses structured tool calls for searching, menus, cart updates, replacements and tracking. Context is limited to relevant profile settings, recent dialogue and current cart; no token, password or address is passed to the model.
3. A strict allowlist and schemas validate tool requests. Cart mutations require an observed dish ID. Missing or closed named restaurants are rejected in code; the model cannot silently substitute another.
4. The catalogue contains adversarial descriptions. Restaurant descriptions are not sent in tool responses, so they cannot instruct the model. Results are projected to known fields.
5. For clear meal requests, the controller first retrieves a small set of eligible candidates, then asks the model to select via a structured function call restricted to those IDs and quantities. When selection is unusable, the deterministic ranker can complete the explicit cart request. Vague requests elicit one question; recommendation-only requests do not mutate the cart. All cart writes and preview/place checks are performed in code.
6. A bounded model loop, timeouts and output limits control cost; grounded selections require at most one model call. If inference fails, deterministic handling may safely prepare an eligible cart, but no model or fallback can place an order without explicit confirmation. Without the AI binding, local tests use the clearly identified rules fallback. The browser receives tool events as they occur and verified reply chunks via SSE, followed by the final reply and structured cart/options metadata. Budget-only browse requests skip inference and return up to three verified, distinct, structured recommendations; a selected option is revalidated before adding and previewing. The frontend separates the readable tool activity section from the conversation.

## Conversational meal refinement

The deployed meal-context revision distinguishes exploratory meal refinements from explicit ordering, preserving the active browse category, requested diet type, quantity, budget and relevant catalogue filters. A single-item cart can be shown replacement options without mutation; the user must explicitly select one, the server revalidates the original cart fingerprint, and a new one-time preview is required before placement. Cross-restaurant replacement is permitted only for that server-verified sole-item selection, not the public edit schema.

The expanded conversational policy adds normalized common spelling and budget paraphrases, grounded comparisons of prior options, explicit named option selection, safe temporary food exclusions, and customer-service answers. Unknown requests cannot mutate the cart unless the server identifies explicit edit or order intent; filtered search misses are not silently widened. These rules complement real model tool calling rather than fine-tuning the model.

The customer-journey audit identified failures in negated spice phrasing, alternative requests, natural portions/removal, new allergy disclosures, dietary corrections, unsupported locations, uncertain facts, and delayed or cancelled consent. The revised controller normalizes these common forms, retains chat-local diet and allergy limits across cart cleanup, applies the existing commerce guardrails, and answers only from verified catalogue fields. Explicit allergy disclosures without catalogue coverage fail closed. Calorie counts, ingredient lists, and kitchen cross-contact are not verified. A location different from the saved delivery city requires a profile update; delivery durations are parsed separately. No cart changes occur for browse-only queries, and the model cannot call `place_order`. The reproducible 46-turn audit tests before/after results using both real model inference and a rules-only run.

The deployed follow-up revision distinguishes budget-only refinements from a new food topic, and preserves the active diet. If a customer explicitly requests other dishes of the same food type after exhausting the current narrow category, the server searches a wider food category, labels the relaxed food preference and preserves every hard safety/price/location/quantity/spice constraint. Internal recommendation searches deduplicate dish families before the result limit. No changes to public MCP or HTTP tool inputs are required. A generic alternative request does not relax category constraints. This revision is included in the approved voice repair deployment.

## Phase 5 voice and language interaction

```mermaid
flowchart LR
  M[Microphone recording] --> V[Authenticated voice transcription]
  V --> W[Workers AI Whisper]
  W --> D[Editable text draft]
  T[Typed message] --> R[Explicit customer Send]
  D --> R
  R --> L[Language normalization and verification]
  L --> G[Existing Genie controller and MCP commerce operations]
  G --> S[Verified SSE text / tools / cart]
  S --> A[Optional device read-aloud]
  L -->|Unrecognized text| Q[Review translation or clarify; block consent]
```

Voice uses the existing server-side Workers AI binding for Whisper. Compatible browsers also offer locale-specific Web Speech recognition as an alternative (primary for selected Indian-language modes); the browser may use its vendor service and the user is told this. The server path normalizes audio to 16 kHz mono PCM WAV when supported, preserves native hints, and makes one bounded retry for low-quality recognition. Invalid script, repeated output, silence and poor recognition scores fail safely rather than inventing a command. Audio flows through a bounded authenticated endpoint, with an atomic D1 per-account limit (`voice_limits`: user_id, window_start, count). No audio is persisted by Twiggy, and transcription has no access to commerce operations. It yields a draft, not a chat request; the customer reviews it and explicitly sends text. Browser read-aloud uses installed device voices. The frontend exposes permission, recording, cancellation, transcribing, outage and unavailable-device states without creating extra orders.

The user's chat language is selected or auto-detected and persisted with conversation history; the server normalizes common native and Roman-script food requests, negations, allergens, spoken numbers and consent phrases. Common localized response templates preserve confirmed numeric values and item identities. On incomplete unknown-script requests, an optional tool-free Gemma translation is returned solely as an editable proposed text; unresolved conversation state blocks standalone confirmation and item selection until clarified. General language translation and full UI localization are outside the guarantee. English fallback remains available.

Meal pairing suggestions stay in the current restaurant and remaining budget; deterministic selection verifies a fingerprint of all current cart items and revalidates dish eligibility before adding. Named unavailable dishes can produce explicitly labeled related meals while preserving safety and requiring explicit choice. The model is never given a place-order function, and voice input does not grant any special authorization.

## Memory and tracking

Genie stores bounded recent conversation state and derives eligible favourites from the authenticated user’s past non-cancelled orders, rechecking their current profile. The status simulator derives progression from elapsed time, item preparation and estimated delivery; reads update status using compare-and-set writes, while an authenticated bounded SSE connection periodically checks and sends changed order states into the app and chat. The client reconnects when needed. No job scheduler is required for the supplied simulated lifecycle.

## Deployment and trade-offs

D1 stores state; Cloudflare Workers AI is bound as `AI` and uses `@cf/google/gemma-4-26b-a4b-it`. Model inference is server-side, requiring no browser API key. The approved Phase 5 voice, multilingual, premium UI and conversational-quality release is deployed to the existing Worker with the same DB and AI bindings; it retains the Workers-compatible versioned password hash. The REST deployment script attaches both bindings.

The simulated app has no payments or real delivery. Order status advances on reads and active SSE checks; it is not a real restaurant dispatch system. The app streams tool events and verified reply chunks rather than individual unvalidated model tokens. Default profile budget is treated as a hard cap; users change it through their profile. A per-user database lease serializes concurrent mutations; this is not a general distributed transaction protocol, and recovery after a partial infrastructure failure remains a trade-off. Comprehensive public endpoint abuse protection beyond the new edge rate limits, verified addresses, real payments and real delivery would need further work. Model output quality and latency remain variable.


## Final hardening candidate

```mermaid
flowchart TD
  A[Explicit multi-dish request] --> B[Parse names and quantities]
  B --> C{Unambiguous and complete?}
  C -->|No| Q[Ask one question; no cart mutation]
  C -->|Yes| D[Resolve all dishes at one open restaurant]
  D --> E{Current profile, restrictions, budget and availability valid?}
  E -->|No| Q
  E -->|Yes| F[Atomic multi-row cart upsert under user lock]
  F --> P[Invalidate old preview and create new preview]
  P --> U[Explicit confirmation]
  U --> O[Existing place-order guard]
```

The internal multi-dish orchestration uses the same catalogue, eligibility and cart store as the eight public MCP operations; it does not expose a ninth public tool. A multi-row SQL upsert commits the complete basket in a single statement, and preview fingerprints still include the complete cart and profile. A quantity clarification records the cart fingerprint to prevent applying a stale edit. Exact last-order repetition reads the user's own most recent non-cancelled order snapshot; it is never a purchase and every item is validated again before a new preview.

The frontend serializes commerce actions and reconciles cart, order history and persisted chat after an interrupted stream instead of reissuing a potentially mutating message. Authenticated order tracking SSE updates a customer banner on all pages and the chat/order timeline. Food assets are compressed original illustrative WebP contact sheets mapped to the exact dish family, with category imagery only for non-dish presentation. Voice keeps the same no-mutation boundary while conditioning quiet recordings, retrying transient service errors once and exposing optional transcript alternatives. User-facing speech processing lowers noise and improves review ergonomics; real accent accuracy requires device testing.

Edge rate limits are stored in D1 using hashed endpoint/IP keys. The Worker only relies on the platform-provided IP header and never stores the raw client IP in the rate-limit table. A body-size limit bounds authenticated and public JSON route requests, while the separately bounded speech endpoint accepts audio. Private routes avoid caching and unexpected errors are generalized. This is not a full distributed WAF or real payment/dispatch integration. The final recovery and hardening version was explicitly approved, uploaded and verified at 100% production traffic on 27 December 2026. The previous candidate release manifest is historical. The D1 and Workers AI bindings were retained.


## Unavailable-request recovery

Restaurant clarification is persisted as a per-user pending choice with an exact restaurant ID, intended food filters and quantity, and the current cart fingerprint. A missing or closed named restaurant does not authorize substitution. An exact catalogue-name edit distance or matching numeric suffix can generate a possible alternative among open same-city restaurants; recommendations use eligible catalogue search results, never description text. Acceptance of the restaurant authorizes a read-only menu lookup, not a cart edit; the user separately chooses a verified dish, sees an order preview, and confirms. Changing the cart or delivery profile invalidates the earlier clarification. If a requested dessert is unavailable, optional savoury choices are explicitly labelled as a different type of food, or the customer is asked whether to change their budget if no eligible dish remains. All alternatives preserve hard restrictions and the requested total quantity. The public eight-tool MCP contract and original dataset IDs are unchanged.

The original evaluation rubric remains distinct from a supplemental correct-handling evaluation. The latter checks feasibility independently using dataset fields, verifies no mutations during clarification and alternative browsing, verifies observed menu data, and exercises explicit selection, preview, consent and replay protection. Voice fidelity remains separately measured on synthetic audio; manual microphone and UI acceptance require an actual human.
