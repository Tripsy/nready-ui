'use client';

import { useCallback, useMemo } from 'react';
import {
	ErrorComponent,
	LoadingComponent,
} from '@/components/status.component';
import { DisplayStatus } from '@/helpers/display.helper';
import { getStatusTransitions } from '@/helpers/model.helper';
import { requestUpdateStatus } from '@/helpers/services.helper';
import {
	enumTranslationKeys,
	replaceVars,
	translateEnumLabel,
} from '@/helpers/string.helper';
import { useRefreshDataTable } from '@/hooks/use-refresh-data-table.hook';
import { useTranslation } from '@/hooks/use-translation.hook';
import {
	ORDER_STATUS_TRANSITIONS,
	type OrderModel,
	type OrderStatus,
	OrderStatusEnum,
} from '@/models/order.model';
import { useToast } from '@/providers/toast.provider';
import { useModalStore } from '@/stores/window.store';

const TRANSLATION_KEYS = [
	'order.text.change_order_status_to',
	'dashboard.text.label_set_status_to',
	'app.error.title',
	'app.success.title',
	'order.error.cannot_update_status',
	'order.action.statusTransition.success',
	...enumTranslationKeys('order.status', OrderStatusEnum),
] as const;

/**
 * Where the document may go from where it currently sits.
 *
 * An order has a forward step and a withdrawal available from most of its states - a pending one
 * can be confirmed or canceled, a confirmed one completed or canceled - so the status badge cannot act on one
 * click. It opens this instead, and the moves are drawn from the same transition map the backend
 * enforces, so a button is never offered for a move that would come back 409. A `completed` or
 * `canceled` order offers nothing, which is what makes both terminal.
 */
export function StatusTransitionOrder({ entries }: { entries: OrderModel[] }) {
	const { close } = useModalStore();

	const { showToast } = useToast();
	const refreshDataTable = useRefreshDataTable();

	const { isTranslationLoading, translations } =
		useTranslation(TRANSLATION_KEYS);

	const entry = entries[0];

	const statusTransitions = useMemo(
		() =>
			entry
				? getStatusTransitions(entry.status, ORDER_STATUS_TRANSITIONS)
				: [],
		[entry],
	);

	const handleStatusUpdate = useCallback(
		async (entry: OrderModel, status: OrderStatus) => {
			try {
				await requestUpdateStatus('order', entry, status);

				showToast({
					severity: 'success',
					summary: translations['app.success.title'],
					detail: translations[
						'order.action.statusTransition.success'
					],
				});

				void refreshDataTable('order');
			} catch (error) {
				showToast({
					severity: 'error',
					summary: translations['app.error.title'],
					detail: (error as Error).message,
				});
			} finally {
				close();
			}
		},
		[showToast, translations, close, refreshDataTable],
	);

	if (!entry) {
		return <ErrorComponent />;
	}

	if (isTranslationLoading) {
		return <LoadingComponent />;
	}

	if (!statusTransitions.length) {
		return (
			<ErrorComponent
				description={translations['order.error.cannot_update_status']}
			/>
		);
	}

	return (
		<div>
			<p className="pb-4 font-semibold">
				{translations['order.text.change_order_status_to']}
			</p>
			<div className="flex flex-wrap gap-4 items-center">
				{statusTransitions.map((status) => {
					return (
						<button
							key={status}
							type="button"
							className="cursor-pointer"
							aria-label={replaceVars(
								translations[
									'dashboard.text.label_set_status_to'
								],
								{
									status: translateEnumLabel(
										translations,
										'order.status',
										status,
									),
								},
							)}
							onClick={() => handleStatusUpdate(entry, status)}
						>
							<DisplayStatus status={status} dataSource="order" />
						</button>
					);
				})}
			</div>
		</div>
	);
}
