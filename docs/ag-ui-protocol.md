# AG-UI protocol guide

How the frontend and the backend talk to an agent, and how to add a new agent or a new kind
of output. Both sides follow the [AG-UI protocol](https://docs.ag-ui.com) (Python SDK
`ag-ui-protocol`, TypeScript types `@ag-ui/core`).

> **Status:** implemented on both sides: backend `backend/app/agui` + `backend/app/agents/<agent>`,
> frontend `frontend/src/core` (transport, defaults, `customEvents.ts`). No agent emits custom
> events yet (§10).

---

## 1. The big picture

```
Frontend                                         Backend
────────                                         ───────
input.parse ─► body (RunAgentInput)
                │
transport ─────►│ POST /api/v1/agents/{agent_id}/run
                │                                 api/agui.py
                │                                   login + "is this agent yours?"
                │                                   "is threadId one of its threads?"
                │                                   agent_key ─► agents/registry.py ─► runner
                │                                 app/agui  run_stream()
                │                                   RUN_STARTED … RUN_FINISHED | RUN_ERROR
                │                                 agents/<agent>/protocol.py
                │                                   agent outputs ─► AG-UI events
                │                                 agents/<agent>/<agent>.py
                │                                   plain agent (LLM, prompts, tools)
                ▼
transport ◄──── SSE: data: {AG-UI event}\n\n
   │
output.parse (the agent's own reducer)
   ├─ TEXT_MESSAGE_*            ─► chat panel, always
   └─ CUSTOM <name>…            ─► chat panel or output panel: the agent's parser decides
```

One HTTP request = one run = one stream. The frontend knows which agent it called (it put the
`agent_id` in the URL), so events never carry an agent id or agent key.

---

## 2. Ids

```
user
 └─ project
     └─ agent_id      one agent the user added to a project      (agents table)
         └─ thread_id one conversation with that agent            (threads table)
             └─ run_id one turn: user message → agent reply      (not stored yet)
                 └─ events
```

| Id | Meaning | Created by | Changes when |
|---|---|---|---|
| `agent_id` | the user's agent in a project (also fixes user + project) | backend, when the agent is added | never |
| `thread_id` | one conversation | backend, one per agent, created with the agent | (later: "New chat") |
| `run_id` | one turn | frontend, `crypto.randomUUID()` | every send |

- Agent responses (`GET /api/v1/agents`, `GET/POST/PATCH /api/v1/agents/{id}`) include
  `thread_ids` (oldest first). For now every agent has exactly one: use `thread_ids[0]`.
- Never send `project_id` or `agent_key` to `/run`: the backend reads them from the agent row.
- `run_id` is a turn, **not** the conversation. Never reuse it.

---

## 3. The endpoint

### Request

`POST /api/v1/agents/{agent_id}/run` · session cookie · `Accept: text/event-stream`

Body: AG-UI `RunAgentInput`, camelCase:

```json
{
  "threadId": "3f1c…",
  "runId": "9a2e…",
  "messages": [
    { "id": "m1", "role": "user", "content": "What is 1/2?" },
    { "id": "m2", "role": "assistant", "content": "Half of something." },
    { "id": "m3", "role": "user", "content": "Give me a lesson on fractions" }
  ],
  "forwardedProps": { "level": "beginner" }
}
```

| Field | Notes |
|---|---|
| `threadId` | must be one of the agent's `thread_ids` |
| `runId` | new for every send |
| `messages` | the whole conversation, ending with the new user message. Chat text only: never put output-panel content here |
| `forwardedProps` | optional, any JSON object: app data for the agent (settings, modes). Backend: `ctx.forwarded_props` |
| `state`, `tools`, `context` | optional, standard AG-UI; unused today |

### Errors (before the stream starts)

| Status | When |
|---|---|
| 401 | not logged in |
| 404 `Agent not found` | no such agent, or not yours |
| 404 `Thread not found` | `threadId` is not one of this agent's threads |
| 409 | the agent has no runner yet |
| 422 | body is not a valid `RunAgentInput` |

### Response

`text/event-stream`. Each frame is one AG-UI event as JSON, with no `event:` line:

```
data: {"type":"RUN_STARTED","threadId":"3f1c…","runId":"9a2e…","timestamp":1766…}

data: {"type":"TEXT_MESSAGE_START","messageId":"…","role":"assistant","timestamp":…}

data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"…","delta":"Sure, ","timestamp":…}

data: {"type":"RUN_FINISHED","threadId":"3f1c…","runId":"9a2e…","timestamp":…}
```

Fields are camelCase; fields without a value are left out.

---

