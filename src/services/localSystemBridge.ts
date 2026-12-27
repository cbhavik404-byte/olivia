/**
 * localSystemBridge.ts
 * Local System Automation Bridge for NEXA / JARVIS.
 *
 * Supports dual-transport live connection to the user's PC:
 * 1. Zero-Dependency HTTP Desktop Agent (http://127.0.0.1:9099) — auto-discovered automatically
 * 2. Legacy WebSocket Daemon (ws://localhost:9099)
 * 3. Web File System Access API (mounted project folders)
 * 4. Honest Offline Notice & Simulation Preview when Desktop Agent is not running
 */

import {
  CRS_GUIDE_FILENAME,
  CRS_WIN_BAT_FILENAME,
  CRS_WORKFLOW_FILENAME,
  CRS_INFO_FILENAME,
  getFreeAndroidGuideText,
  getWindowsCrsBuilderBat,
  getGitHubWorkflowYml,
} from "../utils/crsTemplates";
import { apiFetch } from "./accessService";

export interface SystemTelemetry {
  os: string;
  platform: string;
  arch: string;
  hostname: string;
  uptimeSeconds: number;
  cpuModel: string;
  cpuCores: number;
  cpuUsagePercent: number;
  memoryTotalGB: number;
  memoryUsedGB: number;
  memoryFreeGB: number;
  memoryPercent: number;
  diskFreeGB: number;
  diskTotalGB: number;
  activeProcesses: ProcessInfo[];
  connected: boolean;
  daemonVersion?: string;
  lastPing: number;
  batteryPercent?: number;
  isCharging?: boolean;
  uptimeFormatted?: string;
  networkInterfaces?: string[];
  topProcesses?: ProcessInfo[];
}

export interface ProcessInfo {
  pid: number;
  name: string;
  cpu: number;
  memory: number; // MB
  status: "running" | "sleeping" | "idle";
}

export interface CliCommandResult {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timestamp: number;
  isSimulated: boolean;
}

export interface LocalBridgeConfig {
  wsUrl: string;
  httpUrl: string;
  authToken?: string;
  autoConnect: boolean;
  workdir: string;
}

export interface FileEntryItem {
  name: string;
  path: string;
  isDirectory: boolean;
  sizeBytes?: number;
  lastModified?: number;
}

export interface DesktopActionResponse {
  ok: boolean;
  message?: string;
  offline?: boolean;
  imageBase64?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  path?: string;
  items?: FileEntryItem[];
  matches?: FileEntryItem[];
  content?: string;
  text?: string;
  command?: string;
  exitCode?: number;
  stdout?: string;
  stderr?: string;
}

type BridgeListener = (telemetry: SystemTelemetry) => void;
type LogListener = (log: { type: "info" | "success" | "warn" | "error" | "cli"; message: string; timestamp: number }) => void;

class LocalSystemBridgeService {
  private config: LocalBridgeConfig = {
    wsUrl: "ws://localhost:9099",
    httpUrl: "http://127.0.0.1:9099",
    autoConnect: true,
    workdir: "/workspace/project",
  };

  private socket: WebSocket | null = null;
  private isWsConnected = false;
  private isHttpConnected = false;
  private activeHttpBase = "http://127.0.0.1:9099";
  private isSimulatedMode = true;
  private telemetryListeners: Set<BridgeListener> = new Set();
  private logListeners: Set<LogListener> = new Set();
  private pendingRequests: Map<string, { resolve: (val: any) => void; reject: (err: any) => void; timer: any }> = new Map();
  private localFileSystemHandle: any = null;
  private isProbingHttp = false;

  private currentTelemetry: SystemTelemetry = {
    os: "Detecting...",
    platform: typeof navigator !== "undefined" ? navigator.platform : "Unknown",
    arch: "x64",
    hostname: "local-pc (agent offline)",
    uptimeSeconds: 0,
    cpuModel: "Waiting for Desktop Agent",
    cpuCores: typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4,
    cpuUsagePercent: 0,
    memoryTotalGB: 0,
    memoryUsedGB: 0,
    memoryFreeGB: 0,
    memoryPercent: 0,
    diskFreeGB: 0,
    diskTotalGB: 0,
    activeProcesses: [],
    connected: false,
    daemonVersion: "offline",
    lastPing: Date.now(),
  };

