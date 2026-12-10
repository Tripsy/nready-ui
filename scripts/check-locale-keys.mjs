import * as fs from 'node:fs/promises';
import * as path from 'node:path';

/**
 * Fails on any translation key in `src/` whose entry is missing from a language under
 * `src/locales/` - every language directory is checked, so a key added to `en` and not to
 * `ro` fails too.
 *
 * A dangling key is invisible at runtime: `translate()` logs a warning and returns the key
 * itself, so the page renders `product.section.tab_details` where a label belongs and
 * nothing throws.
 *
 * A key is any single- or double-quoted literal whose first segment names a locale file
 * (`'product.section.tab_details'` - the namespace is the file name, as `locales/en/index.ts`
 * registers it). Matching on the namespace rather than on `translate(` calls is deliberate:
 * most keys are declared in a `TRANSLATION_KEYS` array or a `labelKey` field, far from the
 * call that resolves them.
 *
 * Also checked: `translateBatch([...], 'prefix')`, whose entries are resolved as
 * `prefix.entry` and so never appear whole in the source.
 *
 * Not checked:
 *   - Backtick literals. A key built at runtime (`` `product.enum.${value}` ``) cannot be
 *     resolved by reading source; those are counted and reported as unchecked. Backticks
 *     are also how comments quote code (`order.discount`), which this way stays out.
 *   - `Configuration.get('app.currency')` - a settings path that shares the `app`
 *     namespace with a locale file. Literals passed straight to `.get(` are skipped.
 *   - `translations['invoice.title']` - a lookup into a `translateBatch` / `useTranslation`
 *     result, keyed as declared (relative to the batch prefix, when it has one). The
 *     declaration is what gets checked.
 *
 * Usage: pnpm run locales:check
 */

const ROOT = process.cwd();
const SRC_PATH = path.join(ROOT, 'src');
const LOCALES_PATH = path.join(SRC_PATH, 'locales');

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);
const KEY_SEGMENT = '[A-Za-z0-9_]+';

/** `translateBatch([ ... ] as const, 'prefix'` - the list and the prefix it resolves under. */
const PREFIXED_BATCH =
	/translateBatch\(\s*\[([^\]]*)\]\s*(?:as\s+const\s*)?,\s*['"]([^'"]+)['"]/g;
/** A quoted entry of that list, bare or as `{ key: '...' }`. */
const BATCH_ENTRY = /['"]([^'"]+)['"]/g;
/** `...enumTranslationKeys('enum.type', TypeEnum)` in that list - a prefix, expanded at runtime. */
const BATCH_ENUM = /enumTranslationKeys\(\s*['"]([^'"]+)['"][^)]*\)/g;
/** A `vars: { ... }` object of an entry - its quoted values are replacements, not keys. */
const BATCH_VARS = /vars\s*:\s*\{[^}]*\}/g;

async function listSourceFiles(directory) {
	const entries = await fs.readdir(directory, { withFileTypes: true });

	const nested = await Promise.all(
		entries.map(async (entry) => {
			const entryPath = path.join(directory, entry.name);

			if (entry.isDirectory()) {
				return entryPath === LOCALES_PATH
					? []
					: listSourceFiles(entryPath);
			}

			return entry.isFile() &&
				SOURCE_EXTENSIONS.has(path.extname(entry.name))
				? [entryPath]
				: [];
		}),
	);

	return nested.flat();
}

/** Every language directory under `src/locales/`, each mapping namespace to its JSON. */
async function loadLanguages() {
	const entries = await fs.readdir(LOCALES_PATH, { withFileTypes: true });
	const languages = new Map();

	for (const entry of entries.filter((item) => item.isDirectory())) {
		languages.set(
			entry.name,
			await loadLocales(path.join(LOCALES_PATH, entry.name)),
		);
	}

	return languages;
}

async function loadLocales(directory) {
	const files = (await fs.readdir(directory)).filter((name) =>
		name.endsWith('.json'),
	);

	const locales = new Map();

	for (const file of files) {
		const content = await fs.readFile(path.join(directory, file), 'utf8');

		locales.set(path.basename(file, '.json'), JSON.parse(content));
	}

	return locales;
}

/**
 * Whether the key exists. A literal stopping at an object is accepted: that is a prefix
 * (`'cash-flow.enum.method'` handed to `translateEnumLabel`), completed at runtime. With
 * `exact`, only a string counts - a `translateBatch` entry is rendered as-is.
 */
function hasKey(locales, key, exact = false) {
	const [namespace, ...segments] = key.split('.');
	let node = locales.get(namespace);

	for (const segment of segments) {
		if (node === null || typeof node !== 'object') {
			return false;
		}

		node = node[segment];
	}

	return exact ? typeof node === 'string' : node !== undefined;
}

