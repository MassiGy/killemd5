import React, { useEffect, useState } from "react";
import CryptoJS from "crypto-js";

const MODES = {
  gentle: 5000,
  normal: 2000,
  aggressive: 500,
};

async function apiRequest(path, options = {}) {
  console.log("API_URL: ", import.meta.env.VITE_API_URL);
  console.log("path: ", path);
  console.log("options: ", options);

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
  const [mode, setMode] = useState("gentle");
  const [autoRunning, setAutoRunning] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [clusterState, setClusterState] = useState(null);

  // Envoi manuel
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
            if (job.result) return job;
            try {
              const res = await apiRequest(`/hash/${job.id}`);
              return res.status === "processing" ? job : { ...job, result: res };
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
    console.log("autoRunning: ", autoRunning);
    console.log("mode: ", mode);
    if (!autoRunning) return;

    const delay = MODES[mode] || MODES.normal;

    const interval = setInterval(async () => {
      const randomText = Math.random().toString(36).slice(2, 6);
      const hash = CryptoJS.MD5(randomText).toString(CryptoJS.enc.Hex);

      console.log("auto send", delay, hash);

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
        <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
          <div>
            <label>
              <input
                type="radio"
                name="mode"
                value="gentle"
                checked={mode === "gentle"}
                onChange={() => setMode("gentle")}
              />
              Gentil (toutes les 5s)
            </label>
            <br />
            <label>
              <input
                type="radio"
                name="mode"
                value="normal"
                checked={mode === "normal"}
                onChange={() => setMode("normal")}
              />
              Normal (toutes les 2s)
            </label>
            <br />
            <label>
              <input
                type="radio"
                name="mode"
                value="aggressive"
                checked={mode === "aggressive"}
                onChange={() => setMode("aggressive")}
              />
              Agressif (toutes les 500ms)
            </label>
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
          <div style={{ display: "flex", gap: "2rem" }}>
            <div>
              <strong>Jobs en attente :</strong> {clusterState.pendingJobs}
            </div>
            <div>
              <strong>Workers actifs :</strong> {clusterState.workerReplicas}
            </div>
          </div>
        ) : (
          <p>Chargement de l’état du cluster…</p>
        )}
      </section>

      <section>
        <h2>Résultats</h2>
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

