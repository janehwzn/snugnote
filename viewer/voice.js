"use strict";
// Voice notes: on an empty line a small 🎤 appears where the text starts. Click it, speak, press Done, and what you
// said is written into that line. Speech is turned into text on this device (viewer/voice-worker.js, Whisper), so the
// recording never leaves it. The page toolbar also has a Voice note button.
//
// Uses the app's own state from viewer/app.js (current, toast, ...). current.editor.editor is the BlockNote editor.
(() => {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return;
  const MAX_SECONDS = 300;
  const TEXT_TYPES = new Set(["paragraph", "heading", "bulletListItem", "numberedListItem", "checkListItem", "quote"]);
  const entry = document.getElementById("voice-btn");
  entry.hidden = false;
  entry.addEventListener("mousedown", (event) => event.preventDefault());
  entry.addEventListener("click", fromPalette);
  const toast = (text) => {
    const message = document.createElement("p");
    message.className = "voice-pill";
    message.setAttribute("role", "status");
    message.textContent = text;
    document.body.appendChild(message);
    setTimeout(() => message.remove(), 5000);
  };
  const bn = () => current?.editor?.editor || null;
  const isEmpty = (b) => b && TEXT_TYPES.has(b.type) && !(Array.isArray(b.content) ? b.content : []).some((c) => (c.text || "").trim() || c.type !== "text");

  // ---- the worker (the model loads once per visit, and is cached by the browser across visits)

  let worker = null, waiting = null;
  function getWorker() {
    if (worker) return worker;
    worker = new Worker("/viewer/voice-worker.js", { type: "module" });
    worker.addEventListener("message", (e) => {
      const m = e.data || {};
      if (m.type === "progress") status.setProgress(m.pct);
      else if (m.type === "text") { waiting?.resolve(m.text); waiting = null; }
      else if (m.type === "error" && m.request === "transcribe") { waiting?.reject(new Error(m.error)); waiting = null; }
    });
    worker.addEventListener("error", () => { waiting?.reject(new Error("worker")); waiting = null; worker = null; });
    return worker;
  }
  const transcribe = (audio) => new Promise((resolve, reject) => {
    waiting = { resolve, reject };
    getWorker().postMessage({ type: "transcribe", audio }, [audio.buffer]);
  });

  // Recorded audio (webm/opus or mp4/aac) -> 16 kHz mono samples, which is what Whisper reads.
  async function toSamples(blob) {
    const buf = await blob.arrayBuffer();
    const ctx = new AudioContext();
    const decoded = await ctx.decodeAudioData(buf).finally(() => ctx.close().catch(() => {}));
    const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  }

  // ---- the status pill at the bottom of the screen

  const status = (() => {
    let el = null, tick = null, meter = null;
    const ensure = () => {
      if (el) return el;
      el = document.createElement("div");
      el.className = "voice-pill";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
      return el;
    };
    return {
      recording(stream, onDone, onCancel) {
        const p = ensure();
        p.className = "voice-pill rec";
        p.innerHTML = `<span class="vp-dot"></span><span class="vp-t">Listening…</span><span class="vp-time">0:00</span>
          <span class="vp-level" aria-hidden="true">${"<i></i>".repeat(5)}</span>
          <button class="btn primary vp-done">Done</button><button class="ghost vp-x" title="Cancel (Esc)" aria-label="Cancel">✕</button>`;
        p.querySelector(".vp-done").onclick = onDone;
        p.querySelector(".vp-x").onclick = onCancel;
        const t0 = Date.now();
        tick = setInterval(() => {
          const s = Math.floor((Date.now() - t0) / 1000);
          p.querySelector(".vp-time").textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
          if (s >= MAX_SECONDS) onDone();
        }, 250);
        // A little level meter, so it's clear the microphone hears you.
        try {
          const ac = new AudioContext(), an = ac.createAnalyser();
          an.fftSize = 256;
          ac.createMediaStreamSource(stream).connect(an);
          const data = new Uint8Array(an.frequencyBinCount), bars = p.querySelectorAll(".vp-level i");
          let raf = 0;
          const draw = () => {
            an.getByteTimeDomainData(data);
            let peak = 0;
            for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
            bars.forEach((bar, i) => (bar.style.transform = `scaleY(${Math.max(0.15, Math.min(1, (peak / 50) * (0.6 + 0.4 * Math.sin(Date.now() / 120 + i))))})`));
            raf = requestAnimationFrame(draw);
          };
          draw();
          meter = { stop: () => { cancelAnimationFrame(raf); ac.close().catch(() => {}); } };
        } catch { /* no meter; it still records */ }
      },
      working(text) {
        clearInterval(tick);
        meter?.stop?.();
        meter = null;
        const p = ensure();
        p.className = "voice-pill busy";
        p.innerHTML = `<span class="vp-spin"></span><span class="vp-t">${text}</span>`;
      },
      setProgress(pct) {
        const t = el?.querySelector(".vp-t");
        if (t && el.classList.contains("busy")) t.textContent = `Getting voice typing ready (once, about 77 MB)… ${pct}%`;
      },
      hide() { clearInterval(tick); meter?.stop?.(); meter = null; el?.remove(); el = null; },
    };
  })();

  // ---- recording

  let rec = null;   // { recorder, stream, chunks, pageId, blockId, cancelled }
  let requesting = false, transcribing = false;
  async function start(blockId) {
    if (rec || requesting || transcribing) return;
    const pageId = current?.id;
    if (!pageId || !bn()) return toast("Open a page first, then try again.");
    let stream;
    requesting = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      return toast(e?.name === "NotAllowedError" ? "Snugnote needs microphone permission to record a voice note."
        : "Couldn't find a microphone.");
    } finally {
      requesting = false;
    }
    if (current?.id !== pageId) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    try {
      const recorder = new MediaRecorder(stream);
      const session = { recorder, stream, chunks: [], pageId, blockId, cancelled: false };
      recorder.ondataavailable = (event) => { if (event.data.size) session.chunks.push(event.data); };
      recorder.onstop = () => finish();
      recorder.onerror = () => {
        if (rec === session) {
          session.cancelled = true;
          finish();
          toast("Recording stopped unexpectedly. Try again.");
        }
      };
      recorder.start(1000);
      rec = session;
      getWorker().postMessage({ type: "warm" });
    } catch {
      if (rec) { rec.cancelled = true; finish(); }
      else stream.getTracks().forEach((track) => track.stop());
      return toast("Couldn't start recording in this browser.");
    }
    mic.hide();
    status.recording(stream, stop, cancel);
    document.addEventListener("keydown", keys, true);
  }
  function keys(e) {
    if (!rec) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); }
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); stop(); }
  }
  function stop() { if (rec?.recorder.state === "recording") rec.recorder.stop(); }
  function cancel() { if (!rec) return; rec.cancelled = true; stop(); }

  async function finish() {
    const r = rec;
    if (!r) return;
    rec = null;
    document.removeEventListener("keydown", keys, true);
    r.stream.getTracks().forEach((t) => t.stop());
    setTimeout(() => mic.update(), 50);   // the 🎤 can come back once this is done
    if (r.cancelled) return status.hide();
    transcribing = true;
    status.working("Writing it down…");
    let text = "";
    try {
      const blob = new Blob(r.chunks, { type: r.recorder.mimeType || "audio/webm" });
      text = await transcribe(await toSamples(blob));
    } catch (e) {
      console.error("Voice note failed", e);
      status.hide();
      return toast(/fetch|network|load/i.test(e.message) ? "Couldn't download voice typing. Check your connection and try again." : "Couldn't turn that into text. Please try again.", "error");
    } finally {
      transcribing = false;
    }
    status.hide();
    // Whisper writes things like "[BLANK_AUDIO]" or "(silence)" when it hears nothing.
    text = text.replace(/\[[^\]]*\]|\((?:silence|music|inaudible)[^)]*\)/gi, "").replace(/\s+/g, " ").trim();
    if (!text) return toast("Didn't catch anything. Try again a little closer to the microphone.");
    insert(text, r.pageId, r.blockId);
  }

  function insert(text, pageId, blockId) {
    const ed = bn();
    if (!ed || current?.id !== pageId) {
      const dialog = document.createElement("dialog");
      dialog.className = "modal assistant-dialog";
      dialog.setAttribute("aria-label", "Voice note transcript");
      dialog.innerHTML = '<h2>Voice note transcript</h2><p>Copy your note to keep it.</p><textarea rows="6" readonly></textarea><br><button class="btn">Close</button>';
      dialog.querySelector("textarea").value = text;
      dialog.querySelector("button").onclick = () => dialog.close();
      dialog.addEventListener("close", () => dialog.remove());
      document.body.appendChild(dialog);
      return dialog.showModal();
    }
    let block = blockId ? ed.getBlock(blockId) : null;
    if (block && isEmpty(block)) ed.updateBlock(block, { content: text });
    else {
      const ref = block || ed.getTextCursorPosition()?.block || ed.document[ed.document.length - 1];
      block = ed.insertBlocks([{ type: "paragraph", content: text }], ref, "after")[0];
    }
    try { ed.setTextCursorPosition(block.id, "end"); ed.focus(); } catch { /* the block is there either way */ }
    toast("🎤 Voice note added.");
    mic.update();
  }

  // ---- the 🎤 next to an empty line

  const mic = (() => {
    const b = Object.assign(document.createElement("button"), { className: "voice-mic", type: "button", title: "Speak instead of typing", ariaLabel: "Voice note: speak instead of typing" });
    b.innerHTML = `<span aria-hidden="true">🎤</span>`;
    b.hidden = true;
    document.body.appendChild(b);
    const indent = document.head.appendChild(document.createElement("style"));
    let blockId = null;
    // Keep the editor's cursor where it is when the button is pressed.
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", () => start(blockId));
    let raf = 0;
    const place = () => {
      raf = 0;
      const ed = bn(), host = document.querySelector("#editor .ProseMirror");
      const sel = document.getSelection();
      if (rec || !ed || !host || !host.contains(document.activeElement) || !sel?.isCollapsed) return hide();
      let block;
      try { block = ed.getTextCursorPosition()?.block; } catch { return hide(); }
      if (!isEmpty(block)) return hide();
      const content = document.querySelector(`#editor [data-id="${CSS.escape(block.id)}"] .bn-block-content`);
      const box = document.getElementById("editor")?.getBoundingClientRect();
      if (!content || !box) return hide();
      const r = content.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return hide();
      // Right where the text starts. That line is moved over by the 🎤's width while it shows (a style rule, so the
      // editor's own markup is never touched), so the placeholder and the cursor sit just after it.
      if (blockId !== block.id) indent.textContent = `#editor [data-id="${CSS.escape(block.id)}"] > .bn-block > .bn-block-content .bn-inline-content { padding-left: 34px; }`;
      blockId = block.id;
      b.style.top = `${Math.round(r.top + r.height / 2 - 14)}px`;
      b.style.left = `${Math.round(r.left - 2)}px`;
      b.hidden = false;
    };
    const hide = () => { b.hidden = true; blockId = null; indent.textContent = ""; };
    const later = () => { if (!raf) raf = requestAnimationFrame(place); };
    document.addEventListener("selectionchange", later);
    document.addEventListener("keyup", later, true);
    addEventListener("resize", later);
    document.getElementById("main")?.addEventListener("scroll", later, { passive: true });
    addEventListener("hashchange", hide);
    return { hide, update: later };
  })();

  // Use the active line if it is empty, or insert a new paragraph after it.
  function fromPalette() {
    const ed = bn();
    if (!ed) return toast("Open a page first, then try again.");
    let block = null;
    try { block = ed.getTextCursorPosition()?.block; } catch { /* no cursor yet */ }
    start(isEmpty(block) ? block.id : null);
  }

  window.SnugVoice = { start, fromPalette, _insert: insert };
})();
