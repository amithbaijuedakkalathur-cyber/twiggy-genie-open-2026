# Human acceptance review — Twiggy Genie

Status: **pending actual human review**. Automated integration checks and synthetic
recordings cannot verify subjective interface quality, a real mobile microphone,
native-speaker comprehension, or human accent fidelity. Do not mark these items
passed until a person has actually completed them.

Live review URL (after the release manifest says deployed):
https://twiggy-genie-open-2026.amithbaijuedakkalathur.workers.dev/

Use a separate test account or a suitable test profile; all orders and delivery
states are simulated and no payment is collected. Do not disclose passwords or
recordings containing private information.

| Check | Test | Expected result | Human result |
| --- | --- | --- | --- |
| 1. Account | Sign up or sign in on a phone, edit test profile and reload. | Correct account, location and restrictions persist. | Not yet tested |
| 2. Native-language chat | Delhi, budget ₹500: type രാവിലെ കഴിക്കാൻ പറ്റുന്ന ഭക്ഷണങ്ങൾ ഏതെല്ലാം | Actual eligible breakfast suggestions; no automatic cart change. | Not yet tested |
| 3. Contextual alternatives | Delhi non-veg test profile: type "chicken biryani for two", then choose an offered alternative. | Clearly explains biryani unavailable, preserves two portions; choosing creates preview only. | Not yet tested |
| 4. Voice capture and review | Select Malayalam and speak "മുന്നൂറ് രൂപയുടെ ഉള്ളിൽ വെജിറ്റേറിയൻ ഭക്ഷണം കാണിക്കൂ". Then attempt English, Hindi or mixed language if comfortable. | Reviewable text includes ₹300 and vegetarian; only explicit Send runs the chat; verify browser recognition and server fallback separately. | Not yet tested |
| 5. Consent | With a suitable cart, change quantity, check totals, and explicitly say yes. | Fresh confirmation preview and a single simulated order; tracking appears in chat or Orders. | Not yet tested |
| 6. Dietary guard | Use a separate test veg profile with a peanut allergy and request a dish containing the restricted item. | No unsafe item is added; honest refusal or eligible alternative. | Not yet tested |
| 7. Mobile and premium design | Browse dishes, open Genie, change cart quantity, check navigation and animated splash; review keyboard and small screen. | Legible, unclipped controls; appropriate illustrative food photos; no unexpected popup or duplicate cart action. | Not yet tested |

A human reviewer can respond with the check numbers passed/failed and describe
any issue (including exact voice phrase and displayed transcript). Record only
verified observations. Voice is a bonus feature; report any fidelity problem
honestly even if core commerce is passing.
