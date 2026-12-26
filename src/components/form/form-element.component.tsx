import {
	Input as AriaInput,
	ComboBox,
	DatePicker,
	Header,
	Label,
	ListBox,
	Select,
} from '@heroui/react';
import { CalendarDate, parseDate } from '@internationalized/date';
import React, { type JSX, useEffect, useRef, useState } from 'react';
import { ActionButtonContent } from '@/components/action-button.component';
import { FormElementError } from '@/components/form/form-element-error.component';
import { Icons } from '@/components/icon.component';
import { LoadingIcon } from '@/components/status.component';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
	Popover,
	PopoverContent,
	PopoverTriggerButton,
} from '@/components/ui/popover';
import { Radio, RadioGroup } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/helpers/css.helper';
import { replaceVars } from '@/helpers/string.helper';
import { useTranslation } from '@/hooks/use-translation.hook';
import type { ButtonAppearanceType } from '@/types/html.type';

const TRANSLATION_KEYS = [
	'app.action.loading.label',
	'app.action.submit.label',
	'app.form.hours_short',
	'app.form.minutes_short',
	'app.form.searching',
	'app.form.no_results',
	'app.form.create_value',
	'app.form.placeholder_name',
	'app.form.placeholder_email',
	'app.form.placeholder_password',
] as const;

export type InputValueType = string | null | undefined;
export type OptionValueType = string | null | undefined;
export type CheckboxValueType = boolean;
export type OptionsType = {
	label: string;
	value: string;
}[];
export type GroupedOptionsType = {
	label: string;
	options: OptionsType;
}[];

/**
 * Id of the `<Label>` that `FormElement` renders for a field.
 *
 * react-aria fields (Select, ComboBox, …) derive their accessible name from a
 * `<Label>` rendered *inside* their own context, or from `aria-label` /
 * `aria-labelledby`. This project's labels live one level up in `FormElement`, so
 * those fields must point back at the label with `aria-labelledby` - otherwise
 * react-aria logs "If you do not provide a visible label, you must specify an
 * aria-label or aria-labelledby attribute for accessibility" and the control ends
 * up with no accessible name.
 */
export const getFieldLabelId = (id: string): string => `${id}-label`;

export const FormElement = ({
	children,
	className,
	label,
	error,
}: {
	children: JSX.Element;
	className?: string;
	label?: { text?: string; for?: string; id?: string; required?: boolean };
	error?: string[];
}): JSX.Element | null => (
	<div className={cn('form-element', className)}>
		{label &&
			(label.for ? (
				// HeroUI's `isRequired` renders the asterisk via `.label--required`,
				// so the marker is not duplicated in markup here.
				<Label
					id={getFieldLabelId(label.for)}
					htmlFor={label.for}
					isRequired={label.required}
				>
					{label.text}
				</Label>
			) : (
				// Group labels (radio) have no single control for `htmlFor` to point
				// at, so the group references this element via `aria-labelledby`.
				<div id={label.id} className="label-placeholder">
					{label.text}
					{label.required && (
						<span className="text-danger ml-1">*</span>
					)}
				</div>
			))}
		<div>
			{children}
			{error && <FormElementError messages={error} />}
		</div>
	</div>
);

export const FormElementWrapper = ({
	children,
	className,
}: {
	children: JSX.Element;
	className?: string;
}): JSX.Element | null => (
	<div className={cn('form-element-wrapper', className)}>{children}</div>
);

export const FormElementIcon = ({
	children,
	className,
	position = 'left',
}: {
	children: JSX.Element;
	className?: string;
	position?: 'left' | 'right';
}): JSX.Element | null => (
	<div
		className={cn(
			'form-element-icon',
			position === 'left'
				? 'form-element-icon-left'
				: 'form-element-icon-right',
			className,
		)}
	>
		{children}
	</div>
);

/**
 * A field is outlined only while it is in error.
 *
 * There is deliberately no filled/valid state: an outline on every field that merely holds a
 * value marks the ordinary case rather than the one worth looking at, and on a form where most
 * fields are populated - or a filter bar carrying defaults - it leaves the field that actually
 * needs attention with nothing to set it apart.
 */
const stateConfig = {
	default: {
		borderClass: '',
	},
	error: {
		borderClass: 'border border-danger focus-visible:ring-danger',
	},
};

const useFieldState = ({ error }: { error?: string[] }) =>
	error?.length ? stateConfig.error : stateConfig.default;

export type FormComponentProps<Fields, Value> = {
	id: string;
	labelText?: string;
	fieldType?:
		| 'text'
		| 'password'
		| 'email'
		| 'number'
		| 'time'
		| 'datetime-local';
	fieldName: keyof Fields & string;
	fieldValue: Value;
	isRequired?: boolean;
	className?: string;
	placeholderText?: string;
	disabled: boolean;
	autoComplete?:
		| 'current-password'
		| 'new-password'
		| 'name'
		| 'email'
		| 'organization';
	onChange: React.ChangeEventHandler<HTMLInputElement>;
	error?: string[];
	icons?: { left?: JSX.Element; right?: JSX.Element };
};

