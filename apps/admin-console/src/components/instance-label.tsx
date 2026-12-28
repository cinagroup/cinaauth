"use client";
import { createContext, useContext } from "react";
import { useI18n } from "@/lib/i18n/i18n-context";
import { instanceInfo } from "@/lib/instance";

const InstanceContext = createContext(instanceInfo());
/** Include the instance in navigation and confirmation dialogs. */
export function useInstanceLabel() {
	const { t } = useI18n();
	const { environment, name, host } = useContext(InstanceContext);
	return [t("instance." + environment), name, host].filter(Boolean).join(" · ");
}

/** Pass the public deployment identity across the server/client boundary. */
export function InstanceProvider({
	value,
	children,
}: {
	value: ReturnType<typeof instanceInfo>;
	children: React.ReactNode;
}) {
	return (
		<InstanceContext.Provider value={value}>
			{children}
		</InstanceContext.Provider>
	);
}