  constructor() {
    this.config.autoConnect = false;
    this.detectClientPlatform();
    if (typeof window !== "undefined") {
      this.startHeartbeatLoop();
    }
  }

  private detectClientPlatform() {
    if (typeof navigator === "undefined") return;
    const ua = navigator.userAgent;
    let osName = "Linux / POSIX";
    if (ua.includes("Win")) osName = "Windows 10 / 11";
    else if (ua.includes("Mac")) osName = "macOS";
    else if (ua.includes("Android")) osName = "Android OS";
    else if (ua.includes("Linux")) osName = "Linux";

    this.currentTelemetry.os = osName;
    this.currentTelemetry.platform = navigator.platform;
  }

  public getClientOsFamily(): "windows" | "mac" | "linux" {
    if (typeof navigator === "undefined") return "windows";
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes("mac")) return "mac";
    if (ua.includes("linux") && !ua.includes("android")) return "linux";
    return "windows";
  }

  private startHeartbeatLoop() {
    if (typeof window === "undefined") return;
    setInterval(() => {
      if (this.isWsConnected) {
        this.sendWsMessage({ type: "ping" }).catch(() => {});
      } else if (this.isHttpConnected) {
        this.fetchHttpTelemetry().catch(() => {});
      } else if (this.config.autoConnect) {
        this.probeHttpAgent().catch(() => {});
      }
    }, 3500);
  }

  private async fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs: number = 2200): Promise<globalThis.Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        ...options,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Silently probes local Desktop Agent on 127.0.0.1:9099 / localhost:9099.
   */
  public async probeHttpAgent(): Promise<boolean> {
    if (this.isProbingHttp || typeof window === "undefined") return this.isHttpConnected;
    this.isProbingHttp = true;

    const candidates = ["http://127.0.0.1:9099", "http://localhost:9099"];
    try {
      for (const base of candidates) {
        try {
          const resp = await this.fetchWithTimeout(`${base}/api/health`, { method: "GET" }, 1200);
          if (resp.ok) {
            const data = await resp.json();
            if (data?.ok) {
              const wasOffline = !this.isHttpConnected;
              this.activeHttpBase = base;
              this.config.httpUrl = base;
              this.isHttpConnected = true;
              this.isSimulatedMode = false;
              this.currentTelemetry.connected = true;
              this.currentTelemetry.daemonVersion = data.version || "2.0.0";
              if (data.hostname) this.currentTelemetry.hostname = data.hostname;
              if (wasOffline) {
                this.log("success", `Connected to NEXA Desktop Agent on ${base} (${data.hostname || "PC"})`);
              }
              await this.fetchHttpTelemetry();
              return true;
            }
          }
        } catch {
          // Try next candidate quietly
        }
      }
      if (this.isHttpConnected) {
        this.isHttpConnected = false;
        this.isSimulatedMode = !this.isWsConnected;
        this.currentTelemetry.connected = this.isWsConnected;
        this.notifyTelemetry();
      }
      return false;
    } finally {
      this.isProbingHttp = false;
    }
  }

  public async fetchHttpTelemetry(): Promise<void> {
    try {
      const resp = await this.fetchWithTimeout(`${this.activeHttpBase}/api/telemetry`, { method: "GET" }, 2500);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      this.currentTelemetry = {
        ...this.currentTelemetry,
        ...data,
        connected: true,
        lastPing: Date.now(),
      };
      this.isHttpConnected = true;
      this.isSimulatedMode = false;
      this.notifyTelemetry();
    } catch {
      this.isHttpConnected = false;
      this.isSimulatedMode = !this.isWsConnected;
      this.currentTelemetry.connected = this.isWsConnected;
      this.notifyTelemetry();
    }
  }

  /**
   * Connect manually (checks HTTP Desktop Agent first, then optional WebSocket daemon).
   */
  public async connect(url: string = this.config.wsUrl): Promise<boolean> {
    this.config.wsUrl = url;
    this.log("info", `Checking for NEXA Desktop Agent...`);

    const httpOk = await this.probeHttpAgent();
    if (httpOk) {
      return true;
    }

    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(url);

        const timeout = setTimeout(() => {
          if (!this.isWsConnected) {
            try { ws.close(); } catch (_) {}
            this.isSimulatedMode = true;
            this.currentTelemetry.connected = false;
            this.log("warn", `Desktop Agent not running yet. Download & double-click Start_Nexa_JARVIS to connect.`);
            this.notifyTelemetry();
            resolve(false);
          }
        }, 1800);

        ws.onopen = () => {
          clearTimeout(timeout);
          this.socket = ws;
          this.isWsConnected = true;
          this.isSimulatedMode = false;
          this.currentTelemetry.connected = true;
          this.log("success", `Connected to Native OS Daemon on ${url}`);
          this.notifyTelemetry();
          resolve(true);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            this.handleDaemonMessage(data);
          } catch (e) {
            console.error("[LocalBridge] Bad message format:", e);
          }
        };

        ws.onerror = () => {
          clearTimeout(timeout);
          this.isWsConnected = false;
          this.isSimulatedMode = !this.isHttpConnected;
          this.currentTelemetry.connected = this.isHttpConnected;
          this.notifyTelemetry();
          resolve(this.isHttpConnected);
        };

        ws.onclose = () => {
          this.isWsConnected = false;
          this.socket = null;
          this.isSimulatedMode = !this.isHttpConnected;
          this.currentTelemetry.connected = this.isHttpConnected;
          this.notifyTelemetry();
        };
      } catch {
        this.isSimulatedMode = !this.isHttpConnected;
        this.currentTelemetry.connected = this.isHttpConnected;
        resolve(this.isHttpConnected);
      }
    });
  }

  public disconnect() {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.isWsConnected = false;
    this.isHttpConnected = false;
    this.isSimulatedMode = true;
    this.currentTelemetry.connected = false;
    this.log("info", "Local System Bridge disconnected.");
    this.notifyTelemetry();
  }

  public isLiveDaemonConnected(): boolean {
    return this.isHttpConnected || this.isWsConnected;
  }

  public isSimulated(): boolean {
    return !this.isLiveDaemonConnected();
  }

  private handleDaemonMessage(msg: any) {
    if (msg.type === "telemetry" && msg.data) {
      this.currentTelemetry = {
        ...this.currentTelemetry,
        ...msg.data,
        connected: true,
        lastPing: Date.now(),
      };
      this.notifyTelemetry();
    } else if (msg.requestId && this.pendingRequests.has(msg.requestId)) {
      const p = this.pendingRequests.get(msg.requestId)!;
      clearTimeout(p.timer);
      this.pendingRequests.delete(msg.requestId);
      if (msg.error) {
        p.reject(new Error(msg.error));
      } else {
        p.resolve(msg.data);
      }
    }
  }

  private sendWsMessage(payload: any): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
        return reject(new Error("Socket not open"));
      }
      const requestId = `req_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const message = { ...payload, requestId };

      const timer = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error("Local daemon request timeout"));
      }, 10000);

      this.pendingRequests.set(requestId, { resolve, reject, timer });
      this.socket.send(JSON.stringify(message));
    });
  }

  /**
   * Unified JARVIS Desktop Action Dispatcher over HTTP REST (port 9099).
   */
  public async sendDesktopAction(
    action: string,
    params: Record<string, any> = {},
    timeoutMs: number = 15000
  ): Promise<DesktopActionResponse> {
    if (!this.isHttpConnected) {
      await this.probeHttpAgent();
    }

    if (!this.isHttpConnected) {
      return {
        ok: false,
        offline: true,
        message:
          "Your PC Desktop Agent isn't running yet. Download & double-click Start_Nexa_JARVIS.bat (100% free, zero coding) to give me live desktop control!",
      };
    }

    try {
      const resp = await this.fetchWithTimeout(
        `${this.activeHttpBase}/api/action`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, params }),
        },
        timeoutMs
      );
      const data = await resp.json();
      return data as DesktopActionResponse;
    } catch (err: any) {
      this.isHttpConnected = false;
      this.currentTelemetry.connected = this.isWsConnected;
      this.notifyTelemetry();
      return {
        ok: false,
        offline: true,
        message: `Lost connection to Desktop Agent (${err?.message || "timeout"}). Make sure the Nexa JARVIS window is still open on your PC.`,
      };
    }
  }

  // =========================================================================
  // HIGH-LEVEL JARVIS DESKTOP CONTROLS
  // =========================================================================

  public async controlVolume(subAction: "up" | "down" | "mute" | "unmute" | "set", level?: number): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("volume", { subAction, level });
  }

  public async controlMedia(subAction: "play_pause" | "next" | "prev"): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("media", { subAction });
  }

  public async controlWindow(subAction: "minimize_all" | "undo_minimize" | "alt_tab" | "close_active"): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("window", { subAction });
  }

  public async lockScreen(): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("power", { subAction: "lock" });
  }

  public async captureDesktopScreenshot(): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("screenshot", {}, 15000);
  }

  public async openFolderOrPath(targetPath: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("open_path", { path: targetPath });
  }

  public async listDirectory(targetPath: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("list_dir", { path: targetPath });
  }

  public async createFolder(folderPath: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("create_folder", { path: folderPath });
  }

  public async searchFiles(query: string, root: string = "home"): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("search_files", { query, root }, 20000);
  }

  public async readLocalFile(filePath: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("read_file", { path: filePath });
  }

  public async writePathFile(filePath: string, content: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("write_file", { path: filePath, content });
  }

  public async openUrlOnDesktop(url: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("open_url", { url });
  }

  public async typeOnDesktop(text: string, pressEnter: boolean = false): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("type_text", { text, pressEnter });
  }

  public async pressHotkey(keys: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("hotkey", { keys });
  }

  public async getDesktopClipboard(): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("clipboard_get", {});
  }

  public async setDesktopClipboard(text: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("clipboard_set", { text });
  }

  public async writeBinaryFile(filePath: string, base64: string): Promise<DesktopActionResponse> {
    return this.sendDesktopAction("write_binary_file", { path: filePath, base64 }, 60000);
  }

  public async saveCrsBuildsToWindowsDesktop(): Promise<{ ok: boolean; message: string; savedFiles?: string[] }> {
    const connected = this.isLiveDaemonConnected() || (await this.probeHttpAgent());
    if (!connected) {
      return {
        ok: false,
        message: "PC Desktop Agent is offline. Start Start_Nexa_JARVIS.bat on Windows first, or click 'Download CRS Folder (.zip)' below.",
      };
    }

    const arrayBufferToBase64 = (buf: ArrayBuffer): string => {
      const bytes = new Uint8Array(buf);
      const chunk = 0x8000;
      let binary = "";
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    };

    try {
      await this.createFolder("desktop/CRS");

      const binaryTargets = [
        { url: "/api/crs/download/apk", dest: "desktop/CRS/nexa-ai-assistant.apk", name: "nexa-ai-assistant.apk" },
        { url: "/api/crs/download/aab", dest: "desktop/CRS/nexa-ai-assistant.aab", name: "nexa-ai-assistant.aab" },
      ];

      const savedFiles: string[] = [];
      const savedBinaries: string[] = [];

      for (const item of binaryTargets) {
        try {
          const res = await apiFetch(item.url, { cache: "no-store" });
          if (!res.ok) continue;
          const buf = await res.arrayBuffer();
          const bytes = new Uint8Array(buf);
          // APK & AAB are standard ZIP containers and must begin with 'PK' (0x50 0x4B)
          if (bytes.length < 1000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
            continue;
          }
          const b64 = arrayBufferToBase64(buf);
          const writeRes = await this.writeBinaryFile(item.dest, b64);
          if (writeRes.ok) {
            savedFiles.push(item.dest);
            savedBinaries.push(item.name);
          }
        } catch {
          // Skip unavailable binary
        }
      }

      const textTargets = [
        {
          url: `/api/crs/download/file/${CRS_INFO_FILENAME}`,
          dest: `desktop/CRS/${CRS_INFO_FILENAME}`,
          fallback: () => `NEXA AI Vision Assistant CRS Release Folder\nPackage ID: com.remix.nexa.ai\nVersion: 2.0.0 (Build 2)\n`,
        },
        {
          url: `/api/crs/download/file/${CRS_GUIDE_FILENAME}`,
          dest: `desktop/CRS/${CRS_GUIDE_FILENAME}`,
          fallback: getFreeAndroidGuideText,
        },
        {
          url: `/api/crs/download/file/${CRS_WIN_BAT_FILENAME}`,
          dest: `desktop/CRS/${CRS_WIN_BAT_FILENAME}`,
          fallback: getWindowsCrsBuilderBat,
        },
        {
          url: `/api/crs/download/file/${CRS_WORKFLOW_FILENAME}`,
          dest: `desktop/CRS/${CRS_WORKFLOW_FILENAME}`,
          fallback: getGitHubWorkflowYml,
        },
      ];

      for (const item of textTargets) {
        let content = "";
        try {
          const res = await apiFetch(item.url, { cache: "no-store" });
          if (res.ok) {
            const text = await res.text();
            const trimmed = text.trimStart().toLowerCase();
            if (text && !trimmed.startsWith("<!doctype") && !trimmed.startsWith("<html")) {
              content = text;
            }
          }
        } catch {
          // Use fallback below
        }
        if (!content) {
          content = item.fallback();
        }
        const writeRes = await this.writePathFile(item.dest, content);
        if (writeRes.ok) {
          savedFiles.push(item.dest);
        }
      }

      if (savedFiles.length === 0) {
        return { ok: false, message: "Could not write CRS files to Windows Desktop\\CRS." };
      }

      await this.openFolderOrPath("desktop/CRS");
      if (savedBinaries.length > 0) {
        return {
          ok: true,
          savedFiles,
          message: `Saved ${savedBinaries.join(" & ")} + release tools (${savedFiles.length} files) into Desktop\\CRS and opened the folder!`,
        };
      }
      return {
        ok: true,
        savedFiles,
        message: `Saved the CRS builder kit (${savedFiles.length} files, including free GitHub Actions & Windows 1-click builder) into Desktop\\CRS. Open HOW_TO_GET_APK_AND_AAB_FREE.txt inside that folder to compile the signed APK & AAB for free!`,
      };
    } catch (err: any) {
      return {
        ok: false,
        message: err?.message || "Failed to save CRS builds to Windows Desktop.",
      };
    }
  }

  /**
   * 1. Terminal / CLI Execution
   */
  public async executeCommand(command: string): Promise<CliCommandResult> {
    const startTime = Date.now();
    this.log("cli", `$ ${command}`);

    if (this.isHttpConnected) {
      const res = await this.sendDesktopAction("execute_cli", { command }, 20000);
      const duration = Date.now() - startTime;
      if (!res.offline) {
        return {
          command,
          exitCode: res.exitCode ?? (res.ok ? 0 : 1),
          stdout: res.stdout || "",
          stderr: res.stderr || (!res.ok ? res.message || "" : ""),
          durationMs: duration,
          timestamp: Date.now(),
          isSimulated: false,
        };
      }
    }

    if (this.isWsConnected && this.socket) {
      try {
        const res = await this.sendWsMessage({ type: "execute_cli", command });
        const duration = Date.now() - startTime;
        this.log("info", `[LIVE DAEMON: ${duration}ms, exit ${res.exitCode || 0}]`);
        return {
          command,
          exitCode: res.exitCode || 0,
          stdout: res.stdout || "",
          stderr: res.stderr || "",
          durationMs: duration,
          timestamp: Date.now(),
          isSimulated: false,
        };
      } catch (err: any) {
        this.log("error", `Command failed on live daemon: ${err.message}`);
      }
    }

    return this.simulateCliExecution(command, startTime);
  }

  private simulateCliExecution(command: string, startTime: number): Promise<CliCommandResult> {
    return new Promise((resolve) => {
      setTimeout(() => {
        const cmd = command.trim();
        const stdout = `[PC AGENT OFFLINE] Preview only for '${cmd}'. Download & start the Free JARVIS PC Agent to execute real commands on your computer.`;
        const duration = Date.now() - startTime;
        this.log("warn", `[OFFLINE PREVIEW: ${duration}ms]`);
        resolve({
          command,
          exitCode: 0,
          stdout,
          stderr: "",
          durationMs: duration,
          timestamp: Date.now(),
          isSimulated: true,
        });
      }, 200);
    });
  }

  /**
   * 2. Local Application Control & Task Management
   */
  public async launchLocalApp(appName: string, args: string[] = []): Promise<string> {
    const target = appName.toLowerCase().trim();
    this.log("info", `Requesting OS process launch for: ${appName}`);

    if (this.isHttpConnected || (await this.probeHttpAgent())) {
      const res = await this.sendDesktopAction("launch_app", { appName, args });
      if (!res.offline) {
        return res.message || `Launched ${appName} on your PC.`;
      }
    }

    if (this.isWsConnected && this.socket) {
      try {
        const res = await this.sendWsMessage({ type: "launch_app", appName: target, args });
        return res.message || `Launched ${appName} on your PC.`;
      } catch (err: any) {
        console.warn("Daemon launch app err:", err);
      }
    }

    const triggerLink = (href: string) => {
      if (typeof document === "undefined") return;
      const a = document.createElement("a");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    };

    if (target === "vscode" || target === "code" || target === "vs code") {
      triggerLink("vscode://");
      return "Dispatched vscode:// protocol handler (PC Desktop Agent is offline).";
    }
    if (target === "spotify") {
      triggerLink("spotify://");
      return "Dispatched spotify:// protocol handler (PC Desktop Agent is offline).";
    }
    if (target === "chrome" || target === "browser") {
      triggerLink("https://www.google.com");
      return "Opened a browser tab.";
    }

    return `PC Desktop Agent is offline. Start the Free JARVIS Desktop Agent on your PC so I can launch ${appName} for you.`;
  }

  public async killProcess(nameOrPid: string | number): Promise<string> {
    this.log("warn", `Requesting process termination: ${nameOrPid}`);

    if (this.isHttpConnected) {
      const res = await this.sendDesktopAction("kill_process", { target: nameOrPid });
      if (!res.offline) {
        await this.fetchHttpTelemetry();
        return res.message || `Closed process ${nameOrPid}.`;
      }
    }

    if (this.isWsConnected && this.socket) {
      try {
        const res = await this.sendWsMessage({ type: "kill_process", target: nameOrPid });
        return res?.message || `Terminated OS process ${nameOrPid}.`;
      } catch (_) {}
    }

    return `PC Desktop Agent is offline — no OS process was terminated for ${nameOrPid}.`;
  }

  /**
   * 3. Local File System Management (Native Web File System Access API)
   */
  public async pickLocalWorkspaceDirectory(): Promise<{ success: boolean; dirName: string; files: FileEntryItem[] }> {
    if (typeof window === "undefined" || !("showDirectoryPicker" in window)) {
      return {
        success: false,
        dirName: "Web File System API not supported in this browser",
        files: [],
      };
    }

    try {
      const dirHandle = await (window as any).showDirectoryPicker({
        mode: "readwrite",
      });
      this.localFileSystemHandle = dirHandle;
      this.config.workdir = `/${dirHandle.name}`;

      const files: FileEntryItem[] = [];
      for await (const entry of dirHandle.values()) {
        files.push({
          name: entry.name,
          path: `/${dirHandle.name}/${entry.name}`,
          isDirectory: entry.kind === "directory",
        });
      }

      this.log("success", `Mounted local folder: ${dirHandle.name} (${files.length} items discovered).`);
      return {
        success: true,
        dirName: dirHandle.name,
        files,
      };
    } catch (err: any) {
      if (err.name === "AbortError") {
        this.log("info", "Directory selection cancelled by user.");
      } else {
        this.log("error", `File system access error: ${err.message}`);
      }
      return { success: false, dirName: "", files: [] };
    }
  }

  public async writeLocalFile(fileName: string, content: string): Promise<string> {
    this.log("info", `Writing file "${fileName}" (${content.length} chars)...`);

    if (this.isHttpConnected) {
      const targetPath = fileName.includes("/") || fileName.includes("\\") ? fileName : `Desktop/${fileName}`;
      const res = await this.writePathFile(targetPath, content);
      if (res.ok) {
        return res.message || `Saved "${fileName}" directly to your PC Desktop.`;
      }
    }

    if (this.localFileSystemHandle) {
      try {
        const fileHandle = await this.localFileSystemHandle.getFileHandle(fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(content);
        await writable.close();
        this.log("success", `Directly wrote "${fileName}" to mounted local directory.`);
        return `Successfully saved "${fileName}" to your local directory.`;
      } catch (err: any) {
        console.warn("Direct FS write error, falling back to download:", err);
      }
    }

    if (typeof window !== "undefined") {
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    return `Saved and downloaded "${fileName}" to your local filesystem.`;
  }

  public getPythonDaemonScript(): string {
    return `#!/usr/bin/env python3
