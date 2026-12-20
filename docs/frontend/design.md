# Frontend design

Inour is an **agent factory**. An agent is defined once in the backend (it does the work and streams
its reply) and once in the frontend (it says how the agent looks, what input it takes and how its
output is shown). Users create **projects**, add agents to them, and chat with each one.

The frontend is a React 19 + Vite + Tailwind 4 single-page app (`frontend/`). This document explains
how it is put together and how to add a new agent.

## 1. The core idea: one shell, many agents

Everything a user sees is a fixed **shell** that every agent shares:

```
┌────────────┬──────────────────────────────┬─────────────────────────┐
│  Sidebar   │  Chat (or Home)              │  Output panel           │
│            │                              │  (optional)             │
│  Projects  │  header: agent · project     │                         │
│   └ agents │  messages                    │  tabs of DisplayItems,  │
│            │                              │  or the agent's own     │
│  user      │  input bar                   │  Panel component        │
└────────────┴──────────────────────────────┴─────────────────────────┘
```

An agent never draws the shell. It fills three **slots** of an `AgentProfile`
(`src/core/types.ts`):

| Slot     | What the agent decides                                         | Default if omitted                                  |
| -------- | -------------------------------------------------------------- | --------------------------------------------------- |
| `input`  | capabilities (files, audio), placeholder, suggestions, how the input becomes a request body, or a whole custom input component | text-only `InputBar`; body is `{ messages: [{role, content}] }` |
| `output` | how stream events fold into chat state, renderers for display kinds and custom message parts, or a whole custom panel, and the panel width | text streams into the message; displays open in the default `DisplayPanel` |
| `config` | default settings and a settings UI                             | no settings button                                  |

`defineAgent()` (`src/core/defineAgent.ts`) fills every default, so a simple agent states only what
is different about it. The Tutor (`src/agents/tutor.ts`) is about 20 lines.

## 2. Layers

```mermaid
flowchart TD
    Router["routes.tsx (React Router)"] --> Shell
    subgraph UI["UI (src/components)"]
        Shell[layout/AppShell] --> Sidebar[sidebar/Sidebar]
        Shell -- "/agents/:agentId" --> Chat[chat/ChatWindow]
        Shell -- "/" --> Home[home/Home]
        Shell --> PanelHost[output/PanelHost]
        Chat --> InputBar[input/InputBar]
        Chat --> ChatMessage[chat/ChatMessage]
        PanelHost --> DisplayPanel[output/DisplayPanel]
        DisplayPanel --> Registry[display/registry]
        Registry --> Sandboxed[output/SandboxedApp]
    end

    subgraph State["App state (React context)"]
        Auth[auth/AuthProvider]
        WS[workspace/WorkspaceProvider]
    end

    subgraph Stores["Stores (src/store, Zustand + localStorage)"]
        Data[data: projects & agents cache]
        Settings[settings: app + per-agent config]
    end

    subgraph Core["Agent engine (src/core) — no UI"]
        Engine[useAgentChat] --> Transport[transport.streamRun]
        Engine --> Reducers[chatState]
        Define[defineAgent]
        Bridge[bridge]
    end

    Agents["Agent profiles (src/agents)"] --> Define
    Lib["HTTP (src/lib: http, auth, projects)"]

    UI --> State
    WS --> Engine
    WS --> Agents
    WS --> Data
    WS --> Settings
    Auth --> Data
    Auth --> Lib
    Data --> Lib
    Transport --> Backend[(FastAPI /api/v1)]
    Lib --> Backend
```

Dependency rule: `routes → components → workspace/auth → store + core + agents → lib`. `core/` imports nothing from
`components/`, and agents only import from `core/` (plus their own components).

## 3. Directory map

