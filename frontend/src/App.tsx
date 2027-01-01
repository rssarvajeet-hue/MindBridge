import { useEffect, useRef, useState } from "react";
import {
  DEMO_KEY_HEX,
  decryptVaultPayload,
  encryptVaultPayload,
} from "./crypto";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const USER_ID = "aarav_btech_01";

interface VaultRow {
  id: number;
  user_id: string;
  week_number: number;
  ciphertext: string;
  iv: string;
}

interface DecryptedWeek {
  week: number;
  pitch_hz: number;
  pause_sec: number;
  phq9: number;
  note: string;
  evidence_flags?: EvidenceFlag[];
}

interface EvidenceFlag {
  indicator: string;
  severity: string;
  quote: string;
  start_sec: number;
  end_sec: number;
}

interface AnalyzeResult {
  status: "OK" | "CRISIS_ALERT";
  transcript: string;
  helplines?: { name: string; number: string }[];
  prosody?: {
    pitch_variance_hz: number;
    avg_pause_sec: number;
    pitch_delta_pct: number;
    pause_delta_pct: number;
  };
  phq9_score?: number;
  evidence_flags?: EvidenceFlag[];
}

interface CohortResponse {
  locked: boolean;
  cohort_size: number;
  required_k?: number;
  message?: string;
  avg_exhaustion_score?: number;
  sleep_disruption_pct?: number;
  alert?: string;
}

