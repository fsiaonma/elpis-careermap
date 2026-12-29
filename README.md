<div align="center">

<img src="docs/site/icon.svg" width="72" height="72" alt="Careermap icon">

# Careermap

**A 2.5D sandbox for rehearsing career decisions. Say what you are torn about, walk one path, then go back and walk another.**

[Website](https://fsiaonma.github.io/elpis-careermap/) · [Live Demo](https://fsiaonma.github.io/elpis-careermap/demo/) · [Quick Start](#quick-start) · [How It Works](#how-it-works)

**English** · [简体中文](./README.zh-CN.md)

<a href="https://fsiaonma.github.io/elpis-careermap/demo/"><img src="docs/screenshots/sandbox.jpg" alt="Careermap: the conversation on the left, the sandbox in the middle, the trade-off of the selected choice on the right" width="900"></a>

</div>

## Elpis 3.0.0 · Project a read-only career map

World state → public projection → read-only map

Use one placed node, a hidden branch and a private conversation. Use a separate share ID. Hide unplaced branches and private conversations. Review generated text before sharing.

[`careermap.share`](https://fsiaonma.github.io/elpis-careermap/site/business.html) · [Rules](sdd/elpis-3/business.md) · [Implementation](app/modules/careermap/careermap.share.ts) · [Replay](scripts/business/replay.cjs)

From the repository root with Node.js 22.12+ and `@fsiaonma/elpis@3.0.0`, run the following checks. The replay uses synthetic data and a fixed model. It covers denial and answer correction. Production access and model quality need separate verification.

```sh
npm ci --ignore-scripts
npm run build:modules
npm run verify:impact
npm run verify:business
```

## Overview

Careermap (职途) is a career sandbox built on [Elpis](https://github.com/fsiaonma/elpis) (NestJS + Vue 3) and Three.js.

You describe your situation in a sentence or two: two offers, a layoff, whether to move back to your home town. The sandbox grows the choices in front of you. Pick one and it shows a few kinds of life that choice may lead to. Walk into one, say whether you can live with it, and the next choices appear. Every line you walk stays on the map, so you can return to any earlier point and take a different path.

> The application interface and the prompts are in Chinese. The conversation is currently tuned for programmers and related roles.

## Why Careermap

Career advice tends to give one confident answer. Careermap is built to help you think a decision through instead, and it holds to four rules:

| | |
|---|---|
| **A rehearsal, not a forecast** | The interface says so on every screen. It does not tell you what will happen, and anything it wrote itself is tagged as inferred. |
| **Every path shows what you give up** | Each choice lists gains and costs. Each kind of life must contain at least one thing that got better and one that got worse. Content that breaks this is rejected by code and rewritten. |
| **No invented numbers** | No salary figures, percentages or success odds. Numbers you stated yourself may be quoted back as they are. |
| **A whole person, not a job title** | Family, body and time are tracked next to income, growth and stability. Personal circumstances you never mentioned are written as "if you…", never as fact. |

## Features

- **Conversational intake.** If one or two sentences are enough, the map is generated straight away. If something is missing, it asks one question at a time and a click on an option answers it. If a lot is missing, it shows an "as I understand you" card with its best guesses for you to correct. You can skip at any point.
- **Assumptions are visible.** Whatever you did not say is assumed, listed after the map appears, and can be corrected with one click. Paths you have not walked are then redrawn.
- **Choices, then lives.** A choice is a building. Behind it are two or three kinds of life, each written as one concrete moment with the things that changed. You react with *acceptable*, *a stretch* or *no* before the next choices appear.
- **Seven dimensions, no numbers.** Income, growth, stability, life, time, family and body are shown on a five-level scale relative to where you started.
- **Things you said must not change.** State a limit ("income cannot drop", "I cannot leave this city") and any life that crosses it is marked on the map.
- **Events you do not control.** From the second round on, some choices lead to a life caused by something outside: a reorganisation, a funding round, a family matter.
- **Parallel worlds.** Return to any earlier node and take another path. Walked lines stay; the worlds you are not in fade.
- **The conversation stays open.** Ask it to assess a step, add a path of your own, or correct a fact. It also speaks up when your reactions and what you said you care about do not match.
- **Portrait.** After three or more reactions it can describe what your reactions suggest, with every sentence pointing at the nodes it is based on.
- **Read-only sharing and deletion.** A share link shows the map only, without your conversation, facts, limits or reactions. Deleting a world removes the saved file, the share link and the model traces.

## Live Demo

**[fsiaonma.github.io/elpis-careermap/demo](https://fsiaonma.github.io/elpis-careermap/demo/)** requires no install, account or key.

| [Just laid off: where next](https://fsiaonma.github.io/elpis-careermap/demo/?example=layoff) | [Move back home or stay](https://fsiaonma.github.io/elpis-careermap/demo/?example=hometown&tour=1) | [Two offers, three lines walked](https://fsiaonma.github.io/elpis-careermap/demo/?s=sdemo-offer) |
|:---:|:---:|:---:|
| [![Walk it yourself](docs/screenshots/scene.jpg)](https://fsiaonma.github.io/elpis-careermap/demo/?example=layoff) | [![Auto play to the end of a line](docs/screenshots/line.jpg)](https://fsiaonma.github.io/elpis-careermap/demo/?example=hometown&tour=1) | [![Read-only view of parallel worlds](docs/screenshots/worlds.jpg)](https://fsiaonma.github.io/elpis-careermap/demo/?s=sdemo-offer) |
| Walk it yourself | Auto play one line to the end | Read-only view of the parallel worlds |

The demo is the same frontend served as static files, with no backend and no model.

- **Content** comes from three situations rehearsed ahead of time with the real model (`deepseek-v4.1-flash`). In each, three lines were walked, two of them to the end, and the first two rounds were filled in more widely.
- **Rules are real.** How the walker moves, when nodes appear and what a reaction triggers run the same rule code as the server, in the browser.
- **Text you type is not read by any model.** Nodes beyond the recording are marked as the end of the sample data.

## Quick Start

Requires **Node.js 20** or later and an API key for an OpenAI-compatible model with tool calling.

```bash
git clone https://github.com/fsiaonma/elpis-careermap.git
cd elpis-careermap
npm install

cp config/config.local.example.js config/config.local.js
# put your apiKey in config/config.local.js

npm run build && npm start
# open http://localhost:8033
```

Everything on the map is generated by the model, so a key is required to start a rehearsal. Without one the page still opens and shared maps can be viewed.

### Configuration

Settings can go in `config/config.local.js` (ignored by git, overrides `config/config.default.js`) or in environment variables.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `LLM_API_KEY` | Yes | – | API key for the model |
| `LLM_MODEL` | No | `deepseek-v4.1-flash` | Model name |
| `LLM_BASE_URL` | No | `https://dashscope.aliyuncs.com/compatible-mode/v1` | Any OpenAI-compatible endpoint with tool calling |
| `CAREERMAP_PREFETCH` | No | `all` | Set to `none` to stop generating ahead of the walker |
| `PORT` | No | `8033` | Server port |

**Waiting time and model calls.** With the default model one batch of nodes takes roughly 20 to 30 seconds. To keep the next click instant, the paths behind each visible option are generated ahead of time, up to three at once, so one step usually costs 2 to 4 model calls. `CAREERMAP_PREFETCH=none` saves calls and makes every step wait.

### Commands

| Command | What it does |
|---|---|
| `npm start` | Compile the backend and start the server. Run `npm run build` first after frontend changes |
| `npm run dev` | Development mode with reload on change for both sides |
| `npm run build` | Compile the backend and the frontend |
| `npm run test:world` | Assertions for the world rules, layout, validation, portrait statistics and the read-only view. No model needed |
| `npm run try:world -- offer 4` | Run a fixed situation against the real model and walk 4 steps, printing content and timing. Needs a running server and a key |
| `npm run demo:record` | Record the live demo's example data into `demo/worlds/` with the real model. Needs a running server and a key |
| `npm run demo:build` | Build the live demo into `docs/demo/`. `npm run demo:dev` previews it, `npm run demo:shots` retakes the website screenshots |

## How It Works

The model writes the content. Code decides everything else.

```mermaid
flowchart LR
    U[What you say] --> H[host agent<br/>asks, sorts out your situation]
    H --> B[Brief<br/>facts, assumptions, limits]
    B --> W[worldbuilder agent<br/>writes the choices]
    W --> V{Validation}
    V -- rejected, up to 2 rewrites --> W
    V --> M[Sandbox]
    M -- you walk to a choice --> S[scenewriter agent<br/>writes the lives]
    S --> V
    M -- you react to a life --> R[Rules<br/>pure functions]
    R --> W
```

**Three agents.** `host` runs the conversation: it asks, builds the brief, answers, adds a path, revises the brief and writes the portrait. `worldbuilder` writes the choices at the point where you stand. `scenewriter` writes the kinds of life behind a choice. All three run on the Elpis agent runtime, and the detail panel can show the raw trace of the run that wrote a node.

**Validation.** Each submission is checked in `careermap.validate.ts` and sent back with the reason when it fails, twice at most:

- A batch of choices must contain at least one that keeps going and one that adjusts or turns back. Each choice lists gains and costs.
- A life is one concrete moment in the second person, with a condition starting with "if". It needs at least one change for the better, one for the worse, and one that falls on life, family or body.
- A batch of lives must contain one where the career goes well and one where it does not.
- Amounts and percentages are accepted only if you said them. Probability wording is rejected.

**Rules.** `careermap.world.ts` and `careermap.rules.ts` are pure functions that never call the model:

| Rule | What it does |
|---|---|
| Outside event | From round 2, about four in ten choices get one life caused by something outside. It depends only on the world id and node id, so it is the same when you come back |
| Crossed limit | A life whose state falls below a limit you stated is marked |
| Strain | A dimension at its lowest level, or falling twice in a row, forces the next batch to include a choice that repairs it |
| Refusal | Saying *no* to a life adds a path aimed at what bothered you most |
| Repetition | A second *stretch* or *no* on the same dimension along one line is pointed out in the conversation |

The layout is a tree along the two axes of the isometric view. Each step advances one column, siblings spread within the column, and expanding a node may slide its neighbours but never moves them to another column.

### Reading the map

| On screen | Meaning |
|---|---|
| A building | A choice. Twelve looks, from office and startup garage to school, hospital and station |
| A small scene | A kind of life behind a choice. Eight settings, from a yard to a night road |
| Sun, cloud, rain | Whether that life is mostly better, mixed, or mostly harder |
| Paved road / dirt road | An option you mentioned yourself / one the model inferred |
| Milestones | Elapsed time on the way to a life; one stone is about half a year |
| Barrier | What you still lack to get there |
| Fog | Not reached yet |
| Faded nodes | The parallel worlds the walker is not in |
| Coloured ball | Your reaction: green acceptable, yellow a stretch, red no |
| Red-and-white stakes | This life crosses something you said must not change |

## Project Structure

```text
app/
  agents/                 host, worldbuilder, scenewriter
  prompts/                prompts for the three agents
  skills/                 tools the agents call: ask_user, start_world, submit_choices, submit_scenes, ...
  contracts/              shared types: looks, dimensions, limits
  modules/careermap/      NestJS module (TypeScript)
    careermap.service.ts      orchestration: conversation turns, generation queue, prefetch
    careermap.world.ts        world rules: state, reveal, reactions, limits
    careermap.rules.ts        the five rules above
    careermap.validate.ts     content validation
    careermap.layout.ts       tree layout
    careermap.share.ts        read-only view
  pages/careermap/        Vue 3 page and the Three.js map engine
demo/                     live demo entry, in-browser fake backend, recorded worlds
docs/                     website (index.html) and the built live demo (demo/), published by GitHub Pages
scripts/                  world tests, model try-outs, demo recording and build
sdd/                      design documents: spec, plan, tasks (Chinese)
```

## Limits and Scope

- One line runs for at most 6 rounds. A world shows at most 90 nodes and holds at most 300.
- The intake asks at most 4 questions before the map is generated.
- Not included: résumé upload, accounts, a mobile layout, several people editing one world.
- Job links only open a search on Boss Zhipin. Nothing is scraped and no API is called.

## Website and Live Demo

`docs/` is published by GitHub Pages through `.github/workflows/pages.yml`. `docs/index.html` is the website and `docs/demo/` is the live demo.

The demo uses the page code in `app/pages/careermap` unchanged and replaces the backend with `demo/mock-api.js`, which serves the recorded worlds in `demo/worlds/` and runs `careermap.world.ts` in the browser. After changing the page or re-recording, run `npm run demo:build`, commit `docs/` and push to `main`.

## Built on Elpis

Careermap is an application repository. Agents, skills, traces, module loading, the server and the frontend build come from [Elpis](https://github.com/fsiaonma/elpis), the NestJS + Vue framework underneath.
