# Design plan: "Dadi's kitchen, filmed"

Status: plan v1, written before any UI code. Scope: re-skin and extend `apps/web`. No API, backend, scoring or engine changes. The 178 web tests must stay green.

## 0. Audit (what exists today)

| Route | What it does today | What is weak | The one emotional beat |
|---|---|---|---|
| `#/` Home | Hero, four katoris, ticker, four steps | Generic "winter" look (grey-blue, Yatra One everywhere), two equal CTAs, stacked sections, no film | *Recognition*: "that is how my dadi cooks" |
| `#/upload` | Consent gate, clip check, "your clips" | A form. The wait after upload is invisible | *Trust*: "my family's video is safe" |
| `#/forge` | Replays the recorded pipeline run, 7 helper badges | Reads like an engineering log, not a ritual | *Being watched over*: "someone is reading her hands" |
| `#/review` | Keeper confirms or corrects each AI estimate | Dense, same weight for everything | *Authority*: "her word is final" |
| `#/play` | Family guessing game (rooms, seal, reveal) | Radio-button quiz look | *Play* with family |
| `#/arcade` | The **pour game**: slider plus "Hold to pour" button, 6 stages, summary | A range input is the main control. Katori is a flat side view. Result is a text box | *Touch*: "I felt that amount in my hand" (the centrepiece) |
| `#/cook` | Cook-along: timers, voice, hands-free, photo step | Small targets, no one-step-per-screen focus, no wake lock | *Confidence* with wet hands |
| `#/cookbook` | Recipe card, print, share image | Card is fine, no "Dadi score" | *Pride*: something to keep and send |
| `#/family` | Units calibration, streaks, cook-off, digest | Admin-panel look | *Belonging* |
| Live gate, no-quest, loading, errors | Sign-in, family picker, "being made" | Plain boxes; unknown routes silently show Home | *Reassurance* |

States to screenshot per route at 375 and 1440: empty, loading, error, success (sandbox mode shows success; live mode shows gate and no-quest).

## 1. Concept

1. **Approximate is the brand.** Amounts are shown as a vessel filled to a line first, mono number second ("½ katori · ~75 ml"). Where the source is an AI estimate the line is dashed and says so; where Dadi verified it the line is solid brass. Never more precision than the source.
2. **The scroll is the timeline.** The landing page is one pinned, scrubbed film of five chapters.
3. **Everything is hand-touched.** Paper grain, turmeric stains, chai rings, pencil circles, margin notes in handwriting.

Deliberate deviation from the brief: the product, data and honesty labels all say **Dadi**, not Nani (personas, "Dadi verified"). Copy keeps "Dadi". Open question below.

## 2. Tokens (single source of truth: `src/index.css`)

The existing Tailwind theme names (`kohra`, `kadhai`, `gajar`, `ghee`, `halwa`, `pudina`, `paper`, `steel`) are *re-pointed* to the new palette so every existing page is re-skinned in one move, then pages that deserve more get dedicated work.

| Token (Tailwind name) | Hex | Use |
|---|---|---|
| `kohra` (page) | #FFF3DC | warm cream page |
| `kohra-deep` | #F1D79C | hairlines, wells |
| `kadhai` (ink) | #22112F | aubergine-black text |
| `kadhai-soft` | #5B4670 | secondary text (AA on page and cards) |
| `gajar` / `ghee` (haldi) | #FFB300 / #FFCB3D | the one CTA, the pour stream, lit-from-behind on dark |
| `halwa` (mirch) | #D3202F | "too much", stamps, errors |
| `pudina` (mehendi green) | #1B7A49 | success |
| `mitti` (rani pink) | #C4175F | accent words |
| `steel-deep` (brass) | #8A5A00 | hairlines, target line |
| `paper` | #FFFAF0 | cards (a lifted sheet) |
| fixed `night` / `night-2` | #0B1A35 / #12284D | the night kitchen (hero, preloader, banners): never theme-swapped |
| saturated blocks | #C4175F pink, #0B6F7A peacock, #FF9F1C marigold, #1B7A49 green, #6A2C91 plum | colour blocks (film chapters, Cook steps, Upload steps). Fixed, never theme-swapped, so their text colour is fixed too |

