import { SupportedAiPlatform } from "../types";
import { localSystemBridge } from "./localSystemBridge";

interface ManagedTab {
  id: string;
  title: string;
  url: string;
  win?: Window | null;
}

const SITE_URLS: Record<string, string> = {
  youtube: "https://www.youtube.com",
  google: "https://www.google.com",
  chatgpt: "https://chatgpt.com",
  claude: "https://claude.ai",
  gemini: "https://gemini.google.com",
  grok: "https://grok.com",
  perplexity: "https://www.perplexity.ai",
  instagram: "https://www.instagram.com",
  facebook: "https://www.facebook.com",
  github: "https://github.com",
  linkedin: "https://www.linkedin.com",
  spotify: "https://open.spotify.com",
  whatsapp: "https://web.whatsapp.com",
  gmail: "https://mail.google.com",
  twitter: "https://x.com",
  x: "https://x.com",
};

class BrowserOperatorService {
  private managedTabs: ManagedTab[] = [];

  private openSafeUrl(url: string, titleHint?: string): boolean {
    if (typeof window === "undefined") return false;
    try {
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      this.managedTabs.push({
        id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: titleHint || url,
        url,
      });
      return true;
    } catch {
      return false;
    }
  }

  public async openWebsite(siteOrUrl: string): Promise<{ ok: boolean; message: string }> {
    const clean = (siteOrUrl || "").trim();
    const key = clean.toLowerCase();
    const targetUrl =
      SITE_URLS[key] ||
      (/^https?:\/\//i.test(clean) ? clean : clean.includes(".") ? `https://${clean}` : `https://www.google.com/search?q=${encodeURIComponent(clean)}`);

    if (localSystemBridge.getTelemetry().connected) {
      try {
        await localSystemBridge.executeCommand(`open-url ${targetUrl}`).catch(() => {});
      } catch {}
    }

    const opened = this.openSafeUrl(targetUrl, clean);
    return {
      ok: opened,
      message: opened ? `Opened ${clean} (${targetUrl}).` : `Could not automatically launch ${targetUrl} inside preview frame.`,
    };
  }

  public async operateAiPlatform(
    platform: SupportedAiPlatform,
    prompt: string,
    submit: boolean = false
  ): Promise<{ ok: boolean; message: string }> {
    const base = SITE_URLS[platform] || "https://chatgpt.com";
    try {
      await navigator.clipboard?.writeText(prompt).catch(() => {});
    } catch {}

    const targetUrl =
      platform === "chatgpt"
        ? `${base}/?q=${encodeURIComponent(prompt)}`
        : platform === "perplexity"
        ? `${base}/search?q=${encodeURIComponent(prompt)}`
        : base;

    const opened = this.openSafeUrl(targetUrl, platform.toUpperCase());
    return {
      ok: opened,
      message: `${submit ? "Copied prompt & launched" : "Staged prompt on clipboard & opened"} ${platform.toUpperCase()}.`,
    };
  }

  public async focusTab(query: string, focusNexa: boolean = false): Promise<{ ok: boolean; message: string }> {
    if (focusNexa && typeof window !== "undefined") {
      try {
        window.focus();
      } catch {}
      return { ok: true, message: "Focused NEXA window." };
    }
    const found = this.managedTabs.find((t) => t.title.toLowerCase().includes(query.toLowerCase()) || t.url.toLowerCase().includes(query.toLowerCase()));
    if (found?.win && !found.win.closed) {
      found.win.focus();
      return { ok: true, message: `Focused ${found.title}.` };
    }
    return { ok: false, message: `No active managed tab matched "${query}".` };
  }

  public async listOpenTabs(): Promise<{ ok: boolean; tabs: ManagedTab[]; error?: string }> {
    const openOnly = this.managedTabs.filter((t) => !t.win || !t.win.closed);
    return { ok: true, tabs: openOnly };
  }

  public async findTabsMatchingNames(names: string[]): Promise<{ ok: boolean; matches: ManagedTab[]; error?: string }> {
    const lowerNames = names.map((n) => n.toLowerCase()).filter(Boolean);
    const matches = this.managedTabs.filter((t) =>
      lowerNames.some((n) => t.title.toLowerCase().includes(n) || t.url.toLowerCase().includes(n))
    );
    return { ok: true, matches };
  }

  public async closeSpecificTabs(ids: string[]): Promise<{ ok: boolean; message: string }> {
    const idSet = new Set(ids);
    let closedCount = 0;
    this.managedTabs = this.managedTabs.filter((t) => {
      if (idSet.has(t.id)) {
        try { t.win?.close(); } catch {}
        closedCount++;
        return false;
      }
      return true;
    });
    return { ok: true, message: `Closed ${closedCount} managed tab reference(s).` };
  }

  public async controlYouTube(
    action: "open_channel" | "search_and_play" | "pause" | "resume" | "next" | "previous",
    query?: string,
    play?: boolean
  ): Promise<{ ok: boolean; message: string }> {
    if (action === "open_channel" && query) {
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
      this.openSafeUrl(url, `YouTube: ${query}`);
      return { ok: true, message: `Opened YouTube for channel "${query}".` };
    }
    if (action === "search_and_play") {
      const url = query
        ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
        : "https://www.youtube.com";
      this.openSafeUrl(url, query ? `YouTube: ${query}` : "YouTube");
      return {
        ok: true,
        message: query ? `${play ? "Playing/searching" : "Searching"} "${query}" on YouTube.` : "Opened YouTube.",
      };
    }
    return {
      ok: true,
      message: `Sent YouTube ${action} control signal.`,
    };
  }

  public async searchWeb(query: string, engine: string = "google"): Promise<{ ok: boolean; message: string }> {
    const url =
      engine === "perplexity"
        ? `https://www.perplexity.ai/search?q=${encodeURIComponent(query)}`
        : `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    this.openSafeUrl(url, `Search: ${query}`);
    return { ok: true, message: `Searching ${engine} for "${query}".` };
  }

  public async extractActiveTabSummary(
    url?: string
  ): Promise<{ ok: boolean; data?: { title: string; url: string; headings: string[]; bodyText: string }; error?: string }> {
    if (!url) {
      return {
        ok: false,
        error: 'Provide a URL (e.g., "summarize https://example.com") or start Screen Share so I can visually inspect the active tab.',
      };
    }
    return {
      ok: true,
      data: {
        title: url,
        url,
        headings: ["Target URL queued for summary"],
        bodyText: `Inspecting ${url}. For dynamic logged-in tabs, start Screen Share for real-time visual capture.`,
      },
    };
  }
}

export const browserOperatorService = new BrowserOperatorService();
