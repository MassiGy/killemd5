import express from "express";
import cors from "cors";
import hashRouter from "./routes/hash.js";
import clusterRouter from "./routes/cluster.js";
import testerRouter from "./routes/tester.js";
import { startScaler } from "./services/scaler.js";
import { PORT, SCALER_ENABLED } from "./config.js";

const app = express();

/**
 * @todo:
 * use helmet for server wide input sanitization
 */


/**@note */
// this is too permessive, but it is not a real world project so....we do not care as much!
// ideally, the best thing to do is to pin point the exact adresse of the frontend server,
// but this also means that we have to pass it as an env var for the backend server as well, (we can't hardcode it)
app.use(cors({origin: "*"}));   
app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/hash", hashRouter);
app.use("/cluster", clusterRouter);
app.use("/tester", testerRouter);

app.listen(PORT, () => {
  console.log(`Backend API listening on port ${PORT}`);
  if (SCALER_ENABLED) {
    startScaler();
  }
});

