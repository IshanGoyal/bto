import { useEffect, useRef, useState } from 'react'
import { Mic, Square, LoaderCircle } from 'lucide-react'
import { api } from './shared'
export function Voice({
  ready,
  submit,
  report,
}: {
  ready: boolean
  submit: (q: string) => void
  report: (s: string) => void
}) {
  const recorder = useRef<MediaRecorder | null>(null)
  const [state, change] = useState('idle')
  useEffect(
    () => () => {
      const r = recorder.current
      if (r) {
        r.onstop = null
        r.stream.getTracks().forEach((t) => t.stop())
      }
    },
    []
  )
  const start = async () => {
    if (!ready) {
      report('Local voice weights unavailable. Run npm run models and restart.')
      return
    }
    if (recorder.current?.state === 'recording') {
      recorder.current.stop()
      return
    }
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream),
        buf: Blob[] = []
      recorder.current = r
      r.ondataavailable = (e) => buf.push(e.data)
      const timeout = setTimeout(() => {
        if (r.state === 'recording') r.stop()
      }, 20000)
      r.onstop = async () => {
        clearTimeout(timeout)
        r.stream.getTracks().forEach((t) => t.stop())
        change('processing')
        try {
          const ctx = new OfflineAudioContext(1, 1, 16000)
          const pcm = await ctx.decodeAudioData(await new Blob(buf).arrayBuffer())
          const { text } = await api('voice', pcm.getChannelData(0).buffer)
          if (text) submit(text)
          else report('No speech detected')
        } catch {
          report('Could not transcribe this recording. Try a shorter command.')
        } finally {
          change('idle')
        }
      }
      r.start()
      change('recording')
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      report('Microphone unavailable. Check browser permission or type the query.')
    }
  }
  return (
    <button
      onClick={start}
      className={'icon voice ' + state}
      aria-label={state === 'recording' ? 'Stop recording' : 'Voice search'}
      title="Local voice search"
      disabled={state === 'processing'}
    >
      {state === 'recording' ? (
        <Square fill="currentColor" />
      ) : state === 'processing' ? (
        <LoaderCircle className="spin" />
      ) : (
        <Mic />
      )}
    </button>
  )
}