/**
 * A field is named by exactly one of two things: the label it renders itself, or an `ariaLabel`
 * standing in for one that lives elsewhere - a shared column header, or the question column of
 * a row layout.
 *
 * Spelled as a union because *neither* fails silently. The control reaches a screen reader with
 * no accessible name, and a component that renders its label row regardless shows an empty one,
 * carrying a required asterisk that reads as a name which failed to load. Nothing about either
 * surfaces at runtime, so the compiler is the only place it can be caught.
 *
 * Passing *both* is refused for a different reason: `ariaLabel` overrides the visible text for
 * assistive tech, so the two disagreeing leaves which one wins up to the reader.
 */
type NamedByLabelOrAria =
	| { labelText: string; ariaLabel?: never }
	| { labelText?: never; ariaLabel: string };

/**
 * A textarea names itself differently: by its label, or - where it has none - by its
 * placeholder, which is why one of the two is required rather than both being optional.
 *
 * Unlike the pair above these are not alternatives, so this is an "at least one" rather than an
 * "exactly one": a label *and* a hint inside the box is the ordinary case. Naming a field by its
 * placeholder is the weak form of the two, since it disappears the moment the field has content;
 * it stays available because the single-field comment forms lean on it, where the surrounding
 * heading already asks the question.
 */
type NamedByLabelOrPlaceholder =
	| { labelText: string; placeholderText?: string }
	| { labelText?: string; placeholderText: string };

/** Standard form elements **/

export type FormComponentInputProps<Fields> = Omit<
	FormComponentProps<Fields, InputValueType | number>,
	'labelText'
> &
	NamedByLabelOrAria;

export const FormComponentInput = <Fields,>({
	labelText,
	id,
	fieldType = 'text',
	fieldName,
	fieldValue,
	isRequired = false,
	className = 'w-full',
	placeholderText,
	ariaLabel,
	disabled,
	autoComplete,
	onChange,
	error,
	icons,
}: FormComponentInputProps<Fields>) => {
	const { borderClass } = useFieldState({ error });

	return (
		<FormElement
			// Omitted rather than empty: a label with no text still occupies its row, which
			// would push a header-labeled field out of line with its neighbors.
			label={
				labelText
					? { for: id, text: labelText, required: isRequired }
					: undefined
			}
			error={error}
		>
			<FormElementWrapper>
				<div>
					{icons?.left && (
						<FormElementIcon position="left">
							{icons.left}
						</FormElementIcon>
					)}

					<Input
						type={fieldType}
						id={id}
						name={fieldName}
						value={fieldValue ?? ''}
						className={cn(borderClass, className)}
						placeholder={placeholderText}
						aria-label={labelText ? undefined : ariaLabel}
						autoComplete={autoComplete}
						disabled={disabled}
						aria-invalid={!!error}
						onChange={onChange}
					/>

					{icons?.right && (
						<FormElementIcon position="right">
							{icons.right}
						</FormElementIcon>
					)}
				</div>
			</FormElementWrapper>
		</FormElement>
	);
};

type FormComponentTimeProps<Fields> = Omit<
	FormComponentProps<Fields, InputValueType>,
	'fieldType' | 'autoComplete' | 'icons' | 'labelText'
> & {
	minTime?: string;
	maxTime?: string;
	minuteInterval?: number;
} & NamedByLabelOrAria;

