import type { ProjectSnapshot, StoredProject } from "../types";

const DB_NAME = "tw_mapper_web_v1";
const PROJECTS_STORE = "projects";
const DB_VERSION = 1;
const DRAFT_KEY = "twm.autosave_draft_v1";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia di browser ini"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Gagal membuka IndexedDB"));
  });
}

function validateProjectSnapshot(data: ProjectSnapshot): void {
  if (data.app !== "wandrone-mapper") {
    throw new Error("Format data project tidak valid");
  }
  const hasPoly = Array.isArray(data.polygon) && data.polygon.length >= 3;
  const hasCorridor =
    data.drawMode === "corridor" && Array.isArray(data.centerline) && data.centerline.length >= 2;
  if (!hasPoly && !hasCorridor) {
    throw new Error("Project harus memiliki area polygon (>=3 titik) atau koridor (>=2 titik)");
  }
}

export async function projectLibraryList(): Promise<StoredProject[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, "readonly");
      const req = tx.objectStore(PROJECTS_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredProject[]) || [];
        rows.sort((a, b) => b.updated_at - a.updated_at);
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function projectLibrarySave(
  id: string | null,
  name: string,
  data: ProjectSnapshot,
): Promise<StoredProject> {
  validateProjectSnapshot(data);
  const now = Date.now();
  const projectId = id || `proj_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const existing = (await projectLibraryList()).find((p) => p.id === projectId);
  const record: StoredProject = {
    id: projectId,
    name: name.trim() || data.missionName || "Misi_Pemetaan",
    created_at: existing?.created_at ?? now,
    updated_at: now,
    data: structuredClone(data),
  };

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, "readwrite");
    tx.objectStore(PROJECTS_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return record;
}

export async function projectLibraryDelete(id: string): Promise<boolean> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, "readwrite");
    tx.objectStore(PROJECTS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return true;
}

export function saveDraft(snapshot: ProjectSnapshot): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: Date.now(), data: snapshot }));
  } catch {
    // ignore storage quota overflow
  }
}

export function loadDraft(): { savedAt: number; data: ProjectSnapshot } | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: ProjectSnapshot };
    if (parsed?.data?.app === "wandrone-mapper") {
      return { savedAt: parsed.savedAt ?? Date.now(), data: parsed.data };
    }
  } catch {
    return null;
  }
  return null;
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

export function readPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (fallback && typeof fallback === "object" && !Array.isArray(fallback)) {
      return { ...fallback, ...parsed };
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function writePref(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}