"""
NEXA / JARVIS Local System Bridge Daemon
Run on http://127.0.0.1:9099 to give NEXA full local OS control!
(Prefer downloading the full 1-Click ZIP package from the '1-Click PC Installer' tab!)
"""
import asyncio, json, os, platform, psutil, subprocess, sys
import websockets

PORT = 9099
HOST = "0.0.0.0"

def get_system_telemetry():
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    return {
        "os": f"{platform.system()} {platform.release()}",
        "platform": platform.platform(),
        "arch": platform.machine(),
        "hostname": platform.node(),
        "cpuModel": platform.processor() or "Multi-Core CPU",
        "cpuCores": psutil.cpu_count(logical=True),
        "cpuUsagePercent": psutil.cpu_percent(interval=None),
        "memoryTotalGB": round(mem.total / (1024**3), 1),
        "memoryUsedGB": round(mem.used / (1024**3), 1),
        "memoryFreeGB": round(mem.available / (1024**3), 1),
        "memoryPercent": mem.percent,
        "diskTotalGB": round(disk.total / (1024**3), 1),
        "diskFreeGB": round(disk.free / (1024**3), 1),
        "activeProcesses": [],
        "daemonVersion": "1.4.0-ws-python"
    }

async def handle_client(websocket):
    await websocket.send(json.dumps({"type": "telemetry", "data": get_system_telemetry()}))
    async for message in websocket:
        req = json.loads(message)
        if req.get("type") == "ping":
            await websocket.send(json.dumps({"type": "telemetry", "data": get_system_telemetry()}))

async def main():
    async with websockets.serve(handle_client, HOST, PORT):
        await asyncio.Future()

if __name__ == "__main__":
    asyncio.run(main())
`;
  }

  public subscribeTelemetry(listener: BridgeListener): () => void {
    this.telemetryListeners.add(listener);
    listener(this.currentTelemetry);
    return () => this.telemetryListeners.delete(listener);
  }

  private notifyTelemetry() {
    for (const listener of this.telemetryListeners) {
      listener(this.currentTelemetry);
    }
  }

  public subscribeLogs(listener: LogListener): () => void {
    this.logListeners.add(listener);
    return () => this.logListeners.delete(listener);
  }

  private log(type: "info" | "success" | "warn" | "error" | "cli", message: string) {
    const entry = { type, message, timestamp: Date.now() };
    for (const listener of this.logListeners) {
      listener(entry);
    }
  }

  public getTelemetry(): SystemTelemetry {
    return this.currentTelemetry;
  }

  public getConfig(): LocalBridgeConfig {
    return this.config;
  }
}

export const localSystemBridge = new LocalSystemBridgeService();
