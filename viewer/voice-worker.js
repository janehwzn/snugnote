// Voice notes: speech to text, entirely in the browser. OpenAI's open-source Whisper model (base, multilingual,
// about 77 MB, downloaded once from Hugging Face and then cached by the browser) runs through transformers.js
// (github.com/huggingface/transformers.js). The recording never leaves the device.
//
// In:  { type: "warm" }                       start downloading the model (while the person is still speaking)
//      { type: "transcribe", audio: Float32Array (16 kHz mono) }
// Out: { type: "progress", pct } | { type: "ready" } | { type: "text", text } | { type: "error", error }
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.1";

env.allowLocalModels = false;
const MODEL = "onnx-community/whisper-base";

let loading = null;
function load() {
  if (!loading) {
    const files = new Map();
    loading = pipeline("automatic-speech-recognition", MODEL, {
      dtype: { encoder_model: "q8", decoder_model_merged: "q8" },
      progress_callback: (p) => {
        if (p.status !== "progress" || !p.total) return;
        files.set(p.file, [p.loaded, p.total]);
        const [l, t] = [...files.values()].reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
        self.postMessage({ type: "progress", pct: Math.round((l / t) * 100) });
      },
    }).then((asr) => { self.postMessage({ type: "ready" }); return asr; })
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}

self.onmessage = async (e) => {
  try {
    if (e.data.type === "warm") { await load(); return; }
    if (e.data.type === "transcribe") {
      const asr = await load();
      // Longer recordings are read in 30-second windows that overlap a little.
      const out = await asr(e.data.audio, { chunk_length_s: 30, stride_length_s: 5, task: "transcribe" });
      self.postMessage({ type: "text", text: String(out?.text || "").trim() });
    }
  } catch (err) {
    self.postMessage({ type: "error", request: e.data.type, error: String(err?.message || err) });
  }
};
