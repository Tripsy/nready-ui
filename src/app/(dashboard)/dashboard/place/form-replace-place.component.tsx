'use client';

import { useState } from 'react';
import { FormComponentAutoComplete } from '@/components/form/form-element.component';
import { Icons } from '@/components/icon.component';
import { getLanguageClient } from '@/config/translate.setup';
import { formatDate } from '@/helpers/date.helper';
import { requestFind } from '@/helpers/services.helper';
import { useElementIds } from '@/hooks/use-element-ids.hook';
import { useRemoteAutocomplete } from '@/hooks/use-remote-autocomplete';
import { useTranslation } from '@/hooks/use-translation.hook';
import {
	displayPlaceLabel,
	type PlaceModel,
	type PlaceType,
} from '@/models/place.model';
import { useWindowForm } from '@/providers/window-form.provider';
import type { FindFunctionResponseType } from '@/types/action.type';
import type { EntityId } from '@/types/entity-id.type';

const TRANSLATION_KEYS = [
	'place.field.replacement',
	'place.text.replace_notice',
] as const;

export type PlaceReplaceFormValuesType = {
	replacement_id: EntityId | null;
	// display-only fields, not part of validation
	replacement: string | null; // Picker label; checked against `replacement_id`, never sent
	/**
	 * The place being replaced, kept out of its own suggestions, and its type, which the search
	 * is narrowed to. The window passes the entry to `getFormState` only, not to this component,
	 * so both ride in the form values and hidden inputs carry them through a failed submit. Never
	 * sent: the request takes the id from the window, not from the form.
	 */
	replaced_id: EntityId | null;
	replaced_type: PlaceType | null;
};

export function FormReplacePlace() {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const { formValues, errors, handleChange, pending } =
		useWindowForm<PlaceReplaceFormValuesType>();

	const elementIds = useElementIds(['replacement'] as const);

	const language = getLanguageClient();

	const [search, setSearch] = useState('');

	const { suggestions, isFetching } = useRemoteAutocomplete<PlaceModel>({
		// The API refuses a replacement of another type, so only those are searched
		query: formValues.replaced_type ? search : '',
		queryKey: ['s-replacement-place', formValues.replaced_type],
		queryFn: async (q) => {
			const res: FindFunctionResponseType<PlaceModel> | undefined =
				await requestFind('place', {
					filter: { term: q, place_type: formValues.replaced_type },
					limit: 10,
				});

			return (res?.entries ?? []).filter(
				(entry) => entry.id !== formValues.replaced_id,
			);
		},
		minLength: 3,
	});

	// A merge is irreversible and duplicates share a name by definition, so the creation date
	// says which record the references land on
	const optionLabel = (entry: PlaceModel) =>
		`${displayPlaceLabel(entry, language)} · ${formatDate(entry.created_at, 'date-time')}`;

	return (
		<>
			<input
				type="hidden"
				name="replaced_id"
				value={formValues.replaced_id ?? ''}
			/>
			<input
				type="hidden"
				name="replaced_type"
				value={formValues.replaced_type ?? ''}
			/>
			<input
				type="hidden"
				name="replacement_id"
				value={formValues.replacement_id ?? ''}
			/>

			<p className="text-sm opacity-70">
				{translations['place.text.replace_notice']}
			</p>

			<FormComponentAutoComplete<PlaceReplaceFormValuesType, PlaceModel>
				labelText={translations['place.field.replacement']}
				id={elementIds.replacement}
				fieldName="replacement"
				fieldValue={formValues.replacement ?? ''}
				className="pl-8"
				isRequired={true}
				disabled={pending}
				error={errors.replacement_id}
				onInputChange={(value) => {
					handleChange('replacement', value);
					handleChange('replacement_id', null);
					setSearch(value);
				}}
				autoCompleteProps={{
					suggestions,
					isLoading: isFetching,
					onSelect: (entry) => {
						handleChange('replacement', optionLabel(entry));
						handleChange('replacement_id', entry.id);
					},
					getOptionLabel: optionLabel,
					getOptionKey: (entry) => entry.id,
				}}
				icons={{
					left: <Icons.Location className="opacity-40 h-4.5 w-4.5" />,
				}}
			/>
		</>
	);
}
