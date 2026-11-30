import { ExternalLink, KeyRound, LogOut, ShieldCheck, UserCheck, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  clearPilotSession,
  getCachedLicenseState,
  loginPilotAccount,
  registerPilotAccount,
  verifyLicenseKey,
} from "../../platform/auth";
import { useApp } from "../../store/AppContext";
import { Modal } from "../ui";

export function AccountLicenseModal() {
  const { state, patch, closeModal, toast } = useApp();
  const open = state.modal === "account";

  const [tab, setTab] = useState<"login" | "register" | "license">(
    state.pilotSession ? "license" : "login",
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [contact, setContact] = useState("");
  const [licenseKey, setLicenseKey] = useState(state.license.licenseKey ?? "");
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const session = await loginPilotAccount(username, password);
      patch({ pilotSession: session, license: getCachedLicenseState() });
      setPassword("");
      toast(`Selamat datang kembali, ${session.full_name ?? session.username}.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const session = await registerPilotAccount({
        fullName,
        contact,
        username,
        password,
      });
      patch({ pilotSession: session, license: getCachedLicenseState() });
      setPassword("");
      toast(`Akun "${session.username}" berhasil didaftarkan.`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyLicense = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const nextLicense = await verifyLicenseKey(licenseKey);
      patch({ license: nextLicense });
      toast(nextLicense.message || "Lisensi terverifikasi.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    clearPilotSession();
    patch({ pilotSession: null, license: getCachedLicenseState() });
    setTab("login");
    toast("Sesi Akun WanDrone telah keluar.", "info");
  };

  return (
    <Modal
      open={open}
      onClose={closeModal}
      title="Akun WanDrone & Verifikasi Lisensi"
      subtitle="Terintegrasi dengan basis data cloud WanDrone (Supabase Ecosystem)"
      size="sm"
      footer={
        <>
          <a
            href="../console-lisensi.html"
            target="_blank"
            rel="noopener noreferrer"
            className="tw-btn no-underline"
          >
            <ExternalLink size={13} /> Console Lisensi
          </a>
          <button type="button" onClick={closeModal} className="tw-btn">
            Tutup
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        {/* Status Card */}
        <div className="p-3 rounded-xl bg-[var(--panel-2)] border border-[var(--border)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-[var(--accent)]" />
              <span>Tier: {state.license.tier.toUpperCase()}</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
              {state.pilotSession
                ? `Pilot: ${state.pilotSession.full_name ?? state.pilotSession.username} (@${state.pilotSession.username})`
                : state.license.message}
            </div>
          </div>
          {state.pilotSession ? (
            <button
              type="button"
              onClick={handleLogout}
              className="tw-btn tw-btn-danger py-1 px-2 text-[11px]"
            >
              <LogOut size={12} /> Keluar
            </button>
          ) : null}
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setTab("login")}
            className={`tw-btn py-1.5 text-[11px] ${tab === "login" ? "tw-btn-primary" : ""}`}
          >
            <UserCheck size={13} /> Masuk
          </button>
          <button
            type="button"
            onClick={() => setTab("register")}
            className={`tw-btn py-1.5 text-[11px] ${tab === "register" ? "tw-btn-primary" : ""}`}
          >
            <UserPlus size={13} /> Daftar
          </button>
          <button
            type="button"
            onClick={() => setTab("license")}
            className={`tw-btn py-1.5 text-[11px] ${tab === "license" ? "tw-btn-primary" : ""}`}
          >
            <KeyRound size={13} /> Lisensi
          </button>
        </div>

        {tab === "login" ? (
          <form onSubmit={handleLogin} className="space-y-3">
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Username WanDrone</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="tw-input"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Kata Sandi</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="tw-input"
              />
            </div>
            <button type="submit" disabled={busy} className="w-full tw-btn tw-btn-primary">
              {busy ? "Memverifikasi..." : "Masuk Akun WanDrone"}
            </button>
          </form>
        ) : null}

        {tab === "register" ? (
          <form onSubmit={handleRegister} className="space-y-2.5">
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="tw-input"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Nomor WhatsApp / Email</label>
              <input
                type="text"
                required
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                className="tw-input"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="tw-input"
              />
            </div>
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Kata Sandi</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="tw-input"
              />
            </div>
            <button type="submit" disabled={busy} className="w-full tw-btn tw-btn-primary">
              {busy ? "Mendaftar..." : "Buat Akun WanDrone"}
            </button>
          </form>
        ) : null}

        {tab === "license" ? (
          <form onSubmit={handleVerifyLicense} className="space-y-3">
            <div>
              <label className="block text-[var(--text-muted)] mb-1">
                Kunci Lisensi WanDrone (Contoh: WANDRONE-PRO-XXXX)
              </label>
              <input
                type="text"
                required
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                placeholder="WANDRONE-XXXX-XXXX"
                className="tw-input font-mono-num uppercase"
              />
            </div>
            <button type="submit" disabled={busy} className="w-full tw-btn tw-btn-primary">
              {busy ? "Memeriksa..." : "Cek & Sinkronkan Lisensi"}
            </button>
          </form>
        ) : null}
      </div>
    </Modal>
  );
}