```
frontend/
├── src/
│   ├── main.tsx, App.tsx      Boot: <BrowserRouter> → <AuthProvider> → <AppRoutes>
│   ├── routes.tsx             The route table and the sign-in guards (see §4)
│   ├── paths.ts               URL builders (paths.agent(id), …) ← never hand-write URLs
│   ├── agents/                Agent profiles + the AGENTS registry     ← add agents here
│   ├── core/                  The agent engine (framework, no layout)
│   │   ├── types.ts           The agent contract: AgentProfile, events, messages, PanelApi
│   │   ├── defineAgent.ts     Defaults + default input/output parsers
│   │   ├── useAgentChat.ts    Chat engine hook: input.parse → transport → output.parse
│   │   ├── transport.ts       The only module that knows the SSE wire format
│   │   ├── chatState.ts       Pure reducers (appendText, showDisplay, …)
│   │   └── bridge.ts          postMessage protocol for sandboxed HTML apps
│   ├── store/                 Zustand stores, persisted to localStorage (see §6)
│   │   ├── data.ts            Cache of projects + agents (fewer requests)
│   │   └── settings.ts        App settings + each agent's settings  ← add settings here
│   ├── workspace/             WorkspaceProvider: open agent, chat, panel (+ store facade)
│   ├── auth/                  AuthProvider + context, 401 → sign-out event
│   ├── hooks/                 useAuth, useWorkspace (context accessors)
│   ├── lib/                   http.ts (fetch wrapper), auth.ts, projects.ts, api.ts (API_BASE)
│   ├── types/                 Backend DTOs: User, Project, UserAgent
│   └── components/
│       ├── layout/            AppShell (the three columns)
│       ├── sidebar/           Projects tree, add/remove agents, user footer
│       ├── agents/            AgentPicker dialog
│       ├── chat/              ChatWindow, ChatMessage, EmptyState, ConfigDialog
│       ├── input/             InputBar (text/files/audio), useAudioRecorder
│       ├── output/            PanelHost, DisplayPanel, SandboxedApp, usePanelApi
│       ├── display/           Built-in display renderers + kind → renderer registry
│       ├── home/, auth/       Home screen, sign-in/sign-up page
│       └── ui/                shadcn-generated primitives (vendor code)
└── tests/                     All tests, mirroring src/ (see §12)
```

## 4. Routing, boot and authentication

### Routes

The app uses [React Router](https://reactrouter.com) in declarative mode (`<BrowserRouter>` +
`<Routes>`), with the table in `src/routes.tsx`:

| URL                 | Screen                                     | Needs a session |
| ------------------- | ------------------------------------------ | --------------- |
| `/login`            | sign in (`AuthPage mode="login"`)          | no; a signed-in user is sent on |
| `/register`         | sign up (`AuthPage mode="register"`)       | no; a signed-in user is sent on |
| `/`                 | workspace, no agent open (`Home`)          | yes             |
| `/agents/:agentId`  | workspace with that user agent's chat open | yes             |
| anything else       | redirects to `/`                           | —               |

```
<BrowserRouter>
  <AuthProvider>
    <Routes>
      <GuestOnly>  /login, /register                 (signed in → back to `from`, or /)
      /*  <SignedIn>                                 (signed out → /login, remembering `from`)
            <WorkspaceProvider key={user.id}>
              <Routes>  <AppShell> ← layout route; its middle column is an <Outlet/>
                          index            → <Home/>
                          agents/:agentId  → <ChatWindow/>
                        *                  → redirect to /
```

- **The URL decides which agent is open.** `WorkspaceProvider` reads it with
  `useMatch('/agents/:agentId')`. `openAgent(id)` only navigates. Back/forward, reload, a bookmark
  or a shared link all open the same agent, and the sidebar highlights it.
- Opening another agent (whatever the cause) resets the chat and the panel mode in a layout effect.
  An in-flight reply is aborted, and any of its events still arriving are dropped.
