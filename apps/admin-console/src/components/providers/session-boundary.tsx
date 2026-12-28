"use client";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { checkSession, confirmSignOut } from "@/lib/cinaauth/sign-out";
import type { AdminSession } from "@/lib/cinaauth/types";
import { useI18n } from "@/lib/i18n/i18n-context";
import { clearLists } from "@/lib/list-state";
import { storePendingBatch } from "@/lib/pending-batch";

const LOGOUT = "cinaadmin:session-ended";
const SignOut = createContext<() => void>(() => {});
export const useSignOut = () => useContext(SignOut);

/** Hide the previous identity, including dialogs in portals, before restoring a page. */
export function SessionBoundary({ children }: { children: ReactNode }) {
	const client = useQueryClient();
	const { t } = useI18n();
	const [state, setState] = useState<
		"ready" | "pending" | "failed" | "unavailable"
	>("ready");
	const busy = useRef(false);
	const generation = useRef(0);
	const channel = useRef<BroadcastChannel | null>(null);

	const finish = useCallback(
		(broadcast: boolean) => {
			busy.current = true;
			generation.current++;
			setState("pending");
			storePendingBatch();
			clearLists();
			client.clear();
			toast.dismiss();
			if (broadcast) {
				try {
					channel.current?.postMessage(LOGOUT);
				} catch {}
				try {
					localStorage.setItem(LOGOUT, crypto.randomUUID());
				} catch {}
			}
			window.location.replace("/login");
		},
		[client],
	);

	async function signOut() {
		if (busy.current) return;
		busy.current = true;
		generation.current++;
		setState("pending");
		toast.dismiss();
		if (await confirmSignOut()) {
			finish(true);
			return;
		}
		busy.current = false;
		setState("failed");
	}

	useEffect(() => {
		const onStorage = (event: StorageEvent) => {
			if (event.key === LOGOUT && event.newValue) finish(false);
		};
		try {
			const bus = new BroadcastChannel(LOGOUT);
			bus.onmessage = (e) => {
				if (e.data === LOGOUT) finish(false);
			};
			channel.current = bus;
		} catch {
			/* Storage events are also supported. */
		}
		window.addEventListener("storage", onStorage);
		return () => {
			channel.current?.close();
			window.removeEventListener("storage", onStorage);
		};
	}, [finish]);

	useEffect(() => {
		if (state !== "ready") return;
		const previous = () => client.getQueryData<AdminSession>(["admin-session"]);
		const cover = () => {
			if (previous()) document.documentElement.dataset.checkSession = "true";
		};
		const check = async () => {
			const before = previous();
			if (!before || busy.current) return;
			const attempt = ++generation.current;
			const result = await checkSession(before);
			if (busy.current || attempt !== generation.current) return;
			if (result === "expired") {
				finish(false);
				return;
			}
			if (result === "changed") {
				storePendingBatch();
				clearLists();
				client.clear();
				window.location.reload();
				return;
			}
			if (result === "unavailable") {
				setState("unavailable");
				return;
			}
			delete document.documentElement.dataset.checkSession;
		};
		const visible = () => {
			if (document.visibilityState === "visible") {
				cover();
				void check();
			}
		};
		const show = (event: PageTransitionEvent) => {
			if (event.persisted) {
				cover();
				void check();
			}
		};
		const hide = () => {
			generation.current++;
			cover();
		};
		window.addEventListener("focus", check);
		window.addEventListener("pageshow", show);
		window.addEventListener("pagehide", hide);
		document.addEventListener("visibilitychange", visible);
		return () => {
			generation.current++;
			delete document.documentElement.dataset.checkSession;
			window.removeEventListener("focus", check);
			window.removeEventListener("pageshow", show);
			window.removeEventListener("pagehide", hide);
			document.removeEventListener("visibilitychange", visible);
		};
	}, [client, finish, state]);

	if (state !== "ready")
		return (
			<div
				role="alert"
				className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas-soft p-6 text-center text-ink"
			>
				<p>
					{t(
						state === "failed"
							? "session.logoutFailed"
							: state === "unavailable"
								? "session.unavailable"
								: "session.signingOut",
					)}
				</p>
				{state === "failed" && (
					<Button onClick={() => void signOut()}>
						{t("session.retryLogout")}
					</Button>
				)}
				{state === "unavailable" && (
					<Button onClick={() => window.location.reload()}>
						{t("error.retry")}
					</Button>
				)}
			</div>
		);
	return <SignOut.Provider value={signOut}>{children}</SignOut.Provider>;
}
