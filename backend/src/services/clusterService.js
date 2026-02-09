/**
 * Shared logic for scaling the worker service in Docker Swarm.
 * Used by POST /cluster/scale and by the automatic scaler.
 * @param {import("dockerode")} docker - Dockerode instance
 * @param {string} workerServiceName - Name of the worker service (e.g. md5_hash_worker)
 * @param {number} desiredReplicas - Desired replica count
 * @returns {Promise<{ ok: boolean, workerReplicas?: number, reason?: string, error?: string }>}
 */
export async function scaleToReplicas(docker, workerServiceInfo, desiredReplicas) {
  try {
    const workerService = docker.getService(workerServiceInfo.ID);
    const spec = { ...workerServiceInfo.Spec };
    spec.Mode = spec.Mode || {};
    spec.Mode.Replicated = spec.Mode.Replicated || {};
    spec.Mode.Replicated.Replicas = desiredReplicas;

    await workerService.update({
      version: workerServiceInfo.Version.Index,
      ...spec,
    });

    return { ok: true, workerReplicas: desiredReplicas };
  } catch (err) {
    const msg = err?.message || String(err);
    if (msg.includes("not a swarm manager") || msg.includes("This node is not a swarm manager")) {
      return { ok: false, reason: "not_swarm" };
    }
    return { ok: false, reason: "error", error: msg };
  }
}
