import Routes from '@/config/routes.setup';
import { Configuration } from '@/config/settings.config';
import type { Language } from '@/types/common.type';
import type { EntityId } from '@/types/entity-id.type';
import type { ImagePropertiesType } from '@/types/image.type';

export const ImageSectionEnum = {
	PRODUCT: 'product',
	CATEGORY: 'category',
	BRAND: 'brand',
	ARTICLE: 'article',
	// A variant's own photographs, beside its product's. Mirrors the backend enum, where the
	// value is the owner's table name - hence the underscore, unlike the kebab-case permission
	// entities below.
	PRODUCT_VARIANT: 'product_variant',
} as const;

export type ImageSection =
	(typeof ImageSectionEnum)[keyof typeof ImageSectionEnum];

/**
 * Sections whose images anyone may see - what the storefront shows a visitor. On S3 they are
 * served through CloudFront (`showImage`), and the backend's file route hands them out without
 * a permission check; every other section stays behind its entity's `read` permission. Mirrors
 * `PUBLIC_IMAGE_SECTIONS` in the backend's `image.entity.ts`.
 *
 * The production bucket policy grants CloudFront read access to these prefixes and no other
 * (README, "Deployment"), so a section added here also needs its prefix added there, or its
 * CloudFront URLs answer 403.
 */
export const PUBLIC_IMAGE_SECTIONS: readonly ImageSection[] = [
	ImageSectionEnum.PRODUCT,
	ImageSectionEnum.PRODUCT_VARIANT,
	ImageSectionEnum.ARTICLE,
];

export function isPublicImageSection(section: unknown): boolean {
	return PUBLIC_IMAGE_SECTIONS.includes(section as ImageSection);
}

/**
 * The object key an S3 `path` names - `<section>/<entity_id>/<name>.<ext>`, as
 * `S3StorageService.upload` builds the URL. `null` when the path is not a URL.
 */
export function s3KeyFromPath(path: string): string | null {
	try {
		return decodeURIComponent(new URL(path).pathname.replace(/^\//, ''));
	} catch {
		return null;
	}
}

export const ImageTypeEnum = {
	LOGO: 'logo',
	GALLERY: 'gallery',
} as const;

export type ImageType = (typeof ImageTypeEnum)[keyof typeof ImageTypeEnum];

export const ImageStatusEnum = {
	ACTIVE: 'active',
	INACTIVE: 'inactive',
} as const;

export type ImageStatus =
	(typeof ImageStatusEnum)[keyof typeof ImageStatusEnum];

export const ImageStorageEnum = {
	LOCAL: 'local',
	S3: 's3',
} as const;

export type ImageStorage =
	(typeof ImageStorageEnum)[keyof typeof ImageStorageEnum];

export type ImageContentType = {
	language: string;
	title?: string;
	description?: string;
};

// Full image model with relations
export type ImageModel<D = Date | string> = {
	id: EntityId;
	section: ImageSection;
	entity_id: EntityId;
	image_type: ImageType;
	storage: ImageStorage;
	path: string;
	properties: ImagePropertiesType;
	status: ImageStatus;
	sort_order: number;

	// Timestamps
	created_at: D;
	updated_at: D;

	// Content translations
	contents: ImageContentType[];
};

// Helpers
export function getImageProperty(
	image: ImageModel,
	key: keyof ImagePropertiesType,
) {
	if (image.properties?.[key]) {
		return image.properties?.[key];
	}
}

export function getImageContent(
	image: ImageModel,
	language: Language,
): ImageContentType | undefined {
	if (!image.contents) {
		return;
	}

	const contentSelected = image.contents.find((c) => c.language === language);

	if (contentSelected) {
		return contentSelected;
	}

	const contentDefault = image.contents.find(
		(c) => c.language === Configuration.defaultLanguage(),
	);

	if (contentDefault) {
		return contentDefault;
	}

	const contentFirst = image.contents[0];

	if (contentFirst) {
		return contentFirst;
	}
}

export const displayImageLabel = (m: ImageModel) => {
	return `${m.path}`;
};

/**
 * Where the backend's file route (`GET /images/:id/file`) is reached through the proxy.
 * Exported so a renderer can recognize a `src` pointing here (see `isOptimizableImageSrc`).
 */
export const IMAGE_FILE_ROUTE_PREFIX = Routes.get('proxy', {
	path: ['images'],
});

/** What `showImage` needs of a stored image - an image row, or a target's cover image. */
export type ShowImageSource = {
	id?: EntityId | null;
	path: string;
	storage?: ImageStorage | null;
};

/**
 * The `src` to render an image from.
 *
 * - A `blob:`/`data:` path is a staged file still in the browser, rendered as it is.
 * - An S3 image in a public section renders from the CloudFront distribution when one is
 *   configured - a stable, cacheable URL that `next/image` can optimize
 *   (`images.remotePatterns` in `next.config.ts`).
 * - Everything else goes through the backend's file route, which authorizes the read (public
 *   sections need none) and streams a local file or redirects to a presigned S3 URL.
 */
export function showImage(image: ShowImageSource): string {
	if (image.path.startsWith('blob:') || image.path.startsWith('data:')) {
		return image.path;
	}

	const cdnUrl = Configuration.get('images.cdnUrl');

	if (cdnUrl && image.storage === ImageStorageEnum.S3) {
		const key = s3KeyFromPath(image.path);

		if (key && isPublicImageSection(key.split('/')[0])) {
			return `${cdnUrl}/${key}`;
		}
	}

	if (!image.id) {
		return '';
	}

	return Routes.get('proxy', {
		path: ['images', String(image.id), 'file'],
	});
}

/**
 * Whether a `src` can be served through next/image's optimizer.
 *
 * Four shapes cannot:
 * - `blob:`/`data:` carry their bytes in the browser, and the optimizer refetches `src`
 *   server-side, so it has nothing to resolve.
 * - The backend file route (`IMAGE_FILE_ROUTE_PREFIX`) is fetched by the optimizer through an
 *   internal request that carries no cookies, so a non-public image answers 401; and an S3
 *   image answers a redirect, whose empty body the optimizer rejects as `"url" parameter is
 *   valid but internal response is invalid`. Either way the image would be broken.
 *
 * - SVG, which the optimizer refuses - see the check below.
 *
 * Serving these raw costs nothing: a staged preview is a local file that never leaves the
 * tab, a public S3 image in production comes from CloudFront, and the rest are dashboard
 * thumbnails.
 */
export function isOptimizableImageSrc(src: string) {
	return !(
		src.startsWith('blob:') ||
		src.startsWith('data:') ||
		src.startsWith(IMAGE_FILE_ROUTE_PREFIX) ||
		/*
		 * The optimizer refuses SVG unless `dangerouslyAllowSVG` is on, which would let an
		 * uploaded SVG run script on this origin. Uploads name the file after the MIME
		 * subtype, so an SVG ends in `.svg+xml` rather than `.svg` - and next/image's own
		 * `.svg` bypass does not catch it. Vectors need no resizing anyway.
		 */
		/\.svg(\+xml)?$/i.test(src.split('?')[0])
	);
}
