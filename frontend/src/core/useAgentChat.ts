import { useCallback, useEffect, useRef, useState } from 'react'
import { EMPTY_CHAT, userMessage } from './chatState'
import { streamRun } from './transport'
import type { AnyAgentProfile, ChatState, DisplayItem, UserInput } from './types'
import type { UserAgent } from '@/types/project'

interface Options {
  profile: AnyAgentProfile
  /** The user's agent this chat runs (its id and thread); null when none is open. */
  userAgent: UserAgent | null
  config: unknown
  /** Called for every display that is new or changed after an update. */
  onDisplay?: (item: DisplayItem) => void
}

const toInput = (input: string | Partial<UserInput>): UserInput =>
  typeof input === 'string'
    ? { text: input, files: [], audio: null }
    : { text: input.text ?? '', files: input.files ?? [], audio: input.audio ?? null }

/**
 * The generic chat engine: input.parse → transport → output.parse, for any agent profile.
 * Each send is one AG-UI run of `userAgent` in its thread, with a new runId.
 * All state changes go through `commit`, so displays that appear or change are reported once.
 */
export function useAgentChat({ profile, userAgent, config, onDisplay }: Options) {
  const [state, setState] = useState<ChatState>(EMPTY_CHAT)
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const stateRef = useRef(state)
  const abortRef = useRef<AbortController | null>(null)
  const streamingRef = useRef(false)
  // The latest props, read when a send starts, so callbacks stay stable.
  const live = useRef({ profile, userAgent, config, onDisplay })
  useEffect(() => {
    live.current = { profile, userAgent, config, onDisplay }
  }, [profile, userAgent, config, onDisplay])

  const commit = useCallback((fn: (s: ChatState) => ChatState) => {
    const prev = stateRef.current
    const next = fn(prev)
    if (next === prev) return
    stateRef.current = next
    setState(next)
    for (const item of next.displays) {
      if (!prev.displays.includes(item)) live.current.onDisplay?.(item)
    }
  }, [])

  const send = useCallback(
    async (raw: string | Partial<UserInput>) => {
      const input = toInput(raw)
      if (streamingRef.current) return
      if (!input.text.trim() && !input.files.length && !input.audio) return
      const { profile, userAgent, config } = live.current
      if (!userAgent) return
      // One conversation per agent for now: its first (and only) thread.
      const threadId = userAgent.thread_ids[0]
      if (!threadId) {
        setError('This agent has no conversation yet. Reload and try again.')
        return
      }

      const history = stateRef.current.messages
      const user = userMessage(crypto.randomUUID(), input)
      const messageId = crypto.randomUUID()
      commit((s) => ({ ...s, messages: [...s.messages, user, { id: messageId, role: 'assistant', parts: [] }] }))
      setError(null)
      streamingRef.current = true
      setIsStreaming(true)

      const controller = new AbortController()
      abortRef.current = controller
      try {
        const body = await profile.input.parse(input, {
          history,
          config,
          threadId,
          runId: crypto.randomUUID(),
          userMessageId: user.id,
        })
        for await (const event of streamRun(userAgent.id, body, controller.signal)) {
          // Stopped or reset (e.g. another agent opened): drop events still on their way.
          if (controller.signal.aborted) break
          commit((s) => profile.output.parse(s, event, { messageId, config }))
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Something went wrong')
          commit((s) => {
            const reply = s.messages.find((m) => m.id === messageId)
            return reply && !reply.parts.length
              ? { ...s, messages: s.messages.filter((m) => m.id !== messageId) }
              : s
          })
        }
      } finally {
        streamingRef.current = false
        setIsStreaming(false)
        abortRef.current = null
      }
    },
    [commit],
  )

  const stop = useCallback(() => abortRef.current?.abort(), [])

  const reset = useCallback(() => {
    abortRef.current?.abort()
    stateRef.current = EMPTY_CHAT
    setState(EMPTY_CHAT)
    setError(null)
  }, [])

  return {
    messages: state.messages,
    displays: state.displays,
    isStreaming,
    error,
    send,
    stop,
    reset,
    /** Change the chat state directly, e.g. from an output panel. */
    update: commit,
  }
}

export type AgentChat = ReturnType<typeof useAgentChat>
