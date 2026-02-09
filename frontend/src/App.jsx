import React, { useEffect, useState } from "react";
import CryptoJS from "crypto-js";

const MODES = {
  veryGentle: 5000,   // nice for quick debugging
  gentle: 3000,
  normal: 1500,
  fast: 1000,
  aggressive: 500,
  veryAggressive: 250,
};

const MODE_KEYS = ["veryGentle", "gentle", "normal", "fast", "aggressive", "veryAggressive"];
const intervalLabel = (ms) => (ms >= 1000 ? `${ms / 1000}s` : `${ms}ms`);

const CLUSTER_POLL_INTERVAL_MS = 5000;
const CLUSTER_COUNTDOWN_SECS = Math.ceil(CLUSTER_POLL_INTERVAL_MS / 1000);  // for good animation/UX

const MODE_LABELS = {
  veryGentle: `Très gentil (${intervalLabel(MODES.veryGentle)})`,
  gentle: `Gentil (${intervalLabel(MODES.gentle)})`,
  normal: `Normal (${intervalLabel(MODES.normal)})`,
  fast: `Rapide (${intervalLabel(MODES.fast)})`,
  aggressive: `Agressif (${intervalLabel(MODES.aggressive)})`,
  veryAggressive: `Très agressif (${intervalLabel(MODES.veryAggressive)})`,
};

