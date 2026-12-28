/** Keep the reset dialog and the Admin route on the same password rules. */
export function resetPasswordIssue(value: unknown) {
	if (typeof value !== "string" || value.length < 8 || value.length > 128)
		return "length";
	if (!/[a-zA-Z]/.test(value)) return "letter";
	if (!/[0-9]/.test(value)) return "digit";
	return null;
}