## 4. The run lifecycle

Every stream is framed by the backend core (`run_stream`), never by an agent:

```
RUN_STARTED
  … the agent's events …
RUN_FINISHED            (success; may carry `result`)
or
RUN_ERROR               (failure; `message` + `code`, then the stream ends)
```

| `RUN_ERROR.code` | Meaning | Show `message` to the user? |
|---|---|---|
| set by the agent via `AgentRunError` (e.g. `quota`) | expected failure | yes |
| `internal_error` | crash; details are only in the server log | yes (it is a generic message) |
| `protocol_error` | an agent emitted a lifecycle event itself (a bug) | yes (generic) |

A stream that ends without `RUN_FINISHED` or `RUN_ERROR` was cut (network, server restart):
treat it as an error.

---

## 5. Two kinds of events: text and custom

This is the core rule of the whole protocol:

| Event | Where it goes | Who decides |
|---|---|---|
| `TEXT_MESSAGE_*` | **chat panel, always** | fixed: the default output parser, for every agent |
| `CUSTOM` | **chat panel or output panel** | the agent's own output parser, per event name |

### Text events: chat only

```
TEXT_MESSAGE_START   { messageId, role: "assistant" }
TEXT_MESSAGE_CONTENT { messageId, delta: "…" }   (repeated)
TEXT_MESSAGE_END     { messageId }
```

Text events are **only ever chat**. Nothing meant for the output panel (and nothing that is
not plain chat text) is sent as text events, so the chat history the frontend sends back to
the LLM stays clean.

### Custom events: the agent chooses the panel

A custom event is the agent's own output. Its output parser decides, per name, where it goes:

```
CUSTOM "quiz"          → chat panel:   a quiz card inside the assistant message
CUSTOM "lesson.start"  → output panel: opens a lesson
CUSTOM "lesson.delta"  → output panel: appends to it
```

| Destination | Frontend helper (`core/chatState.ts`) | Drawn by |
|---|---|---|
| chat panel | `addPart` / `upsertPart`: a `{ type: 'custom', name, data }` message part | the profile's `output.parts[name]` |
| output panel | `showDisplay` / `appendToDisplay`: a `DisplayItem` | display renderers (`markdown`, `code`…) or the profile's `renderers` |

### One-shot or streamed

A custom output that arrives whole is **one event** with its whole value:

```
CUSTOM quiz  { "id": "Q1", "question": "2 + 2?", "choices": ["3", "4"] }
```

Content that grows is **three events**, and **every event carries the item's `id`**:

```
CUSTOM "<name>.start"   value: { id, …fields needed to open it (title…) }
CUSTOM "<name>.delta"   value: { id, …the new piece (text…) }        (repeated)
CUSTOM "<name>.end"     value: { id, …optional final fields }
```

Example, the tutor streaming a lesson into the output panel:

```
CUSTOM lesson.start  { "id": "L1", "title": "Fractions" }
CUSTOM lesson.delta  { "id": "L1", "text": "A fraction is " }
CUSTOM lesson.delta  { "id": "L1", "text": "part of a whole…" }
CUSTOM lesson.end    { "id": "L1" }
```

The same pattern works for a chat card that fills in while it streams.

### Rules

1. **The `id` is in every event.** The frontend finds the item by id; it never keeps a
   "which block am I in" mode.
2. **Text and custom events may interleave.** The agent can say "Here is your lesson" in chat
   while the lesson streams into the panel. Before a custom event, the backend closes any open
   chat message (`TextMessageStream.close()`).
3. **A missing `.end` is harmless.** On RUN_ERROR or Stop the item simply stays unfinished.
4. **Names are per agent.** `lesson` exists only in the tutor's `protocol.py`, and only the
   tutor's output parser handles it. Another agent may have its own `lesson`, with a
   different payload. An event no parser handles is ignored.
5. **Names:** lower case, `<thing>` or `<thing>.<start|delta|end>`, e.g. `lesson.delta`,
   `quiz`, `code_review.start`.
6. **Same `id` again = update in place**, never a second item.
7. **Pick the panel per name, not per event:** all events of `lesson` go to the same panel.

---

## 6. Backend guide

### Layout

```
backend/app/
├── agui/                       shared building blocks; knows no agent
│   ├── runner.py               run_stream (lifecycle), encode_sse, Runner type
│   ├── context.py              RunContext: thread_id, run_id, messages, forwarded_props…
│   ├── events.py               TextMessageStream, tool_call, state_*, step_*, custom
│   ├── custom_events.py        CustomEventSpec: a named custom event with a pydantic payload
│   ├── messages.py             to_langchain_messages: AG-UI messages → LangChain
│   └── errors.py               AgentRunError: a failure the user may see
├── agents/
│   ├── registry.py             agent_key → protocol.run
│   └── <agent>/
│       ├── <agent>.py          the plain agent: no AG-UI imports, yields typed outputs
│       └── protocol.py         the agent's AG-UI emitter: typed outputs → events
└── api/agui.py                 POST /agents/{agent_id}/run
```