- A URL naming an agent the user does not have (deleted, another user's, mistyped) redirects to `/`
  once the agent list is known to be current. Adding an agent navigates to it; deleting the open
  agent (or its project) goes to `/`.
- **Deep links survive sign-in.** A signed-out visit to `/agents/x` goes to `/login` with
  `state.from`. Switching between sign-in and sign-up keeps it, and a successful sign-in returns
  there. The same happens when a session expires mid-use.
- Build URLs with `paths` (`paths.agent(id)`, `paths.home`, …) from `src/paths.ts`.
- **Adding a screen**: add a `<Route>` inside `WorkspaceRoutes` (signed-in, inside the shell) or
  `AppRoutes` (outside it), and a builder in `paths.ts`.
- **Deploying**: the server must answer unknown paths with `index.html` (SPA fallback), or a reload
  on `/agents/x` returns 404. Vite's dev and preview servers already do this.

### Boot and the session

```mermaid
sequenceDiagram
    participant Router as Routes
    participant AuthProvider
    participant API as Backend
    Router->>AuthProvider: mount (spinner while user === undefined)
    AuthProvider->>API: GET /auth/me (cookie)
    alt 200
        API-->>AuthProvider: User
        AuthProvider-->>Router: user → SignedIn → <WorkspaceProvider key={user.id}> + the URL's screen
    else 401 / network error
        AuthProvider-->>Router: null → redirect to /login (state.from = the URL asked for)
    end
```

- `user` is `undefined` while checking (spinner), `null` when signed out, a `User` when signed in.
- The session lives in an httpOnly cookie; every request sends `credentials: 'include'`.
- Any API call answering **401** (outside `/auth/*`) dispatches the window event
  `auth:unauthorized` (`UNAUTHORIZED_EVENT`); `AuthProvider` listens and sets `user = null`, and the
  router sends the user to `/login`, which returns them to the same page after signing in. `lib/http.ts` and `core/transport.ts` both fire it.
- `WorkspaceProvider` is keyed by `user.id`, so signing in as someone else gets a fresh workspace and
  never shows the previous user's chat.
- Every change of `user` first calls `useDataStore.setOwner(user?.id ?? null)`, so the cached data
  is emptied on sign-out or when a different user signs in, before anything renders (§6).

## 5. Workspace state

`WorkspaceProvider` (`src/workspace/WorkspaceProvider.tsx`) owns the session state and is the facade
components use: everything is read through `useWorkspace()`. It holds:

- **Projects and user agents**, read from the data store (§6) and passed through, with
  create/delete wrappers that also close the open agent and forget its settings when it goes away.
  `loading` is true only until there is data. The last error shows in the sidebar.
- **The open agent**, taken from the URL (§4): `activeAgent` (the backend `UserAgent` row) and
  `agent` (the frontend `AgentProfile` found by `findAgent(activeAgent.agent_key)`). Without a
  profile, the chat route shows the Home screen.
- **Config** for the open agent: profile defaults merged with its saved settings (settings store).
- **`chat`**: one `useAgentChat` instance bound to the open agent's profile. Switching agents or
  "New chat" resets it (history is not loaded from the server yet; see §13).
- **Layout**: sidebar open (its desktop default is the `sidebarCollapsed` setting), panel open/mode,
  active display, and per-agent panel state (kept while switching agents).

### Two notions of "agent"

| Name           | Where                         | What it is                                                             |
| -------------- | ----------------------------- | ---------------------------------------------------------------------- |
| `AgentProfile` | `src/agents/*.ts`             | The **definition**: UI, parsers, renderers. Code, one per agent type.  |
| `UserAgent`    | backend `/agents`, `types/project.ts` | An **instance** a user added to a project. Data, many per type. |

They are joined by **`agent_key`**: `UserAgent.agent_key === AgentProfile.id === AgentSpec.agent_key`
in `backend/app/agents/registry.py`.

## 6. Stores: cached data and settings

Data that outlives one screen lives in two [Zustand](https://zustand.docs.pmnd.rs) stores in
`src/store/`, both persisted to localStorage with the `persist` middleware. Each store has a version
number, so a change to its saved shape can come with a `migrate` function.

### `useDataStore`: projects and agents (`store/data.ts`, key `inour:data`)

Its job is to avoid repeating requests:

| Situation                                         | Requests                                  |
| ------------------------------------------------- | ----------------------------------------- |
| First load (empty cache)                          | `GET /projects` + `GET /agents`           |
| Load again within `STALE_AFTER_MS` (5 min), also after a page reload | none            |
| Cache older than that                             | one refresh; cached data stays on screen meanwhile |
| Several loads at once (e.g. React StrictMode)     | one shared request                        |
| Create / delete a project or agent                | only that request; the cache is updated from the answer |
| `load({ force: true })`                           | always fetches                            |

The cache belongs to one user (`userId`). `AuthProvider` calls `setOwner` on every session change:
the same user keeps the cache, anyone else (or nobody) empties it. An answer that arrives after the
owner changed is dropped. Only the data is persisted, not `fetching` or `error`.

### `useSettingsStore`: settings (`store/settings.ts`, key `inour:settings`)

- `app: AppSettings`: app-wide preferences. Today: `sidebarCollapsed` (desktop only).
- `agentConfigs`: each agent's saved settings, keyed by user agent id. `agentConfig(saved, defaults)`
  merges them over the profile's `config.defaults`. They are removed when the agent or its project is
  deleted.

**Adding an app setting** takes two lines: add the field to `AppSettings` and its default to
`DEFAULT_APP_SETTINGS`. Settings saved before it existed get the default, because the store's `merge`
fills in missing keys, so no migration is needed. Read it with
`useSettingsStore((s) => s.app.mySetting)` and write it with `setAppSetting('mySetting', value)`.

To keep settings on the server later, swap the store's `storage` for one backed by the API. The
rest of the app does not change.

### Reading stores in components

Today components go through `useWorkspace()`. New code can also subscribe to a store directly with a
selector, which re-renders only when that slice changes:

```ts
const projects = useDataStore((s) => s.projects)
const collapsed = useSettingsStore((s) => s.app.sidebarCollapsed)
```

Outside React (event handlers, other stores), use `useDataStore.getState()`.

## 7. Sending a message: the data flow

`useAgentChat` (`src/core/useAgentChat.ts`) is a generic pipeline that works for any profile:

```mermaid
sequenceDiagram
    participant UI as InputBar / panel
    participant Engine as useAgentChat
    participant Profile as AgentProfile
    participant T as transport
    participant BE as Backend /agents/{id}/run

    UI->>Engine: send(UserInput {text, files, audio})
    Engine->>Engine: add user message + empty assistant message
    Engine->>Profile: input.parse(input, {history, config, threadId, runId, userMessageId})
    Profile-->>Engine: RunAgentInput (AG-UI request body)
    Engine->>T: streamRun(userAgent.id, body, abortSignal)
    T->>BE: POST /agents/{id}/run (Accept: text/event-stream)
    loop each SSE frame (data: AG-UI event)
        BE-->>T: TEXT_MESSAGE_* / CUSTOM / …
        T-->>Engine: AgentEvent (the AG-UI event)
        Engine->>Profile: output.parse(state, event, {messageId, config})
        Profile-->>Engine: next ChatState
        Engine->>Engine: commit → re-render; new/changed displays → onDisplay
    end
    BE-->>T: RUN_FINISHED (or RUN_ERROR → error)
```

Details worth knowing:

- **One stream at a time.** A second `send` while streaming is ignored; `stop()` aborts the fetch.
- **Errors**: the message is shown above the input; if the assistant produced nothing, its empty
  bubble is removed.
- **`commit`** is the only way state changes. It diffs `displays` before/after and calls `onDisplay`
  for each new or changed item; the workspace uses that to open the panel on it (like an artifact).
- Panels can change chat state too, through `chat.update(fn)` (exposed as `PanelApi.upsertDisplay`,
  `removeDisplay`, `send`).

## 8. The wire format (frontend ↔ backend)

The wire format is the **AG-UI protocol**. The full contract (endpoint, ids, events, custom
events, backend and frontend guides) is in [`docs/ag-ui-protocol.md`](../ag-ui-protocol.md).
In short:

- Each send is one run: `POST /api/v1/agents/{agent_id}/run` with an AG-UI `RunAgentInput`
  (`threadId` = the agent's thread, a new `runId`, the chat text history). The default input
  parser builds it.
- The response is SSE, one AG-UI event per `data:` frame. `src/core/transport.ts` is the
  **only** file that reads it. It yields AG-UI events (types from `@ag-ui/core`), ends on
  `RUN_FINISHED`, and throws on `RUN_ERROR`.

### Two outputs: the chat and the output panel

```
One run (AG-UI events)
   │
   ├─ TEXT_MESSAGE_*            ──► Chat panel, always. Text streams into the assistant message.
   │                                (defaultOutputParse, every agent)
   │
   └─ CUSTOM <name>…            ──► Chat panel or output panel: the agent's own output parser
                                    decides, per name.
```

- Text and custom events can come in the same reply, mixed in any order.
- An output-panel item streams as `<name>.start` / `.delta` / `.end`, with its `id` in every event;
  `panelItem(name)` in `src/core/customEvents.ts` handles that (it opens the panel on the item and
  adds a chip to the chat message that reopens it). A chat card is `chatPart(name)`.
- The panel picks a renderer from `kind` (`markdown`, `code`, `json`, `html`, `image`, `app`, or the
  agent's own; see §10). An `app` can talk back: `inour.send(text)` in the page sends a chat message.
- **Status:** no agent emits custom events yet, so the panel stays unused until one does. The
  panel machinery is tested with test agents (`tests/App.test.tsx`, `tests/core/customEvents.test.ts`).

**Changing how output is routed or shown:**

| To change                                                    | Edit                                                                 | Affects      |
| ------------------------------------------------------------ | -------------------------------------------------------------------- | ------------ |
| Show a new kind of item in the panel (e.g. a chart)          | the agent's `output.renderers` (`{ chart: ChartRenderer }`), and `panelItem(name, { kind: 'chart' })` in its parser | one agent |
| Show a new widget inside the chat (e.g. a quiz card)         | the backend sends a custom event; the agent's parser uses `chatPart(name)`, drawn by `output.parts` (§9) | one agent |
| Route a custom event to the other panel                      | the agent's own `output.parse` (`outputParser(...)`): it decides per event name | one agent |
| Replace the whole output panel (layout, tabs, a browser view) | the agent's `output.Panel`, and `panelMode` for its width           | one agent    |
| Change the streaming protocol                                | `core/transport.ts` (and the default parsers)                        | all agents   |
| Change the default routing or built-in renderers             | `defaultOutputParse` / `components/display/registry.ts`              | all agents   |

## 9. Chat state model

```ts
ChatState = { messages: Message[]; displays: DisplayItem[] }
Message   = { id, role: 'user' | 'assistant', parts: MessagePart[] }
MessagePart = text | display (chip linking to a DisplayItem) | file | audio | custom
```

- Messages are lists of **parts**, so one reply can mix text, links to displays and agent-specific
  widgets (`custom` parts, drawn by `profile.output.parts[name]`).
- **Displays** are items for the output panel. Upserting the same `id` updates in place, so an agent
  can stream a growing document or update an app's data.
- `src/core/chatState.ts` holds pure, immutable reducers (`appendText`, `addPart`, `upsertPart`,
  `showDisplay`, `upsertDisplay`, `appendToDisplay`, `removeDisplay`, `userMessage`). An agent's
  output parser handles its own custom events and falls back to `defaultOutputParse` for the rest;
  `outputParser(...)` from `src/core/customEvents.ts` does that wiring:

```ts
output: {
  parse: outputParser(panelItem('lesson', { kind: 'markdown' }), chatPart('quiz')),
  parts: { quiz: QuizCard },
}
```

## 10. Output panel and displays

- `AppShell` shows the panel when it is open and the agent has either a custom `output.Panel` or an
  active display. Width comes from `panelMode`: `side` (≈50%), `wide` (≈72%), `full` (replaces the
  chat). The profile sets the default; the user can toggle side/wide. Below `lg` the panel covers
  the screen; below `md` the sidebar overlays.
- `PanelHost` builds a `PanelApi` (`usePanelApi`) and renders `agent.output.Panel ?? DisplayPanel`.
  `PanelApi` is everything a panel may read or do: messages, displays, `send`, config, mode, close,
  and its own persisted `state`.
- `DisplayPanel` (default) shows one tab per display and renders the active one through
  `display/registry.ts`: **agent renderers → built-ins → JSON fallback**.

| Built-in kind | Data                                   | Rendering                                     |
| ------------- | -------------------------------------- | --------------------------------------------- |
| `markdown`    | string                                 | react-markdown                                |
| `code`        | string or `{code, language}`           | `<pre>`                                       |
| `json`        | any                                    | pretty JSON (also the fallback)               |
| `html`        | string                                 | iframe `sandbox="allow-scripts"`, no bridge   |
| `image`       | URL or `{src, alt}`                    | `<img>`                                       |
| `app`         | `{html? , src?, data?}`                | `SandboxedApp` with the two-way bridge        |

### Sandboxed apps and the bridge

Agent-produced HTML is untrusted. `SandboxedApp` runs it in an iframe with
`sandbox="allow-scripts allow-forms"` and **no** `allow-same-origin`, so it cannot read the app's
cookies, storage or DOM. It talks to the app only through `postMessage` messages shaped
`{ channel: 'inour', type, payload }` (`src/core/bridge.ts`):

- The app injects a tiny client (`window.inour`) at the top of the page's `<head>`.
- Page → app: `ready` (then the app sends `init` with `data`), `inour.send(text)` (chat message to the
  agent), `inour.post(type, data)` (any action; custom panels handle it via `onAction`).
- App → page: `init`, then `update` whenever `data` changes.
- Messages are accepted only from that iframe's own window.

## 11. Adding a new agent

1. **Backend**: the plain agent and its AG-UI `protocol.py`, plus an `AgentSpec("my_key", …,
   runner=…)` in `backend/app/agents/registry.py` (see `docs/ag-ui-protocol.md` §6, §8). Every
   agent runs at `POST /agents/{id}/run`; the frontend needs no endpoint.
2. **Frontend profile**: create `src/agents/myAgent.ts`:

   ```ts
   export const myAgent = defineAgent<{ voice: boolean }>({
     id: 'my_key',                 // must equal the backend agent_key
     name: 'My agent',
     description: 'Shown in the agent picker',
     icon: Sparkles,
     input: {
       capabilities: (cfg) => ({ files: { accept: ['application/pdf'] }, audio: cfg.voice ? {} : undefined }),
       parse: myInputParser,       // required once files/audio are enabled
     },
     output: {
       parse: outputParser(panelItem('chart', { kind: 'chart' })),   // its custom events
       renderers: { chart: ChartRenderer },
       panelMode: 'wide',
     },
     config: { defaults: { voice: false }, Panel: MySettings },
   })
   ```

3. **Register it** in `AGENTS` (`src/agents/index.ts`). It now appears in the AgentPicker, the sidebar
   uses its icon, and the chat, panel and settings come from its profile.
4. **Test it** under `tests/agents/`.

Choose the smallest level of customisation that works: defaults → options (placeholder,
capabilities, panelMode) → parsers → renderers / part renderers → whole `input.Component` or
`output.Panel`.

## 12. Testing

- All tests live in **`frontend/tests/`**, mirroring `src/` (e.g. `src/core/transport.ts` →
  `tests/core/transport.test.ts`). They import code through the `@/` alias.
- `tests/setup.ts`: jest-dom matchers, cleanup, resets both stores, localStorage and the URL (back
  to `/`) after every test, and jsdom shims (`matchMedia` defaults to mobile,
  `ResizeObserver`, `scrollIntoView`, `getAnimations`).
- `tests/helpers/sse.ts` (import as `@tests/helpers/sse`): AG-UI frame builders (`frame()`, `text()`,
  `custom()`, `finished()`, `runError()`), `sseResponse()`,
  `jsonResponse()`, fixtures (`TEST_USER`, `TEST_PROJECT`, `TEST_AGENT`), an in-memory
  `fakeProjectsApi()`, and `mockFetch()` which stubs `fetch` so the app starts signed in with one
  project holding a Tutor.
- **Routing in tests**: `<App />` uses the real browser URL. Set the starting page with
  `window.history.pushState(null, '', '/agents/a1')` before rendering (see `tests/routes.test.tsx`).
  Anything rendered without `<App />` that uses the workspace needs a router: wrap it in
  `<MemoryRouter>`, and render `<WorkspaceRoutes />` for the shell with its screens.
- Run with `pnpm test`, `pnpm test:watch`, `pnpm test:coverage` (thresholds: 90% lines/functions/
  statements, 85% branches; `src/components/ui` is excluded as vendor code).

## 13. Known gaps

- **No server-side chat history.** Switching agents resets the chat (`TODO` in
  `WorkspaceProvider.openAgent`).
- **Settings are per browser.** The settings store uses localStorage; swap its `storage` to keep
  them on the server.
- **No cross-tab sync.** Another tab's changes show up after the cache goes stale (5 min) or on reload.
- **Two agent lists.** The frontend `AGENTS` array and the backend `AGENT_SPECS` must be kept in sync
  by hand. A `UserAgent` whose `agent_key` the frontend does not know shows a generic icon in the
  sidebar and opens the Home screen instead of a chat. The picker lists frontend agents, ignoring the
  backend `visible` flag.
- **Tutor is text-only**: the backend accepts no attachments yet, so `defaultInputParse` rejects them.
- **No agent emits custom events yet**, so the output panel is unused in practice (§8).
- **One assistant message per run.** All chat text of a run streams into one assistant bubble;
  AG-UI `messageId`s (several messages in one run) are not tracked separately yet.
