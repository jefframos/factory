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
    sounds: Record<string, AudioClip>;
    report(error: unknown): void;
}

/** Separate player preferences; global Howler/platform mute remains authoritative. */
export class AudioChannels implements AudioSettings {
    private readonly clips = new Map<string, Howl>();
    private music?: Howl;
    private musicEnabled: boolean;
    private sfxEnabled: boolean;
    private started = false;
    private disposed = false;
    private readonly blockers = new Set<string>();

    public constructor(private readonly options: AudioChannelsOptions) {
        this.musicEnabled = options.storage.getItem(`${options.storageKey}.music`) !== 'off';
        this.sfxEnabled = options.storage.getItem(`${options.storageKey}.sfx`) !== 'off';
    }

    public get musicOn(): boolean { return this.musicEnabled; }
    public get sfxOn(): boolean { return this.sfxEnabled; }

    /** Call from a user gesture, never autoplay at boot. */
    public start(): void {
        if (this.disposed) return;
        this.started = true;
        if (!this.music && this.options.music) {
            this.music = this.load('music', this.options.music, true);
        }
        this.sync();
    }

    /** `rate`: playback speed (and pitch), 1 as recorded: a run of pickups can climb. */
    public play(name: string, rate = 1): void {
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
    }

    /** Independent pause/ad/visibility reasons cannot accidentally unmute each other. */
    public setBlocked(reason: string, blocked: boolean): void {
        if (this.disposed) return;
        if (blocked) this.blockers.add(reason);
        else this.blockers.delete(reason);
        if (this.blockers.size) for (const clip of this.clips.values()) clip.stop();
        this.sync();
    }

    private sync(): void {
        if (this.disposed || !this.music) return;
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
    }
}