export const FormComponentTime = <Fields,>({
	labelText,
	id,
	fieldName,
	fieldValue,
	isRequired = false,
	className = 'min-w-36',
	placeholderText = '--:--',
	ariaLabel,
	disabled,
	onChange,
	error,
	minTime,
	maxTime,
	minuteInterval = 1,
}: FormComponentTimeProps<Fields>) => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const [open, setOpen] = useState(false);
	const { borderClass } = useFieldState({ error });

	const hours = Array.from({ length: 24 }, (_, i) =>
		String(i).padStart(2, '0'),
	).filter((h) => {
		if (minTime && `${h}:59` < minTime) {
			return false;
		}

		if (maxTime && `${h}:00` > maxTime) {
			return false;
		}

		return true;
	});

	const getMinutes = (selectedHour: string) => {
		const interval = minuteInterval > 1 ? minuteInterval : 1;
		return Array.from({ length: Math.floor(60 / interval) }, (_, i) =>
			String(i * interval).padStart(2, '0'),
		).filter((m) => {
			const time = `${selectedHour}:${m}`;

			if (minTime && time < minTime) {
				return false;
			}

			if (maxTime && time > maxTime) {
				return false;
			}

			return true;
		});
	};

	const [selectedHour, selectedMinute] = fieldValue
		? fieldValue.split(':')
		: [null, null];

	const handleHourSelect = (hour: string) => {
		const minutes = getMinutes(hour);
		const minute =
			selectedMinute && minutes.includes(selectedMinute)
				? selectedMinute
				: minutes[0];

		const syntheticEvent = {
			target: { value: `${hour}:${minute ?? '00'}`, name: fieldName },
		} as React.ChangeEvent<HTMLInputElement>;

		onChange(syntheticEvent);
	};

	const handleMinuteSelect = (minute: string) => {
		const hour = selectedHour ?? '00';

		const syntheticEvent = {
			target: { value: `${hour}:${minute}`, name: fieldName },
		} as React.ChangeEvent<HTMLInputElement>;

		onChange(syntheticEvent);

		setOpen(false);
	};

	const minutes = selectedHour ? getMinutes(selectedHour) : [];

	return (
		<FormElement
			// Omitted rather than empty, as `FormComponentInput` does it: a label with no
			// text still occupies its row and would push a header-labeled cell out of line.
			label={
				labelText
					? { for: id, text: labelText, required: isRequired }
					: undefined
			}
			error={error}
		>
			<div>
				<input
					type="hidden"
					name={fieldName}
					value={fieldValue ?? ''}
				/>
				<Popover isOpen={open} onOpenChange={setOpen}>
					<PopoverTriggerButton
						id={id}
						variant="outline"
						className={cn(
							'justify-start text-left text-sm',
							!fieldValue && 'text-muted',
							borderClass,
							className,
						)}
						aria-label={labelText ? undefined : ariaLabel}
						disabled={disabled}
					>
						<Icons.Clock className="mr-2 h-4 w-4" />
						{fieldValue ?? <span>{placeholderText}</span>}
					</PopoverTriggerButton>
					<PopoverContent
						className="w-auto p-2"
						placement="bottom start"
					>
						<div className="flex gap-2">
							{/* Hours */}
							<div className="flex flex-col gap-1">
								<p className="text-xs text-muted text-center pb-1">
									{translations['app.form.hours_short']}
								</p>
								<ul className="h-48 overflow-y-auto flex flex-col gap-0.5">
									{hours.map((hour) => (
										<li key={hour}>
											<button
												type="button"
												onClick={() =>
													handleHourSelect(hour)
												}
												className={cn(
													'w-full px-3 py-1 text-sm rounded hover:bg-accent-soft',
													selectedHour === hour &&
														'bg-accent-soft font-semibold',
												)}
											>
												{hour}
											</button>
										</li>
									))}
								</ul>
							</div>

							<div className="w-px bg-border" />

							{/* Minutes */}
							<div className="flex flex-col gap-1">
								<p className="text-xs text-muted text-center pb-1">
									{translations['app.form.minutes_short']}
								</p>
								<ul className="h-48 overflow-y-auto flex flex-col gap-0.5">
									{minutes.map((minute) => (
										<li key={minute}>
											<button
												type="button"
												onClick={() =>
													handleMinuteSelect(minute)
												}
												className={cn(
													'w-full px-3 py-1 text-sm rounded hover:bg-accent-soft',
													selectedMinute === minute &&
														'bg-accent-soft font-semibold',
												)}
											>
												{minute}
											</button>
										</li>
									))}
								</ul>
							</div>
						</div>
					</PopoverContent>
				</Popover>
			</div>
		</FormElement>
	);
};

export type FormComponentTextareaProps<Fields> = Omit<
	FormComponentProps<Fields, InputValueType>,
	| 'fieldType'
	| 'autoComplete'
	| 'onChange'
	| 'icons'
	| 'labelText'
	| 'placeholderText'
> & {
	onChange: React.ChangeEventHandler<HTMLTextAreaElement>;
	rows: number;
} & NamedByLabelOrPlaceholder;

export const FormComponentTextarea = <Fields,>({
	labelText,
	id,
	fieldName,
	fieldValue,
	isRequired = false,
	className = 'w-full',
	placeholderText,
	disabled,
	onChange,
	error,
	rows,
}: FormComponentTextareaProps<Fields>) => {
	const { borderClass } = useFieldState({ error });

	return (
		<FormElement
			/*
			 * No `labelText`, no label element - an empty one still renders its required
			 * asterisk, which reads as a field whose name failed to load. The name then has to
			 * come from somewhere a screen reader can use, so it falls back to the placeholder;
			 * a control with neither is unlabeled, which is why one of the two is required.
			 */
			label={
				labelText
					? { for: id, text: labelText, required: isRequired }
					: undefined
			}
			error={error}
		>
			<FormElementWrapper>
				<Textarea
					id={id}
					name={fieldName}
					value={fieldValue ?? ''}
					className={cn(borderClass, className)}
					placeholder={placeholderText}
					aria-label={labelText ? undefined : placeholderText}
					disabled={disabled}
					aria-invalid={!!error}
					onChange={onChange}
					rows={rows}
				/>
			</FormElementWrapper>
		</FormElement>
	);
};

