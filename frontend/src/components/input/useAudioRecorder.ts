import { useCallback, useEffect, useRef, useState } from 'react'

export const audioSupported = () =>
  typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/** Records from the microphone; `onDone` gets the clip. Stops by itself after `maxSeconds`. */
export function useAudioRecorder(onDone: (clip: Blob) => void, maxSeconds?: number) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  }, [onDone])

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }, [])

  const start = useCallback(async () => {
    setError(null)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setError('Microphone access was denied')
      return
    }
    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream)
    rec.ondataavailable = (e) => chunks.push(e.data)
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      setRecording(false)
      done.current(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))
    }
    recorder.current = rec
    rec.start()
    setSeconds(0)
    setRecording(true)
    timer.current = setInterval(() => {
      setSeconds((s) => {
        if (maxSeconds && s + 1 >= maxSeconds) stop()
        return s + 1
      })
    }, 1000)
  }, [maxSeconds, stop])

  useEffect(() => stop, [stop])

  return { recording, seconds, error, start, stop }
}
