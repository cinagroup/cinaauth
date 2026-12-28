"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RoleGuard } from "@/components/role-guard";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchAdminResponse } from "@/lib/client-api";
import { useI18n } from "@/lib/i18n/i18n-context";
import { resetPasswordIssue } from "@/lib/reset-password";
import { BanDialog } from "./ban-dialog";

/** Role-gated action buttons for a user (ban/delete/reset-2fa). */
export function UserActions(props: UserActionProps) {
	return <TargetActions key={props.userId} {...props} />;
}
type UserActionProps = {
	userId: string;
	banned: boolean;
	role: string;
	twoFactorEnabled?: boolean;
};
function TargetActions({
	userId,
	banned,
	role,
	twoFactorEnabled,
}: UserActionProps) {
	const { t } = useI18n();
	const qc = useQueryClient();
	const [newPassword, setNewPassword] = useState("");

	// Refresh this user's detail query (and the list) so status badges and
	// the actions row reflect the change without a jarring full-page reload.
	const refreshUser = () =>
		Promise.all([
			qc.invalidateQueries({ queryKey: ["user", userId] }),
			qc.invalidateQueries({ queryKey: ["users"] }),
		]);

	const issue = resetPasswordIssue(newPassword);
	const resetPassword = async () => {
		if (issue) return false;
		const r = await fetchAdminResponse(
			`/api/admin/users/${userId}/reset-password`,
			{
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ newPassword }),
			},
		);
		if (r.ok) {
			toast.success(t("toast.passwordReset"));
			setNewPassword("");
			return true;
		} else {
			toast.error(t("toast.saveFailed"));
			return false;
		}
	};
	const remove = async () => {
		const r = await fetchAdminResponse(`/api/admin/users/${userId}`, {
			method: "DELETE",
		});
		if (r.ok) {
			toast.success(t("toast.deleted"));
			window.location.href = "/users";
			return true;
		} else {
			toast.error(t("toast.deleteFailed"));
			return false;
		}
	};

	return (
		<div className="flex flex-wrap items-center gap-2">
			<RoleGuard allow={["super_admin", "security_admin"]}>
				{banned ? (
					<Button
						variant="secondary"
						size="sm"
						onClick={async () => {
							const r = await fetchAdminResponse(
								`/api/admin/users/${userId}/unban`,
								{
									method: "POST",
								},
							);
							if (r.ok) {
								toast.success(t("toast.unbanned"));
								await refreshUser();
							} else {
								toast.error(t("toast.actionFailed"));
							}
						}}
					>
						{t("userDetail.actions.unban")}
					</Button>
				) : (
					<BanDialog userId={userId} />
				)}
			</RoleGuard>
			<RoleGuard allow={["super_admin"]}>
				<ConfirmDialog
					trigger={
						<Button variant="outline" size="sm">
							{t("userDetail.actions.resetPassword")}
						</Button>
					}
					title={t("userDetail.resetPassword.title")}
					description={t("userDetail.resetPassword.hint")}
					confirmText={t("userDetail.resetPassword.confirm")}
					onConfirm={resetPassword}
					confirmDisabled={!!issue}
					onDismiss={() => setNewPassword("")}
				>
					<div className="space-y-1.5">
						<Label htmlFor="new-password">
							{t("userDetail.resetPassword.label")}
						</Label>
						<Input
							id="new-password"
							type="password"
							required
							minLength={8}
							autoComplete="new-password"
							aria-describedby="password-rules"
							value={newPassword}
							onChange={(e) => setNewPassword(e.target.value)}
							placeholder={t("userDetail.resetPassword.placeholder")}
						/>
						<p
							id="password-rules"
							aria-live="polite"
							className="text-xs text-body"
						>
							{t("password.rules")}{" "}
							{newPassword && issue ? t("password." + issue) : null}
						</p>
					</div>
				</ConfirmDialog>
			</RoleGuard>
			{twoFactorEnabled && (
				<RoleGuard allow={["super_admin"]}>
					<ConfirmDialog
						trigger={
							<Button variant="outline" size="sm">
								{t("userDetail.actions.reset2fa")}
							</Button>
						}
						title={t("userDetail.actions.reset2fa")}
						description={t("userDetail.reset2fa.hint")}
						danger
						confirmText={t("userDetail.reset2fa.confirm")}
						onConfirm={async () => {
							const r = await fetchAdminResponse(
								`/api/admin/users/${userId}/reset-2fa`,
								{
									method: "POST",
								},
							);
							if (r.ok) {
								toast.success(t("toast.reset2fa"));
								await refreshUser();
								return true;
							} else {
								toast.error(t("toast.saveFailed"));
								return false;
							}
						}}
					/>
				</RoleGuard>
			)}
			<RoleGuard allow={["super_admin"]}>
				<ConfirmDialog
					trigger={
						<Button
							variant="outline"
							size="sm"
							disabled={role === "super_admin" || role === "security_admin"}
							title={
								role === "super_admin" || role === "security_admin"
									? t("userDetail.actions.impersonateBlocked")
									: undefined
							}
						>
							{t("userDetail.actions.impersonate")}
						</Button>
					}
					title={t("userDetail.actions.impersonate")}
					description={t("userDetail.impersonate.hint")}
					confirmText={t("userDetail.impersonate.start")}
					onConfirm={async () => {
						const r = await fetchAdminResponse(
							`/api/admin/users/${userId}/impersonate`,
							{
								method: "POST",
							},
						);
						if (r.ok) {
							toast.success(t("toast.impersonating"));
							window.location.assign("/me");
							return true;
						} else {
							toast.error(t("toast.actionFailed"));
							return false;
						}
					}}
				/>
			</RoleGuard>
			<RoleGuard allow={["super_admin"]}>
				<ConfirmDialog
					trigger={
						<Button variant="danger" size="sm">
							{t("common.delete")}
						</Button>
					}
					title={t("userDetail.delete.title")}
					description={t("userDetail.delete.confirm")}
					danger
					confirmText={t("userDetail.delete.permanent")}
					confirmationText={userId}
					confirmationLabel={t("common.typeToConfirm", { value: userId })}
					onConfirm={remove}
				/>
			</RoleGuard>

			{/* Send verification (email / phone OTP) */}
			<RoleGuard allow={["super_admin", "security_admin"]}>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button variant="ghost" size="sm">
							{t("userDetail.actions.sendVerification")}
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem
							onClick={async () => {
								const r = await fetchAdminResponse(
									`/api/admin/users/${userId}/send-verification`,
									{
										method: "POST",
										headers: { "content-type": "application/json" },
										body: JSON.stringify({ type: "email-otp" }),
									},
								);
								if (r.ok) toast.success(t("toast.otpSent"));
								else toast.error(t("toast.saveFailed"));
							}}
						>
							{t("userDetail.sendVerification.emailOTP")}
						</DropdownMenuItem>
						<DropdownMenuItem
							onClick={async () => {
								const r = await fetchAdminResponse(
									`/api/admin/users/${userId}/send-verification`,
									{
										method: "POST",
										headers: { "content-type": "application/json" },
										body: JSON.stringify({ type: "phone-number" }),
									},
								);
								if (r.ok) toast.success(t("toast.otpSent"));
								else toast.error(t("toast.saveFailed"));
							}}
						>
							{t("userDetail.sendVerification.phoneNumber")}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</RoleGuard>
		</div>
	);
}