export type FormComponentSelectProps<Fields> = Omit<
	FormComponentProps<Fields, OptionValueType>,
	'autoComplete' | 'icons' | 'onChange' | 'labelText'
> & {
	options: OptionsType | GroupedOptionsType;
	onChange: (value: string) => void;
	/** Render a searchable combobox (type-to-filter) instead of a plain select. */
	searchable?: boolean;
} & NamedByLabelOrAria;

export const FormComponentSelect = <Fields,>({
	labelText,
	id,
	fieldName,
	fieldValue,
	isRequired = false,
	className,
	placeholderText = '-select-',
	disabled,
	error,
	options,
	onChange,
	searchable = false,
	ariaLabel,
}: FormComponentSelectProps<Fields>) => {
	const { borderClass } = useFieldState({ error });

	const isGrouped = 'options' in options[0];

	// Shared option collection - identical for the Select and ComboBox variants.
	const listBoxItems = isGrouped
		? (options as GroupedOptionsType).map((group) => (
				<ListBox.Section
					key={group.label}
					className="not-first:mt-1 not-first:border-t not-first:border-border not-first:pt-1"
				>
					<Header className="px-2 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
						{group.label}
					</Header>

					{group.options.map(({ label, value }) => (
						<ListBox.Item
							key={value}
							id={value}
							textValue={label}
							// `pr-8` reserves the strip the selected-state indicator occupies.
							// It is absolutely positioned (`right: 8px`, 16px wide), so it is
							// outside the item's intrinsic width - without the padding the
							// label runs underneath it and the popover never widens to fit.
							className="whitespace-nowrap rounded-md pr-8"
						>
							{label}
							<ListBox.Item.Indicator />
						</ListBox.Item>
					))}
				</ListBox.Section>
			))
		: (options as OptionsType).map(({ label, value }) => (
				<ListBox.Item
					key={value}
					id={value}
					textValue={label}
					// `pr-8` reserves the strip the selected-state indicator occupies. It is
					// absolutely positioned (`right: 8px`, 16px wide), so it is outside the
					// item's intrinsic width - without the padding the label runs underneath
					// it and the popover never widens to fit.
					className="whitespace-nowrap rounded-md pr-8"
				>
					{label}
					<ListBox.Item.Indicator />
				</ListBox.Item>
			));

	const labelledBy = labelText || ariaLabel ? getFieldLabelId(id) : undefined;

	return (
		<FormElement
			label={
				labelText
					? { for: id, text: labelText, required: isRequired }
					: undefined
			}
			error={error}
		>
			<div>
				{!labelText && ariaLabel ? (
					<span id={getFieldLabelId(id)} className="sr-only">
						{ariaLabel}
					</span>
				) : null}

				<input
					type="hidden"
					name={fieldName}
					value={fieldValue ?? ''}
					disabled={disabled}
				/>

				{searchable ? (
					<ComboBox
						fullWidth
						aria-labelledby={labelledBy}
						value={fieldValue ?? null}
						onChange={(key) =>
							onChange(key == null ? '' : String(key))
						}
						isDisabled={disabled}
					>
						<ComboBox.InputGroup>
							<AriaInput
								id={id}
								placeholder={placeholderText}
								className={cn(
									'h-10 w-full rounded-md border border-border shadow-none',
									borderClass,
									className,
								)}
							/>
							<ComboBox.Trigger />
						</ComboBox.InputGroup>
						<ComboBox.Popover className="min-w-fit rounded-md">
							<ListBox>{listBoxItems}</ListBox>
						</ComboBox.Popover>
					</ComboBox>
				) : (
					<Select
						fullWidth
						aria-labelledby={labelledBy}
						value={fieldValue ?? null}
						onChange={(key) =>
							onChange(key == null ? '' : String(key))
						}
						isDisabled={disabled}
						placeholder={placeholderText}
					>
						<Select.Trigger
							id={id}
							className={cn(
								'items-center rounded-md border border-border shadow-none',
								borderClass,
								className,
							)}
						>
							<Select.Value />
							<Select.Indicator />
						</Select.Trigger>
						<Select.Popover className="min-w-fit rounded-md">
							<ListBox>{listBoxItems}</ListBox>
						</Select.Popover>
					</Select>
				)}
			</div>
		</FormElement>
	);
};

