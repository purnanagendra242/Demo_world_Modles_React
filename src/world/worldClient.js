const api = "http://localhost:8787/api/token";
export async function createWorld({ video, onState }) {
  try {
    const token = await fetch(api, { method: "POST" }).then(async (r) => {
      if (!r.ok) {
        const detail = await r.text();
        throw new Error(detail || `Token request failed (${r.status})`);
      }
      return r.json();
    });
    const { LingbotWorld2Model } =
      await import("@reactor-models/lingbot-world-2");
    const model = new LingbotWorld2Model();
    let prepared = false;
    let closed = false;
    async function closeSession(message) {
      if (closed) return;
      closed = true;
      try {
        await model.reset?.();
      } finally {
        await model.disconnect?.();
        if (video) video.srcObject = null;
        onState({ mode: "complete", message });
      }
    }
    model.onMainVideo?.((_t, s) => {
      video.srcObject = s;
      onState({ mode: "streaming", message: "LIVE AI WORLD — STREAMING" });
    });
    model.onCommandError?.((m) =>
      onState({ mode: "error", message: m.reason }),
    );
    await model.connect(token.jwt);
    onState({ mode: "connected", message: "LIVE AI WORLD — READY" });
    return {
      available: true,
      start: async (prompt) => {
        if (closed) return;
        if (prepared) {
          await model.setPrompt({ prompt });
          return;
        }
        let unsubscribe = () => {};
        let timeout;
        const conditionsReady = new Promise((resolve, reject) => {
          timeout = window.setTimeout(
            () =>
              reject(
                new Error(
                  "LingBot did not accept the image and prompt in time.",
                ),
              ),
            10000,
          );
          unsubscribe = model.onConditionsReady?.((state) => {
            if (state.has_image && state.has_prompt) {
              window.clearTimeout(timeout);
              resolve();
            }
          }) || (() => {});
        });
        try {
          const seed = await fetch("/runway-seed.png").then((r) => r.blob()),
            ref = await model.uploadFile(
              new File([seed], "runway-seed.png", { type: "image/png" }),
            );
          if (closed) return;
          await model.setImage({ image: ref });
          await model.setPrompt({ prompt });
          await conditionsReady;
          if (closed) return;
          await model.start();
          prepared = true;
        } finally {
          window.clearTimeout(timeout);
          unsubscribe();
        }
      },
      setPrompt: (p) => (closed ? undefined : model.setPrompt({ prompt: p })),
      move: (a, d) =>
        closed
          ? undefined
          : a === "lateral"
          ? model.setMoveLateral({
              move_lateral: d === "positive" ? "right" : "left",
            })
          : model.setMoveLongitudinal({
              move_longitudinal: d === "positive" ? "forward" : "backward",
            }),
      look: (a, d) =>
        closed
          ? undefined
          : a === "horizontal"
          ? model.setLookHorizontal({ look_horizontal: d })
          : model.setLookVertical({ look_vertical: d }),
      disconnect: () => closeSession("LIVE SESSION CLOSED"),
    };
  } catch (error) {
    console.error("LingBot connection failed:", error);
    const detail =
      error instanceof Error ? error.message : "Unknown connection error";
    const quotaExceeded =
      detail.includes("quota_exceeded") ||
      detail.includes("concurrent_sessions");
    const capacityUnavailable =
      detail.includes("no available capacity") ||
      detail.includes("no available servers");
    onState({
      mode: "error",
      message: quotaExceeded
        ? "LINGBOT SESSION LIMIT REACHED — RETRY AFTER A SESSION CLOSES"
        : capacityUnavailable
          ? "LINGBOT CAPACITY UNAVAILABLE — RETRY LATER"
          : `LINGBOT CONNECTION FAILED — ${detail.slice(0, 100)}`,
    });
    return {
      available: false,
      start: async () => {},
      setPrompt: async () => {},
      move: async () => {},
      look: async () => {},
      disconnect: async () => {},
    };
  }
}
