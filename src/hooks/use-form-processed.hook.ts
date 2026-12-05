import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { logRejection } from '@/helpers/logger.helper';
import { invalidateWindowEntries } from '@/helpers/window.helper';
import { useRefreshDataTable } from '@/hooks/use-refresh-data-table.hook';
import { useTranslation } from '@/hooks/use-translation.hook';
import { useToast } from '@/providers/toast.provider';
import { useModalStore } from '@/stores/window.store';
import type { ActionEventType } from '@/types/action.type';
import type { DataSourceKey } from '@/types/data-source.key';
import { DataSourceSectionEnum } from '@/types/data-source.type';
import type { EntityId } from '@/types/entity-id.type';
import type { FormStateType, FormValuesType } from '@/types/form.type';
import type { WindowConfig } from '@/types/window.type';

type UseWindowFormProcessedParams<FormValues extends FormValuesType, Entry> = {
	state: FormStateType<FormValues>;
	windowConfig: WindowConfig;
	windowEvents?: Record<string, ActionEventType<Entry>>;
	entryId?: EntityId;
};

export function useWindowFormProcessed<
	FormValues extends FormValuesType,
	Entry,
>({
	state,
	windowConfig,
	windowEvents,
	entryId,
}: UseWindowFormProcessedParams<FormValues, Entry>) {
	const { close } = useModalStore();
	const { showToast } = useToast();
	const queryClient = useQueryClient();
	const refreshDataTable = useRefreshDataTable();

	const actionLabelKey = `${windowConfig.dataSource}.action.${windowConfig.action}.label`;
	const successMessageKey = `${windowConfig.dataSource}.action.${windowConfig.action}.success`;

	const translationsKeys = [
		successMessageKey,
		actionLabelKey,
		'app.success.title',
	] as const;

	const { translations } = useTranslation(translationsKeys);

	const handleFormProcessed = useCallback(
		async (situation: string, resultData?: Entry) => {
			if (situation === 'success') {
				showToast({
					severity: 'success',
					summary: translations['app.success.title'],
					detail: translations[successMessageKey],
				});

				// Reloaded rather than reset: the editor keeps the filters, search and page they were
				// working in. Only the filters' own Reset button clears them
				if (windowConfig.section === DataSourceSectionEnum.DASHBOARD) {
					void refreshDataTable(
						windowConfig.dataSource as DataSourceKey,
					);
				}

				// Keyed on the entry rather than on the action: a form window on an existing
				// row has written to it whatever the action is called.
				if (entryId) {
					await invalidateWindowEntries(
						queryClient,
						windowConfig.dataSource,
						[entryId],
					);
				}

				close(windowConfig.uid);
			}

			windowEvents?.[situation]?.(resultData);
		},
		[
			windowEvents,
			showToast,
			translations,
			successMessageKey,
			windowConfig,
			entryId,
			queryClient,
			refreshDataTable,
			close,
		],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: Fire on situation transitions, not when handleFormProcessed re-creates due to translation reloads or config changes.
	useEffect(() => {
		if (state.situation === 'success') {
			handleFormProcessed(
				state.situation,
				state.resultData as Entry,
			).catch(logRejection('Post-submit form handling failed'));
		}
	}, [state.situation]);
}