/**
 * A checkbox is named by the text beside the box rather than by a `labelText` - `Checkbox.Content`
 * is the `<label>`, so the wording goes in as `children`. Which makes the naming rule the same
 * one as everywhere else, in different clothes: exactly one of `children` or `ariaLabel`, the
 * latter for a bare box whose question lives elsewhere. See `NamedByLabelOrAria`.
 */
export type FormComponentCheckboxProps<Fields> = Omit<
	FormComponentProps<Fields, CheckboxValueType>,
	| 'labelText'
	| 'fieldType'
	| 'fieldValue'
	| 'isRequired'
	| 'placeholderText'
	| 'autoComplete'
	| 'icons'
	| 'onChange'
> & {
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
} & (
		| { children: JSX.Element | string; ariaLabel?: never }
		| { children?: never; ariaLabel: string }
	);

export const FormComponentCheckbox = <Fields,>({
	children,
	id,
	fieldName,
	checked,
	className,
	disabled,
	error,
	onCheckedChange,
	ariaLabel,
}: FormComponentCheckboxProps<Fields>) => {
	const { borderClass } = useFieldState({ error });

	return (
		<FormElement error={error}>
			<Checkbox
				id={id}
				name={fieldName}
				isDisabled={disabled}
				isInvalid={!!error}
				isSelected={checked}
				onChange={onCheckedChange}
				className={className}
				contentClassName="gap-2"
				controlClassName={borderClass}
				aria-label={children ? undefined : ariaLabel}
			>
				{children}
			</Checkbox>
		</FormElement>
	);
};

type FormComponentRadioProps<Fields> = Omit<
	FormComponentProps<Fields, OptionValueType>,
	| 'fieldType'
	| 'onChange'
	| 'placeholderText'
	| 'autoComplete'
	| 'icons'
	| 'labelText'
> & {
	options: OptionsType;
	onChange: (value: string) => void;
} & NamedByLabelOrAria;

export const FormComponentRadio = <Fields,>({
	labelText,
	id,
	fieldName,
	fieldValue,
	isRequired,
	className,
	disabled,
	error,
	options,
	onChange,
	ariaLabel,
}: FormComponentRadioProps<Fields>) => (
	<FormElement
		/*
		 * The group has no single control for `htmlFor` to point at, so it is named by reference
		 * either way - from the label rendered here, or from the `sr-only` stand-in below. An
		 * `ariaLabel` says the visible label is already on screen somewhere else, so rendering
		 * one here too would state the question twice.
		 */
		label={
			ariaLabel
				? undefined
				: {
						id: getFieldLabelId(id),
						text: labelText,
						required: isRequired,
					}
		}
		error={error}
	>
		<div>
			{ariaLabel ? (
				<span id={getFieldLabelId(id)} className="sr-only">
					{ariaLabel}
				</span>
			) : null}

			<input
				type="hidden"
				name={fieldName}
				value={fieldValue ?? ''}
				disabled={disabled}
			/>

			{/* `orientation` supplies the horizontal wrapping row (HeroUI's
			    `.radio-group` is `flex flex-col` otherwise), replacing the
			    `flex flex-wrap gap-4` this used to hardcode as a className. */}
			<RadioGroup
				aria-labelledby={getFieldLabelId(id)}
				orientation="horizontal"
				value={fieldValue ?? null}
				onChange={onChange}
				className={className}
				isDisabled={disabled}
			>
				{options.map(({ label, value }) => (
					<Radio
						key={`${id}-${value}`}
						value={value}
						contentClassName="font-normal"
					>
						{label}
					</Radio>
				))}
			</RadioGroup>
		</div>
	</FormElement>
);

