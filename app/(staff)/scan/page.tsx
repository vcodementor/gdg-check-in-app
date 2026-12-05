"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Flashlight, FlipHorizontal2, Search, CheckCircle2, UserCheck } from "lucide-react";
import { usePathname } from "next/navigation";
import { AppShell } from "../../../components/AppShell";
import { createClient } from "@/utils/supabase/client";
import { resolveDeskForAttendee } from "@/utils/deskAssignment";

type Desk = {
  desk_id: number;
  name: string;
  rule_type: string;
  rule_config: unknown;
  active: boolean;
};

type Attendee = {
  id: number;
  order_id: string | null;
  ticket_id: string;
  name: string;
  email: string | null;
  ticket_type: string | null;
  swag_size: string | null;
  assigned_desk: number | null;
  status: string;
  checked_in_at: string | null;
  phone: string | null;
  id_collected: boolean;
  swag_collected: boolean;
};

type ScannerInstance = {
  stop: () => Promise<void>;
  clear: () => void;
};

function stopMediaTracks(stream: MediaStream | null, container: HTMLElement | null) {
  if (stream) {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }

  if (container) {
    for (const video of Array.from(container.querySelectorAll("video"))) {
      video.onabort = null;
      video.onerror = null;
      if (video.srcObject instanceof MediaStream) {
        for (const track of video.srcObject.getTracks()) {
          track.stop();
        }
        video.srcObject = null;
      }
    }
  }
}

