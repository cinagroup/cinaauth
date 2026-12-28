"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { SessionBoundary } from "./session-boundary";

export function QueryProvider({ children }: { children: ReactNode }) {
	const [client] = useState(
		() =>
			new QueryClient({
				defaultOptions: {
					queries: {
						retry: 1,
						refetchOnWindowFocus: false,
						staleTime: 30_000,
					},
				},
			}),
	);
	return (
		<QueryClientProvider client={client}>
			<SessionBoundary>{children}</SessionBoundary>
		</QueryClientProvider>
	);
}
