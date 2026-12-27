import { apiFetch, getStoredSessionToken } from "./accessService";
import { GEMINI_MODELS } from "../config/modelRegistry";

export function getGeminiApiKey(): string {
  return "server-managed-gemini-key";
}

let cachedProxyClient: any = null;

export function getGeminiClient(): any {
  if (cachedProxyClient) {
    return cachedProxyClient;
  }

  cachedProxyClient = {
    models: {
      generateContent: async ({ model, contents, config }: any) => {
        const res = await apiFetch("/api/gemini/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, contents, config }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Server generation error: ${res.status}`);
        }

        const data = await res.json();
        return {
          text: data.text || "",
          candidates: data.candidates || [],
          usageMetadata: data.usageMetadata,
        };
      },

      generateContentStream: async function* ({ model, contents, config }: any) {
        const res = await apiFetch("/api/gemini/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model, contents, config }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Server stream error: ${res.status}`);
        }

        const data = await res.json();
        yield {
          text: data.text || "",
          candidates: data.candidates || [],
        };
      },
    },

    chats: {
      create: ({ model, config, history }: any) => {
        const internalHistory = [...(history || [])];
        return {
          sendMessage: async ({ message }: any) => {
            const res = await apiFetch("/api/gemini/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                model,
                message,
                history: internalHistory,
                config,
              }),
            });

            if (!res.ok) {
              const errData = await res.json().catch(() => ({}));
              throw new Error(errData.error || `Server chat error: ${res.status}`);
            }

            const data = await res.json();
            const replyText = data.text || "";
            internalHistory.push({
              role: "user",
              parts: [{ text: typeof message === "string" ? message : JSON.stringify(message) }],
            });
            internalHistory.push({
              role: "model",
              parts: [{ text: replyText }],
            });

            return {
              text: replyText,
              candidates: data.candidates || [],
            };
          },
        };
      },
    },

    live: {
      connect: async ({ model, config, callbacks }: any) => {
        return new Promise((resolve, reject) => {
          const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
          const sess = getStoredSessionToken();
          const qs = sess ? `?session=${encodeURIComponent(sess)}` : "";
          const wsUrl = `${protocol}//${window.location.host}/api/live-ws${qs}`;
          let ws: WebSocket;

          try {
            ws = new WebSocket(wsUrl);
          } catch (wsErr) {
            reject(wsErr);
            return;
          }

          let isResolved = false;
          let hasFiredOpen = false;
          let isManualClose = false;
          let pingTimer: any = null;

          const clearPing = () => {
            if (pingTimer) {
              clearInterval(pingTimer);
              pingTimer = null;
            }
          };

          const liveSessionBridge = {
            sendRealtimeInput: (data: any) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "realtimeInput", data }));
              }
            },
            sendClientContent: (data: any) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "clientContent", data }));
              }
            },
            sendToolResponse: (data: any) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "toolResponse", data }));
              }
            },
            close: () => {
              isManualClose = true;
              clearPing();
              try {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: "close" }));
                }
                if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
                  ws.close(1000, "Client closed session");
                }
              } catch {}
            },
          };

          ws.onopen = () => {
            ws.send(JSON.stringify({ type: "init", model, config }));
            pingTimer = setInterval(() => {
              if (ws.readyState === WebSocket.OPEN && !isManualClose) {
                try {
                  ws.send(JSON.stringify({ type: "ping" }));
                } catch {}
              }
            }, 20000);
          };

          ws.onmessage = (event) => {
            try {
              const payload = JSON.parse(event.data);
              if (payload.type === "pong") return;
              if (payload.type === "ready" || payload.type === "open") {
                if (!isResolved) {
                  isResolved = true;
                  resolve(liveSessionBridge);
                }
                if (!hasFiredOpen) {
                  hasFiredOpen = true;
                  callbacks?.onopen?.();
                }
              } else if (payload.type === "serverMessage") {
                callbacks?.onmessage?.(payload.data);
              } else if (payload.type === "close") {
                clearPing();
                if (!isManualClose) callbacks?.onclose?.(payload);
              } else if (payload.type === "error") {
                const errObj = new Error(payload.error || "Live session server error");
                if (!isResolved) {
                  isResolved = true;
                  reject(errObj);
                }
                if (!isManualClose) callbacks?.onerror?.(errObj);
              }
            } catch {}
          };

          ws.onclose = (event) => {
            clearPing();
            if (!isManualClose) callbacks?.onclose?.(event);
          };

          ws.onerror = (err: any) => {
            clearPing();
            if (isManualClose) {
              if (!isResolved) {
                isResolved = true;
                resolve(liveSessionBridge);
              }
              return;
            }
            const msg =
              err && typeof err === "object" && "message" in err && err.message
                ? String(err.message)
                : "Live WebSocket connection interrupted";
            const normalizedErr = new Error(msg);
            if (!isResolved) {
              isResolved = true;
              reject(normalizedErr);
            }
            callbacks?.onerror?.(normalizedErr);
          };
        });
      },
    },
  };

  return cachedProxyClient;
}

export async function generateStudioImage(params: {
  prompt: string;
  mode?: "image" | "thumbnail";
  aspectRatio?: string;
  autoEnhance?: boolean;
  referenceImages?: Array<{ data: string; mimeType: string }>;
}): Promise<{
  ok: boolean;
  imageUrl?: string;
  enhancedPrompt?: string;
  error?: string;
}> {
  let finalPrompt = String(params.prompt || "").trim();
  if (!finalPrompt) {
    return { ok: false, error: "Please provide a prompt first." };
  }

  let enhancedPrompt: string | undefined;
  if (params.autoEnhance) {
    try {
      const client = getGeminiClient();
      const enhanceRes = await client.models.generateContent({
        model: GEMINI_MODELS.TEXT_FAST,
        contents: `Enhance this ${params.mode === "thumbnail" ? "YouTube thumbnail" : "image"} prompt into a vivid, crisp visual prompt under 80 words without explanations:\n\n${finalPrompt}`,
      });
      const candidate = String(enhanceRes.text || "").trim();
      if (candidate.length > 10) {
        enhancedPrompt = candidate;
        finalPrompt = candidate;
      }
    } catch {}
  }

  try {
    const resp = await apiFetch("/api/gemini/image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: finalPrompt,
        aspectRatio: params.aspectRatio || "1:1",
        referenceImages: params.referenceImages || [],
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.imageDataUrl) {
      return {
        ok: false,
        enhancedPrompt,
        error: data.error || `Image synthesis error (${resp.status})`,
      };
    }
    return {
      ok: true,
      imageUrl: data.imageDataUrl,
      enhancedPrompt,
    };
  } catch (err: any) {
    return {
      ok: false,
      enhancedPrompt,
      error: err?.message || "Image generation failed",
    };
  }
}