async function stopScannerInstance(
  scanner: ScannerInstance | null,
  container: HTMLElement | null,
  stream: MediaStream | null
) {
  if (scanner) {
    try {
      await Promise.race([
        scanner.stop(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    } catch {
      // html5-qrcode throws if stop is called while already stopped, starting, or paused.
    }

    try {
      scanner.clear();
    } catch {
      // Clearing an already-cleared scanner is safe to ignore.
    }
  }

  stopMediaTracks(stream, container);
}

export default function ScanPage() {
  const pathname = usePathname();
  const isScannerRoute = pathname === "/scan";
  const [selected, setSelected] = useState<Attendee | null>(null);
  const [search, setSearch] = useState("");
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [desks, setDesks] = useState<Desk[]>([]);
  const [searching, setSearching] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraStatus, setCameraStatus] = useState("Camera stopped");
  const [manualMode, setManualMode] = useState(false);
  const [message, setMessage] = useState("");
  const [lastScannedCode, setLastScannedCode] = useState("");
  const qrReaderRef = useRef<HTMLDivElement | null>(null);
  const scannerRef = useRef<ScannerInstance | null>(null);
  const activeContainerRef = useRef<HTMLDivElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const cameraSessionRef = useRef(0);
  const cameraOpQueueRef = useRef<Promise<void>>(Promise.resolve());
  const camerasRef = useRef<{ id: string; label: string }[]>([]);
  const cameraIndexRef = useRef(0);
  const cameraInitializedRef = useRef(false);
  const lastScanRef = useRef("");
  const checkingInRef = useRef(false);

  const clearSearchState = useCallback(() => {
    setSearch("");
    setAttendees([]);
    setSelected(null);
    setMessage("");
    setLastScannedCode("");
    setSearching(false);
  }, []);

  const prepareForNextScan = useCallback(() => {
    clearSearchState();
    lastScanRef.current = "";
  }, [clearSearchState]);

  const getAssignedDesk = useCallback((attendee: Attendee, deskList: Desk[]) => {
    return resolveDeskForAttendee(attendee, deskList);
  }, []);

  const checkIn = useCallback(async (attendee: Attendee, source: "manual" | "qr_camera") => {
    if (checkingInRef.current) return;
    checkingInRef.current = true;
    setCheckingIn(true);
    setMessage("");
    const supabase = createClient();

    try {
      const desk = getAssignedDesk(attendee, desks);
      const { data: { user } } = await supabase.auth.getUser();

      const update: Record<string, unknown> = {
        status: "checked_in",
        checked_in_at: attendee.checked_in_at ?? new Date().toISOString(),
        checked_in_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      };
      if (desk) update.assigned_desk = desk.desk_id;

      const { error: updateError } = await supabase
        .from("attendees")
        .update(update)
        .eq("id", attendee.id);
      if (updateError) throw updateError;

      await supabase.from("activity_log").insert({
        ticket_id: attendee.order_id ?? String(attendee.id),
        staff_id: user?.id ?? null,
        action: "checked_in",
        details: { source, assigned_desk: desk?.name ?? null },
      });

      const updated = {
        ...attendee,
        status: "checked_in",
        checked_in_at: String(update.checked_in_at),
        assigned_desk: desk?.desk_id ?? attendee.assigned_desk,
      };
      setSelected(updated);
      setAttendees((current) => current.map((row) => row.id === attendee.id ? updated : row));
      setMessage(desk ? `Check-in complete — go to Desk ${desk.desk_id} (${desk.name}).` : "Check-in complete — please use the Help Desk.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not complete check-in.");
    } finally {
      checkingInRef.current = false;
      setCheckingIn(false);
    }
  }, [desks, getAssignedDesk]);

  const findById = useCallback(async (rawValue: string) => {
    const ticketValue = rawValue.trim();
    if (!ticketValue) return;

    try {
      const response = await fetch(`/api/attendees/search?ticket_id=${encodeURIComponent(ticketValue)}&limit=1`, { cache: "no-store" });
      if (!response.ok) {
        setMessage("Could not read this ticket.");
        window.setTimeout(() => {
          if (lastScanRef.current === ticketValue) lastScanRef.current = "";
        }, 1500);
        return;
      }

      const payload = await response.json() as { attendees?: Attendee[] };
      const attendee = payload.attendees?.[0] ?? null;

      if (!attendee) {
        setSelected(null);
        setMessage(`No attendee found for ID / order ${ticketValue}.`);
        window.setTimeout(() => {
          if (lastScanRef.current === ticketValue) lastScanRef.current = "";
        }, 1500);
        return;
      }

      setSelected(attendee);
      const desk = getAssignedDesk(attendee, desks);
      setMessage(attendee.status === "completed"
        ? "Items collected — check-in complete."
        : attendee.status === "checked_in"
          ? desk ? `Checked in — go to Desk ${desk.desk_id} (${desk.name}).` : "Checked in."
          : "Attendee found — review details and change status if needed.");
    } catch {
      setMessage("Could not read this ticket.");
      window.setTimeout(() => {
        if (lastScanRef.current === ticketValue) lastScanRef.current = "";
      }, 1500);
    }
  }, [desks, getAssignedDesk]);

  const handleDecoded = useCallback(async (rawValue: string) => {
    if (!rawValue || rawValue === lastScanRef.current) return;
    lastScanRef.current = rawValue;
    setLastScannedCode(rawValue);
    await findById(rawValue);
  }, [findById]);

  const handleDecodedRef = useRef(handleDecoded);
  useEffect(() => {
    handleDecodedRef.current = handleDecoded;
  }, [handleDecoded]);

  useEffect(() => {
    const supabase = createClient();
    void supabase
      .from("desks")
      .select("desk_id,name,rule_type,rule_config,active")
      .eq("active", true)
      .order("desk_id")
      .then(({ data }) => setDesks((data as Desk[]) ?? []));
  }, []);

  useEffect(() => {
    const term = search.trim();
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (!term) {
        setAttendees([]);
        setSelected(null);
        setMessage("");
        setSearching(false);
        return;
      }

      setSearching(true);
      try {
        const query = `/api/attendees/search?q=${encodeURIComponent(term)}&limit=20`;
        const response = await fetch(query, { cache: "no-store", signal: controller.signal });
        if (!response.ok) {
          setAttendees([]);
          return;
        }
        const payload = await response.json() as { attendees?: Attendee[] };
        if (search.trim() !== term) return;
        setAttendees(payload.attendees ?? []);
      } catch (error) {
        if ((error as Error).name !== "AbortError") {
          setAttendees([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, term ? 250 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  useEffect(() => {
    prepareForNextScan();
  }, [manualMode, prepareForNextScan]);

  const enqueueCameraOp = useCallback((task: () => Promise<void>) => {
    const next = cameraOpQueueRef.current.then(task, task);
    cameraOpQueueRef.current = next;
    return next;
  }, []);

  const stopScanner = useCallback(() => {
    cameraSessionRef.current += 1;
    // Immediately stop any active hardware tracks before async html5-qrcode teardown finishes.
    stopMediaTracks(activeStreamRef.current, activeContainerRef.current ?? qrReaderRef.current);

    return enqueueCameraOp(async () => {
      const scanner = scannerRef.current;
      const container = activeContainerRef.current ?? qrReaderRef.current;
      const stream = activeStreamRef.current;
      scannerRef.current = null;
      activeContainerRef.current = null;
      activeStreamRef.current = null;
      await stopScannerInstance(scanner, container, stream);
    });
  }, [enqueueCameraOp]);

  const startCamera = useCallback(() => {
    const sessionId = ++cameraSessionRef.current;
    return enqueueCameraOp(async () => {
      if (sessionId !== cameraSessionRef.current) return;
      setCameraError("");
      const container = qrReaderRef.current;
      if (!container) return;

      let scanner: ScannerInstance | null = null;
      try {
        const prevScanner = scannerRef.current;
        const prevContainer = activeContainerRef.current ?? container;
        const prevStream = activeStreamRef.current;
        scannerRef.current = null;
        activeContainerRef.current = null;
        activeStreamRef.current = null;
        await stopScannerInstance(prevScanner, prevContainer, prevStream);

        if (sessionId !== cameraSessionRef.current) return;

        const { Html5Qrcode } = await import("html5-qrcode");
        if (sessionId !== cameraSessionRef.current) return;

        if (!camerasRef.current.length) camerasRef.current = await Html5Qrcode.getCameras();
        if (sessionId !== cameraSessionRef.current) return;
        if (!camerasRef.current.length) throw new Error("No camera found on this device.");

        if (!cameraInitializedRef.current) {
          const preferredIndex = camerasRef.current.findIndex((camera) => /back|rear|environment/i.test(camera.label));
          cameraIndexRef.current = preferredIndex >= 0 ? preferredIndex : 0;
          cameraInitializedRef.current = true;
        }

        if (!container.isConnected) return;

        const instance = new Html5Qrcode(container.id);
        scanner = instance;
        const selectedCamera = camerasRef.current[cameraIndexRef.current % camerasRef.current.length];
        await instance.start(
          selectedCamera.id,
          {
            fps: 15,
            experimentalFeatures: { useBarCodeDetectorIfSupported: true },
          } as Parameters<typeof instance.start>[1],
          (decodedText) => {
            void handleDecodedRef.current(decodedText);
          },
          () => undefined
        );

        const video = container.querySelector<HTMLVideoElement>("video");
        const stream = video?.srcObject instanceof MediaStream ? video.srcObject : null;

        if (sessionId !== cameraSessionRef.current || !container.isConnected) {
          await stopScannerInstance(instance, container, stream);
          return;
        }

        scannerRef.current = instance;
        activeContainerRef.current = container;
        activeStreamRef.current = stream;
        setCameraStatus("Camera active — point at a QR code");
      } catch (error) {
        if (scanner) {
          await stopScannerInstance(scanner, container, null);
        }
        if (sessionId === cameraSessionRef.current) {
          setCameraStatus("Camera stopped");
          setCameraError(error instanceof Error ? error.message : "Unable to access the camera.");
        }
      }
    });
  }, [enqueueCameraOp]);

  const showCamera = !manualMode && !lastScannedCode;

  useEffect(() => {
    if (!isScannerRoute || !showCamera) {
      void stopScanner();
      const timer = window.setTimeout(() => setCameraStatus("Camera stopped"), 0);
      return () => {
        window.clearTimeout(timer);
      };
    }
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "hidden") {
        void startCamera();
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      void stopScanner();
    };
  }, [isScannerRoute, showCamera, startCamera, stopScanner]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== "visible") {
        void stopScanner();
        setCameraStatus("Camera stopped");
      } else if (isScannerRoute && !manualMode) {
        void startCamera();
      }
    };

    const handlePageHide = () => {
      void stopScanner();
      setCameraStatus("Camera stopped");
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
    };
  }, [isScannerRoute, manualMode, startCamera, stopScanner]);

  async function flipCamera() {
    if (camerasRef.current.length < 2) {
      setCameraError("This device has only one camera.");
      return;
    }
    cameraIndexRef.current = (cameraIndexRef.current + 1) % camerasRef.current.length;
    await startCamera();
  }

  async function toggleTorch() {
    const video = qrReaderRef.current?.querySelector<HTMLVideoElement>("video");
    const track = video?.srcObject instanceof MediaStream ? video.srcObject.getVideoTracks()[0] : undefined;
    if (!track) {
      setCameraError("Torch controls are not available on this camera.");
      return;
    }
    try {
      const capabilities = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
      if (!capabilities.torch) throw new Error("Torch not supported");
      const settings = track.getSettings();
      await track.applyConstraints({ advanced: [{ torch: !(settings as MediaTrackSettings & { torch?: boolean }).torch }] } as unknown as MediaTrackConstraints);
    } catch {
      setCameraError("Torch is not supported by this browser or camera.");
    }
  }

  const selectedDesk = selected ? getAssignedDesk(selected, desks) : undefined;

  return <AppShell><div className="scan-layout">
    {showCamera ? <section className="camera-panel" style={!manualMode && !selected && !lastScannedCode && !message ? { gridColumn: "1 / -1", borderRight: 0, maxWidth: 720, width: "100%", margin: "0 auto" } : undefined}>
      <div className="scan-camera-header">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <small style={{ color: "#666", fontWeight: 600 }}>Point camera at QR Code</small>
        </div>
        <button className="button" style={{ height: 38, padding: "0 14px", fontSize: 13 }} type="button" onClick={() => setManualMode(true)}>
          <Search size={16}/>Manual search
        </button>
      </div>
      <div className="camera">
        <div id="qr-reader" ref={qrReaderRef} className="qr-reader" />
        <div className="scan-guide">
          {/* <span className="scan-guide-tag">QR Code</span> */}
          <i className="corner a"/><i className="corner b"/><i className="corner c"/><i className="corner d"/>
          <span className="scan-line" aria-hidden="true" />
        </div>
        <div className="camera-label">{cameraStatus}</div>
        {cameraError ? <div className="camera-error">{cameraError}</div> : null}
      </div>
      <div className="camera-actions">
        <button className="button" type="button" onClick={toggleTorch}><Flashlight size={18}/>Torch</button>
        <button className="button" type="button" onClick={flipCamera}><FlipHorizontal2 size={18}/>Flip camera</button>
      </div>
    </section> : null}

    {manualMode || selected || lastScannedCode || message ? <aside className="scan-side" style={!showCamera ? { gridColumn: "1 / -1" } : undefined}>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
        <button className={`button ${manualMode ? "primary" : ""}`} type="button" onClick={() => setManualMode((current) => !current)}>
          <Search size={18}/>{manualMode ? "Back to QR scanner" : "Manual search"}
        </button>
      </div>

      {selected ? <div
        className="scan-result-card"
        style={{
          background: selected.status === "completed" ? "var(--pastel-green)" : selected.status === "checked_in" ? "var(--pastel-yellow)" : "var(--pastel-blue)",
          borderColor: selected.status === "completed" ? "var(--green)" : selected.status === "checked_in" ? "var(--yellow)" : "var(--blue)",
        }}
      >
        <div className="scan-result-top">
          <span className="status-pill" style={{ background: "white" }}>
            <CheckCircle2 size={14} style={{ marginRight: 5 }} />
            {selected.status === "completed" ? "Collected" : selected.status === "checked_in" ? "On the way" : "Ready to check in"}
          </span>
          <span className="type-pill">{selected.ticket_type ?? "Attendee"}</span>
        </div>
        <strong className="scan-result-name">{selected.name}</strong>
        <small className="scan-result-meta">#{selected.ticket_id}{selected.email ? ` · ${selected.email}` : ""}</small>
        {selectedDesk ? <div className="scan-desk-callout">
          <small>GO TO THIS DESK TO COLLECT ID & SWAG</small>
          <strong>{selectedDesk.name}</strong>
        </div> : null}
      </div> : null}

      {/* {lastScannedCode ? <div className="desk-mini-chip" style={{ marginBottom: 10, display: "inline-block", background: "var(--pastel-blue)" }}>
        Scanned QR: <strong>{lastScannedCode}</strong>
      </div> : null} */}

      {message ? <div className="camera-error" style={{ position: "static", marginBottom: 12 }}>{message}</div> : null}

      {selected && selected.status !== "checked_in" && selected.status !== "completed" ? <button className="button primary" style={{ width: "100%", marginBottom: 12 }} disabled={checkingIn} onClick={() => void checkIn(selected, manualMode ? "manual" : "qr_camera")}>
        <UserCheck size={18}/>{checkingIn ? "Checking in…" : "Check in attendee"}
      </button> : null}

      {selected || lastScannedCode ? <button className="button" style={{ width: "100%", marginBottom: 12 }} type="button" onClick={prepareForNextScan}>
        {manualMode ? "Clear selected attendee" : "Scan new QR"}
      </button> : null}

      {manualMode ? <>
        <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
          <div className="search-box" style={{ marginBottom: 0, flex: 1 }}><Search size={18}/><input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && search.trim()) void findById(search); }} placeholder="Search name, email or order ID (Enter to open)"/></div>
          <button className="button" type="button" onClick={clearSearchState} disabled={!search.trim() && attendees.length === 0 && !selected && !message}>Clear</button>
        </div>
        <div className="recent-title"><h3>Search results</h3><span className="status-pill">{searching ? "Searching" : `${attendees.length} found`}</span></div>
        <div className="recent-list">
          {attendees.map((attendee) => {
            const desk = getAssignedDesk(attendee, desks);
            const initials = attendee.name.trim().split(/\s+/).map((p) => p[0] ?? "").join("").slice(0, 2).toUpperCase() || "?";
            return <button key={attendee.id} className="attendee-row scan-attendee-row" onClick={() => { setSelected(attendee); setMessage(attendee.status === "checked_in" && desk ? `On the way — go to Desk ${desk.desk_id} (${desk.name}) to collect ID and swag.` : attendee.status === "completed" ? "Items collected — check-in complete." : ""); }} style={{ textAlign: "left", width: "100%" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div className="dash-avatar" style={{ background: "var(--pastel-blue)", borderColor: "var(--blue)" }}>{initials}</div>
                <div><strong>{attendee.name}</strong><small>{attendee.email ?? "Attendee"} · #{attendee.ticket_id}</small>{desk ? <small style={{ display: "block" }}>Collection desk: {desk.name}</small> : null}</div>
              </div>
              <span className={`status-pill ${attendee.status === "not_arrived" ? "grey" : attendee.status === "checked_in" ? "yellow" : attendee.status === "completed" ? "" : ""}`}>{attendee.status === "not_arrived" ? "Check-In" : attendee.status === "checked_in" ? "On the way" : attendee.status === "completed" ? "Collected" : attendee.status}</span>
            </button>;
          })}
          {!search.trim() ? <div className="attendee-row"><div><strong>Start typing to search</strong><small>Results will appear after you enter a name, email, or ticket ID.</small></div></div> : null}
          {Boolean(search.trim()) && !searching && attendees.length === 0 ? <div className="attendee-row"><div><strong>No attendees found</strong><small>Try another name, email or ticket ID.</small></div></div> : null}
        </div>
      </> : null}
    </aside> : null}
  </div></AppShell>;
}
