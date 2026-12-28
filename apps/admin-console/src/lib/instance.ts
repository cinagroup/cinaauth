/** Public labels from the deployment. Never infer production from a request host. */
export function instanceInfo(
	environment?: string,
	name?: string,
	origin?: string,
) {
	let host = "";
	try {
		if (origin) host = new URL(origin).host;
	} catch {}
	return {
		environment:
			environment === "production" ||
			environment === "staging" ||
			environment === "local"
				? environment
				: "unknown",
		name: name?.trim().slice(0, 60) ?? "",
		host,
	};
}
