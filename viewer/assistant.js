"use strict";

document.getElementById("assistant-btn").onclick = async (event) => {
  const opener = event.currentTarget;
  const dialog = document.createElement("dialog");
  dialog.className = "modal assistant-dialog";
  dialog.setAttribute("aria-labelledby", "assistant-title");
  dialog.innerHTML = `<button class="ghost modal-x" aria-label="Close">×</button>
    <h2 id="assistant-title">Connect AI tools</h2>
    <p>Use MCP to search, read, or create local notes with an assistant. Keep Snugnote running while connected.</p>
    <p class="muted">Your assistant may send the notes it reads to its provider.</p>
    <div class="assistant-config" aria-live="polite">Loading configuration…</div>
    <p>For ChatGPT, use a <a href="https://developers.openai.com/api/docs/guides/secure-mcp-tunnels" target="_blank" rel="noopener noreferrer">Secure MCP Tunnel</a> configured to launch the same stdio command.</p>`;
  document.body.appendChild(dialog);
  dialog.querySelector(".modal-x").onclick = () => dialog.close();
  dialog.addEventListener("close", () => { dialog.remove(); opener.focus(); });
  dialog.showModal();
  const content = dialog.querySelector(".assistant-config");
  try {
    const config = await api("GET", "/api/assistant/config");
    const claudeConfig = JSON.stringify({ mcpServers: { "snugnote-local": config } }, null, 2);
    const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
    const command = [config.command, ...config.args].map(quote).join(" ");
    content.innerHTML = `<label for="assistant-claude">Claude Desktop configuration</label>
      <textarea id="assistant-claude" rows="8" readonly spellcheck="false"></textarea>
      <button class="btn" type="button">Copy configuration</button>
      <p><strong>Claude Code</strong></p><pre class="assistant-claude-code"></pre>
      <p><strong>Codex</strong></p><pre class="assistant-codex"></pre>`;
    const textarea = content.querySelector("textarea");
    textarea.value = claudeConfig;
    content.querySelector("button").onclick = async (event) => {
      try {
        await navigator.clipboard.writeText(claudeConfig);
        event.target.textContent = "Copied";
      } catch {
        textarea.select();
      }
    };
    content.querySelector(".assistant-claude-code").textContent = `claude mcp add -e PORT=${config.env.PORT} snugnote-local -- ${command}`;
    content.querySelector(".assistant-codex").textContent = `codex mcp add snugnote-local --env PORT=${config.env.PORT} -- ${command}`;
  } catch (error) {
    content.textContent = `Could not load configuration: ${error.message}`;
  }
};
