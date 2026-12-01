# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/ES2017 (no build chain), delivered as an offline Xiaohongshu mini-tool zip (`dist/` → `release/constitute-minitool.zip`). Canvas 2D for all poster rendering. Must run on Chrome/WebView 61 and iOS 18.4+ inside the Xiaohongshu container.

## Users

Xiaohongshu users (largely young, aesthetics-driven creators) who want to post a "「我」由什么构成" self-portrait poster: a grid of fragments — words and their own phone photos — that together describe a person, a dream, a season or a feeling.

## Product Purpose

Turn a single subject word (默认「我」) plus 1–9 life photos and poetic phrases into a gallery-grade, living 3:4 poster that can be published as a Live photo note, a static note, saved to the album, or posted in comments. Success = the user posts it because it looks like art, not like a template.

## Positioning

An art piece that happens to be editable, not an editor that happens to make posters. Eight hand-tuned "worlds" plus a harmony-constrained blind-box remix of their genes (构图 / 底色 / 质地 / 词牌), all animated, all exported WYSIWYG at 1080×1440.

## Operating Context

Opened from a Xiaohongshu note or comment inside the full-screen mini-tool container (native capsule top-right). One-handed phone use, short sessions, the result is published straight back into Xiaohongshu.

## Capabilities and Constraints

- Keep every existing capability: photo pick per cell + drag-to-crop, batch fill, one-photo-across-all-cells, background double exposure, three-level photo grading, subject/sentence-frame editing, per-cell text edit and re-roll, whole-deck re-deal, blind box, swipe between worlds, replay opening, Live MP4 export (with two-image fallback), HD poster note, save to album, comment relay with gene snapshot, container Storage drafts.
- 8 distinct, individually finished templates; remix only inside harmony rules.
- Offline only: no network, no inline scripts, classic scripts only, container Storage only (never browser storage fallback).
- Fonts may be bundled as subset OFL woff2 files; the zip stays within the 2 MiB recommendation.

## Brand Commitments

Name: 「由什么构成」. Default subject 「我」. Lexicon: "日常治愈 + 浪漫梦核" decks in `dist/assets/js/02-lexicon.js`. No watermark advertising.

## Evidence on Hand

No user photos ship with the tool; posters default to colour fields + phrases. No testimonials or metrics exist and none may be invented.

## Product Principles

1. The poster is the interface: controls belong to the artwork's own language.
2. Every state is publishable: no empty "+" boxes, no broken combos.
3. Motion is meaning: the opening tells the story "a self, flashing through fragments, assembling into its constitution".
4. What you see is what you export.
