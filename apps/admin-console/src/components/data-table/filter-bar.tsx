"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/lib/i18n/i18n-context";

export interface FilterState {
	searchField?: string;
	searchValue?: string;
	[key: string]: unknown;
}

/**
 * Field-select + debounced search input. Fires `onChange` (debounced 350ms) so
 * the parent query refetches only after the user stops typing.
 */
export function FilterBar({
	fields,
	initial,
	onEdit,
	onChange,
	searchLabel = "Search…",
}: {
	initial?: FilterState;
	fields: { label: string; value: string }[];
	onEdit?: () => void;
	onChange: (f: FilterState) => void;
	searchLabel?: string;
}) {
	const { t } = useI18n();
	const [draft, setDraft] = useState<FilterState | null>(null);
	const field =
		draft?.searchField ?? initial?.searchField ?? fields[0]?.value ?? "email";
	const value = draft?.searchValue ?? initial?.searchValue ?? "";
	const edit = (searchField: string, searchValue: string) => {
		onEdit?.();
		setDraft({ searchField, searchValue });
	};

	// Keep the latest onChange in a ref so the debounce effect depends only on
	// the draft. Parents pass an inline arrow (new identity every render);
	// depending on it directly would reset the timer each render and fire
	// onChange perpetually, re-rendering the list every 350ms.
	const onChangeRef = useRef(onChange);
	useEffect(() => {
		onChangeRef.current = onChange;
	});

	useEffect(() => {
		if (!draft) return;
		const id = setTimeout(() => onChangeRef.current(draft), 350);
		return () => clearTimeout(id);
	}, [draft]);

	return (
		<div className="mb-4 flex flex-col gap-2 sm:flex-row">
			<Select value={field} onValueChange={(next) => edit(next, value)}>
				<SelectTrigger
					aria-label={t("common.searchField")}
					className="h-10 w-full sm:w-[140px]"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{fields.map((f) => (
						<SelectItem key={f.value} value={f.value}>
							{f.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Input
				aria-label={searchLabel}
				value={value}
				onChange={(e) => edit(field, e.target.value)}
				placeholder={searchLabel}
				className="sm:flex-1"
			/>
		</div>
	);
}