> **Revision (after review feedback).** The first pass used a muted paper/brown palette (#F3E9D2 / #1C1511 / #E5A11C). The user found it boring and asked for the saturated, playful energy of the la-lumbre-tacos reference, with the moving scroll-illustrated Dadi kept. The palette above replaces it. Motifs that carry the energy: gingham, dotted and sunburst grounds, paper bunting, a neon sign for the one hero word, hard ink shadows. All original artwork; nothing copied from the reference.

Night mode "raat ki rasoi": `[data-theme=night]` re-tunes each token (bg #160D27 deep violet, text cream, haldi glows). Never an invert. Auto from `prefers-color-scheme`, user toggle, remembered.

Type (self-hosted via Fontsource, Latin + Devanagari subsets): Fraunces variable (SOFT, WONK) display, Tiro Devanagari Hindi for display Devanagari, Yatra One for stamp moments, Mukta body (Latin + Devanagari together), Kalam for margin notes only, DM Mono for measures. Banned: Inter, Roboto, Arial, Space Grotesk, system-ui.

Motion tokens: `--ease-pour .22,.8,.2,1`, `--ease-snap .7,0,.2,1`, 180 / 420 / 900 / 1400 ms. Transform and opacity only.

## 3. Resources I will use

| Need | Choice | Why |
|---|---|---|
| Scroll film | **GSAP 3 + ScrollTrigger** (pin, scrub) and **Lenis** (lerp ~0.09) | What the references use; I want damped scrub and exact pinning |
| Component motion | existing **framer-motion** | Already in the tree; keep for state transitions |
| Fonts | `@fontsource-variable/fraunces`, `@fontsource/tiro-devanagari-hindi`, `@fontsource/dm-mono` + existing mukta, kalam, yatra-one | Self-hosted, subsets, `font-display: swap` |
| Hero footage | **Hand-drawn SVG sequence** (`DadiScene` plus new frame art) | No real footage exists; the two mp4s in `public/media` are generic clay-render kitchens, not Dadi. Not used. **Marked PLACEHOLDER in code and report.** |
| Pour vessel | **2D canvas / SVG liquid** with a settle spring, no Three.js | Same feel at a fraction of the weight; 3D allowed only here, and not needed |
| Sound | **Procedural Web Audio** (filtered-noise pour whose pitch rises with level, steel clink, sizzle, paper rustle), opt-in, localStorage | Zero asset bytes |
| Tilt pour | DeviceOrientation (iOS permission tap) with hold / Space / drag fallback | Brief |
| Cook mode | Screen Wake Lock API, 44px+ targets | Wet hands |
| Share | Web Share API + existing `lib/shareCard.ts` canvas image | Already built |
| Texture | SVG `feTurbulence` grain 4-6%, turmeric blobs (`mix-blend-mode: multiply`), torn-edge dividers, stroke-dashoffset pencil marks | Handmade signature |

New dependencies: `gsap`, `lenis`, three Fontsource packages. Nothing else.

## 4. Architecture

```
src/design/            tokens.css (imported by index.css), grain + stain SVGs
src/components/ui/     PaperShell, Button (magnetic option), VesselGlyph, HandNote, SplitText,
                       StampVerdict, PencilCircle, Ledger
src/lib/sound.ts       SoundProvider (Web Audio, gesture-unlocked, ducks on blur)
src/lib/motion.tsx     MotionProvider: reduced-motion flag, Lenis + ScrollTrigger lifecycle
src/lib/theme.ts       light / night
src/components/PourStage.tsx   the pour vessel (canvas), used by Arcade
src/views/Home.tsx     landing film (lazy-loaded chunk so GSAP never loads on other routes)
```

Landing JS stays lean: GSAP and Lenis are dynamically imported only by the landing route. Below-the-fold art is lazy.

## 5. Pages, in demo-impact order

1. **Pour game (`#/arcade`)**: the centrepiece. Worn steel katori on a counter (canvas). Hold pointer, hold Space, or tilt to pour; liquids stream, powders fall as particles; level rises and settles with `--ease-pour`. A visible slider stays as the keyboard / assistive path (same `A.pour` call, same step and max). On release the **target is revealed as a brass line** with Dadi's margin note and the stage quote; dashed if "AI estimate", solid if "Dadi verified". The gap between your line and hers is the feedback. Verdict stamps (no emoji) are mapped from the existing `band`, never replacing it: Perfect/Shabaash = "Bilkul Dadi jaisa", Close = "Thoda aur", Andaaz = "Bas bas bas!", Far = "Arre, itna?!" (direction-aware: too little vs too much). Learning mechanic: the reference line fades across repeated attempts of the same stage (display only; scoring untouched). Haptics on milestones. Reduced motion = plain fill.
2. **Landing (`#/`)**: first viewport = giant थोड़ा सा overlapping italic *Thoda Sa*, top-down steel katori with a slow turmeric ring, one magnetic haldi CTA **Video daalo**, one quiet link **Pehle sample dekho**. Then a ~500vh pinned film in five chapters (night to dawn background): *Dadi ne kabhi likha nahi* (hands, steam, kadhai; steam leans to the cursor) → *Bas ek video* (a drawn frame with a scrubbed timecode, pencil-circled amounts) → *Ab recipe saaf hai* (the frame resolves into typeset steps from the real sample quest data) → *Ab khud daalo* (a katori fills as you scroll) → CTA. Reduced motion: stacked static chapters.
3. **Recipe / cook (`#/cook`, `#/review`, `#/cookbook`)**: ledger layout, ingredients as vessel glyphs with mono numbers, cook mode with one step per screen, huge type, wake lock, 44px+ targets, "Daal ke dekho" deep link from each ingredient to its pour stage. Evidence frames only where the data has them; otherwise the step shows its source quote taped in (no invented photos).
4. **Processing (`#/forge`, Live "being made")**: the ritual: a ledger fills line by line as each helper reports; stages mirror the recorded or live run truthfully, with the existing "ran here / scripted stand-in" labels kept. Vague amounts show as a dotted range with a question.
5. **Result (Arcade summary, cookbook)**: a "Dadi score" ticket styled as a stamped kitchen receipt: row of filled vessels, mastered ingredients stamped, Web Share + download image.
6. **Edge states**: on-brand 404 (a katori that overflowed: "Arre, zyada ho gaya. Wapas chalein?"), loading, error, empty. Unknown hashes currently fall through to Home; they will show the 404.
7. **Global nav**: wordmark with a tiny pour on hover, sound toggle, light/night toggle, language toggle only where the page has both languages. The existing persona/XP/"Under the hood" controls are kept (judges need them) but quieted.

## 6. Motion and sound budget

One hero motion per viewport; every animation must explain state, causality or attention. Decoration-only motion is cut. Sound off by default, unlocked on first gesture, mute on tab blur. Reduced motion: no scroll film, no parallax, no autoplay loops; game becomes a simple fill.

## 7. Accessibility and performance gates

AA contrast in both themes (checked by script), brass focus ring 2px offset, landmarks kept, Devanagari line-height >= 1.5 and no clipped matras at display size, keyboard-only and touch-only pour. Mid-range Android target: landing chunk lean, fonts subset, lazy below the fold, `will-change` only while animating.

## 8. Constraints I will hold to

No change to API contracts, backend, engine or scoring. Honesty labels ("AI estimate", "Dadi verified", "scripted sample", "footage pending") stay exactly as truthful as today. Branch `design/dadi-kitchen`, small local commits, **no push** (standing rule for this repo), no co-author lines.

## 9. Self-review gate (run per page, answers recorded in the final report)

Logo-swap test; one unforgettable moment; every animation explains something; squint test; wet-hands completion; works with sound off, motion reduced and slow JS; no extra precision; would Dadi recognise her kitchen.

## 10. Open questions

1. ~~"Dadi" or "Nani" in copy?~~ Decided by the user: keep **Dadi**.
2. Real hero footage and Dadi's voice recordings do not exist yet. Placeholders are drawn and flagged.
3. Hindi/English toggle: only on screens that already carry both languages (stage quotes, verdict stamps, hero).
