# Elite Core

A team of six AI agents that helps the admin check an almost-finished product before it is delivered to the client.

| # | Step | Agent | What happens |
|---|------|-------|--------------|
| 1 | Source | Kaveh, Code & Product Analyst | Admin adds a Git URL and/or a markdown file; Kaveh reads the repo and summarises the product |
| 2 | Features | Niloufar, Feature Analyst | Lists existing features (required / optional); admin ticks, adds, removes, approves |
| 3 | User journeys | Arash, User Journey Designer | Journeys for each approved feature; admin ticks, adds, removes, approves |
| 4 | Acceptance criteria | Sara, Acceptance Criteria Engineer | Given/When/Then criteria; admin adds/removes, finalises |
| 5 | Approve criteria | Behrad, QA Reviewer | Pre-reviews each criterion against the code; admin passes / fails / skips each one |
| 6 | Report | Mahsa, Delivery Reporter | Final report: done vs required vs optional, percentages, recommendation |

```
apps/
  web/   Next.js 16 (App Router, Tailwind, RTL, Vazirmatn)  -> http://localhost:3000
  api/   NestJS 11                                           -> http://localhost:3001/api
```

## Local setup

```bash
npm install
copy apps\api\.env.example apps\api\.env      # Windows (cp on mac/linux)
npm run dev
```

Log in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `apps/api/.env`
(in development, if they're empty, the defaults are `admin@elite.app` / `admin123`).

The agents work with any OpenAI-compatible API: set `AI_API_KEY`, `AI_BASE_URL` and `AI_MODEL`
(e.g. `https://dargahee.ai/api/v1` + `rastai/glm`, or OpenAI + `gpt-4o-mini`).
Without a key the agents run in **demo mode**: Kaveh still reads the real GitHub repo,
and the other agents produce template output, so the whole flow can be tried.

Step 7 (Negar, the catalog designer) writes a 4-page A4 product catalog and makes one picture per page with
the OpenAI image API (`AI_IMAGE_MODEL`, default `gpt-image-2`; if that is unavailable the server tries the other `gpt-image` models the key offers).
If the provider has no image API, the pages get a colour illustration and you can upload your own pictures.
"Download PDF" opens `/projects/<id>/catalog?print=1`, which prints the pages at exact A4 size.

Step 8 (Shida, the support trainer) writes a training manual for the customer support team: product overview (PRD),
getting started, one chapter per feature (how-to, rules, known issues, FAQ, troubleshooting, journeys, criteria status),
general FAQ, escalation, reply templates and a glossary. It downloads as Word (.docx, built in the browser), PDF
(`/projects/<id>/manual?print=1`) or Markdown.

Step 9 (Pouya, the chatbot integrator) previews a chat-widget embed snippet (e.g. `<script src="…/widget" bot="…">`)
on a mock website of the product, on desktop and mobile. The snippet runs in an iframe sandboxed without
`allow-same-origin`, so the third-party code cannot read the admin's session; in-memory storage/cookies are provided so
widgets still work. Widget settings (position, colour, message, …) can be edited and the final snippet copied.
Step 10 (Sahar, the voice support agent) is a simulated phone call in Farsi. Press the green call button, talk, and Sahar
answers out loud from everything the team learned about the product (analysis, features, journeys, criteria results,
report and Shida's manual). The browser notices when you stop talking; each turn is one short request to the API
(speech → text with `AI_STT_MODEL`, default `gpt-4o-transcribe`, with product words as hints; answer with `AI_MODEL`), and each sentence of the
answer becomes speech in its own request (`AI_TTS_MODEL`, default `gpt-4o-mini-tts`, voice `AI_TTS_VOICE`, default `coral`).
You can talk over Sahar to interrupt her or mute the mic. The call screen is voice only (no chat text); after
hanging up the call is saved with a summary and a list of questions Sahar could not answer (gaps in the docs or product).
The call needs a provider with a speech API (OpenAI); with dargahee the call screen says voice is not available.
Steps 7–10 are optional and open once the final report exists.

## API

All routes except `/api/health` and `/api/auth/login` need `Authorization: Bearer <token>`.

| Method | Route | Agent |
|--------|-------|-------|
| POST | `/api/auth/login` | – |
| GET | `/api/auth/me` | – |
| POST | `/api/sources/analyze` | Kaveh |
| POST | `/api/agents/features` | Niloufar |
| POST | `/api/agents/journeys` | Arash |
| POST | `/api/agents/criteria` | Sara |
| POST | `/api/agents/review` | Behrad |
| POST | `/api/agents/report` | Mahsa |
| POST | `/api/agents/catalog` | Negar (catalog text) |
| POST | `/api/agents/catalog-image` | Negar (one picture) |
| POST | `/api/agents/manual-overview` | Shida (support manual: general chapters) |
| POST | `/api/agents/manual-feature` | Shida (support manual: one feature chapter) |
| POST | `/api/agents/call-turn` | Sahar (one call turn: recorded audio or text → transcript + answer) |
| POST | `/api/agents/call-speech` | Sahar (one sentence → mp3; 204 if the provider has no speech API) |
| POST | `/api/agents/call-summary` | Sahar (call summary + unanswered questions) |

## Database (Supabase Postgres)

Products are stored in a `products` table (one row per product, full state in a `jsonb` column).
The table is created automatically on the API's first database call, with Row Level Security turned on
so Supabase's public Data API can't read it (the API connects as the owner and isn't affected).

Set `DATABASE_URL` to Supabase's **Transaction pooler** string (Connect → port `6543`),
locally in `apps/api/.env` and on Vercel. Products saved in the browser by earlier versions are uploaded once automatically.

| Method | Route |
|--------|-------|
| GET | `/api/products` |
| GET | `/api/products/:id` |
| PUT | `/api/products/:id` (`{ data }`) |
| DELETE | `/api/products/:id` |

## Deploy to Vercel (one project)

`vercel.json` uses **Vercel Services**: one project, one domain.
`/api/*` goes to the NestJS service (`apps/api`), everything else to the Next.js service (`apps/web`).

1. Import the repo in Vercel as a single project (Root Directory: the repo root).
2. Add environment variables: `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `AUTH_SECRET`, `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`
   (optional: `GITHUB_TOKEN`).
   `NEXT_PUBLIC_API_URL` and `WEB_ORIGIN` are not needed: web and API share the domain.
3. Deploy. Login is refused until `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `AUTH_SECRET` are set.
