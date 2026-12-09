'use client';

import type { JSX } from 'react';
import { DataTableActions } from '@/app/(dashboard)/_components/data-table-actions.component';
import DataTableList from '@/app/(dashboard)/_components/data-table-list.component';
import { DataTableProvider } from '@/app/(dashboard)/_providers/data-table.provider';
import { DataTableFiltersSubscription } from '@/app/(dashboard)/dashboard/subscription/data-table-filters-subscription.component';

export const DataTableSubscription = (): JSX.Element => {
	return (
		<DataTableProvider dataSource="subscription" selectionMode="single">
			<div className="table-container">
				<DataTableFiltersSubscription />
				<DataTableActions />
				<DataTableList dataKey="id" />
			</div>
		</DataTableProvider>
	);
};
