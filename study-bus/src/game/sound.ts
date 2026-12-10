interface Tone {
  frequency: number
  duration: number
  volume: number
  type?: OscillatorType
  delay?: number
  endFrequency?: number
}

function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min
}

function getAudioContextConstructor(): (typeof AudioContext) | null {
  const g = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext }
  if (typeof g.AudioContext === 'function') return g.AudioContext
  if (typeof g.webkitAudioContext === 'function') return g.webkitAudioContext
  return null
}

function enableIosPlaybackAudioSession(): void {
  try {
    const nav = globalThis.navigator as (Navigator & {
      audioSession?: { type: string }
    }) | undefined
    if (nav?.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback'
    }
  } catch {
    // Ignore on browsers without Navigator.audioSession
  }
}

/**
 * Generates a spec-compliant 1-second silent 8-bit 8kHz mono PCM WAV Blob URL.
 * Looping a genuine HTML5 <audio> element keeps iOS/iPadOS Safari routed to the
 * media playback channel so Web Audio stays audible even when the hardware mute switch is on.
 */
function createSilentWavBlobUrl(): string | null {
  if (typeof Blob !== 'function' || typeof URL?.createObjectURL !== 'function') return null
  const sampleRate = 8000
  const numSamples = sampleRate // 1.0 second
  const buffer = new ArrayBuffer(44 + numSamples)
  const view = new DataView(buffer)

  const writeStr = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }

  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + numSamples, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM fmt chunk size
  view.setUint16(20, 1, true) // AudioFormat = PCM
  view.setUint16(22, 1, true) // NumChannels = 1
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate, true) // ByteRate = sampleRate * 1 * 1
  view.setUint16(32, 1, true) // BlockAlign
  view.setUint16(34, 8, true) // BitsPerSample = 8 (unsigned, silence = 128)
  writeStr(36, 'data')
  view.setUint32(40, numSamples, true)

  const bytes = new Uint8Array(buffer)
  bytes.fill(128, 44)

  const blob = new Blob([buffer], { type: 'audio/wav' })
  return URL.createObjectURL(blob)
}

export type AudioRuntimeState = 'uninitialized' | 'suspended' | 'running' | 'unavailable'

export class BusAudioEngine {
  private context: AudioContext | null = null
  private master: GainNode | null = null

  // Layered diesel engine synthesis (audible even on iPad / iPhone / laptop speakers)
  private engineGain: GainNode | null = null
  private engineFilter: BiquadFilterNode | null = null
  private dieselCore: OscillatorNode | null = null
  private dieselHarmonic: OscillatorNode | null = null
  private dieselRumble: OscillatorNode | null = null
  private pulseLfo: OscillatorNode | null = null
  private pulseDepth: GainNode | null = null

  // Speed-dependent road / tire rolling noise + bus transmission whine
  private roadSource: AudioBufferSourceNode | null = null
  private roadFilter: BiquadFilterNode | null = null
  private roadGain: GainNode | null = null
  private transWhine: OscillatorNode | null = null
  private transGain: GainNode | null = null

  private airBuffer: AudioBuffer | null = null
  private roadNoiseBuffer: AudioBuffer | null = null
  private silentAudioEl: HTMLAudioElement | null = null
  private silentBlobUrl: string | null = null
  private enabled = true
  private volume = 0.72
  private stateListener: ((state: AudioRuntimeState) => void) | null = null
  private smoothCoreFreq = 75
  private smoothFilterFreq = 380
  private smoothEngineVol = 0
  private smoothRoadFreq = 300
  private smoothRoadVol = 0
  private smoothTransFreq = 250
  private smoothTransVol = 0

  onStateChange(listener: ((state: AudioRuntimeState) => void) | null): void {
    this.stateListener = listener
    listener?.(this.getState())
  }

  getState(): AudioRuntimeState {
    if (!getAudioContextConstructor()) return 'unavailable'
    if (!this.context) return 'uninitialized'
    return this.context.state === 'running' ? 'running' : 'suspended'
  }

  isRunning(): boolean {
    return this.context?.state === 'running'
  }

  private notifyState(): void {
    this.stateListener?.(this.getState())
  }