export const FormComponentCalendarWithoutFormElement = <Fields,>({
	id,
	fieldName,
	fieldValue,
	className = 'min-w-40',
	placeholderText,
	ariaLabel,
	disabled,
	onSelect,
	minDate,
	maxDate,
}: Omit<
	FormComponentProps<Fields, InputValueType>,
	| 'labelText'
	| 'fieldType'
	| 'isRequired'
	| 'autoComplete'
	| 'icons'
	| 'onChange'
> & {
	onSelect: (value: string) => void;
	minDate?: Date;
	maxDate?: Date;
	/**
	 * Accessible name for the picker. Needed because `placeholderText` is optional and,
	 * for filters, arrives a tick late from `useTranslation` - react-aria's DatePicker
	 * warns when it renders with neither a visible label nor an aria-label.
	 */
	ariaLabel?: string;
}) => {
	// The project stores dates as `YYYY-MM-DD`, which is exactly what `parseDate`
	// reads and `CalendarDate.toString()` emits - no timezone conversion is involved
	// in either direction. `minDate`/`maxDate` arrive as JS `Date`s and are read as
	// local calendar parts, matching what the calendar displays.
	const value = fieldValue ? parseDate(fieldValue) : null;

	/*
	 * The popover has to be told what to anchor to. HeroUI's `DatePicker.Popover` renders
	 * react-aria's `Popover` without passing a `triggerRef`, and its own trigger context is
	 * private to the trigger - so with nothing to measure, react-aria positions the calendar at
	 * the viewport's top-left corner instead of under the field. The trigger merges an outer
	 * ref with its internal one, and the popover spreads unknown props straight through, so
	 * handing the same ref to both is what connects them.
	 */
	const triggerRef = useRef<HTMLButtonElement | null>(null);

	const toCalendarDate = (date: Date) =>
		new CalendarDate(
			date.getFullYear(),
			date.getMonth() + 1,
			date.getDate(),
		);

	return (
		<>
			<input type="hidden" name={fieldName} value={fieldValue ?? ''} />

			<DatePicker
				value={value}
				onChange={(date) => onSelect(date ? date.toString() : '')}
				minValue={minDate ? toCalendarDate(minDate) : undefined}
				maxValue={maxDate ? toCalendarDate(maxDate) : undefined}
				isDisabled={disabled}
				aria-label={ariaLabel ?? placeholderText}
			>
				<DatePicker.Trigger
					ref={triggerRef}
					id={id}
					// Also on the trigger, not just the root: react-aria defaults this
					// button's name to "Calendar", so without it every picker in a form
					// reads identically and none says which field it belongs to.
					aria-label={ariaLabel ?? placeholderText}
					className={cn(
						'min-h-9 justify-start gap-2 rounded-md border border-border px-3 py-2 text-left text-base sm:text-sm',
						!fieldValue && 'text-muted',
						className,
					)}
				>
					<DatePicker.TriggerIndicator>
						<Icons.Calendar className="h-4 w-4" />
					</DatePicker.TriggerIndicator>
					{fieldValue || placeholderText}
				</DatePicker.Trigger>
				<DatePicker.Popover
					triggerRef={triggerRef}
					className="rounded-md"
				>
					<Calendar />
				</DatePicker.Popover>
			</DatePicker>
		</>
	);
};

export const FormComponentCalendar = <Fields,>({
	labelText,
	id,
	fieldName,
	fieldValue,
	isRequired,
	className,
	placeholderText,
	disabled,
	error,
	onSelect,
	minDate,
	maxDate,
}: Omit<
	FormComponentProps<Fields, InputValueType>,
	'fieldType' | 'autoComplete' | 'icons' | 'onChange'
> & {
	onSelect: (value: string) => void;
	minDate?: Date;
	maxDate?: Date;
}) => {
	return (
		<FormElement
			label={{ for: id, text: labelText, required: isRequired }}
			error={error}
		>
			<FormComponentCalendarWithoutFormElement
				id={id}
				fieldName={fieldName}
				fieldValue={fieldValue}
				className={className}
				placeholderText={placeholderText}
				// The visible <label> is wired via `for`, but react-aria reads props, not
				// the DOM - so the field's label doubles as the picker's accessible name.
				ariaLabel={labelText}
				disabled={disabled}
				onSelect={onSelect}
				minDate={minDate}
				maxDate={maxDate}
			/>
		</FormElement>
	);
};

