import express from "express";
import hashRouter from "./routes/hash.js";
import clusterRouter from "./routes/cluster.js";

const app = express();
const port = process.env.PORT || 8080;

app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/hash", hashRouter);
app.use("/cluster", clusterRouter);

app.listen(port, () => {
  console.log(`Backend API listening on port ${port}`);
});

