import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Bot,
  Clock,
  CloudSun,
  MessageSquare,
  Mic,
  Music,
  Phone,
  Send,
  Smartphone,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react'
import { apiFetch } from '@/lib/api'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/i18n'

type Msg = { role: 'system' | 'user' | 'assistant'; content: string }
type ChatMsg = { role: 'user' | 'assistant'; content: string }

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  abort: () => void
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as Record<string, unknown>
  const ctor = w.SpeechRecognition || w.webkitSpeechRecognition
  return typeof ctor === 'function' ? (ctor as new () => SpeechRecognitionLike) : null
}

function extractContent(data: unknown): string {
  const record = data as { choices?: Array<{ message?: { content?: unknown } }> } | null
  const content = record?.choices?.[0]?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        const p = part as { text?: unknown; content?: unknown }
        return typeof p?.text === 'string' ? p.text : typeof p?.content === 'string' ? p.content : ''
      })
      .join('')
      .trim()
  }
  return ''
}

export default function JarvisPage() {
  const { t } = useI18n()
  const { data: keyData, isLoading: keyLoading } = useQuery<{ apiKey: string }>({
    queryKey: ['api-key'],
    queryFn: () => apiFetch('/api/settings/api-key'),
  })

  const [messages, setMessages] = useState<ChatMsg[]>(() => [
    { role: 'assistant', content: t('jarvis.initialMessage') },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [listening, setListening] = useState(false)
  const [speakEnabled, setSpeakEnabled] = useState(false)
  const [status, setStatus] = useState<string>(() => t('jarvis.statusOnline'))

  const messagesRef = useRef<ChatMsg[]>(messages)
  const conversarRef = useRef<(text: string) => void>(() => {})
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const speakRef = useRef(speakEnabled)
  speakRef.current = speakEnabled

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages])

  useEffect(() => {
    conversarRef.current = conversar
  })

  // ---------- Voz: reconocimiento del navegador ----------
  useEffect(() => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor) return
    const recognition = new Ctor()
    recognition.lang = navigator.language || 'es-ES'
    recognition.interimResults = false
    recognition.onresult = (e) => {
      const texto = e.results?.[0]?.[0]?.transcript
      if (texto) conversarRef.current(texto)
    }
    recognition.onend = () => setListening(false)
    recognition.onerror = (e) => {
      setListening(false)
      setStatus(t('jarvis.statusOnline'))
      const code = e?.error || ''
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        agregarMensaje(t('jarvis.voiceNotAllowed'))
      } else if (code === 'audio-capture') {
        agregarMensaje(t('jarvis.voiceNoMic'))
      } else if (code === 'no-speech') {
        agregarMensaje(t('jarvis.voiceNoSpeech'))
      } else if (code !== 'aborted') {
        agregarMensaje(t('jarvis.voiceError'))
      }
    }
    recognitionRef.current = recognition
    return () => {
      try {
        recognition.abort()
      } catch {
        /* already stopped */
      }
    }
    // One-time setup; t() is stable from useI18n.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function agregarMensaje(text: string, role: ChatMsg['role'] = 'assistant') {
    const nuevo = { role, content: text }
    messagesRef.current = [...messagesRef.current, nuevo]
    setMessages(messagesRef.current)
  }

  function speak(text: string) {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const cleaned = text.replace(/[#*`_>]/g, '').replace(/\s+/g, ' ').trim()
    if (!cleaned) return
    const utterance = new SpeechSynthesisUtterance(cleaned.slice(0, 600))
    utterance.lang = navigator.language || 'es-ES'
    window.speechSynthesis.speak(utterance)
  }

  function mensajeError(err: unknown): string {
    const status = (err as { status?: number })?.status
    if (status === 401 || status === 403) return t('jarvis.errorKey')
    if (status === 404) return t('jarvis.errorEndpoint')
    if (status === 429) return t('jarvis.errorRate')
    const detail = err instanceof Error ? err.message : ''
    return detail ? `${t('jarvis.errorServer')} (${detail.slice(0, 160)})` : t('jarvis.errorServer')
  }

  async function conversar(textoVisible: string, textoParaModelo?: string) {
    const texto = textoVisible.trim()
    if (!texto || sending) return

    const history: Msg[] = [
      { role: 'system', content: t('jarvis.systemPrompt') },
      ...messagesRef.current.slice(-14).map((m) => ({
        role: m.role,
        content: m.content.slice(0, 4000),
      })),
      { role: 'user', content: (textoParaModelo || texto).slice(0, 4000) },
    ]

    agregarMensaje(texto, 'user')
    setInput('')
    setSending(true)
    setStatus(t('jarvis.statusThinking'))
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()

    const controller = new AbortController()
    abortRef.current = controller
    const timer = setTimeout(() => controller.abort(), 60_000)
    try {
      const base = import.meta.env.BASE_URL.replace(/\/$/, '')
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (keyData?.apiKey) headers.Authorization = `Bearer ${keyData.apiKey}`
      const res = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({ model: 'auto', messages: history, stream: false }),
      })
      const data: unknown = await res.json().catch(() => null)
      if (!res.ok) {
        const err = new Error(
          (data as { error?: { message?: string } } | null)?.error?.message || `HTTP ${res.status}`,
        ) as Error & { status?: number }
        err.status = res.status
        throw err
      }
      const reply = extractContent(data).trim()
      if (!reply) throw new Error('empty')
      agregarMensaje(reply)
      if (speakRef.current) speak(reply)
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        agregarMensaje(t('jarvis.errorTimeout'))
      } else {
        agregarMensaje(mensajeError(err))
      }
    } finally {
      clearTimeout(timer)
      setSending(false)
      setStatus(t('jarvis.statusOnline'))
    }
  }

  function activarMicro() {
    if (sending) return
    const recognition = recognitionRef.current
    if (!recognition) {
      agregarMensaje(t('jarvis.voiceUnsupported'))
      return
    }
    setListening(true)
    setStatus(t('jarvis.statusListening'))
    try {
      recognition.start()
    } catch {
      /* already listening */
    }
  }

  const tools: Array<{ icon: LucideIcon; titleKey: string; descKey: string; promptKey: string }> = [
    { icon: Smartphone, titleKey: 'jarvis.toolApps', descKey: 'jarvis.toolAppsDesc', promptKey: 'jarvis.toolAppsPrompt' },
    { icon: MessageSquare, titleKey: 'jarvis.toolMessages', descKey: 'jarvis.toolMessagesDesc', promptKey: 'jarvis.toolMessagesPrompt' },
    { icon: Phone, titleKey: 'jarvis.toolCalls', descKey: 'jarvis.toolCallsDesc', promptKey: 'jarvis.toolCallsPrompt' },
    { icon: CloudSun, titleKey: 'jarvis.toolWeather', descKey: 'jarvis.toolWeatherDesc', promptKey: 'jarvis.toolWeatherPrompt' },
    { icon: Clock, titleKey: 'jarvis.toolReminders', descKey: 'jarvis.toolRemindersDesc', promptKey: 'jarvis.toolRemindersPrompt' },
    { icon: Music, titleKey: 'jarvis.toolMusic', descKey: 'jarvis.toolMusicDesc', promptKey: 'jarvis.toolMusicPrompt' },
  ]

  const hour = new Date().getHours()
  const greeting = hour < 12 ? t('jarvis.greetingMorning') : hour < 19 ? t('jarvis.greetingAfternoon') : t('jarvis.greetingNight')
  const today = new Date().toLocaleDateString(navigator.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        title={t('jarvis.title')}
        description={t('jarvis.subtitle')}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={speakEnabled}
            aria-label={speakEnabled ? t('jarvis.speakOff') : t('jarvis.speakOn')}
            title={speakEnabled ? t('jarvis.speakOff') : t('jarvis.speakOn')}
            className="gap-1.5"
            onClick={() => {
              const next = !speakEnabled
              setSpeakEnabled(next)
              if (!next && 'speechSynthesis' in window) window.speechSynthesis.cancel()
            }}
          >
            {speakEnabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            <span className="hidden sm:inline">{speakEnabled ? t('jarvis.speakOn') : t('jarvis.speakOff')}</span>
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        <section className="flex flex-col items-center gap-2 text-center">
          <div
            className={`flex size-24 items-center justify-center rounded-full border border-cyan-400/40 bg-gradient-to-br from-cyan-400/25 to-blue-600/25 ${
              listening || sending ? 'animate-pulse' : ''
            }`}
          >
            <Bot className="size-11 text-cyan-400" />
          </div>
          <h2 className="text-xl font-semibold">{greeting}</h2>
          <p className="text-sm text-muted-foreground capitalize-first">{today}</p>
          <p className="text-sm text-muted-foreground">{t('jarvis.helpPrompt')}</p>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-500">
            <span className="size-2 animate-pulse rounded-full bg-emerald-400" />
            {status}
          </span>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            {t('jarvis.toolsTitle')}
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {tools.map((tool) => (
              <Button
                key={tool.titleKey}
                type="button"
                variant="outline"
                className="h-auto flex-col items-start gap-1 py-3 text-left whitespace-normal"
                onClick={() => void conversar(t(tool.titleKey), t(tool.promptKey))}
              >
                <tool.icon className="size-5 text-cyan-500" />
                <span className="text-sm font-medium">{t(tool.titleKey)}</span>
                <span className="text-xs font-normal text-muted-foreground">{t(tool.descKey)}</span>
              </Button>
            ))}
          </div>
        </section>

        <section aria-label={t('jarvis.conversation')} className="flex max-h-[45vh] min-h-40 flex-col gap-2 overflow-y-auto rounded-lg border bg-muted/20 p-3">
          {messages.map((m, i) => (
            <div
              key={i}
              className={
                m.role === 'user'
                  ? 'max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap break-words text-primary-foreground'
                  : 'max-w-[85%] self-start rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm whitespace-pre-wrap break-words'
              }
            >
              {m.content}
            </div>
          ))}
          <div ref={chatEndRef} />
        </section>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void conversar(input)
          }}
        >
          <Button
            type="button"
            variant={listening ? 'destructive' : 'outline'}
            size="icon"
            className="shrink-0 rounded-full"
            aria-label={t('jarvis.mic')}
            title={t('jarvis.mic')}
            disabled={sending}
            onClick={activarMicro}
          >
            <Mic className="size-5" />
          </Button>
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t('jarvis.inputPlaceholder')}
            aria-label={t('jarvis.inputPlaceholder')}
            enterKeyHint="send"
            autoComplete="off"
            disabled={keyLoading}
          />
          <Button type="submit" size="icon" className="shrink-0 rounded-full" aria-label={t('jarvis.send')} disabled={sending || keyLoading}>
            <Send className="size-5" />
          </Button>
        </form>

        <p className="text-xs text-muted-foreground">{t('jarvis.hint')}</p>
      </div>
    </div>
  )
}
