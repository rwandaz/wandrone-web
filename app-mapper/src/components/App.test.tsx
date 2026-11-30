import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { AppProvider } from "../store/AppContext";

// Leaflet relies on real layout/canvas APIs unavailable in jsdom, so isolate MapView in jsdom unit tests
// while keeping HeaderBar, Sidebar tabs, MetricsBar, Modals, AppContext & worker fallback real.
vi.mock("./MapView", () => ({
  MapView: () => <div data-testid="map-view-stub">Leaflet Map Stage</div>,
}));

function installJsdomPolyfills() {
  if (typeof HTMLDialogElement !== "undefined") {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute("open", "");
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function () {
        this.removeAttribute("open");
        this.dispatchEvent(new Event("close"));
      };
    }
  }
}

describe("TW Mapper Web UI Shell & Modals", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeAll(() => {
    installJsdomPolyfills();
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
    }
    container?.remove();
    root = null;
    container = null;
    localStorage.clear();
  });

  it("renders Dark Aero workspace shell, HeaderBar, 5 sidebar tabs, and MetricsBar", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <AppProvider>
          <App />
        </AppProvider>,
      );
    });

    expect(container.textContent).toContain("v3.0");
    expect(container.textContent).toContain("Baru");
    expect(container.textContent).toContain("Buka");
    expect(container.textContent).toContain("Simpan");
    expect(container.textContent).toContain("Fitur");
    expect(container.textContent).toContain("Injeksi KMZ");
    expect(container.querySelector('[data-testid="map-view-stub"]')).not.toBeNull();
    expect(document.documentElement.dataset.theme).toBe("dark");

    // Verify Mobile 5 base sidebar tabs exist and switch cleanly via ARIA role="tab"
    const navButtons = Array.from(container.querySelectorAll('aside nav button[role="tab"]'));
    expect(navButtons.map((b) => b.textContent)).toEqual([
      "Kamera",
      "Terbang",
      "Keamanan",
      "Kontur",
      "Titik",
    ]);

    for (const btn of navButtons) {
      await act(async () => {
        btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
    }
    expect(container.textContent).toContain("Navigasi WP");
    expect(container.textContent).toContain("Titik Foto");
  });

  it("opens Fitur 2-col tile menu, toggles theme, switches cleanly to Audit Foto, and opens Create Mission dialog", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <AppProvider>
          <App />
        </AppProvider>,
      );
    });

    // Open Fitur modal from purple TitleBar button
    const fiturBtn = Array.from(container.querySelectorAll("header button")).find((b) =>
      b.textContent?.includes("Fitur"),
    );
    expect(fiturBtn).toBeTruthy();
    await act(async () => {
      fiturBtn!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const openFiturDialog = Array.from(container.querySelectorAll("dialog")).find((d) =>
      d.hasAttribute("open"),
    );
    expect(openFiturDialog?.textContent).toContain("Menu Fitur & Perkakas");
    expect(openFiturDialog?.textContent).toContain("Audit Foto");

    // Toggle dark/light theme from Fitur header button
    const themeBtn = openFiturDialog!.querySelector(
      'button[aria-label="Ganti tema gelap/terang"]',
    ) as HTMLButtonElement | null;
    expect(themeBtn).not.toBeNull();
    await act(async () => {
      themeBtn!.click();
    });
    expect(document.documentElement.dataset.theme).toBe("light");
    await act(async () => {
      themeBtn!.click();
    });
    expect(document.documentElement.dataset.theme).toBe("dark");

    // Switching directly from Fitur menu to Audit Foto dialog must keep new dialog open cleanly
    const auditBtn = Array.from(openFiturDialog!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Audit Foto"),
    );
    expect(auditBtn).toBeTruthy();
    await act(async () => {
      auditBtn!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const openAuditDialog = Array.from(container.querySelectorAll("dialog")).find((d) =>
      d.hasAttribute("open"),
    );
    expect(openAuditDialog).toBeTruthy();
    expect(openAuditDialog?.textContent).toContain("Audit Cakupan Foto SD Card");
    await act(async () => {
      openAuditDialog!.querySelector<HTMLButtonElement>('button[aria-label="Tutup dialog"]')?.click();
    });

    // Open Create Mission modal from "Baru" button and verify Orbit 3D mode card is present
    const newMissionBtn = Array.from(container.querySelectorAll("header button")).find((b) =>
      b.textContent?.includes("Baru"),
    );
    expect(newMissionBtn).toBeTruthy();

    await act(async () => {
      newMissionBtn!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const openDialog = Array.from(container.querySelectorAll("dialog")).find((d) =>
      d.hasAttribute("open"),
    );
    expect(openDialog).toBeTruthy();
    expect(openDialog!.textContent).toContain("Buat Misi Baru");
    expect(openDialog!.textContent).toContain("Orbit 3D");
    // Enforce modern-web-guidance: no redundant role="dialog" or aria-modal on native <dialog>
    expect(openDialog!.getAttribute("role")).toBeNull();
    expect(openDialog!.getAttribute("aria-modal")).toBeNull();
    expect(openDialog!.getAttribute("closedby")).toBe("any");

    const cancelBtn = Array.from(openDialog!.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Batal",
    );
    await act(async () => {
      cancelBtn!.click();
    });
    expect(openDialog!.hasAttribute("open")).toBe(false);
  });
});
