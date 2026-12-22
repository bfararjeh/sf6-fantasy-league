import assert from "node:assert/strict";
import test from "node:test";
import {
    computeRankPoints,
    matchPlayers,
    parsePlayerInput,
    stripSponsorPrefix
} from "../lib/fuzzyMatcher.js";
import { buildEventTimestamps } from "../services/eventHandler.js";
import { createAdminApp, isAllowedLocalHost, isAllowedOrigin } from "../server.js";

test("stripSponsorPrefix removes common FGC team tags", () => {
    assert.equal(stripSponsorPrefix("REJECT | AngryBird"), "AngryBird");
    assert.equal(stripSponsorPrefix("DFM/Itabashi Zangief"), "Itabashi Zangief");
    assert.equal(stripSponsorPrefix("[ZETA] Tokido"), "Tokido");
    assert.equal(stripSponsorPrefix("MenaRD"), "MenaRD");
});

test("parsePlayerInput parses lines and strips leading placement numbers", () => {
    const parsed = parsePlayerInput("1. REJECT | AngryBird\n2) MenaRD\n\n3 - Punk\n4 Tokido");
    assert.deepEqual(parsed, ["REJECT | AngryBird", "MenaRD", "Punk", "Tokido"]);
});

test("computeRankPoints maps placement to nearest lower/equal tier cutoff", () => {
    const dist = { "1": 1000, "2": 700, "3": 500, "5": 350, "9": 200 };
    assert.deepEqual(computeRankPoints(1, dist), { applicableRank: 1, points: 1000 });
    assert.deepEqual(computeRankPoints(4, dist), { applicableRank: 3, points: 500 });
    assert.deepEqual(computeRankPoints(7, dist), { applicableRank: 5, points: 350 });
    assert.deepEqual(computeRankPoints(12, dist), { applicableRank: 9, points: 200 });
});

test("matchPlayers distinguishes exact, fuzzy, and new players", () => {
    const dbPlayers = [
        { name: "AngryBird", region: "EMEA", cum_points: 1000 },
        { name: "MenaRD", region: "NA", cum_points: 900 },
        { name: "XiaoHai", region: "APAC", cum_points: 850 }
    ];
    const dist = { "1": 400, "2": 250, "3": 150, "5": 80 };

    const results = matchPlayers(["REJECT | AngryBird", "Xiao Hai", "BrandNewKid"], dbPlayers, dist);
    assert.equal(results[0].status, "exact");
    assert.equal(results[0].matchedName, "AngryBird");
    assert.equal(results[0].points, 400);

    assert.equal(results[1].status, "fuzzy");
    assert.equal(results[1].matchedName, "XiaoHai");
    assert.equal(results[1].points, 250);

    assert.equal(results[2].status, "new");
    assert.equal(results[2].matchedName, "BrandNewKid");
    assert.equal(results[2].points, 150);
});

test("buildEventTimestamps supports DD-MM-YYYY and YYYY-MM-DD with offset", () => {
    const res = buildEventTimestamps("15-05-2026", "17-05-2026", "+09:00");
    assert.deepEqual(res, {
        startWeekend: "2026-05-15T00:00:00+09:00",
        endDate: "2026-05-17T23:59:59+09:00"
    });
    assert.throws(() => buildEventTimestamps("2026-05-18", "2026-05-16", "+00:00"));
});

test("localhost and origin security helpers reject non-local hosts and origins", async () => {
    assert.equal(isAllowedLocalHost("127.0.0.1:3002"), true);
    assert.equal(isAllowedLocalHost("localhost:3002"), true);
    assert.equal(isAllowedLocalHost("evil.example:3002"), false);

    assert.equal(isAllowedOrigin("http://127.0.0.1:3002"), true);
    assert.equal(isAllowedOrigin("http://localhost:3002"), true);
    assert.equal(isAllowedOrigin("https://evil.example"), false);

    const app = createAdminApp(() => {
        throw new Error("stub");
    });
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address();

    try {
        const okRes = await fetch(`http://127.0.0.1:${port}/api/health`);
        assert.equal(okRes.status, 200);

        const badOriginRes = await fetch(`http://127.0.0.1:${port}/api/scores/preview`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Origin: "https://evil.example"
            },
            body: JSON.stringify({ eventId: 1, rawText: "Tokido" })
        });
        assert.equal(badOriginRes.status, 403);
    } finally {
        server.close();
    }
});
