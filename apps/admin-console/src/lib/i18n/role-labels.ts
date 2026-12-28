type Translate = (key: string) => string;

/** Only translate built-in user roles. Preserve custom roles and role lists. */
export function userRoleLabel(role: string, t: Translate) {
	return role === "user" || role === "security_admin" || role === "super_admin"
		? t(`users.role.${role}`)
		: role;
}

/** Organization role names have a separate namespace from account roles. */
export function organizationRoleLabel(role: string, t: Translate) {
	return role === "owner" || role === "admin" || role === "member"
		? t(`organizations.role.${role}`)
		: role;
}
