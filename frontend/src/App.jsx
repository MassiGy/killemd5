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

  const sendManual = async () => {
    if (!hashInput) return;
    try {
      const data = await apiRequest("/hash/manual", {
        method: "POST",
        body: JSON.stringify({ hash: hashInput }),
      });
      setJobs((prev) => [...prev, { id: data.id, hash: hashInput }]);
      setHashInput("");
    } catch (e) {
      console.error(e);
      alert("Erreur lors de l'envoi du hash");
    }
  };

  useEffect(() => {
    const poll = async () => {
      // We use a functional update to peek at the latest jobs without 
      // needing jobs in the dependency array
      setJobs(currentJobs => {
        const pendingJobs = currentJobs.filter(j => !j.result);
        
        // If nothing to poll, return existing state to avoid re-render
        if (pendingJobs.length === 0) return currentJobs;
  
        // Trigger the API calls
        Promise.all(
          currentJobs.map(async (job) => {

            // if the job obj already has a result key
            // then skip
            if (job.result) return job;

            // otherwise, request the backend
            try {
              const res = await apiRequest(`/hash/${job.id}`);
              return res.status === "queued" ? job : { ...job, result: res };
            } catch {
              return job;
            }
          })
        ).then(updatedResults => {
          // Only update if something actually changed to prevent infinite loops
          setJobs(updatedResults);
        });
  
        return currentJobs; // Return current state while waiting for Promise
      });
    };
  
    const pollId = setInterval(poll, 2000);
    return () => clearInterval(pollId);
  }, []);

  useEffect(() => {
    // Monitoring cluster
    async function pollCluster() {
      try {
        const state = await apiRequest("/cluster/state");
        setClusterState(state);
      } catch (e) {
        console.error("cluster state error", e);
      }
    }

    pollCluster();
    let pollClusterId = setInterval(pollCluster, 5000);

    return () => {
      clearInterval(pollClusterId)
    }
  }, [])


  // Envoi auto de hash aléatoires selon le mode
  useEffect(() => {

    if (!autoRunning) return;

    const delay = MODES[mode] || MODES.normal;

    const interval = setInterval(async () => {
      const randomText = Math.random().toString(36).slice(2, 6);
      const hash = CryptoJS.MD5(randomText).toString(CryptoJS.enc.Hex);

      try {
        const res = await apiRequest("/hash/manual", {
          method: "POST",
          body: JSON.stringify({ hash }),
        });
        setJobs((prev) => [...prev, { id: res.id, hash }]);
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
        return j.result.found ? j.result.plaintext : "NOT_FOUND";
      })
      .join("\n");
    const ts = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "");
    downloadBlob(new Blob([inputsContent], { type: "text/plain" }), `export_inputs_${ts}.txt`);
    downloadBlob(new Blob([outputsContent], { type: "text/plain" }), `export_outputs_${ts}.txt`);
  };

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", padding: "1.5rem", maxWidth: 900, margin: "0 auto" }}>
      <h1>MD5 Swarm Dashboard</h1>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2>Envoi manuel de hash MD5</h2>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <input
            type="text"
            placeholder="Hash MD5"
            value={hashInput}
            onChange={(e) => setHashInput(e.target.value)}
            style={{ flex: 1, padding: "0.5rem" }}
          />
          <button onClick={sendManual} style={{ padding: "0.5rem 1rem" }}>
            Envoyer
          </button>
        </div>
      </section>

      <section style={{ marginBottom: "1.5rem" }}>
        <h2>Mode automatique</h2>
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

      <section style={{ marginBottom: "1.5rem" }}>
        <h2>État du cluster</h2>
        {clusterState ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div style={{ display: "flex", gap: "2rem" }}>
              <div>
                <strong>Jobs en attente :</strong> {clusterState.pendingJobs}
              </div>
              <div>
                <strong>Workers actifs :</strong> {clusterState.workerReplicas}
              </div>
            </div>
            {clusterState.scaler && (
              <div
                style={{
                  padding: "0.75rem 1rem",
                  background: "#f5f5f5",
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
          <p>Chargement de l'état du cluster…</p>
        )}
      </section>

      <section>
        <h2>Résultats</h2>
        {jobs.length > 0 && (
          <div style={{ marginBottom: "1rem" }}>
            <button
              onClick={handleExport}
              style={{ padding: "0.5rem 1rem" }}
            >
              Exporter (inputs + outputs)
            </button>
            <span style={{ marginLeft: "0.5rem", fontSize: "0.9rem", color: "#666" }}>
              Télécharge deux fichiers : hashes (inputs) et résultats (outputs), un élément par ligne, même ordre.
            </span>
          </div>
        )}
        {jobs.length === 0 ? (
          <p>Aucun job pour le moment.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccc" }}>ID</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccc" }}>Hash</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccc" }}>Statut</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccc" }}>Plaintext</th>
                <th style={{ textAlign: "left", borderBottom: "1px solid #ccc" }}>Temps (ms)</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td style={{ padding: "0.25rem 0.5rem" }}>{job.id.slice(0, 8)}…</td>
                  <td style={{ padding: "0.25rem 0.5rem" }}>{job.hash}</td>
                  <td style={{ padding: "0.25rem 0.5rem" }}>
                    {job.result
                      ? job.result.found
                        ? "Trouvé"
                        : "Échec"
                      : "En cours / en file"}
                  </td>
                  <td style={{ padding: "0.25rem 0.5rem" }}>
                    {job.result?.plaintext ?? "-"}
                  </td>
                  <td style={{ padding: "0.25rem 0.5rem" }}>
                    {job.result?.elapsedMs ?? "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

export default App;

