---
name: 1Lab
description: Turn any topic into a classroom. A monochrome, square-cornered paper-and-ink workspace, with a cut-paper accent palette on its persuade surface.
colors:
  background: "hsl(48 30% 94%)"
  foreground: "hsl(0 0% 13%)"
  card: "hsl(0 0% 100%)"
  primary: "hsl(0 0% 9%)"
  primary-foreground: "hsl(0 0% 100%)"
  secondary: "hsl(48 20% 96%)"
  muted: "hsl(48 15% 91%)"
  muted-foreground: "hsl(0 0% 40%)"
  border: "hsl(48 10% 83%)"
  destructive: "hsl(0 84% 60%)"
  background-dark: "hsl(0 0% 7%)"
  foreground-dark: "hsl(48 20% 92%)"
  card-dark: "hsl(0 0% 10%)"
  muted-dark: "hsl(0 0% 15%)"
  muted-foreground-dark: "hsl(0 0% 55%)"
  border-dark: "hsl(0 0% 18%)"
  destructive-dark: "hsl(0 72% 51%)"
  sheet: "#f7f4ec"
  ink: "#1d1d1b"
  vermilion: "#ff5b2e"
  cobalt: "#2f6bff"
  marigold: "#ffd23f"
typography:
  display:
    fontFamily: "'Bricolage Grotesque', 'Inter', sans-serif"
    fontSize: "clamp(2.4rem, 5.4vw, 5rem)"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.015em"
    fontVariation: "'wdth' 100"
  headline:
    fontFamily: "'Bricolage Grotesque', 'Inter', sans-serif"
    fontSize: "clamp(2.2rem, 4.4vw, 4rem)"
    fontWeight: 680
    lineHeight: 1.05
    letterSpacing: "-0.01em"
    fontVariation: "'wdth' 100"
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.01em"
    fontFeature: "'ss01', 'ss03', 'cv01', 'cv02'"
  reading:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.75
    letterSpacing: "-0.01em"
    fontFeature: "'ss01', 'ss03', 'cv01', 'cv02'"
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0.025em"
rounded:
  none: "0px"
spacing:
  gutter-sm: "16px"
  gutter-md: "24px"
  gutter-lg: "40px"
  block: "20px"
  section: "128px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.none}"
    padding: "8px 16px"
    height: "36px"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.none}"
    padding: "8px 16px"
    height: "36px"
  button-cta:
    backgroundColor: "{colors.foreground}"
    textColor: "{colors.background}"
    rounded: "{rounded.none}"
    padding: "0 28px"
    height: "56px"
  button-cta-on-ink:
    backgroundColor: "{colors.marigold}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "0 28px"
    height: "56px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.none}"
    padding: "4px 12px"
    height: "36px"
  topic-field:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.none}"
    padding: "0 0 8px 0"
  chip-topic:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.none}"
    padding: "8px 16px"
  chip-topic-hover:
    backgroundColor: "{colors.foreground}"
    textColor: "{colors.background}"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.none}"
    padding: "20px"
  rail-item-active:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.none}"
    padding: "8px 8px"
  paper-sheet:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "40px"
  paper-stamp:
    backgroundColor: "{colors.vermilion}"
    size: "128px"
---

# Design System: 1Lab

## Overview

**Creative North Star: "Paper and Ink, Cut and Laid"**

1Lab is a warm sheet of paper with near-black ink on it. The operating app is strictly monochrome: a cream ground, white cards, ink text, hairline borders, and square corners everywhere. Density is calm and desk-grade. Pages sit on one shared gutter scale so the header, page bodies and side panels align to the same edges, and the lesson column is narrow enough to read for an hour. State is shown with ink, not colour: a filled ink square for done, an outlined square for active, a hairline square for pending, and a slow grey sweep for content still being written.

The persuade surface (the landing page) belongs to the same world. It uses the same ground, ink, square controls and hairlines. On top of that it lays a small set of flat cut-paper colours, vermilion, cobalt and marigold, used as solid fields and shapes. Paper pieces sit slightly rotated and slightly lifted, like cut paper laid on a desk. A variable display face, Bricolage Grotesque, carries the large type there. Colour and rotation belong to the paper pieces. The controls stay square ink.

The mark is a solid ink square. It is the one identity element shared by every surface.

**Key Characteristics:**
- Cream paper ground, near-black ink, white cards; dark theme inverts to ink ground with cream text.
- Square corners on all chrome (0px); 1px hairline borders do the separating.
- Monochrome app; cut-paper colour lives only on the landing surface.
- One gutter scale (16 / 24 / 40px) shared by header, pages and panels.
- Reading-grade lesson text: 17px at 1.75 line height in a 38rem column.
- Paper objects (sheets, slips, stamps, collages) may rotate a few degrees and cast a soft lift; controls never do.