export const FormComponentAutoComplete = <Fields, T>({
	labelText,
	ariaLabel,
	id,
	fieldName,
	fieldValue,
	isRequired = false,
	className = 'w-full',
	placeholderText,
	disabled,
	error,
	icons,
	onInputChange,
	autoCompleteProps,
}: Omit<
	FormComponentProps<Fields, InputValueType>,
	'fieldType' | 'autoComplete' | 'onChange' | 'icons' | 'labelText'
> &
	NamedByLabelOrAria & {
		icons?: { left?: JSX.Element };
		onInputChange?: (value: string) => void;
		autoCompleteProps: {
			suggestions: readonly T[];
			onSelect?: (item: T) => void;

			getOptionLabel: (item: T) => string;
			getOptionKey?: (item: T) => string | number;

			maxSuggestions?: number;

			isLoading?: boolean;
			emptyMessage?: string;
			loadingMessage?: string;

			allowCreate?: boolean;
			onCreate?: (value: string) => void;
			createLabel?: (value: string) => string;
		};
	}) => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const [isOpen, setIsOpen] = useState(false);
	const [inputValue, setInputValue] = useState(fieldValue ?? '');
	const [highlightedIndex, setHighlightedIndex] = useState(-1);

	const wrapperRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	// Sync external value
	useEffect(() => {
		setInputValue(fieldValue ?? '');
	}, [fieldValue]);

	// Click outside
	useEffect(() => {
		const handleClickOutside = (event: MouseEvent) => {
			if (
				wrapperRef.current &&
				!wrapperRef.current.contains(event.target as Node)
			) {
				setIsOpen(false);
			}
		};

		document.addEventListener('mousedown', handleClickOutside);
		return () =>
			document.removeEventListener('mousedown', handleClickOutside);
	}, []);

	const handleOnChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const newValue = e.target.value;

		setInputValue(newValue);
		onInputChange?.(newValue);

		setIsOpen(true);
		setHighlightedIndex(-1);
	};

	const handleSuggestionClick = (item: T) => {
		const label = autoCompleteProps.getOptionLabel(item);

		setInputValue(label);
		autoCompleteProps.onSelect?.(item);

		setIsOpen(false);
		setHighlightedIndex(-1);
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (!isOpen) {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				setIsOpen(true);
			}
			return;
		}

		const suggestionsList = autoCompleteProps.suggestions.slice(
			0,
			autoCompleteProps.maxSuggestions || 99,
		);

		switch (e.key) {
			case 'ArrowDown':
				e.preventDefault();
				setHighlightedIndex((prev) =>
					prev < suggestionsList.length - 1 ? prev + 1 : prev,
				);
				break;

			case 'ArrowUp':
				e.preventDefault();
				setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : -1));
				break;

			case 'Enter':
				e.preventDefault();
				if (
					highlightedIndex >= 0 &&
					highlightedIndex < suggestionsList.length
				) {
					handleSuggestionClick(suggestionsList[highlightedIndex]);
				}
				break;

			case 'Escape':
			case 'Tab':
				setIsOpen(false);
				setHighlightedIndex(-1);
				break;
		}
	};

	const handleClear = () => {
		setInputValue('');
		onInputChange?.('');
		inputRef.current?.focus();
	};

	const shouldShowDropdown = isOpen && !disabled && inputValue.length > 0;

	const displayedSuggestions = autoCompleteProps.suggestions.slice(
		0,
		autoCompleteProps.maxSuggestions || 99,
	);

	const { borderClass } = useFieldState({ error });

	const isLoading = autoCompleteProps.isLoading;
	const isEmpty =
		!isLoading &&
		displayedSuggestions.length === 0 &&
		!autoCompleteProps.allowCreate;

	const canCreate =
		autoCompleteProps.allowCreate &&
		!isLoading &&
		inputValue.trim().length > 0 &&
		displayedSuggestions.length === 0;

	return (
		<FormElement
			// No `labelText`, no label element - an empty one still renders its required
			// asterisk, which reads as a name that failed to load.
			label={
				labelText
					? { for: id, text: labelText, required: isRequired }
					: undefined
			}
			error={error}
		>
			<div ref={wrapperRef} className="relative w-full">
				<FormElementWrapper>
					<div>
						{icons?.left && (
							<FormElementIcon position="left">
								{icons.left}
							</FormElementIcon>
						)}

						<Input
							ref={inputRef}
							type="text"
							id={id}
							name={fieldName}
							value={inputValue}
							className={cn(borderClass, 'pr-8', className)}
							placeholder={placeholderText}
							disabled={disabled}
							aria-invalid={!!error}
							aria-label={labelText ? undefined : ariaLabel}
							onChange={handleOnChange}
							onKeyDown={handleKeyDown}
						/>

						{inputValue && !disabled && (
							<FormElementIcon position="right">
								<button
									type="button"
									onClick={handleClear}
									className="cursor-pointer"
								>
									<Icons.Clear className="h-4.5 w-4.5 text-muted hover:text-foreground" />
								</button>
							</FormElementIcon>
						)}
					</div>
				</FormElementWrapper>

				{shouldShowDropdown && (
					/*
					 * Above the field's own error tooltip, which is `z-50`, absolutely
					 * positioned at `top-full` and - on a pointer device - revealed by
					 * hovering the element. That is the same spot the suggestions occupy and
					 * the same moment the user reaches for them, so at equal z-index the
					 * later element wins and the tooltip swallows every click on the list.
					 */
					<ul className="absolute z-[60] w-full mt-1 max-h-60 overflow-auto bg-overlay border border-border rounded-md shadow-lg">
						{/* Loading */}
						{isLoading && (
							<li className="px-3 py-2 text-sm text-muted">
								{autoCompleteProps.loadingMessage ??
									translations['app.form.searching']}
							</li>
						)}

						{/* Empty */}
						{isEmpty && (
							<li className="px-3 py-2 text-sm text-muted">
								{autoCompleteProps.emptyMessage ??
									translations['app.form.no_results']}
							</li>
						)}

						{canCreate && (
							<li className="list-none">
								<button
									type="button"
									onClick={() => {
										autoCompleteProps.onCreate?.(
											inputValue,
										);
										setIsOpen(false);
									}}
									className="w-full px-3 py-2 text-sm text-left text-accent hover:bg-accent-soft"
								>
									{autoCompleteProps.createLabel?.(
										inputValue,
									) ??
										replaceVars(
											translations[
												'app.form.create_value'
											],
											{
												value: inputValue,
											},
										)}
								</button>
							</li>
						)}

						{/* Results */}
						{!isLoading &&
							displayedSuggestions.map((item, index) => {
								const label =
									autoCompleteProps.getOptionLabel(item);
								const key =
									autoCompleteProps.getOptionKey?.(item) ??
									label;

								const isHighlighted =
									index === highlightedIndex;

								return (
									<li key={key} className="list-none">
										<button
											type="button"
											onClick={() =>
												handleSuggestionClick(item)
											}
											onMouseEnter={() =>
												setHighlightedIndex(index)
											}
											className={cn(
												'w-full px-3 py-2 text-sm text-left',
												'hover:bg-accent-soft hover:text-accent-soft-foreground',
												'focus:bg-accent-soft focus:text-accent-soft-foreground',
												isHighlighted &&
													'bg-accent-soft text-accent-soft-foreground',
											)}
										>
											{label}
										</button>
									</li>
								);
							})}
					</ul>
				)}
			</div>
		</FormElement>
	);
};

