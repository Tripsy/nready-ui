'use client';

import type { JSX } from 'react';
import { DataTableActions } from '@/app/(dashboard)/_components/data-table-actions.component';
import DataTableList from '@/app/(dashboard)/_components/data-table-list.component';
import { DataTableProvider } from '@/app/(dashboard)/_providers/data-table.provider';
import { DataTableFiltersSubscriptionPlan } from '@/app/(dashboard)/dashboard/subscription-plan/data-table-filters-subscription-plan.component';

export const DataTableSubscriptionPlan = (): JSX.Element => {
	return (
		<DataTableProvider
			dataSource="subscription-plan"
			selectionMode="single"
		>
			<div className="table-container">
				<DataTableFiltersSubscriptionPlan />
				<DataTableActions />
				<DataTableList dataKey="id" />
			</div>
		</DataTableProvider>
	);
};
