# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Self-learners: curious adults and autodidacts who pick a topic they want to understand and want structure for it without a teacher. They arrive with a subject in mind ("arabic history", "music theory") and want to go from vague interest to a course they can work through, at their own pace, usually at a desk on a laptop or large monitor.

## Product Purpose

1Lab (repository name One Breath Lab) turns any topic a person types into a structured course: an outline of modules, each with long-form lesson text, key points, worked examples, quizzes and a short list of real resources. Learners can add their own sources (text or URLs) and chat with an AI that answers from them. Success is a learner who finishes modules, not one who only generates courses.

## Positioning

One sentence in, a full course out: the course is generated per learner, per topic, in about a minute, and then becomes a workspace (sources, grounded chat, notes, quizzes, progress) rather than a one-off answer.

## Operating Context

- Course generation: outline first (seconds), then all modules written in parallel (about 1–1.5 minutes for six modules).
- Course view: module list, lesson reading, quizzes, resources, audio playback, notes, bookmarks, a sources panel and a chat panel beside the lesson.
- Retention tools: spaced-repetition flashcards (SM-2), daily review, streaks, weekly goals, achievements, certificates, shareable public course links, folders.

## Capabilities and Constraints

- Web app: React 19, Vite, Tailwind CSS v4, Express on a Cloudflare Durable Object with SQLite. Claude Haiku 5.5 generates all content, and Claude Sonnet 5.5 fact-checks each lesson before it is saved.
- The public demo gives each visitor a guest workspace with no sign-up, within daily limits. OIDC sign-in is optional.
- Light and dark themes both ship.
- Undecided: pricing, plans, and any public launch details.

## Brand Commitments

- Name: 1Lab, with a solid square as its mark.
- The landing page shares the app's visual world (monochrome, square corners) rather than having a separate marketing identity. (Confirmed 2026-10-18.)
- Tagline in use: "Turn any topic into a classroom."

## Evidence on Hand

- Generated courses can serve as demonstration material (for example "Music Theory Fundamentals"), with their module titles, lesson text, quiz questions and resources. Do not label them as "real" or attach run statistics: the point is that any topic generates a course, not that one particular course exists. Keep demo topics light and non-polarizing (no contested history or politics).
- No testimonials, user counts, customers, press or benchmarks exist. Do not invent any.

## Product Principles

1. Structure over answers: the value is a path through a topic, not a single response.
2. Show the mechanism, not provenance: demonstrate with generated output and never invent commercial claims (customers, counts, testimonials), but don't spend copy on proving a demo is "real".
3. Reading comes first: lesson text is the core artifact and gets reading-grade typography and line length.
4. Fast to first value: a course should be usable while it is still being written.