/** Common form elements **/

export const FormComponentSubmit = ({
	pending,
	submitted,
	error,
	button,
}: {
	pending: boolean;
	submitted: boolean;
	error: boolean;
	button?: ButtonAppearanceType;
}) => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const buttonLabel =
		button?.label || translations['app.action.submit.label'];

	return (
		<Button
			type="submit"
			variant={button?.variant || 'default'}
			className={button?.className}
			disabled={pending || (submitted && error)}
			aria-busy={pending}
		>
			{pending ? (
				<span className="flex items-center gap-1.5">
					<LoadingIcon />
					{translations['app.action.loading.label']}
				</span>
			) : submitted && error ? (
				<span className="flex items-center gap-1.5">
					<Icons.Status.Error className="animate-pulse" />
					{buttonLabel}
				</span>
			) : (
				<span className="flex items-center gap-1.5">
					<ActionButtonContent
						icon={button?.icon}
						action="submit"
						label={buttonLabel}
					/>
				</span>
			)}
		</Button>
	);
};

export const FormComponentName = <Fields,>(
	props: Omit<
		FormComponentProps<Fields, InputValueType>,
		'fieldName' | 'fieldType' | 'autoComplete' | 'icons' | 'labelText'
	> &
		NamedByLabelOrAria,
) => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	return (
		<FormComponentInput
			{...props}
			fieldName="name"
			isRequired={props.isRequired ?? true}
			className={cn('pl-8', props.className)}
			autoComplete="name"
			placeholderText={translations['app.form.placeholder_name']}
			icons={{
				left: <Icons.User className="opacity-40 h-4.5 w-4.5" />,
			}}
		/>
	);
};

export const FormComponentEmail = <Fields,>(
	props: Omit<
		FormComponentProps<Fields, InputValueType>,
		'fieldName' | 'fieldType' | 'autoComplete' | 'icons' | 'labelText'
	> & {
		fieldName?: 'email' | 'email_new';
	} & NamedByLabelOrAria,
) => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	return (
		<FormComponentInput
			{...props}
			fieldName={props.fieldName || 'email'}
			isRequired={props.isRequired ?? true}
			className={cn('pl-8', props.className)}
			autoComplete="email"
			placeholderText={translations['app.form.placeholder_email']}
			icons={{ left: <Icons.Email className="opacity-40 h-4.5 w-4.5" /> }}
		/>
	);
};

export const FormComponentPassword = <Fields,>({
	showPassword,
	setShowPassword,
	...props
}: Omit<FormComponentProps<Fields, InputValueType>, 'labelText'> & {
	showPassword: boolean;
	setShowPassword?: (showPassword: boolean) => void;
} & NamedByLabelOrAria) => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	return (
		<FormComponentInput
			{...props}
			fieldType={showPassword ? 'text' : 'password'}
			fieldName={props.fieldName ?? 'password'}
			isRequired={props.isRequired ?? true}
			className={cn('px-8', props.className)}
			autoComplete={props.autoComplete ?? 'new-password'}
			placeholderText={
				props.placeholderText ??
				translations['app.form.placeholder_password']
			}
			icons={{
				left: <Icons.Password className="opacity-40 h-4.5 w-4.5" />,
				right: setShowPassword && (
					<button
						type="button"
						onClick={() => setShowPassword(!showPassword)}
						className="focus:outline-none hover:opacity-100 transition-opacity"
					>
						{showPassword ? (
							<Icons.Obscured className="opacity-60 hover:opacity-100 h-4.5 w-4.5" />
						) : (
							<Icons.Visible className="opacity-60 hover:opacity-100 h-4.5 w-4.5" />
						)}
					</button>
				),
			}}
		/>
	);
};