/**
 * Comments quote keys as examples (`ex: key = "user.create"`). Blanked rather than removed,
 * so match offsets - and the line numbers reported from them - stay those of the file.
 * `//` after a `:` is left alone: that is a URL inside a string, not a comment.
 */
const COMMENT = /\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g;

function stripComments(content) {
	return blank(content, COMMENT);
}

/** Spaces in place of `pattern`'s matches (of the whole text without one), newlines kept. */
function blank(text, pattern) {
	const toSpaces = (value) => value.replace(/[^\n]/g, ' ');

	return pattern ? text.replace(pattern, toSpaces) : toSpaces(text);
}

function lineAt(content, index) {
	return content.slice(0, index).split('\n').length;
}

function escapeRegExp(value) {
	return value.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
}

/** Locale files their language's `index.ts` does not import: their keys would pass here and fail at runtime. */
async function findUnregisteredLocales(language, locales) {
	const index = await fs.readFile(
		path.join(LOCALES_PATH, language, 'index.ts'),
		'utf8',
	);

	return [...locales.keys()]
		.filter(
			(namespace) =>
				!index.includes(`/locales/${language}/${namespace}.json'`),
		)
		.map((namespace) => `src/locales/${language}/${namespace}.json`);
}

async function main() {
	const languages = await loadLanguages();
	const namespaces = [
		...new Set(
			[...languages.values()].flatMap((locales) => [...locales.keys()]),
		),
	]
		.sort((a, b) => b.length - a.length)
		.map(escapeRegExp)
		.join('|');

	// Longest namespace first, so `product-bundle.x` is not read as `product` + garbage;
	// the trailing segment class excludes `-` anyway, this keeps the match unambiguous.
	const staticKey = new RegExp(
		`(\\.get\\(\\s*|translations\\[\\s*)?(['"])((?:${namespaces})(?:\\.${KEY_SEGMENT})+)\\2`,
		'g',
	);
	const dynamicKey = new RegExp(`\`(?:${namespaces})\\.[^\`]*\\$\\{`, 'g');

	const files = await listSourceFiles(SRC_PATH);
	const references = [];
	let checked = 0;
	let unchecked = 0;

	for (const filePath of files) {
		const source = await fs.readFile(filePath, 'utf8');
		const file = path.relative(ROOT, filePath);
		let content = stripComments(source);

		for (const batch of content.matchAll(PREFIXED_BATCH)) {
			const [, list, prefix] = batch;
			const listStart = batch.index + batch[0].indexOf('[') + 1;

			for (const entry of list.matchAll(BATCH_ENUM)) {
				const key = `${prefix}.${entry[1]}`;

				checked++;
				references.push({
					key,
					exact: false,
					file,
					line: lineAt(content, listStart + entry.index),
				});
			}

			const entries = blank(blank(list, BATCH_VARS), BATCH_ENUM);

			for (const entry of entries.matchAll(BATCH_ENTRY)) {
				const key = `${prefix}.${entry[1]}`;

				checked++;
				references.push({
					key,
					exact: true,
					file,
					line: lineAt(content, listStart + entry.index),
				});
			}

			// An entry such as 'invoice.title' under prefix 'cash-flow.action' names a
			// locale namespace by coincidence - keep the static pass from reading it whole.
			content =
				content.slice(0, listStart) +
				blank(list) +
				content.slice(listStart + list.length);
		}

		for (const match of content.matchAll(staticKey)) {
			const [, skipped, , key] = match;

			if (skipped) {
				continue;
			}

			checked++;
			references.push({
				key,
				exact: false,
				file,
				line: lineAt(content, match.index),
			});
		}

		unchecked += [...content.matchAll(dynamicKey)].length;
	}

	// One line per reference, naming the languages it is missing from.
	const findings = references
		.map((reference) => ({
			...reference,
			missingIn: [...languages]
				.filter(
					([, locales]) =>
						!hasKey(locales, reference.key, reference.exact),
				)
				.map(([language]) => language),
		}))
		.filter(({ missingIn }) => missingIn.length > 0);

	const unregistered = (
		await Promise.all(
			[...languages].map(([language, locales]) =>
				findUnregisteredLocales(language, locales),
			),
		)
	).flat();

	for (const localeFile of unregistered) {
		console.error(
			`${localeFile} is not imported by its language's index.ts`,
		);
	}

	for (const { key, file, line, missingIn } of findings) {
		console.error(`${file}:${line}  ${key}  [${missingIn.join(', ')}]`);
	}

	console.log(
		`${checked} keys checked in ${files.length} files against ${[...languages.keys()].join(', ')}, ${unchecked} runtime-built keys unchecked.`,
	);

	if (findings.length > 0 || unregistered.length > 0) {
		console.error(
			`${findings.length} missing key(s), ${unregistered.length} unregistered locale file(s).`,
		);
		process.exit(1);
	}
}

await main();