  init(): void {
    const AudioCtx = getAudioContextConstructor()
    if (!AudioCtx) {
      this.notifyState()
      return
    }

    enableIosPlaybackAudioSession()

    try {
      if (!this.context) {
        const context = new AudioCtx()
        this.context = context

        context.addEventListener?.('statechange', () => {
          if (context.state === 'running' && this.master) {
            this.master.gain.value = this.enabled ? this.volume : 0
          }
          this.notifyState()
        })

        const master = context.createGain()
        master.gain.value = this.enabled ? this.volume : 0
        master.connect(context.destination)
        this.master = master

        // --- 1. Multi-harmonic Diesel Bus Engine ---
        const engineGain = context.createGain()
        engineGain.gain.value = 0
        engineGain.connect(master)
        this.engineGain = engineGain

        const engineFilter = context.createBiquadFilter()
        engineFilter.type = 'lowpass'
        engineFilter.frequency.value = 380
        engineFilter.Q.value = 1.0
        engineFilter.connect(engineGain)
        this.engineFilter = engineFilter

        // Core diesel fundamental (75Hz..230Hz — clear on mobile/tablet speakers)
        const dieselCore = context.createOscillator()
        dieselCore.type = 'sawtooth'
        dieselCore.frequency.value = 75
        const coreGain = context.createGain()
        coreGain.gain.value = 0.55
        dieselCore.connect(coreGain).connect(engineFilter)
        this.dieselCore = dieselCore

        // Upper diesel harmonic (150Hz..460Hz — very audible on iPad/iPhone)
        const dieselHarmonic = context.createOscillator()
        dieselHarmonic.type = 'triangle'
        dieselHarmonic.frequency.value = 150
        const harmGain = context.createGain()
        harmGain.gain.value = 0.38
        dieselHarmonic.connect(harmGain).connect(engineFilter)
        this.dieselHarmonic = dieselHarmonic

        // Deep sub-rumble for desktop/headphones
        const dieselRumble = context.createOscillator()
        dieselRumble.type = 'sine'
        dieselRumble.frequency.value = 50
        const rumbleGain = context.createGain()
        rumbleGain.gain.value = 0.34
        dieselRumble.connect(rumbleGain).connect(engineFilter)
        this.dieselRumble = dieselRumble

        dieselCore.start()
        dieselHarmonic.start()
        dieselRumble.start()

        // Optional diesel cylinder chug LFO (isolated so failure never breaks engine)
        try {
          const pulseLfo = context.createOscillator()
          pulseLfo.type = 'sine'
          pulseLfo.frequency.value = 16
          const pulseDepth = context.createGain()
          pulseDepth.gain.value = 52
          pulseLfo.connect(pulseDepth).connect(engineFilter.frequency)
          pulseLfo.start()
          this.pulseLfo = pulseLfo
          this.pulseDepth = pulseDepth
        } catch {
          // Optional modulation layer
        }

        // --- 2. Tire / Asphalt Road Rolling Noise (isolated optional layer) ---
        try {
          const noiseLen = Math.max(1, Math.ceil(context.sampleRate * 2.0))
          const roadBuf = context.createBuffer(1, noiseLen, context.sampleRate)
          const roadData = roadBuf.getChannelData(0)
          let last = 0
          for (let i = 0; i < noiseLen; i += 1) {
            const white = Math.random() * 2 - 1
            last = last * 0.72 + white * 0.28
            roadData[i] = last * 2.2
          }
          this.roadNoiseBuffer = roadBuf

          const roadSource = context.createBufferSource()
          roadSource.buffer = roadBuf
          roadSource.loop = true

          const roadFilter = context.createBiquadFilter()
          roadFilter.type = 'bandpass'
          roadFilter.frequency.value = 300
          roadFilter.Q.value = 0.65

          const roadGain = context.createGain()
          roadGain.gain.value = 0
          roadSource.connect(roadFilter).connect(roadGain).connect(master)
          roadSource.start()
          this.roadSource = roadSource
          this.roadFilter = roadFilter
          this.roadGain = roadGain
        } catch {
          // Optional road noise layer
        }

        // --- 3. Subtle Bus Transmission / Axle Whine (isolated optional layer) ---
        try {
          const transWhine = context.createOscillator()
          transWhine.type = 'sine'
          transWhine.frequency.value = 250
          const transGain = context.createGain()
          transGain.gain.value = 0
          transWhine.connect(transGain).connect(master)
          transWhine.start()
          this.transWhine = transWhine
          this.transGain = transGain
        } catch {
          // Optional whine layer
        }
      }

      this.syncIosSilentLoop()

      // Resume both 'suspended' and iOS Safari's 'interrupted' AudioContext state
      if (this.context.state !== 'running') {
        void this.context.resume().then(() => {
          this.notifyState()
        }).catch(() => {})
        this.playSilentUnlockPulse(this.context)
      }
      this.notifyState()
    } catch {
      this.dispose()
    }
  }