Import direction (never the other way):

```
registry.py ─► <agent>/protocol.py ─► <agent>/<agent>.py
                      └─────────────► app/agui
```

### The plain agent: `<agent>.py`

No AG-UI imports. It yields **typed outputs**, one dataclass per kind, so `protocol.py` never
has to guess what something is:

```python
@dataclass(frozen=True)
class TextDelta:          # chat text
    text: str

@dataclass(frozen=True)
class LessonStart:
    id: str
    title: str

@dataclass(frozen=True)
class LessonDelta:
    id: str
    text: str

@dataclass(frozen=True)
class LessonEnd:
    id: str

type TutorOutput = TextDelta | LessonStart | LessonDelta | LessonEnd


async def respond(history: Sequence[BaseMessage]) -> AsyncIterator[TutorOutput]:
    ...
    yield TextDelta("Here is your lesson.")
    yield LessonStart(id="L1", title="Fractions")
    yield LessonDelta(id="L1", text="A fraction is …")
    yield LessonEnd(id="L1")
```

### The emitter: `protocol.py`

Defines the agent's custom events (payload checked by pydantic before it is sent) and maps
each output in one `match`:

```python
class LessonStartPayload(BaseModel):
    id: str
    title: str

class LessonDeltaPayload(BaseModel):
    id: str
    text: str

class LessonEndPayload(BaseModel):
    id: str

lesson_start = CustomEventSpec("lesson.start", LessonStartPayload)
lesson_delta = CustomEventSpec("lesson.delta", LessonDeltaPayload)
lesson_end = CustomEventSpec("lesson.end", LessonEndPayload)


async def run(ctx: RunContext) -> AsyncIterator[BaseEvent]:
    chat = TextMessageStream()
    async for output in tutor.respond(to_langchain_messages(ctx.messages)):
        match output:
            case tutor.TextDelta(text=chunk):
                for event in chat.delta(chunk):
                    yield event
            case tutor.LessonStart(id=item_id, title=title):
                for event in chat.close():          # finish the chat message first
                    yield event
                yield lesson_start(id=item_id, title=title)
            case tutor.LessonDelta(id=item_id, text=text):
                yield lesson_delta(id=item_id, text=text)
            case tutor.LessonEnd(id=item_id):
                yield lesson_end(id=item_id)
            case _:
                raise TypeError(f"protocol.py does not handle {type(output).__name__}")
    for event in chat.close():
        yield event
```

`case X(field=var)`: Python checks `isinstance(output, X)`, then reads `output.field` into
the new variable `var`. The name left of `=` must be a field of `X`. A wrong name does not
match, and the run falls through to `case _`.

### Backend rules

- `<agent>.py` never imports `app.agui` or `ag_ui`.
- `protocol.py` never emits `RUN_STARTED` / `RUN_FINISHED` / `RUN_ERROR` (that is a
  `protocol_error`). To fail with a message the user may see, raise `AgentRunError(message,
  code)`. Any other exception becomes a generic `internal_error`.
- Close the chat message (`chat.close()`) before any non-text event, and at the end.
- Keep `case _: raise …` last, so an output you forgot to map fails loudly.
- Set `ctx.result` to send a value back in `RUN_FINISHED.result`.
- `RunContext` holds ids only, never ORM objects: the stream outlives the request's database
  session.

---

## 7. Frontend guide

### Layout

| Module | Job |
|---|---|
| `core/transport.ts` | The only module that reads the wire. `streamRun(agentId, body, signal)`: `POST /agents/{agentId}/run`, parses `data:` frames, yields AG-UI events (types from `@ag-ui/core`). `RUN_FINISHED` ends the stream; `RUN_ERROR` throws a `RunError` (its `message` is shown); an error response throws with the API's `detail`; a stream cut before the end throws. |
| `core/defineAgent.ts` | Defaults. `defaultInputParse` builds `RunAgentInput`; `defaultOutputParse` sends `TEXT_MESSAGE_CONTENT` to chat and ignores everything else. |
| `core/customEvents.ts` | Building blocks for an agent's own output parser: `outputParser(...)`, `panelItem(name)`, `chatPart(name)`, `isCustomEvent(event, name?)`. |
| `core/chatState.ts` | Pure state helpers: `appendText`, `showDisplay`, `appendToDisplay`, `addPart`, `upsertPart`… |
| `core/useAgentChat.ts` | Runs one send: input.parse → transport → output.parse, for the open user agent: `threadId = userAgent.thread_ids[0]`, a new `runId` per send. |
| `agents/<agent>.ts` | The agent profile; its own output parser when it has custom events. |

