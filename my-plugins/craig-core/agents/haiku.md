---
name: haiku
description: "Haiku route for small prompts (every request under 100k tokens). Pass effort on every call (low or xhigh only): xhigh for high-volume extraction and classification; low for latency-sensitive mechanical work or summaries (verify consequential output with a stronger route). Other small tasks go to gpt-sol at medium, or craig-core:sonnet at low when it is unavailable."
model: haiku
---
