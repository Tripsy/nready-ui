import { replaceVars } from '@/helpers/string.helper';
import type { InvoiceLineOptionModel } from '@/models/invoice.model';

/**
 * An option as it reads under its line: "Includes: Extra mozzarella: 6.00". The amount is net,
 * like the unit price it is part of, and left out when unknown or free.
 */
export function displayLineOption(
	option: InvoiceLineOptionModel,
	translations: Record<'invoice.document.line_option', string>,
): string {
	return replaceVars(translations['invoice.document.line_option'], {
		option: option.price_delta
			? `${option.label}: ${option.price_delta.toFixed(2)}`
			: option.label,
	});
}
