type Caption = {
  title: string; shot: string; cue: string; time: number; fit: boolean; pass?: boolean; progress: number; carrier: string; overlay?: HTMLCanvasElement; defense?: boolean;
};
const formats = ['video/mp4;codecs=avc1.42001f','video/mp4;codecs=avc1.42E01F',
  'video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];

function available() {
  try {
    if (typeof HTMLCanvasElement === 'undefined' || !HTMLCanvasElement.prototype.captureStream ||
        typeof MediaRecorder === 'undefined') return [];
    return formats.filter(format => MediaRecorder.isTypeSupported(format));
  } catch { return []; }
}

export function supportsRecording() {
  return available().length > 0;
}

function compose(c: CanvasRenderingContext2D, source: HTMLCanvasElement, meta: Caption) {
  const { width, height } = source;
  if (!width || !height) throw new Error('The field is not visible. Open the 3D field and retry.');
  const accent = '#ffb66b', light = '#f5faff', muted = '#b2cee1';
  const bg = c.createLinearGradient(0,0,1280,720);
  bg.addColorStop(0,'#163048');
  bg.addColorStop(.6,'#081929');
  bg.addColorStop(1,'#102638');
  c.fillStyle = bg;
  c.fillRect(0,0,1280,720);
  c.beginPath();
  for (let x = -720; x < 1280; x += 16) {
    c.moveTo(x,720);
    c.lineTo(x+720,0);
  }
  c.strokeStyle = 'rgba(180,225,255,.045)';
  c.stroke();
  // Fit the whole frame between the caption rails, including after a resize.
  const scale = Math.min(1280/width,560/height);
  const w = width * scale, h = height * scale;
  c.drawImage(source,(1280-w)/2,62 + (560-h)/2,w,h);
  if (meta.overlay) c.drawImage(meta.overlay,(1280-w)/2,62 + (560-h)/2,w,h);
  function label(value: string, x: number, y: number, max: number, size: number, color: string, right = false) {
    c.fillStyle = color;
    c.font = '700 ' + size + 'px "Public Sans",Arial,sans-serif';
    c.textAlign = right ? 'right' : 'left';
    let line = value.slice(0,180).replace(/\s+/g,' ').trim();
    if (c.measureText(line).width > max) {
      const chars = Array.from(line);
      while (chars.length && c.measureText(chars.join('') + '…').width > max) chars.pop();
      line = chars.join('') + '…';
    }
    c.fillText(line,x,y);
  }
  c.fillStyle = accent;
  c.font = '400 23px "Saira Stencil One",Arial,sans-serif';
  c.textAlign = 'left';
  c.fillText('COACH CORE AI',32,40,162);
  c.fillStyle = '#43617a';
  c.fillRect(211,19,2,25);
  label(meta.title,235,40,610,23,light);
  label('PRIVATE  ·  UNREVIEWED',1248,39,380,17,accent,true);
  label(meta.shot.toUpperCase(),32,653,900,18,accent);
  label(meta.cue,32,690,945,26,light);
  label(meta.pass ? 'PASS PROTECTION' : meta.fit ? 'ILLUSTRATIVE FIT' : meta.defense === false ? 'OFFENSE ONLY' : 'HELD DEFENSE',1248,653,254,16,muted,true);
  const t = meta.time.toFixed(2) + ' s';
  label((meta.carrier || 'Snap') + '   /   ' + t,1248,690,250,23,light,true);
  c.fillStyle = '#304a60';
  c.fillRect(0,715,1280,5);
  c.fillStyle = accent;
  c.fillRect(0,715,1280 * Math.max(0,Math.min(1,meta.progress)),5);
}

// No microphone, screen access, network or storage. The caller supplies just
// the completed WebGL frame before the browser discards its drawing buffer.
export function createRecorder() {
  const codecs = available();
  if (!codecs.length) throw new Error('Recording is unavailable in this browser. Try desktop Chrome or Edge.');
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const context = canvas.getContext('2d',{ alpha:false });
  if (!context) throw new Error('The browser could not prepare a recording canvas.');
  const c = context;
  const chunks: Blob[] = [];
  let stream: MediaStream | undefined;
  let recorder: MediaRecorder | undefined;
  let pulse: number | undefined, watchdog: number | undefined;
  let last = 0, failure: Error | undefined;
  let completing: { resolve: (file: Blob) => void; reject: (error: Error) => void } | undefined;

  function dispose() {
    window.clearInterval(pulse);
    window.clearTimeout(watchdog);
    if (recorder) {
      recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
      try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* Already stopped. */ }
    }
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = undefined;
    recorder = undefined;
    chunks.length = 0;
    canvas.width = canvas.height = 0;
    completing = undefined;
  }
  function fail(reason: string) {
    failure ??= new Error(reason);
    completing?.reject(failure);
    dispose();
    return failure;
  }
  function begin() {
    stream = canvas.captureStream(30);
    if (!stream.getVideoTracks().length) throw new Error('The canvas could not supply a video track.');
    for (const mimeType of codecs) {
      try {
        recorder = new MediaRecorder(stream,{ mimeType, videoBitsPerSecond: 6_000_000 });
        recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
        recorder.onerror = () => fail('Video encoding failed. Close other video apps and retry.');
        recorder.onstop = () => {
          if (!completing || !chunks.length) {
            fail('The video stopped before it could be saved. Replay the walkthrough and retry.');
            return;
          }
          const type = (chunks[0].type || mimeType).split(';')[0];
          completing.resolve(new Blob(chunks,{ type }));
          failure = new Error('This recording has already finished.');
          dispose();
        };
        recorder.start(1000);
        break;
      } catch {
        if (recorder) recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
        recorder = undefined;
      }
    }
    if (!recorder) throw new Error('No compatible video encoder could start. Try desktop Chrome or Edge.');
    // The scene draws on demand. Keep the final frame on screen for its
    // actual hold duration even when the camera and players are stationary.
    pulse = window.setInterval(() => {
      if (performance.now()-last < 90) return;
      c.fillStyle = '#163048';
      c.fillRect(0,0,1,1);
    },100);
  }
  function paint(source: HTMLCanvasElement, meta: Caption) {
    if (failure) throw failure;
    if (completing) return;
    try {
      if (!recorder) begin();
      compose(c,source,meta);
      last = performance.now();
    } catch (error) {
      throw fail(error instanceof Error ? error.message : 'The frame could not be recorded.');
    }
  }
  function finish(): Promise<Blob> {
    if (failure) return Promise.reject(failure);
    if (completing) return Promise.reject(new Error('Video export is already in progress.'));
    if (!recorder) return Promise.reject(fail('There are no recorded frames. Start the walkthrough and retry.'));
    return new Promise((resolve,reject) => {
      completing = { resolve,reject };
      window.clearInterval(pulse);
      watchdog = window.setTimeout(() => fail('The browser timed out while saving the walkthrough.'),10_000);
      try { recorder!.stop(); }
      catch { fail('The browser could not finish the video. Retry the recording.'); }
    });
  }
  return { paint, finish, cancel: () => { fail('Recording canceled.'); } };
}
