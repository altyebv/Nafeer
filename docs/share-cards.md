# Share cards

Images a contributor shares to show they're part of Basheer. One card per
*moment*; the joining card is the first.

**Decided (2026-11-28/29):**
- The contributor speaks, in the first person and everyday Sudanese Arabic.
  Nafeer never speaks on the card; it only signs at the edge.
- No recruiting. The card should make people ask "what is Basheer?", and feel
  like a movement, not a product.
- Warm orange and cream. No dark cards.
- The cards echo the first line a student hears in Basheer, «بتقدر تغيّر
  العالم», answered as "we help them change it".
- Readers are family, friends and classmates first, LinkedIn maybe. Not formal.

Design canvas: https://claude.ai/artifact/CJJ2afp6n1r5a7oi6cQnh2 (boards
"The reaching hand" and "The reaching hand — wide").

---

## 1. The family

Every card shares:
- **Art** in the style of the Basheer logo's figures: soft cream ribbons on flat
  orange. Generated (ChatGPT) from the logo, never hand-drawn shapes.
- **One quiet centre:** at most a hook line, who they are, and one more line.
- **Edges:** the Basheer mark and name in one free corner, `nafeer4sudan.site`
  in the opposite one.
- **Formats:** story 9:16 (1080×1920, WhatsApp status and stories) and wide
  16:9 (1920×1080, chats, LinkedIn, X).

Each moment changes only the art and the words.

## 2. Moments

| Moment | Offered when | Art | Line | Status |
|---|---|---|---|---|
| **Joining** | Always on their profile; once on the dashboard after onboarding | The two figures reaching, hands not yet touching | «مدّيت إيدي.» / «لطالب ما بعرفه، عشان يقدر يغيّر العالم.» | **Built** |
| First published lesson | A lead approves their first lesson | A figure handing a lit page down | «أول درس ليّ وصل الطلاب.» | Idea |
| Milestone badge | A gold or special badge | A figure lifting something up | The badge, in their voice | Idea |
| Team moment | Their subject passes a coverage mark | Many hands | «نحنا خلّصنا نص منهج الفيزياء.» | Idea |
| A year in | Anniversary | The two figures side by side | «سنة وأنا هنا.» | Idea |

Rules for the series:
- About five moments, each rare. A card every week means nothing.
- Never posted for them. A moment is offered once, quietly, and stays on the
  profile to share again later.
- Others appear only as anonymous figures. No real contributor shows up on
  someone else's card.

## 3. The joining card

Centre, top to bottom: their photo (initials when there's none), «مدّيت إيدي.»,
«لطالب ما بعرفه، / عشان يقدر يغيّر العالم.», a short rule, their name (Naskh),
their subject. No numbers: it has to work on day one.

All the words are gender-neutral, so one text fits everyone.

## 4. How it works

- **Drawn in the browser** on a `<canvas>` (`src/lib/shareCard/draw.js`), from
  the art in `public/share/`, the page's own fonts and the contributor's photo.
  No server rendering, no new requests to our API: nothing added to the free
  tier.
- **Sharing:** the Web Share API with the image file where the browser can
  (phones: straight to WhatsApp); otherwise the image downloads. The dialog
  also copies the profile link.
- **Where it's offered:**
  - `/editor/profile`: a «بطاقتك» card.
  - The public profile, to its owner only. The editor remembers the signed-in
    username in `localStorage` (`nafeer.me`), so the profile knows without a
    request. A visitor sees only "copy the link".
  - The dashboard, once: a dismissible «شارك اللحظة» note until they share or
    close it (`nafeer.moment.join`).
- **Photo:** loaded from Supabase storage with CORS. If it fails, the card
  falls back to initials rather than failing.
- **Art size:** the generated art is 941 px on its short side (the generator's
  limit). Scaled to 1080 it is indistinguishable on this soft art; text is
  drawn at full resolution.

## 5. Link previews (Open Graph)

Built 2026-11-29, on the same art.

- **The site card** (`src/app/opengraph-image.js`): the Basheer mark, «رفيق
  الشهادة السودانية», «بَشير» and the tagline between the hands. Rendered once
  at build time and served as a file.
- **Each contributor's card** (`src/app/contributor/[username]/opengraph-image.js`):
  the wide joining card with their photo, name and subject. Drawn on the first
  crawl, cached for a day. An unknown username gets the site card.
- **Drawn with sharp, not ImageResponse** (`src/lib/og/render.js`). Satori
  lays Arabic out left to right: the old card shipped its words in reverse.
  sharp shapes text with Pango and HarfBuzz from the fonts in `assets/fonts/`
  (OFL), read from disk. `next.config.js` ships the fonts and art with both
  routes (`outputFileTracingIncludes`).
- **JPEG, about 40 KB.** WhatsApp drops previews over roughly 300 KB.
- **If text rendering fails** on the server, the card falls back to the art
  alone rather than failing.

## 6. Later

- The other moments in §2, one at a time.
