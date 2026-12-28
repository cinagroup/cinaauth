/** Use the same eligibility check for the list and the cancellation preflight. */
export function canCancelInvitation(
	invitation: { status?: unknown; expiresAt?: unknown },
	now = Date.now(),
) {
	const expiresAt = invitation.expiresAt;
	return (
		invitation.status === "pending" &&
		typeof expiresAt === "string" &&
		Date.parse(expiresAt) > now
	);
}
