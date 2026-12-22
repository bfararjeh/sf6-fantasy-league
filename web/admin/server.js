import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { getAdminClient } from "./db/adminClient.js";
import { appendEvent, listDistributions, listEvents } from "./services/eventHandler.js";
import { listPlayers, previewScores, submitScores } from "./services/scoreHandler.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");

export function isAllowedLocalHost(hostHeader) {
    if (!hostHeader) return false;
    const hostname = String(hostHeader).split(":")[0].toLowerCase();
    return hostname === "127.0.0.1" || hostname === "localhost";
}

export function isAllowedOrigin(originHeader) {
    // Same-origin non-browser tools (curl / Node fetch) omit Origin; browsers include it on POST.
    if (!originHeader) return true;
    try {
        const url = new URL(originHeader);
        return url.hostname === "127.0.0.1" || url.hostname === "localhost";
    } catch {
        return false;
    }
}

export function createAdminApp(clientProvider = getAdminClient) {
    const app = express();
    app.use(express.json({ limit: "1mb" }));

    // Localhost-only guard against DNS rebinding and cross-site requests
    app.use((req, res, next) => {
        if (!isAllowedLocalHost(req.headers.host)) {
            return res.status(403).json({ error: "Forbidden host" });
        }
        if (req.method !== "GET" && req.method !== "HEAD" && !isAllowedOrigin(req.headers.origin)) {
            return res.status(403).json({ error: "Forbidden origin" });
        }
        return next();
    });

    app.get("/api/health", (req, res) => {
        try {
            clientProvider();
            return res.json({ ok: true, configured: true });
        } catch (err) {
            return res.json({ ok: true, configured: false, error: err.message });
        }
    });

    app.get("/api/events", async (req, res) => {
        try {
            const events = await listEvents(clientProvider());
            return res.json({ events });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    });

    app.post("/api/events", async (req, res) => {
        try {
            const event = await appendEvent(clientProvider(), req.body ?? {});
            return res.status(201).json({ event });
        } catch (err) {
            return res.status(400).json({ error: err.message });
        }
    });

    app.get("/api/distributions", async (req, res) => {
        try {
            const distributions = await listDistributions(clientProvider());
            return res.json({ distributions });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    });

    app.get("/api/players", async (req, res) => {
        try {
            const players = await listPlayers(clientProvider());
            return res.json({ players });
        } catch (err) {
            return res.status(500).json({ error: err.message });
        }
    });

    app.post("/api/scores/preview", async (req, res) => {
        try {
            const preview = await previewScores(clientProvider(), req.body ?? {});
            return res.json(preview);
        } catch (err) {
            return res.status(400).json({ error: err.message });
        }
    });

    app.post("/api/scores/submit", async (req, res) => {
        try {
            const result = await submitScores(clientProvider(), req.body ?? {});
            return res.json(result);
        } catch (err) {
            return res.status(400).json({ error: err.message });
        }
    });

    app.use(express.static(PUBLIC_DIR));

    return app;
}

const isEntrypoint =
    process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
    const port = Number(process.env.ADMIN_PORT || 3002);
    const app = createAdminApp();
    app.listen(port, "127.0.0.1", () => {
        console.log(`SF6 Fantasy Admin running locally at http://127.0.0.1:${port}`);
    });
}
