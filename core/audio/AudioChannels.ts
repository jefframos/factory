import { Howl } from 'howler';

export interface AudioSettings {
    readonly musicOn: boolean;
    readonly sfxOn: boolean;
    setMusic(on: boolean): void;
    setSfx(on: boolean): void;
}

interface AudioClip {
    src: string;
    volume: number;
}
export interface AudioChannelsOptions {
    storage: Pick<Storage, 'getItem' | 'setItem'>;
    storageKey: string;
    music?: AudioClip;
    /** The music isn't fetched before this settles (e.g. the game loaded and playing a moment): a soundtrack is a
     *  megabyte or more, never in the way of the game's own loading. Without it: at the first gesture. */
    musicAfter?: Promise<unknown>;
    sounds: Record<string, AudioClip>;
    report(error: unknown): void;
}

/** Separate player preferences; global Howler/platform mute remains authoritative. */
export class AudioChannels implements AudioSettings {
    private readonly clips = new Map<string, Howl>();
    /** Looping sounds kept running at a level (setLoop): their Howl, the one playing and its level (0..1). */
    private readonly loops = new Map<string, { howl: Howl; id?: number; level: number; rate: number }>();
    private music?: Howl;
    private musicEnabled: boolean;
    private sfxEnabled: boolean;
    private started = false;
    private musicReady: boolean;
    private disposed = false;
    private readonly blockers = new Set<string>();

    public constructor(private readonly options: AudioChannelsOptions) {
        this.musicEnabled = options.storage.getItem(`${options.storageKey}.music`) !== 'off';
        this.sfxEnabled = options.storage.getItem(`${options.storageKey}.sfx`) !== 'off';
        this.musicReady = !options.musicAfter;
        options.musicAfter?.then(() => { this.musicReady = true; this.sync(); }, (error: unknown) => { this.musicReady = true; options.report(error); this.sync(); });
    }

    public get musicOn(): boolean { return this.musicEnabled; }
    public get sfxOn(): boolean { return this.sfxEnabled; }

    /** Call from a user gesture, never autoplay at boot. */
    public start(): void {
        if (this.disposed) return;
        this.started = true;
        this.sync();
        this.syncLoops();
    }

    /** `rate`: playback speed (and pitch), 1 as recorded: a run of pickups can climb. `volume`: times the clip's own. */
    public play(name: string, rate = 1, volume = 1): void {
        if (this.disposed || !this.sfxEnabled || this.blockers.size) return;
        const definition = this.options.sounds[name];
        if (!definition) throw new Error(`Unknown sound: ${name}`);
        let sound = this.clips.get(name);
        if (!sound) {
            sound = this.load(name, definition, false);
            this.clips.set(name, sound);
        }
        const id = sound.play();
        if (rate !== 1) sound.rate(rate, id);
        if (volume !== 1) sound.volume(definition.volume * Math.max(0, volume), id);
    }

    /**
     * A looping sound held at `level` (0..1, times the clip's own volume; 0: paused) and `rate`, each frame (an engine,
     * the hiss of a lava pool nearby). Started on the first level over 0; silent while sfx are off or blocked.
     */
    public setLoop(name: string, level: number, rate = 1): void {
        if (this.disposed) return;
        const definition = this.options.sounds[name];
        if (!definition) throw new Error(`Unknown sound: ${name}`);
        let loop = this.loops.get(name);
        if (!loop) {
            if (level <= 0) return;
            loop = { howl: this.load(name, definition, true), level: 0, rate: 1 };
            this.loops.set(name, loop);
        }
        loop.level = Math.max(0, level);
        loop.rate = rate;
        this.syncLoop(loop, definition.volume);
    }

    private syncLoop(loop: { howl: Howl; id?: number; level: number; rate: number }, volume: number): void {
        const audible = loop.level > 0.001 && this.sfxEnabled && !this.blockers.size && this.started;
        if (!audible) {
            if (loop.id !== undefined && loop.howl.playing(loop.id)) loop.howl.pause(loop.id);
            return;
        }
        if (loop.id === undefined) loop.id = loop.howl.play();
        else if (!loop.howl.playing(loop.id)) loop.howl.play(loop.id);
        loop.howl.volume(volume * loop.level, loop.id);
        loop.howl.rate(loop.rate, loop.id);
    }

    public setMusic(on: boolean): void {
        this.options.storage.setItem(`${this.options.storageKey}.music`, on ? 'on' : 'off');
        this.musicEnabled = on;
        this.sync();
    }

    public setSfx(on: boolean): void {
        this.options.storage.setItem(`${this.options.storageKey}.sfx`, on ? 'on' : 'off');
        this.sfxEnabled = on;
        if (!on) for (const clip of this.clips.values()) clip.stop();
        this.syncLoops();
    }

    private syncLoops(): void {
        for (const [name, loop] of this.loops) this.syncLoop(loop, this.options.sounds[name].volume);
    }

    /** Independent pause/ad/visibility reasons cannot accidentally unmute each other. */
    public setBlocked(reason: string, blocked: boolean): void {
        if (this.disposed) return;
        if (blocked) this.blockers.add(reason);
        else this.blockers.delete(reason);
        if (this.blockers.size) for (const clip of this.clips.values()) clip.stop();
        this.sync();
        this.syncLoops();
    }

    private sync(): void {
        if (this.disposed) return;
        // (Fetched only once it's wanted: started, on, nothing blocking, and past musicAfter. Muted players never
        // download it.)
        if (!this.music) {
            if (!this.options.music || !this.started || !this.musicReady || !this.musicEnabled || this.blockers.size) return;
            this.music = this.load('music', this.options.music, true);
        }
        if (!this.musicEnabled || this.blockers.size || !this.started) this.music.pause();
        else if (!this.music.playing()) this.music.play();
    }

    private load(name: string, clip: AudioClip, loop: boolean): Howl {
        return new Howl({
            src: [clip.src], volume: clip.volume, loop,
            onloaderror: (_id, error) => this.options.report(new Error(`Audio load failed (${name}): ${error}`)),
            onplayerror: (_id, error) => this.options.report(new Error(`Audio playback failed (${name}): ${error}`)),
        });
    }

    public dispose(): void {
        this.disposed = true;
        this.music?.unload();
        for (const clip of this.clips.values()) clip.unload();
        this.clips.clear();
        for (const loop of this.loops.values()) loop.howl.unload();
        this.loops.clear();
    }
}
