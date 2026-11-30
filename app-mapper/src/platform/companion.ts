import type {
  CompanionCapabilities,
  CompanionStatus,
  DiscoveredUnit,
  FleetPeer,
  InjectResult,
  MtpListResult,
  PreflightCheckResult,
  RecoveryInfo,
  StreamerTelemetry,
} from "../types";

export const DEFAULT_COMPANION_URL = "http://127.0.0.1:47821";
const COMPANION_URL_KEY = "twm.companion_url_v1";

type RequestInitWithLna = RequestInit & {
  targetAddressSpace?: "loopback" | "local" | "public";
};

export function getSavedCompanionUrl(): string {
  try {
    return localStorage.getItem(COMPANION_URL_KEY) || DEFAULT_COMPANION_URL;
  } catch {
    return DEFAULT_COMPANION_URL;
  }
}

export function setSavedCompanionUrl(url: string): void {
  try {
    localStorage.setItem(COMPANION_URL_KEY, url.replace(/\/+$/, ""));
  } catch {
    // ignore
  }
}

/**
 * Cross-browser LNA granular permission check.
 * Never queries deprecated 'local-network-access' (which crashes older Chrome).
 */
export async function queryLnaPermissionSafe(
  permissionName: "loopback-network" | "local-network",
): Promise<"granted" | "prompt" | "denied" | "unknown"> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "unknown";
  }
  try {
    const status = await navigator.permissions.query({
      name: permissionName as unknown as PermissionName,
    });
    return status.state;
  } catch {
    return "unknown";
  }
}

function resolveAddressSpace(url: string): "loopback" | "local" | undefined {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]"
    ) {
      return "loopback";
    }
    if (
      host.endsWith(".local") ||
      /^192\.168\./.test(host) ||
      /^10\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return "local";
    }
  } catch {
    // ignore
  }
  return undefined;
}

async function companionFetch<T>(
  baseUrl: string,
  path: string,
  options: RequestInit = {},
  timeoutMs = 10_000,
): Promise<T> {
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;
  const space = resolveAddressSpace(url);
  const init: RequestInitWithLna = {
    ...options,
    mode: "cors",
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  };
  if (space) {
    init.targetAddressSpace = space;
  }

  const req = new Request(url, init);
  const resp = await fetch(req);
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(text || `Companion HTTP ${resp.status}`);
  }
  return text ? (JSON.parse(text) as T) : ({} as T);
}

export class CompanionClient {
  private baseUrl: string;
  private telemetrySocket: WebSocket | null = null;

