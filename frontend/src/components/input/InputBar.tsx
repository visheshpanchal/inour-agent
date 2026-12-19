import { ArrowUp, FileText, Mic, Paperclip, Square, X } from 'lucide-react'
import { useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { InputComponentProps } from '@/core/types'
import { audioSupported, useAudioRecorder } from './useAudioRecorder'

/**
 * The default input: always text, plus file and audio buttons when the agent's
 * capabilities enable them. Everything is handed over as one UserInput.
 */
export function InputBar({ capabilities, placeholder, isStreaming, onSend, onStop }: InputComponentProps) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [audio, setAudio] = useState<Blob | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const { files: fileCaps, audio: audioCaps } = capabilities
  const recorder = useAudioRecorder(setAudio, audioCaps?.maxSeconds)

  const canSend = !isStreaming && !recorder.recording && (!!text.trim() || files.length > 0 || !!audio)

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    if (!canSend) return
    onSend({ text, files, audio })
    setText('')
    setFiles([])
    setAudio(null)
    setProblem(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
  }

  const addFiles = (picked: File[]) => {
    if (!fileCaps) return
    const maxBytes = (fileCaps.maxSizeMB ?? Infinity) * 1024 * 1024
    const tooBig = picked.filter((f) => f.size > maxBytes)
    let next = [...files, ...picked.filter((f) => f.size <= maxBytes)]
    let issue = tooBig.length ? `${tooBig.map((f) => f.name).join(', ')}: larger than ${fileCaps.maxSizeMB} MB` : null
    if (fileCaps.maxFiles && next.length > fileCaps.maxFiles) {
      next = next.slice(0, fileCaps.maxFiles)
      issue = `At most ${fileCaps.maxFiles} file${fileCaps.maxFiles === 1 ? '' : 's'}`
    }
    setFiles(next)
    setProblem(issue)
  }

  const shownProblem = problem ?? recorder.error

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border bg-background p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring/40"
    >
      {(files.length > 0 || audio) && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Attachments">
          {files.map((f, i) => (
            <Chip key={`${f.name}-${i}`} icon={<FileText />} label={f.name} onRemove={() => setFiles(files.filter((_, j) => j !== i))} />
          ))}
          {audio && <Chip icon={<Mic />} label="Voice message" onRemove={() => setAudio(null)} />}
        </ul>
      )}

      <div className="flex items-end gap-1">
        {fileCaps && (
          <>
            <input
              ref={picker}
              type="file"
              multiple={fileCaps.maxFiles !== 1}
              accept={fileCaps.accept.join(',')}
              className="hidden"
              data-testid="file-input"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              onClick={() => picker.current?.click()}
              aria-label="Attach files"
              title="Attach files"
            >
              <Paperclip className="size-4" />
            </Button>
          </>
        )}
        {audioCaps &&
          (recorder.recording ? (
            <Button type="button" variant="destructive" size="lg" onClick={recorder.stop} aria-label="Stop recording">
              <Square className="size-3.5" /> {formatSeconds(recorder.seconds)}
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              onClick={() => void recorder.start()}
              disabled={!audioSupported() || !!audio}
              aria-label="Record audio"
              title={audioSupported() ? 'Record audio' : 'Recording is not supported in this browser'}
            >
              <Mic className="size-4" />
            </Button>
          ))}

        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={1}
          className="max-h-48 min-h-10 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {isStreaming ? (
          <Button type="button" size="icon-lg" variant="secondary" onClick={onStop} aria-label="Stop">
            <Square className="size-4" />
          </Button>
        ) : (
          <Button type="submit" size="icon-lg" disabled={!canSend} aria-label="Send">
            <ArrowUp className="size-4" />
          </Button>
        )}
      </div>
      {shownProblem && <p className="mt-1 px-1 text-xs text-destructive">{shownProblem}</p>}
    </form>
  )
}

function Chip({ icon, label, onRemove }: { icon: ReactNode; label: string; onRemove: () => void }) {
  return (
    <li className="flex max-w-56 items-center gap-1.5 rounded-lg border bg-muted/50 py-1 pr-1 pl-2 text-xs [&_svg]:size-3.5 [&_svg]:shrink-0">
      {icon}
      <span className="truncate">{label}</span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="rounded p-0.5 hover:bg-muted">
        <X />
      </button>
    </li>
  )
}

const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