async function apiRequest(path, options = {}) {
  const res = await fetch(`${import.meta.env.VITE_API_URL || "http://localhost:8080"}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(body || res.statusText);
  }
  return res.json();
}

function App() {
  const [hashInput, setHashInput] = useState("");
  
  const [modeStep, setModeStep] = useState(2); // default: normal (2s)
  const mode = MODE_KEYS[modeStep];
  
  const [autoRunning, setAutoRunning] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [clusterState, setClusterState] = useState(null);
 
  // for good UX/annimations
  const [clusterCountdown, setClusterCountdown] = useState(CLUSTER_COUNTDOWN_SECS);
  const [sendingHash, setSendingHash] = useState(false);

  const sendManual = async () => {
    if (!hashInput) return;
    setSendingHash(true);
    try {
      await apiRequest("/hash/manual", {
        method: "POST",
        body: JSON.stringify({ hash: hashInput, source: "frontend" }),
      });
      setHashInput("");
      // Jobs list is refreshed by GET /cluster/jobs poll
    } catch (e) {
      console.error(e);
      alert("Erreur lors de l'envoi du hash");
    } finally {
      setSendingHash(false);
    }
  };

  useEffect(() => {
    async function pollJobs() {
      try {
        const data = await apiRequest("/cluster/jobs");
        setJobs(
          data.map((j) => ({
            id: j.id,
            hash: j.hash,
            source: j.source ?? "frontend",
            result:
              j.status === "done" || j.status === "failed"
                ? {
                    found: j.found,
                    plaintext: j.plaintext ?? null,
                    elapsedMs: j.elapsedMs,
                  }
                : undefined,
          }))
        );
      } catch (e) {
        console.error("cluster jobs error", e);
      }
    }
    pollJobs();
    const pollJobsId = setInterval(pollJobs, CLUSTER_POLL_INTERVAL_MS);
    return () => clearInterval(pollJobsId);
  }, []);

  useEffect(() => {
    async function pollCluster() {
      try {
        const state = await apiRequest("/cluster/state");
        setClusterState(state);
        setClusterCountdown(CLUSTER_COUNTDOWN_SECS);
      } catch (e) {
        console.error("cluster state error", e);
      }
    }

    pollCluster();
    const pollClusterId = setInterval(pollCluster, CLUSTER_POLL_INTERVAL_MS);
    return () => clearInterval(pollClusterId);
  }, []);

  // Countdown display: tick every second (resets to CLUSTER_COUNTDOWN_SECS after 0)
  useEffect(() => {
    if (clusterState == null) return;
  
    // Update our count down every second.
    const t = setInterval(() => {
      setClusterCountdown((c) => (c <= 0 ? CLUSTER_COUNTDOWN_SECS : c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [clusterState]);


  // Envoi auto de hash aléatoires selon le mode
  useEffect(() => {

    if (!autoRunning) return;

    const delay = MODES[mode] || MODES.normal;

    const interval = setInterval(async () => {
      const randomText = Math.random().toString(36).slice(2, 6);
      const hash = CryptoJS.MD5(randomText).toString(CryptoJS.enc.Hex);

      try {
        await apiRequest("/hash/manual", {
          method: "POST",
          body: JSON.stringify({ hash }),
        });
        // Jobs list is refreshed by GET /cluster/jobs poll
      } catch (e) {
        console.error("auto send error", e);
      }
    }, delay);

    return () => clearInterval(interval);

  }, [autoRunning, mode]);

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    if (jobs.length === 0) {
      alert("Aucun job à exporter.");
      return;
    }
    const inputsContent = jobs.map((j) => j.hash).join("\n");
    const outputsContent = jobs
      .map((j) => {
        if (!j.result) return "PENDING";
        return j.result.found ? (j.result.plaintext ?? "") : "NOT_FOUND";
      })
      .join("\n");
    const ts = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
    downloadBlob(new Blob([inputsContent], { type: "text/plain" }), `export_inputs_${ts}.txt`);
    downloadBlob(new Blob([outputsContent], { type: "text/plain" }), `export_outputs_${ts}.txt`);
  };

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", padding: "1.5rem", maxWidth: 900, margin: "0 auto" }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
      `}</style>
      <h1>MD5 Swarm Dashboard</h1>

      <section
        style={{
          marginBottom: "1.5rem",
          padding: "1.25rem",
          background: "#fafafa",
          borderRadius: "8px",
          border: "1px solid #e8e8e8",
        }}
      >
        <h2 style={{ marginTop: 0, marginBottom: "0.75rem" }}>Envoi manuel de hash MD5</h2>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <input
            type="text"
            placeholder="Hash MD5"
            value={hashInput}
            onChange={(e) => setHashInput(e.target.value)}
            disabled={sendingHash}
            style={{
              flex: 1,
              padding: "0.5rem 0.75rem",
              borderRadius: "6px",
              border: "1px solid #ccc",
              fontSize: "1rem",
            }}
          />
          <button
            onClick={sendManual}
            disabled={sendingHash || !hashInput.trim()}
            style={{
              padding: "0.5rem 1rem",
              borderRadius: "6px",
              border: "1px solid #333",
              background: sendingHash ? "#ccc" : "#333",
              color: "#fff",
              cursor: sendingHash ? "not-allowed" : "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            {sendingHash && (
              <span
                style={{
                  width: 14,
                  height: 14,
                  border: "2px solid rgba(255,255,255,0.3)",
                  borderTopColor: "#fff",
                  borderRadius: "50%",
                  animation: "spin 0.8s linear infinite",
                  display: "inline-block",
                }}
              />
            )}
            {sendingHash ? "Envoi…" : "Envoyer"}
          </button>
        </div>
      </section>

      <section
        style={{
          marginBottom: "1.5rem",
          padding: "1.25rem",
          background: "#fafafa",
          borderRadius: "8px",
          border: "1px solid #e8e8e8",
        }}
      >
        <h2 style={{ marginTop: 0, marginBottom: "0.75rem" }}>Mode automatique</h2>
        <div style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              border: "1px solid #ccc",
              borderRadius: "6px",
              padding: "0.25rem",
              background: "#f9f9f9",
            }}
          >
            <button
              type="button"
              onClick={() => setModeStep((s) => Math.max(0, s - 1))}
              disabled={modeStep === 0}
              aria-label="Mode plus lent"
              style={{
                width: 36,
                height: 36,
                fontSize: "1.25rem",
                lineHeight: 1,
                border: "1px solid #ccc",
                borderRadius: "4px",
                background: modeStep === 0 ? "#eee" : "#fff",
                cursor: modeStep === 0 ? "not-allowed" : "pointer",
                color: modeStep === 0 ? "#999" : "#333",
              }}
            >
              −
            </button>
            <span
              style={{
                minWidth: 220,
                textAlign: "center",
                fontWeight: 500,
              }}
            >
              {MODE_LABELS[mode]}
            </span>
            <button
              type="button"
              onClick={() => setModeStep((s) => Math.min(MODE_KEYS.length - 1, s + 1))}
              disabled={modeStep === MODE_KEYS.length - 1}
              aria-label="Mode plus rapide"
              style={{
                width: 36,
                height: 36,
                fontSize: "1.25rem",
                lineHeight: 1,
                border: "1px solid #ccc",
                borderRadius: "4px",
                background: modeStep === MODE_KEYS.length - 1 ? "#eee" : "#fff",
                cursor: modeStep === MODE_KEYS.length - 1 ? "not-allowed" : "pointer",
                color: modeStep === MODE_KEYS.length - 1 ? "#999" : "#333",
              }}
            >
              +
            </button>
          </div>
          <button
            onClick={() => setAutoRunning((v) => !v)}
            style={{ padding: "0.5rem 1rem" }}
          >
            {autoRunning ? "Arrêter" : "Démarrer"}
          </button>
        </div>
      </section>

      <section
        style={{
          marginBottom: "1.5rem",
          padding: "1.25rem",
          background: "#fafafa",
          borderRadius: "8px",
          border: "1px solid #e8e8e8",
        }}
      >
        <h2 style={{ marginTop: 0, marginBottom: "0.75rem" }}>État du cluster</h2>
        {clusterState ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div style={{ display: "flex", gap: "2rem", alignItems: "center", flexWrap: "wrap" }}>
              <div>
                <strong>Jobs en attente :</strong> {clusterState.pendingJobs}
              </div>
              <div>
                <strong>Workers actifs :</strong> {clusterState.workerReplicas}
              </div>
              <div
                style={{
                  fontSize: "0.95rem",
                  color: "#555",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <span
                  style={{
                    display: "inline-block",
                    width: "6px",
                    height: "6px",
                    borderRadius: "50%",
                    background: "#22c55e",
                    animation: "pulse 2s ease-in-out infinite",
                  }}
                />
                Rafraîchissement du cluster dans {clusterCountdown} seconde{clusterCountdown !== 1 ? "s" : ""}
              </div>
            </div>
            {clusterState.scaler && (
              <div
                style={{
                  padding: "0.75rem 1rem",
                  background: "#f0f0f0",
                  borderRadius: "6px",
                  border: "1px solid #e0e0e0",
                }}
              >
                <strong style={{ display: "block", marginBottom: "0.5rem" }}>
                  Config scaler
                </strong>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
                    gap: "0.5rem",
                    fontSize: "0.9rem",
                  }}
                >
                  <span>
                    Etat: {clusterState.scaler.enabled ? "Activé" : "Désactivé"}
                  </span>
                  <span>Intervalle de scan: {clusterState.scaler.intervalMs / 1000}s</span>
                  <span>
                    Réplicas : {clusterState.scaler.minReplicas} – {clusterState.scaler.maxReplicas}
                  </span>
                  <span>
                    Scale up si jobs/worker ≥ {clusterState.scaler.scaleUpWhenJobsPerWorkerAbove}
                  </span>
                  <span>
                    Scale down si jobs/worker ≤ {clusterState.scaler.scaleDownWhenJobsPerWorkerBelow}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <span
              style={{
                width: 20,
                height: 20,
                border: "2px solid #e0e0e0",
                borderTopColor: "#333",
                borderRadius: "50%",
                animation: "spin 0.8s linear infinite",
              }}
            />
            <span>Chargement de l'état du cluster…</span>
          </div>
        )}
      </section>

      <section
        style={{
          padding: "1.25rem",
          background: "#fafafa",
          borderRadius: "8px",
          border: "1px solid #e8e8e8",
        }}
      >
        <h2 style={{ marginTop: 0, marginBottom: "0.75rem" }}>Résultats</h2>
        {jobs.length > 0 && (
          <div style={{ marginBottom: "1rem", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" }}>
            <button
              onClick={handleExport}
              style={{
                padding: "0.5rem 1rem",
                borderRadius: "6px",
                border: "1px solid #333",
                background: "#333",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              Exporter (inputs + outputs)
            </button>
            <span style={{ fontSize: "0.95rem", color: "#666" }}>
              Télécharge deux fichiers : hashes (inputs) et résultats (outputs), un élément par ligne, même ordre.
            </span>
            {jobs.some((j) => !j.result) && (
              <span style={{ fontSize: "0.95rem", color: "#888", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                <br />
                <span
                  style={{
                    width: "6px",
                    height: "6px",
                    borderRadius: "50%",
                    background: "#f59e0b",
                    animation: "pulse 2s ease-in-out infinite",
                    display: "inline-block",
                  }}
                />
                {jobs.filter((j) => !j.result).length} job(s) en cours
              </span>
            )}
          </div>
        )}
        {jobs.length === 0 ? (
          <p style={{ color: "#666", margin: 0 }}>Aucun job pour le moment.</p>
        ) : (
          <div style={{ overflowX: "auto", borderRadius: "6px", border: "1px solid #e0e0e0" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "#f0f0f0" }}>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", borderBottom: "1px solid #e0e0e0" }}>ID</th>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", borderBottom: "1px solid #e0e0e0" }}>Hash</th>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", borderBottom: "1px solid #e0e0e0" }}>Source</th>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", borderBottom: "1px solid #e0e0e0" }}>Statut</th>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", borderBottom: "1px solid #e0e0e0" }}>Plaintext</th>
                  <th style={{ textAlign: "left", padding: "0.5rem 0.75rem", borderBottom: "1px solid #e0e0e0" }}>Temps (ms)</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr
                    key={job.id}
                    style={{
                      background: job.result ? "#fff" : "#fefce8",
                      borderLeft: job.source === "tester" ? "3px solid #ea580c" : "3px solid #2563eb",
                    }}
                  >
                    <td style={{ padding: "0.4rem 0.75rem", borderBottom: "1px solid #eee" }}>{job.id.slice(0, 8)}…</td>
                    <td style={{ padding: "0.4rem 0.75rem", borderBottom: "1px solid #eee", fontFamily: "monospace", fontSize: "0.9rem" }}>{job.hash}</td>
                    <td style={{ padding: "0.4rem 0.75rem", borderBottom: "1px solid #eee" }}>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "0.2rem 0.5rem",
                          borderRadius: "4px",
                          fontSize: "0.85rem",
                          fontWeight: 500,
                          background: job.source === "tester" ? "#ffedd5" : "#dbeafe",
                          color: job.source === "tester" ? "#9a3412" : "#1e40af",
                        }}
                      >
                        {job.source === "tester" ? "Tester" : "Frontend"}
                      </span>
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem", borderBottom: "1px solid #eee" }}>
                      {job.result
                        ? job.result.found
                          ? "Trouvé"
                          : "Échec"
                        : "En cours / en file"}
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem", borderBottom: "1px solid #eee" }}>
                      {job.result?.plaintext ?? "-"}
                    </td>
                    <td style={{ padding: "0.4rem 0.75rem", borderBottom: "1px solid #eee" }}>
                      {job.result?.elapsedMs ?? "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default App;

