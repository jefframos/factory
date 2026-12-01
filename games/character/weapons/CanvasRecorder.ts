export class CanvasRecorder {
    private recorder?: MediaRecorder;
    private stream?: MediaStream;
    private url?: string;
    private disposed = false;
    private readonly abort = new AbortController();

    public constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly button: HTMLButtonElement,
        private readonly download: HTMLAnchorElement,
        private readonly status: (message: string) => void,
        private readonly report: (error: unknown) => void,
    ) {
        if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
            button.disabled = true;
            button.textContent = 'Recording not supported in this browser';
            return;
        }
        button.addEventListener('click', () => this.toggle(), { signal: this.abort.signal });
    }

    private release(): void {
        for (const track of this.stream?.getTracks() ?? []) track.stop();
        this.stream = undefined;
        this.recorder = undefined;
        this.button.textContent = 'Record video';
    }

    private toggle(): void {
        if (this.recorder?.state === 'recording') {
            this.recorder.stop();
            this.button.disabled = true;
            return;
        }
        try {
            const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
            if (!mimeType) throw new Error('This browser has no supported WebM/MP4 recording format');
            this.stream = this.canvas.captureStream(60);
            const recorder = new MediaRecorder(this.stream, { mimeType, videoBitsPerSecond: 6_000_000 });
            this.recorder = recorder;
            const chunks: Blob[] = [];
            let failed = false;
            recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
            recorder.addEventListener('error', (event) => {
                failed = true;
                if (!this.disposed) this.report(new Error(event instanceof ErrorEvent ? event.message : 'The browser could not record the canvas'));
                this.release();
                this.button.disabled = false;
            });
            recorder.addEventListener('stop', () => {
                this.release();
                if (this.disposed || failed) return;
                this.button.disabled = false;
                if (!chunks.length) {
                    this.report(new Error('The recording contained no video frames'));
                    return;
                }
                if (this.url) URL.revokeObjectURL(this.url);
                this.url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
                this.download.href = this.url;
                this.download.download = `character-swing-${Date.now()}.${recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'}`;
                this.download.hidden = false;
                this.status('Video ready. Download the clip and attach it to the conversation. Recording stays on your device.');
            });
            recorder.start(250);
            this.download.hidden = true;
            this.button.textContent = 'Stop recording';
            this.status('Recording the game canvas locally. Play the swing, then stop and download.');
        } catch (error) {
            this.release();
            this.report(error);
        }
    }

    public dispose(): void {
        this.disposed = true;
        this.abort.abort();
        if (this.recorder?.state === 'recording') this.recorder.stop();
        this.release();
        if (this.url) URL.revokeObjectURL(this.url);
    }
}
