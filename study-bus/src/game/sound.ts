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
  private engineGain: GainNode | null = null
  private engineFilter: BiquadFilterNode | null = null
  private diesel: OscillatorNode | null = null
  private subharmonic: OscillatorNode | null = null
  private airBuffer: AudioBuffer | null = null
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

        const engineGain = context.createGain()
        engineGain.gain.value = 0
        engineGain.connect(master)
        this.engineGain = engineGain

        const filter = context.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 150
        filter.Q.value = 0.65
        filter.connect(engineGain)
        this.engineFilter = filter

        const diesel = context.createOscillator()
        diesel.type = 'sawtooth'
        diesel.frequency.value = 32.5
        const dieselGain = context.createGain()
        dieselGain.gain.value = 0.62
        diesel.connect(dieselGain).connect(filter)
        this.diesel = diesel

        const subharmonic = context.createOscillator()
        subharmonic.type = 'triangle'
        subharmonic.frequency.value = 16.25
        const subGain = context.createGain()
        subGain.gain.value = 0.38
        subharmonic.connect(subGain).connect(filter)
        this.subharmonic = subharmonic
        diesel.start()
        subharmonic.start()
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
    const { context, diesel, subharmonic, engineGain, engineFilter } = this
    if (context?.state !== 'running' || !diesel || !subharmonic || !engineGain || !engineFilter) return

    const revs = clamp(rpm, 650, 3200)
    const load = doorsOpen ? 0 : clamp(throttle, 0, 1)
    const revFraction = (revs - 650) / 2550
    const speedFraction = clamp(speedKmh / 90, 0, 1)
    const engaged = activeGear !== 0 ? 1 : 0
    const frequency = (revs / 60) * 3
    const time = context.currentTime

    diesel.frequency.setTargetAtTime(frequency, time, 0.075)
    subharmonic.frequency.setTargetAtTime(frequency * 0.5, time, 0.09)
    engineFilter.frequency.setTargetAtTime(145 + revFraction * 190 + load * 130, time, 0.09)
    engineGain.gain.setTargetAtTime(
      rpm > 0 ? 0.08 + revFraction * 0.065 + load * 0.075 + speedFraction * engaged * 0.045 : 0,
      time,
      0.11,
    )
  }

  playShift(): void {
    this.playTone({ frequency: 142, endFrequency: 87, duration: 0.09, volume: 0.095, type: 'triangle' })
    this.playNoise(0.09, 590, 0.12, 0.008)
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
    this.diesel = null
    this.subharmonic = null
    this.airBuffer = null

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
