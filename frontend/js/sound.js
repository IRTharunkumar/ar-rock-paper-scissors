/**
 * Procedural Web Audio synthesizer for futuristic AR arena sound effects.
 * Requires no external audio assets and supports instant mute/unmute.
 */
class SoundFX {
    constructor() {
        this.ctx = null;
        this.muted = false;
    }

    ensureContext() {
        if (this.muted) {
            return null;
        }
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
                return null;
            }
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    setMuted(muted) {
        this.muted = Boolean(muted);
    }

    isMuted() {
        return this.muted;
    }

    playTone({ freq = 440, endFreq = null, duration = 0.14, type = "sine", gain = 0.14, delay = 0 }) {
        const ctx = this.ensureContext();
        if (!ctx) {
            return;
        }
        const start = ctx.currentTime + delay;
        const osc = ctx.createOscillator();
        const amp = ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        if (endFreq !== null) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
        }

        amp.gain.setValueAtTime(0.0001, start);
        amp.gain.exponentialRampToValueAtTime(gain, start + 0.015);
        amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        osc.connect(amp);
        amp.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
    }

    playClick() {
        this.playTone({ freq: 720, endFreq: 960, duration: 0.06, type: "triangle", gain: 0.08 });
    }

    playCountdownTick(step) {
        const freqMap = { 3: 440, 2: 523.25, 1: 659.25 };
        this.playTone({
            freq: freqMap[step] || 480,
            endFreq: (freqMap[step] || 480) * 1.08,
            duration: 0.16,
            type: "sawtooth",
            gain: 0.09
        });
    }

    playShoot() {
        this.playTone({ freq: 523.25, endFreq: 1046.5, duration: 0.22, type: "triangle", gain: 0.16 });
        this.playTone({ freq: 783.99, endFreq: 1174.66, duration: 0.22, type: "sine", gain: 0.1, delay: 0.03 });
    }

    playWin() {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
            this.playTone({ freq, duration: 0.18, type: "triangle", gain: 0.12, delay: idx * 0.07 });
        });
    }

    playLose() {
        this.playTone({ freq: 340, endFreq: 150, duration: 0.34, type: "sawtooth", gain: 0.11 });
        this.playTone({ freq: 240, endFreq: 110, duration: 0.36, type: "triangle", gain: 0.1, delay: 0.08 });
    }

    playDraw() {
        this.playTone({ freq: 440, duration: 0.12, type: "sine", gain: 0.1 });
        this.playTone({ freq: 440, duration: 0.16, type: "sine", gain: 0.1, delay: 0.14 });
    }

    playMatchVictory() {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
            this.playTone({ freq, duration: 0.28, type: "triangle", gain: 0.14, delay: idx * 0.09 });
        });
    }
}

window.SoundFX = SoundFX;
