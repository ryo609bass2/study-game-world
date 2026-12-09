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

export class BusAudioEngine {
  private context: AudioContext | null = null
  private master: GainNode | null = null

  // Layered diesel engine synthesis (audible even on laptop / Chromebook speakers)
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
  private enabled = true
  private volume = 0.65

  init(): void {
    if (typeof globalThis.AudioContext !== 'function') return

    try {
      if (!this.context) {
        const context = new AudioContext()
        this.context = context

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
        engineFilter.frequency.value = 340
        engineFilter.Q.value = 1.15
        engineFilter.connect(engineGain)
        this.engineFilter = engineFilter

        // Warm core fundamental (audible 68Hz..240Hz range)
        const dieselCore = context.createOscillator()
        dieselCore.type = 'sawtooth'
        dieselCore.frequency.value = 68
        const coreGain = context.createGain()
        coreGain.gain.value = 0.56
        dieselCore.connect(coreGain).connect(engineFilter)
        this.dieselCore = dieselCore

        // Upper diesel clatter / exhaust harmonic (136Hz..480Hz)
        const dieselHarmonic = context.createOscillator()
        dieselHarmonic.type = 'triangle'
        dieselHarmonic.frequency.value = 136
        const harmGain = context.createGain()
        harmGain.gain.value = 0.34
        dieselHarmonic.connect(harmGain).connect(engineFilter)
        this.dieselHarmonic = dieselHarmonic

        // Deep sub-rumble for headphones / larger speakers
        const dieselRumble = context.createOscillator()
        dieselRumble.type = 'sine'
        dieselRumble.frequency.value = 45
        const rumbleGain = context.createGain()
        rumbleGain.gain.value = 0.38
        dieselRumble.connect(rumbleGain).connect(engineFilter)
        this.dieselRumble = dieselRumble

        // Diesel cylinder chug LFO modulating filter cutoff
        const pulseLfo = context.createOscillator()
        pulseLfo.type = 'sine'
        pulseLfo.frequency.value = 16
        const pulseDepth = context.createGain()
        pulseDepth.gain.value = 55
        pulseLfo.connect(pulseDepth).connect(engineFilter.frequency)
        this.pulseLfo = pulseLfo
        this.pulseDepth = pulseDepth

        // --- 2. Tire / Asphalt Road Rolling Noise (looping filtered noise) ---
        const noiseLen = Math.max(1, Math.ceil(context.sampleRate * 2.0))
        const roadBuf = context.createBuffer(1, noiseLen, context.sampleRate)
        const roadData = roadBuf.getChannelData(0)
        let last = 0
        for (let i = 0; i < noiseLen; i += 1) {
          // Pink-ish smoothed noise for realistic tire-on-asphalt texture
          const white = Math.random() * 2 - 1
          last = last * 0.72 + white * 0.28
          roadData[i] = last * 2.1
        }
        this.roadNoiseBuffer = roadBuf

        const roadSource = context.createBufferSource()
        roadSource.buffer = roadBuf
        roadSource.loop = true

        const roadFilter = context.createBiquadFilter()
        roadFilter.type = 'bandpass'
        roadFilter.frequency.value = 260
        roadFilter.Q.value = 0.65

        const roadGain = context.createGain()
        roadGain.gain.value = 0
        roadSource.connect(roadFilter).connect(roadGain).connect(master)
        this.roadSource = roadSource
        this.roadFilter = roadFilter
        this.roadGain = roadGain

        // --- 3. Subtle Bus Transmission / Axle Whine ---
        const transWhine = context.createOscillator()
        transWhine.type = 'sine'
        transWhine.frequency.value = 240
        const transGain = context.createGain()
        transGain.gain.value = 0
        transWhine.connect(transGain).connect(master)
        this.transWhine = transWhine
        this.transGain = transGain

        dieselCore.start()
        dieselHarmonic.start()
        dieselRumble.start()
        pulseLfo.start()
        roadSource.start()
        transWhine.start()
      }

      if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
    } catch {
      this.dispose()
    }
  }

