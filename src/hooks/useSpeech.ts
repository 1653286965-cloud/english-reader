import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SpeechSentence } from '../lib/speech'
import { clampSpeechRate } from '../lib/speech'

export type SpeechStatus = 'idle' | 'playing' | 'paused'

interface UseSpeechOptions {
  queue: SpeechSentence[]
  rate: number
  voiceURI: string
  onError?: (message: string) => void
}

export function useSpeech({
  queue,
  rate,
  voiceURI,
  onError
}: UseSpeechOptions) {
  const [status, setStatus] = useState<SpeechStatus>('idle')
  const [activeIndex, setActiveIndex] = useState(-1)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const tokenRef = useRef(0)
  const queueRef = useRef(queue)
  const rateRef = useRef(clampSpeechRate(rate))
  const voiceRef = useRef<SpeechSynthesisVoice | undefined>(undefined)
  const statusRef = useRef<SpeechStatus>('idle')
  const activeIndexRef = useRef(-1)
  const speakAtRef = useRef<(index: number) => void>(() => undefined)
  const onErrorRef = useRef(onError)

  useEffect(() => {
    queueRef.current = queue
  }, [queue])
  useEffect(() => {
    rateRef.current = clampSpeechRate(rate)
  }, [rate])
  useEffect(() => {
    onErrorRef.current = onError
  }, [onError])
  useEffect(() => {
    statusRef.current = status
  }, [status])
  useEffect(() => {
    activeIndexRef.current = activeIndex
  }, [activeIndex])

  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const refresh = () => {
      setVoices(synth.getVoices().filter((voice) => voice.lang.toLowerCase().startsWith('en')))
    }
    refresh()
    synth.addEventListener?.('voiceschanged', refresh)
    return () => synth.removeEventListener?.('voiceschanged', refresh)
  }, [])

  const selectedVoice = useMemo(() => {
    if (!voices.length) return undefined
    return (
      voices.find((voice) => voice.voiceURI === voiceURI) ??
      voices.find((voice) => voice.lang === 'en-US') ??
      voices.find((voice) => voice.lang.toLowerCase().startsWith('en')) ??
      voices[0]
    )
  }, [voiceURI, voices])

  useEffect(() => {
    voiceRef.current = selectedVoice
  }, [selectedVoice])

  const speakAt = useCallback((rawIndex: number) => {
    const synth = window.speechSynthesis
    if (!synth || !('SpeechSynthesisUtterance' in window)) {
      onErrorRef.current?.('此浏览器不支持系统语音朗读，请使用 iPadOS Safari 或桌面 Chrome / Edge。')
      return
    }
    const currentQueue = queueRef.current
    const index = Math.max(0, Math.min(rawIndex, currentQueue.length - 1))
    if (!currentQueue.length || rawIndex >= currentQueue.length) {
      setStatus('idle')
      setActiveIndex(-1)
      return
    }

    tokenRef.current += 1
    const token = tokenRef.current
    synth.cancel()
    const sentence = currentQueue[index]
    const utterance = new SpeechSynthesisUtterance(sentence.text)
    utterance.lang = voiceRef.current?.lang ?? 'en-US'
    utterance.rate = rateRef.current
    utterance.pitch = 1
    if (voiceRef.current) utterance.voice = voiceRef.current

    utterance.onstart = () => {
      if (token !== tokenRef.current) return
      setStatus('playing')
      setActiveIndex(index)
    }
    utterance.onend = () => {
      if (token !== tokenRef.current) return
      if (index + 1 < queueRef.current.length) {
        speakAtRef.current(index + 1)
      } else {
        setStatus('idle')
        setActiveIndex(-1)
      }
    }
    utterance.onerror = (event) => {
      if (token !== tokenRef.current || event.error === 'canceled' || event.error === 'interrupted') {
        return
      }
      setStatus('idle')
      onErrorRef.current?.('系统语音暂时无法播放，请检查静音状态或换一个英语语音。')
    }

    setActiveIndex(index)
    setStatus('playing')
    synth.speak(utterance)
  }, [])

  useEffect(() => {
    speakAtRef.current = speakAt
  }, [speakAt])

  const playFrom = useCallback(
    (index: number) => {
      speakAt(index)
    },
    [speakAt]
  )

  const resume = useCallback(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    if (statusRef.current === 'paused') {
      synth.resume()
      setStatus('playing')
      return
    }
    const index = activeIndexRef.current >= 0 ? activeIndexRef.current : 0
    speakAt(index)
  }, [speakAt])

  const pause = useCallback(() => {
    const synth = window.speechSynthesis
    if (!synth || statusRef.current !== 'playing') return
    synth.pause()
    setStatus('paused')
  }, [])

  const stop = useCallback(() => {
    tokenRef.current += 1
    window.speechSynthesis?.cancel()
    setStatus('idle')
    setActiveIndex(-1)
  }, [])

  const next = useCallback(() => {
    const nextIndex = Math.min(activeIndexRef.current + 1, queueRef.current.length - 1)
    if (nextIndex >= 0) speakAt(nextIndex)
  }, [speakAt])

  const previous = useCallback(() => {
    const previousIndex = Math.max(0, activeIndexRef.current - 1)
    speakAt(previousIndex)
  }, [speakAt])

  useEffect(() => {
    tokenRef.current += 1
    window.speechSynthesis?.cancel()
    setStatus('idle')
    setActiveIndex(-1)
    return () => {
      tokenRef.current += 1
      window.speechSynthesis?.cancel()
    }
  }, [queue])

  return {
    status,
    activeIndex,
    voices,
    selectedVoice,
    playFrom,
    resume,
    pause,
    stop,
    next,
    previous
  }
}
