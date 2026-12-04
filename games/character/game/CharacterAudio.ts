import { AudioChannels } from '../../../core/audio/AudioChannels';
import music from '../assets/audio/music.mp3?url';
import click from '../assets/audio/click.ogg?url';
import reward from '../assets/audio/reward.ogg?url';
import jump from '../assets/audio/jump.ogg?url';
import { SaveStorage } from '../../../core/platforms/SaveStorage';

/** Local demo assets; importing games can supply their own core AudioChannels catalog. */
export function createCharacterAudio(report: (error: unknown) => void, storageKey = 'character.audio'): AudioChannels {
    return new AudioChannels({
        storage: SaveStorage, storageKey, report,
        music: { src: music, volume: 0.18 },
        sounds: {
            click: { src: click, volume: 0.35 },
            reward: { src: reward, volume: 0.45 },
            jump: { src: jump, volume: 0.25 },
        },
    });
}
