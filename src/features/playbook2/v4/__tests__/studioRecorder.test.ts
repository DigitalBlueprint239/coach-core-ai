// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecorder, supportsRecording } from '../studioRecorder';

const meta = {
  title: 'Zone', shot: 'Exchange', cue: 'Watch the ball', time: .6,
  fit: true, progress: .5, carrier: 'Ball · QB',
};
const canvas = HTMLCanvasElement.prototype;
const originalCapture = Object.getOwnPropertyDescriptor(canvas, 'captureStream');
const stop = vi.fn();
const track = { stop };
const captureStream = vi.fn(() => ({ getTracks: () => [track], getVideoTracks: () => [track] }));
const drawImage = vi.fn(), fillText = vi.fn();
const source = document.createElement('canvas');
source.width = 2000;
source.height = 800;

class Encoder {
  static isTypeSupported = vi.fn((_codec: string) => true);
  static last: Encoder;
  state = 'inactive';
  ondataavailable?: (e: { data: Blob }) => void;
  onstop?: () => void;
  onerror?: () => void;
  constructor(readonly stream: MediaStream, readonly options: MediaRecorderOptions) {
    Encoder.last = this;
  }
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    void Promise.resolve().then(() => {
      this.ondataavailable?.({ data: new Blob(['clip'], { type: this.options.mimeType }) });
      this.onstop?.();
    });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('MediaRecorder', Encoder);
  Encoder.isTypeSupported.mockReturnValue(true);
  Object.defineProperty(canvas, 'captureStream', { value: captureStream, configurable: true });
  vi.spyOn(canvas, 'getContext').mockReturnValue({
    drawImage, fillText, fillRect: vi.fn(), beginPath: vi.fn(), lineTo: vi.fn(),
    moveTo: vi.fn(), stroke: vi.fn(), measureText: () => ({ width: 50 }),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
  } as unknown as CanvasRenderingContext2D);
});
afterEach(() => {
  if (originalCapture) Object.defineProperty(canvas, 'captureStream', originalCapture);
  else Reflect.deleteProperty(canvas, 'captureStream');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('Walkthrough recording', () => {
  it('fits the whole play, labels the frame and collects the final chunk before releasing the track', async () => {
    expect(supportsRecording()).toBe(true);
    const rec = createRecorder();
    expect(captureStream).not.toHaveBeenCalled();
    rec.paint(source,meta);
    expect(captureStream).toHaveBeenCalledWith(30);
    expect(captureStream.mock.contexts[0]).toMatchObject({width:1280,height:720});
    expect(drawImage).toHaveBeenCalledWith(source,0,86,1280,512);
    expect(fillText.mock.calls.map(([text]) => text)).toEqual(expect.arrayContaining([
      'ILLUSTRATIVE FIT', meta.cue, expect.stringMatching(/PRIVATE.*UNREVIEWED/),
    ]));
    expect(Encoder.last.options.mimeType).toContain('video/mp4;codecs=avc1');
    await expect(rec.finish()).resolves.toMatchObject({type:'video/mp4',size:4});
    expect(stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('encodes WebM when H.264 is unavailable', async () => {
    Encoder.isTypeSupported.mockImplementation(codec => codec.startsWith('video/webm'));
    const rec = createRecorder();
    rec.paint(source,{ ...meta, fit:false });
    expect(fillText.mock.calls.map(([text]) => text)).toContain('HELD DEFENSE');
    await expect(rec.finish()).resolves.toMatchObject({type:'video/webm'});
  });

  it('cancels a pending export without leaving a timer or video track', async () => {
    const rec = createRecorder();
    rec.paint(source,meta);
    const result = rec.finish();
    rec.cancel();
    rec.cancel();
    await expect(result).rejects.toThrow(/canceled/i);
    expect(stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('surfaces encoder failures and tears down the stream', async () => {
    const rec = createRecorder();
    rec.paint(source,meta);
    Encoder.last.onerror?.();
    await expect(rec.finish()).rejects.toThrow(/encoding failed/i);
    expect(stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('releases a hung encoder after the export deadline', async () => {
    const rec = createRecorder();
    rec.paint(source,meta);
    Encoder.last.stop = vi.fn();
    const result = rec.finish();
    vi.advanceTimersByTime(10_001);
    await expect(result).rejects.toThrow(/timed out/i);
    expect(stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('declines an unsupported browser before opening a stream', () => {
    vi.stubGlobal('MediaRecorder',undefined);
    expect(supportsRecording()).toBe(false);
    expect(() => createRecorder()).toThrow(/unavailable/);
    expect(captureStream).not.toHaveBeenCalled();
  });
});