  constructor(baseUrl = getSavedCompanionUrl()) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, "");
    setSavedCompanionUrl(this.baseUrl);
  }

  async checkStatus(fromUserGesture = false): Promise<CompanionStatus> {
    const space = resolveAddressSpace(this.baseUrl) ?? "loopback";
    const lnaPermission = await queryLnaPermissionSafe(
      space === "loopback" ? "loopback-network" : "local-network",
    );

    if (lnaPermission === "denied") {
      return {
        state: "permission_denied",
        baseUrl: this.baseUrl,
        lnaPermission,
        lastError:
          "Izin Local/Loopback Network diblokir browser. Aktifkan di Site Settings browser lalu coba lagi.",
      };
    }

    if (lnaPermission === "prompt" && !fromUserGesture) {
      return {
        state: "permission_prompt",
        baseUrl: this.baseUrl,
        lnaPermission,
        lastError: "Klik Hubungkan Companion untuk memberi izin akses jaringan lokal.",
      };
    }

    const everConnected = (() => {
      try {
        return localStorage.getItem("twm.companion_ever_connected") === "1";
      } catch {
        return false;
      }
    })();

    if (!fromUserGesture && !(lnaPermission === "granted" && everConnected)) {
      return {
        state: "disconnected",
        baseUrl: this.baseUrl,
        lnaPermission,
      };
    }

    try {
      const capabilities = await companionFetch<CompanionCapabilities>(
        this.baseUrl,
        "/health",
        { method: "GET" },
        2_500,
      );
      try {
        localStorage.setItem("twm.companion_ever_connected", "1");
      } catch {
        // ignore
      }
      return {
        state: "connected",
        baseUrl: this.baseUrl,
        lnaPermission: "granted",
        capabilities,
      };
    } catch (err) {
      return {
        state: "disconnected",
        baseUrl: this.baseUrl,
        lnaPermission,
        lastError:
          err instanceof Error
            ? err.message
            : "Local Companion Agent belum berjalan di perangkat ini.",
      };
    }
  }

  // --- USB MTP ---
  detectMtpDevice(): Promise<{ success: boolean; deviceName?: string; error?: string }> {
    return companionFetch(this.baseUrl, "/api/mtp/detect", { method: "POST" });
  }

  listMtpFolders(path: string): Promise<MtpListResult> {
    return companionFetch(this.baseUrl, "/api/mtp/folders", {
      method: "POST",
      body: JSON.stringify({ path }),
    });
  }

  preflightMtp(targetParentPath: string): Promise<PreflightCheckResult> {
    return companionFetch(this.baseUrl, "/api/mtp/preflight", {
      method: "POST",
      body: JSON.stringify({ targetParentPath }),
    });
  }

  injectMtpKmz(payload: {
    targetParentPath: string;
    targetFolderName: string;
    kmzBytes: number[];
    coverImageBytes?: number[] | null;
    dryRun?: boolean;
  }): Promise<InjectResult> {
    return companionFetch(
      this.baseUrl,
      "/api/mtp/inject",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      60_000,
    );
  }

  pullMtpKmz(
    targetParentPath: string,
    targetFolderName: string,
  ): Promise<{ success: boolean; buffer?: number[]; error?: string }> {
    return companionFetch(this.baseUrl, "/api/mtp/pull", {
      method: "POST",
      body: JSON.stringify({ targetParentPath, targetFolderName }),
    });
  }

  checkMtpRecovery(): Promise<RecoveryInfo> {
    return companionFetch(this.baseUrl, "/api/mtp/recovery", { method: "GET" });
  }

  executeMtpRecovery(
    transactionId: string,
  ): Promise<{ success: boolean; message: string; error?: string }> {
    return companionFetch(this.baseUrl, "/api/mtp/recover", {
      method: "POST",
      body: JSON.stringify({ transactionId }),
    });
  }

  cancelMtpInjection(): Promise<void> {
    return companionFetch(this.baseUrl, "/api/mtp/cancel", { method: "POST" });
  }

  // --- FleetSync LAN ---
  fleetsyncStartScan(): Promise<FleetPeer[]> {
    return companionFetch(this.baseUrl, "/api/fleetsync/scan/start", { method: "POST" });
  }

  fleetsyncStopScan(): Promise<void> {
    return companionFetch(this.baseUrl, "/api/fleetsync/scan/stop", { method: "POST" });
  }

  fleetsyncGetPeers(): Promise<FleetPeer[]> {
    return companionFetch(this.baseUrl, "/api/fleetsync/peers", { method: "GET" });
  }

  fleetsyncGetDeviceName(): Promise<{ name: string }> {
    return companionFetch(this.baseUrl, "/api/fleetsync/device-name", { method: "GET" });
  }

  fleetsyncSetDeviceName(name: string): Promise<{ name: string }> {
    return companionFetch(this.baseUrl, "/api/fleetsync/device-name", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  }

  fleetsyncSendMission(params: {
    peerIp: string;
    peerPort: number;
    filename: string;
    bytes: number[];
  }): Promise<{ message: string }> {
    return companionFetch(
      this.baseUrl,
      "/api/fleetsync/send",
      {
        method: "POST",
        body: JSON.stringify(params),
      },
      30_000,
    );
  }

  // --- Streamer / GCS ---
  streamerDiscover(): Promise<DiscoveredUnit[]> {
    return companionFetch(this.baseUrl, "/api/streamer/discover", { method: "GET" }, 6_000);
  }

  streamerStatus(
    host: string,
    port: number,
    user?: string,
    pass?: string,
  ): Promise<Record<string, unknown>> {
    return companionFetch(this.baseUrl, "/api/streamer/status", {
      method: "POST",
      body: JSON.stringify({ host, port, user, pass }),
    });
  }

  openStreamerTelemetry(
    host: string,
    port: number,
    viaCompanion: boolean,
    onMessage: (t: StreamerTelemetry) => void,
    onError: (msg: string) => void,
  ): () => void {
    this.closeTelemetry();
    const wsBase = viaCompanion
      ? this.baseUrl.replace(/^http/, "ws") +
        `/api/streamer/telemetry?host=${encodeURIComponent(host)}&port=${port}`
      : `ws://${host}:${port}/ws/telemetry`;

    try {
      const ws = new WebSocket(wsBase);
      this.telemetrySocket = ws;
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as StreamerTelemetry;
          onMessage(parsed);
        } catch {
          // ignore malformed frames
        }
      };
      ws.onerror = () => {
        onError("Koneksi WebSocket telemetri terputus atau ditolak.");
      };
      return () => {
        if (this.telemetrySocket === ws) {
          ws.close();
          this.telemetrySocket = null;
        }
      };
    } catch (err) {
      onError(err instanceof Error ? err.message : "Gagal membuka WebSocket telemetri.");
      return () => {};
    }
  }

  closeTelemetry(): void {
    if (this.telemetrySocket) {
      this.telemetrySocket.close();
      this.telemetrySocket = null;
    }
  }

  getBridgeVideoUrl(host: string, port: number, codec: string): string {
    return `${this.baseUrl}/api/streamer/video.mp4?host=${encodeURIComponent(host)}&port=${port}&codec=${encodeURIComponent(codec)}`;
  }
}

export const companionClient = new CompanionClient();
