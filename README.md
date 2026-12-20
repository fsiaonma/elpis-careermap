<img src="docs/icon.svg" width="72" height="72" alt="Careermap icon">

# Careermap

**Describe your situation and the decision you are stuck on, then play it out step by step on a 2.5D sandbox. Walk one road, go back, walk another, and compare the parallel worlds.**

**English** · [简体中文](./README.zh-CN.md)

[Website](https://fsiaonma.github.io/elpis-careermap/) · [Live demo](https://fsiaonma.github.io/elpis-careermap/demo/) (no install, no key; the content is a set of examples rehearsed ahead of time with the real model)

<img src="docs/sandbox.png" alt="Careermap: should I leave Beijing for Chengdu, four roads after the first step" width="900">

## Overview

Careermap is a 2.5D career sandbox built on [Elpis](https://github.com/fsiaonma/elpis) (NestJS + Vue 3) and Three.js. The interface and the prompts are in Chinese, and the conversation is currently tuned for programmers and related roles.

It plays like a small management sim:

1. **Say what is going on in one or two sentences.** For example "backend engineer, 5 years, two offers: a big company and a startup". If that is enough, the map is generated straight away. If one or two things are missing, the model asks one question at a time and a tap on an option answers it. If a lot is missing, it shows an "as I understand you" card where every gap is pre-filled with its best guess and you tap to change what is wrong. You can skip at any time; whatever you did not say is assumed, listed after the map appears, and one tap on an assumption lets you correct it.
2. **The sandbox grows the roads in front of you.** Ask about offers and you get what follows each offer. Ask about moving back to your home town and you get leaving and staying. What appears on the map is not fixed in advance.
3. **Click a building to look at it first:** what you gain, what you give up, something you may not have thought of, every dimension compared with where you started, and what you still lack. Press "Go here" and only then does the walker move and the next set of choices grow.
4. **Sometimes an event you do not control happens on the way** (a funding round, a reorganisation, the manager who backed you leaving, a family member falling ill). It appears as a piece of narration in the chat, with no popup and nothing blocking the map, and the roads after it are your possible responses.
5. **Open any earlier node and press "Come back here" to take another road.** Every line you walked stays on the sandbox; the worlds you are not in are faded.
6. **The chat is available the whole time.** At any step you can ask it to assess the choice you just made and it gives a reasoned opinion. You can add a road ("I also want to see what happens if I do a master's degree") or correct a fact ("actually I have no mortgage"), in which case the roads you have not walked are regenerated. It also speaks up on its own when the line you are walking does not match what you said you care about.

Everything on screen has a meaning:

| On screen | Meaning |
|---|---|
| A building | A situation. Twelve looks: office, big-company campus, startup garage, studio, school, home, city landmark, hospital, station, public institution, construction site, crossroad |
| A column towards the lower right | The step number. Further to the lower right is later in time |
| Paved road / dirt road | An option you mentioned yourself / the model inferred it |
| Milestones beside a road | How long the step takes; one stone is about half a year |
| Fog behind a building | Not reached yet; what follows is still hidden |
| Faded buildings and roads | The parallel worlds the walker is not in |
| Diamond above a building | An event happened here; gold is good, red is bad |
| Status bar | Where the walker is now: income, growth, stability, life, time, family, and body, compared with the starting point (five levels, no numbers), and how much time has passed |

<img src="docs/worlds.png" alt="The whole sandbox after eight steps: one walked line and the parallel worlds around it" width="900">

## Three rules

| | |
|---|---|
| **This is a simulation, not a prediction** | The interface says so permanently. It helps you think a choice through and does not tell you what will happen. Events state that they may never happen. |
| **Every road says what you gain and what you give up** | A node that only lists benefits is rejected by the program. The seven dimensions cannot all go up. |
| **No invented numbers** | No salary figures, percentages or success probabilities. Numbers you stated yourself may be quoted as they are. Content that breaks this is rejected and the model has to rewrite it. Every node carries one of two basis tags: you said it, or inferred. |
| **A whole person, not a job title** | The simulation looks beyond role and pay: family and partner, body, managers and colleagues, your relationship with AI, and whether a step can be undone. Personal circumstances you never mentioned are not stated as facts, only as "if you…". |

The model writes the content. The program owns the rules: how many times it may ask, how many nodes per expansion, which node gets an event (decided by the world id and node id, so it does not change when you come back), how the dimensions accumulate, where nodes are placed, and whether the content is acceptable. Everything on the sandbox is generated live; there is no pre-entered role library and no admin.

## Quick start

Requires Node.js 20 or later.

```bash
npm install
cp config/config.local.example.js config/config.local.js
# put your apiKey in config.local.js
npm run build      # compile the backend and the frontend
npm start          # http://localhost:8033
```

All sandbox content is generated by the model, so a model is required. Without one the page still opens and shared sandboxes can be viewed, but a new simulation cannot be started.

The default model is `deepseek-v4.1-flash` on DashScope. Any OpenAI-compatible endpoint with tool calling works; change it with `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` or `config.local.js`.

**Waiting time and number of calls.** With the default model one batch of nodes takes roughly 20 to 30 seconds. To avoid that wait on the next click, when the walker stands on a node the roads behind each visible choice are generated in advance (at most 3 at a time), so one step usually costs 2 to 4 model calls. Set `CAREERMAP_PREFETCH=none` to turn this off; every step then waits.

The `?id=` in the address bar is the world, so a refresh loses nothing. "Copy share link" gives a read-only link with `view=1`: the visitor can look around and open every node, but cannot walk and never triggers generation.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Compile the backend and start the server (8033). Run `npm run build` first after frontend changes |
| `npm run dev` | Development mode with live reload for both sides |
| `npm run build` | Compile backend and frontend |
| `npm run test:world` | Assertions for the world rules, the layout and content validation. No model needed |
| `npm run demo:record` | Record the example data for the live demo into `demo/worlds/` with the real model (needs a running server and a key) |
| `npm run demo:build` | Build the live demo as static files into `docs/demo/`; `npm run demo:dev` previews it locally, `npm run demo:shots` retakes the screenshots used by the website |
| `npm run try:world -- offer 4` | Run one fixed situation against the real model and walk 4 steps, printing the content and the time per step (needs a running server and a key). Without arguments it runs all 7 situations |

## How it works

```text
chat ──▶ POST /api/careermap/chat/stream (SSE)
           └─ host agent: ask one thing (ask_user) / show an "as I understand you" card (propose_brief) /
                          summarise the situation and start (start_world) / answer and assess (reply) /
                          add a road (add_branch) / correct a fact (revise_brief)

click ──▶ selects the building and opens its details; no request is made
go here ▶ POST /api/careermap/world/move      the walker moves; children that are already written appear
       ─▶ POST /api/careermap/world/expand    the worldbuilder agent writes what follows this node
            └─ submit_nodes validates: count, look and duration from fixed lists, gain and give-up both present,
               not all seven dimensions up, one "you may not have thought of" line per node, money and percentages only if you said them, no probability wording;
               rejected content goes back for a rewrite, twice at most
```

- World rules are in `app/modules/careermap/careermap.world.ts`, the layout in `careermap.layout.ts`, validation in `careermap.validate.ts`. All are pure functions that never call the model and are covered by `npm run test:world`.
- The layout is a tree that grows along the two axes of the isometric view: each step advances one column, siblings spread within the column, and roads turn at right angles. Expanding a node may slide neighbouring buildings along their column to make room, but never moves them to another column.
- Agents, skills and traces use the Elpis runtime. "See what the AI did for this node" in the detail panel shows the raw trace.
- A world shows at most 60 nodes on the sandbox, and one line is at most 8 steps long.

## Not included

Resume upload, login, mobile layout, several people editing one world. Boss Zhipin is only linked to through a search URL; nothing is scraped and no API is called.

## Website and live demo

`docs/` is published by GitHub Pages: `docs/index.html` is the website and `docs/demo/` is the live demo.

The live demo uses the same page code as the real app (`app/pages/careermap`) with the backend replaced by a fake one that runs in the browser (`demo/mock-api.js`). The content on the map comes from `demo/worlds/*.json`, rehearsed and recorded with the real model. How the walker moves, when nodes appear and what a reaction triggers run the rules in `careermap.world.ts` directly. There is no model there, so typed text is not read by anything, and nodes beyond the recording are marked as the end of the sample data.

After changing the page or re-recording the examples, run `npm run demo:build` and commit `docs/`; pushing to `main` publishes it.

Design documents are in [`sdd/`](./sdd/) (Chinese).