## Colors

The base palette is ink on warm paper with no hue in the app chrome. Three saturated cut-paper colours are added only on the persuade surface.

### Primary
- **Press Ink** (`primary`, `foreground`): primary buttons, the landing CTA, done markers, ready module tiles, the selection highlight and the brand square. In dark mode the roles invert and ink becomes cream (`foreground-dark`).

### Secondary
- **Vermilion** (`vermilion`): a cut-paper field and shape colour. Topic blocks, collage pieces, the module-count stamp, the "wrong answer" state in the landing quiz.
- **Cobalt** (`cobalt`): a cut-paper field and shape colour. Topic blocks, collage pieces, the "correct answer" state in the landing quiz.
- **Marigold** (`marigold`): a cut-paper field and shape colour. The typed-topic slip, the waiting-sheet field, and the CTA fill on the inked closing band.

### Neutral
- **Warm Paper** (`background`): the page ground on every surface.
- **Card White** (`card`): cards, the build-status panel, the sources and chat panel.
- **Paper Sheet** (`sheet`) and **Desk Ink** (`ink`): the landing's paper-object pair. They sit close to the app's ground and ink but are separate values. Use them inside cut-paper pieces, not for app chrome.
- **Muted Wash** (`muted`): hover fills, the active rail item, the skeleton base, scrollbar track.
- **Pencil Grey** (`muted-foreground`): metadata, captions, labels, secondary lines.
- **Hairline** (`border`): every border and divider, plus the dot-grid behind app pages.
- **Signal Red** (`destructive`): failed modules, sign out, destructive actions. It is the only hue in the app.

### Named Rules
**The Ink-Only App Rule.** Operate surfaces (dashboard, course view, settings, review, generation status) carry no accent hue. Done, active, pending and writing are shown with ink fill, ink outline, hairline and grey sweep. The only hue is destructive red, used for failures.

**The Cut-Paper Rule.** Vermilion, cobalt and marigold appear only as flat, solid fields and shapes on the persuade surface. They never become gradients, tints, text colours on the paper ground, or button fills in the app.

**The Legible Field Rule.** Text set on a paper field uses whichever of sheet or ink clears contrast. On cobalt and ink fields, sheet text is legible. On marigold, use ink. On vermilion, sheet text measures about 2.8:1, below even the large-text floor, so ink is the legible pairing.

## Typography

**Display Font:** Bricolage Grotesque, variable width and weight (with Inter, sans-serif). Used on the persuade surface only.
**Body Font:** Inter (with -apple-system, BlinkMacSystemFont, sans-serif), with stylistic sets ss01/ss03 and character variants cv01/cv02, tracked -0.01em.

**Character:** The app speaks in a single quiet face. Inter covers headings too, at medium weight with tight tracking. On the landing, Bricolage is set at its normal width (100) and bold (680 to 700) with only slight negative tracking for poster-scale lines, and Inter carries everything below it. Never set it condensed: narrow widths with heavy weight and tight tracking crowd the letters and stop reading as words.

### Hierarchy
- **Display** (700, width 100, clamp up to 5rem, 1.04, -0.015em): the landing's first-viewport sentence and its closing echo. Persuade surface only.
- **Headline** (680, width 100, clamp up to 4rem, 1.05, -0.01em): landing section heads.
- **Title** (Inter 500, 1.5rem): module titles in the course view; page titles in the app step down to 1.25rem at the same weight.
- **Body** (Inter 400, 1rem, 1.5): interface text. Card descriptions and metadata step down to 0.875rem and 0.75rem in Pencil Grey.
- **Reading** (Inter 400, 1.0625rem, 1.75): lesson prose, in a column no wider than 38rem (about 65 to 70 characters).
- **Label** (Inter 500, 0.75rem, 0.025em tracking, uppercase, Pencil Grey): the only heading of a small block, such as a rail's "Modules", "Key points", "Check your understanding" or "Further reading". It never sits above a larger heading.

### Named Rules
**The One Voice Inside Rule.** Inside the app, every heading is Inter. Bricolage is a persuade-surface voice and does not enter operate screens.

**The Tabular Numbers Rule.** Timings, counts, step numbers and elapsed clocks use tabular figures so they don't jitter as they tick.

## Layout

Four container roles cover every surface. All of them share one gutter that grows with the viewport: 16px, then 24px from 640px, then 40px from 1024px.

- **Page shell** (max 90rem): browsing pages (dashboard, folders, analytics), the app header, and every landing band.
- **Page narrow** (max 52rem): focused single-task pages (settings, daily review, flashcards).
- **Page gutter** (no max width): full-bleed tools. The course view's header aligns to the window edge with this role.
- **Reading column** (max 38rem, 16px to 24px side padding): the lesson, centred in the space left between the rails.

