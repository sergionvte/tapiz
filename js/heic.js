"use strict";
// Dynamic macOS wallpaper: one HEIC holding a light and a dark image, tagged with Apple's
// appearance metadata, so macOS switches between them with the system appearance.
// Each image is encoded as a single HEVC key frame through WebCodecs, then wrapped in a HEIF container.

// Binary plist {l: 0, d: 1}: image 0 is the light one, image 1 the dark one.
const APR_PLIST = "YnBsaXN0MDDSAQIDBFFkUWwQARAACA0PERMAAAAAAAABAQAAAAAAAAAFAAAAAAAAAAAAAAAAAAAAFQ==";
const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="XMP Core 6.0.0"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
  `<rdf:Description rdf:about="" xmlns:apple_desktop="http://ns.apple.com/namespace/1.0/"><apple_desktop:apr>${APR_PLIST}</apple_desktop:apr>` +
  `</rdf:Description></rdf:RDF></x:xmpmeta>`;

const hevcCodec = (w, h) => `hvc1.1.6.${w * h <= 8912896 ? "L153" : "L183"}.B0`;

async function heicSupported(w, h) {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return false;
  try {
    const r = await VideoEncoder.isConfigSupported({ codec: hevcCodec(w, h), width: w, height: h, hevc: { format: "hevc" } });
    return !!r.supported;
  } catch (e) { return false; }
}

// Rate control (bitrate modes) is built for video: on a lone frame the encoder has no history and
// plays it safe, so the image came out soft and blocky. Prefer a fixed quantizer (constant quality);
// where the encoder doesn't offer it, give a generous bitrate and let rate control settle on repeats
// of the same frame before the key frame that is kept.
const HEVC_QP = 16;            // 0–51, lower is better: ~16 is visually lossless for flat graphics and gradients
const BITS_PER_PIXEL = 4;      // fallback budget for the kept frame
const WARMUP_FRAMES = 3;       // fallback: frames encoded before the kept key frame

async function hevcConfig(w, h, allowQuantizer) {
  const codec = hevcCodec(w, h);
  const base = { codec, width: w, height: h, framerate: 1, latencyMode: "quality", hevc: { format: "hevc" } };
  const quantizer = Object.assign({}, base, { bitrateMode: "quantizer" });
  if (allowQuantizer) {
    try { if ((await VideoEncoder.isConfigSupported(quantizer)).supported) return { config: quantizer, quantizer: true }; } catch (e) {}
  }
  const levelMax = codec.includes("L153") ? 40e6 : 120e6; // HEVC Main tier max bitrate, levels 5.1 / 6.1
  const bitrate = Math.round(Math.min(w * h * BITS_PER_PIXEL, levelMax * 0.95));
  return { config: Object.assign({}, base, { bitrate, bitrateMode: "variable" }), quantizer: false };
}

// Encodes a canvas as one HEVC key frame. Returns the hvcC record, the length-prefixed NAL data and the colour space.
// An encoder that claims the quantizer mode but fails in it gets a second try with the bitrate fallback.
async function encodeHevc(canvas) {
  try { return await encodeHevcWith(canvas, true); }
  catch (e) { return await encodeHevcWith(canvas, false); }
}

async function encodeHevcWith(canvas, allowQuantizer) {
  const w = canvas.width, h = canvas.height;
  const { config, quantizer } = await hevcConfig(w, h, allowQuantizer);
  let desc = null, colorSpace = null, err = null, last = null;
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      if (chunk.type === "key") { const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); last = b; }
      if (meta && meta.decoderConfig) {
        if (meta.decoderConfig.description) desc = new Uint8Array(meta.decoderConfig.description.buffer || meta.decoderConfig.description).slice();
        colorSpace = meta.decoderConfig.colorSpace || null;
      }
    },
    error: (e) => { err = e; },
  });
  enc.configure(config);
  const frames = quantizer ? 1 : WARMUP_FRAMES;
  for (let i = 0; i < frames; i++) {
    const frame = new VideoFrame(canvas, { timestamp: i * 1e6, duration: 1e6 });
    const keyFrame = i === 0 || i === frames - 1;
    enc.encode(frame, quantizer ? { keyFrame, hevc: { quantizer: HEVC_QP } } : { keyFrame });
    frame.close();
  }
  await enc.flush();
  enc.close();
  if (err) throw err;
  if (!desc || !last) throw new Error("HEVC encoder gave no configuration record");
  return { hvcC: desc, data: last, colorSpace };
}

