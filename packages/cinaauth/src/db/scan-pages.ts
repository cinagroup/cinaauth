import type { AuthContext } from "@cinaauth/core";
import type { Where } from "@cinaauth/core/db/adapter";

/** Scan a projection in primary key order without accumulating full records. */
export async function scanPages<T extends object>(
	adapter: AuthContext["adapter"],
	model: string,
	select: string[],
	where: Where[],
	visit: (row: T) => void,
) {
	let cursor: string | number | undefined;
	const limit = 2000;
	for (;;) {
		const page: (T & { id: string | number })[] = await adapter.findMany<
			T & { id: string | number }
		>({
			model,
			limit,
			select: ["id", ...select],
			sortBy: { field: "id", direction: "asc" },
			where:
				cursor === undefined
					? where
					: [...where, { field: "id", operator: "gt", value: cursor }],
		});
		if (!page.length) return;
		const last = page[page.length - 1]!.id;
		if (last == null || last === cursor)
			throw new Error("Invalid primary key cursor");
		for (const row of page) visit(row);
		if (page.length < limit) return;
		cursor = last;
	}
}
