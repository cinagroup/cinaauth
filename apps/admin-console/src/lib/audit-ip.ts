/** The Admin API and CSV retain at most two address components. */
export function maskAuditIp(ip: unknown): string {
	if (ip == null || ip === "") return "";
	if (typeof ip !== "string") return "x";
	if (
		/^(?:\d{1,3}\.\d{1,3}\.x\.x|(?:[a-f\d]{1,4}:[a-f\d]{1,4})?::x)$/i.test(ip)
	)
		return ip;
	if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) {
		const parts = ip.split(".");
		if (parts.every((p) => Number(p) <= 255 && String(Number(p)) === p))
			return parts.slice(0, 2).join(".") + ".x.x";
	}
	if (ip.includes(":") && /^[a-f\d:.]+$/i.test(ip)) {
		try {
			const [a, b] = new URL("http://[" + ip + "]/").hostname
				.slice(1, -1)
				.split(":");
			return a && b ? a + ":" + b + "::x" : "::x";
		} catch {
			return "x";
		}
	}
	return "x";
}