The course view is a three-pane workspace below a fixed 56px header. The module rail is 18rem (20rem from 1280px) with a hairline right edge. The reading column is centred. The sources and chat panel is `clamp(20rem, 26vw, 28rem)` on a white card ground with a hairline left edge. Below 1024px both side panes collapse and the module navigation moves above the lesson.

The landing composes on a 12-column grid inside the page shell. The first viewport splits 7/5 (the sentence on the left, a square colour field on the right) and stacks below 1024px. Section bands run 80px of vertical padding, rising to 128px at 1024px. The inked closing band runs 96px, rising to 144px. Bands are separated by full-width hairlines, never by gaps of colour.

## Elevation & Depth

App chrome is flat. Depth comes from tone (white card on cream ground) and from 1px hairlines, not shadow. The fixed header is a solid ground strip with a bottom hairline. Shadow appears only on the landing's paper objects, as a soft downward lift that reads as paper laid on paper.

### Shadow Vocabulary
- **Sheet lift** (`box-shadow: 0 18px 40px -20px rgba(0,0,0,0.35)`): large paper sheets, such as the course outline and the quiz card.
- **Slip lift** (`box-shadow: 0 6px 14px -6px rgba(0,0,0,0.35)`): small paper slips, such as the typed-topic note.
- **Stamp lift** (`box-shadow: 0 8px 18px -8px rgba(0,0,0,0.45)`): the round stamp.
- **Collage lift** (SVG `feDropShadow dx=0 dy=3 stdDeviation=2.5`, black at 0.22): every cut-paper shape inside an illustration.

### Named Rules
**The Flat Chrome Rule.** Controls, cards, panels and the header never cast shadows. If something needs separating, use a hairline or a tone step.

**The Laid Paper Rule.** Only paper objects lift, and they lift softly, with negative spread and a downward offset. They are never hard-offset or coloured.

## Shapes

Every piece of chrome has square corners: buttons, inputs, cards, chips, tiles, markers, scrollbar thumbs and the brand mark (0px). Borders are 1px hairlines. The one heavier stroke is the landing topic field's 2px underline. Progress is drawn as flat bars: 6px module tiles and a 1px indeterminate track.

Paper objects have their own geometry. They may be circles (the stamp), arcs, hexagons and polygons cut from flat colour, and they sit rotated by small amounts. Sheets and slips turn between -2deg and 0.6deg, a quiz card -0.8deg, the stamp 12deg, and collage groups -6deg to 18deg. Rotation and roundness are paper properties. They never transfer to controls.

## Components

### Buttons
Square, ink and quiet.
- **Shape:** square corners (0px).
- **Primary:** Press Ink fill with white text, 14px medium, 36px tall, 16px horizontal padding. Hover lowers opacity to 0.9.
- **Outline:** transparent with an ink-toned hairline and foreground text; used for Share, Export PDF, Retry.
- **Landing CTA:** foreground fill with ground-colour text, 56px tall, 28px padding, 16px medium, with a trailing arrow that slides 4px on hover. It sinks 1px when pressed. On the inked closing band it turns marigold with ink text. Focus shows a 2px ring with a 2px offset in the opposite tone.
- **Icon / ghost:** bare icon at 16px with a 1.5 stroke, Muted Wash fill on hover (theme toggle, user menu, header Sign in).

### Chips
- **Topic chip (landing):** hairline border, transparent fill, 16px Bricolage medium, 8px by 16px padding. On hover it inverts to an ink fill with ground-colour text. They ride a slow 60s horizontal drift that pauses on hover. Under reduced motion they wrap as a static set.
- **Tag (app):** 10px uppercase on a Muted Wash fill, 2px by 6px padding, for small status words on course cards.

### Cards / Containers
- **Corner Style:** square (0px).
- **Background:** Card White on the Warm Paper ground.
- **Shadow Strategy:** none (see Flat Chrome Rule). Hover darkens the border to foreground at 20% opacity.
- **Border:** 1px hairline.
- **Internal Padding:** 20px on course cards and status panels; 16px to 20px on rail blocks.

### Inputs / Fields
- **App input:** 36px tall, transparent fill, 1px hairline, square, 12px horizontal padding. Focus draws a 1px ring.
- **Topic field (landing):** no box. A 2px underline at 30% foreground, 24px to 30px Bricolage medium text, and a placeholder at 35%. Focus brings the underline to full ink.