  /**
   * Call synchronously inside click / touchend / touchstart / keydown handlers
   * to reliably unlock audio on iOS / iPadOS Safari (including hardware mute switch).
   */
  unlockFromGesture(): void {
    enableIosPlaybackAudioSession()
    this.syncIosSilentLoop()
    this.init()
    if (this.context && this.context.state !== 'running') {
      void this.context.resume().then(() => {
        if (this.master) {
          this.master.gain.value = this.enabled ? this.volume : 0
        }
        this.notifyState()
      }).catch(() => {})
      this.playSilentUnlockPulse(this.context)
    }
  }

  private syncIosSilentLoop(): void {
    if (typeof globalThis.Audio !== 'function') return
    try {
      if (!this.enabled) {
        this.silentAudioEl?.pause()
        return
      }
      if (!this.silentAudioEl) {
        if (!this.silentBlobUrl) {
          this.silentBlobUrl = createSilentWavBlobUrl()
        }
        if (!this.silentBlobUrl) return
        const el = new globalThis.Audio(this.silentBlobUrl)
        el.loop = true
        el.setAttribute('playsinline', 'true')
        el.setAttribute('webkit-playsinline', 'true')
        el.preload = 'auto'
        this.silentAudioEl = el
      }
      if (this.silentAudioEl.paused) {
        const p = this.silentAudioEl.play()
        if (p && typeof p.catch === 'function') {
          void p.catch(() => {
            // Will retry automatically on next user tap gesture
          })
        }
      }
    } catch {
      // Ignore in non-browser / test environments
    }
  }

  private playSilentUnlockPulse(context: AudioContext): void {
    try {
      const buf = context.createBuffer(1, 1, Math.max(8000, context.sampleRate || 44100))
      const src = context.createBufferSource()
      src.buffer = buf
      src.connect(context.destination)
      src.start(0)
      src.onended = () => {
        src.disconnect()
      }
    } catch {
      // Ignore if context cannot schedule yet
    }
  }

  setEnabled(enabled: boolean, volume: number): void {
    this.enabled = enabled
    this.volume = clamp(volume, 0, 1)
    this.syncIosSilentLoop()
    if (this.context && this.master) {
      const target = enabled ? this.volume : 0
      this.master.gain.value = target
    }
  }

