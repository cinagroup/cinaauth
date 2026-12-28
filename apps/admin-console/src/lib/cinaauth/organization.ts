import { cinaauthFetch } from "./client";
import type { StandardResponse } from "./types";

type OrganizationTeam = { id: string; organizationId: string; name: string };
type TeamMember = { id: string; teamId: string; userId: string };

/** Keep team reads scoped to the organization selected in the Admin URL. */
export const listOrganizationTeams = (organizationId: string, cookie: string) =>
	cinaauthFetch<OrganizationTeam[]>(
		`/organization/list-teams?${new URLSearchParams({ organizationId })}`,
		{ cookie },
	);

/** Resolve membership IDs only after checking the team's organization. */
export async function listOrganizationTeamMembers(
	organizationId: string,
	teamId: string,
	cookie: string,
): Promise<StandardResponse<TeamMember[]>> {
	const teams = await listOrganizationTeams(organizationId, cookie);
	if (!teams.ok) return { ok: false, error: teams.error };
	if (
		!teams.data?.some(
			(team) => team.id === teamId && team.organizationId === organizationId,
		)
	) {
		return organizationResourceNotFound();
	}
	const members = await cinaauthFetch<TeamMember[]>(
		`/organization/list-team-members?${new URLSearchParams({ teamId })}`,
		{ cookie },
	);
	if (!members.ok && members.error?.code === "USER_IS_NOT_A_MEMBER_OF_THE_TEAM")
		return {
			ok: false,
			error: {
				code: "TEAM_MEMBERSHIP_REQUIRED",
				status: 403,
				message: "Team membership required",
			},
		};
	if (members.ok && !Array.isArray(members.data))
		return {
			ok: false,
			error: {
				code: "INVALID_MEMBERS",
				status: 502,
				message: "Invalid members response",
			},
		};
	return members;
}

/** Do not reveal resources outside the selected organization. */
export function organizationResourceNotFound(): StandardResponse<never> {
	return {
		ok: false,
		error: {
			code: "NOT_FOUND",
			message: "Organization resource not found",
			status: 404,
		},
	};
}
