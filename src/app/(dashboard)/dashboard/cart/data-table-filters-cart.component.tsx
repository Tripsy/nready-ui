'use client';

import type { JSX } from 'react';
import { useStore } from 'zustand/react';
import {
	FormFiltersDateRange,
	FormFiltersReset,
} from '@/app/(dashboard)/_components/form-filters.component';
import { useDataTable } from '@/app/(dashboard)/_providers/data-table.provider';
import type { CartDataTableFiltersType } from '@/app/(dashboard)/dashboard/cart/cart.definition';
import { useDataTableFilterReset } from '@/hooks/use-data-table-filter-reset.hook';
import { useSetFilterValues } from '@/hooks/use-set-filter-values.hook';
import { useTranslation } from '@/hooks/use-translation.hook';

const TRANSLATION_KEYS = ['cart.field.created'] as const;

/**
 * The filter bar.
 *
 * **There is no search box.** The only free text a cart carries is its token, and that is the
 * guest's whole credential - offering it as a filter would make this screen a way to open any
 * cart. Everything below narrows by something the business already knows.
 *
 * No status and no "show deleted": a cart is a live basket or it does not exist, so there is no
 * state to filter by and nothing removed to bring back into the listing.
 */
export const DataTableFiltersCart = (): JSX.Element => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const { dataSource, dataTableStateDefault, dataTableStore } =
		useDataTable<'cart'>();

	const filters = useStore(
		dataTableStore,
		(state) => state.tableState.filters,
	) as CartDataTableFiltersType;

	const updateTableState = useStore(
		dataTableStore,
		(state) => state.updateTableState,
	);

	const { setFilterValues } = useSetFilterValues<CartDataTableFiltersType>(
		dataTableStore,
		updateTableState,
	);

	useDataTableFilterReset({
		dataSource,
		defaultFilters: dataTableStateDefault.filters,
		updateTableState,
	});

	return (
		<div className="form-section flex-row flex-wrap gap-4 border-b border-line pb-4">
			<FormFiltersDateRange<CartDataTableFiltersType>
				labelText={translations['cart.field.created']}
				start={{
					fieldName: 'create_at_start',
					fieldValue: filters.create_at_start.value,
					onSelect: (value) =>
						setFilterValues({ create_at_start: value }),
				}}
				end={{
					fieldName: 'create_at_end',
					fieldValue: filters.create_at_end.value,
					onSelect: (value) =>
						setFilterValues({ create_at_end: value }),
				}}
			/>

			<FormFiltersReset dataSource="cart" />
		</div>
	);
};