`@ag-ui/core` gives the event types and the `EventType` enum only. `@ag-ui/client`
(`HttpAgent`) is not used: it keeps its own message state, which would duplicate `useAgentChat`.

Output parsers receive AG-UI events directly, except `RUN_FINISHED` / `RUN_ERROR`, which the
transport handles.

### Input parser

`defaultInputParse` builds the body from the chat history plus the new input:

```ts
{
  threadId,                    // userAgent.thread_ids[0]
  runId,                       // new for every send
  messages: [
    ...toAguiMessages(history),                  // { id, role, content }: chat text only
    { id: userMessageId, role: 'user', content: input.text },
  ],
  tools: [],
  context: [],
}
```

`toAguiMessages` sends only text parts: display chips and custom parts are never sent back to
the agent, and messages without text are left out. To send settings, wrap the default:

```ts
input: {
  parse: async (input, ctx) => ({
    ...(await defaultInputParse(input, ctx)),
    forwardedProps: { level: ctx.config.level },
  }),
}
```

### Output parser

A reducer `(state, event, ctx) => state`. Build it from handlers in `core/customEvents.ts`.
Each handler takes the events it knows; everything else falls through to
`defaultOutputParse`, so chat text keeps working:

```ts
import { chatPart, outputParser, panelItem } from '@/core/customEvents'

export const tutorAgent = defineAgent({
  id: 'tutor',
  // …
  output: {
    parse: outputParser(
      panelItem('lesson', { kind: 'markdown' }),   // lesson.start/.delta/.end → output panel
      chatPart('quiz'),                             // quiz → a card in the chat
    ),
    parts: { quiz: QuizCard },                      // draws the chat card
  },
})
```

| Handler | Events | Effect |
|---|---|---|
| `panelItem(name, { kind })` | `<name>` `{ id, title?, kind?, data }` | opens (or replaces) an output-panel item whole |
| | `<name>.start` `{ id, title?, kind? }` | opens an empty text item; a chip links it in the chat |
| | `<name>.delta` `{ id, text }` | appends `text` to the item with that `id` |
| | `<name>.end` `{ id }` | nothing to change: the item is complete |
| `chatPart(name)` | `<name>` `{ id, …data }` | adds a custom part to the assistant message, or replaces the one with that `id`; drawn by `output.parts[name]` with the whole value as `data` |

- Events without an `id`, or a `.delta` for an unknown `id`, are ignored, never an error.
- A handler is just `(state, event, ctx) => state | undefined` (`undefined` = not mine), so
  an agent can write its own, e.g. a chat card that streams, with `upsertPart`.
- Chat state belongs to the open agent: switching agent resets it and aborts the running
  request, so a late event never lands in the wrong chat.

---

## 8. Checklist: add a new agent

**Backend**
1. `app/agents/<agent>/<agent>.py`: the plain agent; output dataclasses + `respond(...)`.
2. `app/agents/<agent>/protocol.py`: its `CustomEventSpec`s and `run(ctx)`.
3. `app/agents/registry.py`: `AgentSpec("<agent_key>", "Name", "…", runner=<agent>_protocol.run)`.
4. Tests: the plain agent (outputs) and the protocol (events, via `run_stream`).

**Frontend**
1. `src/agents/<agent>.ts`: `defineAgent({ id: '<agent_key>', … })`; `id` must equal the
   backend `agent_key`.
2. If it has custom events: `output.parse = outputParser(panelItem(…), chatPart(…))`, plus
   `output.parts` for chat cards and `output.renderers` for new display kinds.
3. Register it in `src/agents/index.ts`.

## 9. Checklist: add a new output to an existing agent

1. `<agent>.py`: a dataclass per event kind, added to the output type, yielded by the agent.
2. `protocol.py`: a payload model + `CustomEventSpec("<name>…")`, and one `case` each.
3. Frontend profile: one more handler in its `outputParser(...)` (`panelItem` or `chatPart`),
   and a renderer if it needs a new display `kind` or card.
4. Add the event to this guide's agent table below.

## 10. Custom events by agent

| Agent | Event | Value | Panel (chat / output) |
|---|---|---|---|
| tutor | (none yet) | | |