### Navigation
- **App header:** fixed, 56px, ground-colour with a bottom hairline. The 1Lab lockup (see Logo) sits on the left at every width, phones included; the theme toggle and user menu sit on the right. It aligns to the page shell, or to the page gutter on the course view.
- **Module rail:** a hairline-bordered block. Numbered items use tabular step numbers in Pencil Grey. The active item takes a Muted Wash fill.
- **Landing nav:** a thin 64px bar on the page shell with the 1Lab lockup and a plain "Sign in" text button.

### Logo
- **Mark** (`client/src/components/Logo.tsx`, `LogoMark`): a 32x32 square tile with a paper strip `rect x=14 y=6 w=7 h=20` and its top folded down into the flag of a "1", `polygon 14,6 14,13.5 7.5,13.5`. The fold shows the paper's underside in vermilion `#ff5b2e`. The tile is `currentColor` and the strip is the page ground, so the mark inverts with the theme on its own; the fold never changes. On ink bands (`bg-foreground`), pass `inverted` so the strip becomes ink.
- **Lockup** (`Logo`): the mark IS the "1"; "Lab" follows in Bricolage Grotesque 700 at normal width (wdth 100), -0.01em tracking. Never write "1Lab" next to the mark. Its accessible name is "1Lab". Sizes: `sm` (1.3rem type, headers) and `lg` (2.6rem).
- **Optical alignment** (measured, not centred): the mark is sized in em from the type so the stem is exactly cap height (Bricolage cap height 0.66em, so the mark is 1.056em), and it is lowered by 6/32 of its size so the stem's foot sits on the text baseline. The tile is 0.14em from "Lab". Never align the mark by centring boxes: the text box includes descender space and pushes "Lab" high.
- **One wordmark face:** Bricolage Grotesque everywhere the name is set (app header, onboarding, landing header and footer). Space Grotesk is retired.
- **Icons and share image:** `client/public/favicon.svg` (fixed colours: ink tile `#1d1d1b`, strip `#f7f4ec`, fold `#ff5b2e`), `favicon.png` (512) and `apple-touch-icon.png` (180) rendered from it. The share image is `client/public/opengraph.png` (1200x630: paper ground, lockup, "What do you want to learn about origami?", elephant and crane collages). The meta-images Vite plugin points `og:image` at `/opengraph.png` whenever `APP_ORIGIN` is set.

### Generation Status (signature)
The build is shown as real steps, in ink. The panel is a hairline card. It shows the typed prompt, an elapsed clock in mono tabular figures, and a step list with square markers: filled ink with a check (done), an outlined square with a softly pulsing dot (active), or a hairline square (pending). A row of 6px module tiles fills with ink as each module lands, sweeps grey while it is written, and turns Signal Red if it fails. A 1px indeterminate bar travels the track while the outline is planned. A module that is still writing shows skeleton lines in the shape of the lesson. After two minutes it offers Retry.

### Paper Objects (persuade surface, signature)
- **Colour field:** a square, flat cut-paper colour block holding an SVG collage. It crossfades its colour over 700ms and swaps its collage with a spring.
- **Collage:** an authored SVG of flat geometric shapes in sheet, ink and the three paper colours, each with the collage lift.
- **Sheet:** a Paper Sheet panel in Desk Ink, slightly rotated, with the sheet lift. Inside it, rows are divided by ink hairlines at 15% opacity.
- **Stamp:** a vermilion circle, rotated 12deg, holding a heavy Bricolage numeral.
- **Highlight block:** the topic word in the display sentence is set on a solid paper-colour block that wraps line by line, with its letters rolling in.

## Do's and Don'ts

### Do:
- **Do** keep every control, card and panel square (0px) and separate them with 1px hairlines.
- **Do** place every page in one of the container roles (page shell 90rem, page narrow 52rem, page gutter, reading column 38rem) so all edges share the 16 / 24 / 40px gutter.
- **Do** show progress and state in ink: filled square for done, outlined for active, hairline for pending, grey sweep for writing.
- **Do** set lesson text at 1.0625rem / 1.75 in a column no wider than 38rem.
- **Do** use tabular figures for timings, counts and clocks.
- **Do** confine vermilion, cobalt and marigold to flat fields and shapes on the persuade surface, with ink or sheet text chosen for contrast.
- **Do** give paper objects a small rotation and the soft lift shadow, and keep the controls beside them flat and upright.
- **Do** honour reduced motion. Skeleton sweeps, indeterminate bars, the topic cycle and the chip drift all stop, and the first state shows statically.

### Don't:
- **Don't** round chrome corners. If a primitive renders a radius, the radius is a defect, not a token.
- **Don't** put shadows, glass blur or gradients on app cards, panels or buttons.
- **Don't** bring cut-paper colour or Bricolage into operate screens.
- **Don't** set sheet-coloured text on vermilion.
- **Don't** set a small uppercase label above a larger heading. A label is the only heading of its block or it isn't used.
