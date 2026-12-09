// A plain MP4 file from H.264 frames encoded in the browser (WebCodecs VideoEncoder, avc format):
// one video track at a steady frame rate, its index (moov) before the frames so the video can play
// while it downloads, as Instagram and WhatsApp like it.
//   samples      [{ data: Uint8Array, key: true|false }] in order, one per frame
//   description  the encoder's decoderConfig.description (the avcC record)
export function mux({ samples, description, width, height, fps }) {
  const timescale = fps * 1000;
  const delta = 1000;
  const count = samples.length;
  const ms = Math.round((count * 1000) / fps);
  const text = (s) => new TextEncoder().encode(s);
  const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const u16 = (n) => [(n >>> 8) & 255, n & 255];
  const zeros = (n) => new Array(n).fill(0);
  const join = (parts) => {
    const arrays = parts.map((p) => (p instanceof Uint8Array ? p : p instanceof ArrayBuffer ? new Uint8Array(p) : ArrayBuffer.isView(p) ? new Uint8Array(p.buffer, p.byteOffset, p.byteLength) : new Uint8Array(p)));
    const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
    let at = 0;
    for (const a of arrays) { out.set(a, at); at += a.length; }
    return out;
  };
  const box = (type, ...parts) => {
    const body = join(parts);
    return join([u32(body.length + 8), text(type), body]);
  };
  const full = (type, version, flags, ...parts) => box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...parts);
  const matrix = [0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000].flatMap(u32);

  const keys = samples.map((s, i) => (s.key ? i + 1 : 0)).filter(Boolean);
  const moov = (offset) => box('moov',
    full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x00010000), u16(0x0100), zeros(10), matrix, zeros(24), u32(2)),
    box('trak',
      full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(ms), zeros(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(width * 65536), u32(height * 65536)),
      box('mdia',
        full('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(count * delta), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, u32(0), text('vide'), zeros(12), text('VideoHandler\0')),
        box('minf',
          full('vmhd', 0, 1, zeros(8)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x00480000), u32(0x00480000), u32(0), u16(1),
              zeros(32), u16(0x0018), u16(0xffff), box('avcC', description), box('pasp', u32(1), u32(1)))),
            full('stts', 0, 0, u32(1), u32(count), u32(delta)),
            full('stss', 0, 0, u32(keys.length), keys.flatMap(u32)),
            // Every frame in one run of the file, straight after the index
            full('stsc', 0, 0, u32(1), u32(1), u32(count), u32(1)),
            full('stsz', 0, 0, u32(0), u32(count), samples.flatMap((s) => u32(s.data.length))),
            full('stco', 0, 0, u32(1), u32(offset)))))));
  const ftyp = box('ftyp', text('isom'), u32(0x200), text('isom'), text('iso2'), text('avc1'), text('mp41'));
  const size = samples.reduce((n, s) => n + s.data.length, 0);
  const index = moov(ftyp.length + moov(0).length + 8);
  return join([ftyp, index, u32(size + 8), text('mdat'), ...samples.map((s) => s.data)]);
}

// Records a video from a canvas: draw(t) paints the picture at t seconds. Every frame is drawn at its
// own moment and encoded as H.264 (WebCodecs), however long that takes, so none is dropped; the
// frames go into an MP4 (mux, above) at a steady rate. Gives the MP4 as a Blob.
export async function record(canvas, draw, seconds, FPS) {
  const { width: W, height: H } = canvas;
  const frames = Math.round(seconds * FPS);
  const base = { width: W, height: H, bitrate: 10_000_000, bitrateMode: 'variable', framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' };
  // High, then Main, then Baseline profile (level 4.0: up to 1080 × 1920 at 30 frames a second)
  let config = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    for (const hardwareAcceleration of ['prefer-software', 'no-preference']) {
      const tried = { ...base, codec, hardwareAcceleration };
      if (!config && (await VideoEncoder.isConfigSupported(tried)).supported) config = tried;
    }
  }
  if (!config) throw new Error('This Chrome cannot encode H.264 video');
  const samples = [];
  let description = null;
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta && meta.decoderConfig && meta.decoderConfig.description) description = new Uint8Array(meta.decoderConfig.description);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key', timestamp: chunk.timestamp });
    },
    error: (err) => { failure = err; },
  });
  encoder.configure(config);
  for (let i = 0; i < frames; i++) {
    draw(i / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    if (encoder.encodeQueueSize > 8) await new Promise((resolve) => encoder.addEventListener('dequeue', resolve, { once: true }));
    if (failure) throw failure;
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  // Frames must come out in the order they are shown (no B-frames) for the simple index (mux)
  if (samples.length !== frames || samples.some((s, i) => i && s.timestamp <= samples[i - 1].timestamp)) {
    throw new Error(`The encoder gave ${samples.length} frames of ${frames}, or not in order`);
  }
  return new Blob([mux({ samples, description, width: W, height: H, fps: FPS })], { type: 'video/mp4' });
}
