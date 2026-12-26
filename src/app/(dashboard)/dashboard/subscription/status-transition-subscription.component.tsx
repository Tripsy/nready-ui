'use client';

import { useCallback, useMemo } from 'react';
import {
	ErrorComponent,
	LoadingComponent,
} from '@/components/status.component';
import { Button } from '@/components/ui/button';
import { DisplayStatus } from '@/helpers/display.helper';
import { requestUpdateStatus } from '@/helpers/services.helper';
import { useRefreshDataTable } from '@/hooks/use-refresh-data-table.hook';
import { useTranslation } from '@/hooks/use-translation.hook';
import {
	isSubscriptionEnded,
	isSubscriptionEnding,
	type SubscriptionModel,
	SubscriptionStatusEnum,
} from '@/models/subscription.model';
import { useToast } from '@/providers/toast.provider';
import { requestCancelSubscription } from '@/services/subscription.service';
import { useModalStore } from '@/stores/window.store';

const TRANSLATION_KEYS = [
	'subscription.text.change_status_to',
	'subscription.text.move_pause',
	'subscription.text.move_resume',
	'subscription.text.move_cancel_at_period_end',
	'subscription.text.move_cancel_now',
	'subscription.text.pause_effect',
	'subscription.text.resume_effect',
	'subscription.text.cancel_at_period_end_effect',
	'subscription.text.cancel_now_effect',
	'subscription.text.already_ending',
	'subscription.error.cannot_update_status',
	'subscription.action.statusTransition.success',
	'subscription.action.statusTransition.success_ending',
	'app.error.title',
	'app.success.title',
] as const;

type Move = 'pause' | 'resume' | 'cancel_at_period_end' | 'cancel_now';

/**
 * Pause, resume or cancel a subscription. Pause and resume go through the status route; canceling
 * through its own, which lets the paid period run out by default - the status then stays `active`
 * with auto-renew off, and the renewal cron ends it with the period. The backend ends it at once
 * instead when it is paused, its period is over or a renewal is being collected, so the toast
 * reports what actually happened from the row it answers. Expiry is the cron's alone.
 */
export function StatusTransitionSubscription({
	entries,
}: {
	entries: SubscriptionModel[];
}) {
	const { close } = useModalStore();

	const { showToast } = useToast();
	const refreshDataTable = useRefreshDataTable();

	const { isTranslationLoading, translations } =
		useTranslation(TRANSLATION_KEYS);

	const entry = entries[0];

	const moves = useMemo((): Move[] => {
		if (!entry || isSubscriptionEnded(entry)) {
			return [];
		}

		if (entry.status === SubscriptionStatusEnum.PAUSED) {
			return ['resume', 'cancel_now'];
		}

		// Already set to end with its period: only ending it now is left
		return isSubscriptionEnding(entry)
			? ['pause', 'cancel_now']
			: ['pause', 'cancel_at_period_end', 'cancel_now'];
	}, [entry]);

	const handleMove = useCallback(
		async (entry: SubscriptionModel, move: Move) => {
			try {
				let message =
					translations[
						'subscription.action.statusTransition.success'
					];

				if (move === 'pause' || move === 'resume') {
					await requestUpdateStatus(
						'subscription',
						entry,
						move === 'pause'
							? SubscriptionStatusEnum.PAUSED
							: SubscriptionStatusEnum.ACTIVE,
					);
				} else {
					const response = await requestCancelSubscription(
						entry.id,
						move === 'cancel_at_period_end',
					);

					if (
						response?.data?.status === SubscriptionStatusEnum.ACTIVE
					) {
						message =
							translations[
								'subscription.action.statusTransition.success_ending'
							];
					}
				}

				showToast({
					severity: 'success',
					summary: translations['app.success.title'],
					detail: message,
				});

				void refreshDataTable('subscription');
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

	if (!moves.length) {
		return (
			<ErrorComponent
				description={
					translations['subscription.error.cannot_update_status']
				}
			/>
		);
	}

	const labelOf: Record<Move, string> = {
		pause: translations['subscription.text.move_pause'],
		resume: translations['subscription.text.move_resume'],
		cancel_at_period_end:
			translations['subscription.text.move_cancel_at_period_end'],
		cancel_now: translations['subscription.text.move_cancel_now'],
	};

	const effectOf: Record<Move, string> = {
		pause: translations['subscription.text.pause_effect'],
		resume: translations['subscription.text.resume_effect'],
		cancel_at_period_end:
			translations['subscription.text.cancel_at_period_end_effect'],
		cancel_now: translations['subscription.text.cancel_now_effect'],
	};

	return (
		<div className="space-y-4">
			<div className="flex items-center gap-2">
				<DisplayStatus
					status={entry.status}
					dataSource="subscription"
				/>
				{isSubscriptionEnding(entry) && (
					<span className="text-sm text-muted">
						{translations['subscription.text.already_ending']}
					</span>
				)}
			</div>

			<p className="font-semibold">
				{translations['subscription.text.change_status_to']}
			</p>
			<div className="flex flex-col gap-4">
				{moves.map((move) => (
					<div key={move} className="flex items-start gap-4">
						<Button
							type="button"
							variant="outline"
							className="w-48 shrink-0"
							onClick={() => handleMove(entry, move)}
						>
							{labelOf[move]}
						</Button>
						<p className="text-sm text-muted">{effectOf[move]}</p>
					</div>
				))}
			</div>
		</div>
	);
}
