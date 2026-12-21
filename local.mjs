import app from "./index.js";
const env = process.env;
app.listen(env.PORT || 3000, env.HOST || "127.0.0.1", () =>
  console.log("Drift running at http://localhost:" + (env.PORT || 3000)),
);