// ---- ISO-BMFF writing ----
const u8 = (...v) => new Uint8Array(v);
const u16 = (v) => u8(v >> 8 & 255, v & 255);
const u32 = (v) => u8(v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255);
const str = (s) => new TextEncoder().encode(s);
const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
const box = (type, ...body) => { const b = cat(...body); return cat(u32(b.length + 8), str(type), b); };
const fullBox = (type, version, flags, ...body) => box(type, u8(version, flags >> 16 & 255, flags >> 8 & 255, flags & 255), ...body);

// nclx colour box from a WebCodecs VideoColorSpace (codes from ISO/IEC 23091-2).
function colrBox(cs) {
  if (!cs) return null;
  const P = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }, T = { bt709: 1, smpte170m: 6, "iec61966-2-1": 13, linear: 8, pq: 16, hlg: 18 },
        M = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 };
  if (!(cs.primaries in P) || !(cs.transfer in T) || !(cs.matrix in M)) return null;
  return box("colr", str("nclx"), u16(P[cs.primaries]), u16(T[cs.transfer]), u16(M[cs.matrix]), u8(cs.fullRange ? 0x80 : 0));
}

// Builds the HEIF file: item 1 = light image (primary), item 2 = dark image, item 3 = XMP describing them.
function buildHeic(light, dark, w, h) {
  const xmp = str(XMP);
  const payloads = [light.data, dark.data, xmp];
  const colr = colrBox(light.colorSpace);
  const props = [box("hvcC", light.hvcC), box("hvcC", dark.hvcC), fullBox("ispe", 0, 0, u32(w), u32(h))];
  if (colr) props.push(colr);
  const assoc = (hvc) => { const a = [0x80 | hvc, 3]; if (colr) a.push(4); return cat(u8(a.length), u8(...a)); };
  const infe = (id, type, extra = new Uint8Array(0)) => fullBox("infe", 2, 0, u16(id), u16(0), str(type), u8(0), extra);
  const iloc = (base) => {
    let off = base; const rows = [];
    payloads.forEach((p, i) => { rows.push(u16(i + 1), u16(0), u16(1), u32(off), u32(p.length)); off += p.length; });
    return fullBox("iloc", 0, 0, u8(0x44, 0x00), u16(payloads.length), ...rows);
  };
  const metaWith = (iloc) => fullBox("meta", 0, 0,
    fullBox("hdlr", 0, 0, u32(0), str("pict"), u32(0), u32(0), u32(0), u8(0)),
    fullBox("pitm", 0, 0, u16(1)),
    iloc,
    fullBox("iinf", 0, 0, u16(3), infe(1, "hvc1"), infe(2, "hvc1"), infe(3, "mime", cat(str("application/rdf+xml"), u8(0)))),
    fullBox("iref", 0, 0, box("cdsc", u16(3), u16(1), u16(1))),
    box("iprp", box("ipco", ...props), fullBox("ipma", 0, 0, u32(2), u16(1), assoc(1), u16(2), assoc(2))));
  const ftyp = box("ftyp", str("heic"), u32(0), str("mif1"), str("heic"));
  // iloc has a fixed size, so the meta box size is known before the data offsets are filled in.
  const metaLen = metaWith(iloc(0)).length;
  const dataStart = ftyp.length + metaLen + 8;
  const mdatLen = payloads.reduce((n, p) => n + p.length, 0) + 8;
  return new Blob([ftyp, metaWith(iloc(dataStart)), u32(mdatLen), str("mdat"), ...payloads], { type: "image/heic" });
}

// HEVC 4:2:0 needs even sizes: odd ones get their last row/column repeated.
function evenCanvas(cv) {
  const w = cv.width + (cv.width & 1), h = cv.height + (cv.height & 1);
  if (w === cv.width && h === cv.height) return cv;
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  const c = out.getContext("2d"); c.drawImage(cv, 0, 0, w, h); return out;
}

async function makeDynamicHeic(lightCanvas, darkCanvas) {
  const l = evenCanvas(lightCanvas), d = evenCanvas(darkCanvas);
  const light = await encodeHevc(l), dark = await encodeHevc(d);
  return buildHeic(light, dark, l.width, l.height);
}