  updateEngine(rpm: number, speedKmh: number, throttle: number, activeGear: number, doorsOpen: boolean): void {
    const { context, dieselCore, dieselHarmonic, dieselRumble, engineGain, engineFilter } = this
    if (context?.state !== 'running' || !dieselCore || !dieselHarmonic || !dieselRumble || !engineGain || !engineFilter) {
      return
    }

    // Smooth in JS and write directly to AudioParam.value — 100% immune to iOS WebKit automation quirks
    const lerp = (cur: number, target: number, factor: number) => cur + (target - cur) * factor

    if (rpm <= 0 || !this.enabled) {
      this.smoothEngineVol = lerp(this.smoothEngineVol, 0, 0.2)
      this.smoothRoadVol = lerp(this.smoothRoadVol, 0, 0.2)
      this.smoothTransVol = lerp(this.smoothTransVol, 0, 0.2)
      engineGain.gain.value = this.smoothEngineVol < 0.001 ? 0 : this.smoothEngineVol
      if (this.roadGain) this.roadGain.gain.value = this.smoothRoadVol < 0.001 ? 0 : this.smoothRoadVol
      if (this.transGain) this.transGain.gain.value = this.smoothTransVol < 0.001 ? 0 : this.smoothTransVol
      return
    }

    const revs = clamp(rpm, 650, 3200)
    const load = doorsOpen ? 0 : clamp(throttle, 0, 1)
    const revFraction = (revs - 650) / 2550
    const speedFraction = clamp(speedKmh / 85, 0, 1)
    const engaged = activeGear !== 0 ? 1 : 0

    // Core diesel pitch (75 Hz idle -> ~225 Hz high rev), clearly audible on iPad/iPhone speakers
    const targetCoreFreq = 75 + revFraction * 150 + load * 12
    const targetFilterFreq = 340 + revFraction * 580 + load * 380
    const targetEngineVol = 0.22 + revFraction * 0.14 + load * 0.16 + speedFraction * engaged * 0.05

    this.smoothCoreFreq = lerp(this.smoothCoreFreq, targetCoreFreq, 0.18)
    this.smoothFilterFreq = lerp(this.smoothFilterFreq, targetFilterFreq, 0.16)
    this.smoothEngineVol = lerp(this.smoothEngineVol, targetEngineVol, 0.15)

    dieselCore.frequency.value = this.smoothCoreFreq
    dieselHarmonic.frequency.value = this.smoothCoreFreq * 2.02
    dieselRumble.frequency.value = this.smoothCoreFreq * 0.66
    engineFilter.frequency.value = this.smoothFilterFreq
    engineGain.gain.value = this.smoothEngineVol

    if (this.pulseLfo && this.pulseDepth) {
      this.pulseLfo.frequency.value = 14 + revFraction * 26
      this.pulseDepth.gain.value = 42 + load * 65 + revFraction * 36
    }

    // Road / tire rolling sound builds smoothly from 2.5 km/h upward
    const rolling = clamp((speedKmh - 2.5) / 72, 0, 1)
    if (this.roadFilter && this.roadGain) {
      this.smoothRoadFreq = lerp(this.smoothRoadFreq, 260 + rolling * 680, 0.14)
      this.smoothRoadVol = lerp(this.smoothRoadVol, rolling * (0.12 + rolling * 0.16), 0.14)
      this.roadFilter.frequency.value = this.smoothRoadFreq
      this.roadGain.gain.value = this.smoothRoadVol
    }

    if (this.transWhine && this.transGain) {
      const whineRatio = activeGear === -1 ? 1.55 : activeGear > 0 ? 0.75 + (6 - activeGear) * 0.08 : 0.6
      this.smoothTransFreq = lerp(this.smoothTransFreq, 200 + speedFraction * 440 * whineRatio, 0.16)
      this.smoothTransVol = lerp(this.smoothTransVol, engaged * rolling * (0.028 + load * 0.028), 0.14)
      this.transWhine.frequency.value = this.smoothTransFreq
      this.transGain.gain.value = this.smoothTransVol
    }
  }

  playTestChime(): void {
    this.unlockFromGesture()
    this.playTone({ frequency: 587.33, duration: 0.13, volume: 0.22, type: 'triangle' })
    this.playTone({ frequency: 880, duration: 0.22, volume: 0.2, type: 'sine', delay: 0.09 })
  }

  playShift(): void {
    this.playTone({ frequency: 195, endFrequency: 92, duration: 0.085, volume: 0.16, type: 'triangle' })
    this.playTone({ frequency: 340, endFrequency: 180, duration: 0.05, volume: 0.08, type: 'square', delay: 0.035 })
    this.playNoise(0.09, 780, 0.15, 0.008)
  }

  playAirBrake(): void {
    this.playNoise(0.28, 2800, 0.17, 0.012)
  }

  playReverseBeep(): void {
    this.playTone({ frequency: 980, duration: 0.16, volume: 0.12, type: 'sine' })
    this.playTone({ frequency: 1470, duration: 0.14, volume: 0.04, type: 'triangle' })
  }

  playDoor(open: boolean): void {
    this.playNoise(open ? 0.58 : 0.38, open ? 2400 : 1750, 0.25, 0.035)
    this.playTone({
      frequency: open ? 108 : 142,
      endFrequency: 63,
      duration: 0.115,
      volume: 0.1,
      type: 'triangle',
      delay: open ? 0 : 0.29,
    })
  }

  playHorn(large: boolean): void {
    const duration = large ? 0.55 : 0.36
    this.playTone({ frequency: large ? 186 : 425, duration, volume: 0.26, type: 'triangle' })
    this.playTone({ frequency: large ? 247 : 570, duration, volume: 0.16, type: large ? 'sawtooth' : 'sine' })
  }

