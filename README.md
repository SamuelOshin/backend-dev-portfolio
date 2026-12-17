This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Backend Developer Portfolio

A modern, responsive portfolio website showcasing backend development skills, projects, and contact information. Built with Next.js 15, TypeScript, and Tailwind CSS.

### Features

- 🚀 **Next.js 15** with App Router and TypeScript
- 🎨 **Modern UI** with Tailwind CSS and Framer Motion animations
- 📧 **Professional Contact Form** with EmailJS integration
- 📱 **Responsive Design** optimized for all devices
- ⚡ **Fast Performance** with optimized fonts and images
- 🎯 **SEO Optimized** with proper meta tags and structure

### Contact Form Setup

This portfolio includes a professional contact form that sends emails directly without redirecting users to external apps. To set up the email functionality:

1. **Follow the complete setup guide**: [EMAILJS_SETUP.md](./EMAILJS_SETUP.md)
2. **Configure your EmailJS account** (5-minute setup)
3. **Add your credentials** to `.env.local`
4. **Test the contact form** to ensure emails are delivered

The contact form provides:
- ✅ Client-side validation with helpful error messages
- ✅ Professional email delivery (no browser redirects!)
- ✅ Beautiful HTML email templates
- ✅ Comprehensive error handling
- ✅ Rate limiting protection

## Getting Started

First, install dependencies:

```bash
npm install
# or
yarn install
# or
pnpm install
# or
bun install
```

Then, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Environment Setup

Create a `.env.local` file in the root directory and add your EmailJS credentials:

```env
NEXT_PUBLIC_EMAILJS_SERVICE_ID=your_service_id
NEXT_PUBLIC_EMAILJS_TEMPLATE_ID=your_template_id
NEXT_PUBLIC_EMAILJS_PUBLIC_KEY=your_public_key
```

See [EMAILJS_SETUP.md](./EMAILJS_SETUP.md) for detailed setup instructions.

## Ask agent

The docked **Ask** bar on every page talks to `POST /api/ask`. The route grounds the question with the site's BM25 index, sends it to a language model with a few page tools (scroll to a section, open a pipeline, a post or a game), and streams the answer back as NDJSON. Whenever the model is unavailable, visitors get the in-browser BM25 answer with the note *"Offline mode: answering from the site index."*

### Settings

Set these in **Vercel → Project → Settings → Environment Variables** for **Production and Preview**, or in `.env.local` for local runs (`.env.example` lists the names). They are read on the server only: never prefix them with `NEXT_PUBLIC_`.

| Setting | Values | Notes |
|---|---|---|
| `ASK_PROVIDER` | `openrouter` (default) or `claude` | Picks the model provider. |
| `ASK_OPENROUTER_MODEL` | a model id ending in `:free` | Required for `openrouter`. There is no default because free models change often. |
| `OPENROUTER_API_KEY` | key from openrouter.ai | Required for `openrouter`. |
| `ASK_CLAUDE_MODEL` | defaults to `claude-haiku-5-5` | Optional. Cost is shown for Haiku 5.5 and Opus 5.5; other models show no cost. |
| `ANTHROPIC_API_KEY` | key from the Claude Console | Required for `claude`, locally too. |

If the selected provider is missing a setting, the route answers `fallback: "not_configured"` and visitors get offline mode. It never switches to the other provider on its own.

**Switching provider:** change `ASK_PROVIDER` (and set that provider's settings), then redeploy. No code change.

**Chosen free model:** `z-ai/glm-5.3:free` (checked 2026-12-17). It calls page tools, cites chunks and declines off-topic requests, but its free endpoint often answers 429 on the second model call of a question that uses a tool, and those visitors get offline mode. `google/gemma-4-31b-it:free` returned 429 on every try that day. Free models are listed at <https://openrouter.ai/models?supported_parameters=tools>.

### Limits

| Limit | Value | When it's hit |
|---|---|---|
| Question length | 500 characters | HTTP 400 with a short message |
| Memory | last 8 messages | older turns are dropped |
| Per visitor | 10 requests per IP per 10 minutes | offline mode |
| Daily budget | $1.00 (`ASK_LIMITS.dailyBudgetUsd` in `src/lib/ask/config.ts`) | offline mode until 00:00 UTC |
| Model turns | 3 per question | the answer ends |

The per-IP and budget counters live in memory, so they reset when a serverless instance restarts. Treat them as best-effort:

- **OpenRouter free models:** 20 requests per minute, and 50 per day on accounts that have bought less than $10 of credits ever (1,000 per day after that). Past those, OpenRouter returns 429 and visitors get offline mode.
- **Claude:** set a monthly spend limit on the Claude Console workspace that owns `ANTHROPIC_API_KEY`. That is the hard cap.

To raise the daily budget, change `dailyBudgetUsd` in `src/lib/ask/config.ts` and redeploy.

### Logs

Each request logs one `[ask]` line with the latency, provider, model, token usage, cost and any fallback reason. Question text is never logged.

## Project Structure

```
src/
├── app/
│   ├── layout.tsx          # Root layout component
│   ├── page.tsx           # Main portfolio page
│   ├── globals.css        # Global styles
│   └── components/
│       ├── ui/            # Reusable UI components
│       └── ErrorReporter.tsx
├── lib/
│   └── utils.ts           # Utility functions
└── hooks/
    └── use-mobile.ts      # Mobile detection hook
```

## Technologies Used

- **Framework**: Next.js 15 with App Router
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **Animations**: Framer Motion
- **Email Service**: EmailJS
- **Icons**: Lucide React
- **Forms**: React Hook Form with validation
- **Deployment**: Vercel (recommended)

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
