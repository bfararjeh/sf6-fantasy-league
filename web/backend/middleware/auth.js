import { getSupabaseClient } from "../db/supabaseClient.js";
import { BaseService } from "../services/baseService.js";

/**
 * Validates Bearer access token and attaches a per-request BaseService to req.
 */
export async function requireAuth(req, res, next) {
	try {
		const authHeader = req.headers.authorization || "";
		if (!authHeader.startsWith("Bearer ")) {
			return res.status(401).json({ error: "Unauthorized" });
		}

		const accessToken = authHeader.slice(7).trim();
		const refreshToken = req.headers["x-refresh-token"] || null;
		if (!accessToken) {
			return res.status(401).json({ error: "Unauthorized" });
		}

		const supabase = getSupabaseClient(accessToken);
		const { data, error } = await supabase.auth.getUser(accessToken);

		if (error || !data?.user) {
			return res.status(401).json({ error: "Unauthorized" });
		}

		req.baseService = new BaseService(
			supabase,
			data.user.id,
			accessToken,
			refreshToken
		);
		next();
	} catch (err) {
		return res.status(401).json({ error: err.message || "Unauthorized" });
	}
}
