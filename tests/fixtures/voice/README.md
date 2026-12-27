# Synthetic voice regression fixtures

No real customer recordings. English was generated with FFmpeg/flite. The Malayalam, Hindi, Manglish and Hinglish recordings were generated with temporary espeak-ng 1.0.2 (WASM; **not** a runtime dependency), then encoded as mono 16 kHz Opus/WebM with FFmpeg. These robotic recordings are stress tests, not a representative human-accent benchmark.

- en: Show me vegetarian meals under three hundred rupees.
- ml: എനിക്ക് മുന്നൂറ് രൂപയ്ക്കുള്ളിൽ വെജിറ്റേറിയൻ ഭക്ഷണം കാണിക്കൂ.
- hi: मुझे तीन सौ रुपये के अंदर शाकाहारी खाना दिखाओ।
- manglish: എനിക്ക് 300 രൂപയുടെ ഉള്ളിൽ chicken biryani കാണിക്കൂ.
- hinglish: मुझे 300 रुपये के अंदर chicken biryani दिखाओ।

Run the actual live test only against the approved release:
`node scripts/live-voice-regression.mjs <approved-url>`

A nonempty transcription is not proof of fidelity. The script reports the exact output, whether requested food and budget were preserved, and whether voice input had any commerce side effects. Manual device testing is separate.