  setEnabled(enabled: boolean, volume: number): void {
    this.enabled = enabled
    this.volume = clamp(volume, 0, 1)
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(enabled ? this.volume : 0, this.context.currentTime, 0.045)
    }
  }

  updateEngine(rpm: number, speedKmh: number, throttle: number, activeGear: number, doorsOpen: boolean): void {
    const {
      context,
      dieselCore,
      dieselHarmonic,
      dieselRumble,
      pulseLfo,
      pulseDepth,
      engineGain,
      engineFilter,
      roadFilter,
      roadGain,
      transWhine,
      transGain,
    } = this
    if (
      context?.state !== 'running'
      || !dieselCore
      || !dieselHarmonic
      || !dieselRumble
      || !pulseLfo
      || !pulseDepth
      || !engineGain
      || !engineFilter
      || !roadFilter
      || !roadGain
      || !transWhine
      || !transGain
    ) {
      return
    }

    const time = context.currentTime
    if (rpm <= 0) {
      engineGain.gain.setTargetAtTime(0, time, 0.08)
      roadGain.gain.setTargetAtTime(0, time, 0.08)
      transGain.gain.setTargetAtTime(0, time, 0.08)
      return
    }

    const revs = clamp(rpm, 650, 3200)
    const load = doorsOpen ? 0 : clamp(throttle, 0, 1)
    const revFraction = (revs - 650) / 2550
    const speedFraction = clamp(speedKmh / 85, 0, 1)
    const engaged = activeGear !== 0 ? 1 : 0

    // Core diesel pitch (68 Hz idle -> ~215 Hz high rev) clearly audible on all speakers
    const coreFreq = 68 + revFraction * 146 + load * 10
    dieselCore.frequency.setTargetAtTime(coreFreq, time, 0.065)
    dieselHarmonic.frequency.setTargetAtTime(coreFreq * 2.02, time, 0.065)
    dieselRumble.frequency.setTargetAtTime(coreFreq * 0.66, time, 0.08)

    // Cylinder chug pulse speeds up with RPM
    pulseLfo.frequency.setTargetAtTime(14 + revFraction * 26, time, 0.08)
    pulseDepth.gain.setTargetAtTime(42 + load * 68 + revFraction * 36, time, 0.08)

    // Filter opens warmly under throttle and higher RPM
    engineFilter.frequency.setTargetAtTime(290 + revFraction * 520 + load * 340, time, 0.075)

    // Clear presence when idling and strong, satisfying roar when accelerating
    const targetEngineVol = 0.16 + revFraction * 0.13 + load * 0.14 + speedFraction * engaged * 0.05
    engineGain.gain.setTargetAtTime(targetEngineVol, time, 0.09)

    // Road / tire rolling sound builds smoothly from 3 km/h upward
    const rolling = clamp((speedKmh - 2.5) / 72, 0, 1)
    roadFilter.frequency.setTargetAtTime(220 + rolling * 620, time, 0.1)
    roadGain.gain.setTargetAtTime(rolling * (0.09 + rolling * 0.14), time, 0.1)

    // Subtle bus gearbox / rear-axle whine during drive & reverse
    const whineRatio = activeGear === -1 ? 1.55 : activeGear > 0 ? 0.75 + (6 - activeGear) * 0.08 : 0.6
    transWhine.frequency.setTargetAtTime(190 + speedFraction * 430 * whineRatio, time, 0.08)
    transGain.gain.setTargetAtTime(engaged * rolling * (0.022 + load * 0.024), time, 0.1)
  }

  playShift(): void {
    // Crisp mechanical bus lever clunk + pneumatic synchro hiss
    this.playTone({ frequency: 195, endFrequency: 92, duration: 0.085, volume: 0.16, type: 'triangle' })
    this.playTone({ frequency: 340, endFrequency: 180, duration: 0.05, volume: 0.08, type: 'square', delay: 0.035 })
    this.playNoise(0.09, 780, 0.15, 0.008)
  }

  playAirBrake(): void {
    // Authentic Japanese bus pneumatic brake release hiss on stop
    this.playNoise(0.28, 2800, 0.17, 0.012)
  }

  playReverseBeep(): void {
    // Classic Japanese bus backing warning chime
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
    this.playTone({ frequency: large ? 186 : 425, duration, volume: 0.24, type: 'triangle' })
    this.playTone({ frequency: large ? 247 : 570, duration, volume: 0.14, type: large ? 'sawtooth' : 'sine' })
  }

  playTurnClick(): void {
    this.playNoise(0.045, 1300, 0.18, 0.003)
    this.playTone({ frequency: 560, endFrequency: 220, duration: 0.04, volume: 0.08, type: 'triangle' })
  }

  playCorrect(): void {
    this.playTone({ frequency: 523.25, duration: 0.15, volume: 0.16 })
    this.playTone({ frequency: 783.99, duration: 0.25, volume: 0.15, delay: 0.09 })
  }

  playWrong(): void {
    this.playTone({ frequency: 392, duration: 0.14, volume: 0.15, type: 'triangle' })
    this.playTone({ frequency: 293.66, duration: 0.23, volume: 0.14, type: 'triangle', delay: 0.1 })
  }

  playCoin(): void {
    this.playTone({ frequency: 1046.5, duration: 0.1, volume: 0.14 })
    this.playTone({ frequency: 1567.98, duration: 0.18, volume: 0.12, delay: 0.055 })
  }

  playUnlock(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((frequency, index) => {
      this.playTone({ frequency, duration: index === notes.length - 1 ? 0.36 : 0.18, volume: 0.16, delay: index * 0.11 })
    })
  }

  dispose(): void {
    const { context } = this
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

    if (context && context.state !== 'closed') void context.close().catch(() => {})
  }

  private playTone(tone: Tone): void {
    const { context, master } = this
    if (!this.enabled || context?.state !== 'running' || !master) return

    const start = context.currentTime + (tone.delay ?? 0)
    const end = start + tone.duration
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = tone.type ?? 'sine'
    oscillator.frequency.setValueAtTime(tone.frequency, start)
    if (tone.endFrequency !== undefined) oscillator.frequency.exponentialRampToValueAtTime(tone.endFrequency, end)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(tone.volume, start + Math.min(0.025, tone.duration * 0.25))
    gain.gain.exponentialRampToValueAtTime(0.001, end)
    oscillator.connect(gain).connect(master)
    oscillator.start(start)
    oscillator.stop(end)
    oscillator.onended = () => {
      oscillator.disconnect()
      gain.disconnect()
    }
  }

  private playNoise(duration: number, cutoff: number, volume: number, attack: number): void {
    const { context, master } = this
    if (!this.enabled || context?.state !== 'running' || !master) return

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
    gain.gain.setValueAtTime(0, start)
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
  }
}
