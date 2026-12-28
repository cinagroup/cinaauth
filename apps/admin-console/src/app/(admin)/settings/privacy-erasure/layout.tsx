import type { Metadata } from "next";

export const metadata: Metadata = {
	description: "Manage CinaSeek Identity privacy erasure delivery targets",
};

export default function PrivacyErasureSettingsLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return children;
}