  playTurnClick(): void {
    this.playNoise(0.045, 1300, 0.18, 0.003)
    this.playTone({ frequency: 560, endFrequency: 220, duration: 0.04, volume: 0.08, type: 'triangle' })
  }

  playCorrect(): void {
    this.playTone({ frequency: 523.25, duration: 0.15, volume: 0.18 })
    this.playTone({ frequency: 783.99, duration: 0.25, volume: 0.17, delay: 0.09 })
  }

  playWrong(): void {
    this.playTone({ frequency: 392, duration: 0.14, volume: 0.16, type: 'triangle' })
    this.playTone({ frequency: 293.66, duration: 0.23, volume: 0.15, type: 'triangle', delay: 0.1 })
  }

  playCoin(): void {
    this.playTone({ frequency: 1046.5, duration: 0.1, volume: 0.16 })
    this.playTone({ frequency: 1567.98, duration: 0.18, volume: 0.14, delay: 0.055 })
  }

  playUnlock(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((frequency, index) => {
      this.playTone({ frequency, duration: index === notes.length - 1 ? 0.36 : 0.18, volume: 0.18, delay: index * 0.11 })
    })
  }

  dispose(): void {
    const { context, silentAudioEl, silentBlobUrl } = this
    this.context = null
    this.master = null
    this.engineGain = null
    this.engineFilter = null
    this.dieselCore = null
    this.dieselHarmonic = null
    this.dieselRumble = null
    this.pulseLfo = null
    this.pulseDepth = null
    this.roadSource = null
    this.roadFilter = null
    this.roadGain = null
    this.transWhine = null
    this.transGain = null
    this.airBuffer = null
    this.roadNoiseBuffer = null
    this.silentAudioEl = null
    this.silentBlobUrl = null

    if (silentAudioEl) {
      try {
        silentAudioEl.pause()
      } catch {
        // Ignore
      }
    }
    if (silentBlobUrl && typeof URL?.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(silentBlobUrl)
      } catch {
        // Ignore
      }
    }
    if (context && context.state !== 'closed') void context.close().catch(() => {})
    this.notifyState()
  }

  private runWhenReady(fn: (context: AudioContext, master: GainNode) => void): void {
    if (!this.enabled) return
    const { context, master } = this
    if (!context || !master) return
    if (context.state === 'running') {
      fn(context, master)
      return
    }
    if (context.state !== 'closed') {
      void context.resume().then(() => {
        if (this.context === context && this.master === master && context.state === 'running' && this.enabled) {
          fn(context, master)
        }
      }).catch(() => {})
    }
  }

  private playTone(tone: Tone): void {
    this.runWhenReady((context, master) => {
      const start = context.currentTime + (tone.delay ?? 0)
      const end = start + tone.duration
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = tone.type ?? 'sine'
      oscillator.frequency.setValueAtTime(tone.frequency, start)
      if (tone.endFrequency !== undefined) oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, end)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(tone.volume, start + Math.min(0.025, tone.duration * 0.25))
      gain.gain.exponentialRampToValueAtTime(0.001, end)
      oscillator.connect(gain).connect(master)
      oscillator.start(start)
      oscillator.stop(end)
      oscillator.onended = () => {
        oscillator.disconnect()
        gain.disconnect()
      }
    })
  }

  private playNoise(duration: number, cutoff: number, volume: number, attack: number): void {
    this.runWhenReady((context, master) => {
      if (!this.airBuffer) {
        this.airBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * 0.65), context.sampleRate)
        const samples = this.airBuffer.getChannelData(0)
        for (let i = 0; i < samples.length; i += 1) {
          samples[i] = Math.random() * 2 - 1
        }
      }

      const start = context.currentTime
      const end = start + duration
      const source = context.createBufferSource()
      const filter = context.createBiquadFilter()
      const gain = context.createGain()
      source.buffer = this.airBuffer
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(cutoff, start)
      filter.frequency.exponentialRampToValueAtTime(cutoff * 0.45, end)
      filter.Q.value = 0.7
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(volume, start + attack)
      gain.gain.exponentialRampToValueAtTime(0.001, end)
      source.connect(filter).connect(gain).connect(master)
      source.start(start)
      source.stop(end)
      source.onended = () => {
        source.disconnect()
        filter.disconnect()
        gain.disconnect()
      }
    })
  }
}