export default function App() {
  const [tab, setTab] = useState<"student" | "db" | "doctor" | "dean">("student");
  const [rawRows, setRawRows] = useState<VaultRow[]>([]);
  const [weeks, setWeeks] = useState<DecryptedWeek[]>([]);
  const [inputText, setInputText] = useState(
    "Placements are fine, just tired from project work, nothing really feels worth the effort anymore."
  );
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [shareUrl, setShareUrl] = useState<string>("");
  const [doctorKey, setDoctorKey] = useState<string>("");
  const [selectedQuote, setSelectedQuote] = useState<string>("");
  const [cohortN, setCohortN] = useState<number>(20);
  const [cohortData, setCohortData] = useState<CohortResponse | null>(null);
  const [voucherSent, setVoucherSent] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  async function loadVault() {
    const res = await fetch(`${API}/vault/${USER_ID}`);
    const data = await res.json();
    const rows: VaultRow[] = data.records || [];
    setRawRows(rows);

    const unlocked: DecryptedWeek[] = [];
    for (const r of rows) {
      try {
        const plain = await decryptVaultPayload<DecryptedWeek>(
          r.ciphertext,
          r.iv,
          DEMO_KEY_HEX
        );
        unlocked.push(plain);
      } catch {
        // Skip if key mismatch
      }
    }
    setWeeks(unlocked);
  }

  async function loadCohort(n: number) {
    const res = await fetch(`${API}/cohort-pulse?simulated_n=${n}`);
    setCohortData(await res.json());
  }

  useEffect(() => {
    loadVault();
    loadCohort(cohortN);
  }, []);

  async function toggleRecord() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    chunksRef.current = [];
    recorder.ondataavailable = (e) => chunksRef.current.push(e.data);
    recorder.onstop = () => {
      setAudioBlob(new Blob(chunksRef.current, { type: "audio/webm" }));
      stream.getTracks().forEach((t) => t.stop());
    };
    recorder.start();
    mediaRecorderRef.current = recorder;
    setRecording(true);
  }

  async function handleAnalyzeAndEncrypt() {
    setLoading(true);
    try {
      const form = new FormData();
      if (audioBlob) {
        form.append("audio", audioBlob, "checkin.webm");
      } else {
        form.append("demo_text", inputText);
      }

      const res = await fetch(`${API}/analyze`, { method: "POST", body: form });
      const result: AnalyzeResult = await res.json();
      setAnalysis(result);

      if (result.status === "OK" && result.prosody && result.phq9_score !== undefined) {
        const week4Payload: DecryptedWeek = {
          week: 4,
          pitch_hz: result.prosody.pitch_variance_hz,
          pause_sec: result.prosody.avg_pause_sec,
          phq9: result.phq9_score,
          note: result.transcript,
          evidence_flags: result.evidence_flags,
        };
        const { ciphertext, iv } = await encryptVaultPayload(week4Payload);
        await fetch(`${API}/vault/${USER_ID}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ week_number: 4, ciphertext, iv }),
        });
        await loadVault();
      }
    } finally {
      setLoading(false);
    }
  }

  function handleGenerateShareKey() {
    const url = `${window.location.origin}/#doctor-brief&key=${DEMO_KEY_HEX}`;
    window.location.hash = `doctor-brief&key=${DEMO_KEY_HEX}`;
    setShareUrl(url);
    setDoctorKey(DEMO_KEY_HEX);
  }

  function handleRevokeKey() {
    window.location.hash = "";
    setDoctorKey("");
    setShareUrl("");
  }

  const week4 = weeks.find((w) => w.week === 4);

  function renderHighlightedTranscript(text: string, highlight: string) {
    if (!highlight) return <span>{text}</span>;
    const idx = text.toLowerCase().indexOf(highlight.toLowerCase());
    if (idx === -1) return <span>{text}</span>;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="bg-amber-300 text-slate-950 px-1.5 py-0.5 rounded font-semibold">
          {text.slice(idx, idx + highlight.length)}
        </mark>
        {text.slice(idx + highlight.length)}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-full bg-emerald-400" />
            <h1 className="text-xl font-bold tracking-tight">MindBridge</h1>
            <span className="text-xs bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              Zero-Knowledge Triage Co-Pilot
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Active Persona: Aarav (3rd-Year B.Tech CSE • Placement Semester)
          </p>
        </div>

        <nav className="flex flex-wrap gap-2">
          {[
            { id: "student", label: "1. Student Vault" },
            { id: "db", label: "2. DB Inspector (ZK)" },
            { id: "doctor", label: "3. Doctor Brief" },
            { id: "dean", label: "4. Campus Pulse (k ≥ 25)" },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-2 rounded-lg text-sm font-medium transition ${
                tab === item.id
                  ? "bg-indigo-600 text-white shadow"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-5xl mx-auto p-6 space-y-6">
        {/* ACT 1: STUDENT VAULT */}
        {tab === "student" && (
          <>
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-lg font-semibold">
                    Longitudinal Baseline Drift (Decrypted Client-Side)
                  </h2>
                  <p className="text-sm text-slate-400">
                    Weeks 1–3 pre-seeded healthy baseline vs. live Week 4 check-in
                  </p>
                </div>
                <span className="text-xs font-mono bg-slate-800 px-3 py-1 rounded text-emerald-400">
                  AES-GCM-256 Local Key Active
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {weeks.map((w) => (
                  <div
                    key={w.week}
                    className={`p-4 rounded-xl border ${
                      w.week === 4
                        ? "bg-amber-950/30 border-amber-500/50"
                        : "bg-slate-950 border-slate-800"
                    }`}
                  >
                    <div className="flex justify-between items-center mb-2">
                      <span className="font-bold text-sm">Week {w.week}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-semibold ${
                          w.phq9 >= 10
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        PHQ-9: {w.phq9}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Pitch Var: <strong className="text-slate-200">{w.pitch_hz} Hz</strong>
                    </p>
                    <p className="text-xs text-slate-400">
                      Pause Latency: <strong className="text-slate-200">{w.pause_sec}s</strong>
                    </p>
                    <p className="text-xs text-slate-300 mt-2 italic line-clamp-2">
                      "{w.note}"
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <h2 className="text-lg font-semibold">Week 4 Smart Check-In</h2>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setAudioBlob(null);
                      setInputText(
                        "Placements are fine, just tired from project work, nothing really feels worth the effort anymore."
                      );
                    }}
                    className="text-xs bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg"
                  >
                    Load Masked Burnout Script
                  </button>
                  <button
                    onClick={() => {
                      setAudioBlob(null);
                      setInputText("I feel hopeless and want to end my life.");
                    }}
                    className="text-xs bg-rose-950/60 text-rose-300 border border-rose-700/50 hover:bg-rose-900/60 px-3 py-1.5 rounded-lg"
                  >
                    Test Crisis Guardrail
                  </button>
                </div>
              </div>

              <textarea
                rows={3}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={toggleRecord}
                  className={`px-4 py-2.5 rounded-xl text-sm font-semibold ${
                    recording
                      ? "bg-rose-600 animate-pulse text-white"
                      : "bg-slate-800 hover:bg-slate-700 text-slate-200"
                  }`}
                >
                  {recording
                    ? "Stop Recording"
                    : audioBlob
                    ? "Voice Recorded (Click to Re-record)"
                    : "Record 15s Voice Check-In"}
                </button>

                <button
                  onClick={handleAnalyzeAndEncrypt}
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50"
                >
                  {loading
                    ? "Analyzing & Encrypting..."
                    : "Analyze Prosody & Encrypt to Vault"}
                </button>
              </div>

              {/* Crisis Guardrail Alert */}
              {analysis?.status === "CRISIS_ALERT" && (
                <div className="bg-rose-950/70 border border-rose-500 rounded-xl p-5 space-y-2">
                  <h3 className="font-bold text-rose-200">
                    Deterministic Safety Guardrail Triggered (LLM Bypassed)
                  </h3>
                  <p className="text-sm text-rose-100">
                    High-risk distress language detected. Immediate human support is available 24/7:
                  </p>
                  <ul className="text-sm font-semibold text-white space-y-1">
                    {analysis.helplines?.map((h) => (
                      <li key={h.name}>
                        {h.name}: <span className="underline">{h.number}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Normal Week 4 Drift Result + Share Clinical Key */}
              {analysis?.status === "OK" && analysis.prosody && (
                <div className="bg-slate-950 border border-emerald-500/40 rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap justify-between items-center gap-4">
                    <div>
                      <span className="text-xs uppercase tracking-wider text-amber-400 font-bold">
                        Multi-Week Drift Detected
                      </span>
                      <p className="text-sm text-slate-300 mt-1">
                        Pitch Variance:{" "}
                        <strong className="text-amber-300">
                          {analysis.prosody.pitch_delta_pct}%
                        </strong>{" "}
                        • Pause Latency:{" "}
                        <strong className="text-amber-300">
                          +{analysis.prosody.pause_delta_pct}%
                        </strong>{" "}
                        • PHQ-9 Score:{" "}
                        <strong className="text-amber-300">
                          {analysis.phq9_score} (Moderate)
                        </strong>
                      </p>
                    </div>

                    <button
                      onClick={handleGenerateShareKey}
                      className="px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                    >
                      Share Clinical Key with Psychiatrist
                    </button>
                  </div>

                  {shareUrl && (
                    <div className="bg-slate-900 border border-slate-700 rounded-lg p-3 text-xs font-mono break-all">
                      <span className="text-slate-400 block mb-1">
                        Zero-Knowledge Handoff Link (Key stays in URL #fragment, never sent to server):
                      </span>
                      <span className="text-emerald-300">{shareUrl}</span>
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}

        {/* ACT 2: DB INSPECTOR */}
        {tab === "db" && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-lg font-semibold">
                  Live PostgreSQL Vault Inspector (Supabase Table: encrypted_briefs)
                </h2>
                <p className="text-sm text-slate-400">
                  What MindBridge servers, cloud admins, and university IT actually see
                </p>
              </div>
              <button
                onClick={loadVault}
                className="text-xs bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg"
              >
                Refresh DB Rows
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-3">Week</th>
                    <th className="p-3">User ID</th>
                    <th className="p-3">IV (Base64)</th>
                    <th className="p-3">Ciphertext (AES-GCM Encrypted Payload)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {rawRows.map((row) => (
                    <tr key={row.id} className="bg-slate-900/50">
                      <td className="p-3 font-bold text-indigo-400">W{row.week_number}</td>
                      <td className="p-3">{row.user_id}</td>
                      <td className="p-3 text-slate-400">{row.iv}</td>
                      <td className="p-3 text-emerald-400 break-all max-w-md">
                        {row.ciphertext}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ACT 3: DOCTOR BRIEF */}
        {tab === "doctor" && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
            {!doctorKey ? (
              <div className="text-center py-12 space-y-3">
                <h2 className="text-xl font-bold text-slate-200">
                  Clinician View Locked — No Decryption Key Present
                </h2>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  Without the student's one-time URL fragment key, the psychiatrist dashboard cannot decrypt records from PostgreSQL.
                </p>
                <button
                  onClick={() => setTab("student")}
                  className="px-4 py-2 bg-indigo-600 rounded-lg text-sm font-semibold"
                >
                  Go to Student Vault & Click "Share Clinical Key"
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap justify-between items-center gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase text-emerald-400">
                      Verified Patient Handoff • Key Active in Browser Memory
                    </span>
                    <h2 className="text-xl font-bold mt-0.5">
                      Psychiatric Intake Brief: Aarav (20M, B.Tech 3rd Year)
                    </h2>
                  </div>
                  <button
                    onClick={handleRevokeKey}
                    className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white"
                  >
                    Revoke Clinical Access Key
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                    <p className="text-xs text-slate-400">Estimated PHQ-9 Trajectory</p>
                    <p className="text-2xl font-bold text-amber-400 mt-1">
                      4 → {week4?.phq9 ?? 12} / 27
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Escalated from Minimal to Moderate over 4 weeks
                    </p>
                  </div>
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                    <p className="text-xs text-slate-400">Vocal Pitch Variance Drift</p>
                    <p className="text-2xl font-bold text-amber-400 mt-1">-22.2%</p>
                    <p className="text-xs text-slate-400 mt-1">
                      42.3 Hz baseline → {week4?.pitch_hz ?? 32.9} Hz (Flat prosody)
                    </p>
                  </div>
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                    <p className="text-xs text-slate-400">Speech Pause Latency</p>
                    <p className="text-2xl font-bold text-amber-400 mt-1">+76.7%</p>
                    <p className="text-xs text-slate-400 mt-1">
                      0.43s baseline → {week4?.pause_sec ?? 0.76}s psychomotor slowing
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-slate-300">
                      Evidence-Grounded PHQ-9 Flags (Click to Anchor Quote)
                    </h3>
                    {(week4?.evidence_flags || analysis?.evidence_flags || []).map(
                      (flag) => (
                        <button
                          key={flag.indicator}
                          onClick={() => setSelectedQuote(flag.quote)}
                          className={`w-full text-left p-4 rounded-xl border transition ${
                            selectedQuote === flag.quote
                              ? "bg-amber-500/15 border-amber-400"
                              : "bg-slate-950 border-slate-800 hover:border-slate-600"
                          }`}
                        >
                          <div className="flex justify-between items-center">
                            <span className="font-semibold text-sm text-indigo-300">
                              {flag.indicator}
                            </span>
                            <span className="text-xs bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded">
                              {flag.severity} • {flag.start_sec}s–{flag.end_sec}s
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-2">
                            Anchored Quote: "{flag.quote}"
                          </p>
                        </button>
                      )
                    )}
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-300">
                      Week 4 Decrypted Check-In Transcript
                    </h3>
                    <p className="text-base leading-relaxed text-slate-200">
                      "
                      {renderHighlightedTranscript(
                        week4?.note || inputText,
                        selectedQuote
                      )}
                      "
                    </p>
                    <p className="text-xs text-slate-400 pt-2 border-t border-slate-800">
                      Clinical Decision Support Note: Automated PHQ-9 evidence mapping only; diagnostic confirmation remains with the treating psychiatrist.
                    </p>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* ACT 4: CAMPUS PULSE (K-ANONYMITY) */}
        {tab === "dean" && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex flex-wrap justify-between items-center gap-4">
              <div>
                <h2 className="text-lg font-semibold">
                  Institutional Wellness Pulse (Cohort: CSE 3rd Year)
                </h2>
                <p className="text-sm text-slate-400">
                  Enforces mathematical k-anonymity (k ≥ 25) so deans & HR cannot single out individuals
                </p>
              </div>

              <div className="bg-slate-950 border border-slate-800 px-4 py-3 rounded-xl">
                <label className="text-xs text-slate-400 block mb-1">
                  Simulated Opted-In Cohort Size:{" "}
                  <strong className="text-white text-sm">n = {cohortN}</strong>
                </label>
                <input
                  type="range"
                  min={10}
                  max={45}
                  value={cohortN}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setCohortN(val);
                    loadCohort(val);
                  }}
                  className="w-56 accent-indigo-500"
                />
              </div>
            </div>

            {cohortData?.locked ? (
              <div className="bg-amber-950/30 border border-amber-500/40 rounded-xl p-8 text-center space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Surveillance Prevention Lock Active (n = {cohortData.cohort_size} &lt; 25)
                </span>
                <h3 className="text-xl font-bold text-slate-100">
                  Cohort Metrics Hidden to Protect Student Privacy
                </h3>
                <p className="text-sm text-slate-400 max-w-lg mx-auto">
                  Slide the opted-in cohort count to <strong>25 or higher</strong> to unlock aggregated, non-identifiable burnout trends.
                </p>
              </div>
            ) : (
              cohortData && (
                <div className="space-y-4">
                  <div className="bg-indigo-950/40 border border-indigo-500/40 rounded-xl p-4 text-sm text-indigo-200">
                    <strong>Early-Warning Cohort Signal (n = {cohortData.cohort_size}):</strong>{" "}
                    {cohortData.alert}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-950 p-5 rounded-xl border border-slate-800">
                      <p className="text-xs text-slate-400">Avg Cohort Exhaustion Index</p>
                      <p className="text-3xl font-bold text-amber-400 mt-1">
                        {cohortData.avg_exhaustion_score} / 100
                      </p>
                    </div>
                    <div className="bg-slate-950 p-5 rounded-xl border border-slate-800">
                      <p className="text-xs text-slate-400">Cohort Reporting Sleep Disruption</p>
                      <p className="text-3xl font-bold text-amber-400 mt-1">
                        {cohortData.sleep_disruption_pct}%
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between bg-slate-950 border border-slate-800 p-4 rounded-xl">
                    <p className="text-sm text-slate-300">
                      Route high-drift students privately without exposing identities to administration:
                    </p>
                    <button
                      onClick={() => setVoucherSent(true)}
                      className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-500"
                    >
                      {voucherSent
                        ? "Anonymized Counseling Vouchers Issued"
                        : "Issue Zero-Knowledge Therapy Vouchers"}
                    </button>
                  </div>
                </div>
              )
            )}
          </section>
        )}
      </main>
    </div>
  );
}